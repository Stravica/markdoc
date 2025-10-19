import { useState, useEffect, useCallback, useRef } from 'react';
import { open, save } from '@tauri-apps/plugin-dialog';
import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { getCurrentWindow, LogicalSize } from '@tauri-apps/api/window';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { Viewer } from './components/Viewer';
import { Editor } from './components/Editor';
import { Toolbar } from './components/Toolbar';
import { Footer } from './components/Footer';
import { useTheme } from './hooks/useTheme';
import { FileState, WindowPreferences, WindowSize } from './types';
import './App.css';

const RECENT_FILES_KEY = 'markdown-viewer-recent-files';
const MAX_RECENT_FILES = 10;
const WINDOW_PREFS_KEY = 'markdown-viewer-window-prefs';

// Default window sizes
const DEFAULT_VIEWER_SIZE: WindowSize = { width: 850, height: 1100 };
const DEFAULT_EDITOR_SIZE: WindowSize = { width: 1400, height: 900 };

function App() {
  const [fileState, setFileState] = useState<FileState>({
    content: '',
    filePath: null,
    hasUnsavedChanges: false,
    lastSavedAt: null,
  });
  const [editMode, setEditMode] = useState(false);
  const [isDocumentOpen, setIsDocumentOpen] = useState(false);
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

  // Update window title when file changes
  useEffect(() => {
    const window = getCurrentWindow();
    const fileName = fileState.filePath
      ? (fileState.filePath.split('/').pop() || fileState.filePath.split('\\').pop())
      : '';

    const title = fileName
      ? `${fileName} - Markdown Viewer`
      : 'Markdown Viewer';

    window.setTitle(title);
  }, [fileState.filePath]);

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
    const hasUnsavedChanges = fileState.hasUnsavedChanges;

    if (!menuReady) {
      pendingMenuStateRef.current = { documentOpen, hasUnsavedChanges };
      return;
    }

    await applyMenuState(documentOpen, hasUnsavedChanges);
    pendingMenuStateRef.current = null;
  }, [applyMenuState, fileState.hasUnsavedChanges, isDocumentOpen, menuReady]);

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
    setWindowPrefs((prev) => ({
      ...prev,
      autosize: !prev.autosize,
    }));
  }, []);

  // Apply window size when switching modes (if autosize is enabled)
  useEffect(() => {
    if (windowPrefs.autosize) {
      const targetSize = editMode ? DEFAULT_EDITOR_SIZE : DEFAULT_VIEWER_SIZE;
      void applyWindowSize(targetSize);
    } else {
      // When autosize is off, apply saved size for this mode
      const savedSize = editMode ? windowPrefs.editorSize : windowPrefs.viewerSize;
      if (savedSize) {
        void applyWindowSize(savedSize);
      } else {
        // First time in this mode without autosize, use defaults
        const defaultSize = editMode ? DEFAULT_EDITOR_SIZE : DEFAULT_VIEWER_SIZE;
        void applyWindowSize(defaultSize);
      }
    }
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

      resizeTimeoutRef.current = window.setTimeout(async () => {
        try {
          const window = getCurrentWindow();
          const size = await window.innerSize();

          // Save the current size for the current mode
          setWindowPrefs((prev) => ({
            ...prev,
            ...(editMode
              ? { editorSize: { width: size.width, height: size.height } }
              : { viewerSize: { width: size.width, height: size.height } }),
          }));
        } catch (error) {
          console.error('Error tracking window size:', error);
        }
      }, 500); // 500ms debounce
    };

    const window = getCurrentWindow();
    const unlisten = window.onResized(handleResize);

    return () => {
      if (resizeTimeoutRef.current !== null) {
        clearTimeout(resizeTimeoutRef.current);
      }
      void unlisten.then((fn) => fn());
    };
  }, [windowPrefs.autosize, editMode]);

  const confirmUnsavedChanges = useCallback(() => {
    if (fileState.hasUnsavedChanges) {
      return confirm('You have unsaved changes. Continue?');
    }
    return true;
  }, [fileState.hasUnsavedChanges]);

  // Handle NEW
  const handleNew = useCallback(() => {
    if (!confirmUnsavedChanges()) {
      return;
    }
    setFileState({
      content: '',
      filePath: null,
      hasUnsavedChanges: false,
      lastSavedAt: null,
    });
    setIsDocumentOpen(true);
    setEditMode(true);
  }, [confirmUnsavedChanges]);

  const openFile = useCallback(async (existingPath?: string) => {
    if (!confirmUnsavedChanges()) {
      return;
    }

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
        setFileState({
          content,
          filePath: target,
          hasUnsavedChanges: false,
          lastSavedAt: null, // File opened, not saved yet in this session
        });
        setIsDocumentOpen(true);
        setEditMode(false);
        addToRecentFiles(target);
      }
    } catch (error) {
      console.error('Error opening file:', error);
      alert('Failed to open file');
    }
  }, [addToRecentFiles, confirmUnsavedChanges]);

  const handleOpen = useCallback(() => {
    void openFile();
  }, [openFile]);

  // Handle CLOSE
  const handleClose = useCallback(() => {
    if (!confirmUnsavedChanges()) {
      return;
    }
    setFileState({
      content: '',
      filePath: null,
      hasUnsavedChanges: false,
      lastSavedAt: null,
    });
    setIsDocumentOpen(false);
    setEditMode(false);
  }, [confirmUnsavedChanges]);

  // Handle SAVE AS
  const handleSaveAs = useCallback(async () => {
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
        await writeTextFile(selected, fileState.content);
        setFileState((prev) => ({
          ...prev,
          filePath: selected,
          hasUnsavedChanges: false,
          lastSavedAt: new Date(),
        }));
        addToRecentFiles(selected);
      }
    } catch (error) {
      console.error('Error saving file:', error);
      alert('Failed to save file');
    }
  }, [fileState.content]);

  // Handle SAVE
  const handleSave = useCallback(async () => {
    if (!fileState.filePath) {
      await handleSaveAs();
      return;
    }

    try {
      await writeTextFile(fileState.filePath, fileState.content);
      setFileState((prev) => ({ ...prev, hasUnsavedChanges: false, lastSavedAt: new Date() }));
    } catch (error) {
      console.error('Error saving file:', error);
      alert('Failed to save file');
    }
  }, [fileState.content, fileState.filePath, handleSaveAs]);

  // Handle content change
  const handleContentChange = (newContent: string) => {
    setFileState((prev) => ({
      ...prev,
      content: newContent,
      hasUnsavedChanges: true,
    }));
  };

  // Handle toggle mode
  const handleToggleMode = useCallback(() => {
    setEditMode((prev) => !prev);
  }, []);

  // Listen for menu events - simple approach without dependencies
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
    <div className="h-screen w-screen overflow-hidden" style={{ display: 'flex', flexDirection: 'column' }}>
      <Toolbar
        editMode={editMode}
        hasUnsavedChanges={fileState.hasUnsavedChanges}
        autosize={windowPrefs.autosize}
        onToggleMode={handleToggleMode}
        onToggleAutosize={handleToggleAutosize}
        onNew={handleNew}
        onOpen={handleOpen}
        onSave={handleSave}
        onSaveAs={handleSaveAs}
        onClose={handleClose}
        closeDisabled={!isDocumentOpen}
        saveDisabled={!isDocumentOpen || !fileState.hasUnsavedChanges}
        saveAsDisabled={!isDocumentOpen}
        modeToggleDisabled={!isDocumentOpen}
      />
      <div style={{ flex: 1, overflow: 'hidden' }}>
        {editMode ? (
          <Editor
            content={fileState.content}
            onChange={handleContentChange}
            theme={theme}
          />
        ) : (
          <Viewer content={fileState.content} />
        )}
      </div>
      <Footer content={fileState.content} lastSavedAt={fileState.lastSavedAt} isDocumentOpen={isDocumentOpen} />
    </div>
  );
}

export default App;
