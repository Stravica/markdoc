/**
 * Markdown-it plugin to add data-source-line attributes to rendered HTML elements.
 * This enables synchronized scrolling between the markdown source and preview.
 */

import type MarkdownIt from 'markdown-it';

/**
 * Plugin to inject source line numbers into rendered HTML elements.
 * Adds data-source-line attribute to opening tags of various markdown elements.
 */
export function markdownLinePlugin(md: MarkdownIt): void {
  // Store original renderer rules BEFORE we override them
  const defaultRender = {
    paragraph_open: md.renderer.rules.paragraph_open,
    heading_open: md.renderer.rules.heading_open,
    bullet_list_open: md.renderer.rules.bullet_list_open,
    ordered_list_open: md.renderer.rules.ordered_list_open,
    list_item_open: md.renderer.rules.list_item_open,
    blockquote_open: md.renderer.rules.blockquote_open,
    table_open: md.renderer.rules.table_open,
    tr_open: md.renderer.rules.tr_open,
  };

  /**
   * Helper function to create a wrapper that injects data-source-line attribute.
   */
  function createLineInjector(ruleName: keyof typeof defaultRender) {
    const originalRule = defaultRender[ruleName];

    return function (tokens: any[], idx: number, options: any, env: any, self: any) {
      const token = tokens[idx];

      if (token.map && token.map.length >= 2) {
        // token.map is [startLine, endLine] (0-indexed in source)
        // We use startLine + 1 to make it 1-indexed for easier debugging
        token.attrSet('data-source-line', String(token.map[0] + 1));
      }

      // Call original renderer if it exists, otherwise use renderToken
      if (originalRule) {
        return originalRule(tokens, idx, options, env, self);
      }
      return self.renderToken(tokens, idx, options);
    };
  }

  // Override renderer rules for various markdown elements

  // Paragraphs
  md.renderer.rules.paragraph_open = createLineInjector('paragraph_open');

  // Headings (h1-h6)
  md.renderer.rules.heading_open = createLineInjector('heading_open');

  // Lists (ul, ol)
  md.renderer.rules.bullet_list_open = createLineInjector('bullet_list_open');
  md.renderer.rules.ordered_list_open = createLineInjector('ordered_list_open');

  // List items
  md.renderer.rules.list_item_open = createLineInjector('list_item_open');

  // Blockquotes
  md.renderer.rules.blockquote_open = createLineInjector('blockquote_open');

  // Tables
  md.renderer.rules.table_open = createLineInjector('table_open');
  md.renderer.rules.tr_open = createLineInjector('tr_open');

  // Horizontal rules
  md.renderer.rules.hr = (tokens, idx, _options, _env, _self) => {
    const token = tokens[idx];
    if (token.map && token.map.length >= 2) {
      return `<hr data-source-line="${token.map[0] + 1}" />\n`;
    }
    return '<hr />\n';
  };

  // Images - wrap in a div with source line
  md.renderer.rules.image = (tokens, idx, _options, _env, _self) => {
    const token = tokens[idx];
    const srcAttr = token.attrGet('src');
    const altAttr = token.attrGet('alt') || '';
    const titleAttr = token.attrGet('title');

    let imgTag = `<img src="${md.utils.escapeHtml(srcAttr || '')}" alt="${md.utils.escapeHtml(altAttr)}"`;

    if (titleAttr) {
      imgTag += ` title="${md.utils.escapeHtml(titleAttr)}"`;
    }

    imgTag += ' />';

    // Wrap in div with source line
    if (token.map && token.map.length >= 2) {
      return `<div class="markdown-image" data-source-line="${token.map[0] + 1}">${imgTag}</div>`;
    }

    return imgTag;
  };

  // Code blocks (fences) - enhance existing fence rule if not already customized
  // Note: If fence is already customized (like in Viewer.tsx), this needs to be
  // integrated into the custom fence renderer
  const originalFence = md.renderer.rules.fence;
  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const sourceLine = token.map ? token.map[0] + 1 : 0;

    // If there's an original fence renderer, call it and inject the attribute
    if (originalFence) {
      const rendered = originalFence(tokens, idx, options, env, self);
      // Inject data-source-line into the outermost div
      if (sourceLine > 0 && rendered.startsWith('<div')) {
        return rendered.replace('<div', `<div data-source-line="${sourceLine}"`);
      }
      return rendered;
    }

    // Fallback default fence rendering with source line
    const info = token.info ? md.utils.escapeHtml(token.info.trim()) : '';
    const langName = info ? info.split(/\s+/g)[0] : '';
    const code = token.content;

    return `<pre data-source-line="${sourceLine}"><code class="language-${langName}">${md.utils.escapeHtml(code)}</code></pre>\n`;
  };
}
