import { useEffect, useRef } from 'react';
import MarkdownIt from 'markdown-it';

interface ViewerProps {
  content: string;
}

const md = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: true,
  breaks: true,
});

export function Viewer({ content }: ViewerProps) {
  const viewerRef = useRef<HTMLDivElement>(null);
  const isWelcomeMessage = !content;

  useEffect(() => {
    if (viewerRef.current) {
      const rendered = md.render(content || '# Welcome to Markdown Viewer\n\nStart by opening a file or creating a new one.');
      viewerRef.current.innerHTML = rendered;
    }
  }, [content]);

  return (
    <div className="h-screen overflow-auto bg-white dark:bg-gray-900">
      <div className="max-w-4xl mx-auto px-8 py-12">
        <div
          ref={viewerRef}
          className={`markdown-body prose dark:prose-invert max-w-none ${isWelcomeMessage ? 'welcome-message' : ''}`}
        />
      </div>
    </div>
  );
}
