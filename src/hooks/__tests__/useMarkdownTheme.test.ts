import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useMarkdownTheme } from '../useMarkdownTheme';

const STORAGE_KEY = 'markdoc-md-theme';

describe('useMarkdownTheme', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('defaults to "default" when no value is stored', () => {
    const { result } = renderHook(() => useMarkdownTheme());
    expect(result.current[0]).toBe('default');
  });

  it('restores a valid theme from localStorage', () => {
    localStorage.setItem(STORAGE_KEY, 'cobalt');
    const { result } = renderHook(() => useMarkdownTheme());
    expect(result.current[0]).toBe('cobalt');
  });

  it('ignores invalid stored values and falls back to "default"', () => {
    localStorage.setItem(STORAGE_KEY, 'neon-pink');
    const { result } = renderHook(() => useMarkdownTheme());
    expect(result.current[0]).toBe('default');
  });

  it('persists the theme to localStorage when it changes', () => {
    const { result } = renderHook(() => useMarkdownTheme());
    act(() => result.current[1]('sage'));
    expect(localStorage.getItem(STORAGE_KEY)).toBe('sage');
  });

  it('cycles through all five themes', () => {
    const themes: Array<'default' | 'cobalt' | 'sage' | 'amber' | 'slate'> = [
      'default',
      'cobalt',
      'sage',
      'amber',
      'slate',
    ];
    const { result } = renderHook(() => useMarkdownTheme());
    for (const t of themes) {
      act(() => result.current[1](t));
      expect(result.current[0]).toBe(t);
      expect(localStorage.getItem(STORAGE_KEY)).toBe(t);
    }
  });

  it('a second renderHook reads the persisted value', () => {
    const first = renderHook(() => useMarkdownTheme());
    act(() => first.result.current[1]('amber'));
    first.unmount();

    const second = renderHook(() => useMarkdownTheme());
    expect(second.result.current[0]).toBe('amber');
  });
});
