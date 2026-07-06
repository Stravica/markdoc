import { open, save, ask, message } from '@tauri-apps/plugin-dialog';
import { writeTextFile } from '@tauri-apps/plugin-fs';
import { openUrl } from '@tauri-apps/plugin-opener';
import { getCurrentWindow, LogicalSize } from '@tauri-apps/api/window';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import type { PlatformBridge } from './types';

/**
 * Reads a text file via the Rust-side `read_file_as_text` command rather than
 * `@tauri-apps/plugin-fs`'s scope-enforced `readTextFile`. The plugin denies
 * paths outside capability globs (which we deliberately don't advertise for
 * every possible user directory) — this command delegates to
 * `std::fs::read_to_string` because the paths that reach it have already
 * been user-authorised via the Open dialog or an OS "Open With" flow.
 */
const readTextFile = (path: string): Promise<string> =>
  invoke<string>('read_file_as_text', { path });

export const tauriBridge: PlatformBridge = {
  platform: 'tauri',
  openDialog: open,
  saveDialog: save,
  askDialog: ask,
  messageDialog: async (text: string, options?: Record<string, unknown>) => {
    await message(text, options);
  },
  readTextFile,
  writeTextFile,
  invoke,
  listen,
  getCurrentWindow,
  createWebviewWindow: (label, options) => new WebviewWindow(label, options),
  openUrl,
  LogicalSize,
};

export type { UnlistenFn };
