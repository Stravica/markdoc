import { WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { DocumentId } from '../types';

/**
 * Creates a detached window for a given document
 */
export async function createDetachedWindow(
  docId: DocumentId,
  title: string,
  position: { x: number; y: number }
): Promise<WebviewWindow> {
  const windowLabel = `detached_${docId}`;

  // Create the WebviewWindow
  const window = new WebviewWindow(windowLabel, {
    url: `/detached.html?docId=${docId}`,
    title: title || 'Untitled',
    width: 1000,
    height: 800,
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
  clientY: number
): Promise<{ x: number; y: number }> {
  // In Tauri, we need to account for the window position
  // For now, use the client coordinates directly as Tauri will handle screen positioning
  // You may need to adjust this based on your needs
  return { x: clientX, y: clientY };
}
