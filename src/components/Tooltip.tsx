import { ReactNode, useState, useRef, useEffect, useCallback } from 'react';

interface TooltipProps {
  content: string;
  children: ReactNode;
  delay?: number;
  position?: 'auto' | 'below' | 'above';
}

export function Tooltip({
  content,
  children,
  delay = 300,
  position: verticalPos = 'auto',
}: TooltipProps) {
  const [isVisible, setIsVisible] = useState(false);
  const [horizontalPosition, setHorizontalPosition] = useState<'center' | 'left' | 'right'>(
    'center',
  );
  const [verticalPosition, setVerticalPosition] = useState<'below' | 'above'>('below');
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
    setHorizontalPosition('center');
    setVerticalPosition('below');
  };

  const tooltipRefCallback = useCallback(
    (node: HTMLDivElement | null) => {
      if (node && wrapperRef.current) {
        const tooltipRect = node.getBoundingClientRect();
        const wrapperRect = wrapperRef.current.getBoundingClientRect();
        const windowWidth = window.innerWidth;
        const windowHeight = window.innerHeight;
        const padding = 8;

        // Check vertical position based on prop or auto-detect
        if (verticalPos === 'below') {
          setVerticalPosition('below');
        } else if (verticalPos === 'above') {
          setVerticalPosition('above');
        } else {
          // Auto mode: if element is in bottom 20% of viewport, show tooltip above
          if (wrapperRect.bottom > windowHeight * 0.8) {
            setVerticalPosition('above');
          } else {
            setVerticalPosition('below');
          }
        }

        // Check if tooltip overflows on the left
        if (tooltipRect.left < padding) {
          setHorizontalPosition('left');
        }
        // Check if tooltip overflows on the right
        else if (tooltipRect.right > windowWidth - padding) {
          setHorizontalPosition('right');
        }
        // Otherwise center it
        else {
          setHorizontalPosition('center');
        }
      }
    },
    [verticalPos],
  );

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
          className={`tooltip tooltip-${horizontalPosition} tooltip-${verticalPosition}`}
        >
          {content}
        </div>
      )}
    </div>
  );
}
