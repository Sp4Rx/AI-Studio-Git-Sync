export type SourceMode = 'local' | 'github';

export type FileDiffStatus = 'unknown' | 'identical' | 'modified' | 'added';

export interface WorkspaceFile {
  path: string;
  name: string;
  size?: number;
  isText: boolean;
  mimeType: string;
  status: FileDiffStatus;
  /** Source text content (cached once read/fetched) */
  content?: string;
  /** Source base64 content for binary files or drop simulation */
  base64?: string;
  /** Latest known AI Studio content for diffing */
  studioContent?: string;
  /** GitHub blob SHA for lazy fetching */
  sha?: string;
  /** Local FileSystemFileHandle when in Local Workspace mode */
  fileHandle?: FileSystemFileHandle;
}

export interface FileTreeNode {
  name: string;
  path: string;
  type: 'folder' | 'file';
  children?: FileTreeNode[];
  file?: WorkspaceFile;
  changedCount: number;
}

export interface GitHubConfig {
  repo: string;
  branch: string;
  token: string;
}

export interface DiffLine {
  type: 'context' | 'removed' | 'added';
  content: string;
  oldLineNumber?: number;
  newLineNumber?: number;
}

export interface DiffSummary {
  added: number;
  removed: number;
  unchanged: number;
  hasChanges: boolean;
}

export interface StudioConnectionState {
  connected: boolean;
  isExtension: boolean;
  tabId: number | null;
  tabUrl: string;
  appId: string;
  projectLabel: string;
  errorMessage: string | null;
}

export interface ActiveDragWidget {
  fileName: string;
  filePath: string;
  fileType: string;
  fileDataBase64: string;
  fileText?: string;
}
