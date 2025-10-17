import { useState, useEffect } from 'react';
import { open, save } from '@tauri-apps/plugin-dialog';
import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { invoke } from '@tauri-apps/api/core';
import { Viewer } from './components/Viewer';
import { Editor } from './components/Editor';
import { useTheme } from './hooks/useTheme';
import { FileState } from './types';
import './App.css';

const RECENT_FILES_KEY = 'markdown-viewer-recent-files';
const MAX_RECENT_FILES = 10;

function App() {
  const [fileState, setFileState] = useState<FileState>({
    content: '',
    filePath: null,
    hasUnsavedChanges: false,
  });
  const [editMode, setEditMode] = useState(false);
  const [recentFiles, setRecentFiles] = useState<string[]>([]);
  const theme = useTheme();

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

  // Update window title when edit mode changes
  useEffect(() => {
    const window = getCurrentWindow();
    const fileName = fileState.filePath
      ? (fileState.filePath.split('/').pop() || fileState.filePath.split('\\').pop())
      : (fileState.content ? 'Untitled' : '');

    const modeIndicator = editMode ? '[Edit]' : '[View]';
    const title = fileName
      ? `${fileName} ${modeIndicator} - Markdown Viewer`
      : `Markdown Viewer ${modeIndicator}`;

    window.setTitle(title);
  }, [editMode, fileState.filePath, fileState.content]);

  // Enable/disable toggle mode menu item based on whether there's content
  useEffect(() => {
    const hasContent = fileState.filePath !== null || fileState.content !== '';
    invoke('set_toggle_mode_enabled', { enabled: hasContent }).catch((error) => {
      console.error('Failed to set toggle mode enabled state:', error);
    });
  }, [fileState.filePath, fileState.content]);

  // Add file to recent files list
  const addToRecentFiles = (filePath: string) => {
    setRecentFiles((prev) => {
      const filtered = prev.filter((f) => f !== filePath);
      return [filePath, ...filtered].slice(0, MAX_RECENT_FILES);
    });
  };

  // Handle NEW
  const handleNew = () => {
    if (fileState.hasUnsavedChanges) {
      if (!confirm('You have unsaved changes. Continue?')) {
        return;
      }
    }
    setFileState({
      content: '',
      filePath: null,
      hasUnsavedChanges: false,
    });
    setEditMode(true); // Switch to edit mode for new documents
  };

  // Handle OPEN
  const handleOpen = async () => {
    if (fileState.hasUnsavedChanges) {
      if (!confirm('You have unsaved changes. Continue?')) {
        return;
      }
    }

    try {
      const selected = await open({
        filters: [
          {
            name: 'Markdown',
            extensions: ['md', 'markdown', 'txt'],
          },
        ],
      });

      if (selected) {
        const content = await readTextFile(selected);
        setFileState({
          content,
          filePath: selected,
          hasUnsavedChanges: false,
        });
        addToRecentFiles(selected);
      }
    } catch (error) {
      console.error('Error opening file:', error);
      alert('Failed to open file');
    }
  };

  // Handle CLOSE
  const handleClose = () => {
    if (fileState.hasUnsavedChanges) {
      if (!confirm('You have unsaved changes. Continue?')) {
        return;
      }
    }
    setFileState({
      content: '',
      filePath: null,
      hasUnsavedChanges: false,
    });
  };

  // Handle SAVE
  const handleSave = async () => {
    if (!fileState.filePath) {
      return handleSaveAs();
    }

    try {
      await writeTextFile(fileState.filePath, fileState.content);
      setFileState((prev) => ({ ...prev, hasUnsavedChanges: false }));
    } catch (error) {
      console.error('Error saving file:', error);
      alert('Failed to save file');
    }
  };

  // Handle SAVE AS
  const handleSaveAs = async () => {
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
        }));
        addToRecentFiles(selected);
      }
    } catch (error) {
      console.error('Error saving file:', error);
      alert('Failed to save file');
    }
  };

  // Handle content change
  const handleContentChange = (newContent: string) => {
    setFileState((prev) => ({
      ...prev,
      content: newContent,
      hasUnsavedChanges: true,
    }));
  };

  // Listen for menu events
  useEffect(() => {
    const window = getCurrentWindow();
    let unlisteners: (() => void)[] = [];

    const setupListeners = async () => {
      unlisteners.push(await window.listen('menu-file-new', () => handleNew()));
      unlisteners.push(await window.listen('menu-file-open', () => handleOpen()));
      unlisteners.push(await window.listen('menu-file-close', () => handleClose()));
      unlisteners.push(await window.listen('menu-file-save', () => handleSave()));
      unlisteners.push(await window.listen('menu-file-save-as', () => handleSaveAs()));
      unlisteners.push(await window.listen('menu-toggle-mode', () => setEditMode((prev) => !prev)));
    };

    setupListeners();

    return () => {
      unlisteners.forEach((unlisten) => unlisten());
    };
  }, [fileState]);

  return (
    <div className="h-screen w-screen overflow-hidden">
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
  );
}

export default App;
