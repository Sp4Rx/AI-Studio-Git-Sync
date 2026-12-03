import type {DiffLine, DiffSummary} from './types';

const TEXT_EXTENSIONS = new Set([
  'ts',
  'tsx',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'json',
  'html',
  'htm',
  'css',
  'scss',
  'sass',
  'less',
  'md',
  'mdx',
  'txt',
  'yaml',
  'yml',
  'xml',
  'svg',
  'py',
  'rb',
  'go',
  'rs',
  'java',
  'kt',
  'swift',
  'c',
  'cpp',
  'h',
  'hpp',
  'cs',
  'php',
  'sh',
  'bash',
  'zsh',
  'sql',
  'graphql',
  'gql',
  'toml',
  'ini',
  'cfg',
  'conf',
  'vue',
  'svelte',
  'astro',
  'prisma',
  'rules',
  'csv',
]);

const TEXT_FILENAMES = new Set([
  'dockerfile',
  'makefile',
  'license',
  'readme',
  'procfile',
  'gemfile',
  'podfile',
]);

const IGNORED_SEGMENTS = new Set(['node_modules', 'dist', 'build', 'package-lock.json']);

export function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

export function isTextFile(filePath: string): boolean {
  const base = filePath.split('/').pop()?.toLowerCase() || '';
  if (TEXT_FILENAMES.has(base)) return true;
  const dotIdx = base.lastIndexOf('.');
  if (dotIdx <= 0) return false;
  const ext = base.slice(dotIdx + 1);
  return TEXT_EXTENSIONS.has(ext);
}

export function guessMimeType(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase() || '';
  switch (ext) {
    case 'ts':
    case 'tsx':
      return 'text/typescript';
    case 'js':
    case 'jsx':
    case 'mjs':
    case 'cjs':
      return 'application/javascript';
    case 'json':
      return 'application/json';
    case 'html':
      return 'text/html';
    case 'css':
      return 'text/css';
    case 'md':
      return 'text/markdown';
    case 'svg':
      return 'image/svg+xml';
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    case 'ico':
      return 'image/x-icon';
    default:
      return isTextFile(filePath) ? 'text/plain' : 'application/octet-stream';
  }
}

/**
 * Skips dotfiles/dotfolders, node_modules, dist, build, and package-lock.json.
 */
export function isIgnoredPath(relativePath: string): boolean {
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized) return true;
  const parts = normalized.split('/').filter(Boolean);
  for (const part of parts) {
    if (part.startsWith('.')) return true;
    if (IGNORED_SEGMENTS.has(part)) return true;
  }
  return false;
}

/**
 * Computes an LCS (Longest Common Subsequence) line-by-line diff between
 * AI Studio's current file text (`studioText`) and the incoming source text (`sourceText`).
 */
export function computeLineDiff(studioText: string, sourceText: string): DiffLine[] {
  const aNorm = normalizeLineEndings(studioText);
  const bNorm = normalizeLineEndings(sourceText);

  if (aNorm === bNorm) {
    if (aNorm === '') return [];
    const lines = aNorm.split('\n');
    return lines.map((content, idx) => ({
      type: 'context',
      content,
      oldLineNumber: idx + 1,
      newLineNumber: idx + 1,
    }));
  }

  const a = aNorm === '' ? [] : aNorm.split('\n');
  const b = bNorm === '' ? [] : bNorm.split('\n');

  // Trim identical leading and trailing lines to keep DP matrix tiny and fast
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) {
    start += 1;
  }

  let endA = a.length - 1;
  let endB = b.length - 1;
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA -= 1;
    endB -= 1;
  }

  const prefix: DiffLine[] = [];
  for (let i = 0; i < start; i += 1) {
    prefix.push({
      type: 'context',
      content: a[i],
      oldLineNumber: i + 1,
      newLineNumber: i + 1,
    });
  }

  const midA = a.slice(start, endA + 1);
  const midB = b.slice(start, endB + 1);
  const m = midA.length;
  const n = midB.length;

  const middle: DiffLine[] = [];

  // Guard against extreme matrices (> 2.5M cells) with a clean linear fallback
  if (m * n > 2_500_000) {
    for (let i = 0; i < m; i += 1) {
      middle.push({
        type: 'removed',
        content: midA[i],
        oldLineNumber: start + i + 1,
      });
    }
    for (let j = 0; j < n; j += 1) {
      middle.push({
        type: 'added',
        content: midB[j],
        newLineNumber: start + j + 1,
      });
    }
  } else {
    // Build LCS DP table (bottom-up using flat Uint32Array for speed)
    const width = n + 1;
    const dp = new Uint32Array((m + 1) * width);

    for (let i = m - 1; i >= 0; i -= 1) {
      const rowOffset = i * width;
      const nextRowOffset = (i + 1) * width;
      for (let j = n - 1; j >= 0; j -= 1) {
        if (midA[i] === midB[j]) {
          dp[rowOffset + j] = dp[nextRowOffset + j + 1] + 1;
        } else {
          const down = dp[nextRowOffset + j];
          const right = dp[rowOffset + j + 1];
          dp[rowOffset + j] = down >= right ? down : right;
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midA[i] === midB[j]) {
        middle.push({
          type: 'context',
          content: midA[i],
          oldLineNumber: start + i + 1,
          newLineNumber: start + j + 1,
        });
        i += 1;
        j += 1;
      } else if (dp[(i + 1) * width + j] >= dp[i * width + j + 1]) {
        middle.push({
          type: 'removed',
          content: midA[i],
          oldLineNumber: start + i + 1,
        });
        i += 1;
      } else {
        middle.push({
          type: 'added',
          content: midB[j],
          newLineNumber: start + j + 1,
        });
        j += 1;
      }
    }

    while (i < m) {
      middle.push({
        type: 'removed',
        content: midA[i],
        oldLineNumber: start + i + 1,
      });
      i += 1;
    }

    while (j < n) {
      middle.push({
        type: 'added',
        content: midB[j],
        newLineNumber: start + j + 1,
      });
      j += 1;
    }
  }

  const suffix: DiffLine[] = [];
  const suffixLen = a.length - 1 - endA;
  for (let k = 0; k < suffixLen; k += 1) {
    const oldIdx = endA + 1 + k;
    const newIdx = endB + 1 + k;
    suffix.push({
      type: 'context',
      content: a[oldIdx],
      oldLineNumber: oldIdx + 1,
      newLineNumber: newIdx + 1,
    });
  }

  return [...prefix, ...middle, ...suffix];
}

export function summarizeDiff(lines: DiffLine[]): DiffSummary {
  let added = 0;
  let removed = 0;
  let unchanged = 0;

  for (const line of lines) {
    if (line.type === 'added') added += 1;
    else if (line.type === 'removed') removed += 1;
    else unchanged += 1;
  }

  return {
    added,
    removed,
    unchanged,
    hasChanges: added > 0 || removed > 0,
  };
}
