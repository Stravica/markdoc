import { useEffect, useRef, useState, useCallback } from 'react';
import MarkdownIt from 'markdown-it';
import DOMPurify from 'isomorphic-dompurify';
import Prism from 'prismjs';
import { markdownLinePlugin } from '../utils/markdownLinePlugin';
import { useSyncScrollSimple } from '../hooks/useSyncScrollSimple';
import { useDocumentOutline } from '../hooks/useDocumentOutline';
import { DocumentSidebar } from './DocumentSidebar';
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-jsx';
import 'prismjs/components/prism-tsx';
import 'prismjs/components/prism-css';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-bash';
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-markdown';
import 'prismjs/components/prism-yaml';
import 'prismjs/components/prism-rust';
import 'prismjs/components/prism-go';
import { interceptLinksInContainer } from '../utils/linkHandler';

interface ViewerProps {
  content: string;
  theme: 'default' | 'cobalt' | 'sage' | 'amber' | 'slate';
  contentRef?: (node: HTMLDivElement | null) => void;
  scrollContainerRef?: (node: HTMLDivElement | null) => void;
  onScroll?: (event: React.UIEvent<HTMLDivElement>) => void;
  getCapturePositionCallback?: (fn: () => number) => void;
  autoScrollEnabled?: boolean;
  editorScrollToTop?: () => void;
  onRenderedHtml?: (html: string) => void;
  sidebarOpen?: boolean;
  sidebarWidth?: number;
  onSidebarResize?: (width: number) => void;
}

// Configure markdown-it with custom fence renderer
const md = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: true,
  breaks: true,
  highlight: (_str, _lang) => {
    // We'll handle highlighting in the custom fence renderer
    return '';
  },
});

// Apply plugin to inject source-line attributes for scroll synchronization
md.use(markdownLinePlugin);

// Custom fence renderer for enhanced code blocks
md.renderer.rules.fence = (tokens, idx, _options, _env, _slf) => {
  const token = tokens[idx];
  const info = token.info ? md.utils.escapeHtml(token.info.trim()) : '';
  const langName = info ? info.split(/\s+/g)[0] : '';
  const code = token.content;
  const sourceLine = token.map ? token.map[0] + 1 : 0;

  // Language display name mapping
  const languageNames: Record<string, string> = {
    js: 'JavaScript',
    javascript: 'JavaScript',
    ts: 'TypeScript',
    typescript: 'TypeScript',
    jsx: 'JSX',
    tsx: 'TSX',
    css: 'CSS',
    python: 'Python',
    py: 'Python',
    bash: 'Bash',
    sh: 'Shell',
    json: 'JSON',
    md: 'Markdown',
    markdown: 'Markdown',
    yaml: 'YAML',
    yml: 'YAML',
    rust: 'Rust',
    rs: 'Rust',
    go: 'Go',
    html: 'HTML',
    xml: 'XML',
  };

  const displayLang = languageNames[langName.toLowerCase()] || langName || 'Text';

  return `
    <div class="code-block-wrapper" data-language="${langName}" data-source-line="${sourceLine}">
      <div class="code-block-header">
        <span class="code-language">${displayLang}</span>
        <button class="code-copy-btn" data-code="${md.utils.escapeHtml(code)}" aria-label="Copy code">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <rect x="4" y="4" width="9" height="9" rx="1" />
            <path d="M3 9V3a1 1 0 0 1 1-1h6" />
          </svg>
        </button>
      </div>
      <pre><code class="language-${langName}">${md.utils.escapeHtml(code)}</code></pre>
    </div>
  `;
};

export function Viewer({
  content,
  theme,
  contentRef,
  scrollContainerRef,
  onScroll,
  getCapturePositionCallback,
  autoScrollEnabled,
  editorScrollToTop,
  onRenderedHtml,
  sidebarOpen = false,
  sidebarWidth = 240,
  onSidebarResize,
}: ViewerProps) {
  const internalContentRef = useRef<HTMLDivElement>(null);
  const internalScrollContainerRef = useRef<HTMLDivElement>(null);
  const [tooltipState, setTooltipState] = useState<{
    visible: boolean;
    text: string;
    element: HTMLElement | null;
  }>({ visible: false, text: '', element: null });
  const [showScrollToTop, setShowScrollToTop] = useState(false);
  const isWelcomeMessage = !content;
  const [renderedHtml, setRenderedHtml] = useState('');
  const [activeHeadingId, setActiveHeadingId] = useState<string | undefined>();
  const [isDraggingSidebar, setIsDraggingSidebar] = useState(false);

  // Extract headings from rendered HTML
  const headings = useDocumentOutline(renderedHtml);

  // Only use sync scroll hook when getCapturePositionCallback is provided (standalone viewer mode)
  const syncHook = getCapturePositionCallback
    ? useSyncScrollSimple(
        () => null, // No editor view in standalone mode
        content,
      )
    : null;

  // Provide capture callback to parent if requested
  useEffect(() => {
    if (getCapturePositionCallback && syncHook) {
      getCapturePositionCallback(syncHook.captureViewerPosition);
    }
  }, [getCapturePositionCallback, syncHook]);

  // Combine internal and external refs for content
  const setContentRef = useCallback(
    (node: HTMLDivElement | null) => {
      internalContentRef.current = node;
      if (contentRef) {
        contentRef(node);
      }
      // Also set for standalone sync scroll hook if present
      if (syncHook) {
        syncHook.setContentRef(node);
      }
    },
    [contentRef, syncHook],
  );

  // Combine internal and external refs for scroll container
  const setScrollContainerRef = useCallback(
    (node: HTMLDivElement | null) => {
      internalScrollContainerRef.current = node;
      if (scrollContainerRef) {
        scrollContainerRef(node);
      }
      // Also set for standalone sync scroll hook if present
      if (syncHook) {
        syncHook.setScrollContainerRef(node);
      }
    },
    [scrollContainerRef, syncHook],
  );

  // Render markdown and apply syntax highlighting
  useEffect(() => {
    if (internalContentRef.current) {
      const rendered = md.render(
        content || '# Welcome to MarkDoc\n\nStart by opening a file or creating a new one.',
      );

      // Sanitize HTML to prevent XSS attacks
      const sanitized = DOMPurify.sanitize(rendered, {
        ALLOWED_TAGS: [
          'h1',
          'h2',
          'h3',
          'h4',
          'h5',
          'h6',
          'p',
          'br',
          'hr',
          'strong',
          'em',
          'b',
          'i',
          'u',
          's',
          'mark',
          'code',
          'pre',
          'ul',
          'ol',
          'li',
          'a',
          'blockquote',
          'table',
          'thead',
          'tbody',
          'tr',
          'th',
          'td',
          'div',
          'span',
          'img',
          'button',
          'svg',
          'path',
          'rect', // For code copy buttons
        ],
        ALLOWED_ATTR: [
          'href',
          'title',
          'target',
          'rel',
          'class',
          'id',
          'src',
          'alt',
          'width',
          'height',
          'data-language',
          'data-code',
          'data-source-line',
          'aria-label',
          'viewBox',
          'fill',
          'stroke',
          'stroke-width',
          'stroke-linecap',
          'stroke-liejoin',
          'x',
          'y',
          'rx',
          'd',
        ],
        ALLOWED_URI_REGEXP:
          /^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|#):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
      });

      internalContentRef.current.innerHTML = sanitized;

      // Inject IDs into headings for navigation
      const headingElements = internalContentRef.current.querySelectorAll('h1, h2, h3, h4, h5, h6');
      const headingCounts = new Map<string, number>();

      headingElements.forEach((element) => {
        const text = element.textContent?.trim() || '';
        if (!text) return;

        // Generate stable ID matching useDocumentOutline logic
        const baseId = text
          .toLowerCase()
          .replace(/[^\w\s-]/g, '')
          .replace(/\s+/g, '-')
          .replace(/-+/g, '-')
          .replace(/^-|-$/g, '');

        const count = headingCounts.get(baseId) || 0;
        headingCounts.set(baseId, count + 1);
        const id = count === 0 ? baseId : `${baseId}-${count}`;

        element.setAttribute('id', id);
      });

      // Store rendered HTML for outline extraction
      setRenderedHtml(internalContentRef.current.innerHTML);

      // Notify parent of rendered HTML (for Editor's sidebar integration)
      if (onRenderedHtml) {
        onRenderedHtml(internalContentRef.current.innerHTML);
      }

      // Apply Prism syntax highlighting to all code blocks
      const codeBlocks = internalContentRef.current.querySelectorAll(
        'pre code[class*="language-"]',
      );
      codeBlocks.forEach((block) => {
        Prism.highlightElement(block as HTMLElement);
      });

      // Attach copy button handlers
      const copyButtons = internalContentRef.current.querySelectorAll('.code-copy-btn');
      copyButtons.forEach((button) => {
        const codeContent = button.getAttribute('data-code') || '';

        button.addEventListener('mouseenter', handleCopyButtonHover);
        button.addEventListener('mouseleave', handleCopyButtonLeave);
        button.addEventListener('click', () => handleCopyClick(codeContent, button as HTMLElement));
      });

      // Set up link interception for security
      const cleanupLinks = interceptLinksInContainer(internalContentRef.current);

      // Cleanup function
      return () => {
        if (internalContentRef.current) {
          const copyButtons = internalContentRef.current.querySelectorAll('.code-copy-btn');
          copyButtons.forEach((button) => {
            button.removeEventListener('mouseenter', handleCopyButtonHover);
            button.removeEventListener('mouseleave', handleCopyButtonLeave);
          });
        }

        // Clean up link interception
        cleanupLinks();
      };
    }

    // Cleanup function (if internalContentRef.current is null)
    return () => {};
  }, [content]);

  const handleCopyButtonHover = (e: Event) => {
    const button = e.currentTarget as HTMLElement;
    setTooltipState({ visible: true, text: 'Copy code', element: button });
  };

  const handleCopyButtonLeave = () => {
    setTooltipState({ visible: false, text: '', element: null });
  };

  const handleCopyClick = async (code: string, button: HTMLElement) => {
    try {
      await navigator.clipboard.writeText(code);
      setTooltipState({ visible: true, text: 'Copied!', element: button });

      // Reset tooltip after 1.5 seconds
      setTimeout(() => {
        setTooltipState({ visible: false, text: '', element: null });
      }, 1500);
    } catch (err) {
      console.error('Failed to copy code:', err);
      setTooltipState({ visible: true, text: 'Failed to copy', element: button });

      setTimeout(() => {
        setTooltipState({ visible: false, text: '', element: null });
      }, 1500);
    }
  };

  // Track scroll position to show/hide scroll-to-top button
  const handleScroll = (event: React.UIEvent<HTMLDivElement>) => {
    const target = event.currentTarget;
    setShowScrollToTop(target.scrollTop > 200);

    // Call parent's onScroll handler if provided
    if (onScroll) {
      onScroll(event);
    }
  };

  // Handle scroll-to-top click
  const handleScrollToTop = () => {
    if (internalScrollContainerRef.current) {
      internalScrollContainerRef.current.scrollTo({
        top: 0,
        behavior: 'smooth',
      });
    }

    // If auto-scroll is enabled and editor callback is provided, scroll editor too
    if (autoScrollEnabled && editorScrollToTop) {
      editorScrollToTop();
    }
  };

  // Handle sidebar navigation
  const handleSidebarNavigate = useCallback((headingId: string) => {
    const element = document.getElementById(headingId);
    if (element && internalScrollContainerRef.current) {
      const container = internalScrollContainerRef.current;
      const elementTop = element.getBoundingClientRect().top;
      const containerTop = container.getBoundingClientRect().top;
      const scrollTop = container.scrollTop;
      const offset = elementTop - containerTop + scrollTop - 20; // 20px padding

      container.scrollTo({
        top: offset,
        behavior: 'smooth',
      });

      setActiveHeadingId(headingId);
    }
  }, []);

  // Handle sidebar resize
  const handleSidebarResizeStart = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      setIsDraggingSidebar(true);

      const startX = e.clientX;
      const startWidth = sidebarWidth;

      const handleMouseMove = (moveEvent: MouseEvent) => {
        const deltaX = moveEvent.clientX - startX;
        const newWidth = startWidth + deltaX;
        if (onSidebarResize) {
          onSidebarResize(newWidth);
        }
      };

      const handleMouseUp = () => {
        setIsDraggingSidebar(false);
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
      };

      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    },
    [sidebarWidth, onSidebarResize],
  );

  // Track active heading with Intersection Observer
  useEffect(() => {
    if (!internalScrollContainerRef.current || headings.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        // Find the first visible heading
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const id = entry.target.getAttribute('id');
            if (id) {
              setActiveHeadingId(id);
              break;
            }
          }
        }
      },
      {
        root: internalScrollContainerRef.current,
        rootMargin: '-20% 0px -70% 0px', // Trigger when heading is in top 30% of viewport
        threshold: 0,
      },
    );

    // Observe all heading elements
    headings.forEach((heading) => {
      const element = document.getElementById(heading.id);
      if (element) {
        observer.observe(element);
      }
    });

    return () => {
      observer.disconnect();
    };
  }, [headings]);

  return (
    <div
      className={`viewer-with-sidebar theme-${theme}`}
      style={{
        display: 'flex',
        height: '100%',
        overflow: 'hidden',
        userSelect: isDraggingSidebar ? 'none' : 'auto',
      }}
      data-testid="viewer-screen"
    >
      {sidebarOpen && (
        <>
          <div
            className="sidebar-container"
            style={{
              width: `${sidebarWidth}px`,
              flexShrink: 0,
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <DocumentSidebar
              headings={headings}
              onNavigate={handleSidebarNavigate}
              activeHeadingId={activeHeadingId}
            />
          </div>
          <div
            className={`sidebar-divider ${isDraggingSidebar ? 'dragging' : ''}`}
            onMouseDown={handleSidebarResizeStart}
            style={{
              width: '4px',
              cursor: 'col-resize',
              flexShrink: 0,
              position: 'relative',
            }}
          />
        </>
      )}
      <div
        ref={setScrollContainerRef}
        className="viewer-content h-full overflow-auto"
        onScroll={handleScroll}
        style={{ flex: 1, position: 'relative' }}
        data-testid="viewer-scroll"
      >
        <div className="max-w-4xl mx-auto px-8 py-4">
          <div
            ref={setContentRef}
            className={`markdown-body prose dark:prose-invert max-w-none ${isWelcomeMessage ? 'welcome-message' : ''}`}
            data-testid="markdown-preview"
          />
        </div>
        {tooltipState.visible && tooltipState.element && (
          <div
            className="tooltip tooltip-visible"
            style={{
              position: 'fixed',
              top: `${tooltipState.element.getBoundingClientRect().bottom + 8}px`,
              left: `${tooltipState.element.getBoundingClientRect().left + tooltipState.element.offsetWidth / 2}px`,
              transform: 'translateX(-50%)',
            }}
          >
            {tooltipState.text}
          </div>
        )}
        {showScrollToTop && (
          <button
            className="scroll-to-top-button"
            onClick={handleScrollToTop}
            aria-label="Scroll to top"
            title="Scroll to top"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="12" y1="19" x2="12" y2="5" />
              <polyline points="5 12 12 5 19 12" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}
