import { describe, expect, it } from 'vitest';
import {
  ALL_ERROR_CODES,
  BRAND,
  GATE_ERROR_CODES,
  TELEMETRY_CORE_FIELDS,
  TELEMETRY_HTTP_FIELDS,
  interpolateBrand,
  isKnownErrorCode,
  readBackendErrorCode,
} from '../src';

describe('readBackendErrorCode', () => {
  it('reads the outer string code', () => {
    expect(readBackendErrorCode({ error: { code: 'SHIFT_FULL' } })).toBe('SHIFT_FULL');
  });

  it('falls back to details.code when the outer code is the HTTP status', () => {
    expect(readBackendErrorCode({ error: { code: 409, details: { code: 'EMAIL_ALREADY_REGISTERED' } } })).toBe(
      'EMAIL_ALREADY_REGISTERED',
    );
  });

  it('never returns a numeric status as a code', () => {
    expect(readBackendErrorCode({ error: { code: 422 } })).toBeNull();
    expect(readBackendErrorCode({ error: { code: '' } })).toBeNull();
    expect(readBackendErrorCode(undefined)).toBeNull();
    expect(readBackendErrorCode({ error: null })).toBeNull();
  });
});

describe('error codes', () => {
  it('lists each code once, sorted', () => {
    expect(ALL_ERROR_CODES.length).toBeGreaterThan(100);
    expect(new Set(ALL_ERROR_CODES).size).toBe(ALL_ERROR_CODES.length);
    expect([...ALL_ERROR_CODES]).toEqual([...ALL_ERROR_CODES].sort());
  });

  it('includes every value of every generated map', () => {
    for (const code of Object.values(GATE_ERROR_CODES)) expect(isKnownErrorCode(code)).toBe(true);
    expect(isKnownErrorCode('NOT_A_REAL_CODE_123')).toBe(false);
    expect(isKnownErrorCode(409)).toBe(false);
  });
});

describe('telemetry and brand', () => {
  it('keeps the field names the dashboards query', () => {
    expect(TELEMETRY_CORE_FIELDS.TRACE_ID).toBe('trace_id');
    expect(TELEMETRY_CORE_FIELDS.ERROR_CODE).toBe('error_code');
    expect(TELEMETRY_HTTP_FIELDS.STATUS_CODE).toBe('http.status_code');
  });

  it('names the product SquadCompass', () => {
    expect(BRAND.NAME).toBe('SquadCompass');
    expect(interpolateBrand('Welcome to {{ brand_name }}')).toBe('Welcome to SquadCompass');
  });
});
