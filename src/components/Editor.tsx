import { useEffect, useRef, useMemo } from 'react';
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
}

export function Editor({ content, onChange, theme }: EditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const updatingContentRef = useRef(false);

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
        onChangeRef.current(update.state.doc.toString());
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

  return (
    <div className="split-pane">
      <div className="editor-pane bg-white dark:bg-gray-900">
        <div ref={editorRef} className="h-full" />
      </div>
      <div className="preview-pane">
        <Viewer content={content} />
      </div>
    </div>
  );
}
