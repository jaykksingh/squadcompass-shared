import { describe, expect, it } from 'vitest';
import {
  REDACTED,
  compareSemver,
  convertPolylinePrecision,
  csvCell,
  decodePolyline,
  encodePolyline,
  hasValidCoords,
  haversineMeters,
  isAllowedExternalScheme,
  isHttpsUrl,
  isSafeLocalFileUri,
  isUuidLike,
  isUuidV4,
  isValidLatLng,
  isVersionBelow,
  maskPhone,
  parseCsvRows,
  parseUuidArray,
  redactEmail,
  redactName,
  redactPhone,
  redactSensitive,
  runWithConcurrency,
  suggestEmailFix,
  toCsv,
} from '../src';

describe('url safety', () => {
  it('allows only safe external schemes', () => {
    for (const ok of ['https://a.com', 'mailto:a@b.com', 'tel:+15555550100', 'sms:+15555550100', ' HTTPS://A.COM ']) {
      expect(isAllowedExternalScheme(ok)).toBe(true);
    }
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'http://a.com', 'file:///etc/passwd', 'intent://x', '', null]) {
      expect(isAllowedExternalScheme(bad)).toBe(false);
    }
    expect(isHttpsUrl('https://a.com')).toBe(true);
    expect(isHttpsUrl('http://a.com')).toBe(false);
  });

  it('accepts only clean local file URIs', () => {
    expect(isSafeLocalFileUri('file:///var/cache/doc.pdf')).toBe(true);
    expect(isSafeLocalFileUri('file:///var/cache/../secret')).toBe(false);
    expect(isSafeLocalFileUri('file:///var/cache/%2e%2e/secret')).toBe(false);
    expect(isSafeLocalFileUri('file://host/share/doc.pdf')).toBe(false);
    expect(isSafeLocalFileUri('file:///doc.pdf?x=1')).toBe(false);
  });

  it('validates ids and coordinates', () => {
    expect(isUuidV4('3f2b8c1e-9a4d-4e7f-8b2a-1c3d5e7f9a0b')).toBe(true);
    expect(isUuidV4('3f2b8c1e-9a4d-1e7f-8b2a-1c3d5e7f9a0b')).toBe(false);
    expect(isUuidLike('3f2b8c1e-9a4d-1e7f-8b2a-1c3d5e7f9a0b')).toBe(true);
    expect(isUuidLike('../../admin')).toBe(false);
    expect(parseUuidArray('["3f2b8c1e-9a4d-4e7f-8b2a-1c3d5e7f9a0b","x y"]')).toEqual([
      '3f2b8c1e-9a4d-4e7f-8b2a-1c3d5e7f9a0b',
    ]);
    expect(parseUuidArray('not json')).toEqual([]);
    expect(isValidLatLng(40.3, -74.6)).toBe(true);
    expect(isValidLatLng(91, 0)).toBe(false);
  });
});

describe('email typo', () => {
  it('suggests fixes for mistyped domains only', () => {
    expect(suggestEmailFix('Jane@Gmail.con')).toBe('Jane@gmail.com');
    expect(suggestEmailFix('a@gmsil.com')).toBe('a@gmail.com');
    expect(suggestEmailFix('a@yahooo.fr')).toBe('a@yahoo.fr');
    expect(suggestEmailFix('a@gmail.co')).toBe('a@gmail.com');
    expect(suggestEmailFix('a@company.co')).toBeNull();
    expect(suggestEmailFix('a@gmail.com')).toBeNull();
    expect(suggestEmailFix('not-an-email')).toBeNull();
  });
});

describe('semver', () => {
  it('compares versions', () => {
    expect(compareSemver('1.2.3', '1.2.4')).toBe(-1);
    expect(compareSemver('1.2', '1.2.0')).toBe(0);
    expect(compareSemver('1.10.0', '1.9.9')).toBe(1);
    expect(compareSemver('1.2.3-beta.1', '1.2.3')).toBe(0);
    expect(isVersionBelow('1.0.34', '1.0.35')).toBe(true);
    expect(isVersionBelow(null, '1.0.0')).toBe(false);
  });
});

describe('geo', () => {
  it('measures distance and validates coordinates', () => {
    const m = haversineMeters(40.7128, -74.006, 40.3573, -74.6672);
    expect(Math.round(m / 1000)).toBe(68);
    expect(hasValidCoords({ latitude: 0, longitude: 0 })).toBe(false);
    expect(hasValidCoords({ latitude: '40.1', longitude: '-74.2' })).toBe(true);
    expect(hasValidCoords({ latitude: '', longitude: '-74.2' })).toBe(false);
  });

  it('round-trips polylines', () => {
    const google = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';
    expect(decodePolyline(google, 5)).toEqual([
      [38.5, -120.2],
      [40.7, -120.95],
      [43.252, -126.453],
    ]);
    expect(encodePolyline(decodePolyline(google, 5), 5)).toBe(google);
    expect(convertPolylinePrecision(convertPolylinePrecision(google, 5, 6), 6, 5)).toBe(google);
    expect(() => decodePolyline('_p~iF~ps|U_', 5)).toThrow('Truncated polyline');
  });
});

describe('redaction', () => {
  it('masks personal data in free text', () => {
    const out = redactSensitive('call +1 (415) 555-2671 or mail john.doe@example.com, ssn 123-45-6789');
    expect(out).not.toContain('555-2671');
    expect(out).toContain('2671');
    expect(out).toContain('j***@example.com');
    expect(out).toContain(REDACTED);
    expect(out).not.toContain('6789');
    expect(redactSensitive('token eyJhbGciOiJIUzI1.eyJzdWIiOiIxMjM0.SflKxwRJSMeKKF2QT4')).toBe(`token ${REDACTED}`);
  });

  it('masks single values', () => {
    expect(redactEmail('john.doe@example.com')).toBe('j***@example.com');
    expect(redactPhone('+14155552671')).toBe('+1******2671');
    expect(redactName('Jane Smith')).toBe('J. S.');
    expect(maskPhone('(916) 094-5144')).toBe('(xxx) xxx-xxxx');
    expect(maskPhone('  ')).toBeNull();
  });
});

describe('concurrency', () => {
  it('limits calls in flight and keeps input order', async () => {
    let inFlight = 0;
    let peak = 0;
    const results = await runWithConcurrency([30, 10, 20, 5, 15], 2, async (ms, i) => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, ms));
      inFlight -= 1;
      if (i === 3) throw new Error('boom');
      return i;
    });
    expect(peak).toBe(2);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled', 'fulfilled', 'rejected', 'fulfilled']);
    expect(results[4]).toEqual({ status: 'fulfilled', value: 4 });
  });
});

describe('csv', () => {
  it('parses quoted fields, CRLF, BOM and blank lines', () => {
    const text = '﻿name,note\r\n"Doe, Jane","said ""hi""\nthen left"\r\n\r\nSam,\n';
    expect(parseCsvRows(text)).toEqual([
      ['name', 'note'],
      ['Doe, Jane', 'said "hi"\nthen left'],
      ['Sam', ''],
    ]);
  });

  it('writes cells safely and round-trips', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('-5 hrs')).toBe("'-5 hrs");
    expect(csvCell(-5)).toBe('-5');
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    expect(csvCell(null)).toBe('');
    const rows = [['a', 'b, c'], ['line\nbreak', '']];
    expect(parseCsvRows(toCsv(rows))).toEqual(rows);
  });
});
