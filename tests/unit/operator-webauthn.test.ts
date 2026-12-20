import { randomBytes } from "node:crypto";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { describe, expect, test } from "vitest";
import {
  base64UrlToUint8Array,
  bufferToBase64Url,
  operatorServerErrorMessage,
  sanitizeOperatorDestination,
  serializeAuthenticationCredential,
  serializeRegistrationCredential,
  toCreationOptions,
  toRequestOptions,
  webAuthnErrorMessage,
  type WebAuthnAuthenticationOptionsJSON,
  type WebAuthnRegistrationOptionsJSON,
} from "@/features/accounts/operator-webauthn";
import {
  buildAuthenticationResponse,
  buildRegistrationResponse,
  createSoftwareAuthenticator,
} from "../support/webauthn-authenticator";

function toArrayBuffer(base64Url: string): ArrayBuffer {
  const bytes = base64UrlToUint8Array(base64Url);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

describe("operator WebAuthn browser serialization and server contract compatibility", () => {
  test("roundtrips base64url buffers safely and rejects malformed input", () => {
    const sample = randomBytes(4096);
    const encoded = bufferToBase64Url(sample);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    const decoded = base64UrlToUint8Array(encoded);
    expect(Buffer.from(decoded).equals(sample)).toBe(true);
    expect(() => base64UrlToUint8Array("not+valid/base64=")).toThrow(TypeError);
  });

  test("converts SimpleWebAuthn registration options and serializes browser credential for server verification", async () => {
    const userId = randomBytes(32);
    const existingId = randomBytes(16).toString("base64url");
    const serverOptions = await generateRegistrationOptions({
      rpName: "Ghumioo",
      rpID: "localhost",
      userID: new Uint8Array(userId),
      userName: "operator@example.test",
      userDisplayName: "Platform Operator",
      timeout: 120_000,
      attestationType: "none",
      supportedAlgorithmIDs: [-7, -257],
      authenticatorSelection: { userVerification: "required", residentKey: "preferred" },
      excludeCredentials: [{ id: existingId }],
    });

    const creationOptions = toCreationOptions(serverOptions as WebAuthnRegistrationOptionsJSON);
    expect(bufferToBase64Url(creationOptions.challenge as Uint8Array)).toBe(serverOptions.challenge);
    expect(Buffer.from(creationOptions.user.id as Uint8Array).equals(userId)).toBe(true);
    expect(bufferToBase64Url(creationOptions.excludeCredentials![0]!.id as Uint8Array)).toBe(existingId);

    const key = createSoftwareAuthenticator({ deviceType: "singleDevice", backedUp: false, initialCounter: 1 });
    const rawResponse = buildRegistrationResponse(key, {
      challenge: serverOptions.challenge,
      origin: "http://localhost:3000",
      rpId: "localhost",
    });

    const browserCredential = {
      id: rawResponse.id,
      rawId: toArrayBuffer(rawResponse.rawId),
      type: "public-key",
      authenticatorAttachment: "cross-platform",
      response: {
        clientDataJSON: toArrayBuffer(rawResponse.response.clientDataJSON),
        attestationObject: toArrayBuffer(rawResponse.response.attestationObject),
      },
    } as unknown as PublicKeyCredential;

    const serialized = serializeRegistrationCredential(browserCredential);
    expect(serialized.id).toBe(serialized.rawId);
    expect(serialized.clientExtensionResults).toEqual({});

    const verified = await verifyRegistrationResponse({
      response: serialized,
      expectedChallenge: serverOptions.challenge,
      expectedOrigin: "http://localhost:3000",
      expectedRPID: "localhost",
      expectedType: "webauthn.create",
      requireUserPresence: true,
      requireUserVerification: true,
      supportedAlgorithmIDs: [-7, -257],
    });
    expect(verified.verified).toBe(true);
    expect(verified.registrationInfo?.credential.id).toBe(key.credentialIdBase64Url);

    // Authentication roundtrip including empty 0-byte userHandle normalization
    const authOptions = await generateAuthenticationOptions({
      rpID: "localhost",
      userVerification: "required",
      timeout: 120_000,
      allowCredentials: [{ id: key.credentialIdBase64Url }],
    });
    const requestOptions = toRequestOptions(authOptions as WebAuthnAuthenticationOptionsJSON);
    expect(bufferToBase64Url(requestOptions.challenge as Uint8Array)).toBe(authOptions.challenge);
    expect(bufferToBase64Url(requestOptions.allowCredentials![0]!.id as Uint8Array)).toBe(key.credentialIdBase64Url);

    const rawAssertion = buildAuthenticationResponse(key, {
      challenge: authOptions.challenge,
      origin: "http://localhost:3000",
      rpId: "localhost",
      counter: 2,
    });
    const browserAssertion = {
      id: rawAssertion.id,
      rawId: toArrayBuffer(rawAssertion.rawId),
      type: "public-key",
      response: {
        clientDataJSON: toArrayBuffer(rawAssertion.response.clientDataJSON),
        authenticatorData: toArrayBuffer(rawAssertion.response.authenticatorData),
        signature: toArrayBuffer(rawAssertion.response.signature),
        userHandle: new ArrayBuffer(0),
      },
    } as unknown as PublicKeyCredential;

    const serializedAuth = serializeAuthenticationCredential(browserAssertion);
    expect(serializedAuth.response.userHandle).toBeNull();

    const verifiedAuth = await verifyAuthenticationResponse({
      response: {
        ...serializedAuth,
        response: {
          clientDataJSON: serializedAuth.response.clientDataJSON,
          authenticatorData: serializedAuth.response.authenticatorData,
          signature: serializedAuth.response.signature,
        },
      },
      expectedChallenge: authOptions.challenge,
      expectedOrigin: "http://localhost:3000",
      expectedRPID: "localhost",
      expectedType: "webauthn.get",
      requireUserVerification: true,
      credential: {
        id: verified.registrationInfo!.credential.id,
        publicKey: verified.registrationInfo!.credential.publicKey,
        counter: verified.registrationInfo!.credential.counter,
      },
    });
    expect(verifiedAuth.verified).toBe(true);
    expect(verifiedAuth.authenticationInfo.newCounter).toBe(2);
  });

  test("rejects mismatched credential identifiers and unsupported types", () => {
    const rawId = toArrayBuffer(randomBytes(16).toString("base64url"));
    const badCred = {
      id: randomBytes(16).toString("base64url"),
      rawId,
      type: "public-key",
      response: {
        clientDataJSON: new ArrayBuffer(8),
        attestationObject: new ArrayBuffer(8),
      },
    } as unknown as PublicKeyCredential;
    expect(() => serializeRegistrationCredential(badCred)).toThrow(/Mismatched/);
    expect(() => serializeAuthenticationCredential({ ...badCred, type: "password" } as unknown as PublicKeyCredential)).toThrow(/Unsupported/);
  });

  test("sanitizes post-verification destinations against open redirects and loops", () => {
    expect(sanitizeOperatorDestination("/operations/foundation")).toBe("/operations/foundation");
    expect(sanitizeOperatorDestination("/operations/foundation/supplier-organizations")).toBe("/operations/foundation/supplier-organizations");
    for (const unsafe of [
      null,
      undefined,
      "",
      "https://evil.example/operations/foundation",
      "//evil.example/operations/foundation",
      "/\\evil.example",
      "/operations/foundation\nSet-Cookie: a=1",
      "/account",
      "/account/security",
      "/account/security?operator=1",
    ]) {
      expect(sanitizeOperatorDestination(unsafe)).toBeNull();
    }
  });

  test("maps server error codes and WebAuthn DOMExceptions to understandable guidance", () => {
    expect(operatorServerErrorMessage("CHALLENGE_UNAVAILABLE", "verify")).toMatch(/expired or was already used/i);
    expect(operatorServerErrorMessage("RECENT_VERIFICATION_REQUIRED", "enroll")).toMatch(/passkey or security key.*within five minutes/i);
    expect(operatorServerErrorMessage("LAST_CREDENTIAL", "revoke")).toMatch(/At least one active authenticator/i);
    expect(operatorServerErrorMessage("ENROLLMENT_UNAVAILABLE", "enroll")).toMatch(/bootstrap code/i);
    expect(operatorServerErrorMessage("RATE_LIMITED", "verify")).toMatch(/Too many security attempts/i);
    expect(webAuthnErrorMessage({ name: "NotAllowedError" }, "verify")).toMatch(/cancelled or timed out/i);
    expect(webAuthnErrorMessage({ name: "InvalidStateError" }, "enroll")).toMatch(/already enrolled/i);
  });
});
