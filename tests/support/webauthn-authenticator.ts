import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from "node:crypto";
import { isoCBOR } from "@simplewebauthn/server/helpers";

export interface SoftwareAuthenticatorKey {
  credentialId: Buffer;
  credentialIdBase64Url: string;
  privateKey: KeyObject;
  cosePublicKey: Uint8Array;
  deviceType: "singleDevice" | "multiDevice";
  backedUp: boolean;
  counter: number;
}

function sha256(input: Buffer | string) {
  return createHash("sha256").update(input).digest();
}

export function createSoftwareAuthenticator(options?: {
  deviceType?: "singleDevice" | "multiDevice";
  backedUp?: boolean;
  initialCounter?: number;
}): SoftwareAuthenticatorKey {
  const deviceType = options?.deviceType ?? "singleDevice";
  const backedUp = options?.backedUp ?? false;
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const jwk = publicKey.export({ format: "jwk" });
  if (!jwk.x || !jwk.y) throw new Error("ECDSA JWK coordinates missing.");

  const coseMap = new Map<number, number | Uint8Array>([
    [1, 2], // kty: EC2
    [3, -7], // alg: ES256
    [-1, 1], // crv: P-256
    [-2, new Uint8Array(Buffer.from(jwk.x, "base64url"))],
    [-3, new Uint8Array(Buffer.from(jwk.y, "base64url"))],
  ]);
  const credentialId = randomBytes(32);
  return {
    credentialId,
    credentialIdBase64Url: credentialId.toString("base64url"),
    privateKey,
    cosePublicKey: isoCBOR.encode(coseMap),
    deviceType,
    backedUp,
    counter: options?.initialCounter ?? 1,
  };
}

function flagsByte(options: {
  up?: boolean;
  uv?: boolean;
  be?: boolean;
  bs?: boolean;
  at?: boolean;
}) {
  let flags = 0;
  if (options.up ?? true) flags |= 0x01; // UP
  if (options.uv ?? true) flags |= 0x04; // UV
  if (options.be ?? false) flags |= 0x08; // BE
  if (options.bs ?? false) flags |= 0x10; // BS
  if (options.at ?? false) flags |= 0x40; // AT
  return flags;
}

export function buildRegistrationResponse(
  key: SoftwareAuthenticatorKey,
  params: {
    challenge: string;
    origin: string;
    rpId: string;
    type?: string;
    up?: boolean;
    uv?: boolean;
    crossOrigin?: boolean;
    topOrigin?: string;
    fmt?: "none" | "packed";
    rawIdOverride?: string;
  },
) {
  const rpIdHash = sha256(params.rpId);
  const flags = Buffer.from([
    flagsByte({
      up: params.up,
      uv: params.uv,
      be: key.deviceType === "multiDevice",
      bs: key.backedUp,
      at: true,
    }),
  ]);
  const counterBuf = Buffer.alloc(4);
  counterBuf.writeUInt32BE(key.counter, 0);
  const aaguid = Buffer.alloc(16, 0);
  const credLen = Buffer.alloc(2);
  credLen.writeUInt16BE(key.credentialId.length, 0);

  const authData = Buffer.concat([
    rpIdHash,
    flags,
    counterBuf,
    aaguid,
    credLen,
    key.credentialId,
    Buffer.from(key.cosePublicKey),
  ]);

  const attObj = isoCBOR.encode(
    new Map<string, unknown>([
      ["fmt", params.fmt ?? "none"],
      ["attStmt", new Map()],
      ["authData", new Uint8Array(authData)],
    ]) as never,
  );

  const clientDataPayload: Record<string, unknown> = {
    type: params.type ?? "webauthn.create",
    challenge: params.challenge,
    origin: params.origin,
    crossOrigin: params.crossOrigin ?? false,
  };
  if (params.topOrigin !== undefined) {
    clientDataPayload.topOrigin = params.topOrigin;
  }
  const clientDataJSON = Buffer.from(JSON.stringify(clientDataPayload), "utf8").toString("base64url");

  return {
    id: key.credentialIdBase64Url,
    rawId: params.rawIdOverride ?? key.credentialIdBase64Url,
    type: "public-key" as const,
    authenticatorAttachment: "cross-platform" as const,
    clientExtensionResults: {},
    response: {
      clientDataJSON,
      attestationObject: Buffer.from(attObj).toString("base64url"),
    },
  };
}

export function buildAuthenticationResponse(
  key: SoftwareAuthenticatorKey,
  params: {
    challenge: string;
    origin: string;
    rpId: string;
    counter?: number;
    type?: string;
    up?: boolean;
    uv?: boolean;
    crossOrigin?: boolean;
    topOrigin?: string;
    userHandle?: string | null;
    signingKeyOverride?: KeyObject;
    tamperSignature?: boolean;
    credentialIdOverride?: string;
    rawIdOverride?: string;
  },
) {
  const nextCounter = params.counter ?? ++key.counter;
  const rpIdHash = sha256(params.rpId);
  const flags = Buffer.from([
    flagsByte({
      up: params.up,
      uv: params.uv,
      be: key.deviceType === "multiDevice",
      bs: key.backedUp,
      at: false,
    }),
  ]);
  const counterBuf = Buffer.alloc(4);
  counterBuf.writeUInt32BE(nextCounter, 0);
  const authData = Buffer.concat([rpIdHash, flags, counterBuf]);

  const clientDataPayload: Record<string, unknown> = {
    type: params.type ?? "webauthn.get",
    challenge: params.challenge,
    origin: params.origin,
    crossOrigin: params.crossOrigin ?? false,
  };
  if (params.topOrigin !== undefined) {
    clientDataPayload.topOrigin = params.topOrigin;
  }
  const clientDataRaw = Buffer.from(JSON.stringify(clientDataPayload), "utf8");
  const clientDataHash = sha256(clientDataRaw);
  const signedBase = Buffer.concat([authData, clientDataHash]);
  const signature = sign("sha256", signedBase, params.signingKeyOverride ?? key.privateKey);
  if (params.tamperSignature) {
    signature[signature.length - 1] = (signature[signature.length - 1] ?? 0) ^ 0xff;
  }

  const id = params.credentialIdOverride ?? key.credentialIdBase64Url;
  return {
    id,
    rawId: params.rawIdOverride ?? id,
    type: "public-key" as const,
    clientExtensionResults: {},
    response: {
      clientDataJSON: clientDataRaw.toString("base64url"),
      authenticatorData: authData.toString("base64url"),
      signature: signature.toString("base64url"),
      ...(params.userHandle !== undefined ? { userHandle: params.userHandle } : {}),
    },
  };
}
