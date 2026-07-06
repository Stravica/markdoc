import { webBridge } from './web';
import type { PlatformBridge, UnlistenFn } from './types';

const isWebTarget = import.meta.env.VITE_TARGET === 'web' || import.meta.env.MODE === 'web';

const bridge: PlatformBridge = isWebTarget ? webBridge : (await import('./tauri')).tauriBridge;

export const platform = bridge.platform;
export const open = bridge.openDialog;
export const save = bridge.saveDialog;
export const ask = bridge.askDialog;
export const message = bridge.messageDialog;
export const readTextFile = bridge.readTextFile;
export const writeTextFile = bridge.writeTextFile;
export const invoke = bridge.invoke;
export const listen = bridge.listen;
export const getCurrentWindow = bridge.getCurrentWindow;
export const createWebviewWindow = bridge.createWebviewWindow;
export const openUrl = bridge.openUrl;
export const LogicalSize = bridge.LogicalSize;

export type { UnlistenFn };
