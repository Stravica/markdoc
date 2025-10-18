import { useEffect, useRef } from 'react';
import { EditorView, keymap, lineNumbers, highlightActiveLineGutter, highlightSpecialChars, drawSelection, highlightActiveLine } from '@codemirror/view';
import { EditorState } from '@codemirror/state';
import { markdown } from '@codemirror/lang-markdown';
import { oneDark } from '@codemirror/theme-one-dark';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { autocompletion, completionKeymap } from '@codemirror/autocomplete';
import { bracketMatching } from '@codemirror/language';
import { Viewer } from './Viewer';

interface EditorProps {
  content: string;
  onChange: (value: string) => void;
  theme: 'light' | 'dark';
}

export function Editor({ content, onChange, theme }: EditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const isInternalChangeRef = useRef(false);

  useEffect(() => {
    if (!editorRef.current || viewRef.current) return;

    const extensions = [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightSpecialChars(),
      history(),
      drawSelection(),
      highlightActiveLine(),
      bracketMatching(),
      autocompletion(),
      highlightSelectionMatches(),
      keymap.of([
        ...defaultKeymap,
        ...historyKeymap,
        ...searchKeymap,
        ...completionKeymap,
      ]),
      markdown(),
      EditorView.lineWrapping,
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          isInternalChangeRef.current = true;
          onChange(update.state.doc.toString());
        }
      }),
      ...(theme === 'dark' ? [oneDark] : []),
    ];

    const startState = EditorState.create({
      doc: content,
      extensions,
    });

    viewRef.current = new EditorView({
      state: startState,
      parent: editorRef.current,
    });

    return () => {
      if (viewRef.current) {
        viewRef.current.destroy();
        viewRef.current = null;
      }
    };
  }, []);

  // Update content when it changes externally
  useEffect(() => {
    // Skip update if the change came from the editor itself
    if (isInternalChangeRef.current) {
      isInternalChangeRef.current = false;
      return;
    }

    if (viewRef.current && content !== viewRef.current.state.doc.toString()) {
      viewRef.current.dispatch({
        changes: {
          from: 0,
          to: viewRef.current.state.doc.length,
          insert: content,
        },
      });
    }
  }, [content]);

  // Update theme
  useEffect(() => {
    if (viewRef.current) {
      const extensions = [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightSpecialChars(),
        history(),
        drawSelection(),
        highlightActiveLine(),
        bracketMatching(),
        autocompletion(),
        highlightSelectionMatches(),
        keymap.of([
          ...defaultKeymap,
          ...historyKeymap,
          ...searchKeymap,
          ...completionKeymap,
        ]),
        markdown(),
        EditorView.lineWrapping,
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            isInternalChangeRef.current = true;
            onChange(update.state.doc.toString());
          }
        }),
        ...(theme === 'dark' ? [oneDark] : []),
      ];

      const newState = EditorState.create({
        doc: viewRef.current.state.doc,
        extensions,
      });
      viewRef.current.setState(newState);
    }
  }, [theme]);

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
