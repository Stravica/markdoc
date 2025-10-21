import MarkdownIt from 'markdown-it';
import DOMPurify from 'isomorphic-dompurify';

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

// Custom fence renderer for enhanced code blocks (same as Viewer.tsx)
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

  // For PDF export, we don't need the copy button
  return `
    <div class="code-block-wrapper" data-language="${langName}">
      <div class="code-block-header">
        <span class="code-language">${displayLang}</span>
      </div>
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
  currentTheme: 'default' | 'cobalt' | 'sage',
  themeCss: {
    base: string;
    default: string;
    cobalt: string;
    sage: string;
  }
): Promise<string> {
  // Render markdown to HTML
  const rendered = md.render(content || '');

  // Sanitize HTML to prevent XSS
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
    ],
    ALLOWED_ATTR: [
      'href', 'title', 'target', 'rel',
      'class', 'id',
      'src', 'alt', 'width', 'height',
      'data-language',
    ],
    ALLOWED_URI_REGEXP: /^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|#):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
  });

  // Get the theme-specific CSS
  const themeSpecificCss = currentTheme === 'cobalt' ? themeCss.cobalt :
                           currentTheme === 'sage' ? themeCss.sage :
                           themeCss.default;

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

        /* Hide code copy buttons for PDF */
        .code-copy-btn {
            display: none !important;
        }

        /* Ensure code blocks don't break across pages */
        pre {
            page-break-inside: avoid;
        }

        /* Ensure headings stay with their content */
        h1, h2, h3, h4, h5, h6 {
            page-break-after: avoid;
        }

        /* Keep tables together */
        table {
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
  }
): string | null {
  if (!previewElement) {
    return null;
  }

  // Clone the preview content to avoid modifying the original
  const contentClone = previewElement.cloneNode(true) as HTMLElement;

  // Remove any interactive elements (copy buttons, tooltips, etc.)
  const copyButtons = contentClone.querySelectorAll('.code-copy-btn');
  copyButtons.forEach(btn => btn.remove());

  const tooltips = contentClone.querySelectorAll('.tooltip');
  tooltips.forEach(tooltip => tooltip.remove());

  // Get the HTML content
  const renderedContent = contentClone.innerHTML;

  // Get the theme-specific CSS
  const themeSpecificCss = currentTheme === 'cobalt' ? themeCss.cobalt :
                           currentTheme === 'sage' ? themeCss.sage :
                           themeCss.default;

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

        /* Hide code copy buttons for PDF */
        .code-copy-btn {
            display: none !important;
        }

        /* Ensure code blocks don't break across pages */
        pre {
            page-break-inside: avoid;
        }

        /* Ensure headings stay with their content */
        h1, h2, h3, h4, h5, h6 {
            page-break-after: avoid;
        }

        /* Keep tables together */
        table {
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