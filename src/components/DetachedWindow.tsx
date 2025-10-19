import { useState, useEffect, useCallback } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { writeTextFile } from '@tauri-apps/plugin-fs';
import { save } from '@tauri-apps/plugin-dialog';
import { Viewer } from './Viewer';
import { Editor } from './Editor';
import { Footer } from './Footer';
import { useTheme } from '../hooks/useTheme';
import { Document, DocumentUpdate } from '../types';

export default function DetachedWindow() {
  const [document, setDocument] = useState<Document | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [autosize, setAutosize] = useState(false);
  const theme = useTheme();

  // Parse document ID from URL
  const docId = new URLSearchParams(window.location.search).get('docId');

  // Load document on mount
  useEffect(() => {
    if (!docId) {
      console.error('No docId provided in URL');
      return;
    }

    const loadDocument = async () => {
      try {
        const doc = await invoke<Document>('get_document', { docId: docId });
        setDocument(doc);

        // Update window title
        const fileName = doc.file_path
          ? (doc.file_path.split('/').pop() || doc.file_path.split('\\').pop() || 'Untitled')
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

          // Update window title if file path changed
          const fileName = payload.document.file_path
            ? (payload.document.file_path.split('/').pop() || payload.document.file_path.split('\\').pop() || 'Untitled')
            : 'Untitled';
          void getCurrentWindow().setTitle(fileName);
        }
      });
      return unlisten;
    };

    let unlisten: UnlistenFn | null = null;
    setupListener().then(fn => { unlisten = fn; });

    return () => {
      if (unlisten) {
        unlisten();
      }
    };
  }, [docId]);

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
        timestamp: Date.now()
      });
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
          filePath: selected
        });
        await invoke('mark_document_saved', {
          docId: docId,
          timestamp: Date.now()
        });
      }
    } catch (error) {
      console.error('Error saving file:', error);
    }
  }, [document, docId]);

  // Handle content change
  const handleContentChange = useCallback(async (newContent: string) => {
    if (!docId) return;

    try {
      await invoke('update_document_content', {
        docId: docId,
        content: newContent,
      });
    } catch (error) {
      console.error('Error updating document content:', error);
    }
  }, [docId]);

  // Handle toggle mode
  const handleToggleMode = useCallback(() => {
    setEditMode(prev => !prev);
  }, []);

  // Handle toggle autosize
  const handleToggleAutosize = useCallback(() => {
    setAutosize(prev => !prev);
  }, []);

  // Handle re-attach to main window
  const handleReattach = useCallback(async () => {
    if (!docId) return;

    try {
      await invoke('reattach_document', { docId: docId });
      // Close this window
      await getCurrentWindow().close();
    } catch (error) {
      console.error('Error reattaching document:', error);
    }
  }, [docId]);

  if (!document) {
    return (
      <div className="h-screen w-screen flex items-center justify-center">
        <div className="text-gray-500 dark:text-gray-400">Loading document...</div>
      </div>
    );
  }

  const fileName = document.file_path
    ? (document.file_path.split('/').pop() || document.file_path.split('\\').pop() || 'Untitled')
    : 'Untitled';

  return (
    <div className="h-screen w-screen overflow-hidden" style={{ display: 'flex', flexDirection: 'column' }}>
      {/* Lean toolbar for detached window */}
      <div className="detached-toolbar">
        <div className="detached-toolbar-left">
          <button
            onClick={handleReattach}
            className="toolbar-button"
            title="Merge back to main window"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
            </svg>
            <span>Merge to Main</span>
          </button>
          <span className="detached-file-name">
            {fileName}
            {document.has_unsaved_changes && <span className="dirty-indicator"> •</span>}
          </span>
        </div>
        <div className="detached-toolbar-right">
          <button
            onClick={handleSave}
            className="toolbar-button"
            disabled={!document.has_unsaved_changes}
            title="Save (Cmd+S / Ctrl+S)"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
              <polyline points="17 21 17 13 7 13 7 21" />
              <polyline points="7 3 7 8 15 8" />
            </svg>
            <span>SAVE</span>
          </button>
          <button
            onClick={handleSaveAs}
            className="toolbar-button"
            title="Save As... (Cmd+Shift+S / Ctrl+Shift+S)"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
              <polyline points="17 21 17 13 7 13 7 21" />
              <polyline points="7 3 7 8 15 8" />
              <line x1="12" y1="11" x2="12" y2="17" />
              <polyline points="9 14 12 17 15 14" />
            </svg>
            <span>SAVE AS</span>
          </button>
          <div className="toolbar-divider" />
          <button
            onClick={handleToggleAutosize}
            className={`toolbar-button ${autosize ? 'active' : ''}`}
            title="Toggle auto-size window"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
            </svg>
            <span>AUTO</span>
          </button>
          <button
            onClick={handleToggleMode}
            className={`toolbar-button ${editMode ? 'active' : ''}`}
            title="Toggle Edit/View Mode (Cmd+E / Ctrl+E)"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {editMode ? (
                <>
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                </>
              ) : (
                <>
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                </>
              )}
            </svg>
            <span>{editMode ? 'VIEW' : 'EDIT'}</span>
          </button>
        </div>
      </div>

      {/* Content area */}
      <div style={{ flex: 1, overflow: 'hidden' }}>
        {editMode ? (
          <Editor
            content={document.content}
            onChange={handleContentChange}
            theme={theme}
          />
        ) : (
          <Viewer content={document.content} />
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
