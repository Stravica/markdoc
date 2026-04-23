import { useState, useEffect, useCallback, useRef } from 'react';
import {
  open,
  save,
  ask,
  writeTextFile,
  getCurrentWindow,
  listen,
  type UnlistenFn,
  invoke,
} from './platform';
import { Viewer } from './components/Viewer';
import { Editor } from './components/Editor';
import { PerTabToolbar } from './components/PerTabToolbar';
import { Footer } from './components/Footer';
import { TabBar } from './components/TabBar';
import { ExportOverlay } from './components/ExportOverlay';
import { useTheme } from './hooks/useTheme';
import { useMarkdownTheme } from './hooks/useMarkdownTheme';
import { useWindowResize } from './hooks/useWindowResize';
import { useSidebarState } from './hooks/useSidebarState';
import {
  Document,
  DocumentId,
  TabInfo,
  RegistryState,
  DocumentUpdate,
  SessionState,
} from './types';
import { createDetachedWindow } from './utils/windowManager';
import { sanitizeFilename } from './utils/fileUtils';
import { generatePdfHtml } from './utils/pdfExport';
import { openFileByPath } from './utils/fileOpening';
import { USERGUIDE_CONTENT } from './constants/userguide';
import './App.css';

const RECENT_FILES_KEY = 'markdoc-recent-files';
const MAX_RECENT_FILES = 10;
const WINDOW_PREFS_KEY = 'markdoc-window-prefs';
const WELCOME_SHOWN_KEY = 'markdoc-welcome-shown';
const SESSION_STATE_KEY = 'markdoc-session-state';

// Session state utility functions
function saveSessionState(
  openFilePaths: string[],
  activeFilePath: string | null,
  editModes: Record<string, boolean>,
): void {
  try {
    const sessionState: SessionState = {
      openFilePaths,
      activeFilePath,
      editModes,
    };
    localStorage.setItem(SESSION_STATE_KEY, JSON.stringify(sessionState));
  } catch (error) {
    console.error('Failed to save session state:', error);
  }
}

function loadSessionState(): SessionState | null {
  try {
    const stored = localStorage.getItem(SESSION_STATE_KEY);
    if (!stored) {
      return null;
    }
    const parsed = JSON.parse(stored) as SessionState;
    // Validate structure
    if (Array.isArray(parsed.openFilePaths) && typeof parsed.editModes === 'object') {
      return parsed;
    }
    return null;
  } catch (error) {
    console.error('Failed to load session state:', error);
    return null;
  }
}

function App() {
  // Multi-document state
  const [documents, setDocuments] = useState<Document[]>([]);
  const [activeDocumentId, setActiveDocumentId] = useState<DocumentId | null>(null);

  // Track edit mode per document
  const [editModes, setEditModes] = useState<Record<DocumentId, boolean>>({});
  const [zoomLevels, setZoomLevels] = useState<Record<DocumentId, number>>({});
  const [optimisticDirty, setOptimisticDirty] = useState<Set<DocumentId>>(new Set());
  const [optimisticContent, setOptimisticContent] = useState<Record<DocumentId, string>>({});
  const [recentFiles, setRecentFiles] = useState<string[]>([]);
  const [scrollPositions, setScrollPositions] = useState<Record<DocumentId, number | null>>({});
  const [menuReady, setMenuReady] = useState(false);
  const pendingMenuStateRef = useRef<{ documentOpen: boolean; hasUnsavedChanges: boolean } | null>(
    null,
  );
  const initializedRef = useRef(false);
  const isInitialMountRef = useRef(true);
  const captureViewerPositionRef = useRef<(() => number) | null>(null);
  const theme = useTheme();
  const [markdownTheme, setMarkdownTheme] = useMarkdownTheme();
  const sidebar = useSidebarState();

  // Export state
  const [exportInProgress, setExportInProgress] = useState(false);
  const [exportProgress, setExportProgress] = useState({ stage: '', percent: 0 });

  // Add file to recent files list (declared early since used in initialization)
  const addToRecentFiles = useCallback((filePath: string) => {
    setRecentFiles((prev) => {
      const filtered = prev.filter((f) => f !== filePath);
      return [filePath, ...filtered].slice(0, MAX_RECENT_FILES);
    });
  }, []);

  const handlersRef = useRef({
    handleNew: () => {},
    handleOpen: () => {},
    handleClose: () => {},
    handleSave: () => {},
    handleSaveAs: () => {},
    handleToggleMode: () => {},
    handleRecent: (_path: string) => {},
    handleExportHtml: () => {},
    handleExportPdf: () => {},
    handleZoomIn: () => {},
    handleZoomOut: () => {},
    handleZoomReset: () => {},
    handleToggleSidebar: () => {},
    handleThemeDefault: () => {},
    handleThemeCobalt: () => {},
    handleThemeSage: () => {},
    handleHelp: () => {},
  });

  // Get active document
  const activeDocument = documents.find((doc) => doc.id === activeDocumentId) || null;
  const isDocumentOpen = activeDocument !== null;

  // Get edit mode for active document (default to false)
  const editMode = activeDocumentId ? (editModes[activeDocumentId] ?? false) : false;

  // Get zoom level for active document (default to 1.0)
  const zoomLevel = activeDocumentId ? (zoomLevels[activeDocumentId] ?? 1.0) : 1.0;

  // Compute dirty state (checking both backend state and optimistic state)
  const hasUnsavedChanges =
    activeDocument?.has_unsaved_changes ||
    (activeDocumentId && optimisticDirty.has(activeDocumentId)) ||
    false;

  // Use the window resize hook
  const { windowPrefs, handleToggleAutosize, handleToggleAutoScroll } = useWindowResize(
    editMode,
    WINDOW_PREFS_KEY,
  );

  // Convert documents to TabInfo for TabBar
  const tabs: TabInfo[] = documents.map((doc) => {
    let title = 'Untitled';
    if (doc.file_path) {
      title = doc.file_path.split('/').pop() || doc.file_path.split('\\').pop() || 'Untitled';
    } else if (doc.content.startsWith('# Welcome to MarkDoc')) {
      // Special case: welcome document
      title = 'Welcome';
    }

    return {
      id: doc.id,
      title,
      path: doc.file_path || undefined,
      isDirty: doc.has_unsaved_changes || optimisticDirty.has(doc.id),
      isActive: doc.id === activeDocumentId,
    };
  });

  // Initialize: Load first document or create empty one
  // This also handles files opened via "Open With" (takes priority over session restoration)
  useEffect(() => {
    const initializeDocuments = async () => {
      if (initializedRef.current) {
        return;
      }
      initializedRef.current = true;

      try {
        // Check if we should show the welcome document
        const welcomeShown = localStorage.getItem(WELCOME_SHOWN_KEY);
        const shouldShowWelcome = !welcomeShown;

        // PRIORITY 1: Try to restore session first
        const savedSession = loadSessionState();
        console.log('[Session] Loaded session state:', savedSession);
        let sessionRestored = false;

        if (savedSession && savedSession.openFilePaths.length > 0) {
          console.log(
            '[Session] Attempting to restore',
            savedSession.openFilePaths.length,
            'files',
          );
          // Restore files from session using centralized utility (ensures no duplicates)
          try {
            const restoredDocIds: string[] = [];
            const restoredEditModes: Record<string, boolean> = {};
            const seenPaths = new Set<string>(); // Track files to prevent duplicates in session

            // Fetch active document (should be none at this point, but check anyway)
            let activeDoc: Document | null = null;
            try {
              const activeDocId = await invoke<string | null>('get_active_document_id');
              if (activeDocId) {
                activeDoc = await invoke<Document>('get_document', { docId: activeDocId });
              }
            } catch (error) {
              // No active document yet, that's fine
            }

            for (const filePath of savedSession.openFilePaths) {
              // Skip duplicates in the saved session itself
              if (seenPaths.has(filePath)) {
                console.log(`[Session] Skipping duplicate file in session: ${filePath}`);
                continue;
              }
              seenPaths.add(filePath);

              try {
                console.log(`[Session] Restoring file: ${filePath}`);

                // Use centralized file opening utility
                // This ensures proper duplicate detection and always opens in main window
                const result = await openFileByPath(filePath, activeDoc);

                restoredDocIds.push(result.docId);

                // Restore edit mode for this file
                if (savedSession.editModes[filePath] !== undefined) {
                  restoredEditModes[result.docId] = savedSession.editModes[filePath];
                }

                console.log(`[Session] Successfully restored: ${filePath}`);
              } catch (error) {
                console.warn(
                  `[Session] Skipping file ${filePath} (may have been deleted or moved):`,
                  error,
                );
              }
            }

            // Set active document (prefer saved active file, fallback to first restored)
            if (restoredDocIds.length > 0) {
              sessionRestored = true;
              let activeDocId = restoredDocIds[0];

              // Try to find and activate the previously active file
              if (savedSession.activeFilePath) {
                const docs = await invoke<Document[]>('get_all_documents');
                const activeDoc = docs.find((d) => d.file_path === savedSession.activeFilePath);
                if (activeDoc) {
                  activeDocId = activeDoc.id;
                }
              }

              await invoke('set_active_document', { docId: activeDocId });

              // Restore edit modes
              setEditModes(restoredEditModes);
              console.log(`[Session] Successfully restored ${restoredDocIds.length} files`);
            } else {
              console.log('[Session] No files were successfully restored');
            }
          } catch (error) {
            console.error('[Session] Error restoring session:', error);
            sessionRestored = false;
          }
        } else {
          console.log('[Session] No saved session found or session is empty');
        }

        // PRIORITY 2: Check if files were opened via "Open With" and add them as additional tabs
        // IMPORTANT: Files from OS are ALWAYS opened in main window, never in detached windows
        const pendingFiles = await invoke<string[]>('get_pending_opened_files');
        if (pendingFiles.length > 0) {
          console.log(
            '[Init] Files opened via "Open With" - adding',
            pendingFiles.length,
            'files to session',
          );

          // Fetch current active document (if any) to potentially reuse empty tab for first file
          let activeDoc: Document | null = null;
          try {
            const activeDocId = await invoke<string | null>('get_active_document_id');
            if (activeDocId) {
              activeDoc = await invoke<Document>('get_document', { docId: activeDocId });
            }
          } catch (error) {
            // No active document yet, that's fine
          }

          // Open all pending files using centralized utility
          // This ensures proper duplicate detection and always opens in main window
          for (let i = 0; i < pendingFiles.length; i++) {
            const filePath = pendingFiles[i];
            try {
              // Use centralized file opening utility
              // Pass activeDoc only for first file (to potentially reuse empty tab)
              // For subsequent files, pass null to always create new tabs
              const result = await openFileByPath(filePath, i === 0 ? activeDoc : null);

              // Set to view mode (not edit mode)
              setEditModes((prev) => ({ ...prev, [result.docId]: false }));

              // Add to recent files (files opened via OS should appear in recent files)
              addToRecentFiles(filePath);

              console.log('[Init] Successfully opened file:', filePath);
            } catch (error) {
              console.error('[Init] Failed to open file:', filePath, error);
            }
          }

          // Mark that we've handled the pending files
          sessionRestored = true;
        }

        // If session wasn't restored and no "Open With" files, fall back to welcome/empty document
        if (!sessionRestored) {
          if (shouldShowWelcome) {
            try {
              // Create new document with user guide content (no file path, embedded content)
              const docId = await invoke<string>('create_document', {
                content: USERGUIDE_CONTENT,
                filePath: null,
              });

              // Mark as saved (it's a read-only guide)
              const fileModifiedTime = Date.now();
              await invoke('mark_document_saved', {
                docId: docId,
                timestamp: fileModifiedTime,
              });

              // Set as active
              await invoke('set_active_document', { docId: docId });

              // Mark welcome as shown
              localStorage.setItem(WELCOME_SHOWN_KEY, 'true');
            } catch (error) {
              console.error('Error creating welcome document on initialization:', error);
              // Fallback: create empty document if welcome fails
              const docId = await invoke<string>('create_document', {
                content: '',
                filePath: null,
              });
              await invoke('set_active_document', { docId: docId });
            }
          } else {
            // Create initial empty document
            const docId = await invoke<string>('create_document', {
              content: '',
              filePath: null,
            });
            // Set it as active
            await invoke('set_active_document', { docId: docId });
          }
        }
      } catch (error) {
        console.error('Failed to initialize documents:', error);
      }
    };

    void initializeDocuments();
  }, [addToRecentFiles]); // Only runs once due to initializedRef guard

  // Listen for registry state updates from backend
  useEffect(() => {
    const setupListener = async () => {
      const unlisten = await listen<RegistryState>('registry://state', ({ payload }) => {
        setDocuments(payload.documents);
        if (payload.active_index !== null && payload.documents[payload.active_index]) {
          setActiveDocumentId(payload.documents[payload.active_index].id);
        } else {
          setActiveDocumentId(null);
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
  }, []);

  // Listen for individual document updates
  useEffect(() => {
    const setupListener = async () => {
      const unlisten = await listen<DocumentUpdate>('document://updated', ({ payload }) => {
        setDocuments((prev) =>
          prev.map((doc) => (doc.id === payload.docId ? payload.document : doc)),
        );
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
  }, []);

  // Load recent files from localStorage on mount
  useEffect(() => {
    const stored = localStorage.getItem(RECENT_FILES_KEY);
    if (stored) {
      try {
        setRecentFiles(JSON.parse(stored));
      } catch (e) {
        console.error('Failed to parse recent files:', e);
      }
    }
  }, []);

  // Save recent files to localStorage when they change (skip on initial mount)
  useEffect(() => {
    if (isInitialMountRef.current) {
      isInitialMountRef.current = false;
      return;
    }
    localStorage.setItem(RECENT_FILES_KEY, JSON.stringify(recentFiles));
  }, [recentFiles]);

  // Auto-save session state when documents or edit modes change (skip initial mount)
  useEffect(() => {
    // Skip on initial mount to avoid saving before session restoration
    if (!initializedRef.current) {
      console.log('[Session] Skipping auto-save - not initialized yet');
      return;
    }

    // Extract file paths from documents (only those with actual file paths)
    const openFilePaths = documents
      .filter((doc) => doc.file_path !== null)
      .map((doc) => doc.file_path as string);

    // Get active file path
    const activeFilePath = activeDocument?.file_path || null;

    // Build edit modes keyed by file path
    const editModesByPath: Record<string, boolean> = {};
    documents.forEach((doc) => {
      if (doc.file_path && editModes[doc.id] !== undefined) {
        editModesByPath[doc.file_path] = editModes[doc.id];
      }
    });

    console.log('[Session] Auto-saving session:', {
      openFilePaths,
      activeFilePath,
      editModesByPath,
    });
    saveSessionState(openFilePaths, activeFilePath, editModesByPath);
  }, [documents, activeDocument, editModes]);

  // Update window title when active document changes
  useEffect(() => {
    const window = getCurrentWindow();
    const fileName = activeDocument?.file_path
      ? activeDocument.file_path.split('/').pop() || activeDocument.file_path.split('\\').pop()
      : '';

    const title = fileName ? `${fileName} - MarkDoc` : 'MarkDoc';

    window.setTitle(title);
  }, [activeDocument?.file_path]);

  const setMenuEnabled = useCallback(
    async (itemId: string, enabled: boolean) => {
      if (!menuReady) {
        return;
      }

      try {
        await invoke('update_menu_state', { itemId, enabled });
      } catch (error) {
        console.error(`[App] Failed to update menu item "${itemId}":`, error);
      }
    },
    [menuReady],
  );

  const applyMenuState = useCallback(
    async (documentOpen: boolean, hasUnsavedChanges: boolean) => {
      await Promise.all([
        setMenuEnabled('file_close', documentOpen),
        setMenuEnabled('file_save', documentOpen && hasUnsavedChanges),
        setMenuEnabled('file_save_as', documentOpen),
        setMenuEnabled('file_export_html', documentOpen),
        setMenuEnabled('file_export_pdf', documentOpen),
        setMenuEnabled('toggle_mode', documentOpen),
        setMenuEnabled('zoom_in', documentOpen),
        setMenuEnabled('zoom_out', documentOpen),
        setMenuEnabled('zoom_reset', documentOpen),
      ]);
    },
    [setMenuEnabled],
  );

  const syncMenuState = useCallback(async () => {
    const documentOpen = isDocumentOpen;
    const hasUnsavedChanges =
      activeDocument?.has_unsaved_changes ||
      (activeDocumentId && optimisticDirty.has(activeDocumentId)) ||
      false;

    if (!menuReady) {
      pendingMenuStateRef.current = { documentOpen, hasUnsavedChanges };
      return;
    }

    await applyMenuState(documentOpen, hasUnsavedChanges);
    pendingMenuStateRef.current = null;
  }, [
    applyMenuState,
    activeDocument?.has_unsaved_changes,
    activeDocumentId,
    optimisticDirty,
    isDocumentOpen,
    menuReady,
  ]);

  useEffect(() => {
    if (!menuReady) {
      return;
    }

    if (pendingMenuStateRef.current) {
      const { documentOpen, hasUnsavedChanges } = pendingMenuStateRef.current;
      pendingMenuStateRef.current = null;
      void applyMenuState(documentOpen, hasUnsavedChanges);
      return;
    }

    void syncMenuState();
  }, [applyMenuState, menuReady, syncMenuState]);

  useEffect(() => {
    if (!menuReady) {
      return;
    }

    const updateRecentMenu = async () => {
      try {
        await invoke('update_recent_files_menu', { files: recentFiles });
      } catch (error) {
        console.error('Error updating recent files menu:', error);
      }
    };

    void updateRecentMenu();
  }, [menuReady, recentFiles]);

  // Update window list menu when documents or active document change
  useEffect(() => {
    if (!menuReady) {
      return;
    }

    const updateWindowMenu = async () => {
      try {
        const detachedWindows = await invoke<[string, string, string][]>('get_detached_windows');

        // Get active document title for main window
        const activeTabTitle = activeDocument?.file_path
          ? activeDocument.file_path.split('/').pop() ||
            activeDocument.file_path.split('\\').pop() ||
            'Untitled'
          : 'Untitled';
        const mainWindowTitle = `MarkDoc (${activeTabTitle})`;

        // Start with main window
        const windowList: [string, string][] = [['main', mainWindowTitle]];

        // Add detached windows (now includes title in the third element)
        detachedWindows.forEach(([windowLabel, _docId, title]) => {
          windowList.push([windowLabel, title]);
        });

        await invoke('update_window_list_menu', { windows: windowList });
      } catch (error) {
        console.error('Error updating window list menu:', error);
      }
    };

    void updateWindowMenu();
  }, [menuReady, documents, activeDocument]);

  // Toggle EDIT menu visibility based on edit mode
  useEffect(() => {
    if (!menuReady) {
      return;
    }

    const toggleEditMenu = async () => {
      try {
        await invoke('set_edit_menu_visible', { visible: editMode });
      } catch (error) {
        console.error('Error toggling edit menu:', error);
      }
    };

    void toggleEditMenu();
  }, [menuReady, editMode]);

  useEffect(() => {
    let mounted = true;

    const pollMenuReady = async () => {
      try {
        const ready = await invoke<boolean>('is_menu_ready');
        if (mounted) {
          if (ready) {
            setMenuReady(true);
          } else {
            setTimeout(pollMenuReady, 50);
          }
        }
      } catch (error) {
        console.error('Error checking menu readiness:', error);
        if (mounted) {
          setTimeout(pollMenuReady, 200);
        }
      }
    };

    void pollMenuReady();

    return () => {
      mounted = false;
    };
  }, []);

  const confirmUnsavedChanges = useCallback(async () => {
    if (
      activeDocument?.has_unsaved_changes ||
      (activeDocumentId && optimisticDirty.has(activeDocumentId))
    ) {
      return await ask('This document has unsaved changes. Close anyway?', {
        title: 'Unsaved Changes',
        kind: 'warning',
      });
    }
    return true;
  }, [activeDocument?.has_unsaved_changes, activeDocumentId, optimisticDirty]);

  // Handle NEW - create new document
  const handleNew = useCallback(async () => {
    try {
      const docId = await invoke<string>('create_document', {
        content: '',
        filePath: null,
      });
      // Set as active and switch to edit mode for this new document
      await invoke('set_active_document', { docId: docId });
      setEditModes((prev) => ({ ...prev, [docId]: true }));
    } catch (error) {
      console.error('Error creating new document:', error);
    }
  }, []);

  const openFile = useCallback(
    async (existingPath?: string) => {
      try {
        let target = existingPath;

        if (!target) {
          const selected = await open({
            filters: [
              {
                name: 'Markdown',
                extensions: ['md', 'markdown', 'txt'],
              },
            ],
          });

          if (Array.isArray(selected)) {
            target = selected[0];
          } else {
            target = selected ?? undefined;
          }
        }

        if (target) {
          // Use centralized file opening utility (ensures no duplicates, always opens in main window)
          const result = await openFileByPath(target, activeDocument);

          // Clear optimistic state for the document
          setOptimisticDirty((prev) => {
            const next = new Set(prev);
            next.delete(result.docId);
            return next;
          });
          setOptimisticContent((prev) => {
            const { [result.docId]: _, ...rest } = prev;
            return rest;
          });

          // Set edit mode to false for opened files (view mode by default)
          setEditModes((prev) => ({ ...prev, [result.docId]: false }));

          // If tab was reused, fetch updated document to ensure UI reflects changes
          if (result.isReusedTab) {
            const updatedDoc = await invoke<Document>('get_document', { docId: result.docId });
            setDocuments((prev) => prev.map((doc) => (doc.id === result.docId ? updatedDoc : doc)));
          }

          // Add to recent files
          addToRecentFiles(target);
        }
      } catch (error) {
        console.error('Error opening file:', error);
      }
    },
    [addToRecentFiles, activeDocument],
  );

  const handleOpen = useCallback(() => {
    void openFile();
  }, [openFile]);

  // Handle HELP - open user guide document
  const handleHelp = useCallback(async () => {
    try {
      // Create new document with user guide content (no file path, embedded content)
      const docId = await invoke<string>('create_document', {
        content: USERGUIDE_CONTENT,
        filePath: null,
      });

      // Mark as saved (it's a read-only guide)
      const fileModifiedTime = Date.now();
      await invoke('mark_document_saved', {
        docId: docId,
        timestamp: fileModifiedTime,
      });

      // Set as active
      await invoke('set_active_document', { docId: docId });
    } catch (error) {
      console.error('Error opening help document:', error);
    }
  }, []);

  // Handle CLOSE - close active tab
  const handleClose = useCallback(async () => {
    if (!activeDocumentId) {
      return;
    }

    if (!(await confirmUnsavedChanges())) {
      return;
    }

    try {
      await invoke('close_document', { docId: activeDocumentId });

      // If no documents left, optionally create a new empty one
      // For now, just let it be empty
    } catch (error) {
      console.error('Error closing document:', error);
    }
  }, [activeDocumentId, confirmUnsavedChanges]);

  // Handle SAVE AS
  const handleSaveAs = useCallback(async () => {
    if (!activeDocument) {
      return;
    }

    // Use optimistic content if available, otherwise use document content
    const contentToSave = optimisticContent[activeDocument.id] ?? activeDocument.content;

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
        await writeTextFile(selected, contentToSave);

        // Update document with new file path and mark as saved
        await invoke('update_document_file_path', {
          docId: activeDocument.id,
          filePath: selected,
        });
        await invoke('mark_document_saved', {
          docId: activeDocument.id,
          timestamp: Date.now(),
        });

        // Clear optimistic dirty state and content
        setOptimisticDirty((prev) => {
          const next = new Set(prev);
          next.delete(activeDocument.id);
          return next;
        });
        setOptimisticContent((prev) => {
          const { [activeDocument.id]: _, ...rest } = prev;
          return rest;
        });

        // Fetch the updated document to ensure UI reflects the new file path
        const updatedDoc = await invoke<Document>('get_document', { docId: activeDocument.id });
        setDocuments((prev) =>
          prev.map((doc) => (doc.id === activeDocument.id ? updatedDoc : doc)),
        );

        addToRecentFiles(selected);
      }
    } catch (error) {
      console.error('Error saving file:', error);
    }
  }, [activeDocument, addToRecentFiles, optimisticContent]);

  // Handle SAVE
  const handleSave = useCallback(async () => {
    if (!activeDocument) {
      return;
    }

    if (!activeDocument.file_path) {
      await handleSaveAs();
      return;
    }

    // Use optimistic content if available, otherwise use document content
    const contentToSave = optimisticContent[activeDocument.id] ?? activeDocument.content;

    try {
      await writeTextFile(activeDocument.file_path, contentToSave);
      await invoke('mark_document_saved', {
        docId: activeDocument.id,
        timestamp: Date.now(),
      });

      // Clear optimistic dirty state and content
      setOptimisticDirty((prev) => {
        const next = new Set(prev);
        next.delete(activeDocument.id);
        return next;
      });
      setOptimisticContent((prev) => {
        const { [activeDocument.id]: _, ...rest } = prev;
        return rest;
      });
    } catch (error) {
      console.error('Error saving file:', error);
    }
  }, [activeDocument, handleSaveAs, optimisticContent]);

  // Handle content change
  const handleContentChange = useCallback(
    async (newContent: string) => {
      if (!activeDocumentId) {
        return;
      }

      // Optimistically mark as dirty and store content immediately
      setOptimisticDirty((prev) => new Set(prev).add(activeDocumentId));
      setOptimisticContent((prev) => ({ ...prev, [activeDocumentId]: newContent }));

      try {
        await invoke('update_document_content', {
          docId: activeDocumentId,
          content: newContent,
        });
      } catch (error) {
        console.error('Error updating document content:', error);
      }
    },
    [activeDocumentId],
  );

  // Handle toggle mode for active document
  const handleToggleMode = useCallback(() => {
    if (!activeDocumentId) return;

    const currentEditMode = editModes[activeDocumentId] || false;

    // If switching from view to edit mode, capture the viewer position
    if (!currentEditMode && captureViewerPositionRef.current) {
      const position = captureViewerPositionRef.current();
      setScrollPositions((prev) => ({
        ...prev,
        [activeDocumentId]: position,
      }));
    } else if (currentEditMode) {
      // Clear position when switching from edit to view mode
      setScrollPositions((prev) => ({
        ...prev,
        [activeDocumentId]: null,
      }));
    }

    setEditModes((prev) => ({
      ...prev,
      [activeDocumentId]: !prev[activeDocumentId],
    }));
  }, [activeDocumentId, editModes]);

  // Handle zoom change for active document
  const handleZoomChange = useCallback(
    (newZoom: number) => {
      if (!activeDocumentId) return;
      setZoomLevels((prev) => ({
        ...prev,
        [activeDocumentId]: newZoom,
      }));
    },
    [activeDocumentId],
  );

  // Handle zoom in
  const handleZoomIn = useCallback(() => {
    if (!activeDocumentId) return;
    const currentZoom = zoomLevels[activeDocumentId] ?? 1.0;
    const newZoom = Math.min(3.0, Math.round((currentZoom + 0.1) * 10) / 10);
    handleZoomChange(newZoom);
  }, [activeDocumentId, zoomLevels, handleZoomChange]);

  // Handle zoom out
  const handleZoomOut = useCallback(() => {
    if (!activeDocumentId) return;
    const currentZoom = zoomLevels[activeDocumentId] ?? 1.0;
    const newZoom = Math.max(0.5, Math.round((currentZoom - 0.1) * 10) / 10);
    handleZoomChange(newZoom);
  }, [activeDocumentId, zoomLevels, handleZoomChange]);

  // Handle zoom reset
  const handleZoomReset = useCallback(() => {
    if (!activeDocumentId) return;
    handleZoomChange(1.0);
  }, [activeDocumentId, handleZoomChange]);

  // Handle sidebar toggle
  const handleToggleSidebar = useCallback(() => {
    sidebar.toggleOpen();
  }, [sidebar]);

  // Handle HTML export
  const handleExportHtml = useCallback(async () => {
    if (!activeDocument || exportInProgress) return;

    try {
      setExportInProgress(true);
      setExportProgress({ stage: 'Preparing export', percent: 10 });

      // Generate suggested filename
      const baseName = activeDocument.file_path
        ? activeDocument.file_path
            .split('/')
            .pop()
            ?.replace(/\.[^/.]+$/, '') || 'untitled'
        : 'untitled';
      const suggestedName = sanitizeFilename(baseName) + '.html';

      setExportProgress({ stage: 'Choosing location', percent: 20 });

      // Show save dialog
      const selected = await save({
        defaultPath: suggestedName,
        filters: [
          {
            name: 'HTML',
            extensions: ['html', 'htm'],
          },
        ],
      });

      if (!selected) {
        setExportInProgress(false);
        return;
      }

      setExportProgress({ stage: 'Loading theme CSS', percent: 30 });

      // Load theme CSS files from frontend (Vite serves them)
      const [baseCSS, defaultCSS, cobaltCSS, sageCSS, amberCSS, slateCSS] = await Promise.all([
        fetch('/themes/base.css').then((r) => r.text()),
        fetch('/themes/default.css').then((r) => r.text()),
        fetch('/themes/cobalt.css').then((r) => r.text()),
        fetch('/themes/sage.css').then((r) => r.text()),
        fetch('/themes/amber.css').then((r) => r.text()),
        fetch('/themes/slate.css').then((r) => r.text()),
      ]);

      setExportProgress({ stage: 'Generating HTML', percent: 60 });

      // Use optimistic content if available, otherwise use document content
      const contentToExport = optimisticContent[activeDocument.id] ?? activeDocument.content;

      // Pass theme CSS to backend
      const themeMap: Record<string, string> = {
        base: baseCSS,
        default: defaultCSS,
        cobalt: cobaltCSS,
        sage: sageCSS,
        amber: amberCSS,
        slate: slateCSS,
      };

      // Generate HTML via backend
      const htmlContent = await invoke<string>('export_html_command', {
        content: contentToExport,
        theme: markdownTheme,
        title: baseName,
        themeCss: themeMap,
      });

      setExportProgress({ stage: 'Writing file', percent: 80 });

      // Write file
      await writeTextFile(selected, htmlContent);

      setExportProgress({ stage: 'Complete', percent: 100 });
    } catch (error) {
      console.error('HTML export failed:', error);
      setExportProgress({ stage: 'Failed', percent: 0 });
    } finally {
      setTimeout(() => setExportInProgress(false), 500);
    }
  }, [activeDocument, exportInProgress, markdownTheme, optimisticContent]);

  // Handle PDF export
  const handleExportPdf = useCallback(async () => {
    if (!activeDocument || exportInProgress) return;

    try {
      setExportInProgress(true);
      setExportProgress({ stage: 'Preparing export', percent: 5 });

      // Generate suggested filename
      const baseName = activeDocument.file_path
        ? activeDocument.file_path
            .split('/')
            .pop()
            ?.replace(/\.[^/.]+$/, '') || 'untitled'
        : 'untitled';
      const suggestedName = sanitizeFilename(baseName) + '.pdf';

      // Show save dialog
      const selected = await save({
        defaultPath: suggestedName,
        filters: [
          {
            name: 'PDF',
            extensions: ['pdf'],
          },
        ],
      });

      if (!selected) {
        setExportInProgress(false);
        return;
      }

      setExportProgress({ stage: 'Loading theme CSS', percent: 15 });

      // Load all theme CSS files from frontend
      const [baseCSS, defaultCSS, cobaltCSS, sageCSS, amberCSS, slateCSS] = await Promise.all([
        fetch('/themes/base.css').then((r) => r.text()),
        fetch('/themes/default.css').then((r) => r.text()),
        fetch('/themes/cobalt.css').then((r) => r.text()),
        fetch('/themes/sage.css').then((r) => r.text()),
        fetch('/themes/amber.css').then((r) => r.text()),
        fetch('/themes/slate.css').then((r) => r.text()),
      ]);

      setExportProgress({ stage: 'Rendering HTML', percent: 30 });

      // Use optimistic content if available, otherwise use document content
      const contentToExport = optimisticContent[activeDocument.id] ?? activeDocument.content;

      // Generate complete rendered HTML with embedded CSS
      const renderedHtml = await generatePdfHtml(contentToExport, markdownTheme, {
        base: baseCSS,
        default: defaultCSS,
        cobalt: cobaltCSS,
        sage: sageCSS,
        amber: amberCSS,
        slate: slateCSS,
      });

      setExportProgress({ stage: 'Generating PDF', percent: 50 });

      // Send pre-rendered HTML to backend for PDF conversion
      await invoke('export_pdf_command', {
        renderedHtml: renderedHtml,
        outputPath: selected,
      });

      // Progress updates handled by event listener
    } catch (error) {
      console.error('PDF export failed:', error);
      setExportInProgress(false);
      setExportProgress({ stage: 'Failed', percent: 0 });
    }
  }, [activeDocument, exportInProgress, markdownTheme, optimisticContent]);

  // Handle cancel export
  const handleCancelExport = useCallback(async () => {
    try {
      await invoke('cancel_export');
    } catch (error) {
      console.error('Failed to cancel export:', error);
    }
  }, []);

  // Tab handlers
  const handleTabClick = useCallback(async (tabId: DocumentId) => {
    try {
      await invoke('set_active_document', { docId: tabId });
    } catch (error) {
      console.error('Error switching tab:', error);
    }
  }, []);

  const handleTabClose = useCallback(
    async (tabId: DocumentId) => {
      const doc = documents.find((d) => d.id === tabId);
      if (doc?.has_unsaved_changes || optimisticDirty.has(tabId)) {
        const shouldClose = await ask('This document has unsaved changes. Close anyway?', {
          title: 'Unsaved Changes',
          kind: 'warning',
        });
        if (!shouldClose) {
          return;
        }
      }

      try {
        await invoke('close_document', { docId: tabId });
      } catch (error) {
        console.error('Error closing tab:', error);
      }
    },
    [documents, optimisticDirty],
  );

  const handleTabReorder = useCallback(async (fromIndex: number, toIndex: number) => {
    try {
      await invoke('reorder_tabs', { fromIndex: fromIndex, toIndex: toIndex });
    } catch (error) {
      console.error('Error reordering tabs:', error);
    }
  }, []);

  const handleTabDetach = useCallback(
    async (tabId: DocumentId, x: number, y: number) => {
      try {
        // IMPORTANT: Capture window size FIRST, before any backend calls that might trigger state changes
        const currentWindow = getCurrentWindow();
        const windowSize = await currentWindow.innerSize();

        // Find the document to get its title
        const doc = documents.find((d) => d.id === tabId);
        if (!doc) {
          console.error('Document not found for detach:', tabId);
          return;
        }

        const title = doc.file_path
          ? doc.file_path.split('/').pop() || doc.file_path.split('\\').pop() || 'Untitled'
          : 'Untitled';

        // Get the edit mode for this tab
        const tabEditMode = editModes[tabId] ?? false;

        // Generate unique window label
        const windowLabel = `detached_${tabId}`;

        // Call backend to detach the document
        await invoke('detach_document', {
          docId: tabId,
          windowLabel: windowLabel,
        });

        // Create the detached window with edit mode state, captured dimensions, and autosize preference
        await createDetachedWindow(
          tabId,
          title,
          { x, y },
          tabEditMode,
          { width: windowSize.width, height: windowSize.height },
          windowPrefs.autosize,
        );
      } catch (error) {
        console.error('Error detaching tab:', error);
      }
    },
    [documents, editModes, windowPrefs.autosize],
  );

  // Listen for export progress events
  useEffect(() => {
    const setupListeners = async () => {
      const listeners: Promise<UnlistenFn>[] = [
        listen<{ stage: string; percent: number }>('export://progress', ({ payload }) => {
          setExportProgress(payload);
        }),
        listen('export://complete', () => {
          setExportProgress({ stage: 'Complete', percent: 100 });
          setTimeout(() => setExportInProgress(false), 1000);
        }),
        listen<string>('export://error', ({ payload }) => {
          console.error('Export failed:', payload);
          setExportProgress({ stage: 'Failed', percent: 0 });
          setExportInProgress(false);
        }),
        listen('export://cancelled', () => {
          setExportInProgress(false);
        }),
      ];

      const resolved = await Promise.all(listeners);
      return resolved;
    };

    let unlisteners: UnlistenFn[] = [];
    setupListeners().then((listeners) => {
      unlisteners = listeners;
    });

    return () => {
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, []);

  // Listen for menu events
  useEffect(() => {
    handlersRef.current = {
      handleNew,
      handleOpen,
      handleClose,
      handleSave,
      handleSaveAs,
      handleToggleMode,
      handleRecent: (path: string) => {
        void openFile(path);
      },
      handleExportHtml,
      handleExportPdf,
      handleZoomIn,
      handleZoomOut,
      handleZoomReset,
      handleToggleSidebar,
      handleThemeDefault: () => setMarkdownTheme('default'),
      handleThemeCobalt: () => setMarkdownTheme('cobalt'),
      handleThemeSage: () => setMarkdownTheme('sage'),
      handleHelp,
    };
  }, [
    handleClose,
    handleNew,
    handleOpen,
    handleSave,
    handleSaveAs,
    handleToggleMode,
    openFile,
    handleExportHtml,
    handleExportPdf,
    handleZoomIn,
    handleZoomOut,
    handleZoomReset,
    handleToggleSidebar,
    setMarkdownTheme,
    handleHelp,
  ]);

  useEffect(() => {
    const pending: { disposed: boolean; listeners: UnlistenFn[] } = {
      disposed: false,
      listeners: [],
    };

    const setupListeners = async () => {
      const listeners: Promise<UnlistenFn>[] = [
        listen('menu://file_new', () => {
          handlersRef.current.handleNew();
        }),
        listen('menu://file_open', () => {
          handlersRef.current.handleOpen();
        }),
        listen('menu://file_close', () => {
          handlersRef.current.handleClose();
        }),
        listen('menu://file_save', () => {
          handlersRef.current.handleSave();
        }),
        listen('menu://file_save_as', () => {
          handlersRef.current.handleSaveAs();
        }),
        listen('menu://export_html', () => {
          handlersRef.current.handleExportHtml();
        }),
        listen('menu://export_pdf', () => {
          handlersRef.current.handleExportPdf();
        }),
        listen('menu://toggle_mode', () => {
          handlersRef.current.handleToggleMode();
        }),
        listen('menu://zoom_in', () => {
          handlersRef.current.handleZoomIn();
        }),
        listen('menu://zoom_out', () => {
          handlersRef.current.handleZoomOut();
        }),
        listen('menu://zoom_reset', () => {
          handlersRef.current.handleZoomReset();
        }),
        listen('menu://theme_default', () => {
          handlersRef.current.handleThemeDefault();
        }),
        listen('menu://theme_cobalt', () => {
          handlersRef.current.handleThemeCobalt();
        }),
        listen('menu://theme_sage', () => {
          handlersRef.current.handleThemeSage();
        }),
        listen('menu://help_user_guide', () => {
          handlersRef.current.handleHelp();
        }),
        listen<string>('menu://recent_file_selected', ({ payload }) => {
          if (typeof payload === 'string' && payload.length > 0) {
            handlersRef.current.handleRecent(payload);
          }
        }),
        listen('menu://ready', () => {
          setMenuReady(true);
        }),
      ];

      const resolved = await Promise.all(listeners);
      if (pending.disposed) {
        resolved.forEach((unlisten) => unlisten());
        return;
      }

      pending.listeners = resolved;
    };

    void setupListeners();

    return () => {
      pending.disposed = true;
      pending.listeners.forEach((unlisten) => unlisten());
      pending.listeners = [];
    };
  }, []);

  // Listen for keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Cmd/Ctrl + \ to toggle sidebar
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        handlersRef.current.handleToggleSidebar();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Listen for runtime file-open requests (when app is already running)
  // IMPORTANT: Files opened from OS (Finder/Explorer double-click, "Open With", etc.)
  // are ALWAYS opened in the main window as tabs, never in detached windows.
  useEffect(() => {
    let unlisten: UnlistenFn | undefined;

    const setupListener = async () => {
      unlisten = await listen<string[]>('file://open-request', async ({ payload }) => {
        console.log('[Runtime] Received file-open request for', payload.length, 'file(s)');

        if (!payload || payload.length === 0) {
          return;
        }

        // Fetch active document for first file (to potentially reuse empty tab)
        // For subsequent files, we'll always create new tabs
        let activeDoc: Document | null = null;
        try {
          const activeDocId = await invoke<string | null>('get_active_document_id');
          if (activeDocId) {
            activeDoc = await invoke<Document>('get_document', { docId: activeDocId });
          }
        } catch (error) {
          console.warn('[Runtime] Could not fetch active document:', error);
        }

        // Open each file using centralized utility
        // This ensures proper duplicate detection and always opens in main window
        for (let i = 0; i < payload.length; i++) {
          const filePath = payload[i];

          try {
            // Use centralized file opening utility
            // Pass activeDoc only for first file (to potentially reuse empty tab)
            // For subsequent files, pass null to always create new tabs
            const result = await openFileByPath(filePath, i === 0 ? activeDoc : null);

            // Set to view mode (not edit mode)
            setEditModes((prev) => ({ ...prev, [result.docId]: false }));

            // Add to recent files (files opened via OS should appear in recent files)
            addToRecentFiles(filePath);

            console.log('[Runtime] Successfully opened file:', filePath);
          } catch (error) {
            console.error('[Runtime] Failed to open file:', filePath, error);
          }
        }
      });
    };

    setupListener().catch(console.error);

    return () => {
      if (unlisten) {
        unlisten();
      }
    };
  }, [addToRecentFiles]); // Include addToRecentFiles for recent files tracking

  // Handle window close request - prevent closing with unsaved changes
  useEffect(() => {
    const setupCloseHandler = async () => {
      const currentWindow = getCurrentWindow();

      const unlisten = await currentWindow.onCloseRequested(async (event) => {
        // CRITICAL: Always prevent close FIRST (synchronous, before any async operations)
        // This fixes Windows race condition where preventDefault() is called too late
        // See: https://github.com/tauri-apps/tauri/issues/12334
        event.preventDefault();

        // Now check if any document has unsaved changes
        const hasAnyUnsavedChanges = documents.some(
          (doc) => doc.has_unsaved_changes || optimisticDirty.has(doc.id),
        );

        if (hasAnyUnsavedChanges) {
          // Show confirmation dialog
          const shouldClose = await ask(
            'You have unsaved changes in one or more documents. Close anyway?',
            {
              title: 'Unsaved Changes',
              kind: 'warning',
            },
          );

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
  }, [documents, optimisticDirty]);

  // Backup: Save session state on window unload
  useEffect(() => {
    const handleBeforeUnload = () => {
      console.log('[Session] beforeunload event fired - saving session');
      // Extract file paths from documents (only those with actual file paths)
      const openFilePaths = documents
        .filter((doc) => doc.file_path !== null)
        .map((doc) => doc.file_path as string);

      // Get active file path
      const activeFilePath = activeDocument?.file_path || null;

      // Build edit modes keyed by file path
      const editModesByPath: Record<string, boolean> = {};
      documents.forEach((doc) => {
        if (doc.file_path && editModes[doc.id] !== undefined) {
          editModesByPath[doc.file_path] = editModes[doc.id];
        }
      });

      console.log('[Session] beforeunload saving:', {
        openFilePaths,
        activeFilePath,
        editModesByPath,
      });
      saveSessionState(openFilePaths, activeFilePath, editModesByPath);
    };

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [documents, activeDocument, editModes]);

  return (
    <div
      className="h-screen w-screen"
      style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
      data-testid="app-shell"
    >
      <div style={{ position: 'relative', flexShrink: 0, overflow: 'visible', zIndex: 10000 }}>
        <TabBar
          tabs={tabs}
          activeTabId={activeDocumentId}
          onTabClick={handleTabClick}
          onTabClose={handleTabClose}
          onTabReorder={handleTabReorder}
          onTabDetach={handleTabDetach}
          onNew={handleNew}
          recentFiles={recentFiles}
          onSelectRecentFile={openFile}
          onHelp={handleHelp}
        />
      </div>
      <div style={{ position: 'relative', flexShrink: 0, overflow: 'visible' }}>
        {activeDocument && (
          <PerTabToolbar
            editMode={editMode}
            autosize={windowPrefs.autosize}
            autoScroll={windowPrefs.autoScroll}
            hasUnsavedChanges={hasUnsavedChanges}
            theme={markdownTheme}
            onSave={handleSave}
            onSaveAs={handleSaveAs}
            onExportHtml={handleExportHtml}
            onExportPdf={handleExportPdf}
            isDocumentOpen={isDocumentOpen}
            onToggleMode={handleToggleMode}
            zoomLevel={zoomLevel}
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onZoomReset={handleZoomReset}
            onToggleAutosize={handleToggleAutosize}
            onToggleAutoScroll={handleToggleAutoScroll}
            onThemeChange={setMarkdownTheme}
            sidebarOpen={sidebar.isOpen}
            onToggleSidebar={handleToggleSidebar}
          />
        )}
      </div>
      <div style={{ flex: 1, overflow: 'hidden' }}>
        {editMode ? (
          <Editor
            content={activeDocument?.content || ''}
            onChange={handleContentChange}
            theme={theme}
            markdownTheme={markdownTheme}
            zoomLevel={zoomLevel}
            onZoomChange={handleZoomChange}
            initialScrollPosition={activeDocumentId ? scrollPositions[activeDocumentId] : null}
            autoScrollEnabled={windowPrefs.autoScroll}
            sidebarOpen={sidebar.isOpen}
            sidebarWidth={sidebar.width}
            onSidebarResize={sidebar.setWidth}
          />
        ) : (
          <Viewer
            content={activeDocument?.content || ''}
            theme={markdownTheme}
            getCapturePositionCallback={(fn) => {
              captureViewerPositionRef.current = fn;
            }}
            sidebarOpen={sidebar.isOpen}
            sidebarWidth={sidebar.width}
            onSidebarResize={sidebar.setWidth}
          />
        )}
      </div>
      <Footer
        content={activeDocument?.content || ''}
        lastSavedAt={activeDocument?.last_saved_at ? new Date(activeDocument.last_saved_at) : null}
        isDocumentOpen={isDocumentOpen}
      />
      <ExportOverlay
        visible={exportInProgress}
        stage={exportProgress.stage}
        percent={exportProgress.percent}
        onCancel={handleCancelExport}
      />
    </div>
  );
}

export default App;
