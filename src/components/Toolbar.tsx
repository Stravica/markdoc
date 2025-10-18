interface ToolbarProps {
  editMode: boolean;
  onToggleMode: () => void;
  disabled?: boolean;
}

export function Toolbar({ editMode, onToggleMode, disabled = false }: ToolbarProps) {
  return (
    <div className="toolbar">
      <div className="toolbar-left">
        <button
          className="toolbar-button"
          onClick={onToggleMode}
          disabled={disabled}
          title={editMode ? 'Switch to View Mode (Cmd+E)' : 'Switch to Edit Mode (Cmd+E)'}
          aria-label={editMode ? 'Switch to View Mode' : 'Switch to Edit Mode'}
        >
          {editMode ? (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          ) : (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
            </svg>
          )}
        </button>
      </div>
      <div className="toolbar-center">
        <span className="toolbar-mode-label">
          {editMode ? 'Edit Mode' : 'View Mode'}
        </span>
      </div>
      <div className="toolbar-right">
      </div>
    </div>
  );
}
