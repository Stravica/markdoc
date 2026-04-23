import { useMemo } from 'react';
import { Tooltip } from './Tooltip';

interface FooterProps {
  content: string;
  lastSavedAt: Date | null;
  isDocumentOpen: boolean;
}

export function Footer({ content, lastSavedAt, isDocumentOpen }: FooterProps) {
  const stats = useMemo(() => {
    const trimmedContent = content.trim();

    // Word count (split on whitespace and filter empty strings)
    const words =
      trimmedContent.length > 0
        ? trimmedContent.split(/\s+/).filter((word) => word.length > 0).length
        : 0;

    // Character count (including spaces)
    const characters = content.length;

    // Line count (if content is empty, 0 lines, otherwise count newlines + 1)
    const lines = content.length === 0 ? 0 : content.split('\n').length;

    // Reading time estimate (average 200 words per minute, 0 if no words)
    const readingMinutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / 200));

    return { words, characters, lines, readingMinutes };
  }, [content]);

  const formatLastSaved = (date: Date | null) => {
    if (!date) return 'Never saved';

    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffSeconds = Math.floor(diffMs / 1000);
    const diffMinutes = Math.floor(diffSeconds / 60);
    const diffHours = Math.floor(diffMinutes / 60);

    // If saved within the last minute, show "just now"
    if (diffSeconds < 60) {
      return 'Just now';
    }

    // If saved within the last hour, show minutes ago
    if (diffMinutes < 60) {
      return `${diffMinutes} min${diffMinutes === 1 ? '' : 's'} ago`;
    }

    // If saved within the last 24 hours, show hours ago
    if (diffHours < 24) {
      return `${diffHours} hour${diffHours === 1 ? '' : 's'} ago`;
    }

    // Otherwise show the date and time
    return date.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const formatFullDateTime = (date: Date | null) => {
    if (!date) return 'Never saved';

    return date.toLocaleString(undefined, {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  if (!isDocumentOpen) {
    return null;
  }

  return (
    <div className="footer">
      <div className="footer-left">
        <Tooltip content={formatFullDateTime(lastSavedAt)}>
          <span className="footer-item">Saved: {formatLastSaved(lastSavedAt)}</span>
        </Tooltip>
      </div>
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
