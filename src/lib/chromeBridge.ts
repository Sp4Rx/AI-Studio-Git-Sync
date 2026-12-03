import {guessMimeType, isIgnoredPath, isTextFile} from './diff';
import {extractAppIdFromUrl, parseGitHubRepoInput} from './tree';
import type {GitHubConfig, StudioConnectionState, WorkspaceFile} from './types';

export function isChromeExtensionContext(): boolean {
  return (
    typeof chrome !== 'undefined' &&
    Boolean(chrome?.runtime?.id) &&
    Boolean(chrome?.tabs?.query)
  );
}

/**
 * Safe storage getter that uses chrome.storage.local when available and falls back to localStorage.
 */
export async function safeStorageGet<T>(key: string, fallback: T): Promise<T> {
  try {
    if (typeof chrome !== 'undefined' && chrome?.storage?.local) {
      const res = await chrome.storage.local.get(key);
      if (res && Object.prototype.hasOwnProperty.call(res, key) && res[key] !== undefined) {
        return res[key] as T;
      }
      return fallback;
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    const raw = window.localStorage.getItem(`aistudio_gitsync_${key}`);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Safe storage setter that uses chrome.storage.local when available and falls back to localStorage.
 */
export async function safeStorageSet<T>(key: string, value: T): Promise<void> {
  try {
    if (typeof chrome !== 'undefined' && chrome?.storage?.local) {
      await chrome.storage.local.set({[key]: value});
      return;
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    window.localStorage.setItem(`aistudio_gitsync_${key}`, JSON.stringify(value));
  } catch {
    // Ignore quota errors
  }
}

/**
 * Discovers the active Google AI Studio tab (falling back to any open AI Studio tab)
 * and verifies that the content script is reachable.
 */
export async function detectAiStudioTab(): Promise<StudioConnectionState> {
  if (!isChromeExtensionContext()) {
    return {
      connected: true,
      isExtension: false,
      tabId: null,
      tabUrl: 'https://aistudio.google.com/apps/drive/demo-project-aistudio',
      appId: 'demo-project-aistudio',
      projectLabel: 'demo-project-aistudio',
      errorMessage: null,
    };
  }

  try {
    const [activeTab] = await chrome.tabs.query({active: true, currentWindow: true});
    let targetTab = activeTab && activeTab.url?.includes('aistudio.google.com') ? activeTab : null;

    if (!targetTab) {
      const studioTabs = await chrome.tabs.query({url: '*://aistudio.google.com/*'});
      targetTab = studioTabs[0] ?? null;
    }

    if (!targetTab || typeof targetTab.id !== 'number') {
      return {
        connected: false,
        isExtension: true,
        tabId: null,
        tabUrl: '',
        appId: 'default',
        projectLabel: 'No AI Studio tab',
        errorMessage: 'Open a project in Google AI Studio (aistudio.google.com) to begin syncing.',
      };
    }

    const url = targetTab.url || '';
    const appId = extractAppIdFromUrl(url) || 'default';

    // Verify content script reachability
    try {
      const ping = await chrome.tabs.sendMessage(targetTab.id, {type: 'ping'});
      if (!ping?.ok) {
        throw new Error('Content script did not respond');
      }
    } catch {
      return {
        connected: false,
        isExtension: true,
        tabId: targetTab.id,
        tabUrl: url,
        appId,
        projectLabel: appId === 'default' ? 'AI Studio' : appId,
        errorMessage:
          'Content script unreachable. Reload your Google AI Studio tab once after installing or updating the extension.',
      };
    }

    return {
      connected: true,
      isExtension: true,
      tabId: targetTab.id,
      tabUrl: url,
      appId,
      projectLabel: appId === 'default' ? 'AI Studio Workspace' : appId,
      errorMessage: null,
    };
  } catch (err) {
    return {
      connected: false,
      isExtension: true,
      tabId: null,
      tabUrl: '',
      appId: 'default',
      projectLabel: 'Unavailable',
      errorMessage: err instanceof Error ? err.message : 'Unable to query active browser tabs.',
    };
  }
}

export async function sendToContentScript<T = Record<string, unknown>>(
  tabId: number,
  message: Record<string, unknown>,
): Promise<T> {
  if (!isChromeExtensionContext()) {
    throw new Error('Not running inside Chrome Extension context');
  }
  return (await chrome.tabs.sendMessage(tabId, message)) as T;
}

export function textToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Checks or requests read permission for a persisted FileSystemDirectoryHandle.
 */
export async function checkDirectoryPermission(
  handle: FileSystemDirectoryHandle,
  request = false,
): Promise<'granted' | 'prompt' | 'denied'> {
  const h = handle as FileSystemDirectoryHandle & {
    queryPermission?: (opts: {mode: 'read' | 'readwrite'}) => Promise<'granted' | 'prompt' | 'denied'>;
    requestPermission?: (opts: {mode: 'read' | 'readwrite'}) => Promise<'granted' | 'prompt' | 'denied'>;
  };
  if (typeof h.queryPermission !== 'function') return 'granted';
  const current = await h.queryPermission({mode: 'read'});
  if (current === 'granted' || !request) return current;
  if (typeof h.requestPermission === 'function') {
    return h.requestPermission({mode: 'read'});
  }
  return current;
}

/**
 * Recursively scans a local folder via FileSystemDirectoryHandle,
 * skipping dotfiles, node_modules, dist, build, and package-lock.json.
 */
export async function scanLocalDirectory(
  dirHandle: FileSystemDirectoryHandle,
): Promise<WorkspaceFile[]> {
  const files: WorkspaceFile[] = [];

  const walk = async (handle: FileSystemDirectoryHandle, prefix: string) => {
    const iterable = handle as FileSystemDirectoryHandle & {
      entries: () => AsyncIterableIterator<[string, FileSystemHandle]>;
    };
    for await (const [name, entry] of iterable.entries()) {
      const relativePath = prefix ? `${prefix}/${name}` : name;
      if (isIgnoredPath(relativePath)) continue;

      if (entry.kind === 'directory') {
        await walk(entry as FileSystemDirectoryHandle, relativePath);
      } else if (entry.kind === 'file') {
        const fileHandle = entry as FileSystemFileHandle;
        const fileObj = await fileHandle.getFile();
        const textFlag = isTextFile(relativePath);
        const content = textFlag ? await fileObj.text() : undefined;
        const base64 = !textFlag ? arrayBufferToBase64(await fileObj.arrayBuffer()) : undefined;
        files.push({
          path: relativePath,
          name,
          size: fileObj.size,
          isText: textFlag,
          mimeType: fileObj.type || guessMimeType(relativePath),
          status: 'unknown',
          content,
          base64,
          fileHandle,
        });
      }
    }
  };

  await walk(dirHandle, '');
  files.sort((a, b) => a.path.localeCompare(b.path));
  return files;
}

/**
 * Fetches repository file listing via GitHub Git Trees API.
 */
export async function fetchGitHubTree(config: GitHubConfig): Promise<WorkspaceFile[]> {
  const parsed = parseGitHubRepoInput(config.repo);
  if (!parsed) {
    throw new Error('Enter a valid repository in "owner/repo" format.');
  }

  const branch = (config.branch || 'main').trim();
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  };
  if (config.token.trim()) {
    headers.Authorization = `Bearer ${config.token.trim()}`;
  }

  const url = `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(
    parsed.repo,
  )}/git/trees/${encodeURIComponent(branch)}?recursive=1`;

  const response = await fetch(url, {headers});
  if (!response.ok) {
    if (response.status === 404) {
      throw new Error(`Repository "${parsed.owner}/${parsed.repo}" or branch "${branch}" not found.`);
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error('GitHub access denied or rate limited. Add a Personal Access Token for private repos.');
    }
    throw new Error(`GitHub API error (${response.status})`);
  }

  const data = (await response.json()) as {
    tree?: Array<{path: string; type: string; sha: string; size?: number}>;
  };

  const items = (data.tree || [])
    .filter((entry) => entry.type === 'blob' && !isIgnoredPath(entry.path))
    .map((entry): WorkspaceFile => {
      const name = entry.path.split('/').pop() || entry.path;
      return {
        path: entry.path,
        name,
        size: entry.size,
        isText: isTextFile(entry.path),
        mimeType: guessMimeType(entry.path),
        status: 'unknown',
        sha: entry.sha,
      };
    });

  items.sort((a, b) => a.path.localeCompare(b.path));
  return items;
}

/**
 * Fetches a single GitHub blob raw content via Git Blobs API with Accept: application/vnd.github.raw.
 */
export async function fetchGitHubBlobContent(
  config: GitHubConfig,
  file: WorkspaceFile,
): Promise<{content?: string; base64?: string}> {
  if (file.isText && typeof file.content === 'string') {
    return {content: file.content};
  }
  if (!file.isText && typeof file.base64 === 'string') {
    return {base64: file.base64};
  }

  const parsed = parseGitHubRepoInput(config.repo);
  if (!parsed || !file.sha) {
    throw new Error(`Missing repository or SHA for ${file.path}`);
  }

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github.raw',
  };
  if (config.token.trim()) {
    headers.Authorization = `Bearer ${config.token.trim()}`;
  }

  const url = `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(
    parsed.repo,
  )}/git/blobs/${encodeURIComponent(file.sha)}`;

  const response = await fetch(url, {headers});
  if (!response.ok) {
    throw new Error(`Failed to fetch blob for ${file.path} (${response.status})`);
  }

  if (file.isText) {
    const text = await response.text();
    return {content: text};
  }
  const buf = await response.arrayBuffer();
  return {base64: arrayBufferToBase64(buf)};
}
