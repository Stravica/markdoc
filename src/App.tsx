import { useState, useEffect } from 'react';
import { open, save } from '@tauri-apps/plugin-dialog';
import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { getCurrentWindow } from '@tauri-apps/api/window';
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
    getCurrentWindow().setTitle('Markdown Viewer - Untitled');
  };

  // Handle OPEN
  const handleOpen = async () => {
    console.log('handleOpen called');
    if (fileState.hasUnsavedChanges) {
      if (!confirm('You have unsaved changes. Continue?')) {
        return;
      }
    }

    try {
      console.log('Opening file dialog...');
      const selected = await open({
        filters: [
          {
            name: 'Markdown',
            extensions: ['md', 'markdown', 'txt'],
          },
        ],
      });
      console.log('Selected file:', selected);

      if (selected) {
        const content = await readTextFile(selected);
        setFileState({
          content,
          filePath: selected,
          hasUnsavedChanges: false,
        });
        addToRecentFiles(selected);
        getCurrentWindow().setTitle(`Markdown Viewer - ${selected.split('/').pop() || selected.split('\\').pop()}`);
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
    getCurrentWindow().setTitle('Markdown Viewer');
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
        getCurrentWindow().setTitle(`Markdown Viewer - ${selected.split('/').pop() || selected.split('\\').pop()}`);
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
      console.log('Setting up menu event listeners...');
      unlisteners.push(await window.listen('menu-file-new', () => {
        console.log('menu-file-new event received');
        handleNew();
      }));
      unlisteners.push(await window.listen('menu-file-open', () => {
        console.log('menu-file-open event received');
        handleOpen();
      }));
      unlisteners.push(await window.listen('menu-file-close', () => {
        console.log('menu-file-close event received');
        handleClose();
      }));
      unlisteners.push(await window.listen('menu-file-save', () => {
        console.log('menu-file-save event received');
        handleSave();
      }));
      unlisteners.push(await window.listen('menu-file-save-as', () => {
        console.log('menu-file-save-as event received');
        handleSaveAs();
      }));
      unlisteners.push(await window.listen('menu-edit-mode-toggle', () => {
        console.log('menu-edit-mode-toggle event received');
        setEditMode((prev) => !prev);
      }));
      console.log('Menu event listeners set up successfully');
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
