import { useState, useEffect, useCallback } from 'react';
import {
  getCurrentWindow,
  listen,
  type UnlistenFn,
  invoke,
  writeTextFile,
  save,
  ask,
} from '../platform';
import { Viewer } from './Viewer';
import { Editor } from './Editor';
import { Footer } from './Footer';
import { Tooltip } from './Tooltip';
import { useTheme } from '../hooks/useTheme';
import { useWindowResize } from '../hooks/useWindowResize';
import { Document, DocumentUpdate } from '../types';

const DETACHED_WINDOW_PREFS_KEY = 'markdoc-detached-window-prefs';

export default function DetachedWindow() {
  const [document, setDocument] = useState<Document | null>(null);
  const theme = useTheme();
  const [markdownTheme] = useState<'default' | 'cobalt' | 'sage'>('default');

  // Parse document ID, edit mode, and autosize from URL
  const urlParams = new URLSearchParams(window.location.search);
  const docId = urlParams.get('docId');
  const initialEditMode = urlParams.get('editMode') === 'true';
  const initialAutosize = urlParams.get('autosize') === 'true';

  const [editMode, setEditMode] = useState(initialEditMode);

  // Optimistic dirty state tracking (like main window)
  const [optimisticDirty, setOptimisticDirty] = useState(false);

  // Use the window resize hook
  // Note: inheritAutosize=true ensures detached windows always use the autosize preference
  // from the main window (via URL) rather than loading from localStorage
  const { windowPrefs, handleToggleAutosize } = useWindowResize(
    editMode,
    DETACHED_WINDOW_PREFS_KEY,
    initialAutosize,
    true, // inheritAutosize
  );

  // Load document on mount
  useEffect(() => {
    if (!docId) {
      return;
    }

    const loadDocument = async () => {
      try {
        const doc = await invoke<Document>('get_document', { docId: docId });
        setDocument(doc);

        // Update window title
        const fileName = doc.file_path
          ? doc.file_path.split('/').pop() || doc.file_path.split('\\').pop() || 'Untitled'
          : 'Untitled';
        await getCurrentWindow().setTitle(fileName);
      } catch (error) {
        console.error('Failed to load document:', error);
      }
    };

    void loadDocument();
  }, [docId]);

  // Listen for document updates
  useEffect(() => {
    if (!docId) return;

    const setupListener = async () => {
      const unlisten = await listen<DocumentUpdate>('document://updated', ({ payload }) => {
        if (payload.docId === docId) {
          setDocument(payload.document);

          // Clear optimistic dirty flag if backend confirms document is saved
          if (!payload.document.has_unsaved_changes) {
            setOptimisticDirty(false);
          }

          // Update window title if file path changed
          const fileName = payload.document.file_path
            ? payload.document.file_path.split('/').pop() ||
              payload.document.file_path.split('\\').pop() ||
              'Untitled'
            : 'Untitled';
          void getCurrentWindow().setTitle(fileName);
        }
      });
      return unlisten;
    };

    let unlisten: UnlistenFn | null = null;
    setupListener().then((fn) => {
      unlisten = fn;
    });

    return () => {
      if (unlisten) {
        unlisten();
      }
    };
  }, [docId]);

  // Handle window close request - prevent closing with unsaved changes
  useEffect(() => {
    const setupCloseHandler = async () => {
      const currentWindow = getCurrentWindow();

      const unlisten = await currentWindow.onCloseRequested(async (event) => {
        // CRITICAL: Always prevent close FIRST (synchronous, before any async operations)
        // This fixes Windows race condition where preventDefault() is called too late
        // See: https://github.com/tauri-apps/tauri/issues/12334
        event.preventDefault();

        // Now check if document has unsaved changes (backend or optimistic)
        const hasUnsavedChanges = document?.has_unsaved_changes || optimisticDirty;

        if (hasUnsavedChanges) {
          // Show confirmation dialog
          const shouldClose = await ask('This document has unsaved changes. Close anyway?', {
            title: 'Unsaved Changes',
            kind: 'warning',
          });

          // If user confirms, manually destroy the window
          if (shouldClose) {
            await currentWindow.destroy();
          }
          // If user cancels, window stays open (already prevented)
        } else {
          // No unsaved changes, manually close the window
          // We still need to call destroy() because we already prevented the default close
          await currentWindow.destroy();
        }
      });

      return unlisten;
    };

    let unlisten: (() => void) | null = null;
    setupCloseHandler().then((fn) => {
      unlisten = fn;
    });

    return () => {
      if (unlisten) {
        unlisten();
      }
    };
  }, [document?.has_unsaved_changes, optimisticDirty]);

  // Handle SAVE
  const handleSave = useCallback(async () => {
    if (!document || !docId) return;

    if (!document.file_path) {
      await handleSaveAs();
      return;
    }

    try {
      await writeTextFile(document.file_path, document.content);
      await invoke('mark_document_saved', {
        docId: docId,
        timestamp: Date.now(),
      });

      // Clear optimistic dirty state
      setOptimisticDirty(false);
    } catch (error) {
      console.error('Error saving file:', error);
    }
  }, [document, docId]);

  // Handle SAVE AS
  const handleSaveAs = useCallback(async () => {
    if (!document || !docId) return;

    try {
      const selected = await save({
        filters: [
          {
            name: 'Markdown',
            extensions: ['md', 'markdown'],
          },
        ],
      });

      if (selected) {
        await writeTextFile(selected, document.content);

        // Update document with new file path and mark as saved
        await invoke('update_document_file_path', {
          docId: docId,
          filePath: selected,
        });
        await invoke('mark_document_saved', {
          docId: docId,
          timestamp: Date.now(),
        });

        // Clear optimistic dirty state
        setOptimisticDirty(false);
      }
    } catch (error) {
      console.error('Error saving file:', error);
    }
  }, [document, docId]);

  // Handle content change
  const handleContentChange = useCallback(
    async (newContent: string) => {
      if (!docId) return;

      // Optimistically mark as dirty immediately
      setOptimisticDirty(true);

      try {
        await invoke('update_document_content', {
          docId: docId,
          content: newContent,
        });
      } catch (error) {
        console.error('Error updating document content:', error);
      }
    },
    [docId],
  );

  // Handle toggle mode
  const handleToggleMode = useCallback(() => {
    setEditMode((prev) => !prev);
  }, []);

  // Handle re-attach to main window
  const handleReattach = useCallback(async () => {
    if (!docId || !document) return;

    // Check for unsaved changes (backend or optimistic)
    const hasUnsavedChanges = document.has_unsaved_changes || optimisticDirty;

    if (hasUnsavedChanges) {
      const shouldReattach = await ask(
        'This document has unsaved changes. Merge to main window anyway?',
        {
          title: 'Unsaved Changes',
          kind: 'warning',
        },
      );

      if (!shouldReattach) {
        return;
      }
    }

    try {
      // Backend will close this window after reattaching
      await invoke('reattach_document', { docId: docId });
    } catch (error) {
      console.error('Error reattaching document:', error);
    }
  }, [docId, document, optimisticDirty]);

  if (!document) {
    return (
      <div className="h-screen w-screen flex items-center justify-center">
        <div className="text-gray-500 dark:text-gray-400">Loading document...</div>
      </div>
    );
  }

  // Compute dirty state (checking both backend state and optimistic state)
  const hasUnsavedChanges = document.has_unsaved_changes || optimisticDirty;
  const saveDisabled = !hasUnsavedChanges;

  return (
    <div
      className="h-screen w-screen overflow-hidden"
      style={{ display: 'flex', flexDirection: 'column' }}
    >
      {/* Toolbar for detached window - matches PerTabToolbar style */}
      <div className="tab-toolbar">
        <div className="toolbar-left">
          <div className="toolbar-group">
            <Tooltip content="Merge to Main Window">
              <button
                className="toolbar-button"
                onClick={handleReattach}
                aria-label="Merge back to main window"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                </svg>
              </button>
            </Tooltip>
            <div className="toolbar-separator" />
            <Tooltip content="Save (Cmd+S)">
              <button
                className="toolbar-button"
                onClick={handleSave}
                disabled={saveDisabled}
                aria-label="Save file"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
                  <polyline points="17 21 17 13 7 13 7 21" />
                  <polyline points="7 3 7 8 15 8" />
                </svg>
              </button>
            </Tooltip>
            <Tooltip content="Save As (Cmd+Shift+S)">
              <button className="toolbar-button" onClick={handleSaveAs} aria-label="Save file as">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
                  <polyline points="17 21 17 13 7 13 7 21" />
                  <polyline points="7 3 7 8 15 8" />
                  <line x1="12" y1="11" x2="12" y2="17" />
                  <polyline points="9 14 12 11 15 14" />
                </svg>
              </button>
            </Tooltip>
          </div>
        </div>
        <div className="toolbar-center">
          {editMode && hasUnsavedChanges && (
            <Tooltip content="Unsaved changes">
              <div className="dirty-indicator">
                <svg width="6" height="6" viewBox="0 0 6 6">
                  <circle cx="3" cy="3" r="3" fill="currentColor" />
                </svg>
              </div>
            </Tooltip>
          )}
        </div>
        <div className="toolbar-right">
          <div className="toolbar-group">
            <Tooltip content={windowPrefs.autosize ? 'Auto-resize ON' : 'Auto-resize OFF'}>
              <button
                className={`toolbar-button ${windowPrefs.autosize ? 'toolbar-button-active' : ''}`}
                onClick={handleToggleAutosize}
                aria-label="Toggle auto-resize"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
                </svg>
              </button>
            </Tooltip>
            <Tooltip content={editMode ? 'View Mode (Cmd+E)' : 'Edit Mode (Cmd+E)'}>
              <button
                className="toolbar-button"
                onClick={handleToggleMode}
                aria-label={editMode ? 'Switch to View Mode' : 'Switch to Edit Mode'}
              >
                {editMode ? (
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                ) : (
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                  </svg>
                )}
              </button>
            </Tooltip>
          </div>
        </div>
      </div>

      {/* Content area */}
      <div style={{ flex: 1, overflow: 'hidden' }}>
        {editMode ? (
          <Editor
            content={document.content}
            onChange={handleContentChange}
            theme={theme}
            markdownTheme={markdownTheme}
            sidebarOpen={false}
            sidebarWidth={240}
            onSidebarResize={() => {}}
          />
        ) : (
          <Viewer content={document.content} theme={markdownTheme} />
        )}
      </div>

      {/* Footer */}
      <Footer
        content={document.content}
        lastSavedAt={document.last_saved_at ? new Date(document.last_saved_at) : null}
        isDocumentOpen={true}
      />
    </div>
  );
}
