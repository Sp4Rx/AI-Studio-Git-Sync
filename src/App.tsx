import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {ConfirmDialog} from './components/ConfirmDialog';
import {DiffModal} from './components/DiffModal';
import {SidePanel} from './components/SidePanel';
import {StudioSimulator} from './components/StudioSimulator';
import {getDirectoryHandle, saveDirectoryHandle} from './idb-helper.js';
import {
  checkDirectoryPermission,
  detectAiStudioTab,
  fetchGitHubBlobContent,
  fetchGitHubTree,
  isChromeExtensionContext,
  safeStorageGet,
  safeStorageSet,
  scanLocalDirectory,
  sendToContentScript,
  textToBase64,
} from './lib/chromeBridge';
import {
  createInitialDemoSourceFiles,
  createInitialDemoStudioFiles,
  DEMO_GITHUB_INFO,
} from './lib/demoWorkspace';
import {normalizeLineEndings} from './lib/diff';
import {buildFileTree, classifyFileChanges, getAllFolderPaths} from './lib/tree';
import type {
  ActiveDragWidget,
  GitHubConfig,
  SourceMode,
  StudioConnectionState,
  WorkspaceFile,
} from './lib/types';

type PendingDeleteAction =
  | {kind: 'single'; filePath: string}
  | {kind: 'bulk'; filePaths: string[]};

export default function App() {
  const isExtension = useMemo(() => isChromeExtensionContext(), []);

  // Theme & Global Preferences
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [autoSave, setAutoSave] = useState<boolean>(true);
  const [tipDismissed, setTipDismissed] = useState<boolean>(false);

  // Active AI Studio Connection
  const [connection, setConnection] = useState<StudioConnectionState>({
    connected: !isExtension,
    isExtension,
    tabId: null,
    tabUrl: isExtension ? '' : 'https://aistudio.google.com/apps/drive/demo-project-aistudio',
    appId: isExtension ? 'default' : 'demo-project-aistudio',
    projectLabel: isExtension ? 'Connecting...' : 'demo-project-aistudio',
    errorMessage: null,
  });

  // Project-Scoped Source State
  const [sourceMode, setSourceMode] = useState<SourceMode>('local');
  const [localHandle, setLocalHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [localFolderName, setLocalFolderName] = useState<string | null>(
    isExtension ? null : 'prompt-workbench',
  );
  const [needsPermission, setNeedsPermission] = useState<boolean>(false);

  const [githubConfig, setGithubConfig] = useState<GitHubConfig>({
    repo: '',
    branch: 'main',
    token: '',
  });
  const [fetchingGitHub, setFetchingGitHub] = useState(false);
  const [detectingGitHub, setDetectingGitHub] = useState(false);

  // Files, Tree, and Diff State
  const [files, setFiles] = useState<WorkspaceFile[]>(() =>
    isExtension ? [] : createInitialDemoSourceFiles(),
  );
  const [deletedFiles, setDeletedFiles] = useState<string[]>([]);
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(() => new Set(['src']));
  const [diffRunning, setDiffRunning] = useState(false);
  const [diffProgress, setDiffProgress] = useState<{
    current: number;
    total: number;
    filePath: string;
  } | null>(null);
  const [syncingPaths, setSyncingPaths] = useState<Set<string>>(() => new Set());
  const [syncingAll, setSyncingAll] = useState(false);

  // Modals
  const [diffModalState, setDiffModalState] = useState<{
    file: WorkspaceFile;
    studioContent: string;
    sourceContent: string;
    isNewFile: boolean;
  } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDeleteAction | null>(null);

  // Status Bar
  const [statusMessage, setStatusMessage] = useState<string>('Ready');
  const [statusTone, setStatusTone] = useState<'neutral' | 'success' | 'warning' | 'error'>(
    'neutral',
  );

  // Interactive Studio Simulator State (used ONLY outside Chrome Extension runtime)
  const [simStudioFiles, setSimStudioFiles] = useState<Record<string, string>>(() =>
    createInitialDemoStudioFiles(),
  );
  const [simActiveFile, setSimActiveFile] = useState<string>('src/App.tsx');
  const [simUnsavedPaths, setSimUnsavedPaths] = useState<Set<string>>(() => new Set());
  const [simLastSavedAt, setSimLastSavedAt] = useState<string | null>(null);
  const [simScanningPath, setSimScanningPath] = useState<string | null>(null);
  const [simDragWidget, setSimDragWidget] = useState<ActiveDragWidget | null>(null);

  const simStudioFilesRef = useRef(simStudioFiles);
  simStudioFilesRef.current = simStudioFiles;

  const setStatus = useCallback(
    (msg: string, tone: 'neutral' | 'success' | 'warning' | 'error' = 'neutral') => {
      setStatusMessage(msg);
      setStatusTone(tone);
    },
    [],
  );

  // Sync HTML .dark class with theme state
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  // Load persisted global preferences on mount
  useEffect(() => {
    let active = true;
    (async () => {
      const savedTheme = await safeStorageGet<'light' | 'dark'>('theme', 'light');
      const savedAutoSave = await safeStorageGet<boolean>('autoSave', true);
      const savedTipDismissed = await safeStorageGet<boolean>('diffTipDismissed', false);
      if (!active) return;
      setTheme(savedTheme === 'dark' ? 'dark' : 'light');
      setAutoSave(Boolean(savedAutoSave));
      setTipDismissed(Boolean(savedTipDismissed));
    })();
    return () => {
      active = false;
    };
  }, []);

  // Load project-scoped state whenever appId changes
  const initializeForActiveTab = useCallback(async () => {
    const tabState = await detectAiStudioTab();
    setConnection(tabState);

    const appId = tabState.appId || 'default';
    const savedMode = await safeStorageGet<SourceMode>(`sourceMode_${appId}`, 'local');
    const savedGh = await safeStorageGet<GitHubConfig>(`githubConfig_${appId}`, {
      repo: '',
      branch: 'main',
      token: '',
    });

    setSourceMode(savedMode);
    setGithubConfig({
      repo: savedGh?.repo || '',
      branch: savedGh?.branch || 'main',
      token: savedGh?.token || '',
    });

    if (tabState.isExtension) {
      // Restore persisted FileSystemDirectoryHandle from IndexedDB
      const persistedHandle = await getDirectoryHandle(`workspaceHandle_${appId}`);
      if (persistedHandle) {
        setLocalHandle(persistedHandle);
        setLocalFolderName(persistedHandle.name);
        const perm = await checkDirectoryPermission(persistedHandle, false);
        if (perm === 'granted') {
          setNeedsPermission(false);
          try {
            const scanned = await scanLocalDirectory(persistedHandle);
            setFiles(scanned);
            setExpandedFolders(new Set(getAllFolderPaths(buildFileTree(scanned)).slice(0, 3)));
            setStatus(`Loaded ${scanned.length} files from ${persistedHandle.name}`, 'neutral');
          } catch (err) {
            setStatus(
              err instanceof Error ? err.message : 'Failed to scan persisted folder',
              'error',
            );
          }
        } else {
          setNeedsPermission(true);
          setFiles([]);
        }
      } else {
        setLocalHandle(null);
        setLocalFolderName(null);
        setNeedsPermission(false);
      }

      if (tabState.connected && tabState.tabId !== null) {
        setStatus(`Connected to AI Studio project ${tabState.projectLabel}`, 'neutral');
        // Passively enrich status from already-loaded Monaco models & Git changes pane if available
        try {
          const [modelsRes, gitModRes] = await Promise.all([
            sendToContentScript<{
              success?: boolean;
              models?: Array<{path: string; value: string}>;
            }>(tabState.tabId, {type: 'getMonacoModels'}).catch(() => null),
            sendToContentScript<{
              success?: boolean;
              files?: Array<{path: string; status: string}>;
            }>(tabState.tabId, {type: 'getGitModifiedFiles'}).catch(() => null),
          ]);

          const modelMap = new Map<string, string>();
          for (const m of modelsRes?.models || []) {
            if (m.path) modelMap.set(m.path.replace(/^\/+/, ''), m.value);
          }
          const gitStatusMap = new Map<string, string>();
          for (const gf of gitModRes?.files || []) {
            if (gf.path) gitStatusMap.set(gf.path.replace(/^\/+/, ''), gf.status);
          }

          if (modelMap.size > 0 || gitStatusMap.size > 0) {
            setFiles((prev) =>
              prev.map((file) => {
                if (file.isText && typeof file.content === 'string' && modelMap.has(file.path)) {
                  const studioText = modelMap.get(file.path)!;
                  const same =
                    normalizeLineEndings(studioText) === normalizeLineEndings(file.content);
                  return {
                    ...file,
                    studioContent: studioText,
                    status: same ? 'identical' : 'modified',
                  };
                }
                const gs = gitStatusMap.get(file.path);
                if (gs === 'modified') return {...file, status: 'modified'};
                if (gs === 'added' || gs === 'untracked') return {...file, status: 'added'};
                return file;
              }),
            );
          }
        } catch {
          // Passive enrichment is best-effort
        }
      } else if (tabState.errorMessage) {
        setStatus(tabState.errorMessage, 'error');
      }
    } else {
      // Preview mode outside Chrome Extension: run an initial instant classification so changes are clear
      const demoSource = createInitialDemoSourceFiles();
      const demoStudio = simStudioFilesRef.current;
      const {updatedFiles, deletedFiles: initialDeleted} = classifyFileChanges(
        demoSource,
        demoStudio,
        Object.keys(demoStudio),
      );
      setFiles(updatedFiles);
      setDeletedFiles(initialDeleted);
      setExpandedFolders(new Set(getAllFolderPaths(buildFileTree(updatedFiles))));
      setStatus(
        'Ready — preview connected to interactive AI Studio workspace simulator.',
        'neutral',
      );
    }
  }, [setStatus]);

  useEffect(() => {
    initializeForActiveTab();
  }, [initializeForActiveTab]);

  // Listen to chrome.tabs.onActivated and diffProgress messages inside Chrome Extension
  useEffect(() => {
    if (!isExtension) return;

    const handleTabActivated = () => {
      initializeForActiveTab();
    };

    const handleRuntimeMessage = (message: {
      type?: string;
      current?: number;
      total?: number;
      filePath?: string;
    }) => {
      if (message?.type === 'diffProgress') {
        setDiffProgress({
          current: message.current || 0,
          total: message.total || 0,
          filePath: message.filePath || '',
        });
      }
    };

    chrome.tabs.onActivated.addListener(handleTabActivated);
    chrome.runtime.onMessage.addListener(handleRuntimeMessage);

    return () => {
      chrome.tabs.onActivated.removeListener(handleTabActivated);
      chrome.runtime.onMessage.removeListener(handleRuntimeMessage);
    };
  }, [isExtension, initializeForActiveTab]);

  const treeNodes = useMemo(() => buildFileTree(files), [files]);

  const handleToggleTheme = async () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    await safeStorageSet('theme', next);
  };

  const handleToggleAutoSave = async () => {
    const next = !autoSave;
    setAutoSave(next);
    await safeStorageSet('autoSave', next);
    setStatus(next ? 'Auto Save Syncs enabled' : 'Auto Save Syncs disabled', 'neutral');
  };

  const handleChangeSourceMode = async (mode: SourceMode) => {
    setSourceMode(mode);
    await safeStorageSet(`sourceMode_${connection.appId}`, mode);
  };

  const handleChangeGitHubConfig = (next: GitHubConfig) => {
    setGithubConfig(next);
    safeStorageSet(`githubConfig_${connection.appId}`, next);
  };

  const handleDismissTip = async () => {
    setTipDismissed(true);
    await safeStorageSet('diffTipDismissed', true);
  };

  // Ensure file content/base64 is loaded before diffing or syncing
  const ensureFilePayload = useCallback(
    async (file: WorkspaceFile): Promise<{content?: string; base64?: string}> => {
      if (file.isText && typeof file.content === 'string') {
        return {content: file.content, base64: file.base64};
      }
      if (!file.isText && typeof file.base64 === 'string') {
        return {base64: file.base64};
      }

      if (sourceMode === 'github' && file.sha) {
        const fetched = await fetchGitHubBlobContent(githubConfig, file);
        setFiles((prev) =>
          prev.map((f) =>
            f.path === file.path
              ? {...f, content: fetched.content ?? f.content, base64: fetched.base64 ?? f.base64}
              : f,
          ),
        );
        return fetched;
      }

      if (file.fileHandle) {
        const fileObj = await file.fileHandle.getFile();
        if (file.isText) {
          const text = await fileObj.text();
          return {content: text};
        }
        const buf = await fileObj.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let bin = '';
        for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
        return {base64: btoa(bin)};
      }

      return {content: file.content ?? '', base64: file.base64};
    },
    [githubConfig, sourceMode],
  );

  // Local Workspace actions
  const handleSelectLocalFolder = async () => {
    const picker = (
      window as Window & {
        showDirectoryPicker?: (opts?: {mode?: 'read' | 'readwrite'}) => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker;

    if (typeof picker !== 'function') {
      setStatus(
        'File System Access API is available in Chrome desktop. Using loaded workspace in preview.',
        'warning',
      );
      return;
    }

    try {
      const handle = await picker({mode: 'read'});
      await saveDirectoryHandle(`workspaceHandle_${connection.appId}`, handle);
      setLocalHandle(handle);
      setLocalFolderName(handle.name);
      setNeedsPermission(false);
      const scanned = await scanLocalDirectory(handle);
      setFiles(scanned);
      setDeletedFiles([]);
      setExpandedFolders(new Set(getAllFolderPaths(buildFileTree(scanned))));
      setStatus(`Loaded ${scanned.length} files from "${handle.name}"`, 'success');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setStatus(
        err instanceof Error
          ? err.message
          : 'Could not open local folder picker in this frame.',
        'warning',
      );
    }
  };

  const handleGrantLocalPermission = async () => {
    if (!localHandle) return;
    try {
      const perm = await checkDirectoryPermission(localHandle, true);
      if (perm === 'granted') {
        setNeedsPermission(false);
        const scanned = await scanLocalDirectory(localHandle);
        setFiles(scanned);
        setExpandedFolders(new Set(getAllFolderPaths(buildFileTree(scanned))));
        setStatus(`Access granted. Loaded ${scanned.length} files.`, 'success');
      } else {
        setStatus('Folder read permission was denied.', 'error');
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to request folder permission', 'error');
    }
  };

  const handleRefreshLocal = async () => {
    if (localHandle) {
      try {
        const perm = await checkDirectoryPermission(localHandle, false);
        if (perm !== 'granted') {
          setNeedsPermission(true);
          setStatus('Re-grant folder access to refresh files.', 'warning');
          return;
        }
        const scanned = await scanLocalDirectory(localHandle);
        setFiles(scanned);
        setStatus(`Refreshed ${scanned.length} files from "${localHandle.name}"`, 'success');
      } catch (err) {
        setStatus(err instanceof Error ? err.message : 'Failed to refresh local folder', 'error');
      }
      return;
    }

    if (!isExtension) {
      const refreshed = createInitialDemoSourceFiles();
      const {updatedFiles, deletedFiles: nextDeleted} = classifyFileChanges(
        refreshed,
        simStudioFiles,
        Object.keys(simStudioFiles),
      );
      setFiles(updatedFiles);
      setDeletedFiles(nextDeleted);
      setStatus(`Refreshed ${updatedFiles.length} local workspace files`, 'success');
    } else {
      setStatus('Select a local folder first.', 'warning');
    }
  };

  // GitHub Repo actions
  const handleAutoDetectGitHub = async () => {
    setDetectingGitHub(true);
    try {
      if (isExtension) {
        if (!connection.connected || connection.tabId === null) {
          setStatus('Open a connected Google AI Studio tab to auto-detect GitHub.', 'error');
          return;
        }
        const res = await sendToContentScript<{
          success?: boolean;
          repo?: string;
          branch?: string;
          error?: string;
        }>(connection.tabId, {type: 'detectGit'});
        if (res?.success && res.repo) {
          const nextConfig: GitHubConfig = {
            ...githubConfig,
            repo: res.repo,
            branch: res.branch || 'main',
          };
          handleChangeGitHubConfig(nextConfig);
          setStatus(`Detected ${res.repo} on ${nextConfig.branch}`, 'success');
        } else {
          setStatus(res?.error || 'Could not detect GitHub repository in AI Studio.', 'warning');
        }
      } else {
        await new Promise((r) => setTimeout(r, 220));
        const nextConfig: GitHubConfig = {
          ...githubConfig,
          repo: DEMO_GITHUB_INFO.repo,
          branch: DEMO_GITHUB_INFO.branch,
        };
        handleChangeGitHubConfig(nextConfig);
        setStatus(
          `Detected ${DEMO_GITHUB_INFO.repo} on ${DEMO_GITHUB_INFO.branch}`,
          'success',
        );
      }
    } finally {
      setDetectingGitHub(false);
    }
  };

  const handleFetchGitHub = async () => {
    const repoTrim = githubConfig.repo.trim();
    if (!repoTrim) {
      setStatus('Enter a GitHub repository in owner/repo format.', 'error');
      return;
    }

    setFetchingGitHub(true);
    try {
      if (
        !isExtension &&
        repoTrim.toLowerCase() === DEMO_GITHUB_INFO.repo.toLowerCase()
      ) {
        await new Promise((r) => setTimeout(r, 280));
        const demoFiles = createInitialDemoSourceFiles();
        const {updatedFiles, deletedFiles: nextDeleted} = classifyFileChanges(
          demoFiles,
          simStudioFiles,
          Object.keys(simStudioFiles),
        );
        setFiles(updatedFiles);
        setDeletedFiles(nextDeleted);
        setExpandedFolders(new Set(getAllFolderPaths(buildFileTree(updatedFiles))));
        setStatus(
          `Fetched ${updatedFiles.length} files from ${DEMO_GITHUB_INFO.repo}@${
            githubConfig.branch || 'main'
          }`,
          'success',
        );
        return;
      }

      const fetchedFiles = await fetchGitHubTree(githubConfig);
      setFiles(fetchedFiles);
      setDeletedFiles([]);
      setExpandedFolders(new Set(getAllFolderPaths(buildFileTree(fetchedFiles))));
      setStatus(
        `Fetched ${fetchedFiles.length} files from ${repoTrim}@${githubConfig.branch || 'main'}`,
        'success',
      );
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to fetch GitHub files.', 'error');
    } finally {
      setFetchingGitHub(false);
    }
  };

  // Run Full Diff Check
  const handleRunDiffCheck = async () => {
    if (files.length === 0) {
      setStatus('Load files from Local Workspace or GitHub first.', 'warning');
      return;
    }

    setDiffRunning(true);
    setDiffProgress({current: 0, total: files.length, filePath: 'Preparing scan...'});

    try {
      // Ensure source content for text files is loaded (e.g., GitHub blobs)
      const hydratedFiles: WorkspaceFile[] = [];
      for (let i = 0; i < files.length; i += 1) {
        const f = files[i];
        if (f.isText && typeof f.content !== 'string') {
          setDiffProgress({current: i + 1, total: files.length, filePath: `Fetching ${f.path}`});
          const loaded = await ensureFilePayload(f);
          hydratedFiles.push({...f, content: loaded.content ?? ''});
        } else {
          hydratedFiles.push(f);
        }
      }

      const textPaths = hydratedFiles.filter((f) => f.isText).map((f) => f.path);

      if (isExtension) {
        if (!connection.connected || connection.tabId === null) {
          setStatus('AI Studio tab is not connected.', 'error');
          return;
        }
        const res = await sendToContentScript<{
          success?: boolean;
          studioContents?: Record<string, string>;
          studioFiles?: string[];
          error?: string;
        }>(connection.tabId, {
          type: 'compareAllFiles',
          filePaths: textPaths,
        });

        if (!res?.success) {
          setStatus(res?.error || 'Diff check failed in AI Studio.', 'error');
          return;
        }

        const {updatedFiles, deletedFiles: nextDeleted} = classifyFileChanges(
          hydratedFiles,
          res.studioContents || {},
          res.studioFiles || [],
        );
        setFiles(updatedFiles);
        setDeletedFiles(nextDeleted);
        const modCount = updatedFiles.filter((f) => f.status === 'modified').length;
        const addCount = updatedFiles.filter((f) => f.status === 'added').length;
        setStatus(
          `Diff complete: ${modCount} modified, ${addCount} added, ${nextDeleted.length} deleted`,
          'success',
        );
      } else {
        // Preview simulator sequential scan
        const prevActive = simActiveFile;
        const currentStudio = simStudioFilesRef.current;

        for (let i = 0; i < textPaths.length; i += 1) {
          const p = textPaths[i];
          setDiffProgress({current: i + 1, total: textPaths.length, filePath: p});
          if (Object.prototype.hasOwnProperty.call(currentStudio, p)) {
            setSimScanningPath(p);
            setSimActiveFile(p);
          }
          await new Promise((r) => setTimeout(r, 95));
        }

        setSimScanningPath(null);
        if (Object.prototype.hasOwnProperty.call(currentStudio, prevActive)) {
          setSimActiveFile(prevActive);
        }

        const {updatedFiles, deletedFiles: nextDeleted} = classifyFileChanges(
          hydratedFiles,
          currentStudio,
          Object.keys(currentStudio),
        );
        setFiles(updatedFiles);
        setDeletedFiles(nextDeleted);
        const modCount = updatedFiles.filter((f) => f.status === 'modified').length;
        const addCount = updatedFiles.filter((f) => f.status === 'added').length;
        setStatus(
          `Diff complete: ${modCount} modified, ${addCount} added, ${nextDeleted.length} deleted`,
          'success',
        );
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Diff check encountered an error.', 'error');
    } finally {
      setDiffRunning(false);
      setDiffProgress(null);
      setSimScanningPath(null);
    }
  };

  // Open Diff Modal
  const handleOpenDiff = async (file: WorkspaceFile) => {
    try {
      const payload = await ensureFilePayload(file);
      const sourceContent = payload.content ?? '';
      let studioContent = file.studioContent;
      let isNewFile = file.status === 'added';

      if (studioContent === undefined) {
        if (isExtension && connection.connected && connection.tabId !== null) {
          const res = await sendToContentScript<{
            success?: boolean;
            content?: string | null;
            exists?: boolean;
          }>(connection.tabId, {type: 'getFileContent', filePath: file.path});
          if (res?.exists && typeof res.content === 'string') {
            studioContent = res.content;
            isNewFile = false;
          } else {
            studioContent = '';
            isNewFile = true;
          }
        } else {
          const exists = Object.prototype.hasOwnProperty.call(simStudioFiles, file.path);
          studioContent = exists ? simStudioFiles[file.path] : '';
          isNewFile = !exists;
        }
      }

      setDiffModalState({
        file: {...file, content: sourceContent, studioContent},
        studioContent: studioContent ?? '',
        sourceContent,
        isNewFile,
      });
    } catch (err) {
      setStatus(err instanceof Error ? err.message : `Failed to load diff for ${file.path}`, 'error');
    }
  };

  // Sync Single File
  const handleSyncFile = async (file: WorkspaceFile): Promise<boolean> => {
    setSyncingPaths((prev) => new Set(prev).add(file.path));
    try {
      const payload = await ensureFilePayload(file);
      const fileText = file.isText ? payload.content ?? '' : undefined;
      const fileDataBase64 =
        payload.base64 ?? (typeof fileText === 'string' ? textToBase64(fileText) : '');

      if (isExtension) {
        if (!connection.connected || connection.tabId === null) {
          setStatus('AI Studio tab is not connected.', 'error');
          return false;
        }
        const res = await sendToContentScript<{
          success?: boolean;
          method?: string;
          error?: string;
        }>(connection.tabId, {
          type: 'syncFile',
          payload: {
            filePath: file.path,
            fileName: file.name,
            fileText,
            fileType: file.mimeType,
            fileDataBase64,
            isBinary: !file.isText,
            autoSave,
          },
        });

        if (!res?.success) {
          setStatus(res?.error || `Failed to sync ${file.path}`, 'error');
          return false;
        }
      } else {
        await new Promise((r) => setTimeout(r, 140));
        // If nested new file uploaded via "Upload to Root", simulate AI Studio dropping into root or path
        const isNestedRootUpload = file.status === 'added' && file.path.includes('/');
        const targetPath = isNestedRootUpload ? file.name : file.path;

        setSimStudioFiles((prev) => ({
          ...prev,
          [targetPath]: fileText ?? `[Binary file: ${file.name}]`,
        }));
        setSimActiveFile(targetPath);

        if (autoSave) {
          setSimUnsavedPaths((prev) => {
            const next = new Set(prev);
            next.delete(targetPath);
            return next;
          });
          setSimLastSavedAt(
            new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}),
          );
        } else {
          setSimUnsavedPaths((prev) => new Set(prev).add(targetPath));
        }
      }

      setFiles((prev) =>
        prev.map((f) =>
          f.path === file.path
            ? {
                ...f,
                content: fileText ?? f.content,
                studioContent: fileText ?? f.studioContent,
                status: 'identical',
              }
            : f,
        ),
      );
      setStatus(
        `Synced ${file.path}${autoSave ? ' (Auto-saved)' : ''}`,
        'success',
      );
      return true;
    } catch (err) {
      setStatus(err instanceof Error ? err.message : `Error syncing ${file.path}`, 'error');
      return false;
    } finally {
      setSyncingPaths((prev) => {
        const next = new Set(prev);
        next.delete(file.path);
        return next;
      });
    }
  };

  // Spawn Floating "Drag Me" Widget for Nested New Files
  const handleSpawnDragWidget = async (file: WorkspaceFile) => {
    try {
      const payload = await ensureFilePayload(file);
      const fileText = file.isText ? payload.content ?? '' : undefined;
      const fileDataBase64 =
        payload.base64 ?? (typeof fileText === 'string' ? textToBase64(fileText) : '');

      if (isExtension) {
        if (!connection.connected || connection.tabId === null) {
          setStatus('AI Studio tab is not connected.', 'error');
          return;
        }
        const res = await sendToContentScript<{success?: boolean; error?: string}>(
          connection.tabId,
          {
            type: 'createDraggableWidget',
            payload: {
              fileName: file.name,
              filePath: file.path,
              fileType: file.mimeType,
              fileDataBase64,
            },
          },
        );
        if (!res?.success) {
          setStatus(res?.error || 'Could not create draggable upload widget.', 'error');
          return;
        }
        setStatus(
          `Drag widget spawned in AI Studio for ${file.path} — drop it onto the target folder.`,
          'success',
        );
      } else {
        setSimDragWidget({
          fileName: file.name,
          filePath: file.path,
          fileType: file.mimeType,
          fileDataBase64,
          fileText,
        });
        setStatus(
          `Drag widget spawned for ${file.path} — drag or drop it onto a folder in AI Studio.`,
          'success',
        );
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to prepare drag widget.', 'error');
    }
  };

  // Complete drop from Drag Me widget in preview simulator
  const handleDropWidgetIntoFolder = (folderPath: string) => {
    if (!simDragWidget) return;
    const droppedPath = folderPath ? `${folderPath}/${simDragWidget.fileName}` : simDragWidget.fileName;
    const text = simDragWidget.fileText ?? `[Binary file: ${simDragWidget.fileName}]`;

    setSimStudioFiles((prev) => ({
      ...prev,
      [droppedPath]: text,
    }));
    setSimActiveFile(droppedPath);
    if (autoSave) {
      setSimLastSavedAt(
        new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}),
      );
    } else {
      setSimUnsavedPaths((prev) => new Set(prev).add(droppedPath));
    }

    setFiles((prev) =>
      prev.map((f) =>
        f.path === simDragWidget.filePath
          ? {
              ...f,
              studioContent: text,
              status: normalizeLineEndings(f.content ?? '') === normalizeLineEndings(text) ? 'identical' : 'modified',
            }
          : f,
      ),
    );
    setSimDragWidget(null);
    setStatus(`Uploaded ${droppedPath} via Drag Me widget`, 'success');
  };

  // Delete single or multiple files from AI Studio
  const executeDeleteFiles = async (filePaths: string[]) => {
    let deletedCount = 0;
    for (const filePath of filePaths) {
      if (isExtension) {
        if (!connection.connected || connection.tabId === null) {
          setStatus('AI Studio tab is not connected.', 'error');
          break;
        }
        const res = await sendToContentScript<{success?: boolean; error?: string}>(
          connection.tabId,
          {type: 'deleteFile', filePath},
        );
        if (res?.success) {
          deletedCount += 1;
          setDeletedFiles((prev) => prev.filter((p) => p !== filePath));
        } else {
          setStatus(res?.error || `Failed to delete ${filePath}`, 'error');
        }
      } else {
        setSimStudioFiles((prev) => {
          const next = {...prev};
          delete next[filePath];
          return next;
        });
        setSimUnsavedPaths((prev) => {
          const next = new Set(prev);
          next.delete(filePath);
          return next;
        });
        if (simActiveFile === filePath) {
          const remaining = Object.keys(simStudioFilesRef.current).filter((p) => p !== filePath);
          setSimActiveFile(remaining[0] || '');
        }
        deletedCount += 1;
        setDeletedFiles((prev) => prev.filter((p) => p !== filePath));
      }
    }

    if (deletedCount > 0) {
      setStatus(
        deletedCount === 1
          ? `Deleted ${filePaths[0]} from AI Studio`
          : `Deleted ${deletedCount} files from AI Studio`,
        'success',
      );
    }
  };

  // Sync All changed files (and offer bulk deletion confirmation for deleted files)
  const handleSyncAll = async () => {
    const toSync = files.filter((f) => f.status === 'modified' || f.status === 'added');
    setSyncingAll(true);
    let syncedCount = 0;

    try {
      for (const file of toSync) {
        const ok = await handleSyncFile(file);
        if (ok) syncedCount += 1;
      }

      if (deletedFiles.length > 0) {
        setPendingDelete({kind: 'bulk', filePaths: [...deletedFiles]});
      } else if (syncedCount > 0) {
        setStatus(`Synced all ${syncedCount} changed files to AI Studio`, 'success');
      }
    } finally {
      setSyncingAll(false);
    }
  };

  const handleToggleFolder = (path: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const handleExpandAll = () => {
    setExpandedFolders(new Set(getAllFolderPaths(treeNodes)));
  };

  const handleCollapseAll = () => {
    setExpandedFolders(new Set());
  };

  return (
    <div className="flex h-full w-full overflow-hidden bg-[#F8F9FA] dark:bg-[#131518]">
      {!isExtension ? (
        <StudioSimulator
          studioFiles={simStudioFiles}
          activeFilePath={simActiveFile}
          unsavedPaths={simUnsavedPaths}
          lastSavedAt={simLastSavedAt}
          scanningFilePath={simScanningPath}
          dragWidget={simDragWidget}
          onSelectFile={setSimActiveFile}
          onSaveAll={() => {
            setSimUnsavedPaths(new Set());
            setSimLastSavedAt(
              new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}),
            );
            setStatus('Saved workspace changes in AI Studio', 'success');
          }}
          onDropWidgetIntoFolder={handleDropWidgetIntoFolder}
          onDismissDragWidget={() => setSimDragWidget(null)}
        />
      ) : null}

      <SidePanel
        theme={theme}
        onToggleTheme={handleToggleTheme}
        connection={connection}
        onRetryConnection={initializeForActiveTab}
        autoSave={autoSave}
        onToggleAutoSave={handleToggleAutoSave}
        sourceMode={sourceMode}
        onChangeSourceMode={handleChangeSourceMode}
        localFolderName={localFolderName}
        needsPermission={needsPermission}
        onSelectLocalFolder={handleSelectLocalFolder}
        onGrantLocalPermission={handleGrantLocalPermission}
        onRefreshLocal={handleRefreshLocal}
        githubConfig={githubConfig}
        onChangeGitHubConfig={handleChangeGitHubConfig}
        onFetchGitHub={handleFetchGitHub}
        onAutoDetectGitHub={handleAutoDetectGitHub}
        fetchingGitHub={fetchingGitHub}
        detectingGitHub={detectingGitHub}
        files={files}
        treeNodes={treeNodes}
        deletedFiles={deletedFiles}
        expandedFolders={expandedFolders}
        onToggleFolder={handleToggleFolder}
        onExpandAll={handleExpandAll}
        onCollapseAll={handleCollapseAll}
        diffRunning={diffRunning}
        diffProgress={diffProgress}
        onRunDiffCheck={handleRunDiffCheck}
        tipDismissed={tipDismissed}
        onDismissTip={handleDismissTip}
        syncingPaths={syncingPaths}
        syncingAll={syncingAll}
        onOpenDiff={handleOpenDiff}
        onSyncFile={handleSyncFile}
        onSyncAll={handleSyncAll}
        onSpawnDragWidget={handleSpawnDragWidget}
        onRequestDeleteFile={(filePath) => setPendingDelete({kind: 'single', filePath})}
        statusMessage={statusMessage}
        statusTone={statusTone}
        fullWidth={isExtension}
      />

      {/* LCS Line-by-Line Diff Modal */}
      {diffModalState ? (
        <DiffModal
          filePath={diffModalState.file.path}
          studioContent={diffModalState.studioContent}
          sourceContent={diffModalState.sourceContent}
          isNewFile={diffModalState.isNewFile}
          syncing={syncingPaths.has(diffModalState.file.path)}
          onClose={() => setDiffModalState(null)}
          onSync={async () => {
            const ok = await handleSyncFile(diffModalState.file);
            if (ok) setDiffModalState(null);
          }}
        />
      ) : null}

      {/* Single or Bulk Delete Confirmation Modal */}
      {pendingDelete ? (
        <ConfirmDialog
          title={
            pendingDelete.kind === 'single'
              ? 'Delete file from AI Studio?'
              : `Delete ${pendingDelete.filePaths.length} missing ${
                  pendingDelete.filePaths.length === 1 ? 'file' : 'files'
                } from AI Studio?`
          }
          description={
            pendingDelete.kind === 'single'
              ? `This will permanently remove "${pendingDelete.filePath}" from your Google AI Studio workspace.`
              : 'The following files exist in AI Studio but are missing from your source workspace. Delete them from AI Studio to finish syncing?'
          }
          confirmLabel={pendingDelete.kind === 'single' ? 'Delete File' : 'Delete All Missing'}
          items={pendingDelete.kind === 'bulk' ? pendingDelete.filePaths : [pendingDelete.filePath]}
          onCancel={() => setPendingDelete(null)}
          onConfirm={async () => {
            const targets =
              pendingDelete.kind === 'single'
                ? [pendingDelete.filePath]
                : pendingDelete.filePaths;
            setPendingDelete(null);
            await executeDeleteFiles(targets);
          }}
        />
      ) : null}
    </div>
  );
}
