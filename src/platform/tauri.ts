import { open, save, ask } from '@tauri-apps/plugin-dialog';
import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { openUrl } from '@tauri-apps/plugin-opener';
import { getCurrentWindow, LogicalSize } from '@tauri-apps/api/window';
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import type { PlatformBridge } from './types';

export const tauriBridge: PlatformBridge = {
  platform: 'tauri',
  openDialog: open,
  saveDialog: save,
  askDialog: ask,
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
