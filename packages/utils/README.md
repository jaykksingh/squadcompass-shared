# @jaysingh86/utils

Small helpers with no runtime dependencies. They work the same in Node, the browser and React Native.

```bash
npm install @jaysingh86/utils
```

| Area | Exports |
|---|---|
| URL and id guards | `isAllowedExternalScheme` (https, mailto, tel, sms only), `isHttpsUrl`, `isSafeLocalFileUri`, `urlScheme`, `isUuidV4`, `isUuidLike`, `parseUuidArray`, `isValidLatLng` |
| Email | `suggestEmailFix('a@gmail.con')` gives `'a@gmail.com'` |
| Versions | `compareSemver`, `isVersionBelow` |
| Geo | `haversineMeters`, `hasValidCoords` (refuses `(0, 0)`), `decodePolyline`, `encodePolyline`, `convertPolylinePrecision` |
| Log redaction | `redactSensitive` (free text), `redactEmail`, `redactPhone`, `redactSsn`, `redactToken`, `redactCoord`, `redactLatLng`, `redactName`, `maskPhone` |
| Concurrency | `runWithConcurrency(items, limit, worker)` gives settled results in input order |
| CSV | `parseCsvRows` (quotes, embedded newlines, CRLF, BOM), `csvCell` (blocks spreadsheet formula injection), `toCsv` |

The URL guards only answer yes or no. Open the link with your platform's own API (`Linking.openURL`, `window.open`).
