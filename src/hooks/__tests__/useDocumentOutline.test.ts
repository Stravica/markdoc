import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useDocumentOutline } from '../useDocumentOutline';

describe('useDocumentOutline', () => {
  it('returns an empty outline for empty content', () => {
    const { result } = renderHook(() => useDocumentOutline(''));
    expect(result.current).toEqual([]);
  });

  it('extracts a single h1 heading with the correct level and id', () => {
    const { result } = renderHook(() =>
      useDocumentOutline('<h1>Introduction</h1><p>Body text.</p>'),
    );
    expect(result.current).toEqual([{ id: 'introduction', level: 1, text: 'Introduction' }]);
  });

  it('extracts headings of all levels in document order', () => {
    const html =
      '<h1>One</h1><p>p</p><h2>Two</h2><h3>Three</h3><h4>Four</h4><h5>Five</h5><h6>Six</h6>';
    const { result } = renderHook(() => useDocumentOutline(html));
    expect(result.current.map((h) => h.level)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(result.current.map((h) => h.text)).toEqual([
      'One',
      'Two',
      'Three',
      'Four',
      'Five',
      'Six',
    ]);
  });

  it('produces unique ids for duplicate heading text', () => {
    const html = '<h1>Overview</h1><h2>Overview</h2><h3>Overview</h3>';
    const { result } = renderHook(() => useDocumentOutline(html));
    const ids = result.current.map((h) => h.id);
    expect(ids).toEqual(['overview', 'overview-1', 'overview-2']);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('slugifies punctuation and multiple spaces consistently', () => {
    const html = "<h1>Hello, World!</h1><h2>It's   a test</h2>";
    const { result } = renderHook(() => useDocumentOutline(html));
    expect(result.current[0].id).toBe('hello-world');
    expect(result.current[1].id).toBe('its-a-test');
  });

  it('drops headings whose trimmed text is empty', () => {
    const html = '<h1>   </h1><h2>Real</h2>';
    const { result } = renderHook(() => useDocumentOutline(html));
    expect(result.current).toEqual([{ id: 'real', level: 2, text: 'Real' }]);
  });

  it('preserves nested hierarchy as a flat array with correct levels', () => {
    const html = `
      <h1>Root</h1>
      <h2>Child</h2>
      <h3>Grandchild</h3>
      <h2>Another child</h2>
    `;
    const { result } = renderHook(() => useDocumentOutline(html));
    expect(result.current.map((h) => ({ level: h.level, text: h.text }))).toEqual([
      { level: 1, text: 'Root' },
      { level: 2, text: 'Child' },
      { level: 3, text: 'Grandchild' },
      { level: 2, text: 'Another child' },
    ]);
  });
});
