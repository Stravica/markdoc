import { ReactNode, useState, useRef, useEffect, useCallback } from 'react';

interface TooltipProps {
  content: string;
  children: ReactNode;
  delay?: number;
}

export function Tooltip({ content, children, delay = 300 }: TooltipProps) {
  const [isVisible, setIsVisible] = useState(false);
  const [position, setPosition] = useState<'center' | 'left' | 'right'>('center');
  const timeoutRef = useRef<number | null>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  const handleMouseEnter = () => {
    timeoutRef.current = window.setTimeout(() => {
      setIsVisible(true);
    }, delay);
  };

  const handleMouseLeave = () => {
    if (timeoutRef.current !== null) {
      clearTimeout(timeoutRef.current);
    }
    setIsVisible(false);
    setPosition('center');
  };

  const tooltipRefCallback = useCallback((node: HTMLDivElement | null) => {
    if (node && wrapperRef.current) {
      const tooltipRect = node.getBoundingClientRect();
      const windowWidth = window.innerWidth;
      const padding = 8;

      // Check if tooltip overflows on the left
      if (tooltipRect.left < padding) {
        setPosition('left');
      }
      // Check if tooltip overflows on the right
      else if (tooltipRect.right > windowWidth - padding) {
        setPosition('right');
      }
      // Otherwise center it
      else {
        setPosition('center');
      }
    }
  }, []);

  useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  return (
    <div
      ref={wrapperRef}
      className="tooltip-wrapper"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {children}
      {isVisible && (
        <div
          ref={tooltipRefCallback}
          className={`tooltip tooltip-${position}`}
        >
          {content}
        </div>
      )}
    </div>
  );
}
