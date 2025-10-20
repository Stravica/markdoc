import { useEffect, useRef, useMemo, useState, useCallback } from 'react';
import { EditorView, keymap, lineNumbers, highlightActiveLineGutter, highlightSpecialChars, drawSelection, highlightActiveLine, placeholder, rectangularSelection, crosshairCursor, dropCursor } from '@codemirror/view';
import { EditorState, Compartment } from '@codemirror/state';
import { markdown } from '@codemirror/lang-markdown';
import { oneDark } from '@codemirror/theme-one-dark';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { bracketMatching, indentOnInput, indentUnit } from '@codemirror/language';
import { Viewer } from './Viewer';

interface EditorProps {
  content: string;
  onChange: (value: string) => void;
  theme: 'light' | 'dark';
  markdownTheme: 'default' | 'cobalt' | 'sage';
}

export function Editor({ content, onChange, theme, markdownTheme }: EditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const updatingContentRef = useRef(false);
  const splitPaneRef = useRef<HTMLDivElement>(null);
  const [splitPosition, setSplitPosition] = useState(50); // Percentage
  const [isDragging, setIsDragging] = useState(false);
  const [localContent, setLocalContent] = useState(content);

  // Create a compartment for theme to enable dynamic reconfiguration
  const themeCompartment = useMemo(() => new Compartment(), []);

  // Stable onChange reference to avoid recreating extensions
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  // Build extensions array (memoized to avoid recreating on every render)
  const baseExtensions = useMemo(() => [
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
    ]),
    markdown(),
    EditorView.lineWrapping,
    EditorView.updateListener.of((update) => {
      if (update.docChanged && !updatingContentRef.current) {
        const newContent = update.state.doc.toString();
        setLocalContent(newContent);
        onChangeRef.current(newContent);
      }
    }),
  ], []);

  // Initialize editor
  useEffect(() => {
    if (!editorRef.current || viewRef.current) return;

    const startState = EditorState.create({
      doc: content,
      extensions: [
        ...baseExtensions,
        themeCompartment.of(theme === 'dark' ? oneDark : []),
      ],
    });

    viewRef.current = new EditorView({
      state: startState,
      parent: editorRef.current,
    });

    // Auto-focus the editor
    viewRef.current.focus();

    return () => {
      if (viewRef.current) {
        viewRef.current.destroy();
        viewRef.current = null;
      }
    };
  }, [baseExtensions, themeCompartment]);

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

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!isDragging || !splitPaneRef.current) return;

    const container = splitPaneRef.current;
    const containerRect = container.getBoundingClientRect();
    const newPosition = ((e.clientX - containerRect.left) / containerRect.width) * 100;

    // Constrain between 20% and 80%
    const clampedPosition = Math.min(Math.max(newPosition, 20), 80);
    setSplitPosition(clampedPosition);
  }, [isDragging]);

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

  return (
    <div ref={splitPaneRef} className="split-pane">
      <div className="editor-pane" style={{ width: `${splitPosition}%` }}>
        <div ref={editorRef} className="h-full" />
      </div>
      <div
        className="split-divider"
        onMouseDown={handleMouseDown}
        style={{ cursor: isDragging ? 'col-resize' : 'col-resize' }}
      />
      <div className="preview-pane" style={{ width: `${100 - splitPosition}%` }}>
        <Viewer content={localContent} theme={markdownTheme} />
      </div>
    </div>
  );
}
