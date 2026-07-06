import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../platform', () => {
  return {
    invoke: vi.fn(),
    save: vi.fn(),
    message: vi.fn(),
  };
});

import { invoke, message, save } from '../../platform';
import { newFileFromClipboard } from '../newFileFromClipboard';
import { getRecentFiles } from '../recentFiles';

const invokeMock = invoke as unknown as ReturnType<typeof vi.fn>;
const saveMock = save as unknown as ReturnType<typeof vi.fn>;
const messageMock = message as unknown as ReturnType<typeof vi.fn>;

/** Route mock invoke calls by command name. */
function setupInvoke({ clipboard, label = 'main' }: { clipboard: string; label?: string }) {
  invokeMock.mockImplementation((cmd: string) => {
    switch (cmd) {
      case 'read_clipboard_text':
        return Promise.resolve(clipboard);
      case 'open_file_in_window':
        return Promise.resolve(label);
      default:
        return Promise.resolve(undefined);
    }
  });
}

describe('newFileFromClipboard', () => {
  beforeEach(() => {
    localStorage.clear();
    invokeMock.mockReset();
    saveMock.mockReset();
    messageMock.mockReset();
  });

  it('shows an info dialog and returns null when the clipboard is empty', async () => {
    setupInvoke({ clipboard: '' });
    await expect(newFileFromClipboard()).resolves.toBeNull();
    expect(messageMock).toHaveBeenCalledOnce();
    expect(saveMock).not.toHaveBeenCalled();
  });

  it('treats whitespace-only clipboard content as empty', async () => {
    setupInvoke({ clipboard: '  \n\t ' });
    await expect(newFileFromClipboard()).resolves.toBeNull();
    expect(messageMock).toHaveBeenCalledOnce();
    expect(saveMock).not.toHaveBeenCalled();
  });

  it('suggests a filename derived from the content in the save dialog', async () => {
    setupInvoke({ clipboard: '# Release Notes\n\nbody' });
    saveMock.mockResolvedValue(null);
    await newFileFromClipboard();
    expect(saveMock).toHaveBeenCalledWith(
      expect.objectContaining({ defaultPath: 'Release Notes.md' }),
    );
  });

  it('returns null without writing when the save dialog is cancelled', async () => {
    setupInvoke({ clipboard: '# Doc' });
    saveMock.mockResolvedValue(null);
    await expect(newFileFromClipboard()).resolves.toBeNull();
    expect(invokeMock).not.toHaveBeenCalledWith('write_text_file', expect.anything());
    expect(getRecentFiles()).toHaveLength(0);
  });

  it('writes the file, opens it, and adds it to recents on the happy path', async () => {
    const content = '# Hello World\n\nSome text.';
    setupInvoke({ clipboard: content, label: 'viewer-2' });
    saveMock.mockResolvedValue('/tmp/Hello World.md');

    await expect(newFileFromClipboard()).resolves.toEqual({
      label: 'viewer-2',
      path: '/tmp/Hello World.md',
    });

    expect(invokeMock).toHaveBeenCalledWith('write_text_file', {
      path: '/tmp/Hello World.md',
      contents: content,
    });
    expect(invokeMock).toHaveBeenCalledWith('open_file_in_window', {
      path: '/tmp/Hello World.md',
    });
    expect(getRecentFiles().map((e) => e.path)).toContain('/tmp/Hello World.md');
    expect(messageMock).not.toHaveBeenCalled();
  });
});
