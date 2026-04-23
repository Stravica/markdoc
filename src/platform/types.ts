import type { Document, DocumentId } from '../types';

export type UnlistenFn = () => void;

export interface LogicalSizeLike {
  width: number;
  height: number;
}

export interface WindowCloseRequestedEvent {
  preventDefault: () => void;
}

export interface AppWindow {
  label: string;
  innerSize: (...args: any[]) => Promise<LogicalSizeLike>;
  setSize: (size: any) => Promise<void>;
  setTitle: (title: string) => Promise<void>;
  isMaximized: () => Promise<boolean>;
  onResized: (handler: (...args: any[]) => void) => Promise<UnlistenFn>;
  onCloseRequested: (handler: (event: WindowCloseRequestedEvent) => void) => Promise<UnlistenFn>;
  destroy: () => Promise<void>;
}

export interface WebviewInstance {
  label: string;
  once: (event: string, handler: (payload?: unknown) => void) => void;
}

export interface PlatformBridge {
  platform: 'tauri' | 'web';
  openDialog: (options?: Record<string, unknown>) => Promise<string | string[] | null>;
  saveDialog: (options?: Record<string, unknown>) => Promise<string | null>;
  askDialog: (question: string, options?: Record<string, unknown>) => Promise<boolean>;
  readTextFile: (path: string) => Promise<string>;
  writeTextFile: (path: string, contents: string) => Promise<void>;
  invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
  listen: <T>(
    event: string,
    handler: (event: { event: string; payload: T }) => void,
  ) => Promise<UnlistenFn>;
  getCurrentWindow: () => AppWindow;
  createWebviewWindow: (label: string, options: Record<string, unknown>) => WebviewInstance;
  openUrl: (url: string) => Promise<void>;
  LogicalSize: new (width: number, height: number) => LogicalSizeLike;
}

export interface DetachedWindowInfo {
  label: string;
  documentId: DocumentId;
  title: string;
}

export interface BackendState {
  documents: Document[];
  activeIndex: number | null;
  detachedWindows: DetachedWindowInfo[];
  pendingOpenedFiles: string[];
}
