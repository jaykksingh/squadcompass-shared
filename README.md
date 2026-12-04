# squadcompass-shared

Shared packages for the SquadCompass apps (mobile, API, admin, business web, website), so the same rule is written once instead of copied into each repo.

| Package | What it holds |
|---|---|
| [`@jaykksingh/contracts`](packages/contracts) | API error codes, telemetry field names, brand constants, and `readBackendErrorCode`. Generated from the API source. |
| [`@jaykksingh/format`](packages/format) | Money, `MM-DD-YYYY` dates, venue-timezone time, distances, hours worked. |
| [`@jaykksingh/utils`](packages/utils) | URL and id guards, email typo hints, semver, geo and polyline, log redaction, concurrency, CSV. |
| [`@jaykksingh/sonar-precheck`](packages/sonar-precheck) | CLI that predicts the SonarQube quality gate before a merge. |

The TypeScript packages have no runtime dependencies. They ship CommonJS, ESM and type definitions, and work in Node 18+, Next.js and React Native (Metro).

## Develop

```bash
npm install
npm run check      # typecheck, tests (run under three device timezones), build
```

The tests run three times: in your own timezone, in `Asia/Kolkata` and in `UTC`. A helper that reads device time instead of venue time fails at least one of those runs.

## Regenerate the contracts

`@jaykksingh/contracts` is copied from the API, never edited by hand:

```bash
npm run generate -- --backend ../gigshift-backend-api
npm test
```

The header of each generated file names the API branch and commit it came from.

## Release

1. Bump `version` in the package's `package.json`. Any changed or removed export is a major version.
2. `npm run check`
3. `npm publish -w packages/<name>`
