#!/usr/bin/env node
// `sonar-precheck`: fetches the base branch, finds the Sonar token, then runs
// precheck.mjs against the root of the git repo you run it in. Every other argument
// is passed through.
//
//   npx sonar-precheck                                   # this branch vs origin/development
//   npx sonar-precheck --base origin/main                # a different base
//   npx sonar-precheck --project <sonar key>             # also list issues open on the server
//
// Base:   --base, else SONAR_PRECHECK_BASE, else origin/development.
// Server: --host, else SONAR_HOST_URL, else sonar.host.url in sonar-project.properties.
// Token:  SONAR_TOKEN, else the token on one line in ~/.sonar-token. Never commit it.

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);

if (args.includes('--help') || args.includes('-h')) {
  console.log(`usage: sonar-precheck [--base <ref>] [--project <sonar key>] [--host <url>]
                      [--server-issues advisory] [--all] [--files a.ts,b.ts] [--token-file <path>]

Lints the files your branch changes with the rules that fail the SonarQube gate.
Exit code: 0 = the gate should pass, 1 = findings, 2 = setup problem.`);
  process.exit(0);
}

let repoRoot;
try {
  repoRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
} catch {
  console.error('sonar-precheck must run inside a git repository.');
  process.exit(2);
}

if (!args.includes('--base')) args.push('--base', process.env.SONAR_PRECHECK_BASE || 'origin/development');
const base = args[args.indexOf('--base') + 1] ?? '';
if (base.startsWith('origin/')) {
  // A stale base would report other people's merged changes as this branch's.
  spawnSync('git', ['-C', repoRoot, 'fetch', '-q', 'origin', base.slice('origin/'.length)], { stdio: 'inherit' });
}

const tokenFile = path.join(os.homedir(), '.sonar-token');
if (!process.env.SONAR_TOKEN && !args.includes('--token-file') && existsSync(tokenFile)) {
  args.push('--token-file', tokenFile);
}

// The type-aware rules load the whole TypeScript project: give them 4 GB, unless
// NODE_OPTIONS already sets a heap.
const heap = (process.env.NODE_OPTIONS ?? '').includes('max-old-space-size') ? [] : ['--max-old-space-size=4096'];
const result = spawnSync(
  process.execPath,
  [...heap, path.join(HERE, '..', 'precheck.mjs'), '--dir', repoRoot, ...args],
  { stdio: 'inherit' },
);
const status = result.status ?? 2;
if (status >= 2) {
  console.error(`\nThe Sonar precheck itself failed (exit ${status}); this is not a code finding. Re-run it.`);
}
process.exit(status);
