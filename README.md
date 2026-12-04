# shared packages

Small TypeScript packages for everyday app work: money and date formatting, timezone-correct times, input guards, and a SonarQube gate pre-check. Use them in any project.

| Package | What it holds |
|---|---|
| [`@jaysingh86/format`](packages/format) | Money, `MM-DD-YYYY` dates, times in a place's own timezone, distances, durations. |
| [`@jaysingh86/utils`](packages/utils) | URL and id guards, email typo hints, semver, geo and polyline, log redaction, concurrency, CSV. |
| [`@jaysingh86/sonar-precheck`](packages/sonar-precheck) | CLI that predicts the SonarQube quality gate before a merge. |

The TypeScript packages have no runtime dependencies. They ship CommonJS, ESM and type definitions, and work in Node 18+, browsers, Next.js and React Native (Metro).

## Develop

```bash
npm install
npm run check      # typecheck, tests (run under three device timezones), build
```

The tests run three times: in your own timezone, in `Asia/Kolkata` and in `UTC`. A helper that reads the device's timezone instead of the place's fails at least one of those runs.

## Release

1. Bump `version` in the package's `package.json`. Before 1.0, a changed or removed export bumps the minor version.
2. `npm run check`
3. `npm publish -w packages/<name>`

## License

MIT
