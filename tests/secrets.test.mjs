// Fails if anything shaped like an API key or access token is committed.
// The build log quotes prompts verbatim, so this guards against a pasted key slipping in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const PATTERNS = [
  [/\b[0-9a-f]{40}\b/, '40-character hex key (xeno-canto keys look like this)'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, 'GitHub token'],
  [/\bgithub_pat_[A-Za-z0-9_]{30,}/, 'GitHub fine-grained token'],
  [/\bsk-[A-Za-z0-9_-]{20,}/, 'API secret key'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
];

test('no secrets in tracked text files', () => {
  let files;
  try {
    files = execSync('git ls-files', { encoding: 'utf8' }).split('\n').filter(Boolean);
  } catch {
    return; // not a git checkout (e.g. a deployed copy)
  }
  // Generated data is mostly URLs and ids; scan it too, but it's large, so only the text formats.
  const text = files.filter((f) => /\.(md|json|js|mjs|html|css|yml|yaml|txt)$/.test(f));
  const hits = [];
  for (const f of text) {
    const body = readFileSync(f, 'utf8');
    for (const [re, label] of PATTERNS) if (re.test(body)) hits.push(`${f}: ${label}`);
  }
  assert.deepEqual(hits, [], 'Possible secrets found; redact them (see docs/build-log/README.md).');
});
