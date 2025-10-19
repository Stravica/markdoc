import { useState, useEffect, useCallback, useRef } from 'react';
import { open, save } from '@tauri-apps/plugin-dialog';
import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { getCurrentWindow, LogicalSize } from '@tauri-apps/api/window';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { Viewer } from './components/Viewer';
import { Editor } from './components/Editor';
import { PerTabToolbar } from './components/PerTabToolbar';
import { Footer } from './components/Footer';
import { TabBar } from './components/TabBar';
import { useTheme } from './hooks/useTheme';
import { WindowPreferences, WindowSize, Document, DocumentId, TabInfo, RegistryState, DocumentUpdate } from './types';
import { createDetachedWindow } from './utils/windowManager';
import './App.css';

const RECENT_FILES_KEY = 'markdown-viewer-recent-files';
const MAX_RECENT_FILES = 10;
const WINDOW_PREFS_KEY = 'markdown-viewer-window-prefs';

// Default window sizes
const DEFAULT_VIEWER_SIZE: WindowSize = { width: 850, height: 1100 };
const DEFAULT_EDITOR_SIZE: WindowSize = { width: 1400, height: 900 };

function App() {
  // Multi-document state
  const [documents, setDocuments] = useState<Document[]>([]);
  const [activeDocumentId, setActiveDocumentId] = useState<DocumentId | null>(null);

  // Track edit mode per document
  const [editModes, setEditModes] = useState<Record<DocumentId, boolean>>({});
  const [recentFiles, setRecentFiles] = useState<string[]>([]);
  const [menuReady, setMenuReady] = useState(false);
  const [windowPrefs, setWindowPrefs] = useState<WindowPreferences>({
    autosize: true,
    viewerSize: null,
    editorSize: null,
  });
  const pendingMenuStateRef = useRef<{ documentOpen: boolean; hasUnsavedChanges: boolean } | null>(
    null,
  );
  const resizeTimeoutRef = useRef<number | null>(null);
  const initializedRef = useRef(false);
  const theme = useTheme();
  const handlersRef = useRef({
    handleNew: () => {},
    handleOpen: () => {},
    handleClose: () => {},
    handleSave: () => {},
    handleSaveAs: () => {},
    handleToggleMode: () => {},
    handleRecent: (_path: string) => {},
  });

  // Get active document
  const activeDocument = documents.find(doc => doc.id === activeDocumentId) || null;
  const isDocumentOpen = activeDocument !== null;

  // Get edit mode for active document (default to false)
  const editMode = activeDocumentId ? (editModes[activeDocumentId] ?? false) : false;

  // Convert documents to TabInfo for TabBar
  const tabs: TabInfo[] = documents.map(doc => ({
    id: doc.id,
    title: doc.file_path ? (doc.file_path.split('/').pop() || doc.file_path.split('\\').pop() || 'Untitled') : 'Untitled',
    isDirty: doc.has_unsaved_changes,
    isActive: doc.id === activeDocumentId,
  }));

  // Initialize: Load first document or create empty one
  useEffect(() => {
    const initializeDocuments = async () => {
      if (initializedRef.current) {
        console.log('[Init] Already initialized, skipping');
        return;
      }
      initializedRef.current = true;
      console.log('[Init] Starting initialization');

      try {
        const docs = await invoke<Document[]>('get_all_documents');
        console.log('[Init] Existing documents:', docs.length);

        if (docs.length === 0) {
          // Create initial empty document
          console.log('[Init] Creating initial document');
          const docId = await invoke<string>('create_document', {
            content: '',
            filePath: null
          });
          // Set it as active
          await invoke('set_active_document', { docId: docId });
          console.log('[Init] Created and activated document:', docId);

          // Don't manually set state - let the registry listener handle it
        } else {
          // Documents already exist, load them
          console.log('[Init] Loading existing documents');
          setDocuments(docs);
          const activeId = await invoke<string | null>('get_active_document_id');
          if (activeId) {
            setActiveDocumentId(activeId);
          } else if (docs.length > 0) {
            // If no active document but we have documents, activate the first one
            await invoke('set_active_document', { docId: docs[0].id });
            setActiveDocumentId(docs[0].id);
          }
        }
      } catch (error) {
        console.error('Failed to initialize documents:', error);
      }
    };

    void initializeDocuments();
  }, []);

  // Listen for registry state updates from backend
  useEffect(() => {
    const setupListener = async () => {
      const unlisten = await listen<RegistryState>('registry://state', ({ payload }) => {
        console.log('[Registry] State update received:', payload.documents.length, 'documents');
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
    setupListener().then(fn => { unlisten = fn; });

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
        setDocuments(prev => prev.map(doc =>
          doc.id === payload.docId ? payload.document : doc
        ));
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

  // Save recent files to localStorage when they change
  useEffect(() => {
    localStorage.setItem(RECENT_FILES_KEY, JSON.stringify(recentFiles));
  }, [recentFiles]);

  // Load window preferences from localStorage on mount
  useEffect(() => {
    const stored = localStorage.getItem(WINDOW_PREFS_KEY);
    if (stored) {
      try {
        setWindowPrefs(JSON.parse(stored));
      } catch (e) {
        console.error('Failed to parse window preferences:', e);
      }
    }
  }, []);

  // Save window preferences to localStorage when they change
  useEffect(() => {
    localStorage.setItem(WINDOW_PREFS_KEY, JSON.stringify(windowPrefs));
  }, [windowPrefs]);

  // Update window title when active document changes
  useEffect(() => {
    const window = getCurrentWindow();
    const fileName = activeDocument?.file_path
      ? (activeDocument.file_path.split('/').pop() || activeDocument.file_path.split('\\').pop())
      : '';

    const title = fileName
      ? `${fileName} - Markdown Viewer`
      : 'Markdown Viewer';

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
        setMenuEnabled('toggle_mode', documentOpen),
      ]);
    },
    [setMenuEnabled],
  );

  const syncMenuState = useCallback(async () => {
    const documentOpen = isDocumentOpen;
    const hasUnsavedChanges = activeDocument?.has_unsaved_changes || false;

    if (!menuReady) {
      pendingMenuStateRef.current = { documentOpen, hasUnsavedChanges };
      return;
    }

    await applyMenuState(documentOpen, hasUnsavedChanges);
    pendingMenuStateRef.current = null;
  }, [applyMenuState, activeDocument?.has_unsaved_changes, isDocumentOpen, menuReady]);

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

  // Add file to recent files list
  const addToRecentFiles = useCallback((filePath: string) => {
    setRecentFiles((prev) => {
      const filtered = prev.filter((f) => f !== filePath);
      return [filePath, ...filtered].slice(0, MAX_RECENT_FILES);
    });
  }, []);

  // Apply window size
  const applyWindowSize = useCallback(async (size: WindowSize) => {
    try {
      const window = getCurrentWindow();
      const logicalSize = new LogicalSize(size.width, size.height);
      await window.setSize(logicalSize);
      console.log(`Window resized to ${size.width}x${size.height}`);
    } catch (error) {
      console.error('Error setting window size:', error);
    }
  }, []);

  // Toggle autosize
  const handleToggleAutosize = useCallback(() => {
    setWindowPrefs((prev: WindowPreferences) => ({
      ...prev,
      autosize: !prev.autosize,
    }));
  }, []);

  // Apply window size when switching modes (if autosize is enabled)
  useEffect(() => {
    const resizeWindow = async () => {
      const tauriWindow = getCurrentWindow();

      // Don't auto-resize if window is maximized
      const isMaximized = await tauriWindow.isMaximized();
      if (isMaximized) {
        console.log('[Resize] Skipping auto-resize - window is maximized');
        return;
      }

      // Get current size to preserve height
      const currentSize = await tauriWindow.innerSize();
      const currentHeight = currentSize.height;

      if (windowPrefs.autosize) {
        // Only change width, keep current height
        const targetWidth = editMode ? DEFAULT_EDITOR_SIZE.width : DEFAULT_VIEWER_SIZE.width;
        await applyWindowSize({ width: targetWidth, height: currentHeight });
      } else {
        // When autosize is off, apply saved size for this mode
        const savedSize = editMode ? windowPrefs.editorSize : windowPrefs.viewerSize;
        if (savedSize) {
          // Use saved width, keep current height
          await applyWindowSize({ width: savedSize.width, height: currentHeight });
        } else {
          // First time in this mode without autosize, use default width with current height
          const defaultWidth = editMode ? DEFAULT_EDITOR_SIZE.width : DEFAULT_VIEWER_SIZE.width;
          await applyWindowSize({ width: defaultWidth, height: currentHeight });
        }
      }
    };

    void resizeWindow();
  }, [editMode, windowPrefs.autosize, windowPrefs.editorSize, windowPrefs.viewerSize, applyWindowSize]);

  // Track window resize events when autosize is off
  useEffect(() => {
    if (windowPrefs.autosize) {
      return; // Don't track resizes when autosize is on
    }

    const handleResize = async () => {
      // Debounce the resize event
      if (resizeTimeoutRef.current !== null) {
        clearTimeout(resizeTimeoutRef.current);
      }

      resizeTimeoutRef.current = setTimeout(async () => {
        try {
          const tauriWindow = getCurrentWindow();
          const size = await tauriWindow.innerSize();

          // Save the current size for the current mode
          setWindowPrefs((prev: WindowPreferences) => ({
            ...prev,
            ...(editMode
              ? { editorSize: { width: size.width, height: size.height } }
              : { viewerSize: { width: size.width, height: size.height } }),
          }));
        } catch (error) {
          console.error('Error tracking window size:', error);
        }
      }, 500) as unknown as number; // 500ms debounce
    };

    const tauriWindow = getCurrentWindow();
    const unlisten = tauriWindow.onResized(handleResize);

    return () => {
      if (resizeTimeoutRef.current !== null) {
        clearTimeout(resizeTimeoutRef.current);
      }
      void unlisten.then((fn) => fn());
    };
  }, [windowPrefs.autosize, editMode]);

  const confirmUnsavedChanges = useCallback(() => {
    if (activeDocument?.has_unsaved_changes) {
      return confirm('You have unsaved changes. Continue?');
    }
    return true;
  }, [activeDocument?.has_unsaved_changes]);

  // Handle NEW - create new document
  const handleNew = useCallback(async () => {
    console.log('[NEW] handleNew called');
    try {
      const docId = await invoke<string>('create_document', {
        content: '',
        filePath: null,
      });
      console.log('[NEW] Created document:', docId);
      // Set as active and switch to edit mode for this new document
      await invoke('set_active_document', { docId: docId });
      setEditModes(prev => ({ ...prev, [docId]: true }));
    } catch (error) {
      console.error('Error creating new document:', error);
      console.error('Failed to create new document');
    }
  }, []);

  const openFile = useCallback(async (existingPath?: string) => {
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
        const content = await readTextFile(target);

        // Check if active tab is uninitialised (empty, untitled, no changes)
        const isActiveTabUninitialised = activeDocument &&
          activeDocument.file_path === null &&
          activeDocument.content === '' &&
          !activeDocument.has_unsaved_changes;

        if (isActiveTabUninitialised && activeDocument) {
          // Reuse the existing uninitialised tab
          console.log('[OPEN] Reusing uninitialised tab:', activeDocument.id);
          await invoke('update_document_content', {
            docId: activeDocument.id,
            content,
          });
          await invoke('update_document_file_path', {
            docId: activeDocument.id,
            filePath: target,
          });
          await invoke('mark_document_saved', {
            docId: activeDocument.id,
            timestamp: Date.now(),
          });

          // Fetch and update state immediately instead of waiting for events
          const updatedDoc = await invoke<Document>('get_document', { docId: activeDocument.id });
          setDocuments(prev => prev.map(doc =>
            doc.id === activeDocument.id ? updatedDoc : doc
          ));
          // Set edit mode to false for loaded files
          setEditModes(prev => ({ ...prev, [activeDocument.id]: false }));
        } else {
          // Create new document with file content
          console.log('[OPEN] Creating new tab for file');
          const docId = await invoke<string>('create_document', {
            content,
            filePath: target,
          });

          // Set as active
          await invoke('set_active_document', { docId: docId });
          // Set edit mode to false for newly opened files
          setEditModes(prev => ({ ...prev, [docId]: false }));
        }

        addToRecentFiles(target);
      }
    } catch (error) {
      console.error('Error opening file:', error);
    }
  }, [addToRecentFiles, activeDocument]);

  const handleOpen = useCallback(() => {
    void openFile();
  }, [openFile]);

  // Handle CLOSE - close active tab
  const handleClose = useCallback(async () => {
    if (!activeDocumentId) {
      return;
    }

    if (!confirmUnsavedChanges()) {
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
        await writeTextFile(selected, activeDocument.content);

        // Update document with new file path and mark as saved
        await invoke('update_document_file_path', {
          docId: activeDocument.id,
          filePath: selected
        });
        await invoke('mark_document_saved', {
          docId: activeDocument.id,
          timestamp: Date.now()
        });

        addToRecentFiles(selected);
      }
    } catch (error) {
      console.error('Error saving file:', error);
    }
  }, [activeDocument, addToRecentFiles]);

  // Handle SAVE
  const handleSave = useCallback(async () => {
    if (!activeDocument) {
      return;
    }

    if (!activeDocument.file_path) {
      await handleSaveAs();
      return;
    }

    try {
      await writeTextFile(activeDocument.file_path, activeDocument.content);
      await invoke('mark_document_saved', {
        docId: activeDocument.id,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error saving file:', error);
    }
  }, [activeDocument, handleSaveAs]);

  // Handle content change
  const handleContentChange = useCallback(async (newContent: string) => {
    if (!activeDocumentId) {
      return;
    }

    try {
      await invoke('update_document_content', {
        docId: activeDocumentId,
        content: newContent,
      });
    } catch (error) {
      console.error('Error updating document content:', error);
    }
  }, [activeDocumentId]);

  // Handle toggle mode for active document
  const handleToggleMode = useCallback(() => {
    if (!activeDocumentId) return;
    setEditModes(prev => ({
      ...prev,
      [activeDocumentId]: !prev[activeDocumentId]
    }));
  }, [activeDocumentId]);

  // Tab handlers
  const handleTabClick = useCallback(async (tabId: DocumentId) => {
    try {
      await invoke('set_active_document', { docId: tabId });
    } catch (error) {
      console.error('Error switching tab:', error);
    }
  }, []);

  const handleTabClose = useCallback(async (tabId: DocumentId) => {
    const doc = documents.find(d => d.id === tabId);
    if (doc?.has_unsaved_changes) {
      if (!confirm('You have unsaved changes. Close anyway?')) {
        return;
      }
    }

    try {
      await invoke('close_document', { docId: tabId });
    } catch (error) {
      console.error('Error closing tab:', error);
    }
  }, [documents]);

  const handleTabReorder = useCallback(async (fromIndex: number, toIndex: number) => {
    try {
      await invoke('reorder_tabs', { fromIndex: fromIndex, toIndex: toIndex });
    } catch (error) {
      console.error('Error reordering tabs:', error);
    }
  }, []);

  const handleTabDetach = useCallback(async (tabId: DocumentId, x: number, y: number) => {
    try {
      // Find the document to get its title
      const doc = documents.find(d => d.id === tabId);
      if (!doc) {
        console.error('Document not found for detach:', tabId);
        return;
      }

      const title = doc.file_path
        ? (doc.file_path.split('/').pop() || doc.file_path.split('\\').pop() || 'Untitled')
        : 'Untitled';

      // Generate unique window label
      const windowLabel = `detached_${tabId}`;

      // Call backend to detach the document
      await invoke('detach_document', {
        docId: tabId,
        windowLabel: windowLabel,
      });

      // Create the detached window
      await createDetachedWindow(tabId, title, { x, y });

      console.log('Tab detached successfully:', tabId);
    } catch (error) {
      console.error('Error detaching tab:', error);
      console.error('Failed to detach tab:', error);
    }
  }, [documents]);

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
    };
  }, [handleClose, handleNew, handleOpen, handleSave, handleSaveAs, handleToggleMode, openFile]);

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
        listen('menu://toggle_mode', () => {
          handlersRef.current.handleToggleMode();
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

  return (
    <div className="h-screen w-screen" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* Debug info */}
      <div style={{ background: '#fffacd', padding: '4px 8px', fontSize: '11px', fontFamily: 'monospace' }}>
        DEBUG: {documents.length} docs | Active: {activeDocumentId || 'none'} | Initialized: {initializedRef.current ? 'yes' : 'no'}
      </div>
      <div style={{ position: 'relative', flexShrink: 0, overflow: 'visible', zIndex: 10000 }}>
        {documents.length > 0 && (
          <TabBar
            tabs={tabs}
            activeTabId={activeDocumentId}
            onTabClick={handleTabClick}
            onTabClose={handleTabClose}
            onTabReorder={handleTabReorder}
            onTabDetach={handleTabDetach}
            onNew={handleNew}
            onOpen={handleOpen}
          />
        )}
      </div>
      <div style={{ position: 'relative', flexShrink: 0, overflow: 'visible' }}>
        {activeDocument && (
          <PerTabToolbar
            document={activeDocument}
            editMode={editMode}
            autosize={windowPrefs.autosize}
            onSave={handleSave}
            onSaveAs={handleSaveAs}
            onToggleMode={handleToggleMode}
            onToggleAutosize={handleToggleAutosize}
          />
        )}
      </div>
      <div style={{ flex: 1, overflow: 'hidden' }}>
        {editMode ? (
          <Editor
            content={activeDocument?.content || ''}
            onChange={handleContentChange}
            theme={theme}
          />
        ) : (
          <Viewer content={activeDocument?.content || ''} />
        )}
      </div>
      <Footer
        content={activeDocument?.content || ''}
        lastSavedAt={activeDocument?.last_saved_at ? new Date(activeDocument.last_saved_at) : null}
        isDocumentOpen={isDocumentOpen}
      />
    </div>
  );
}

export default App;
