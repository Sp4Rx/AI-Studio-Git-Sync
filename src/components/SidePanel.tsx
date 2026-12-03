import {useState} from 'react';
import {
  AlertCircle,
  ArrowUpFromLine,
  ChevronsDownUp,
  ChevronsUpDown,
  Eye,
  EyeOff,
  FolderOpen,
  GitBranch,
  GitCompareArrows,
  GripVertical,
  Info,
  KeyRound,
  Moon,
  RefreshCw,
  Search,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import {isNestedNewFile} from '../lib/tree';
import type {
  FileTreeNode,
  GitHubConfig,
  SourceMode,
  StudioConnectionState,
  WorkspaceFile,
} from '../lib/types';
import {FileIcon} from './FileIcon';
import {FileTree} from './FileTree';

interface SidePanelProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  connection: StudioConnectionState;
  onRetryConnection: () => void;
  autoSave: boolean;
  onToggleAutoSave: () => void;
  sourceMode: SourceMode;
  onChangeSourceMode: (mode: SourceMode) => void;
  // Local workspace props
  localFolderName: string | null;
  needsPermission: boolean;
  onSelectLocalFolder: () => void;
  onGrantLocalPermission: () => void;
  onRefreshLocal: () => void;
  // GitHub props
  githubConfig: GitHubConfig;
  onChangeGitHubConfig: (next: GitHubConfig) => void;
  onFetchGitHub: () => void;
  onAutoDetectGitHub: () => void;
  fetchingGitHub: boolean;
  detectingGitHub: boolean;
  // Tree & diff props
  files: WorkspaceFile[];
  treeNodes: FileTreeNode[];
  deletedFiles: string[];
  expandedFolders: Set<string>;
  onToggleFolder: (path: string) => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
  diffRunning: boolean;
  diffProgress: {current: number; total: number; filePath: string} | null;
  onRunDiffCheck: () => void;
  tipDismissed: boolean;
  onDismissTip: () => void;
  // Sync & actions
  syncingPaths: Set<string>;
  syncingAll: boolean;
  onOpenDiff: (file: WorkspaceFile) => void;
  onSyncFile: (file: WorkspaceFile) => void;
  onSyncAll: () => void;
  onSpawnDragWidget: (file: WorkspaceFile) => void;
  onRequestDeleteFile: (filePath: string) => void;
  // Status bar
  statusMessage: string;
  statusTone: 'neutral' | 'success' | 'warning' | 'error';
  fullWidth: boolean;
}

const DRAG_ME_TOOLTIP =
  'AI Studio dynamically manages its folder tree and blocks programmatic drops into subfolders. Click Drag Me to spawn a floating draggable card in AI Studio so you can drop it onto the target folder manually.';

export function SidePanel({
  theme,
  onToggleTheme,
  connection,
  onRetryConnection,
  autoSave,
  onToggleAutoSave,
  sourceMode,
  onChangeSourceMode,
  localFolderName,
  needsPermission,
  onSelectLocalFolder,
  onGrantLocalPermission,
  onRefreshLocal,
  githubConfig,
  onChangeGitHubConfig,
  onFetchGitHub,
  onAutoDetectGitHub,
  fetchingGitHub,
  detectingGitHub,
  files,
  treeNodes,
  deletedFiles,
  expandedFolders,
  onToggleFolder,
  onExpandAll,
  onCollapseAll,
  diffRunning,
  diffProgress,
  onRunDiffCheck,
  tipDismissed,
  onDismissTip,
  syncingPaths,
  syncingAll,
  onOpenDiff,
  onSyncFile,
  onSyncAll,
  onSpawnDragWidget,
  onRequestDeleteFile,
  statusMessage,
  statusTone,
  fullWidth,
}: SidePanelProps) {
  const [showToken, setShowToken] = useState(false);

  const modifiedFiles = files.filter((f) => f.status === 'modified');
  const addedFiles = files.filter((f) => f.status === 'added');
  const changedFiles = [...modifiedFiles, ...addedFiles];
  const hasGitChanges = changedFiles.length > 0 || deletedFiles.length > 0;

  return (
    <aside
      aria-label="AI Studio Git Sync Side Panel"
      className={`flex h-full flex-col bg-[#F8F9FA] text-[#1F1F1F] dark:bg-[#131518] dark:text-[#E8EAED] ${
        fullWidth ? 'w-full' : 'w-full lg:w-[420px] lg:shrink-0'
      }`}
    >
      {/* Slim 4-Color Google Accent Bar */}
      <div className="grid h-[3px] w-full shrink-0 grid-cols-4" aria-hidden="true">
        <div className="bg-[#4285F4]" />
        <div className="bg-[#EA4335]" />
        <div className="bg-[#FBBC05]" />
        <div className="bg-[#34A853]" />
      </div>

      {/* Compact Top Header */}
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-[#1B1F24]">
        <div className="flex min-w-0 items-center gap-2.5">
          <img
            src="/icons/icon32.png"
            alt=""
            width={22}
            height={22}
            className="h-[22px] w-[22px] shrink-0 rounded"
          />
          <h1 className="truncate text-[15px] font-semibold tracking-tight text-slate-900 whitespace-nowrap dark:text-slate-100">
            AI Studio Git Sync
          </h1>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
        >
          {theme === 'dark' ? (
            <Sun className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Moon className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </header>

      {/* Scrollable Main Content */}
      <main className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3">
        {/* Workspace Status Banner */}
        <section
          aria-label="Workspace connection status"
          className={`rounded-xl border px-3 py-2.5 text-xs ${
            connection.connected
              ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-[#1B1F24]'
              : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-medium">
                {!connection.connected ? (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                ) : null}
                <span className="truncate text-slate-900 dark:text-slate-100">
                  {connection.connected ? 'AI Studio Connected' : 'AI Studio Tab Unreachable'}
                </span>
              </div>
              <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {connection.connected
                  ? `Project: ${connection.projectLabel}`
                  : connection.errorMessage}
              </p>
            </div>
            {!connection.connected ? (
              <button
                type="button"
                onClick={onRetryConnection}
                className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-700 transition-colors hover:bg-rose-50 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200 whitespace-nowrap shrink-0"
              >
                Retry
              </button>
            ) : null}
          </div>
        </section>

        {/* Prominent Auto Save Syncs Toggle Card */}
        <section
          aria-label="Auto Save Syncs setting"
          className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 dark:border-slate-800 dark:bg-[#1B1F24]"
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Auto Save Syncs
            </div>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
              Triggers Ctrl+S and clicks AI Studio&apos;s Save button after syncing.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoSave}
            aria-label="Toggle Auto Save Syncs"
            onClick={onToggleAutoSave}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
              autoSave ? 'bg-[#1A73E8]' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                autoSave ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </section>

        {/* Source Mode Selector + Source Controls */}
        <section
          aria-label="Sync source configuration"
          className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#1B1F24]"
        >
          <div
            role="tablist"
            aria-label="Source mode"
            className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#131518]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={sourceMode === 'local'}
              onClick={() => onChangeSourceMode('local')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                sourceMode === 'local'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#232830] dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
              Local Workspace
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sourceMode === 'github'}
              onClick={() => onChangeSourceMode('github')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                sourceMode === 'github'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#232830] dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
              GitHub Repo
            </button>
          </div>

          {sourceMode === 'local' ? (
            <div className="mt-3 space-y-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onSelectLocalFolder}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1A73E8] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1557B0] whitespace-nowrap"
                >
                  <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  {localFolderName ? 'Change Folder' : 'Select Folder'}
                </button>
                <button
                  type="button"
                  onClick={onRefreshLocal}
                  aria-label="Refresh local workspace files"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Refresh
                </button>
              </div>

              {needsPermission ? (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
                  <span className="truncate">Read permission needed for {localFolderName}</span>
                  <button
                    type="button"
                    onClick={onGrantLocalPermission}
                    className="rounded-md bg-amber-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-amber-700 whitespace-nowrap shrink-0"
                  >
                    Grant Access
                  </button>
                </div>
              ) : null}

              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span className="truncate font-mono">
                  {localFolderName ? localFolderName : 'No folder selected'}
                </span>
                <span className="shrink-0 font-mono tabular-nums">
                  {files.length} {files.length === 1 ? 'file' : 'files'}
                </span>
              </div>
            </div>
          ) : (
            <form
              className="mt-3 space-y-2.5"
              onSubmit={(e) => {
                e.preventDefault();
                onFetchGitHub();
              }}
            >
              <div>
                <label
                  htmlFor="gh-repo-input"
                  className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300"
                >
                  Repository (owner/repo)
                </label>
                <input
                  id="gh-repo-input"
                  type="text"
                  value={githubConfig.repo}
                  onChange={(e) =>
                    onChangeGitHubConfig({...githubConfig, repo: e.target.value})
                  }
                  placeholder="owner/repository"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#131518] dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="gh-branch-input"
                    className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300"
                  >
                    Branch
                  </label>
                  <input
                    id="gh-branch-input"
                    type="text"
                    value={githubConfig.branch}
                    onChange={(e) =>
                      onChangeGitHubConfig({...githubConfig, branch: e.target.value})
                    }
                    placeholder="main"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#131518] dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="gh-token-input"
                    className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300"
                  >
                    <KeyRound className="h-3 w-3 text-slate-400" aria-hidden="true" />
                    Token (optional)
                  </label>
                  <div className="relative">
                    <input
                      id="gh-token-input"
                      type={showToken ? 'text' : 'password'}
                      value={githubConfig.token}
                      onChange={(e) =>
                        onChangeGitHubConfig({...githubConfig, token: e.target.value})
                      }
                      placeholder="ghp_..."
                      className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-2.5 pr-7 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#131518] dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowToken((prev) => !prev)}
                      aria-label={showToken ? 'Hide GitHub token' : 'Show GitHub token'}
                      className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      {showToken ? (
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="submit"
                  disabled={fetchingGitHub}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#1A73E8] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1557B0] disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${fetchingGitHub ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  {fetchingGitHub ? 'Fetching...' : 'Fetch Files'}
                </button>
                <button
                  type="button"
                  disabled={detectingGitHub}
                  onClick={onAutoDetectGitHub}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  {detectingGitHub ? 'Detecting...' : 'Auto-Detect'}
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Top "Git Changes" Summary Card */}
        {hasGitChanges ? (
          <section
            aria-label="Git Changes summary"
            className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#1B1F24]"
          >
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
              <div className="min-w-0">
                <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Git Changes
                </h2>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  {modifiedFiles.length > 0 ? (
                    <span className="text-amber-600 dark:text-amber-400">
                      {modifiedFiles.length} modified
                    </span>
                  ) : null}
                  {modifiedFiles.length > 0 && (addedFiles.length > 0 || deletedFiles.length > 0) ? (
                    <span aria-hidden="true">·</span>
                  ) : null}
                  {addedFiles.length > 0 ? (
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {addedFiles.length} added
                    </span>
                  ) : null}
                  {addedFiles.length > 0 && deletedFiles.length > 0 ? (
                    <span aria-hidden="true">·</span>
                  ) : null}
                  {deletedFiles.length > 0 ? (
                    <span className="text-rose-600 dark:text-rose-400">
                      {deletedFiles.length} deleted
                    </span>
                  ) : null}
                </div>
              </div>

              <button
                type="button"
                disabled={syncingAll}
                onClick={onSyncAll}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A73E8] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1557B0] disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <ArrowUpFromLine className="h-3.5 w-3.5" aria-hidden="true" />
                {syncingAll ? 'Syncing...' : 'Sync All'}
              </button>
            </div>

            <ul className="mt-2 space-y-1">
              {changedFiles.map((file) => {
                const nestedNew = isNestedNewFile(file);
                const isSyncing = syncingPaths.has(file.path);
                const actionLabel = isSyncing
                  ? 'Syncing...'
                  : nestedNew
                    ? 'Upload to Root'
                    : file.status === 'added'
                      ? 'Upload'
                      : 'Overwrite';

                return (
                  <li
                    key={file.path}
                    className={`rounded-lg px-1.5 py-1.5 text-xs transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                      nestedNew ? 'space-y-1.5' : 'flex items-center justify-between gap-2'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <FileIcon name={file.name} className="h-3.5 w-3.5 shrink-0" />
                      <span
                        title={file.path}
                        className="truncate font-mono text-[11px] text-slate-800 dark:text-slate-200"
                      >
                        {file.path}
                      </span>
                      <span
                        className={`shrink-0 text-[11px] font-medium ${
                          file.status === 'modified'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {file.status === 'modified' ? 'M' : 'A'}
                      </span>
                    </div>

                    <div
                      className={`flex shrink-0 items-center gap-1 ${
                        nestedNew ? 'justify-end' : ''
                      }`}
                    >
                      {file.isText ? (
                        <button
                          type="button"
                          onClick={() => onOpenDiff(file)}
                          aria-label={`Diff ${file.path}`}
                          className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          Diff
                        </button>
                      ) : null}

                      {nestedNew ? (
                        <button
                          type="button"
                          onClick={() => onSpawnDragWidget(file)}
                          title={DRAG_ME_TOOLTIP}
                          aria-label={`Drag Me for ${file.path}`}
                          className="inline-flex items-center gap-0.5 rounded bg-orange-600 px-1.5 py-0.5 text-[11px] font-medium text-white hover:bg-orange-700 whitespace-nowrap"
                        >
                          <GripVertical className="h-3 w-3" aria-hidden="true" />
                          Drag Me
                        </button>
                      ) : null}

                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={() => onSyncFile(file)}
                        aria-label={`${actionLabel} ${file.path}`}
                        className="rounded bg-[#1A73E8] px-1.5 py-0.5 text-[11px] font-medium text-white hover:bg-[#1557B0] disabled:opacity-50 whitespace-nowrap"
                      >
                        {actionLabel}
                      </button>
                    </div>
                  </li>
                );
              })}

              {deletedFiles.map((filePath) => (
                <li
                  key={filePath}
                  className="flex items-center justify-between gap-2 rounded-lg px-1.5 py-1.5 text-xs transition-colors hover:bg-rose-50/70 dark:hover:bg-rose-950/30"
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="shrink-0 font-mono text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                      [Deleted]
                    </span>
                    <span
                      title={filePath}
                      className="truncate font-mono text-[11px] text-slate-700 line-through dark:text-slate-300"
                    >
                      {filePath}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onRequestDeleteFile(filePath)}
                    aria-label={`Delete ${filePath} from AI Studio`}
                    className="inline-flex items-center gap-1 rounded bg-rose-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-rose-700 whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* File Tree Section + Toolbar + Tip Card */}
        <section
          aria-label="Workspace files"
          className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#1B1F24]"
        >
          {/* Toolbar */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={diffRunning || files.length === 0 || !connection.connected}
              onClick={onRunDiffCheck}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <GitCompareArrows
                className={`h-3.5 w-3.5 text-[#1A73E8] dark:text-blue-400 ${
                  diffRunning ? 'animate-pulse' : ''
                }`}
                aria-hidden="true"
              />
              {diffRunning ? 'Scanning...' : 'Run Diff Check'}
            </button>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onExpandAll}
                disabled={files.length === 0}
                aria-label="Expand all folders"
                title="Expand All"
                className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap"
              >
                <ChevronsUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                Expand All
              </button>
              <button
                type="button"
                onClick={onCollapseAll}
                disabled={files.length === 0}
                aria-label="Collapse all folders"
                title="Collapse All"
                className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap"
              >
                <ChevronsDownUp className="h-3.5 w-3.5" aria-hidden="true" />
                Collapse All
              </button>
            </div>
          </div>

          {/* Diff Progress Bar */}
          {diffRunning && diffProgress ? (
            <div className="mt-2.5 space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                <span className="truncate font-mono">Checking {diffProgress.filePath}</span>
                <span className="shrink-0 font-mono tabular-nums">
                  {diffProgress.current}/{diffProgress.total}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-[#1A73E8] transition-all duration-150"
                  style={{
                    width: `${Math.round(
                      (diffProgress.current / Math.max(1, diffProgress.total)) * 100,
                    )}%`,
                  }}
                />
              </div>
            </div>
          ) : null}

          {/* Dismissible Diff Tip Card */}
          {!tipDismissed ? (
            <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-blue-200/80 bg-blue-50/70 px-2.5 py-2 text-[11px] leading-relaxed text-slate-700 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-slate-300">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1A73E8] dark:text-blue-400" aria-hidden="true" />
              <p className="flex-1">
                <strong>Run Diff Check</strong> sequentially opens files in AI Studio to read their
                current content, then restores your active file and folds other folders back down.
              </p>
              <button
                type="button"
                onClick={onDismissTip}
                aria-label="Dismiss diff tip"
                className="rounded p-0.5 text-slate-400 transition-colors hover:bg-blue-100 hover:text-slate-700 dark:hover:bg-blue-900/50 dark:hover:text-slate-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : null}

          {/* Tree Body */}
          <div className="mt-2.5">
            {files.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 px-4 py-8 text-center dark:border-slate-800">
                <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  No workspace files loaded
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {sourceMode === 'local'
                    ? 'Select a local project folder to compare and sync files.'
                    : 'Enter a GitHub repository and click Fetch Files or Auto-Detect.'}
                </p>
              </div>
            ) : (
              <FileTree
                nodes={treeNodes}
                expandedFolders={expandedFolders}
                syncingPaths={syncingPaths}
                onToggleFolder={onToggleFolder}
                onOpenDiff={onOpenDiff}
                onSyncFile={onSyncFile}
                onSpawnDragWidget={onSpawnDragWidget}
              />
            )}
          </div>
        </section>
      </main>

      {/* Clean Single-Line Status Bar */}
      <footer
        role="status"
        aria-live="polite"
        className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-200 bg-white px-3.5 py-2 text-[11px] dark:border-slate-800 dark:bg-[#1B1F24]"
      >
        <span
          className={`truncate ${
            statusTone === 'error'
              ? 'font-medium text-rose-600 dark:text-rose-400'
              : statusTone === 'success'
                ? 'font-medium text-emerald-700 dark:text-emerald-400'
                : statusTone === 'warning'
                  ? 'font-medium text-amber-700 dark:text-amber-400'
                  : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          {statusMessage}
        </span>
      </footer>
    </aside>
  );
}
