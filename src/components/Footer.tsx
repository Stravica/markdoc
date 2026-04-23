import { useMemo } from 'react';

interface FooterProps {
  content: string;
}

export function Footer({ content }: FooterProps) {
  const stats = useMemo(() => {
    const trimmedContent = content.trim();

    const words =
      trimmedContent.length > 0
        ? trimmedContent.split(/\s+/).filter((word) => word.length > 0).length
        : 0;

    const characters = content.length;
    const lines = content.length === 0 ? 0 : content.split('\n').length;
    const readingMinutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / 200));

    return { words, characters, lines, readingMinutes };
  }, [content]);

  // Hide the footer when there is no content to describe.
  if (content.length === 0) {
    return null;
  }

  return (
    <div className="footer" data-testid="viewer-footer">
      <div className="footer-right">
        <span className="footer-item">
          {stats.lines} {stats.lines === 1 ? 'line' : 'lines'}
        </span>
        <span className="footer-separator">|</span>
        <span className="footer-item">
          {stats.words} {stats.words === 1 ? 'word' : 'words'}
        </span>
        <span className="footer-separator">|</span>
        <span className="footer-item">
          {stats.characters} {stats.characters === 1 ? 'char' : 'chars'}
        </span>
        <span className="footer-separator">|</span>
        <span className="footer-item">{stats.readingMinutes} min read</span>
      </div>
    </div>
  );
}
