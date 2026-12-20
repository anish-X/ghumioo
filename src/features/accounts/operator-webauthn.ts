export interface OperatorCredentialSummary {
  id: string;
  deviceType: "singleDevice" | "multiDevice";
  backedUp: boolean;
  createdAt: string;
}

export interface OperatorSecuritySnapshot {
  verified: boolean;
  recent: boolean;
  assuranceExpiresAt: string | null;
  recommendedMinimum: number;
  maximum: number;
  credentials: OperatorCredentialSummary[];
}

export interface WebAuthnDescriptorJSON {
  id: string;
  type?: PublicKeyCredentialType;
  transports?: AuthenticatorTransport[];
}

export interface WebAuthnRegistrationOptionsJSON {
  challenge: string;
  rp: PublicKeyCredentialRpEntity;
  user: {
    id: string;
    name: string;
    displayName: string;
  };
  pubKeyCredParams: PublicKeyCredentialParameters[];
  timeout?: number;
  excludeCredentials?: WebAuthnDescriptorJSON[];
  authenticatorSelection?: AuthenticatorSelectionCriteria;
  attestation?: AttestationConveyancePreference;
}

export interface WebAuthnAuthenticationOptionsJSON {
  challenge: string;
  timeout?: number;
  rpId?: string;
  allowCredentials?: WebAuthnDescriptorJSON[];
  userVerification?: UserVerificationRequirement;
}

export function base64UrlToUint8Array(value: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new TypeError("Invalid base64url input.");
  }
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const decoded = atob(padded);
  const buffer = new ArrayBuffer(decoded.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < decoded.length; i++) {
    bytes[i] = decoded.charCodeAt(i);
  }
  return bytes;
}

export function bufferToBase64Url(input: ArrayBuffer | ArrayBufferView): string {
  const bytes = input instanceof ArrayBuffer
    ? new Uint8Array(input)
    : new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function toDescriptor(item: WebAuthnDescriptorJSON): PublicKeyCredentialDescriptor {
  return {
    type: item.type ?? "public-key",
    id: base64UrlToUint8Array(item.id),
    ...(item.transports ? { transports: item.transports } : {}),
  };
}

export function toCreationOptions(options: WebAuthnRegistrationOptionsJSON): PublicKeyCredentialCreationOptions {
  return {
    challenge: base64UrlToUint8Array(options.challenge),
    rp: options.rp,
    user: {
      id: base64UrlToUint8Array(options.user.id),
      name: options.user.name,
      displayName: options.user.displayName,
    },
    pubKeyCredParams: options.pubKeyCredParams,
    ...(options.timeout !== undefined ? { timeout: options.timeout } : {}),
    ...(options.excludeCredentials ? { excludeCredentials: options.excludeCredentials.map(toDescriptor) } : {}),
    ...(options.authenticatorSelection ? { authenticatorSelection: options.authenticatorSelection } : {}),
    ...(options.attestation ? { attestation: options.attestation } : {}),
  };
}

export function toRequestOptions(options: WebAuthnAuthenticationOptionsJSON): PublicKeyCredentialRequestOptions {
  return {
    challenge: base64UrlToUint8Array(options.challenge),
    ...(options.timeout !== undefined ? { timeout: options.timeout } : {}),
    ...(options.rpId ? { rpId: options.rpId } : {}),
    ...(options.allowCredentials ? { allowCredentials: options.allowCredentials.map(toDescriptor) } : {}),
    ...(options.userVerification ? { userVerification: options.userVerification } : {}),
  };
}

function validAttachment(value: unknown): "platform" | "cross-platform" | undefined {
  return value === "platform" || value === "cross-platform" ? value : undefined;
}

export interface SerializedRegistrationCredential {
  id: string;
  rawId: string;
  type: "public-key";
  authenticatorAttachment?: "platform" | "cross-platform";
  clientExtensionResults: Record<string, never>;
  response: {
    clientDataJSON: string;
    attestationObject: string;
  };
}

export interface SerializedAuthenticationCredential {
  id: string;
  rawId: string;
  type: "public-key";
  authenticatorAttachment?: "platform" | "cross-platform";
  clientExtensionResults: Record<string, never>;
  response: {
    clientDataJSON: string;
    authenticatorData: string;
    signature: string;
    userHandle: string | null;
  };
}

export function serializeRegistrationCredential(credential: PublicKeyCredential): SerializedRegistrationCredential {
  if (credential.type !== "public-key") {
    throw new TypeError("Unsupported credential type.");
  }
  const response = credential.response as AuthenticatorAttestationResponse;
  if (!response?.clientDataJSON || !response?.attestationObject) {
    throw new TypeError("Incomplete authenticator registration response.");
  }
  const rawId = bufferToBase64Url(credential.rawId);
  const id = credential.id || rawId;
  if (id !== rawId) {
    throw new TypeError("Mismatched credential identifiers.");
  }
  const attachment = validAttachment((credential as { authenticatorAttachment?: unknown }).authenticatorAttachment);
  return {
    id,
    rawId,
    type: "public-key",
    ...(attachment ? { authenticatorAttachment: attachment } : {}),
    clientExtensionResults: {},
    response: {
      clientDataJSON: bufferToBase64Url(response.clientDataJSON),
      attestationObject: bufferToBase64Url(response.attestationObject),
    },
  };
}

export function serializeAuthenticationCredential(credential: PublicKeyCredential): SerializedAuthenticationCredential {
  if (credential.type !== "public-key") {
    throw new TypeError("Unsupported credential type.");
  }
  const response = credential.response as AuthenticatorAssertionResponse;
  if (!response?.clientDataJSON || !response?.authenticatorData || !response?.signature) {
    throw new TypeError("Incomplete authenticator assertion response.");
  }
  const rawId = bufferToBase64Url(credential.rawId);
  const id = credential.id || rawId;
  if (id !== rawId) {
    throw new TypeError("Mismatched credential identifiers.");
  }
  const attachment = validAttachment((credential as { authenticatorAttachment?: unknown }).authenticatorAttachment);
  const userHandle = response.userHandle && response.userHandle.byteLength > 0
    ? bufferToBase64Url(response.userHandle)
    : null;
  return {
    id,
    rawId,
    type: "public-key",
    ...(attachment ? { authenticatorAttachment: attachment } : {}),
    clientExtensionResults: {},
    response: {
      clientDataJSON: bufferToBase64Url(response.clientDataJSON),
      authenticatorData: bufferToBase64Url(response.authenticatorData),
      signature: bufferToBase64Url(response.signature),
      userHandle,
    },
  };
}

export function sanitizeOperatorDestination(value: string | null | undefined): string | null {
  if (!value || value.length > 2048 || !value.startsWith("/") || value.startsWith("//") ||
      /[\\\u0000-\u0020\u007f]/u.test(value)) {
    return null;
  }
  if (value === "/account" || value === "/account/security" || value.startsWith("/account/security?")) {
    return null;
  }
  return value;
}

export function operatorServerErrorMessage(code: string | undefined, context: "enroll" | "verify" | "revoke"): string {
  switch (code) {
    case "ENROLLMENT_UNAVAILABLE":
      return context === "verify"
        ? "No active authenticator is enrolled for this account yet."
        : "Enrollment is unavailable. Check that your one-time bootstrap code is current and unused.";
    case "RECENT_VERIFICATION_REQUIRED":
      return "Verify with your passkey or security key again (within five minutes) before making this change.";
    case "CHALLENGE_UNAVAILABLE":
      return "This verification challenge expired or was already used. Start a new attempt.";
    case "VERIFICATION_FAILED":
      return "Authenticator verification did not succeed. Use an enrolled passkey or security key for this account.";
    case "CREDENTIAL_LIMIT":
      return "You already have the maximum of 5 active authenticators. Remove one before adding another.";
    case "LAST_CREDENTIAL":
      return "At least one active authenticator must remain enrolled. Add a backup authenticator before removing this one.";
    case "RATE_LIMITED":
      return "Too many security attempts. Wait a minute before trying again.";
    case "FORBIDDEN":
    case "SIGN_IN_REQUIRED":
      return "Your session or platform operator authority changed. Sign in again to continue.";
    case "INVALID_INPUT":
      return context === "enroll"
        ? "Enter the 43-character one-time enrollment code from the local maintenance command."
        : "The authenticator response was invalid. Try again.";
    default:
      return "Operator security is temporarily unavailable. Try again.";
  }
}

export function webAuthnErrorMessage(error: unknown, context: "enroll" | "verify"): string {
  if (error && typeof error === "object" && "name" in error) {
    const name = String((error as { name: unknown }).name);
    if (name === "NotAllowedError" || name === "AbortError") {
      return context === "enroll"
        ? "Authenticator registration was cancelled or timed out. Try again when ready."
        : "Authenticator verification was cancelled or timed out. Try again when ready.";
    }
    if (name === "InvalidStateError") {
      return "This authenticator is already enrolled for your operator account. Use a different device or security key.";
    }
    if (name === "NotSupportedError" || name === "SecurityError") {
      return "This browser or origin cannot run WebAuthn authenticators for this request.";
    }
  }
  return context === "enroll"
    ? "Could not complete authenticator registration. Try again."
    : "Could not complete authenticator verification. Try again.";
}
