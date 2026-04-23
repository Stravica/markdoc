import MarkdownIt from 'markdown-it';
import DOMPurify from 'isomorphic-dompurify';
import { MarkdownTheme } from '../hooks/useMarkdownTheme';

// Configure markdown-it with the same settings as Viewer component
const md = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: true,
  breaks: true,
  highlight: (_str: string, _lang: string) => {
    // We'll handle highlighting in the custom fence renderer
    return '';
  },
});

// Custom fence renderer for enhanced code blocks (simplified for PDF)
md.renderer.rules.fence = (tokens, idx, _options, _env, _slf) => {
  const token = tokens[idx];
  const info = token.info ? md.utils.escapeHtml(token.info.trim()) : '';
  const langName = info ? info.split(/\s+/g)[0] : '';
  const code = token.content;

  // For PDF export, we create a simplified code block without the language header
  // to avoid display issues in PDF rendering
  return `
    <div class="code-block-wrapper pdf-code-block" data-language="${langName}">
      <pre><code class="language-${langName}">${md.utils.escapeHtml(code)}</code></pre>
    </div>
  `;
};

/**
 * Generate a complete HTML document with rendered markdown for PDF export
 * This creates a static HTML file with all CSS embedded, no JavaScript execution needed
 */
export async function generatePdfHtml(
  content: string,
  currentTheme: MarkdownTheme,
  themeCss: {
    base: string;
    default: string;
    cobalt: string;
    sage: string;
    amber: string;
    slate: string;
  },
): Promise<string> {
  // Render markdown to HTML
  const rendered = md.render(content || '');

  // Sanitize HTML to prevent XSS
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
    ],
    ALLOWED_URI_REGEXP:
      /^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|#):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
  });

  // Get the theme-specific CSS
  const themeSpecificCss =
    currentTheme === 'cobalt'
      ? themeCss.cobalt
      : currentTheme === 'sage'
        ? themeCss.sage
        : themeCss.default;

  // Build the complete HTML document
  // No JavaScript needed - this is a static HTML document
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Markdown Export</title>
    <style>
        /* Base styles */
        ${themeCss.base}

        /* Theme-specific styles */
        ${themeSpecificCss}

        /* PDF-specific adjustments */
        body {
            margin: 0;
            padding: 20px;
            background: white;
        }

        .markdown-body {
            max-width: none;
            margin: 0 auto;
        }

        /* Hide code copy buttons and language labels for PDF */
        .code-copy-btn,
        .code-block-header {
            display: none !important;
        }

        /* Enhanced code block styling for PDF */
        .pdf-code-block {
            background-color: #f6f8fa;
            border: 1px solid #d1d9e0;
            border-radius: 6px;
            margin: 1rem 0;
            overflow: hidden;
        }

        .pdf-code-block pre {
            margin: 0;
            padding: 1rem;
            background-color: #f6f8fa;
            border: none;
            border-radius: 0;
            overflow-x: auto;
            /* Allow code blocks to flow across pages if needed */
            page-break-inside: auto;
        }

        .pdf-code-block pre code {
            display: block;
            background: transparent;
            padding: 0;
            font-size: 0.875rem;
            line-height: 1.5;
            font-family: 'SF Mono', Monaco, 'Cascadia Code', 'Roboto Mono', Consolas, 'Courier New', monospace;
        }

        /* Theme-specific code block colors */
        .theme-default .pdf-code-block,
        .theme-default .pdf-code-block pre {
            background-color: #f5f5f5;
            border-color: #e0e0e0;
        }

        .theme-cobalt .pdf-code-block,
        .theme-cobalt .pdf-code-block pre {
            background-color: #f3f6fa;
            border-color: #d0ddf0;
        }

        .theme-sage .pdf-code-block,
        .theme-sage .pdf-code-block pre {
            background-color: #f5f7f5;
            border-color: #d8e1d8;
        }

        /* Fallback for regular markdown code blocks */
        .markdown-body pre {
            background-color: #f6f8fa;
            border: 1px solid #d1d9e0;
            border-radius: 6px;
            padding: 1rem;
            overflow-x: auto;
            page-break-inside: auto;
        }

        .markdown-body pre code {
            background: transparent;
            padding: 0;
            border: none;
            font-size: 0.875rem;
            line-height: 1.5;
        }

        /* Inline code styling for PDF */
        .markdown-body code:not(pre code) {
            background-color: rgba(175, 184, 193, 0.2);
            padding: 0.2em 0.4em;
            border-radius: 3px;
            font-size: 0.85em;
        }

        /* Ensure headings stay with their content */
        h1, h2, h3, h4, h5, h6 {
            page-break-after: avoid;
            page-break-inside: avoid;
        }

        /* Keep the first few lines of a paragraph with the heading */
        h1 + p, h2 + p, h3 + p, h4 + p, h5 + p, h6 + p {
            page-break-before: avoid;
        }

        /* Keep tables together when possible */
        table {
            page-break-inside: avoid;
        }

        /* Keep lists reasonably together */
        ul, ol {
            page-break-before: avoid;
        }

        li {
            page-break-inside: avoid;
        }

        /* Keep blockquotes together */
        blockquote {
            page-break-inside: avoid;
        }

        /* Print-friendly link styling */
        a {
            color: #0066cc !important;
            text-decoration: underline;
        }

        @media print {
            body {
                margin: 0;
                padding: 0;
            }

            .markdown-body {
                padding: 0;
            }

            /* Ensure code blocks have consistent styling in print */
            .pdf-code-block pre {
                /* Allow wrapping for long lines in print */
                white-space: pre-wrap;
                word-wrap: break-word;
            }
        }
    </style>
</head>
<body class="theme-${currentTheme}">
    <div class="markdown-body theme-${currentTheme}">
        ${sanitized}
    </div>
</body>
</html>`;

  return html;
}

/**
 * Alternative method: Extract rendered HTML directly from the preview pane DOM
 * This ensures 100% fidelity with what the user sees
 */
export function extractRenderedHtml(
  previewElement: HTMLElement | null,
  currentTheme: 'default' | 'cobalt' | 'sage',
  themeCss: {
    base: string;
    default: string;
    cobalt: string;
    sage: string;
  },
): string | null {
  if (!previewElement) {
    return null;
  }

  // Clone the preview content to avoid modifying the original
  const contentClone = previewElement.cloneNode(true) as HTMLElement;

  // Remove any interactive elements (copy buttons, tooltips, etc.)
  const copyButtons = contentClone.querySelectorAll('.code-copy-btn');
  copyButtons.forEach((btn) => btn.remove());

  const tooltips = contentClone.querySelectorAll('.tooltip');
  tooltips.forEach((tooltip) => tooltip.remove());

  // Get the HTML content
  const renderedContent = contentClone.innerHTML;

  // Get the theme-specific CSS
  const themeSpecificCss =
    currentTheme === 'cobalt'
      ? themeCss.cobalt
      : currentTheme === 'sage'
        ? themeCss.sage
        : themeCss.default;

  // Build the complete HTML document
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Markdown Export</title>
    <style>
        /* Base styles */
        ${themeCss.base}

        /* Theme-specific styles */
        ${themeSpecificCss}

        /* PDF-specific adjustments */
        body {
            margin: 0;
            padding: 20px;
            background: white;
        }

        .markdown-body {
            max-width: none;
            margin: 0 auto;
        }

        /* Hide code copy buttons and language labels for PDF */
        .code-copy-btn,
        .code-block-header {
            display: none !important;
        }

        /* Enhanced code block styling for PDF */
        .pdf-code-block {
            background-color: #f6f8fa;
            border: 1px solid #d1d9e0;
            border-radius: 6px;
            margin: 1rem 0;
            overflow: hidden;
        }

        .pdf-code-block pre {
            margin: 0;
            padding: 1rem;
            background-color: #f6f8fa;
            border: none;
            border-radius: 0;
            overflow-x: auto;
            /* Allow code blocks to flow across pages if needed */
            page-break-inside: auto;
        }

        .pdf-code-block pre code {
            display: block;
            background: transparent;
            padding: 0;
            font-size: 0.875rem;
            line-height: 1.5;
            font-family: 'SF Mono', Monaco, 'Cascadia Code', 'Roboto Mono', Consolas, 'Courier New', monospace;
        }

        /* Theme-specific code block colors */
        .theme-default .pdf-code-block,
        .theme-default .pdf-code-block pre {
            background-color: #f5f5f5;
            border-color: #e0e0e0;
        }

        .theme-cobalt .pdf-code-block,
        .theme-cobalt .pdf-code-block pre {
            background-color: #f3f6fa;
            border-color: #d0ddf0;
        }

        .theme-sage .pdf-code-block,
        .theme-sage .pdf-code-block pre {
            background-color: #f5f7f5;
            border-color: #d8e1d8;
        }

        /* Fallback for regular markdown code blocks */
        .markdown-body pre {
            background-color: #f6f8fa;
            border: 1px solid #d1d9e0;
            border-radius: 6px;
            padding: 1rem;
            overflow-x: auto;
            page-break-inside: auto;
        }

        .markdown-body pre code {
            background: transparent;
            padding: 0;
            border: none;
            font-size: 0.875rem;
            line-height: 1.5;
        }

        /* Inline code styling for PDF */
        .markdown-body code:not(pre code) {
            background-color: rgba(175, 184, 193, 0.2);
            padding: 0.2em 0.4em;
            border-radius: 3px;
            font-size: 0.85em;
        }

        /* Ensure headings stay with their content */
        h1, h2, h3, h4, h5, h6 {
            page-break-after: avoid;
            page-break-inside: avoid;
        }

        /* Keep the first few lines of a paragraph with the heading */
        h1 + p, h2 + p, h3 + p, h4 + p, h5 + p, h6 + p {
            page-break-before: avoid;
        }

        /* Keep tables together when possible */
        table {
            page-break-inside: avoid;
        }

        /* Keep lists reasonably together */
        ul, ol {
            page-break-before: avoid;
        }

        li {
            page-break-inside: avoid;
        }

        /* Keep blockquotes together */
        blockquote {
            page-break-inside: avoid;
        }

        /* Print-friendly link styling */
        a {
            color: #0066cc !important;
            text-decoration: underline;
        }

        @media print {
            body {
                margin: 0;
                padding: 0;
            }

            .markdown-body {
                padding: 0;
            }

            /* Ensure code blocks have consistent styling in print */
            .pdf-code-block pre {
                /* Allow wrapping for long lines in print */
                white-space: pre-wrap;
                word-wrap: break-word;
            }
        }
    </style>
</head>
<body class="theme-${currentTheme}">
    <div class="markdown-body theme-${currentTheme}">
        ${renderedContent}
    </div>
</body>
</html>`;

  return html;
}
