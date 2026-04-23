import { nanoid } from '../utils/nanoid';
import type { Document, DocumentId } from '../types';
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
  documents: [],
  activeIndex: null,
  detachedWindows: [],
  pendingOpenedFiles: [],
});

class MockBackend {
  state: BackendState = createInitialState();
  exportInFlight: ReturnType<typeof setTimeout> | null = null;
  exportCancelled = false;

  reset(): void {
    this.state = createInitialState();
  }

  emitRegistry(): void {
    eventBus.emit('registry://state', {
      documents: this.state.documents,
      active_index: this.state.activeIndex,
    });
  }

  emitDocument(docId: DocumentId): void {
    const doc = this.state.documents.find((d) => d.id === docId);
    if (doc) {
      eventBus.emit('document://updated', { docId, document: doc });
    }
  }

  getActiveDocument(): Document | null {
    if (this.state.activeIndex === null) return null;
    return this.state.documents[this.state.activeIndex] || null;
  }

  async invoke<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
    switch (cmd) {
      case 'get_active_document_id': {
        const doc = this.getActiveDocument();
        return (doc?.id ?? null) as T;
      }
      case 'get_document': {
        const docId = args.docId as string;
        const doc = this.state.documents.find((d) => d.id === docId);
        if (!doc) throw new Error(`Document not found: ${docId}`);
        return doc as unknown as T;
      }
      case 'get_all_documents': {
        return [...this.state.documents] as unknown as T;
      }
      case 'get_pending_opened_files': {
        return [...this.state.pendingOpenedFiles] as unknown as T;
      }
      case 'create_document': {
        const content = (args.content as string) ?? '';
        const filePath = (args.filePath as string | null) ?? null;
        const doc: Document = {
          id: nanoid(),
          content,
          file_path: filePath,
          has_unsaved_changes: !!filePath ? false : content.length > 0,
          last_saved_at: null,
        };
        this.state.documents.push(doc);
        this.state.activeIndex = this.state.documents.length - 1;
        this.emitRegistry();
        this.emitDocument(doc.id);
        return doc.id as unknown as T;
      }
      case 'mark_document_saved': {
        const docId = args.docId as string;
        const timestamp = (args.timestamp as number) ?? Date.now();
        const doc = this.state.documents.find((d) => d.id === docId);
        if (doc) {
          doc.has_unsaved_changes = false;
          doc.last_saved_at = timestamp;
          this.emitDocument(docId);
          this.emitRegistry();
        }
        return undefined as T;
      }
      case 'set_active_document': {
        const docId = args.docId as string;
        const index = this.state.documents.findIndex((d) => d.id === docId);
        if (index !== -1) {
          this.state.activeIndex = index;
          this.emitRegistry();
        }
        return undefined as T;
      }
      case 'close_document': {
        const docId = args.docId as string;
        const index = this.state.documents.findIndex((d) => d.id === docId);
        if (index !== -1) {
          this.state.documents.splice(index, 1);
          if (this.state.activeIndex !== null) {
            if (this.state.activeIndex >= this.state.documents.length) {
              this.state.activeIndex = this.state.documents.length - 1;
            }
          }
          this.emitRegistry();
        }
        return undefined as T;
      }
      case 'update_document_file_path': {
        const docId = args.docId as string;
        const filePath = args.filePath as string;
        const doc = this.state.documents.find((d) => d.id === docId);
        if (doc) {
          doc.file_path = filePath;
          this.emitDocument(docId);
          this.emitRegistry();
        }
        return undefined as T;
      }
      case 'update_document_content': {
        const docId = args.docId as string;
        const content = args.content as string;
        const doc = this.state.documents.find((d) => d.id === docId);
        if (doc) {
          doc.content = content;
          doc.has_unsaved_changes = true;
          this.emitDocument(docId);
          this.emitRegistry();
        }
        return undefined as T;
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
      case 'reorder_tabs': {
        const fromIndex = args.fromIndex as number;
        const toIndex = args.toIndex as number;
        const docs = this.state.documents;
        if (fromIndex >= 0 && fromIndex < docs.length && toIndex >= 0 && toIndex < docs.length) {
          const [moved] = docs.splice(fromIndex, 1);
          docs.splice(toIndex, 0, moved);
          if (this.state.activeIndex === fromIndex) {
            this.state.activeIndex = toIndex;
          }
          this.emitRegistry();
        }
        return undefined as T;
      }
      case 'detach_document': {
        const docId = args.docId as string;
        const windowLabel = (args.windowLabel as string) ?? `detached_${docId}`;
        const doc = this.state.documents.find((d) => d.id === docId);
        const title = doc?.file_path?.split(/[\\/]/).pop() ?? 'Untitled';
        const existing = this.state.detachedWindows.find((w) => w.label === windowLabel);
        if (!existing) {
          this.state.detachedWindows.push({
            label: windowLabel,
            documentId: docId,
            title,
          });
        }
        return undefined as T;
      }
      case 'reattach_document': {
        const docId = args.docId as string;
        this.state.detachedWindows = this.state.detachedWindows.filter(
          (w) => w.documentId !== docId,
        );
        this.emitRegistry();
        return undefined as T;
      }
      case 'get_detached_windows': {
        const entries: [string, string, string][] = this.state.detachedWindows.map((w) => [
          w.label,
          w.documentId,
          w.title,
        ]);
        return entries as unknown as T;
      }
      case 'update_recent_files_menu':
      case 'update_window_list_menu':
      case 'set_edit_menu_visible':
      case 'update_menu_state': {
        return undefined as T;
      }
      case 'is_menu_ready': {
        return true as unknown as T;
      }
      case 'get_app_version': {
        return {
          version: '0.1.4',
          build_hash: 'mock1234',
          full_version: '0.1.4 (mock)',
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
  // Expose minimal hooks for tests to trigger backend/menu events in web mode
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
