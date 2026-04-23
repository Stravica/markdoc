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
