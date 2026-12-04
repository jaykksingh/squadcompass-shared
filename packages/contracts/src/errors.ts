import { ALL_ERROR_CODES, type ErrorCode } from './generated/error-codes';

/**
 * The error envelope the API sends: `{ error: { code, message, details } }`.
 *
 * `error.code` is NOT always a string. The API's `ApiResponse.error(res, message,
 * details, status, code?)` takes the code as an optional fifth argument; a call site
 * that omits it leaves the numeric HTTP status in `error.code`, and the real code
 * rides in `error.details.code`. Read it with {@link readBackendErrorCode}.
 */
export interface ApiErrorBody {
  message?: string;
  error?: {
    code?: string | number;
    message?: string;
    details?: { code?: string | number; message?: string } | null;
  } | null;
}

/**
 * The API's string error code from either shape it ships in, or `null`.
 *
 * A numeric `error.code` is the HTTP status, not a code: it is discarded rather than
 * stringified, so `'409'` can never be mistaken for a real code.
 */
export function readBackendErrorCode(body: ApiErrorBody | null | undefined): string | null {
  const outer = body?.error?.code;
  if (typeof outer === 'string' && outer.length > 0) return outer;
  const nested = body?.error?.details?.code;
  if (typeof nested === 'string' && nested.length > 0) return nested;
  return null;
}

const KNOWN: ReadonlySet<string> = new Set(ALL_ERROR_CODES);

/** True when `value` is a code the API is known to send (see `ALL_ERROR_CODES`). */
export function isKnownErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && KNOWN.has(value);
}
