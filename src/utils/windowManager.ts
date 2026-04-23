import { DocumentId } from '../types';
import { createWebviewWindow } from '../platform';

/**
 * Creates a detached window for a given document
 */
export async function createDetachedWindow(
  docId: DocumentId,
  title: string,
  position: { x: number; y: number },
  editMode: boolean = false,
  size?: { width: number; height: number },
  autosize: boolean = false,
): Promise<ReturnType<typeof createWebviewWindow>> {
  const windowLabel = `detached_${docId}`;

  // Use provided size or default to 1000x800
  const windowWidth = size?.width ?? 1000;
  const windowHeight = size?.height ?? 800;

  // Create the WebviewWindow with editMode and autosize in query params
  const window = createWebviewWindow(windowLabel, {
    url: `/detached.html?docId=${docId}&editMode=${editMode}&autosize=${autosize}`,
    title: title || 'Untitled',
    width: windowWidth,
    height: windowHeight,
    x: position.x,
    y: position.y,
    decorations: true,
    resizable: true,
    center: false,
  });

  // Wait for window creation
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

/**
 * Gets screen coordinates from a mouse event
 * Converts client coordinates to screen coordinates for window positioning
 */
export async function getScreenCoordinates(
  clientX: number,
  clientY: number,
): Promise<{ x: number; y: number }> {
  // In Tauri, we need to account for the window position
  // For now, use the client coordinates directly as Tauri will handle screen positioning
  // You may need to adjust this based on your needs
  return { x: clientX, y: clientY };
}
