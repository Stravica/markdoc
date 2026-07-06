import { invoke, message, save } from '../platform';
import type { WindowLabel } from '../types';
import { suggestFilenameFromMarkdown } from './fileUtils';
import { openFileInWindow } from './openFileInWindow';

export interface NewFileFromClipboardResult {
  /** Window label that now hosts the file (routing decided by the backend). */
  label: WindowLabel;
  /** Path the user saved the clipboard content to. */
  path: string;
}

/**
 * "New from Clipboard" flow: read the OS clipboard, ask the user where to
 * save it (suggesting a filename derived from the content), write the file,
 * then route it through the standard `openFileInWindow` machinery so it opens
 * in a window and lands in recents.
 *
 * Returns null when there was nothing to do — empty/non-text clipboard or a
 * cancelled save dialog.
 */
export async function newFileFromClipboard(): Promise<NewFileFromClipboardResult | null> {
  const text = await invoke<string>('read_clipboard_text');
  if (!text.trim()) {
    await message("The clipboard doesn't contain any text.", {
      title: 'New from Clipboard',
      kind: 'info',
    });
    return null;
  }

  const target = await save({
    defaultPath: suggestFilenameFromMarkdown(text),
    filters: [{ name: 'Markdown', extensions: ['md', 'markdown'] }],
  });
  if (!target) return null;

  await invoke('write_text_file', { path: target, contents: text });
  const label = await openFileInWindow(target);
  return { label, path: target };
}
