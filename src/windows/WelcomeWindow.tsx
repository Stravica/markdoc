import { useCallback, useEffect, useState } from 'react';
import { invoke, listen, open, openUrl, type UnlistenFn } from '../platform';
import type { RecentFileEntry } from '../types';
import { clearRecentFiles, getRecentFiles, removeRecentFile } from '../utils/recentFiles';

interface WelcomeWindowProps {
  onOpenFile: (path: string) => Promise<void> | void;
  onOpenUserGuide: () => void;
  onNewFromClipboard: () => Promise<void> | void;
}

interface VersionInfo {
  version: string;
  build_hash: string;
  full_version: string;
}

function dirname(path: string): string {
  const idx = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return idx > 0 ? path.slice(0, idx) : path;
}

/**
 * Display-only path formatter. Strips the leading slash (keeps visual clean
 * under RTL start-truncation — a leading `/` is reordered to the end as a
 * neutral bidi char) and collapses the current user's home dir to `~`.
 */
function displayPath(path: string): string {
  const dir = dirname(path);
  // Collapse /Users/<whoever>/ prefix (macOS/Linux) to ~/ — a common idiom
  // that also sidesteps the leading-slash RTL artifact.
  const homeMatch = /^\/(Users|home)\/[^/]+(\/|$)/.exec(dir);
  if (homeMatch) {
    const rest = dir.slice(homeMatch[0].length);
    return rest ? `~/${rest}` : '~';
  }
  return dir.replace(/^\//, '');
}

function formatOpenedAt(ts: number): string {
  if (!ts) return '';
  const date = new Date(ts);
  const now = Date.now();
  const diffMs = now - ts;
  const diffMinutes = Math.floor(diffMs / 60_000);
  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return `${diffMinutes} min${diffMinutes === 1 ? '' : 's'} ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} hour${diffHours === 1 ? '' : 's'} ago`;
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function WelcomeWindow({
  onOpenFile,
  onOpenUserGuide,
  onNewFromClipboard,
}: WelcomeWindowProps) {
  const [recents, setRecents] = useState<RecentFileEntry[]>(() => getRecentFiles());
  const [version, setVersion] = useState<VersionInfo | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const info = await invoke<VersionInfo>('get_app_version');
        if (!cancelled) setVersion(info);
      } catch (error) {
        console.warn('Could not fetch app version:', error);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshRecents = useCallback(() => {
    setRecents(getRecentFiles());
  }, []);

  const handleOpen = useCallback(async () => {
    try {
      const selected = await open({
        filters: [{ name: 'Markdown', extensions: ['md', 'markdown', 'txt'] }],
      });
      const path = Array.isArray(selected) ? selected[0] : selected;
      if (path) {
        await onOpenFile(path);
        refreshRecents();
      }
    } catch (error) {
      console.error('Welcome: failed to open file:', error);
    }
  }, [onOpenFile, refreshRecents]);

  const handleRecentClick = useCallback(
    async (path: string) => {
      try {
        await onOpenFile(path);
        refreshRecents();
      } catch (error) {
        console.error('Welcome: failed to open recent file:', error);
      }
    },
    [onOpenFile, refreshRecents],
  );

  const handleRemoveRecent = useCallback((path: string) => {
    const next = removeRecentFile(path);
    setRecents(next);
  }, []);

  const handleClearRecents = useCallback(() => {
    clearRecentFiles();
    setRecents([]);
  }, []);

  const handleUserGuide = useCallback(() => {
    onOpenUserGuide();
  }, [onOpenUserGuide]);

  const handleNewFromClipboard = useCallback(async () => {
    try {
      await onNewFromClipboard();
      refreshRecents();
    } catch (error) {
      console.error('Welcome: failed to create file from clipboard:', error);
    }
  }, [onNewFromClipboard, refreshRecents]);

  // Respond to File > Open (Cmd+O) native menu event when the Welcome window
  // is the focused window. Reuses the same dialog-driven code path as the
  // in-window Open button.
  useEffect(() => {
    let disposed = false;
    let unlisten: UnlistenFn | null = null;

    const setup = async () => {
      unlisten = await listen('menu://file/open', () => {
        void handleOpen();
      });
      if (disposed && unlisten) {
        unlisten();
        unlisten = null;
      }
    };

    void setup();
    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, [handleOpen]);

  return (
    <div className="welcome-root" data-testid="welcome-root">
      <header className="welcome-header">
        <h1 className="welcome-title">MarkDoc</h1>
        <p className="welcome-subtitle">
          A simple markdown viewer by{' '}
          <a
            href="https://stravica.ai"
            className="welcome-subtitle-link"
            data-testid="welcome-stravica-link"
            onClick={(e) => {
              // Route through the opener plugin so the URL opens in the
              // system browser instead of navigating the webview.
              e.preventDefault();
              void openUrl('https://stravica.ai');
            }}
          >
            Stravica
          </a>
        </p>
        {version && (
          <p className="welcome-version" data-testid="welcome-version">
            {version.full_version}
          </p>
        )}
      </header>

      <div className="welcome-actions">
        <button
          type="button"
          className="welcome-open-button"
          onClick={() => {
            void handleOpen();
          }}
          data-testid="welcome-open-button"
        >
          Open File...
        </button>
        <button
          type="button"
          className="welcome-help-button"
          onClick={() => {
            void handleNewFromClipboard();
          }}
          data-testid="welcome-new-from-clipboard"
        >
          New from Clipboard
        </button>
        <button
          type="button"
          className="welcome-help-button"
          onClick={handleUserGuide}
          data-testid="welcome-help-button"
        >
          User Guide
        </button>
      </div>

      <section className="welcome-recents" data-testid="welcome-recents">
        <div className="welcome-recents-header">
          <h2>Recent Files</h2>
          {recents.length > 0 && (
            <button
              type="button"
              className="welcome-clear-recents"
              onClick={handleClearRecents}
              data-testid="welcome-clear-recents"
            >
              Clear all
            </button>
          )}
        </div>

        {recents.length === 0 ? (
          <div className="welcome-empty-state" data-testid="welcome-empty-state">
            No recent files yet — Open one to get started.
          </div>
        ) : (
          <ul className="welcome-recents-list">
            {recents.map((entry) => (
              <li
                key={entry.path}
                className="welcome-recent-item"
                data-testid="welcome-recent-item"
                data-path={entry.path}
              >
                <button
                  type="button"
                  className="welcome-recent-open"
                  onClick={() => {
                    void handleRecentClick(entry.path);
                  }}
                >
                  <span className="welcome-recent-title">{entry.title}</span>
                  <span className="welcome-recent-path" title={entry.path}>
                    {displayPath(entry.path)}
                  </span>
                  {entry.openedAt > 0 && (
                    <span className="welcome-recent-time">{formatOpenedAt(entry.openedAt)}</span>
                  )}
                </button>
                <button
                  type="button"
                  className="welcome-recent-remove"
                  onClick={() => handleRemoveRecent(entry.path)}
                  aria-label={`Remove ${entry.title} from recent files`}
                  data-testid="welcome-recent-remove"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
