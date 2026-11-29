import { el } from '../i18n/el';

const names = new Map([
  ['google', 'Google'],
  ['github', 'GitHub'],
  ['microsoft', 'Microsoft'],
]);

/** The display name of a known provider slug; anything else, such as a crafted query value, is null. */
export function providerName(slug: string | null | undefined): string | null {
  return names.get(slug ?? '') ?? null;
}

/** The text for an error code of a provider sign-in or an account change. Input is never echoed. */
export function oauthMessage(code: string, provider?: string | null): string {
  const name = providerName(provider);
  const shown = name ?? el.oauth.generic;
  switch (code) {
    case 'OAUTH_CANCELLED':
      return el.oauth.cancelled(shown);
    case 'OAUTH_FLOW_EXPIRED':
      return el.oauth.flowExpired;
    case 'OAUTH_EMAIL_IN_USE':
      return name ? el.oauth.emailInUse(name) : el.oauth.emailInUseGeneric;
    case 'OAUTH_IDENTITY_IN_USE':
      return el.oauth.identityInUse;
    case 'OAUTH_NOT_ALLOWED':
      return el.oauth.notAllowed;
    case 'OAUTH_PROVIDER_ALREADY_LINKED':
      return el.oauth.alreadyLinked;
    case 'LAST_SIGN_IN_METHOD':
      return el.oauth.lastMethod;
    case 'REAUTH_REQUIRED':
      return el.oauth.reauth;
    case 'ACCOUNT_PENDING':
      return el.auth.notVerified;
    case 'TOO_MANY_REQUESTS':
      return el.errors.byCode.TOO_MANY_REQUESTS;
    default:
      return el.oauth.failed(shown);
  }
}
