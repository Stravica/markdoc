import { useEffect, useRef, useMemo, useState, useCallback } from 'react';
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLineGutter,
  highlightSpecialChars,
  drawSelection,
  highlightActiveLine,
  placeholder,
  rectangularSelection,
  crosshairCursor,
  dropCursor,
} from '@codemirror/view';
import { EditorState, Compartment } from '@codemirror/state';
import { markdown } from '@codemirror/lang-markdown';
import { oneDark } from '@codemirror/theme-one-dark';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import {
  autocompletion,
  completionKeymap,
  closeBrackets,
  closeBracketsKeymap,
} from '@codemirror/autocomplete';
import { bracketMatching, indentOnInput, indentUnit } from '@codemirror/language';
import { Viewer } from './Viewer';
import { DocumentSidebar } from './DocumentSidebar';
import { useSyncScrollSimple } from '../hooks/useSyncScrollSimple';
import { useZoom } from '../hooks/useZoom';
import { useDocumentOutline } from '../hooks/useDocumentOutline';

interface EditorProps {
  content: string;
  onChange: (value: string) => void;
  theme: 'light' | 'dark';
  markdownTheme: 'default' | 'cobalt' | 'sage' | 'amber' | 'slate';
  zoomLevel?: number;
  onZoomChange?: (zoom: number) => void;
  initialScrollPosition?: number | null;
  autoScrollEnabled?: boolean;
  sidebarOpen: boolean;
  sidebarWidth: number;
  onSidebarResize: (width: number) => void;
}

export function Editor({
  content,
  onChange,
  theme,
  markdownTheme,
  zoomLevel: externalZoomLevel,
  onZoomChange,
  initialScrollPosition,
  autoScrollEnabled = true,
  sidebarOpen,
  sidebarWidth,
  onSidebarResize,
}: EditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const updatingContentRef = useRef(false);
  const splitPaneRef = useRef<HTMLDivElement>(null);
  const previewPaneRef = useRef<HTMLDivElement>(null);
  const [splitPosition, setSplitPosition] = useState(50); // Percentage
  const [isDragging, setIsDragging] = useState(false);
  const [localContent, setLocalContent] = useState(content);
  const [renderedHtml, setRenderedHtml] = useState('');
  const [isDraggingSidebar, setIsDraggingSidebar] = useState(false);
  const [activeHeadingId, setActiveHeadingId] = useState<string | undefined>();

  // Extract headings from rendered HTML for sidebar
  const headings = useDocumentOutline(renderedHtml);

  // Create compartments for theme and zoom to enable dynamic reconfiguration
  const themeCompartment = useMemo(() => new Compartment(), []);
  const zoomCompartment = useMemo(() => new Compartment(), []);

  // Initialize zoom hook
  const { zoomLevel, setZoomLevel } = useZoom({
    initialZoom: externalZoomLevel || 1.0,
    onZoomChange,
  });

  // Stable onChange reference to avoid recreating extensions
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  // Initialize scroll sync hook (after refs are defined)
  const {
    editorScrollHandler,
    viewerScrollHandler,
    setContentRef,
    setScrollContainerRef,
    applyInitialEditorPosition,
  } = useSyncScrollSimple(
    () => viewRef.current, // Pass getter function instead of value
    content,
    { enabled: autoScrollEnabled },
  );

  // Store scroll handler in ref to avoid recreating extensions
  const scrollHandlerRef = useRef(editorScrollHandler);
  useEffect(() => {
    scrollHandlerRef.current = editorScrollHandler;
  }, [editorScrollHandler]);

  // Track if editor is initializing to prevent premature scroll sync
  const isInitializingRef = useRef(true);

  // Build extensions array (memoized to avoid recreating on every render)
  const baseExtensions = useMemo(
    () => [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightSpecialChars(),
      history(),
      drawSelection(),
      highlightActiveLine(),
      bracketMatching(),
      closeBrackets(),
      indentOnInput(),
      autocompletion(),
      highlightSelectionMatches(),
      rectangularSelection(),
      crosshairCursor(),
      dropCursor(),
      indentUnit.of('  '), // 2 spaces for indentation
      placeholder('Start typing your markdown...'),
      keymap.of([
        ...closeBracketsKeymap,
        ...defaultKeymap,
        ...historyKeymap,
        ...searchKeymap,
        ...completionKeymap,
        indentWithTab,
      ]),
      markdown(),
      EditorView.lineWrapping,
      EditorView.updateListener.of((update) => {
        // Handle content changes
        if (update.docChanged && !updatingContentRef.current) {
          const newContent = update.state.doc.toString();
          setLocalContent(newContent);
          onChangeRef.current(newContent);
        }

        // Handle scroll changes for synchronization (skip during initialization)
        if (!isInitializingRef.current && (update.geometryChanged || update.viewportChanged)) {
          scrollHandlerRef.current(update.view);
        }
      }),
      // eslint-disable-next-line react-hooks/exhaustive-deps
    ],
    [],
  );

  // Create zoom extension theme
  const createZoomExtension = useCallback((zoom: number) => {
    return EditorView.theme({
      '&': {
        fontSize: `${14 * zoom}px`,
      },
      '.cm-content': {
        fontSize: `${14 * zoom}px`,
      },
      '.cm-gutters': {
        fontSize: `${13 * zoom}px`,
      },
    });
  }, []);

  // Initialize editor
  useEffect(() => {
    if (!editorRef.current || viewRef.current) return;

    // Set initializing flag
    isInitializingRef.current = true;

    const startState = EditorState.create({
      doc: content,
      extensions: [
        ...baseExtensions,
        themeCompartment.of(theme === 'dark' ? oneDark : []),
        zoomCompartment.of(createZoomExtension(zoomLevel)),
      ],
    });

    viewRef.current = new EditorView({
      state: startState,
      parent: editorRef.current,
    });

    // Auto-focus the editor
    viewRef.current.focus();

    // Apply initial scroll position if provided
    if (initialScrollPosition !== null && initialScrollPosition !== undefined) {
      applyInitialEditorPosition(viewRef.current, initialScrollPosition);
    }

    // Add direct scroll listener to scrollDOM for immediate responsiveness
    const handleScroll = () => {
      if (viewRef.current && !isInitializingRef.current) {
        scrollHandlerRef.current(viewRef.current);
      }
    };
    viewRef.current.scrollDOM.addEventListener('scroll', handleScroll);

    // Clear initializing flag after a short delay to allow position to be applied
    setTimeout(() => {
      isInitializingRef.current = false;
    }, 500);

    return () => {
      if (viewRef.current) {
        viewRef.current.scrollDOM.removeEventListener('scroll', handleScroll);
        viewRef.current.destroy();
        viewRef.current = null;
      }
    };
  }, [
    baseExtensions,
    themeCompartment,
    zoomCompartment,
    zoomLevel,
    createZoomExtension,
    initialScrollPosition,
    applyInitialEditorPosition,
  ]);

  // Update zoom dynamically without losing state
  useEffect(() => {
    if (viewRef.current) {
      viewRef.current.dispatch({
        effects: zoomCompartment.reconfigure(createZoomExtension(zoomLevel)),
      });
    }
  }, [zoomLevel, zoomCompartment, createZoomExtension]);

  // Sync external zoom level changes
  useEffect(() => {
    if (externalZoomLevel !== undefined && externalZoomLevel !== zoomLevel) {
      setZoomLevel(externalZoomLevel);
    }
  }, [externalZoomLevel, zoomLevel, setZoomLevel]);

  // Update content when it changes externally (preserve cursor position)
  useEffect(() => {
    if (!viewRef.current) return;

    const currentContent = viewRef.current.state.doc.toString();

    // Only update if content actually differs (prevents cursor jumping from user typing)
    if (content !== currentContent) {
      const view = viewRef.current;
      const currentPos = view.state.selection.main.head;

      // Set flag to prevent onChange callback during this update
      updatingContentRef.current = true;

      // Update local state to match external prop
      setLocalContent(content);

      view.dispatch({
        changes: {
          from: 0,
          to: view.state.doc.length,
          insert: content,
        },
        // Restore cursor position, clamping to new document length
        selection: {
          anchor: Math.min(currentPos, content.length),
        },
      });

      // Reset flag after a brief delay to ensure the update completes
      setTimeout(() => {
        updatingContentRef.current = false;
      }, 0);
    }
  }, [content]);

  // Update theme dynamically without losing state
  useEffect(() => {
    if (viewRef.current) {
      viewRef.current.dispatch({
        effects: themeCompartment.reconfigure(theme === 'dark' ? oneDark : []),
      });
    }
  }, [theme, themeCompartment]);

  // Resizable splitter handlers
  const handleMouseDown = useCallback(() => {
    setIsDragging(true);
  }, []);

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!isDragging || !splitPaneRef.current) return;

      const container = splitPaneRef.current;
      const containerRect = container.getBoundingClientRect();
      const newPosition = ((e.clientX - containerRect.left) / containerRect.width) * 100;

      // Constrain between 20% and 80%
      const clampedPosition = Math.min(Math.max(newPosition, 20), 80);
      setSplitPosition(clampedPosition);
    },
    [isDragging],
  );

  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  // Attach global mouse event listeners for dragging
  useEffect(() => {
    if (isDragging) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';

      return () => {
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      };
    }
  }, [isDragging, handleMouseMove, handleMouseUp]);

  // Scroll editor to top callback for Viewer's scroll-to-top button
  const editorScrollToTop = useCallback(() => {
    if (viewRef.current) {
      viewRef.current.scrollDOM.scrollTo({
        top: 0,
        behavior: 'smooth',
      });
    }
  }, []);

  // Sidebar resize handlers
  const handleSidebarResizeStart = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      setIsDraggingSidebar(true);

      const startX = e.clientX;
      const startWidth = sidebarWidth;

      const handleMouseMove = (moveEvent: MouseEvent) => {
        const deltaX = moveEvent.clientX - startX;
        const newWidth = startWidth + deltaX;
        onSidebarResize(newWidth);
      };

      const handleMouseUp = () => {
        setIsDraggingSidebar(false);
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
      };

      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    },
    [sidebarWidth, onSidebarResize],
  );

  // Sidebar navigation handler
  const handleSidebarNavigate = useCallback((headingId: string) => {
    if (previewPaneRef.current) {
      const element = previewPaneRef.current.querySelector(`#${headingId}`);
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setActiveHeadingId(headingId);
      }
    }
  }, []);

  // Callback to receive rendered HTML from Viewer
  const handleRenderedHtml = useCallback((html: string) => {
    setRenderedHtml(html);
  }, []);

  return (
    <div
      className="editor-with-sidebar"
      style={{
        display: 'flex',
        height: '100%',
        overflow: 'hidden',
        userSelect: isDraggingSidebar ? 'none' : 'auto',
      }}
      data-testid="editor-screen"
    >
      {sidebarOpen && (
        <>
          <div
            className="sidebar-container"
            style={{
              width: `${sidebarWidth}px`,
              flexShrink: 0,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <DocumentSidebar
              headings={headings}
              onNavigate={handleSidebarNavigate}
              activeHeadingId={activeHeadingId}
            />
          </div>
          <div
            className={`sidebar-divider ${isDraggingSidebar ? 'dragging' : ''}`}
            onMouseDown={handleSidebarResizeStart}
            style={{
              width: '4px',
              cursor: 'col-resize',
              flexShrink: 0,
              position: 'relative',
            }}
          />
        </>
      )}
      <div
        ref={splitPaneRef}
        className="split-pane"
        style={{ flex: 1, display: 'flex', overflow: 'hidden' }}
      >
        <div
          className="editor-pane"
          style={
            {
              width: `${splitPosition}%`,
              '--editor-zoom': zoomLevel,
            } as React.CSSProperties
          }
          data-testid="editor-pane"
        >
          <div ref={editorRef} className="h-full" />
        </div>
        <div
          className="split-divider"
          onMouseDown={handleMouseDown}
          style={{ cursor: isDragging ? 'col-resize' : 'col-resize' }}
        />
        <div
          ref={previewPaneRef}
          className="preview-pane"
          style={
            {
              width: `${100 - splitPosition}%`,
              '--viewer-zoom': zoomLevel,
            } as React.CSSProperties
          }
          data-testid="preview-pane"
        >
          <Viewer
            content={localContent}
            theme={markdownTheme}
            contentRef={setContentRef}
            scrollContainerRef={setScrollContainerRef}
            onScroll={viewerScrollHandler}
            autoScrollEnabled={autoScrollEnabled}
            editorScrollToTop={editorScrollToTop}
            onRenderedHtml={handleRenderedHtml}
          />
        </div>
      </div>
    </div>
  );
}
