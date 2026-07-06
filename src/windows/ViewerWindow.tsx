import { useCallback, useEffect, useState } from 'react';
import {
  getCurrentWindow,
  invoke,
  listen,
  open as openDialog,
  readTextFile,
  save,
  type UnlistenFn,
  writeTextFile,
} from '../platform';
import { Viewer } from '../components/Viewer';
import { Footer } from '../components/Footer';
import { Tooltip } from '../components/Tooltip';
import { ExportOverlay } from '../components/ExportOverlay';
import { useTheme } from '../hooks/useTheme';
import { useWindowResize } from '../hooks/useWindowResize';
import { usePreferences } from '../hooks/usePreferences';
import { sanitizeFilename } from '../utils/fileUtils';
import { openFileInWindow } from '../utils/openFileInWindow';
import { generatePdfHtml } from '../utils/pdfExport';
import type { ThemeName } from '../types';

interface ViewerWindowProps {
  initialPath: string;
  /**
   * Optional initial content. When provided, the viewer renders it immediately
   * without hitting the file system (used for bundled help content).
   */
  initialContent?: string;
  /** Window title to use; falls back to the basename of initialPath. */
  initialTitle?: string;
  /**
   * Called when the user triggers the help / user-guide affordance. Replaces
   * the current viewer subtree with the bundled user guide (the parent
   * `WindowRouter` owns this state transition).
   */
  onOpenUserGuide?: () => void;
}

function basename(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

/** Platform-appropriate label for the "reveal in file manager" affordance. */
const REVEAL_LABEL = /Mac/i.test(navigator.userAgent) ? 'Reveal in Finder' : 'Show in Folder';

export function ViewerWindow({
  initialPath,
  initialContent,
  initialTitle,
  onOpenUserGuide,
}: ViewerWindowProps) {
  const theme = useTheme();
  const { prefs, setPref } = usePreferences();

  const [content, setContent] = useState(initialContent ?? '');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [exportInProgress, setExportInProgress] = useState(false);
  const [exportProgress, setExportProgress] = useState({ stage: '', percent: 0 });

  // Bundled documents (the user guide) have inline content and no real path
  // on disk, so there is nothing to reveal in the file manager.
  const isVirtualDocument = initialContent !== undefined;

  const handleReveal = useCallback(async () => {
    if (isVirtualDocument) return;
    try {
      await invoke('reveal_in_dir', { path: initialPath });
    } catch (error) {
      console.error('Failed to reveal file:', error);
    }
  }, [initialPath, isVirtualDocument]);

  // Apply autosize via window resize hook.
  useWindowResize({
    autosize: prefs.autosize,
    onToggleAutosize: () => setPref('autosize', !prefs.autosize),
  });

  // Load content unless supplied by caller.
  useEffect(() => {
    if (initialContent !== undefined) {
      setContent(initialContent);
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const text = await readTextFile(initialPath);
        if (!cancelled) setContent(text);
      } catch (error) {
        console.error('Failed to read file:', error);
        if (!cancelled) setLoadError(error instanceof Error ? error.message : String(error));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [initialPath, initialContent]);

  // Set the window title.
  useEffect(() => {
    const title = initialTitle ?? basename(initialPath);
    void getCurrentWindow().setTitle(title);
  }, [initialPath, initialTitle]);

  // HTML export.
  const handleExportHtml = useCallback(async () => {
    if (exportInProgress) return;

    try {
      setExportInProgress(true);
      setExportProgress({ stage: 'Preparing export', percent: 10 });

      const baseName = basename(initialPath).replace(/\.[^/.]+$/, '') || 'untitled';
      const suggestedName = sanitizeFilename(baseName) + '.html';

      const selected = await save({
        defaultPath: suggestedName,
        filters: [{ name: 'HTML', extensions: ['html', 'htm'] }],
      });

      if (!selected) {
        setExportInProgress(false);
        return;
      }

      setExportProgress({ stage: 'Loading theme CSS', percent: 30 });

      const [baseCSS, defaultCSS, cobaltCSS, sageCSS, amberCSS, slateCSS] = await Promise.all([
        fetch('/themes/base.css').then((r) => r.text()),
        fetch('/themes/default.css').then((r) => r.text()),
        fetch('/themes/cobalt.css').then((r) => r.text()),
        fetch('/themes/sage.css').then((r) => r.text()),
        fetch('/themes/amber.css').then((r) => r.text()),
        fetch('/themes/slate.css').then((r) => r.text()),
      ]);

      setExportProgress({ stage: 'Generating HTML', percent: 60 });

      const themeMap: Record<string, string> = {
        base: baseCSS,
        default: defaultCSS,
        cobalt: cobaltCSS,
        sage: sageCSS,
        amber: amberCSS,
        slate: slateCSS,
      };

      const htmlContent = await invoke<string>('export_html_command', {
        content,
        theme: prefs.theme,
        title: baseName,
        themeCss: themeMap,
      });

      setExportProgress({ stage: 'Writing file', percent: 80 });
      await writeTextFile(selected, htmlContent);
      setExportProgress({ stage: 'Complete', percent: 100 });
    } catch (error) {
      console.error('HTML export failed:', error);
      setExportProgress({ stage: 'Failed', percent: 0 });
    } finally {
      setTimeout(() => setExportInProgress(false), 500);
    }
  }, [content, exportInProgress, initialPath, prefs.theme]);

  // PDF export.
  const handleExportPdf = useCallback(async () => {
    if (exportInProgress) return;

    try {
      setExportInProgress(true);
      setExportProgress({ stage: 'Preparing export', percent: 5 });

      const baseName = basename(initialPath).replace(/\.[^/.]+$/, '') || 'untitled';
      const suggestedName = sanitizeFilename(baseName) + '.pdf';

      const selected = await save({
        defaultPath: suggestedName,
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      });

      if (!selected) {
        setExportInProgress(false);
        return;
      }

      setExportProgress({ stage: 'Loading theme CSS', percent: 15 });

      const [baseCSS, defaultCSS, cobaltCSS, sageCSS, amberCSS, slateCSS] = await Promise.all([
        fetch('/themes/base.css').then((r) => r.text()),
        fetch('/themes/default.css').then((r) => r.text()),
        fetch('/themes/cobalt.css').then((r) => r.text()),
        fetch('/themes/sage.css').then((r) => r.text()),
        fetch('/themes/amber.css').then((r) => r.text()),
        fetch('/themes/slate.css').then((r) => r.text()),
      ]);

      setExportProgress({ stage: 'Rendering HTML', percent: 30 });

      const renderedHtml = await generatePdfHtml(content, prefs.theme, {
        base: baseCSS,
        default: defaultCSS,
        cobalt: cobaltCSS,
        sage: sageCSS,
        amber: amberCSS,
        slate: slateCSS,
      });

      setExportProgress({ stage: 'Generating PDF', percent: 50 });

      await invoke('export_pdf_command', {
        renderedHtml,
        outputPath: selected,
      });
    } catch (error) {
      console.error('PDF export failed:', error);
      setExportInProgress(false);
      setExportProgress({ stage: 'Failed', percent: 0 });
    }
  }, [content, exportInProgress, initialPath, prefs.theme]);

  const handleCancelExport = useCallback(async () => {
    try {
      await invoke('cancel_export');
    } catch (error) {
      console.error('Failed to cancel export:', error);
    }
  }, []);

  // Export progress event bridge.
  useEffect(() => {
    const unlisteners: UnlistenFn[] = [];
    let disposed = false;

    const setup = async () => {
      const listeners: Promise<UnlistenFn>[] = [
        listen<{ stage: string; percent: number }>('export://progress', ({ payload }) => {
          setExportProgress(payload);
        }),
        listen('export://complete', () => {
          setExportProgress({ stage: 'Complete', percent: 100 });
          setTimeout(() => setExportInProgress(false), 1000);
        }),
        listen<string>('export://error', ({ payload }) => {
          console.error('Export failed:', payload);
          setExportProgress({ stage: 'Failed', percent: 0 });
          setExportInProgress(false);
        }),
        listen('export://cancelled', () => {
          setExportInProgress(false);
        }),
      ];

      const resolved = await Promise.all(listeners);
      if (disposed) {
        resolved.forEach((fn) => fn());
        return;
      }
      unlisteners.push(...resolved);
    };

    void setup();
    return () => {
      disposed = true;
      unlisteners.forEach((fn) => fn());
    };
  }, []);

  // Menu event listeners (zoom, theme, sidebar, autosize, export, help).
  useEffect(() => {
    const unlisteners: UnlistenFn[] = [];
    let disposed = false;

    const setup = async () => {
      const listeners: Promise<UnlistenFn>[] = [
        listen('menu://view/zoom-in', () => {
          setPref('zoom', Math.min(3, Math.round((prefs.zoom + 0.1) * 10) / 10));
        }),
        listen('menu://view/zoom-out', () => {
          setPref('zoom', Math.max(0.5, Math.round((prefs.zoom - 0.1) * 10) / 10));
        }),
        listen('menu://view/zoom-reset', () => {
          setPref('zoom', 1);
        }),
        listen('menu://view/toggle-sidebar', () => {
          setPref('sidebarOpen', !prefs.sidebarOpen);
        }),
        listen('menu://view/toggle-autosize', () => {
          setPref('autosize', !prefs.autosize);
        }),
        listen<ThemeName>('menu://view/theme', ({ payload }) => {
          setPref('theme', payload);
        }),
        listen('menu://file/export-html', () => {
          void handleExportHtml();
        }),
        listen('menu://file/export-pdf', () => {
          void handleExportPdf();
        }),
        listen('menu://file/reveal', () => {
          void handleReveal();
        }),
        listen('menu://file/open', () => {
          void (async () => {
            try {
              const selected = await openDialog({
                filters: [{ name: 'Markdown', extensions: ['md', 'markdown', 'txt'] }],
              });
              const path = Array.isArray(selected) ? selected[0] : selected;
              if (path) {
                await openFileInWindow(path);
              }
            } catch (error) {
              console.error('Viewer: menu://file/open failed', error);
            }
          })();
        }),
      ];

      const resolved = await Promise.all(listeners);
      if (disposed) {
        resolved.forEach((fn) => fn());
        return;
      }
      unlisteners.push(...resolved);
    };

    void setup();
    return () => {
      disposed = true;
      unlisteners.forEach((fn) => fn());
    };
  }, [
    handleExportHtml,
    handleExportPdf,
    handleReveal,
    prefs.autosize,
    prefs.sidebarOpen,
    prefs.zoom,
    setPref,
  ]);

  // Simple Cmd/Ctrl+\ sidebar toggle shortcut.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        setPref('sidebarOpen', !prefs.sidebarOpen);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [prefs.sidebarOpen, setPref]);

  const zoomPercent = Math.round(prefs.zoom * 100);
  const zoomInDisabled = prefs.zoom >= 3;
  const zoomOutDisabled = prefs.zoom <= 0.5;

  const handleThemeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setPref('theme', e.target.value as ThemeName);
  };

  const handleExportChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const value = e.target.value;
    if (value === 'html') {
      void handleExportHtml();
    } else if (value === 'pdf') {
      void handleExportPdf();
    }
    e.target.value = '';
  };

  return (
    <div
      className="h-screen w-screen overflow-hidden"
      style={{ display: 'flex', flexDirection: 'column' }}
      data-theme={theme}
      data-testid="viewer-root"
    >
      <div className="tab-toolbar" data-testid="viewer-toolbar">
        <div className="toolbar-left">
          <div className="toolbar-group">
            <Tooltip content="Export">
              <select
                className="export-select"
                onChange={handleExportChange}
                value=""
                aria-label="Export"
                data-testid="viewer-export-menu"
              >
                <option value="" disabled>
                  Export
                </option>
                <option value="html">HTML</option>
                <option value="pdf">PDF</option>
              </select>
            </Tooltip>
          </div>
          {!isVirtualDocument && (
            <div className="toolbar-group">
              <Tooltip content={REVEAL_LABEL}>
                <button
                  type="button"
                  className="toolbar-button"
                  onClick={() => {
                    void handleReveal();
                  }}
                  aria-label={REVEAL_LABEL}
                  data-testid="viewer-reveal-button"
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                  </svg>
                </button>
              </Tooltip>
            </div>
          )}
        </div>
        <div className="toolbar-right">
          <div className="toolbar-group zoom-controls">
            <Tooltip content="Zoom Out (Cmd+-)">
              <button
                className="toolbar-button"
                onClick={() =>
                  setPref('zoom', Math.max(0.5, Math.round((prefs.zoom - 0.1) * 10) / 10))
                }
                disabled={zoomOutDisabled}
                aria-label="Zoom out"
                data-testid="viewer-zoom-out"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="M8 11h6" />
                  <path d="M21 21l-4.35-4.35" />
                </svg>
              </button>
            </Tooltip>
            <Tooltip content="Reset Zoom (Cmd+0)">
              <button
                className="toolbar-button zoom-display"
                onClick={() => setPref('zoom', 1)}
                aria-label={`Zoom: ${zoomPercent}%. Click to reset`}
                data-testid="viewer-zoom-reset"
              >
                <span data-testid="viewer-zoom-display">{zoomPercent}%</span>
              </button>
            </Tooltip>
            <Tooltip content="Zoom In (Cmd++)">
              <button
                className="toolbar-button"
                onClick={() =>
                  setPref('zoom', Math.min(3, Math.round((prefs.zoom + 0.1) * 10) / 10))
                }
                disabled={zoomInDisabled}
                aria-label="Zoom in"
                data-testid="viewer-zoom-in"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="M8 11h6" />
                  <path d="M11 8v6" />
                  <path d="M21 21l-4.35-4.35" />
                </svg>
              </button>
            </Tooltip>
          </div>
          <div className="toolbar-separator" />
          <div className="toolbar-group">
            <Tooltip content={prefs.autosize ? 'Auto-resize ON' : 'Auto-resize OFF'}>
              <button
                className={`toolbar-button ${prefs.autosize ? 'toolbar-button-active' : ''}`}
                onClick={() => setPref('autosize', !prefs.autosize)}
                aria-label="Toggle auto-resize"
                data-testid="viewer-autosize-toggle"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
                </svg>
              </button>
            </Tooltip>
            <Tooltip
              content={prefs.sidebarOpen ? 'Hide Outline (Cmd+\\)' : 'Show Outline (Cmd+\\)'}
            >
              <button
                className={`toolbar-button ${prefs.sidebarOpen ? 'toolbar-button-active' : ''}`}
                onClick={() => setPref('sidebarOpen', !prefs.sidebarOpen)}
                aria-label={prefs.sidebarOpen ? 'Hide outline sidebar' : 'Show outline sidebar'}
                data-testid="viewer-sidebar-toggle"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                  <line x1="9" y1="3" x2="9" y2="21" />
                </svg>
              </button>
            </Tooltip>
            <div className="toolbar-separator" />
            <Tooltip content="Theme">
              <select
                className="theme-select"
                value={prefs.theme}
                onChange={handleThemeChange}
                data-testid="viewer-theme-select"
              >
                <option value="default">Default</option>
                <option value="cobalt">Cobalt</option>
                <option value="sage">Sage</option>
                <option value="amber">Amber</option>
                <option value="slate">Slate</option>
              </select>
            </Tooltip>
            <div className="toolbar-separator" />
            <Tooltip content="User Guide">
              <button
                type="button"
                className="toolbar-button"
                onClick={() => {
                  onOpenUserGuide?.();
                }}
                aria-label="User guide"
                data-testid="viewer-help-button"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <circle cx="12" cy="12" r="10" />
                  <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                  <line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
              </button>
            </Tooltip>
          </div>
        </div>
      </div>

      <div
        style={{ flex: 1, overflow: 'hidden', fontSize: `${prefs.zoom}em` }}
        data-testid="viewer-content"
      >
        {loadError ? (
          <div className="viewer-load-error" role="alert">
            Failed to read file: {loadError}
          </div>
        ) : (
          <Viewer
            content={content}
            theme={prefs.theme}
            sidebarOpen={prefs.sidebarOpen}
            sidebarWidth={prefs.sidebarWidth}
            onSidebarResize={(width) => setPref('sidebarWidth', width)}
          />
        )}
      </div>

      <Footer content={content} />

      <ExportOverlay
        visible={exportInProgress}
        stage={exportProgress.stage}
        percent={exportProgress.percent}
        onCancel={() => {
          void handleCancelExport();
        }}
      />
    </div>
  );
}
