/**
 * Masking for personal data before it reaches a log line. Ids, statuses, error codes
 * and timings are not personal data; log those as they are.
 */

export const REDACTED = '<redacted>';

const EMAIL_RE = /([A-Za-z0-9])([A-Za-z0-9._%+-]*)(@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/;
const EMAIL_RE_G = new RegExp(EMAIL_RE.source, 'g');
const PHONE_RE_G = /(\+?\d[\d\s\-()]{8,}\d)/g;
const JWT_RE_G = /\b[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const TWILIO_SID_RE_G = /\b(AC|SM|MM|SK|MG|CA|RE|IN|VE|XE)[a-fA-F0-9]{32}\b/g;
const LONG_TOKEN_RE_G = /\b[A-Za-z0-9_-]{32,}\b/g;
const GOOGLE_KEY_RE_G = /\bAIza[0-9A-Za-z_-]{35}\b/g;
const DATA_URL_RE_G = /data:[\w/+.-]+;base64,[A-Za-z0-9+/=]+/g;
// A separated 3-2-4 group only: a bare 9-digit number is indistinguishable from an id.
const SSN_RE_G = /\b\d{3}[-\s]\d{2}[-\s]\d{4}\b/g;

/** `john.doe@example.com` -> `j***@example.com`. */
export function redactEmail(value: unknown): string {
  if (value == null) return '';
  const str = String(value);
  const m = EMAIL_RE.exec(str);
  return m ? `${m[1]}***${m[3]}` : str;
}

/** Keeps a country-code hint and the last 4 digits: `+14155552671` -> `+1******2671`. */
export function redactPhone(value: unknown): string {
  if (value == null) return '';
  const str = String(value);
  const digits = str.replaceAll(/\D/g, '');
  if (digits.length < 7) return str;
  const last4 = digits.slice(-4);
  if (str.trim().startsWith('+') && digits.length >= 11) {
    const cc = digits.slice(0, digits.length - 10).slice(0, 3);
    return `+${cc}${'*'.repeat(Math.max(digits.length - cc.length - 4, 1))}${last4}`;
  }
  return `${'*'.repeat(Math.max(digits.length - 4, 1))}${last4}`;
}

/** An SSN / SIN is masked whole: its last 4 digits are themselves an identifier. */
export function redactSsn(value: unknown): string {
  if (value == null || value === '') return '';
  const str = String(value);
  return str.replaceAll(/\D/g, '').length < 9 ? str : REDACTED;
}

/** Any token-shaped value, masked whole. */
export function redactToken(value: unknown): string {
  return value == null || value === '' ? '' : REDACTED;
}

/** A coordinate rounded to 1 decimal (about 11 km). */
export function redactCoord(value: unknown): string {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n.toFixed(1) : REDACTED;
}

/** `lat,lng`, each rounded by {@link redactCoord}. */
export function redactLatLng(lat: unknown, lng?: unknown): string {
  return `${redactCoord(lat)},${redactCoord(lng)}`;
}

/** `Jane Smith` -> `J. S.` */
export function redactName(value: unknown): string {
  if (value == null) return '';
  const str = String(value).trim();
  return str ? str.split(/\s+/).map((p) => `${p.charAt(0).toUpperCase()}.`).join(' ') : '';
}

/**
 * Mask every known pattern inside free text (an SDK's error message, say): data URLs,
 * JWTs, API keys, Twilio SIDs, emails, long tokens, SSNs, then phone numbers. The order
 * matters: a dashed SSN would otherwise match the phone pattern and keep its last 4.
 */
export function redactSensitive(value: unknown): string {
  if (value == null) return '';
  let str: string;
  if (typeof value === 'string') str = value;
  else if (value instanceof Error) str = value.message ?? '';
  else {
    try {
      str = JSON.stringify(value) ?? String(value);
    } catch {
      str = String(value);
    }
  }
  return str
    .replaceAll(DATA_URL_RE_G, REDACTED)
    .replaceAll(JWT_RE_G, REDACTED)
    .replaceAll(GOOGLE_KEY_RE_G, REDACTED)
    .replaceAll(TWILIO_SID_RE_G, REDACTED)
    .replaceAll(EMAIL_RE_G, (_m, first: string, _body: string, domain: string) => `${first}***${domain}`)
    .replaceAll(LONG_TOKEN_RE_G, REDACTED)
    .replaceAll(SSN_RE_G, REDACTED)
    .replaceAll(PHONE_RE_G, (m) => redactPhone(m));
}

/** Every digit shown as `x`, formatting kept: `(916) 094-5144` -> `(xxx) xxx-xxxx`. `null` when empty. */
export function maskPhone(phone: string | null | undefined): string | null {
  if (typeof phone !== 'string') return null;
  const trimmed = phone.trim();
  return trimmed.length === 0 ? null : trimmed.replaceAll(/\d/g, 'x');
}
