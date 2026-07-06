/**
 * Sanitize a filename by removing invalid characters
 */
export function sanitizeFilename(name: string): string {
  // Remove invalid filename characters: < > : " / \ | ? * and control chars
  let sanitized = name.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_');

  // Trim dots and spaces from start/end
  sanitized = sanitized.replace(/^\.+|\.+$/g, '').trim();

  // Limit length to 200 chars
  if (sanitized.length > 200) {
    sanitized = sanitized.substring(0, 200);
  }

  // Fallback if empty
  return sanitized || 'untitled';
}

/** Strip inline markdown syntax from a single line, keeping the visible text. */
function stripMarkdownInline(line: string): string {
  return (
    line
      // Leading heading / blockquote / list / task markers
      .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/, '')
      // Images → alt text, links → link text
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      // Emphasis / code / strikethrough wrappers
      .replace(/(\*{1,3}|_{1,3}|~~|`+)([^*_~`]*)\1/g, '$2')
      // Trailing ATX heading closers (`## Title ##`)
      .replace(/\s+#+\s*$/, '')
      .trim()
  );
}

/**
 * Derive a save-dialog filename (including the `.md` extension) from markdown
 * content: the first ATX heading wins, else the first non-empty line, with
 * markdown syntax stripped and the result made filesystem-safe. Falls back to
 * `Pasted <date>.md` when the content yields nothing usable.
 */
export function suggestFilenameFromMarkdown(content: string, maxLength = 60): string {
  const lines = content.split(/\r?\n/);
  const nonEmpty = lines.map((l) => l.trim()).filter((l) => l.length > 0);

  // Prefer the first ATX heading within the leading lines of the document.
  const heading = nonEmpty.slice(0, 10).find((l) => /^#{1,6}\s+\S/.test(l));
  const candidate = heading ?? nonEmpty[0] ?? '';

  // Turn filesystem-invalid characters into spaces (reads better than the
  // underscores sanitizeFilename would substitute), then sanitise + collapse.
  let name = stripMarkdownInline(candidate).replace(/[<>:"/\\|?*\x00-\x1F]/g, ' ');
  name = sanitizeFilename(name).replace(/\s+/g, ' ').trim();
  if (name.length > maxLength) {
    name = name.slice(0, maxLength).trim();
  }
  // sanitizeFilename falls back to 'untitled' on empty input — treat that the
  // same as "nothing usable" and use a dated name instead.
  if (!name || name === 'untitled') {
    const date = new Date().toISOString().slice(0, 10);
    name = `Pasted ${date}`;
  }
  return `${name}.md`;
}

/**
 * Escape HTML entities in a string
 */
export function escapeHtml(text: string): string {
  const map: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;',
  };
  return text.replace(/[&<>"']/g, (m) => map[m]);
}
