# @jaykksingh/sonar-precheck

Predicts whether a SonarQube quality gate will pass before you merge. It lints the files your branch changes with the gate's rules: SonarSource's `eslint-plugin-sonarjs`, plus the core ESLint, typescript-eslint, react, jsx-a11y, unicorn and import rules that SonarJS wraps.

It is built for a gate that fails on any HIGH, MEDIUM or BLOCKER issue, or on any reliability or security issue. SonarQube Community edition can't analyze pull requests, so without a check like this the first sign of a problem is a failed deploy.

## Run it

```bash
npm install -D @jaykksingh/sonar-precheck
npx sonar-precheck                                     # this branch vs origin/development
npx sonar-precheck --base origin/main
npx sonar-precheck --project <sonar project key>       # also list issues already open on the server
```

| Setting | From (first one found) |
|---|---|
| Base branch | `--base`, `SONAR_PRECHECK_BASE`, `origin/development` |
| Server URL | `--host`, `SONAR_HOST_URL`, `sonar.host.url` in `sonar-project.properties` |
| Token | `SONAR_TOKEN`, `--token-file`, `~/.sonar-token` (never commit it) |

The type-aware rules need your project's `node_modules` installed. The tool runs with a 4 GB heap.

Exit codes: `0` the gate should pass, `1` findings, `2` a setup problem.

## Output

| Section | Meaning |
|---|---|
| In changed lines | Your change adds these. Fix them before merging. |
| Elsewhere in the changed files | Already in a file you touched. They still fail the gate. |
| Possible | The local rule is stricter than the server. Worth a look; not counted. |
| Open issues on the server | Already on the base branch. They fail the deploy too. |
| Fixed by this change | Open on the server, but this change removes them. Not counted. |

With `--server-issues advisory`, issues already on the server are listed without failing the run.

In GitHub Actions, findings are also posted as annotations on the PR diff.

## How it matches the server

- `rules/gate-rules.json` holds the TS/JS rules from the "Sonar way" profile that can fail the gate.
- `rules/rspec-map.json` and `rules/external-map.json` map those rules to ESLint rules.
- Every sonarjs rule also runs from `eslint-plugin-sonarjs@3.0.5`, the last release before SonarJS 11.7.1 (SonarQube 25.12), because newer plugin releases relax some rules. If your server is newer, pin the release before its analyzer.
- Every dependency is pinned to an exact version. A patch release of `eslint-plugin-sonarjs` or `typescript-eslint` can change what is reported, and this tool's job is to agree with the server.
- It honors `sonar-project.properties`: test inclusions, exclusions and ignored rules.
- A finding on an unchanged line that the server doesn't report is dropped, and new findings of that rule are downgraded to "possible".

If your quality profile changes, re-export it with `api/rules/search?qprofile=<profile key>&activation=true&impactSeverities=HIGH,MEDIUM,BLOCKER&f=name,params,actives` and rebuild `rules/gate-rules.json`.
