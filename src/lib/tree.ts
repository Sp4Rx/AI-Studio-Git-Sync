import {isIgnoredPath, normalizeLineEndings} from './diff';
import type {FileTreeNode, WorkspaceFile} from './types';

/**
 * Extracts the AI Studio project ID from a tab URL containing /apps/<app-id>
 * (including /apps/drive/<id> or /app/apps/<id>).
 */
export function extractAppIdFromUrl(url: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const match = parsed.pathname.match(/\/apps\/(?:drive\/)?([^/?#]+)/i);
    if (match && match[1]) {
      return decodeURIComponent(match[1]);
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Parses either "owner/repo" or a full GitHub URL into { owner, repo }.
 */
export function parseGitHubRepoInput(raw: string): {owner: string; repo: string} | null {
  const trimmed = raw.trim().replace(/\.git$/i, '').replace(/\/+$/, '');
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i);
  if (urlMatch) {
    return {owner: urlMatch[1], repo: urlMatch[2]};
  }

  const shortMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (shortMatch) {
    return {owner: shortMatch[1], repo: shortMatch[2]};
  }

  return null;
}

/**
 * Returns true if a file is a brand-new file inside a nested subfolder (requires Drag Me or Upload to Root).
 */
export function isNestedNewFile(file: WorkspaceFile): boolean {
  return file.status === 'added' && file.path.includes('/');
}

/**
 * Builds a sorted hierarchical tree structure from a flat list of workspace files.
 * Folders appear before files, sorted alphabetically at each depth.
 */
export function buildFileTree(files: WorkspaceFile[]): FileTreeNode[] {
  const rootChildren: FileTreeNode[] = [];
  const folderMap = new Map<string, FileTreeNode>();

  const ensureFolder = (folderPath: string): FileTreeNode => {
    const existing = folderMap.get(folderPath);
    if (existing) return existing;

    const parts = folderPath.split('/');
    const name = parts[parts.length - 1];
    const node: FileTreeNode = {
      name,
      path: folderPath,
      type: 'folder',
      children: [],
      changedCount: 0,
    };
    folderMap.set(folderPath, node);

    if (parts.length === 1) {
      rootChildren.push(node);
    } else {
      const parentPath = parts.slice(0, -1).join('/');
      const parent = ensureFolder(parentPath);
      parent.children!.push(node);
    }
    return node;
  };

  for (const file of files) {
    const parts = file.path.split('/').filter(Boolean);
    if (parts.length === 0) continue;

    const fileNode: FileTreeNode = {
      name: parts[parts.length - 1],
      path: file.path,
      type: 'file',
      file,
      changedCount: file.status === 'modified' || file.status === 'added' ? 1 : 0,
    };

    if (parts.length === 1) {
      rootChildren.push(fileNode);
    } else {
      const parentPath = parts.slice(0, -1).join('/');
      const parent = ensureFolder(parentPath);
      parent.children!.push(fileNode);
    }
  }

  const sortAndCount = (nodes: FileTreeNode[]): number => {
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, {sensitivity: 'base'});
    });

    let totalChanged = 0;
    for (const node of nodes) {
      if (node.type === 'folder' && node.children) {
        node.changedCount = sortAndCount(node.children);
        totalChanged += node.changedCount;
      } else {
        totalChanged += node.changedCount;
      }
    }
    return totalChanged;
  };

  sortAndCount(rootChildren);
  return rootChildren;
}

/**
 * Returns every folder path in a file tree for Expand All / Collapse All.
 */
export function getAllFolderPaths(nodes: FileTreeNode[]): string[] {
  const result: string[] = [];
  const walk = (list: FileTreeNode[]) => {
    for (const node of list) {
      if (node.type === 'folder') {
        result.push(node.path);
        if (node.children) walk(node.children);
      }
    }
  };
  walk(nodes);
  return result;
}

/**
 * Compares source workspace files against AI Studio's contents and file inventory.
 * Detects modified, added, identical source files, and files deleted in the source.
 */
export function classifyFileChanges(
  sourceFiles: WorkspaceFile[],
  studioContents: Record<string, string>,
  studioFiles: string[],
): {updatedFiles: WorkspaceFile[]; deletedFiles: string[]} {
  const studioFileSet = new Set(studioFiles.map((p) => p.replace(/^\/+/, '')));
  const sourcePathSet = new Set(sourceFiles.map((f) => f.path));

  const updatedFiles = sourceFiles.map((file) => {
    const existsInStudio =
      studioFileSet.has(file.path) || Object.prototype.hasOwnProperty.call(studioContents, file.path);

    if (!existsInStudio) {
      return {
        ...file,
        status: 'added' as const,
        studioContent: undefined,
      };
    }

    if (!file.isText) {
      return {
        ...file,
        status: 'identical' as const,
      };
    }

    const studioText = studioContents[file.path];
    if (typeof studioText !== 'string' || typeof file.content !== 'string') {
      return {
        ...file,
        studioContent: studioText,
        status: existsInStudio ? ('unknown' as const) : ('added' as const),
      };
    }

    const isSame = normalizeLineEndings(studioText) === normalizeLineEndings(file.content);
    return {
      ...file,
      studioContent: studioText,
      status: isSame ? ('identical' as const) : ('modified' as const),
    };
  });

  const deletedFiles = studioFiles
    .map((p) => p.replace(/^\/+/, ''))
    .filter((p) => p && !isIgnoredPath(p) && !sourcePathSet.has(p))
    .sort((a, b) => a.localeCompare(b));

  return {updatedFiles, deletedFiles};
}
