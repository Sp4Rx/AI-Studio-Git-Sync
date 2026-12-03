import {useMemo} from 'react';
import {ArrowUpFromLine, X} from 'lucide-react';
import {computeLineDiff, summarizeDiff} from '../lib/diff';

interface DiffModalProps {
  filePath: string;
  studioContent: string;
  sourceContent: string;
  isNewFile: boolean;
  syncing: boolean;
  onSync: () => void;
  onClose: () => void;
}

export function DiffModal({
  filePath,
  studioContent,
  sourceContent,
  isNewFile,
  syncing,
  onSync,
  onClose,
}: DiffModalProps) {
  const lines = useMemo(
    () => computeLineDiff(studioContent, sourceContent),
    [studioContent, sourceContent],
  );
  const summary = useMemo(() => summarizeDiff(lines), [lines]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="diff-modal-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-[#1B1F24]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="min-w-0">
            <h2
              id="diff-modal-title"
              className="truncate font-mono text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              {filePath}
            </h2>
            <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono text-rose-600 dark:text-rose-400">
                - AI Studio ({isNewFile ? 'missing' : `${summary.removed} removed`})
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-emerald-600 dark:text-emerald-400">
                + Source ({summary.added} added)
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close diff modal"
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Diff Content */}
        <div className="flex-1 overflow-auto bg-slate-50 font-mono text-xs leading-5 dark:bg-[#121519]">
          {!summary.hasChanges ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-slate-500 dark:text-slate-400">
              <p className="font-sans text-sm font-medium text-slate-700 dark:text-slate-200">
                Files are identical
              </p>
              <p className="mt-1 font-sans text-xs">
                AI Studio already matches your source file line for line.
              </p>
            </div>
          ) : (
            <table className="w-full border-collapse">
              <tbody>
                {lines.map((line, idx) => {
                  const rowTone =
                    line.type === 'removed'
                      ? 'bg-rose-50 text-rose-900 dark:bg-rose-950/45 dark:text-rose-200'
                      : line.type === 'added'
                        ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/45 dark:text-emerald-200'
                        : 'text-slate-700 dark:text-slate-300';
                  const gutterTone =
                    line.type === 'removed'
                      ? 'bg-rose-100/80 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                      : line.type === 'added'
                        ? 'bg-emerald-100/80 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                        : 'text-slate-400 dark:text-slate-500';
                  const marker =
                    line.type === 'removed' ? '-' : line.type === 'added' ? '+' : ' ';

                  return (
                    <tr key={idx} className={rowTone}>
                      <td
                        className={`w-9 select-none border-r border-slate-200/70 px-2 text-right tabular-nums dark:border-slate-800 ${gutterTone}`}
                      >
                        {line.oldLineNumber ?? ''}
                      </td>
                      <td
                        className={`w-9 select-none border-r border-slate-200/70 px-2 text-right tabular-nums dark:border-slate-800 ${gutterTone}`}
                      >
                        {line.newLineNumber ?? ''}
                      </td>
                      <td className="w-5 select-none px-1.5 text-center font-semibold">
                        {marker}
                      </td>
                      <td className="whitespace-pre-wrap break-all pr-3 py-0.5">
                        {line.content === '' ? ' ' : line.content}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-[#1B1F24]">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Close
          </button>
          <button
            type="button"
            disabled={syncing}
            onClick={onSync}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A73E8] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1557B0] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <ArrowUpFromLine className="h-3.5 w-3.5" aria-hidden="true" />
            {syncing ? 'Syncing...' : 'Overwrite AI Studio (Sync)'}
          </button>
        </div>
      </div>
    </div>
  );
}
