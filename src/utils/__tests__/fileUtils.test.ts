import { describe, expect, it } from 'vitest';
import { escapeHtml, sanitizeFilename, suggestFilenameFromMarkdown } from '../fileUtils';

describe('sanitizeFilename', () => {
  it('strips invalid characters', () => {
    expect(sanitizeFilename('a<b>c:d"e/f\\g|h?i*j')).toBe('a_b_c_d_e_f_g_h_i_j');
  });

  it('replaces control characters', () => {
    expect(sanitizeFilename('a\x00b\x1Fc')).toBe('a_b_c');
  });

  it('trims leading/trailing dots and whitespace', () => {
    expect(sanitizeFilename('   foo.md   ')).toBe('foo.md');
    expect(sanitizeFilename('...hidden...')).toBe('hidden');
  });

  it('preserves valid characters and spaces in the middle', () => {
    expect(sanitizeFilename('My File 2024.md')).toBe('My File 2024.md');
  });

  it('caps length at 200 characters', () => {
    const long = 'x'.repeat(500);
    const result = sanitizeFilename(long);
    expect(result).toHaveLength(200);
  });

  it('falls back to "untitled" when the result would be empty', () => {
    expect(sanitizeFilename('')).toBe('untitled');
    expect(sanitizeFilename('...')).toBe('untitled');
  });

  it('replaces path separators with underscores rather than dropping them', () => {
    // The sanitiser is conservative — it does not treat `/` or `\` as "empty"
    // and so the result is a sequence of underscores, not "untitled".
    expect(sanitizeFilename('/////')).toBe('_____');
  });

  it('preserves dashes, underscores, digits, and unicode letters', () => {
    expect(sanitizeFilename('café-2024_final')).toBe('café-2024_final');
  });
});

describe('suggestFilenameFromMarkdown', () => {
  it('uses the first ATX heading', () => {
    expect(suggestFilenameFromMarkdown('intro text\n\n# Release Notes v2\n\nbody')).toBe(
      'Release Notes v2.md',
    );
  });

  it('prefers a heading over an earlier plain line only within the leading lines', () => {
    const content = 'line one\n' + 'filler\n'.repeat(20) + '# Late Heading\n';
    expect(suggestFilenameFromMarkdown(content)).toBe('line one.md');
  });

  it('strips heading markers and trailing closers', () => {
    expect(suggestFilenameFromMarkdown('## My Title ##')).toBe('My Title.md');
  });

  it('falls back to the first non-empty line with inline markdown stripped', () => {
    expect(suggestFilenameFromMarkdown('\n\n**Bold _start_** with `code`\nmore')).toBe(
      'Bold start with code.md',
    );
  });

  it('unwraps links and images to their text', () => {
    expect(suggestFilenameFromMarkdown('[Read the docs](https://example.com)')).toBe(
      'Read the docs.md',
    );
    expect(suggestFilenameFromMarkdown('![Alt text](img.png)')).toBe('Alt text.md');
  });

  it('strips list markers', () => {
    expect(suggestFilenameFromMarkdown('- [x] Ship the feature')).toBe('Ship the feature.md');
    expect(suggestFilenameFromMarkdown('1. First item')).toBe('First item.md');
  });

  it('replaces filesystem-invalid characters with spaces', () => {
    expect(suggestFilenameFromMarkdown('# Notes: Q3/Q4 "Plan"')).toBe('Notes Q3 Q4 Plan.md');
  });

  it('truncates long titles to the max length', () => {
    const name = suggestFilenameFromMarkdown(`# ${'word '.repeat(40)}`);
    expect(name.endsWith('.md')).toBe(true);
    expect(name.length).toBeLessThanOrEqual(63); // 60 + '.md'
  });

  it('falls back to a dated name for empty or unusable content', () => {
    const dated = /^Pasted \d{4}-\d{2}-\d{2}\.md$/;
    expect(suggestFilenameFromMarkdown('')).toMatch(dated);
    expect(suggestFilenameFromMarkdown('   \n\t\n')).toMatch(dated);
    expect(suggestFilenameFromMarkdown('***')).toMatch(dated);
  });
});

describe('escapeHtml', () => {
  it('escapes HTML-special characters', () => {
    expect(escapeHtml('<a href="x">&</a>')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
  });

  it('escapes single quotes', () => {
    expect(escapeHtml("it's")).toBe('it&#039;s');
  });

  it('is a no-op for safe strings', () => {
    expect(escapeHtml('plain text 42')).toBe('plain text 42');
  });
});
