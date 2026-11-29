import { ApiError } from '../api/ApiError';
import { el } from '../i18n/el';
import { errorMessage } from '../i18n/errors';

type Descriptor = { id: string; type: string; transports?: string[] | null };

/** The options as the server sends them: binary values are base64url text and unused members may be null. */
export type PublicKeyJson = Record<string, unknown> & {
  challenge: string;
  user?: { id: string; name: string; displayName: string };
  excludeCredentials?: Descriptor[] | null;
  allowCredentials?: Descriptor[] | null;
};

/** The credential as the server reads it. */
export interface CredentialJson {
  id: string;
  rawId: string;
  type: string;
  authenticatorAttachment: string | null;
  clientExtensionResults: object;
  response: Record<string, string | string[]>;
}

export const passkeysSupported = (): boolean =>
  typeof window.PublicKeyCredential === 'function' && Boolean(navigator.credentials);

function decode(text: string): ArrayBuffer {
  const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0)).buffer;
}

function encode(buffer: ArrayBuffer): string {
  const binary = Array.from(new Uint8Array(buffer), (b) => String.fromCharCode(b)).join('');
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

const withoutNulls = (value: object) => Object.fromEntries(Object.entries(value).filter(([, v]) => v != null));

const descriptors = (list: Descriptor[] | null | undefined) =>
  list?.map((d) => ({ ...withoutNulls(d), id: decode(d.id) }));

function nativeOptions(json: PublicKeyJson) {
  return withoutNulls({
    ...json,
    challenge: decode(json.challenge),
    user: json.user && { ...json.user, id: decode(json.user.id) },
    excludeCredentials: descriptors(json.excludeCredentials),
    allowCredentials: descriptors(json.allowCredentials),
  });
}

/** A prompt that ends with no credential is one the user walked away from. */
const cancelled = () => new DOMException('No credential', 'NotAllowedError');

function toJson(credential: PublicKeyCredential, response: CredentialJson['response']): CredentialJson {
  return {
    id: credential.id,
    rawId: encode(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment,
    clientExtensionResults: credential.getClientExtensionResults(),
    response,
  };
}

export async function createPasskey(publicKey: PublicKeyJson): Promise<CredentialJson> {
  const credential = (await navigator.credentials.create({
    publicKey: nativeOptions(publicKey) as unknown as PublicKeyCredentialCreationOptions,
  })) as PublicKeyCredential | null;
  if (!credential) throw cancelled();
  const response = credential.response as AuthenticatorAttestationResponse;
  return toJson(credential, {
    clientDataJSON: encode(response.clientDataJSON),
    attestationObject: encode(response.attestationObject),
    transports: response.getTransports?.() ?? [],
  });
}

export async function getPasskey(publicKey: PublicKeyJson): Promise<CredentialJson> {
  const credential = (await navigator.credentials.get({
    publicKey: nativeOptions(publicKey) as unknown as PublicKeyCredentialRequestOptions,
  })) as PublicKeyCredential | null;
  if (!credential) throw cancelled();
  const response = credential.response as AuthenticatorAssertionResponse;
  return toJson(credential, {
    clientDataJSON: encode(response.clientDataJSON),
    authenticatorData: encode(response.authenticatorData),
    signature: encode(response.signature),
    ...(response.userHandle ? { userHandle: encode(response.userHandle) } : {}),
  });
}

/** The text for a failed ceremony or passkey request. */
export function passkeyMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'AbortError') return el.passkeys.cancelled;
    if (error.name === 'InvalidStateError') return el.passkeys.onThisDevice;
  }
  if (!(error instanceof ApiError)) return el.passkeys.failed;
  const { code, status } = error;
  switch (code) {
    case 'ACCOUNT_PENDING':
      return el.auth.notVerified;
    case 'REAUTH_REQUIRED':
      return el.oauth.reauth;
    case 'LAST_SIGN_IN_METHOD':
      return el.oauth.lastMethod;
  }
  // The shared text for this code speaks of password reset requests.
  if (status === 429) return el.errors.byStatus[429];
  if (status === null) return el.errors.network;
  if (status >= 500 || (code && Object.hasOwn(el.errors.byCode, code))) return errorMessage({ code, status });
  return el.passkeys.failed;
}
