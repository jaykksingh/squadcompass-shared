# @jaysingh86/contracts

The values the SquadCompass API and its clients must agree on, generated from the API source.

```bash
npm install @jaysingh86/contracts
```

```ts
import { readBackendErrorCode, isKnownErrorCode, GATE_ERROR_CODES, TELEMETRY_CORE_FIELDS, BRAND } from '@jaysingh86/contracts';

const code = readBackendErrorCode(error.response?.data); // 'SHIFT_FULL' | null
if (code === GATE_ERROR_CODES.SHIFT_FULL) { /* ... */ }
```

## Contents

- **Error codes:** every exported `*_ERROR_CODE` / `*_ERROR_CODES` map in the API's `src/constants` (for example `GATE_ERROR_CODES`, `CHECKIN_ERROR_CODES`). Also `ALL_ERROR_CODES` (each code once), the `ErrorCode` type and `isKnownErrorCode()`.
- **`readBackendErrorCode(body)`:** reads the code from either shape the API sends. When a call site omits the code, `error.code` holds the numeric HTTP status and the real code is in `error.details.code`. A number is never returned as a code.
- **Telemetry:** `TELEMETRY_*_FIELDS`, `TELEMETRY_EVENTS`, `TELEMETRY_FLOW_NAMES` and the other field-name maps. Dashboards query these strings, so they are added to, never renamed.
- **Brand:** `BRAND` and `interpolateBrand()`.

## Updating

Don't edit `src/generated/`. Change the API, then run `npm run generate -- --backend <api checkout>` from the repo root. Removing or renaming a code is a breaking change, so it needs a major version.
