#!/usr/bin/env node
// Sonar pre-merge check: predicts a SonarQube quality gate before the merge.
//
// The dev gate (SonarQube Community, main branch only) fails on ANY open
// HIGH / MEDIUM / BLOCKER issue, and on ANY reliability or security issue even
// at LOW severity (rating conditions), overall, not just new code. Community edition
// cannot analyze PRs, so a problem only shows up as a failed deploy after the
// promotion merges. This lints the files a branch changes with the same rules,
// using SonarSource's eslint-plugin-sonarjs plus the upstream rules SonarJS wraps
// (rules/external-map.json). See README.md; most people run it via the `sonar-precheck` command.
//
// usage:
//   node precheck.mjs --dir <checkout at the head to check> --base <ref> [--project <sonar key>] [--host <url>] [--all]
//     --dir      a checkout whose HEAD is the code to check, with node_modules installed
//     --base     the ref the branch merges into, e.g. origin/development
//     --project  Sonar project key; with SONAR_TOKEN set (or --token-file), also lists
//                issues already open on the server and the current gate status
//     --host     SonarQube URL; else SONAR_HOST_URL, else sonar.host.url in sonar-project.properties
//     --server-issues advisory
//                list issues already open on the server without counting them in the
//                exit code (PRs into an integration branch: they are not that PR's doing)
//     --all      lint every TS/JS file, not just changed ones (slow)
//     --files    comma-separated repo-relative files to lint instead of the diff
//
// In GitHub Actions, findings are also emitted as annotations on the PR diff.
// Exit code: 0 = nothing that would fail the gate, 1 = findings, 2 = usage/setup error.

import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint, Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import sonarjs from 'eslint-plugin-sonarjs';
// The server runs SonarJS 11.7.1 (SonarQube 25.12). Newer plugin releases relax
// some rules: 3.0.6+ stopped flagging `flag ? 'a' : 'b'` under S2301, which the
// server still raises. Every sonarjs rule
// therefore also runs from 3.0.5, the last release before the server's analyzer,
// and a finding from either copy counts. Pinned exactly: a caret would drift.
import sonarjsServer from 'sonarjs-server';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import unicorn from 'eslint-plugin-unicorn';
import importPlugin from 'eslint-plugin-import';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SOURCE_RE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
const EXCLUDE_RE = /(^|\/)(node_modules|\.next|coverage|k8s|dist|build)\//;

// Server-side rule parameters (from the "Sonar way" profile) for plugin rules.
const SONARJS_OPTIONS = {
  S3776: [15],
  S1479: [30],
  S5843: [{ threshold: 20 }],
  S2004: [{ threshold: 4 }],
};

function parseArgs(argv) {
  const out = {};
  const rest = [...argv];
  while (rest.length) {
    const a = rest.shift();
    if (a === '--all') out.all = true;
    else if (a.startsWith('--')) out[a.slice(2)] = rest.shift();
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (!args.dir || !args.base) {
  console.error('usage: node precheck.mjs --dir <checkout> --base <ref> [--project <key>] [--all]');
  process.exit(2);
}
const dir = path.resolve(args.dir);
const git = (...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

// ---- rules ---------------------------------------------------------------
const gateRules = JSON.parse(readFileSync(path.join(HERE, 'rules', 'gate-rules.json'), 'utf8'));
const rspecMap = JSON.parse(readFileSync(path.join(HERE, 'rules', 'rspec-map.json'), 'utf8'));
const externalMap = JSON.parse(readFileSync(path.join(HERE, 'rules', 'external-map.json'), 'utf8'));

const plugins = {
  sonarjs,
  'sonarjs-server': sonarjsServer,
  '@typescript-eslint': tseslint.plugin,
  react,
  'react-hooks': reactHooks,
  'jsx-a11y': jsxA11y,
  unicorn,
  import: importPlugin,
};

function ruleMeta(name) {
  const slash = name.lastIndexOf('/');
  if (slash === -1) return {}; // core ESLint rules never need type information
  const plugin = plugins[name.slice(0, slash)];
  return plugin?.rules?.[name.slice(slash + 1)]?.meta ?? {};
}

function ruleExists(name) {
  const slash = name.lastIndexOf('/');
  if (slash === -1) return true;
  return Boolean(plugins[name.slice(0, slash)]?.rules?.[name.slice(slash + 1)]);
}

// Validate a rule + options against its schema by linting a trivial snippet.
const probe = new Linter({ configType: 'flat' });
function validConfig(name, options) {
  try {
    probe.verify('const a = 1;\n', [
      {
        languageOptions: { parser: tseslint.parser },
        settings: { react: { version: '18.3.0' } },
        plugins,
        rules: { [name]: ['error', ...options] },
      },
    ]);
    return true;
  } catch {
    return false;
  }
}

// Local rules the server has never raised on either project (checked against its
// full issue history 2026-10-30): shown as "possible", left out of the exit code.
// S1186 (methods only) and S7721 (no arrow functions) are tuned in external-map.json
// to match what the server does raise.
const STRICTER_LOCALLY = new Set(['S2189', 'S3403', 'S3800']);

// Sonar's S6479 flags keys built only from the index (`seg-${i}`), not keys that
// also carry data (`${step.what}-${i}`).
function serverWouldSkip(id, file, line) {
  if (id !== 'S6479') return false;
  const text = readFileSync(path.join(dir, file), 'utf8').split('\n')[line - 1] ?? '';
  const key = text.match(/key=\{`([^`]*)`\}/);
  return Boolean(key && (key[1].match(/\$\{/g) ?? []).length > 1);
}

const ruleToRspec = {};
const rules = {};
const skipped = [];
for (const r of gateRules) {
  let name;
  let options = [];
  if (rspecMap[r.id]) {
    name = `sonarjs/${rspecMap[r.id]}`;
    options = SONARJS_OPTIONS[r.id] ?? [];
  } else if (externalMap[r.id]) {
    [name, ...options] = externalMap[r.id];
  } else {
    continue; // Angular-only or intentionally omitted
  }
  if (!ruleExists(name)) {
    skipped.push(`${r.id} (${name}: not in installed plugin)`);
    continue;
  }
  // Type-aware rules can't run in the probe (no tsconfig), so trust their config.
  if (!ruleMeta(name)?.docs?.requiresTypeChecking && !validConfig(name, options)) {
    if (options.length && validConfig(name, [])) options = [];
    else {
      skipped.push(`${r.id} (${name}: invalid config)`);
      continue;
    }
  }
  rules[name] = ['error', ...options];
  ruleToRspec[name] = r;
  if (name.startsWith('sonarjs/')) {
    const serverName = `sonarjs-server/${name.slice('sonarjs/'.length)}`;
    const typeAware = ruleMeta(serverName)?.docs?.requiresTypeChecking;
    if (ruleExists(serverName) && (typeAware || validConfig(serverName, options))) {
      rules[serverName] = ['error', ...options];
      ruleToRspec[serverName] = r;
    }
  }
}
const untypedRules = Object.fromEntries(
  Object.entries(rules).filter(([name]) => !ruleMeta(name)?.docs?.requiresTypeChecking),
);

function reactVersion() {
  try {
    const pkg = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'));
    const v = pkg.dependencies?.react ?? pkg.devDependencies?.react;
    return v ? v.replace(/^[^\d]*/, '') : '18.3.0';
  } catch {
    return '18.3.0';
  }
}

function makeConfig(typed) {
  return [
    {
      files: ['**/*.{ts,tsx,js,jsx,mjs,cjs}'],
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: {
          ecmaFeatures: { jsx: true },
          ...(typed ? { projectService: true, tsconfigRootDir: dir } : {}),
        },
      },
      linterOptions: { reportUnusedDisableDirectives: 'off', noInlineConfig: true },
      settings: { react: { version: reactVersion() } },
      plugins,
      rules: typed ? rules : untypedRules,
    },
  ];
}

// ---- files ---------------------------------------------------------------
let files;
const changedLines = new Map();
if (args.files) {
  args.all = true; // explicit list: every line counts
  files = args.files.split(',').map((f) => f.trim()).filter(Boolean);
} else if (args.all) {
  files = git('ls-files').split('\n').filter((f) => SOURCE_RE.test(f) && !EXCLUDE_RE.test(f));
} else {
  files = git('diff', '--name-only', '--diff-filter=ACMR', `${args.base}...HEAD`)
    .split('\n')
    .filter((f) => SOURCE_RE.test(f) && !EXCLUDE_RE.test(f));
  const diff = git('diff', '-U0', '--diff-filter=ACMR', `${args.base}...HEAD`, '--', ...(files.length ? files : ['.']));
  let current = null;
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) {
      current = line.startsWith('+++ b/') ? line.slice(6) : null;
      if (current) changedLines.set(current, []);
    } else if (current && line.startsWith('@@')) {
      const m = line.match(/\+(\d+)(?:,(\d+))?/);
      const start = Number(m[1]);
      const count = m[2] === undefined ? 1 : Number(m[2]);
      if (count > 0) changedLines.get(current).push([start, start + count - 1]);
    }
  }
}
// Honor the repo's sonar-project.properties: test files (sonar.test.inclusions) get
// no gate issues on the server, exclusions aren't analyzed, and multicriteria
// ignores suppress a rule on matching files.
function readSonarProps() {
  const p = path.join(dir, 'sonar-project.properties');
  if (!existsSync(p)) return {};
  const props = {};
  for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([^#=\s][^=]*?)\s*=\s*(.*)$/);
    if (m) props[m[1]] = m[2].trim();
  }
  return props;
}
function globToRegex(glob) {
  let re = '';
  let i = 0;
  while (i < glob.length) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      re += '.*';
      i += glob[i + 2] === '/' ? 3 : 2;
      continue;
    }
    if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replaceAll(/[.+^${}()|[\]\\]/g, String.raw`\$&`);
    i++;
  }
  return new RegExp(`^${re}$`);
}
const sonarProps = readSonarProps();
const globList = (key) => (sonarProps[key] ?? '').split(',').map((g) => g.trim()).filter(Boolean).map(globToRegex);
const testRes = globList('sonar.test.inclusions');
const exclusionRes = globList('sonar.exclusions');
const ignores = (sonarProps['sonar.issue.ignore.multicriteria'] ?? '')
  .split(',')
  .map((k) => k.trim())
  .filter(Boolean)
  .map((k) => ({
    rule: (sonarProps[`sonar.issue.ignore.multicriteria.${k}.ruleKey`] ?? '').split(':').pop(),
    file: globToRegex(sonarProps[`sonar.issue.ignore.multicriteria.${k}.resourceKey`] ?? '**'),
  }));
const isIgnored = (id, file) => ignores.some((ig) => (ig.rule === '*' || ig.rule === id) && ig.file.test(file));

// sonar.sources limits what the server analyzes at all (the API sets `src`); with
// none set, the scanner analyzes the whole checkout.
const sourceDirs = (sonarProps['sonar.sources'] ?? '')
  .split(',')
  .map((s) => s.trim().replace(/^\.\/?/, '').replace(/\/$/, ''))
  .filter(Boolean);
const inSources = (f) => sourceDirs.length === 0 || sourceDirs.some((s) => f === s || f.startsWith(`${s}/`));

const testFilesSkipped = files.filter((f) => testRes.some((re) => re.test(f)));
files = files.filter(
  (f) =>
    existsSync(path.join(dir, f)) &&
    inSources(f) &&
    !testRes.some((re) => re.test(f)) &&
    !exclusionRes.some((re) => re.test(f)),
);

const isChanged = (file, line) =>
  args.all || (changedLines.get(file) ?? []).some(([a, b]) => line >= a && line <= b);

// ---- lint ----------------------------------------------------------------
const typedLinter = new ESLint({ cwd: dir, overrideConfigFile: true, overrideConfig: makeConfig(true) });
const untypedLinter = new ESLint({ cwd: dir, overrideConfigFile: true, overrideConfig: makeConfig(false) });

const findings = [];
const analyzerNotes = [];
// file → linted with type info? Only files that linted with no analyzer or
// parse error, so "no finding here" can be trusted for them.
const lintedCleanly = new Map();
// every `file|rule` the lint raised, before the skip/ignore filters below.
const foundAnywhere = new Set();
for (const file of files) {
  const abs = path.join(dir, file);
  let result;
  let typed = true;
  try {
    [result] = await typedLinter.lintFiles([abs]);
    if (result.messages.some((m) => m.fatal && /parserOptions|project/i.test(m.message))) throw new Error('not in tsconfig');
  } catch {
    typed = false;
    try {
      [result] = await untypedLinter.lintFiles([abs]);
    } catch (e) {
      analyzerNotes.push(`${file}: analyzer error: ${e.message.split('\n')[0]}`);
      continue;
    }
  }
  if (!typed) analyzerNotes.push(`${file}: linted without type info (type-aware rules skipped)`);
  if (!result.messages.some((m) => m.fatal)) lintedCleanly.set(file, typed);
  for (const m of result.messages) {
    if (m.fatal) {
      analyzerNotes.push(`${file}:${m.line}: parse error: ${m.message}`);
      continue;
    }
    const r = ruleToRspec[m.ruleId];
    if (r) foundAnywhere.add(`${file}|${r.id}`);
    if (!r || serverWouldSkip(r.id, file, m.line) || isIgnored(r.id, file)) continue;
    // Both sonarjs copies usually agree; report each rule + line once.
    if (findings.some((f) => f.id === r.id && f.file === file && f.line === m.line)) continue;
    findings.push({
      id: r.id,
      impact: r.imp,
      file,
      line: m.line,
      message: m.message,
      isNew: isChanged(file, m.line),
      possible: STRICTER_LOCALLY.has(r.id),
    });
  }
}

// ---- server --------------------------------------------------------------
const sonarHost = (args.host ?? process.env.SONAR_HOST_URL ?? sonarProps['sonar.host.url'] ?? '').replace(/\/+$/, '');
let token = process.env.SONAR_TOKEN;
if (!token && args['token-file'] && existsSync(args['token-file'])) token = readFileSync(args['token-file'], 'utf8').trim();

async function sonar(apiPath) {
  const credentials = Buffer.from(`${token}:`).toString('base64');
  const res = await fetch(`${sonarHost}/api/${apiPath}`, {
    headers: { Authorization: `Basic ${credentials}` },
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${apiPath}`);
  return res.json();
}

let serverIssues = [];
let gate = null;
let serverError = null;
if (args.project && token && !sonarHost) serverError = 'no Sonar server URL; pass --host, set SONAR_HOST_URL, or add sonar.host.url to sonar-project.properties';
if (args.project && token && sonarHost) {
  try {
    gate = (await sonar(`qualitygates/project_status?projectKey=${encodeURIComponent(args.project)}`)).projectStatus;
    // The gate fails on any HIGH/MEDIUM/BLOCKER issue, and its reliability and
    // security ratings fail on any reliability or security issue, even a LOW one.
    const base = `issues/search?componentKeys=${encodeURIComponent(args.project)}&resolved=false&ps=500`;
    const bySeverity = await sonar(`${base}&impactSeverities=HIGH,MEDIUM,BLOCKER`);
    const byQuality = await sonar(`${base}&impactSoftwareQualities=RELIABILITY,SECURITY`);
    const seen = new Set();
    const issues = [...bySeverity.issues, ...byQuality.issues].filter((i) => !seen.has(i.key) && seen.add(i.key));
    serverIssues = issues.map((i) => ({
      id: i.rule.split(':')[1],
      impact: (i.impacts ?? []).map((x) => `${x.softwareQuality[0]}:${x.severity}`).join(','),
      file: i.component.split(':').pop(),
      line: i.line,
      message: i.message,
    }));
  } catch (e) {
    serverError = e.message;
  }
}

// Self-calibration against the server: a finding on an unchanged line that the
// server does not report (same file + rule) is something this local rule sees
// and the server doesn't. Drop it, and treat new findings of that rule in that
// repo as "possible" rather than blocking.
const localOnly = [];
if (gate && !args.all) {
  const onServer = new Set(serverIssues.map((i) => `${i.file}|${i.id}`));
  const divergentRules = new Set();
  for (const f of findings) {
    if (!f.isNew && !onServer.has(`${f.file}|${f.id}`)) {
      localOnly.push(f);
      divergentRules.add(f.id);
    }
  }
  for (const f of findings) if (f.isNew && divergentRules.has(f.id)) f.possible = true;
}
const kept = findings.filter((f) => !localOnly.includes(f));
const possible = kept.filter((f) => f.possible);
const blocking = kept.filter((f) => !f.possible);
const newF = blocking.filter((f) => f.isNew);
const oldF = blocking.filter((f) => !f.isNew);

// an issue open on the server that this change removes. The server only
// re-analyzes after the merge, so without this a Sonar fix into development fails
// on the very issue it fixes. "Fixed here" needs all three: its file linted cleanly
// in this run, its rule ran on that file (type-aware rules only with type info), and
// the lint of HEAD raises that rule nowhere in the file. Anything less stays counted.
// The deploy's own SonarQube gate still has the final say after the merge.
const typedRuleIds = new Set(Object.keys(rules).map((n) => ruleToRspec[n].id));
const untypedRuleIds = new Set(Object.keys(untypedRules).map((n) => ruleToRspec[n].id));
const fixedHere = serverIssues.filter((i) => {
  if (!lintedCleanly.has(i.file)) return false;
  const ran = lintedCleanly.get(i.file) ? typedRuleIds : untypedRuleIds;
  return ran.has(i.id) && !foundAnywhere.has(`${i.file}|${i.id}`);
});
const stillOpen = serverIssues.filter((i) => !fixedHere.includes(i));

// ---- report --------------------------------------------------------------
const fmt = (f) => `  ${f.id.padEnd(6)} ${f.impact.padEnd(16)} ${f.file}:${f.line}  ${f.message}`;
const scope = args.all ? '(all files)' : `HEAD vs ${args.base}`;
const ruleCount = new Set(Object.values(ruleToRspec).map((r) => r.id)).size;
const unavailable = skipped.length ? `, ${skipped.length} unavailable` : '';
console.log(`Sonar pre-merge check: ${path.basename(dir)}  ${scope}`);
console.log(`  ${files.length} file(s) linted with ${ruleCount} gate rules${unavailable}`);
if (testFilesSkipped.length) console.log(`  ${testFilesSkipped.length} test file(s) skipped (sonar.test.inclusions: the server raises no gate issues there)`);
if (localOnly.length) console.log(`  ${localOnly.length} finding(s) on unchanged lines dropped: the server doesn't report them (rules: ${[...new Set(localOnly.map((f) => f.id))].join(', ')})`);
console.log(`\nIn changed lines (this change would add these): ${newF.length}`);
newF.forEach((f) => console.log(fmt(f)));
if (oldF.length) {
  console.log(`\nElsewhere in the changed files (already there; also count against the gate): ${oldF.length}`);
  oldF.forEach((f) => console.log(fmt(f)));
}
if (possible.length) {
  console.log(`\nPossible (the local rule is stricter than the server; worth a look, not counted): ${possible.length}`);
  possible.forEach((f) => console.log(fmt(f)));
}
const serverAdvisory = args['server-issues'] === 'advisory';
if (gate) {
  console.log(`\nServer gate now: ${gate.status}`);
  for (const c of gate.conditions.filter((c) => c.status !== 'OK'))
    console.log(`  ${c.metricKey} ${c.comparator} ${c.errorThreshold}: actual ${c.actualValue}`);
  console.log(
    `Open issues on the server that fail the gate: ${stillOpen.length}` +
      (stillOpen.length && serverAdvisory ? ' (listed only: they are already on development, not added by this change)' : ''),
  );
  stillOpen.forEach((f) => console.log(fmt(f)));
  if (fixedHere.length) {
    console.log(
      `\nFixed by this change (open on the server, not found in this code; not counted): ${fixedHere.length}` +
        '\n  The server lists them until it analyzes the merged code. Line numbers are from that older analysis.',
    );
    fixedHere.forEach((f) => console.log(fmt(f)));
  }
} else if (args.project) {
  // Without the server half, issues already open on development are not listed,
  // and those fail the deploy just the same. Say so loudly rather than look clean.
  console.log(
    `\nINCOMPLETE: the Sonar server was not queried (${serverError ?? 'no SONAR_TOKEN; set it or put the token in ~/.sonar-token'}).` +
      '\nIssues already open on development are not listed.',
  );
}
if (analyzerNotes.length) {
  console.log('\nNotes:');
  analyzerNotes.forEach((n) => console.log(`  ${n}`));
}
if (skipped.length) console.log(`\nRules not checked locally: ${skipped.join('; ')}`);

if (process.env.GITHUB_ACTIONS) {
  // Workflow commands: findings show up inline on the PR's "Files changed" tab.
  const esc = (s) => String(s).replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
  const note = (level, f, prefix) => {
    const text = esc(prefix + f.message);
    console.log(`::${level} file=${f.file},line=${f.line ?? 1},title=Sonar ${f.id}::${text}`);
  };
  newF.forEach((f) => note('error', f, ''));
  oldF.forEach((f) => note('error', f, 'Already in this file, still fails the gate: '));
  possible.forEach((f) => note('warning', f, 'Possible (not counted): '));
  stillOpen.forEach((f) => note(serverAdvisory ? 'warning' : 'error', f, 'Open on the Sonar server: '));
  // No file/line: the server's line is from the code before this change, so on the
  // PR diff it would point at an unrelated line.
  fixedHere.forEach((f) =>
    console.log(`::notice title=Sonar ${f.id} fixed by this change::${esc(`${f.file}: ${f.message} (still listed on the server until it analyzes the merged code)`)}`),
  );
  if (args.project && !gate) console.log(`::warning title=Sonar server not queried::${esc(serverError ?? 'no SONAR_TOKEN')}`);
}

const countedServerIssues = serverAdvisory ? 0 : stillOpen.length;
process.exit(blocking.length || countedServerIssues ? 1 : 0);
