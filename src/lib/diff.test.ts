import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLineDiff,
  guessMimeType,
  isIgnoredPath,
  isTextFile,
  normalizeLineEndings,
  summarizeDiff,
} from './diff';

test('normalizeLineEndings standardizes CRLF and CR to LF', () => {
  assert.equal(normalizeLineEndings('a\r\nb\rc\n'), 'a\nb\nc\n');
});

test('isIgnoredPath skips dotfiles, node_modules, dist, build, and package-lock.json', () => {
  assert.equal(isIgnoredPath('.git/config'), true);
  assert.equal(isIgnoredPath('.env'), true);
  assert.equal(isIgnoredPath('src/.DS_Store'), true);
  assert.equal(isIgnoredPath('node_modules/react/index.js'), true);
  assert.equal(isIgnoredPath('dist/bundle.js'), true);
  assert.equal(isIgnoredPath('build/output.css'), true);
  assert.equal(isIgnoredPath('package-lock.json'), true);

  assert.equal(isIgnoredPath('src/App.tsx'), false);
  assert.equal(isIgnoredPath('package.json'), false);
  assert.equal(isIgnoredPath('manifest.json'), false);
});

test('isTextFile and guessMimeType distinguish text from binary assets', () => {
  assert.equal(isTextFile('src/App.tsx'), true);
  assert.equal(isTextFile('README.md'), true);
  assert.equal(isTextFile('Dockerfile'), true);
  assert.equal(isTextFile('public/icons/icon128.png'), false);
  assert.equal(guessMimeType('src/index.css'), 'text/css');
  assert.equal(guessMimeType('public/icons/icon128.png'), 'image/png');
});

test('computeLineDiff returns unchanged context lines for identical content', () => {
  const diff = computeLineDiff('line 1\nline 2\nline 3', 'line 1\r\nline 2\r\nline 3');
  const summary = summarizeDiff(diff);
  assert.equal(summary.hasChanges, false);
  assert.equal(summary.unchanged, 3);
  assert.equal(summary.added, 0);
  assert.equal(summary.removed, 0);
});

test('computeLineDiff computes minimal LCS additions and removals', () => {
  const studio = ['import React from "react";', 'const a = 1;', 'export default a;'].join('\n');
  const source = [
    'import React from "react";',
    'const a = 2;',
    'const b = 3;',
    'export default a + b;',
  ].join('\n');

  const diff = computeLineDiff(studio, source);
  const summary = summarizeDiff(diff);

  assert.equal(summary.hasChanges, true);
  assert.equal(summary.unchanged, 1);
  assert.equal(summary.removed, 2);
  assert.equal(summary.added, 3);
  assert.equal(diff[0].type, 'context');
  assert.equal(diff[0].content, 'import React from "react";');
  assert.ok(diff.some((l) => l.type === 'removed' && l.content === 'const a = 1;'));
  assert.ok(diff.some((l) => l.type === 'added' && l.content === 'const b = 3;'));
});
