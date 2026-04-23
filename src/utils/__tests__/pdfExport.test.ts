import { describe, expect, it } from 'vitest';
import { generatePdfHtml } from '../pdfExport';

const themeCss = {
  base: '/* BASE_CSS_MARKER */',
  default: '/* DEFAULT_CSS_MARKER */',
  cobalt: '/* COBALT_CSS_MARKER */',
  sage: '/* SAGE_CSS_MARKER */',
  amber: '/* AMBER_CSS_MARKER */',
  slate: '/* SLATE_CSS_MARKER */',
};

const sampleMarkdown = `# Title

Intro paragraph with **bold** and _italic_.

## Subheading

- item one
- item two

\`\`\`js
const answer = 42;
\`\`\`

[External link](https://example.com)
`;

describe('generatePdfHtml', () => {
  it('returns a complete HTML document', async () => {
    const html = await generatePdfHtml(sampleMarkdown, 'default', themeCss);
    expect(html).toMatch(/^<!DOCTYPE html>/);
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('</html>');
    expect(html).toContain('<title>Markdown Export</title>');
  });

  it('renders markdown as HTML (headers, lists, code, links)', async () => {
    const html = await generatePdfHtml(sampleMarkdown, 'default', themeCss);
    expect(html).toContain('<h1>Title</h1>');
    expect(html).toContain('<h2>Subheading</h2>');
    expect(html).toContain('<li>item one</li>');
    expect(html).toContain('<code class="language-js">');
    expect(html).toContain('example.com');
  });

  it('embeds the base CSS and the selected theme CSS (default)', async () => {
    const html = await generatePdfHtml('text', 'default', themeCss);
    expect(html).toContain(themeCss.base);
    expect(html).toContain(themeCss.default);
  });

  it('embeds the cobalt theme CSS when theme=cobalt', async () => {
    const html = await generatePdfHtml('text', 'cobalt', themeCss);
    expect(html).toContain(themeCss.cobalt);
  });

  it('embeds the sage theme CSS when theme=sage', async () => {
    const html = await generatePdfHtml('text', 'sage', themeCss);
    expect(html).toContain(themeCss.sage);
  });

  it('includes print/page-break CSS for PDF rendering', async () => {
    const html = await generatePdfHtml('hi', 'default', themeCss);
    expect(html).toContain('@media print');
    expect(html).toContain('page-break-inside');
  });

  it('applies the theme class to both body and the markdown wrapper', async () => {
    const html = await generatePdfHtml('x', 'amber', themeCss);
    expect(html).toContain('class="theme-amber"');
    expect(html).toContain('class="markdown-body theme-amber"');
  });

  it('handles empty content without throwing', async () => {
    const html = await generatePdfHtml('', 'default', themeCss);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('class="markdown-body theme-default"');
  });
});
