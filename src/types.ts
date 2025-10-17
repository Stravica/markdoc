export interface FileState {
  content: string;
  filePath: string | null;
  hasUnsavedChanges: boolean;
}
