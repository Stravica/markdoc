import { Tooltip } from './Tooltip';

interface ToolbarProps {
  onNew: () => void;
  onOpen: () => void;
}

export function Toolbar({
  onNew,
  onOpen,
}: ToolbarProps) {
  return (
    <div className="toolbar global-toolbar">
      <div className="toolbar-left">
        <div className="toolbar-group">
          <Tooltip content="New (Cmd+N)">
            <button
              className="toolbar-button"
              onClick={onNew}
              aria-label="New file"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="12" y1="11" x2="12" y2="17" />
                <line x1="9" y1="14" x2="15" y2="14" />
              </svg>
            </button>
          </Tooltip>
          <Tooltip content="Open (Cmd+O)">
            <button
              className="toolbar-button"
              onClick={onOpen}
              aria-label="Open file"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M3 7v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-6l-2-2H5a2 2 0 0 0-2 2z" />
              </svg>
            </button>
          </Tooltip>
        </div>
      </div>
    </div>
  );
}
