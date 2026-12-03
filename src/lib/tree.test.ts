import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFileTree,
  classifyFileChanges,
  extractAppIdFromUrl,
  getAllFolderPaths,
  isNestedNewFile,
  parseGitHubRepoInput,
} from './tree';
import type {WorkspaceFile} from './types';

test('extractAppIdFromUrl extracts project ID from AI Studio URLs', () => {
  assert.equal(
    extractAppIdFromUrl('https://aistudio.google.com/apps/my-project-123?tab=code'),
    'my-project-123',
  );
  assert.equal(
    extractAppIdFromUrl('https://aistudio.google.com/apps/drive/1AbCdEfGhIjK'),
    '1AbCdEfGhIjK',
  );
  assert.equal(extractAppIdFromUrl('https://aistudio.google.com/prompts/new_chat'), null);
  assert.equal(extractAppIdFromUrl('not-a-url'), null);
});

test('parseGitHubRepoInput accepts owner/repo and full GitHub URLs', () => {
  assert.deepEqual(parseGitHubRepoInput('google-gemini/cookbook'), {
    owner: 'google-gemini',
    repo: 'cookbook',
  });
  assert.deepEqual(parseGitHubRepoInput('https://github.com/octocat/hello-world.git'), {
    owner: 'octocat',
    repo: 'hello-world',
  });
  assert.equal(parseGitHubRepoInput('invalid-repo-string'), null);
});

test('classifyFileChanges detects modified, added, identical, nested-new, and deleted files', () => {
  const sourceFiles: WorkspaceFile[] = [
    {
      path: 'src/App.tsx',
      name: 'App.tsx',
      isText: true,
      mimeType: 'text/typescript',
      status: 'unknown',
      content: 'new app',
    },
    {
      path: 'src/main.tsx',
      name: 'main.tsx',
      isText: true,
      mimeType: 'text/typescript',
      status: 'unknown',
      content: 'same main',
    },
    {
      path: 'src/utils/new.ts',
      name: 'new.ts',
      isText: true,
      mimeType: 'text/typescript',
      status: 'unknown',
      content: 'brand new nested',
    },
    {
      path: 'README.md',
      name: 'README.md',
      isText: true,
      mimeType: 'text/markdown',
      status: 'unknown',
      content: 'brand new root',
    },
  ];

  const studioContents = {
    'src/App.tsx': 'old app',
    'src/main.tsx': 'same main',
    'src/old.ts': 'removed in source',
  };
  const studioFiles = ['src/App.tsx', 'src/main.tsx', 'src/old.ts', '.gitignore'];

  const {updatedFiles, deletedFiles} = classifyFileChanges(
    sourceFiles,
    studioContents,
    studioFiles,
  );

  const byPath = Object.fromEntries(updatedFiles.map((f) => [f.path, f]));
  assert.equal(byPath['src/App.tsx'].status, 'modified');
  assert.equal(byPath['src/main.tsx'].status, 'identical');
  assert.equal(byPath['src/utils/new.ts'].status, 'added');
  assert.equal(isNestedNewFile(byPath['src/utils/new.ts']), true);
  assert.equal(isNestedNewFile(byPath['README.md']), false);

  assert.deepEqual(deletedFiles, ['src/old.ts']);
});

test('buildFileTree sorts folders before files and aggregates change counts', () => {
  const files: WorkspaceFile[] = [
    {
      path: 'package.json',
      name: 'package.json',
      isText: true,
      mimeType: 'application/json',
      status: 'identical',
    },
    {
      path: 'src/components/Button.tsx',
      name: 'Button.tsx',
      isText: true,
      mimeType: 'text/typescript',
      status: 'modified',
    },
    {
      path: 'src/utils/format.ts',
      name: 'format.ts',
      isText: true,
      mimeType: 'text/typescript',
      status: 'added',
    },
  ];

  const tree = buildFileTree(files);
  assert.equal(tree[0].type, 'folder');
  assert.equal(tree[0].name, 'src');
  assert.equal(tree[0].changedCount, 2);
  assert.equal(tree[1].type, 'file');
  assert.equal(tree[1].name, 'package.json');

  const folderPaths = getAllFolderPaths(tree);
  assert.deepEqual(folderPaths, ['src', 'src/components', 'src/utils']);
});
