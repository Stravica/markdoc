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

    const unlistenNew = window.listen('menu-file-new', () => handleNew());
    const unlistenOpen = window.listen('menu-file-open', () => handleOpen());
    const unlistenClose = window.listen('menu-file-close', () => handleClose());
    const unlistenSave = window.listen('menu-file-save', () => handleSave());
    const unlistenSaveAs = window.listen('menu-file-save-as', () => handleSaveAs());
    const unlistenEditMode = window.listen('menu-edit-mode-toggle', () => setEditMode((prev) => !prev));

    return () => {
      unlistenNew.then((fn) => fn());
      unlistenOpen.then((fn) => fn());
      unlistenClose.then((fn) => fn());
      unlistenSave.then((fn) => fn());
      unlistenSaveAs.then((fn) => fn());
      unlistenEditMode.then((fn) => fn());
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
