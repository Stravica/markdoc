import { createWebviewWindow } from '../platform';

/**
 * Creates a new viewer window that loads the given file path.
 *
 * The window uses the single-page entry (`/index.html?path=<encoded>`); the
 * `WindowRouter` inside that page detects the `path` query param and renders
 * a `ViewerWindow` immediately.
 */
export async function createViewerWindow(
  label: string,
  path: string,
  options: {
    title?: string;
    position?: { x: number; y: number };
    size?: { width: number; height: number };
  } = {},
): Promise<ReturnType<typeof createWebviewWindow>> {
  const windowWidth = options.size?.width ?? 1000;
  const windowHeight = options.size?.height ?? 800;

  const url = `/index.html?path=${encodeURIComponent(path)}`;

  const window = createWebviewWindow(label, {
    url,
    title: options.title ?? 'MarkDoc',
    width: windowWidth,
    height: windowHeight,
    ...(options.position
      ? { x: options.position.x, y: options.position.y, center: false }
      : { center: true }),
    decorations: true,
    resizable: true,
  });

  await new Promise<void>((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      reject(new Error('Window creation timeout'));
    }, 5000);

    window.once('tauri://created', () => {
      clearTimeout(timeoutId);
      resolve();
    });

    window.once('tauri://error', (e) => {
      clearTimeout(timeoutId);
      reject(e);
    });
  });

  return window;
}
