import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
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
  const [popupPosition, setPopupPosition] = useState({ top: 0, right: 0 });
  const dropdownRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Update popup position when opened
  useEffect(() => {
    if (isOpen && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      setPopupPosition({
        top: rect.bottom + 4,
        right: window.innerWidth - rect.right, // Right-align the popup with the button
      });
    }
  }, [isOpen]);

  // Close dropdown when clicking outside
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(event.target as Node)
      ) {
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

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!disabled) {
      const newState = !isOpen;
      console.log(
        'Recent files dropdown toggled. isOpen:',
        isOpen,
        '-> New state:',
        newState,
        'Recent files count:',
        recentFiles.length,
      );
      setIsOpen(newState);
    }
  };

  const handleSelectFile = (path: string) => {
    setIsOpen(false);
    onSelectFile(path);
  };

  const getFileName = (path: string): string => {
    return path.split('/').pop() || path.split('\\').pop() || path;
  };

  console.log('RecentFilesDropdown render - isOpen:', isOpen, 'recentFiles:', recentFiles);

  const popupContent = isOpen && (
    <div
      ref={dropdownRef}
      className="recent-files-popup"
      style={{
        position: 'fixed',
        top: `${popupPosition.top}px`,
        right: `${popupPosition.right}px`,
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="dropdown-title">Recent Files</div>
      {recentFiles.length === 0 ? (
        <div className="recent-file-item recent-file-empty">No recent files</div>
      ) : (
        recentFiles.map((filePath, index) => (
          <button
            key={`${filePath}-${index}`}
            className="recent-file-item"
            onClick={() => handleSelectFile(filePath)}
            title={filePath}
            data-testid="recent-file-item"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="recent-file-icon"
            >
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
            </svg>
            <span className="recent-file-name">{getFileName(filePath)}</span>
          </button>
        ))
      )}
    </div>
  );

  return (
    <>
      <div className="recent-files-dropdown">
        <Tooltip content="Recent Files" position="below">
          <button
            ref={buttonRef}
            className="toolbar-button recent-files-button"
            onClick={handleToggle}
            disabled={disabled}
            aria-label="Recent Files"
            aria-expanded={isOpen}
            data-testid="recent-files-button"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              className="recent-files-clock"
              xmlns="http://www.w3.org/2000/svg"
            >
              <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" />
              <path
                d="M12 6v6l4 2"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </Tooltip>
      </div>
      {popupContent && createPortal(popupContent, document.body)}
    </>
  );
}
