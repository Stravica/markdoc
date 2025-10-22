import { useState, useRef, useEffect } from 'react';
import { Tooltip } from './Tooltip';

interface RecentFilesDropdownProps {
  recentFiles: string[];
  onSelectFile: (path: string) => void;
  disabled?: boolean;
}

export function RecentFilesDropdown({
  recentFiles,
  onSelectFile,
  disabled = false,
}: RecentFilesDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    // Add a small delay to prevent immediate closing when opening
    const timeoutId = setTimeout(() => {
      document.addEventListener('mousedown', handleClickOutside);
    }, 100);

    return () => {
      clearTimeout(timeoutId);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const handleToggle = () => {
    if (!disabled) {
      setIsOpen(!isOpen);
    }
  };

  const handleSelectFile = (path: string) => {
    setIsOpen(false);
    onSelectFile(path);
  };

  const getFileName = (path: string): string => {
    return path.split('/').pop() || path.split('\\').pop() || path;
  };

  return (
    <div className="recent-files-dropdown" ref={dropdownRef}>
      <Tooltip content="Recent Files">
        <button
          className="toolbar-button recent-files-button"
          onClick={handleToggle}
          disabled={disabled}
          aria-label="Recent Files"
          aria-expanded={isOpen}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            {/* Stack/list icon (three horizontal lines) */}
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
          <svg width="10" height="6" viewBox="0 0 10 6" fill="none" className="recent-files-caret">
            <path d="M1 1L5 5L9 1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </Tooltip>

      {isOpen && (
        <div className="recent-files-popup">
          {recentFiles.length === 0 ? (
            <div className="recent-file-item recent-file-empty">
              No recent files
            </div>
          ) : (
            recentFiles.map((filePath, index) => (
              <button
                key={`${filePath}-${index}`}
                className="recent-file-item"
                onClick={() => handleSelectFile(filePath)}
                title={filePath}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="recent-file-icon">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                </svg>
                <span className="recent-file-name">{getFileName(filePath)}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
