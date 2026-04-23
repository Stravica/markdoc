import { Tooltip } from './Tooltip';

interface PerTabToolbarProps {
  editMode: boolean;
  autosize: boolean;
  autoScroll: boolean;
  hasUnsavedChanges: boolean;
  theme: 'default' | 'cobalt' | 'sage' | 'amber' | 'slate';
  onSave: () => void;
  onSaveAs: () => void;
  onExportHtml: () => void;
  onExportPdf: () => void;
  isDocumentOpen: boolean;
  onToggleMode: () => void;
  onToggleAutosize: () => void;
  onToggleAutoScroll: () => void;
  onThemeChange: (theme: 'default' | 'cobalt' | 'sage' | 'amber' | 'slate') => void;
  zoomLevel: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomReset: () => void;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
}

export function PerTabToolbar({
  editMode,
  autosize,
  autoScroll,
  hasUnsavedChanges,
  theme,
  onSave,
  onSaveAs,
  onExportHtml,
  onExportPdf,
  isDocumentOpen,
  onToggleMode,
  onToggleAutosize,
  onToggleAutoScroll,
  onThemeChange,
  zoomLevel,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  sidebarOpen,
  onToggleSidebar,
}: PerTabToolbarProps) {
  const saveDisabled = !hasUnsavedChanges;
  const zoomPercentage = Math.round(zoomLevel * 100);
  const zoomInDisabled = zoomLevel >= 3.0;
  const zoomOutDisabled = zoomLevel <= 0.5;

  const handleThemeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    onThemeChange(e.target.value as 'default' | 'cobalt' | 'sage' | 'amber' | 'slate');
  };

  const handleExportChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const value = e.target.value;
    if (value === 'html') {
      onExportHtml();
    } else if (value === 'pdf') {
      onExportPdf();
    }
    // Reset to default after action
    e.target.value = '';
  };

  return (
    <div className="tab-toolbar" data-testid="per-tab-toolbar">
      <div className="toolbar-left">
        <div className="toolbar-group">
          <Tooltip content="Save (Cmd+S)">
            <button
              className="toolbar-button"
              onClick={onSave}
              disabled={saveDisabled}
              aria-label="Save file"
              data-testid="save-button"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
                <polyline points="17 21 17 13 7 13 7 21" />
                <polyline points="7 3 7 8 15 8" />
              </svg>
            </button>
          </Tooltip>
          <Tooltip content="Save As (Cmd+Shift+S)">
            <button
              className="toolbar-button"
              onClick={onSaveAs}
              aria-label="Save file as"
              data-testid="save-as-button"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
                <polyline points="17 21 17 13 7 13 7 21" />
                <polyline points="7 3 7 8 15 8" />
                <line x1="12" y1="11" x2="12" y2="17" />
                <polyline points="9 14 12 11 15 14" />
              </svg>
            </button>
          </Tooltip>
        </div>

        <div className="toolbar-separator" />

        <div className="toolbar-group">
          <Tooltip content="Export">
            <select
              className="export-select"
              onChange={handleExportChange}
              disabled={!isDocumentOpen}
              value=""
              aria-label="Export"
              data-testid="export-select"
            >
              <option value="" disabled>
                Export
              </option>
              <option value="html">HTML</option>
              <option value="pdf">PDF</option>
            </select>
          </Tooltip>
        </div>
      </div>
      <div className="toolbar-center">
        {editMode && hasUnsavedChanges && (
          <Tooltip content="Unsaved changes">
            <div className="dirty-indicator">
              <svg width="6" height="6" viewBox="0 0 6 6">
                <circle cx="3" cy="3" r="3" fill="currentColor" />
              </svg>
            </div>
          </Tooltip>
        )}
      </div>
      <div className="toolbar-right">
        <div className="toolbar-group zoom-controls">
          <Tooltip content="Zoom Out (Cmd+-)">
            <button
              className="toolbar-button"
              onClick={onZoomOut}
              disabled={zoomOutDisabled}
              aria-label="Zoom out"
              data-testid="zoom-out-button"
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
              onClick={onZoomReset}
              aria-label={`Zoom: ${zoomPercentage}%. Click to reset`}
              data-testid="zoom-reset-button"
            >
              {zoomPercentage}%
            </button>
          </Tooltip>
          <Tooltip content="Zoom In (Cmd++)">
            <button
              className="toolbar-button"
              onClick={onZoomIn}
              disabled={zoomInDisabled}
              aria-label="Zoom in"
              data-testid="zoom-in-button"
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
          <Tooltip content={autosize ? 'Auto-resize ON' : 'Auto-resize OFF'}>
            <button
              className={`toolbar-button ${autosize ? 'toolbar-button-active' : ''}`}
              onClick={onToggleAutosize}
              aria-label="Toggle auto-resize"
              data-testid="toggle-autosize"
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
          {editMode && (
            <Tooltip content={autoScroll ? 'Auto-scroll ON' : 'Auto-scroll OFF'}>
              <button
                className={`toolbar-button ${autoScroll ? 'toolbar-button-active' : ''}`}
                onClick={onToggleAutoScroll}
                aria-label="Toggle auto-scroll"
                data-testid="toggle-autoscroll"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M12 2v20M5 12l7-7 7 7" />
                </svg>
              </button>
            </Tooltip>
          )}
          <Tooltip content={editMode ? 'View Mode (Cmd+E)' : 'Edit Mode (Cmd+E)'}>
            <button
              className="toolbar-button"
              onClick={onToggleMode}
              aria-label={editMode ? 'Switch to View Mode' : 'Switch to Edit Mode'}
              data-testid="toggle-mode-button"
            >
              {editMode ? (
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              ) : (
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                  <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                </svg>
              )}
            </button>
          </Tooltip>
          <Tooltip
            content={
              sidebarOpen ? 'Hide Content Sidebar (Cmd+\\)' : 'Show Content Sidebar (Cmd+\\)'
            }
          >
            <button
              className={`toolbar-button ${sidebarOpen ? 'toolbar-button-active' : ''}`}
              onClick={onToggleSidebar}
              aria-label={sidebarOpen ? 'Hide content sidebar' : 'Show content sidebar'}
              data-testid="toggle-sidebar-button"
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
              value={theme}
              onChange={handleThemeChange}
              data-testid="theme-select"
            >
              <option value="default">Default</option>
              <option value="cobalt">Cobalt</option>
              <option value="sage">Sage</option>
              <option value="amber">Amber</option>
              <option value="slate">Slate</option>
            </select>
          </Tooltip>
        </div>
      </div>
    </div>
  );
}
