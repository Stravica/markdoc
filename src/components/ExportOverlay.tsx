interface ExportOverlayProps {
  visible: boolean;
  stage: string;
  percent: number;
  onCancel: () => void;
}

export function ExportOverlay({
  visible,
  stage,
  percent,
  onCancel
}: ExportOverlayProps) {
  if (!visible) {
    return null;
  }

  return (
    <div className="export-overlay" data-testid="export-overlay">
      <div className="export-card">
        <div className="export-icon">
          <svg
            width="48"
            height="48"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="12" y1="18" x2="12" y2="12" />
            <line x1="9" y1="15" x2="15" y2="15" />
          </svg>
        </div>

        <div className="export-stage">{stage}</div>

        <div className="export-progress">
          <div
            className="export-progress-bar"
            style={{ width: `${percent}%` }}
          />
        </div>

        <div className="export-percent">{percent}%</div>

        <button
          className="export-cancel-btn"
          onClick={onCancel}
          type="button"
          data-testid="export-cancel-button"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
