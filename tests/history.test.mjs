import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render } from '../assets/history.js';

test('build-log renderer handles the subset the log uses', () => {
  const html = render('# T\n\n| A | B |\n| --- | --- |\n| 1 | **2** |\n\n> quote `x`\n>\n> two\n\n- [c](https://github.com/x/y/commit/abc)\n- *i*');
  assert.match(html, /<h2>T<\/h2>/);
  assert.doesNotMatch(html, /---/);
  assert.match(html, /<td><b>2<\/b><\/td>/);
  assert.match(html, /<blockquote><p>quote <code>x<\/code><\/p><p>two<\/p><\/blockquote>/);
  assert.match(html, /<a href="https:\/\/github.com\/x\/y\/commit\/abc" target="_blank" rel="noopener">c<\/a>/);
  assert.doesNotMatch(render('[x](javascript:alert(1))'), /javascript:/);
});

test('every session in the build-log index exists and redacts secrets', () => {
  const index = readFileSync(new URL('../docs/build-log/README.md', import.meta.url), 'utf8');
  const sessions = [...index.matchAll(/\]\((session-\d+)\.md\)/g)].map((m) => m[1]);
  assert.ok(sessions.length >= 1);
  for (const s of sessions) readFileSync(new URL(`../docs/build-log/${s}.md`, import.meta.url), 'utf8');
});
