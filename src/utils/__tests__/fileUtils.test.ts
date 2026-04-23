import { describe, expect, it } from 'vitest';
import { escapeHtml, sanitizeFilename } from '../fileUtils';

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
