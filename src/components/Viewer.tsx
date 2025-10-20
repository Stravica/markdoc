import { useEffect, useRef, useState } from 'react';
import MarkdownIt from 'markdown-it';
import DOMPurify from 'isomorphic-dompurify';
import Prism from 'prismjs';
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
import { useMarkdownTheme } from '../hooks/useMarkdownTheme';
import { interceptLinksInContainer } from '../utils/linkHandler';

interface ViewerProps {
  content: string;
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

// Custom fence renderer for enhanced code blocks
md.renderer.rules.fence = (tokens, idx, _options, _env, _slf) => {
  const token = tokens[idx];
  const info = token.info ? md.utils.escapeHtml(token.info.trim()) : '';
  const langName = info ? info.split(/\s+/g)[0] : '';
  const code = token.content;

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

  const displayLang = languageNames[langName.toLowerCase()] || (langName || 'Text');

  return `
    <div class="code-block-wrapper" data-language="${langName}">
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

export function Viewer({ content }: ViewerProps) {
  const viewerRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [theme, setTheme] = useMarkdownTheme();
  const [tooltipState, setTooltipState] = useState<{
    visible: boolean;
    text: string;
    element: HTMLElement | null;
  }>({ visible: false, text: '', element: null });
  const isWelcomeMessage = !content;

  // Render markdown and apply syntax highlighting
  useEffect(() => {
    if (viewerRef.current) {
      const rendered = md.render(
        content || '# Welcome to MarkDoc\n\nStart by opening a file or creating a new one.'
      );

      // Sanitize HTML to prevent XSS attacks
      const sanitized = DOMPurify.sanitize(rendered, {
        ALLOWED_TAGS: [
          'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
          'p', 'br', 'hr',
          'strong', 'em', 'b', 'i', 'u', 's', 'mark', 'code', 'pre',
          'ul', 'ol', 'li',
          'a',
          'blockquote',
          'table', 'thead', 'tbody', 'tr', 'th', 'td',
          'div', 'span',
          'img',
          'button', 'svg', 'path', 'rect', // For code copy buttons
        ],
        ALLOWED_ATTR: [
          'href', 'title', 'target', 'rel',
          'class', 'id',
          'src', 'alt', 'width', 'height',
          'data-language', 'data-code', 'aria-label',
          'viewBox', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin',
          'x', 'y', 'rx', 'd',
        ],
        ALLOWED_URI_REGEXP: /^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|#):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
      });

      viewerRef.current.innerHTML = sanitized;

      // Apply Prism syntax highlighting to all code blocks
      const codeBlocks = viewerRef.current.querySelectorAll('pre code[class*="language-"]');
      codeBlocks.forEach((block) => {
        Prism.highlightElement(block as HTMLElement);
      });

      // Attach copy button handlers
      const copyButtons = viewerRef.current.querySelectorAll('.code-copy-btn');
      copyButtons.forEach((button) => {
        const codeContent = button.getAttribute('data-code') || '';

        button.addEventListener('mouseenter', handleCopyButtonHover);
        button.addEventListener('mouseleave', handleCopyButtonLeave);
        button.addEventListener('click', () => handleCopyClick(codeContent, button as HTMLElement));
      });

      // Set up link interception for security
      const cleanupLinks = interceptLinksInContainer(viewerRef.current);

      // Cleanup function
      return () => {
        if (viewerRef.current) {
          const copyButtons = viewerRef.current.querySelectorAll('.code-copy-btn');
          copyButtons.forEach((button) => {
            button.removeEventListener('mouseenter', handleCopyButtonHover);
            button.removeEventListener('mouseleave', handleCopyButtonLeave);
          });
        }

        // Clean up link interception
        cleanupLinks();
      };
    }

    // Cleanup function (if viewerRef.current is null)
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

  const handleThemeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setTheme(e.target.value as 'default' | 'cobalt' | 'sage');
  };

  return (
    <div className="h-screen overflow-auto bg-white dark:bg-gray-900" style={{ display: 'flex', flexDirection: 'column' }}>
      <div className="preview-toolbar">
        <div className="preview-toolbar-right">
          <select className="theme-select" value={theme} onChange={handleThemeChange}>
            <option value="default">Default</option>
            <option value="cobalt">Cobalt</option>
            <option value="sage">Sage</option>
          </select>
        </div>
      </div>
      <div ref={containerRef} style={{ flex: 1, overflow: 'auto' }}>
        <div className={`max-w-4xl mx-auto px-8 pb-12 theme-${theme}`}>
          <div
            ref={viewerRef}
            className={`markdown-body prose dark:prose-invert max-w-none ${isWelcomeMessage ? 'welcome-message' : ''}`}
          />
        </div>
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
    </div>
  );
}
