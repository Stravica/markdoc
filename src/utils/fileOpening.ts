import { invoke } from '@tauri-apps/api/core';
import { readTextFile } from '@tauri-apps/plugin-fs';
import { Document, DocumentId } from '../types';

export interface OpenFileResult {
  docId: DocumentId;
  isNewDocument: boolean;
  isReusedTab: boolean;
}

/**
 * Opens a file in the main window, ensuring no duplicates are created.
 * This is the centralized function for all file opening operations.
 *
 * IMPORTANT: This function ALWAYS opens files in the main window as tabs.
 * It NEVER creates detached windows. Detached windows should only be created
 * through explicit user action (drag-and-drop tab detachment).
 *
 * Algorithm:
 * 1. Check if file is already open by comparing file paths
 *    - If yes: switch to that tab and return
 * 2. Check if current active tab is uninitialized (empty, no file, no changes)
 *    - If yes: reuse it by updating its content and file path
 * 3. Otherwise: create a new tab in the main window
 *
 * @param filePath - Absolute path to the file
 * @param content - File content
 * @param fileModifiedTime - File's last modified timestamp
 * @param activeDocument - Currently active document (for tab reuse logic)
 * @returns Promise<OpenFileResult> with document ID and flags
 */
export async function openFileInMainWindow(
  filePath: string,
  content: string,
  fileModifiedTime: number,
  activeDocument: Document | null
): Promise<OpenFileResult> {
  // Step 1: Check if file is already open
  // NOTE: We fetch the document list fresh on each call to ensure we see
  // documents created by concurrent file opening operations
  const currentDocs = await invoke<Document[]>('get_all_documents');

  console.log(`[fileOpening] Opening file: "${filePath}"`);
  console.log(`[fileOpening] Current documents:`, currentDocs.map(d => ({
    id: d.id,
    file_path: d.file_path,
    matches: d.file_path === filePath
  })));

  const existingDoc = currentDocs.find(doc => doc.file_path === filePath);

  if (existingDoc) {
    // File already open - switch to it
    console.log(`[fileOpening] File already open, switching to tab: ${filePath}`);
    await invoke('set_active_document', { docId: existingDoc.id });
    return {
      docId: existingDoc.id,
      isNewDocument: false,
      isReusedTab: false,
    };
  }

  console.log(`[fileOpening] File not found in existing documents, will create new tab`);

  // Step 2: Check if active tab is uninitialized and can be reused
  const isActiveTabUninitialised = activeDocument &&
    activeDocument.file_path === null &&
    activeDocument.content === '' &&
    !activeDocument.has_unsaved_changes;

  if (isActiveTabUninitialised && activeDocument) {
    // Reuse existing uninitialised tab
    console.log(`[fileOpening] Reusing uninitialized tab for: ${filePath}`);
    await invoke('update_document_content', {
      docId: activeDocument.id,
      content,
    });
    await invoke('update_document_file_path', {
      docId: activeDocument.id,
      filePath,
    });
    await invoke('mark_document_saved', {
      docId: activeDocument.id,
      timestamp: fileModifiedTime,
    });

    return {
      docId: activeDocument.id,
      isNewDocument: false,
      isReusedTab: true,
    };
  }

  // Step 3: Create new document in main window
  console.log(`[fileOpening] Creating new tab for: ${filePath}`);
  const docId = await invoke<string>('create_document', {
    content,
    filePath,
  });

  await invoke('mark_document_saved', {
    docId: docId,
    timestamp: fileModifiedTime,
  });

  await invoke('set_active_document', { docId: docId });

  return {
    docId,
    isNewDocument: true,
    isReusedTab: false,
  };
}

/**
 * Opens a file by path, reading its content and metadata.
 * This is a convenience wrapper around openFileInMainWindow that handles
 * reading the file and fetching its metadata.
 *
 * @param filePath - Absolute path to the file
 * @param activeDocument - Currently active document (for tab reuse logic)
 * @returns Promise<OpenFileResult> with document ID and flags
 */
export async function openFileByPath(
  filePath: string,
  activeDocument: Document | null
): Promise<OpenFileResult> {
  const content = await readTextFile(filePath);

  let fileModifiedTime = Date.now();
  try {
    fileModifiedTime = await invoke<number>('get_file_modified_time', { filePath });
  } catch (error) {
    console.warn('[fileOpening] Could not get file modified time:', error);
  }

  return openFileInMainWindow(filePath, content, fileModifiedTime, activeDocument);
}
