export interface FileState {
  content: string;
  filePath: string | null;
  hasUnsavedChanges: boolean;
}

export interface WindowSize {
  width: number;
  height: number;
}

export interface WindowPreferences {
  autosize: boolean;
  viewerSize: WindowSize | null;
  editorSize: WindowSize | null;
}
