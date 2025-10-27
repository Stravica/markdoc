export interface FileState {
  content: string;
  filePath: string | null;
  hasUnsavedChanges: boolean;
  lastSavedAt: Date | null;
}

export interface WindowSize {
  width: number;
  height: number;
}

export interface WindowPreferences {
  autosize: boolean;
  autoScroll: boolean;
  viewerSize: WindowSize | null;
  editorSize: WindowSize | null;
}

export interface SessionState {
  openFilePaths: string[];  // File paths of documents that were open
  activeFilePath: string | null;  // Which file was active
  editModes: Record<string, boolean>;  // Edit modes keyed by file path
}

// ===== Multi-document & Tab Management Types =====

export type DocumentId = string;

export interface Document {
  id: DocumentId;
  content: string;
  file_path: string | null;
  has_unsaved_changes: boolean;
  last_saved_at: number | null; // Unix timestamp
}

export interface TabInfo {
  id: DocumentId;
  title: string;
  path?: string;
  isDirty: boolean;
  isActive: boolean;
}

export interface RegistryState {
  documents: Document[];
  active_index: number | null;
}

export interface DocumentUpdate {
  docId: DocumentId;
  document: Document;
}

// Window labels for detached windows
export type WindowLabel = string;

export interface DetachedWindowInfo {
  label: WindowLabel;
  documentId: DocumentId;
  title: string;
}
