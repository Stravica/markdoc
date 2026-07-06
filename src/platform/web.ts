import type { OpenFileWindow } from '../types';
import SAMPLE_ONE from '../fixtures/sample-one.md?raw';
import SAMPLE_TWO from '../fixtures/sample-two.md?raw';
import type {
  AppWindow,
  BackendState,
  LogicalSizeLike,
  PlatformBridge,
  UnlistenFn,
  WebviewInstance,
  WindowCloseRequestedEvent,
} from './types';

type EventHandler<T> = (event: { event: string; payload: T }) => void;

class MockLogicalSize implements LogicalSizeLike {
  width: number;
  height: number;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }
}

class MockWindow implements AppWindow {
  label: string;
  #size: LogicalSizeLike;
  #closeHandlers = new Set<(event: WindowCloseRequestedEvent) => void>();
  #resizeHandlers = new Set<() => void>();

  constructor(label: string, size: LogicalSizeLike) {
    this.label = label;
    this.#size = size;
  }

  async innerSize(): Promise<LogicalSizeLike> {
    return { ...this.#size };
  }

  async setSize(size: any): Promise<void> {
    this.#size = { ...size };
    this.#resizeHandlers.forEach((handler) => handler());
  }

  async setTitle(): Promise<void> {
    // no-op in web mode
  }

  async isMaximized(): Promise<boolean> {
    return false;
  }

  async onResized(handler: () => void): Promise<UnlistenFn> {
    this.#resizeHandlers.add(handler);
    return () => {
      this.#resizeHandlers.delete(handler);
    };
  }

  async onCloseRequested(handler: (event: WindowCloseRequestedEvent) => void): Promise<UnlistenFn> {
    this.#closeHandlers.add(handler);
    return () => {
      this.#closeHandlers.delete(handler);
    };
  }

  async destroy(): Promise<void> {
    // no-op in web mode
  }

  // Allow tests to trigger close manually
  triggerClose(): void {
    const event = { preventDefault() {} };
    this.#closeHandlers.forEach((handler) => handler(event));
  }
}

class MockWebviewWindow implements WebviewInstance {
  label: string;
  #events = new Map<string, Set<(payload?: unknown) => void>>();

  constructor(label: string) {
    this.label = label;
    // Emit created after a tick to simulate Tauri behavior
    setTimeout(() => this.emit('tauri://created'), 0);
  }

  once(event: string, handler: (payload?: unknown) => void): void {
    if (!this.#events.has(event)) {
      this.#events.set(event, new Set());
    }
    const wrapper = (payload?: unknown) => {
      handler(payload);
      this.#events.get(event)?.delete(wrapper);
    };
    this.#events.get(event)?.add(wrapper);
  }

  emit(event: string, payload?: unknown): void {
    this.#events.get(event)?.forEach((handler) => handler(payload));
  }
}

class EventBus {
  #listeners = new Map<string, Set<EventHandler<unknown>>>();

  async listen<T>(event: string, handler: EventHandler<T>): Promise<UnlistenFn> {
    if (!this.#listeners.has(event)) {
      this.#listeners.set(event, new Set());
    }
    const entry = this.#listeners.get(event)!;
    entry.add(handler as EventHandler<unknown>);

    // Immediate readiness for menu in web mode
    if (event === 'menu://ready') {
      setTimeout(() => handler({ event, payload: undefined as T }), 0);
    }

    return () => {
      entry.delete(handler as EventHandler<unknown>);
    };
  }

  emit<T>(event: string, payload: T): void {
    this.#listeners.get(event)?.forEach((handler) => {
      handler({ event, payload });
    });
  }
}

const eventBus = new EventBus();

const mockFiles = new Map<string, string>([
  ['/virtual/sample-one.md', SAMPLE_ONE],
  ['/virtual/sample-two.md', SAMPLE_TWO],
]);

const createInitialState = (): BackendState => ({
  openWindows: [],
  pendingOpenedFiles: [],
  nextViewerIndex: 1,
});

function basename(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

class MockBackend {
  state: BackendState = createInitialState();
  exportInFlight: ReturnType<typeof setTimeout> | null = null;
  exportCancelled = false;
  /** Seedable clipboard content for `read_clipboard_text`. */
  clipboardText = '';
  /**
   * History of invoke calls (command + args). Intended for e2e / Playwright
   * assertions that need to verify a backend call took place with the right
   * arguments. Cleared via `reset()`.
   */
  calls: Array<{ cmd: string; args: Record<string, unknown> }> = [];

  reset(): void {
    this.state = createInitialState();
    this.calls = [];
    this.clipboardText = '';
  }

  /**
   * Central mock for `open_file_in_window(path)`.
   * Routing:
   *   - If path is already open, return that existing window label (focus it).
   *   - Else if `main` window is empty (no mapping yet), claim the `main` label.
   *   - Else allocate a new `viewer-<N>` label.
   */
  openFileInWindow(path: string): string {
    const existing = this.state.openWindows.find((w) => w.path === path);
    if (existing) {
      eventBus.emit('window://focus', { label: existing.label });
      return existing.label;
    }

    const mainTaken = this.state.openWindows.some((w) => w.label === 'main');
    let label: string;
    if (!mainTaken) {
      label = 'main';
    } else {
      label = `viewer-${this.state.nextViewerIndex++}`;
    }

    const win: OpenFileWindow = {
      label,
      path,
      title: basename(path),
    };
    this.state.openWindows.push(win);
    return label;
  }

  listOpenFileWindows(): OpenFileWindow[] {
    return [...this.state.openWindows];
  }

  async invoke<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
    this.calls.push({ cmd, args });
    switch (cmd) {
      case 'open_file_in_window': {
        const path = args.path as string;
        if (!path || typeof path !== 'string') {
          throw new Error('open_file_in_window requires `path` argument');
        }
        return this.openFileInWindow(path) as unknown as T;
      }
      case 'list_open_file_windows': {
        return this.listOpenFileWindows() as unknown as T;
      }
      case 'close_file_window': {
        const label = args.label as string;
        this.state.openWindows = this.state.openWindows.filter((w) => w.label !== label);
        return undefined as T;
      }
      case 'get_pending_opened_files': {
        return [...this.state.pendingOpenedFiles] as unknown as T;
      }
      case 'get_file_modified_time': {
        return Date.now() as unknown as T;
      }
      case 'export_html_command': {
        const content = args.content as string;
        const title = (args.title as string) ?? 'document';
        const html = `<html><head><title>${title}</title></head><body><pre>${content}</pre></body></html>`;
        return html as unknown as T;
      }
      case 'export_pdf_command': {
        this.simulateExportProgress();
        return undefined as T;
      }
      case 'cancel_export': {
        this.exportCancelled = true;
        if (this.exportInFlight) {
          clearTimeout(this.exportInFlight);
          this.exportInFlight = null;
        }
        eventBus.emit('export://cancelled', undefined);
        return undefined as T;
      }
      case 'read_clipboard_text': {
        return this.clipboardText as unknown as T;
      }
      case 'write_text_file': {
        const path = args.path as string;
        const contents = args.contents as string;
        mockFiles.set(path, contents);
        return undefined as T;
      }
      case 'reveal_in_dir': {
        // No file manager in web mode — the call is recorded in `this.calls`
        // so tests can assert it was issued with the right path.
        return undefined as T;
      }
      case 'is_menu_ready': {
        return true as unknown as T;
      }
      case 'refresh_menus': {
        // No-op in web mode — native menu doesn't exist. The call is recorded
        // in `this.calls` so tests can assert the frontend pushed an update.
        return undefined as T;
      }
      case 'get_app_version': {
        return {
          version: '0.1.5',
          build_hash: 'mock1234',
          full_version: '0.1.5 (mock)',
        } as unknown as T;
      }
      default: {
        throw new Error(`Unhandled mock invoke command: ${cmd}`);
      }
    }
  }

  simulateExportProgress(): void {
    this.exportCancelled = false;
    const steps = [
      { stage: 'Generating PDF', percent: 30 },
      { stage: 'Writing PDF', percent: 70 },
      { stage: 'Complete', percent: 100 },
    ];

    const runStep = (index: number) => {
      if (this.exportCancelled) {
        eventBus.emit('export://cancelled', undefined);
        return;
      }
      const step = steps[index];
      eventBus.emit('export://progress', step);
      if (index === steps.length - 1) {
        eventBus.emit('export://complete', undefined);
        return;
      }
      this.exportInFlight = setTimeout(() => runStep(index + 1), 150);
    };

    this.exportInFlight = setTimeout(() => runStep(0), 100);
  }
}

const backend = new MockBackend();
const mainWindow = new MockWindow('main', { width: 1200, height: 800 });

if (typeof window !== 'undefined') {
  // Expose minimal hooks for tests to trigger backend/menu events in web mode.
  (
    window as unknown as { __MARKDOC_MOCK__?: { emit: typeof eventBus.emit; backend: MockBackend } }
  ).__MARKDOC_MOCK__ = {
    emit: eventBus.emit.bind(eventBus),
    backend,
  };
}

export const webBridge: PlatformBridge = {
  platform: 'web',
  openDialog: async (options?: Record<string, unknown>) => {
    const paths = Array.from(mockFiles.keys());
    if (options && (options as { multiple?: boolean }).multiple) {
      return paths;
    }
    return paths[0] ?? null;
  },
  saveDialog: async (options?: Record<string, unknown>) => {
    const defaultPath = (options as { defaultPath?: string })?.defaultPath;
    const path = defaultPath ? `/virtual/${defaultPath}` : '/virtual/untitled.md';
    return path;
  },
  askDialog: async () => true,
  messageDialog: async (message: string, options?: Record<string, unknown>) => {
    // Recorded alongside invoke history so tests can assert the notice fired.
    backend.calls.push({ cmd: 'message_dialog', args: { message, ...options } });
  },
  readTextFile: async (path: string) => {
    if (!mockFiles.has(path)) {
      mockFiles.set(path, '');
    }
    return mockFiles.get(path) as string;
  },
  writeTextFile: async (path: string, contents: string) => {
    mockFiles.set(path, contents);
  },
  invoke: (cmd, args) => backend.invoke(cmd, args),
  listen: (event, handler) => eventBus.listen(event, handler),
  getCurrentWindow: () => mainWindow,
  createWebviewWindow: (label) => new MockWebviewWindow(label),
  openUrl: async () => undefined,
  LogicalSize: MockLogicalSize,
};

export type { UnlistenFn } from './types';
