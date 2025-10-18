interface ToolbarProps {
  editMode: boolean;
  hasUnsavedChanges: boolean;
  onToggleMode: () => void;
  onNew: () => void;
  onOpen: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onClose: () => void;
  closeDisabled: boolean;
  saveDisabled: boolean;
  saveAsDisabled: boolean;
  modeToggleDisabled: boolean;
}

export function Toolbar({
  editMode,
  hasUnsavedChanges,
  onToggleMode,
  onNew,
  onOpen,
  onSave,
  onSaveAs,
  onClose,
  closeDisabled,
  saveDisabled,
  saveAsDisabled,
  modeToggleDisabled,
}: ToolbarProps) {
  return (
    <div className="toolbar">
      <div className="toolbar-left">
        <div className="toolbar-group">
          <button
            className="toolbar-button"
            onClick={onNew}
            title="New (Cmd+N)"
            aria-label="New file"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="12" y1="11" x2="12" y2="17" />
              <line x1="9" y1="14" x2="15" y2="14" />
            </svg>
          </button>
          <button
            className="toolbar-button"
            onClick={onOpen}
            title="Open (Cmd+O)"
            aria-label="Open file"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M3 7v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-6l-2-2H5a2 2 0 0 0-2 2z" />
            </svg>
          </button>
          <button
            className="toolbar-button"
            onClick={onClose}
            disabled={closeDisabled}
            title="Close (Cmd+W)"
            aria-label="Close file"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div className="toolbar-separator" />
        <div className="toolbar-group">
          <button
            className="toolbar-button"
            onClick={onSave}
            disabled={saveDisabled}
            title="Save (Cmd+S)"
            aria-label="Save file"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
              <polyline points="17 21 17 13 7 13 7 21" />
              <polyline points="7 3 7 8 15 8" />
            </svg>
          </button>
          <button
            className="toolbar-button"
            onClick={onSaveAs}
            disabled={saveAsDisabled}
            title="Save As (Cmd+Shift+S)"
            aria-label="Save file as"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
              <polyline points="17 21 17 13 7 13 7 21" />
              <polyline points="7 3 7 8 15 8" />
              <line x1="12" y1="11" x2="12" y2="17" />
              <polyline points="9 14 12 11 15 14" />
            </svg>
          </button>
        </div>
      </div>
      <div className="toolbar-center">
        {editMode && hasUnsavedChanges && (
          <div className="dirty-indicator" title="Unsaved changes">
            <svg width="6" height="6" viewBox="0 0 6 6">
              <circle cx="3" cy="3" r="3" fill="currentColor" />
            </svg>
          </div>
        )}
      </div>
      <div className="toolbar-right">
        <div className="toolbar-group">
          <button
            className="toolbar-button"
            onClick={onToggleMode}
            disabled={modeToggleDisabled}
            title={editMode ? 'Switch to View Mode (Cmd+E)' : 'Switch to Edit Mode (Cmd+E)'}
            aria-label={editMode ? 'Switch to View Mode' : 'Switch to Edit Mode'}
          >
            {editMode ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
              </svg>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
