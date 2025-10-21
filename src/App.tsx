import { useState, useEffect, useCallback, useRef } from 'react';
import { open, save } from '@tauri-apps/plugin-dialog';
import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { Viewer } from './components/Viewer';
import { Editor } from './components/Editor';
import { PerTabToolbar } from './components/PerTabToolbar';
import { Footer } from './components/Footer';
import { TabBar } from './components/TabBar';
import { ExportOverlay } from './components/ExportOverlay';
import { useTheme } from './hooks/useTheme';
import { useMarkdownTheme } from './hooks/useMarkdownTheme';
import { useWindowResize } from './hooks/useWindowResize';
import { Document, DocumentId, TabInfo, RegistryState, DocumentUpdate } from './types';
import { createDetachedWindow } from './utils/windowManager';
import { sanitizeFilename } from './utils/fileUtils';
import { generatePdfHtml } from './utils/pdfExport';
import './App.css';

const RECENT_FILES_KEY = 'markdoc-recent-files';
const MAX_RECENT_FILES = 10;
const WINDOW_PREFS_KEY = 'markdoc-window-prefs';

function App() {
  // Multi-document state
  const [documents, setDocuments] = useState<Document[]>([]);
  const [activeDocumentId, setActiveDocumentId] = useState<DocumentId | null>(null);

  // Track edit mode per document
  const [editModes, setEditModes] = useState<Record<DocumentId, boolean>>({});
  const [optimisticDirty, setOptimisticDirty] = useState<Set<DocumentId>>(new Set());
  const [optimisticContent, setOptimisticContent] = useState<Record<DocumentId, string>>({});
  const [recentFiles, setRecentFiles] = useState<string[]>([]);
  const [menuReady, setMenuReady] = useState(false);
  const pendingMenuStateRef = useRef<{ documentOpen: boolean; hasUnsavedChanges: boolean } | null>(
    null,
  );
  const initializedRef = useRef(false);
  const isInitialMountRef = useRef(true);
  const theme = useTheme();
  const [markdownTheme, setMarkdownTheme] = useMarkdownTheme();

  // Export state
  const [exportInProgress, setExportInProgress] = useState(false);
  const [exportProgress, setExportProgress] = useState({ stage: '', percent: 0 });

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
  });

  // Get active document
  const activeDocument = documents.find(doc => doc.id === activeDocumentId) || null;
  const isDocumentOpen = activeDocument !== null;

  // Get edit mode for active document (default to false)
  const editMode = activeDocumentId ? (editModes[activeDocumentId] ?? false) : false;

  // Compute dirty state (checking both backend state and optimistic state)
  const hasUnsavedChanges = activeDocument?.has_unsaved_changes ||
                            (activeDocumentId && optimisticDirty.has(activeDocumentId)) || false;

  // Use the window resize hook
  const { windowPrefs, handleToggleAutosize } = useWindowResize(editMode, WINDOW_PREFS_KEY);

  // Convert documents to TabInfo for TabBar
  const tabs: TabInfo[] = documents.map(doc => ({
    id: doc.id,
    title: doc.file_path ? (doc.file_path.split('/').pop() || doc.file_path.split('\\').pop() || 'Untitled') : 'Untitled',
    isDirty: doc.has_unsaved_changes || optimisticDirty.has(doc.id),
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

  // Save recent files to localStorage when they change (skip on initial mount)
  useEffect(() => {
    if (isInitialMountRef.current) {
      isInitialMountRef.current = false;
      return;
    }
    localStorage.setItem(RECENT_FILES_KEY, JSON.stringify(recentFiles));
  }, [recentFiles]);

  // Update window title when active document changes
  useEffect(() => {
    const window = getCurrentWindow();
    const fileName = activeDocument?.file_path
      ? (activeDocument.file_path.split('/').pop() || activeDocument.file_path.split('\\').pop())
      : '';

    const title = fileName
      ? `${fileName} - MarkDoc`
      : 'MarkDoc';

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
      ]);
    },
    [setMenuEnabled],
  );

  const syncMenuState = useCallback(async () => {
    const documentOpen = isDocumentOpen;
    const hasUnsavedChanges = activeDocument?.has_unsaved_changes || (activeDocumentId && optimisticDirty.has(activeDocumentId)) || false;

    if (!menuReady) {
      pendingMenuStateRef.current = { documentOpen, hasUnsavedChanges };
      return;
    }

    await applyMenuState(documentOpen, hasUnsavedChanges);
    pendingMenuStateRef.current = null;
  }, [applyMenuState, activeDocument?.has_unsaved_changes, activeDocumentId, optimisticDirty, isDocumentOpen, menuReady]);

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
          ? (activeDocument.file_path.split('/').pop() || activeDocument.file_path.split('\\').pop() || 'Untitled')
          : 'Untitled';
        const mainWindowTitle = `MarkDoc (${activeTabTitle})`;

        // Start with main window
        const windowList: [string, string][] = [
          ['main', mainWindowTitle]
        ];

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

  // Add file to recent files list
  const addToRecentFiles = useCallback((filePath: string) => {
    setRecentFiles((prev) => {
      const filtered = prev.filter((f) => f !== filePath);
      return [filePath, ...filtered].slice(0, MAX_RECENT_FILES);
    });
  }, []);

  const confirmUnsavedChanges = useCallback(() => {
    if (activeDocument?.has_unsaved_changes || (activeDocumentId && optimisticDirty.has(activeDocumentId))) {
      return confirm('You have unsaved changes. Continue?');
    }
    return true;
  }, [activeDocument?.has_unsaved_changes, activeDocumentId, optimisticDirty]);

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

        // Get file's actual last modified time
        let fileModifiedTime = Date.now();
        try {
          fileModifiedTime = await invoke<number>('get_file_modified_time', { filePath: target });
        } catch (error) {
          console.warn('Failed to get file modified time, using current time:', error);
        }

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
            timestamp: fileModifiedTime,
          });

          // Clear optimistic state
          setOptimisticDirty(prev => {
            const next = new Set(prev);
            next.delete(activeDocument.id);
            return next;
          });
          setOptimisticContent(prev => {
            const { [activeDocument.id]: _, ...rest } = prev;
            return rest;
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

          // Mark with file's actual modified time
          await invoke('mark_document_saved', {
            docId: docId,
            timestamp: fileModifiedTime,
          });

          // Clear optimistic state for new document
          setOptimisticDirty(prev => {
            const next = new Set(prev);
            next.delete(docId);
            return next;
          });
          setOptimisticContent(prev => {
            const { [docId]: _, ...rest } = prev;
            return rest;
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
          filePath: selected
        });
        await invoke('mark_document_saved', {
          docId: activeDocument.id,
          timestamp: Date.now()
        });

        // Clear optimistic dirty state and content
        setOptimisticDirty(prev => {
          const next = new Set(prev);
          next.delete(activeDocument.id);
          return next;
        });
        setOptimisticContent(prev => {
          const { [activeDocument.id]: _, ...rest } = prev;
          return rest;
        });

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
        timestamp: Date.now()
      });

      // Clear optimistic dirty state and content
      setOptimisticDirty(prev => {
        const next = new Set(prev);
        next.delete(activeDocument.id);
        return next;
      });
      setOptimisticContent(prev => {
        const { [activeDocument.id]: _, ...rest } = prev;
        return rest;
      });
    } catch (error) {
      console.error('Error saving file:', error);
    }
  }, [activeDocument, handleSaveAs, optimisticContent]);

  // Handle content change
  const handleContentChange = useCallback(async (newContent: string) => {
    if (!activeDocumentId) {
      return;
    }

    // Optimistically mark as dirty and store content immediately
    setOptimisticDirty(prev => new Set(prev).add(activeDocumentId));
    setOptimisticContent(prev => ({ ...prev, [activeDocumentId]: newContent }));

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

  // Handle HTML export
  const handleExportHtml = useCallback(async () => {
    if (!activeDocument || exportInProgress) return;

    try {
      setExportInProgress(true);
      setExportProgress({ stage: 'Preparing export', percent: 10 });

      // Generate suggested filename
      const baseName = activeDocument.file_path
        ? activeDocument.file_path.split('/').pop()?.replace(/\.[^/.]+$/, '') || 'untitled'
        : 'untitled';
      const suggestedName = sanitizeFilename(baseName) + '.html';

      setExportProgress({ stage: 'Choosing location', percent: 20 });

      // Show save dialog
      const selected = await save({
        defaultPath: suggestedName,
        filters: [{
          name: 'HTML',
          extensions: ['html', 'htm']
        }]
      });

      if (!selected) {
        console.log('HTML export cancelled by user');
        setExportInProgress(false);
        return;
      }

      console.log('HTML export target path:', selected);

      setExportProgress({ stage: 'Loading theme CSS', percent: 30 });

      // Load theme CSS files from frontend (Vite serves them)
      const [baseCSS, defaultCSS, cobaltCSS, sageCSS] = await Promise.all([
        fetch('/themes/base.css').then(r => r.text()),
        fetch('/themes/default.css').then(r => r.text()),
        fetch('/themes/cobalt.css').then(r => r.text()),
        fetch('/themes/sage.css').then(r => r.text()),
      ]);

      console.log('Theme CSS loaded:', { base: baseCSS.length, default: defaultCSS.length, cobalt: cobaltCSS.length, sage: sageCSS.length });

      setExportProgress({ stage: 'Generating HTML', percent: 60 });

      // Use optimistic content if available, otherwise use document content
      const contentToExport = optimisticContent[activeDocument.id] ?? activeDocument.content;

      console.log('Calling export_html_command with theme:', markdownTheme);

      // Pass theme CSS to backend
      const themeMap: Record<string, string> = {
        base: baseCSS,
        default: defaultCSS,
        cobalt: cobaltCSS,
        sage: sageCSS,
      };

      // Generate HTML via backend
      const htmlContent = await invoke<string>('export_html_command', {
        content: contentToExport,
        theme: markdownTheme,
        title: baseName,
        themeCss: themeMap
      });

      console.log('HTML generated, length:', htmlContent.length);

      setExportProgress({ stage: 'Writing file', percent: 80 });

      // Write file
      console.log('Writing HTML file to:', selected);
      await writeTextFile(selected, htmlContent);

      setExportProgress({ stage: 'Complete', percent: 100 });

      console.log('HTML exported successfully to:', selected);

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
        ? activeDocument.file_path.split('/').pop()?.replace(/\.[^/.]+$/, '') || 'untitled'
        : 'untitled';
      const suggestedName = sanitizeFilename(baseName) + '.pdf';

      // Show save dialog
      const selected = await save({
        defaultPath: suggestedName,
        filters: [{
          name: 'PDF',
          extensions: ['pdf']
        }]
      });

      if (!selected) {
        setExportInProgress(false);
        return;
      }

      console.log('PDF export target path:', selected);

      setExportProgress({ stage: 'Loading theme CSS', percent: 15 });

      // Load all theme CSS files from frontend
      const [baseCSS, defaultCSS, cobaltCSS, sageCSS] = await Promise.all([
        fetch('/themes/base.css').then(r => r.text()),
        fetch('/themes/default.css').then(r => r.text()),
        fetch('/themes/cobalt.css').then(r => r.text()),
        fetch('/themes/sage.css').then(r => r.text()),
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
      });

      console.log('Generated pre-rendered HTML for PDF, length:', renderedHtml.length);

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

  const handleTabClose = useCallback(async (tabId: DocumentId) => {
    const doc = documents.find(d => d.id === tabId);
    if (doc?.has_unsaved_changes || optimisticDirty.has(tabId)) {
      if (!confirm('You have unsaved changes. Close anyway?')) {
        return;
      }
    }

    try {
      await invoke('close_document', { docId: tabId });
    } catch (error) {
      console.error('Error closing tab:', error);
    }
  }, [documents, optimisticDirty]);

  const handleTabReorder = useCallback(async (fromIndex: number, toIndex: number) => {
    try {
      await invoke('reorder_tabs', { fromIndex: fromIndex, toIndex: toIndex });
    } catch (error) {
      console.error('Error reordering tabs:', error);
    }
  }, []);

  const handleTabDetach = useCallback(async (tabId: DocumentId, x: number, y: number) => {
    try {
      // IMPORTANT: Capture window size FIRST, before any backend calls that might trigger state changes
      const currentWindow = getCurrentWindow();
      const windowSize = await currentWindow.innerSize();
      console.log(`[Detach] Captured window size BEFORE detach: ${windowSize.width}x${windowSize.height}`);

      // Find the document to get its title
      const doc = documents.find(d => d.id === tabId);
      if (!doc) {
        console.error('Document not found for detach:', tabId);
        return;
      }

      const title = doc.file_path
        ? (doc.file_path.split('/').pop() || doc.file_path.split('\\').pop() || 'Untitled')
        : 'Untitled';

      // Get the edit mode for this tab
      const tabEditMode = editModes[tabId] ?? false;
      console.log(`[Detach] Tab ${tabId} is in ${tabEditMode ? 'EDIT' : 'VIEW'} mode`);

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
        windowPrefs.autosize
      );

      console.log('Tab detached successfully:', tabId);
    } catch (error) {
      console.error('Error detaching tab:', error);
      console.error('Failed to detach tab:', error);
    }
  }, [documents, editModes, windowPrefs.autosize]);

  // Listen for export progress events
  useEffect(() => {
    const setupListeners = async () => {
      const listeners: Promise<UnlistenFn>[] = [
        listen<{ stage: string; percent: number }>('export://progress', ({ payload }) => {
          setExportProgress(payload);
        }),
        listen('export://complete', () => {
          setExportProgress({ stage: 'Complete', percent: 100 });
          console.log('Export completed successfully');
          setTimeout(() => setExportInProgress(false), 1000);
        }),
        listen<string>('export://error', ({ payload }) => {
          console.error('Export failed:', payload);
          setExportProgress({ stage: 'Failed', percent: 0 });
          setExportInProgress(false);
        }),
        listen('export://cancelled', () => {
          console.log('Export cancelled');
          setExportInProgress(false);
        }),
      ];

      const resolved = await Promise.all(listeners);
      return resolved;
    };

    let unlisteners: UnlistenFn[] = [];
    setupListeners().then(listeners => { unlisteners = listeners; });

    return () => {
      unlisteners.forEach(unlisten => unlisten());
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
    };
  }, [handleClose, handleNew, handleOpen, handleSave, handleSaveAs, handleToggleMode, openFile, handleExportHtml, handleExportPdf]);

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
      <div style={{ position: 'relative', flexShrink: 0, overflow: 'visible', zIndex: 10000 }}>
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
      </div>
      <div style={{ position: 'relative', flexShrink: 0, overflow: 'visible' }}>
        {activeDocument && (
          <PerTabToolbar
            editMode={editMode}
            autosize={windowPrefs.autosize}
            hasUnsavedChanges={hasUnsavedChanges}
            theme={markdownTheme}
            onSave={handleSave}
            onSaveAs={handleSaveAs}
            onExportHtml={handleExportHtml}
            onExportPdf={handleExportPdf}
            isDocumentOpen={isDocumentOpen}
            onToggleMode={handleToggleMode}
            onToggleAutosize={handleToggleAutosize}
            onThemeChange={setMarkdownTheme}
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
          />
        ) : (
          <Viewer content={activeDocument?.content || ''} theme={markdownTheme} />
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
