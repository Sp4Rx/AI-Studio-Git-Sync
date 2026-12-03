import {ChevronDown, ChevronRight, GripVertical} from 'lucide-react';
import {isNestedNewFile} from '../lib/tree';
import type {FileTreeNode, WorkspaceFile} from '../lib/types';
import {FileIcon} from './FileIcon';

interface FileTreeProps {
  nodes: FileTreeNode[];
  expandedFolders: Set<string>;
  syncingPaths: Set<string>;
  onToggleFolder: (path: string) => void;
  onOpenDiff: (file: WorkspaceFile) => void;
  onSyncFile: (file: WorkspaceFile) => void;
  onSpawnDragWidget: (file: WorkspaceFile) => void;
}

const DRAG_ME_TOOLTIP =
  'AI Studio dynamically manages its folder tree and blocks programmatic drops into subfolders. Click Drag Me to spawn a floating draggable card in AI Studio so you can drop it onto the target folder manually.';

export function FileTree({
  nodes,
  expandedFolders,
  syncingPaths,
  onToggleFolder,
  onOpenDiff,
  onSyncFile,
  onSpawnDragWidget,
}: FileTreeProps) {
  const renderNodes = (list: FileTreeNode[], depth: number) =>
    list.map((node) => {
      if (node.type === 'folder') {
        const isOpen = expandedFolders.has(node.path);
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() => onToggleFolder(node.path)}
              aria-expanded={isOpen}
              style={{paddingLeft: `${8 + depth * 14}px`}}
              className="flex w-full items-center gap-1.5 rounded-md py-1.5 pr-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-slate-200 dark:hover:bg-slate-800/70"
            >
              {isOpen ? (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              )}
              <FileIcon name={node.name} isFolder isOpen={isOpen} className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{node.name}</span>
              {node.changedCount > 0 ? (
                <span className="ml-auto shrink-0 font-mono text-[11px] text-amber-600 tabular-nums dark:text-amber-400">
                  {node.changedCount} changed
                </span>
              ) : null}
            </button>
            {isOpen && node.children ? <div>{renderNodes(node.children, depth + 1)}</div> : null}
          </div>
        );
      }

      const file = node.file!;
      const isSyncing = syncingPaths.has(file.path);
      const nestedNew = isNestedNewFile(file);

      const statusLabel =
        file.status === 'modified'
          ? 'Modified'
          : file.status === 'added'
            ? 'New'
            : file.status === 'identical'
              ? 'Synced'
              : null;

      const statusClass =
        file.status === 'modified'
          ? 'text-amber-600 dark:text-amber-400'
          : file.status === 'added'
            ? 'text-emerald-600 dark:text-emerald-400'
            : 'text-slate-400 dark:text-slate-500';

      const primaryActionLabel = isSyncing
        ? 'Syncing...'
        : nestedNew
          ? 'Upload to Root'
          : file.status === 'added'
            ? 'Upload'
            : file.status === 'modified'
              ? 'Overwrite'
              : 'Sync';

      return (
        <div
          key={file.path}
          style={{paddingLeft: `${24 + depth * 14}px`}}
          className={`group rounded-md py-1.5 pr-2 text-xs transition-colors hover:bg-slate-100/90 dark:hover:bg-slate-800/60 ${
            nestedNew ? 'flex flex-wrap items-center justify-between gap-y-1 gap-x-2' : 'flex items-center justify-between gap-2'
          }`}
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <FileIcon name={file.name} className="h-3.5 w-3.5 shrink-0" />
            <span
              title={file.path}
              className="truncate text-slate-800 dark:text-slate-200"
            >
              {file.name}
            </span>
            {statusLabel ? (
              <span className={`shrink-0 text-[11px] font-medium ${statusClass}`}>
                {statusLabel}
              </span>
            ) : null}
          </div>

          <div
            className={`flex shrink-0 items-center gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 ${
              nestedNew ? 'ml-auto' : ''
            }`}
          >
            {file.isText ? (
              <button
                type="button"
                onClick={() => onOpenDiff(file)}
                aria-label={`View diff for ${file.path}`}
                className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Diff
              </button>
            ) : null}

            {nestedNew ? (
              <button
                type="button"
                onClick={() => onSpawnDragWidget(file)}
                title={DRAG_ME_TOOLTIP}
                aria-label={`Drag Me upload widget for ${file.path}`}
                className="inline-flex items-center gap-0.5 rounded bg-orange-600 px-2 py-0.5 text-[11px] font-medium text-white transition-colors hover:bg-orange-700 whitespace-nowrap shrink-0"
              >
                <GripVertical className="h-3 w-3" aria-hidden="true" />
                Drag Me
              </button>
            ) : null}

            <button
              type="button"
              disabled={isSyncing}
              onClick={() => onSyncFile(file)}
              aria-label={`${primaryActionLabel} ${file.path}`}
              className="rounded bg-[#1A73E8] px-2 py-0.5 text-[11px] font-medium text-white transition-colors hover:bg-[#1557B0] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {primaryActionLabel}
            </button>
          </div>
        </div>
      );
    });

  return (
    <div role="tree" aria-label="Workspace file tree" className="space-y-0.5">
      {renderNodes(nodes, 0)}
    </div>
  );
}
