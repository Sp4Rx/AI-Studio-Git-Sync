import {useMemo, useState} from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  GitBranch,
  GripVertical,
  Save,
  X,
} from 'lucide-react';
import {DEMO_GITHUB_INFO} from '../lib/demoWorkspace';
import type {ActiveDragWidget} from '../lib/types';
import {FileIcon} from './FileIcon';

interface StudioSimulatorProps {
  studioFiles: Record<string, string>;
  activeFilePath: string;
  unsavedPaths: Set<string>;
  lastSavedAt: string | null;
  scanningFilePath: string | null;
  dragWidget: ActiveDragWidget | null;
  onSelectFile: (path: string) => void;
  onSaveAll: () => void;
  onDropWidgetIntoFolder: (folderPath: string) => void;
  onDismissDragWidget: () => void;
}

interface SimNode {
  name: string;
  path: string;
  type: 'folder' | 'file';
  children?: SimNode[];
}

function buildSimTree(paths: string[]): SimNode[] {
  const roots: SimNode[] = [];
  const folders = new Map<string, SimNode>();

  const ensureFolder = (folderPath: string): SimNode => {
    const existing = folders.get(folderPath);
    if (existing) return existing;
    const parts = folderPath.split('/');
    const node: SimNode = {
      name: parts[parts.length - 1],
      path: folderPath,
      type: 'folder',
      children: [],
    };
    folders.set(folderPath, node);
    if (parts.length === 1) {
      roots.push(node);
    } else {
      ensureFolder(parts.slice(0, -1).join('/')).children!.push(node);
    }
    return node;
  };

  for (const p of paths) {
    const parts = p.split('/').filter(Boolean);
    const fileNode: SimNode = {
      name: parts[parts.length - 1],
      path: p,
      type: 'file',
    };
    if (parts.length === 1) {
      roots.push(fileNode);
    } else {
      ensureFolder(parts.slice(0, -1).join('/')).children!.push(fileNode);
    }
  }

  const sortNodes = (nodes: SimNode[]) => {
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const n of nodes) {
      if (n.children) sortNodes(n.children);
    }
  };
  sortNodes(roots);
  return roots;
}

export function StudioSimulator({
  studioFiles,
  activeFilePath,
  unsavedPaths,
  lastSavedAt,
  scanningFilePath,
  dragWidget,
  onSelectFile,
  onSaveAll,
  onDropWidgetIntoFolder,
  onDismissDragWidget,
}: StudioSimulatorProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [dropHoverFolder, setDropHoverFolder] = useState<string | null>(null);
  const [isDraggingWidget, setIsDraggingWidget] = useState(false);

  const filePaths = useMemo(() => Object.keys(studioFiles).sort(), [studioFiles]);
  const tree = useMemo(() => buildSimTree(filePaths), [filePaths]);
  const activeContent = studioFiles[activeFilePath] ?? '';
  const activeLines = useMemo(() => activeContent.split('\n'), [activeContent]);
  const hasUnsaved = unsavedPaths.size > 0;

  const toggleFolder = (folderPath: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(folderPath)) next.delete(folderPath);
      else next.add(folderPath);
      return next;
    });
  };

  const renderTree = (nodes: SimNode[], depth: number) =>
    nodes.map((node) => {
      if (node.type === 'folder') {
        const isOpen = !collapsed.has(node.path);
        const isDropTarget = dropHoverFolder === node.path;
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() => {
                if (dragWidget) {
                  onDropWidgetIntoFolder(node.path);
                  return;
                }
                toggleFolder(node.path);
              }}
              onDragOver={(e) => {
                if (!dragWidget) return;
                e.preventDefault();
                setDropHoverFolder(node.path);
              }}
              onDragLeave={() => {
                if (dropHoverFolder === node.path) setDropHoverFolder(null);
              }}
              onDrop={(e) => {
                if (!dragWidget) return;
                e.preventDefault();
                setDropHoverFolder(null);
                setIsDraggingWidget(false);
                onDropWidgetIntoFolder(node.path);
              }}
              aria-expanded={isOpen}
              style={{paddingLeft: `${10 + depth * 14}px`}}
              className={`flex w-full items-center gap-1.5 rounded-md py-1.5 pr-2 text-left text-xs transition-colors ${
                isDropTarget
                  ? 'bg-orange-100 text-orange-900 ring-1 ring-orange-500 dark:bg-orange-950/60 dark:text-orange-200'
                  : dragWidget
                    ? 'text-slate-800 hover:bg-orange-50 dark:text-slate-200 dark:hover:bg-orange-950/40'
                    : 'text-slate-700 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800/70'
              }`}
            >
              {isOpen ? (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              )}
              <FileIcon name={node.name} isFolder isOpen={isOpen} className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate font-medium">{node.name}</span>
              {dragWidget ? (
                <span className="ml-auto shrink-0 text-[10px] font-medium text-orange-600 dark:text-orange-400">
                  Drop here
                </span>
              ) : null}
            </button>
            {isOpen && node.children ? <div>{renderTree(node.children, depth + 1)}</div> : null}
          </div>
        );
      }

      const isActive = node.path === activeFilePath;
      const isScanning = node.path === scanningFilePath;
      const isDirty = unsavedPaths.has(node.path);

      return (
        <button
          key={node.path}
          type="button"
          onClick={() => onSelectFile(node.path)}
          style={{paddingLeft: `${26 + depth * 14}px`}}
          className={`flex w-full items-center gap-1.5 rounded-md py-1.5 pr-2 text-left text-xs transition-colors ${
            isScanning
              ? 'bg-blue-100 text-blue-900 dark:bg-blue-950/70 dark:text-blue-200'
              : isActive
                ? 'bg-slate-200/90 font-medium text-slate-900 dark:bg-slate-800 dark:text-white'
                : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/50'
          }`}
        >
          <FileIcon name={node.name} className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{node.name}</span>
          {isDirty ? (
            <span className="ml-auto shrink-0 text-[10px] text-amber-600 dark:text-amber-400">
              Unsaved
            </span>
          ) : null}
        </button>
      );
    });

  return (
    <section
      aria-label="Interactive Google AI Studio Target Workspace"
      className="relative hidden min-w-0 flex-1 flex-col overflow-hidden border-r border-slate-200 bg-white lg:flex dark:border-slate-800 dark:bg-[#16191D]"
    >
      {/* Simulated AI Studio Workspace Header */}
      <header className="flex items-center justify-between gap-6 border-b border-slate-200 bg-[#F8F9FA] px-5 py-3 dark:border-slate-800 dark:bg-[#1B1F24]">
        <div className="flex min-w-0 items-center gap-3">
          <span className="text-sm font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-100">
            Google AI Studio
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            /
          </span>
          <span className="truncate font-mono text-xs text-slate-600 dark:text-slate-300">
            apps/demo-project-aistudio
          </span>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 whitespace-nowrap dark:text-slate-300">
            <GitBranch className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span className="font-mono">
              {DEMO_GITHUB_INFO.repo} on {DEMO_GITHUB_INFO.branch}
            </span>
          </span>

          <button
            type="button"
            onClick={onSaveAll}
            disabled={!hasUnsaved}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-55 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            {hasUnsaved ? (
              <>
                <Save className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                Save
              </>
            ) : (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                {lastSavedAt ? `Saved ${lastSavedAt}` : 'Saved'}
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Split: Tree + Monaco Code Preview */}
      <div className="flex min-h-0 flex-1">
        {/* Left AI Studio File Tree */}
        <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-[#FBFBFD] dark:border-slate-800 dark:bg-[#14171B]">
          <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2.5 dark:border-slate-800">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              AI Studio Files
            </span>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {filePaths.length}
            </span>
          </div>
          <div className="flex-1 overflow-auto p-2">{renderTree(tree, 0)}</div>
          <div className="border-t border-slate-200 px-3 py-2 text-[11px] leading-relaxed text-slate-500 dark:border-slate-800 dark:text-slate-400">
            Preview target simulating AI Studio&apos;s Monaco editor &amp; file tree. Load{' '}
            <code className="font-mono text-slate-700 dark:text-slate-300">dist/</code> in{' '}
            <code className="font-mono text-slate-700 dark:text-slate-300">chrome://extensions</code>{' '}
            to sync real AI Studio tabs.
          </div>
        </aside>

        {/* Right Monaco Editor Surface */}
        <div className="flex min-w-0 flex-1 flex-col bg-white dark:bg-[#121519]">
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2 dark:border-slate-800 dark:bg-[#181C21]">
            <div className="flex min-w-0 items-center gap-2">
              <FileIcon name={activeFilePath} className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate font-mono text-xs font-medium text-slate-800 dark:text-slate-200">
                {activeFilePath || 'No file selected'}
              </span>
              {unsavedPaths.has(activeFilePath) ? (
                <span className="text-[11px] text-amber-600 dark:text-amber-400">· Modified</span>
              ) : null}
            </div>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {activeLines.length} lines
            </span>
          </div>

          <div className="flex-1 overflow-auto p-3 font-mono text-xs leading-6">
            {activeFilePath && Object.prototype.hasOwnProperty.call(studioFiles, activeFilePath) ? (
              <table className="w-full border-collapse">
                <tbody>
                  {activeLines.map((line, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                      <td className="w-10 select-none pr-4 text-right text-slate-400 tabular-nums dark:text-slate-600">
                        {idx + 1}
                      </td>
                      <td className="whitespace-pre text-slate-800 dark:text-slate-200">
                        {line === '' ? ' ' : line}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="flex h-full items-center justify-center font-sans text-xs text-slate-500 dark:text-slate-400">
                Select a file from AI Studio Files to inspect its live synced content.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Floating "Drag Me" Widget (mirrors content.js createLocalDraggableWidget) */}
      {dragWidget ? (
        <div
          id="aistudio-git-sync-drag-widget"
          draggable
          onDragStart={(e) => {
            setIsDraggingWidget(true);
            e.dataTransfer.effectAllowed = 'copy';
            e.dataTransfer.setData('text/plain', dragWidget.filePath);
          }}
          onDragEnd={() => {
            setIsDraggingWidget(false);
            setDropHoverFolder(null);
          }}
          className={`absolute right-5 bottom-5 z-30 w-80 cursor-grab rounded-xl border border-orange-500 bg-[#1E222A] p-3.5 text-slate-100 shadow-2xl transition-opacity ${
            isDraggingWidget ? 'opacity-75' : 'opacity-100'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <GripVertical className="h-4 w-4 shrink-0 text-orange-400" aria-hidden="true" />
              <span className="truncate font-mono text-xs font-semibold text-orange-300">
                Upload: {dragWidget.filePath}
              </span>
            </div>
            <button
              type="button"
              onClick={onDismissDragWidget}
              aria-label="Dismiss upload widget"
              className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
            Drag me onto your target folder in the file tree!
          </p>
          <div className="mt-2.5 flex items-center justify-between border-t border-slate-700/80 pt-2 text-[11px] text-slate-400">
            <span>Or click a folder on the left to drop</span>
            <button
              type="button"
              onClick={() => {
                const parentFolder = dragWidget.filePath.includes('/')
                  ? dragWidget.filePath.split('/').slice(0, -1).join('/')
                  : '';
                onDropWidgetIntoFolder(parentFolder);
              }}
              className="rounded bg-orange-600 px-2 py-0.5 font-medium text-white transition-colors hover:bg-orange-700"
            >
              Drop to Target
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
