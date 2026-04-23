import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_PREFS,
  PREFERENCES_STORAGE_KEY,
  loadPreferences,
  usePreferences,
} from '../usePreferences';

describe('usePreferences', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('starts with the documented defaults', () => {
    const { result } = renderHook(() => usePreferences());
    expect(result.current.prefs).toEqual(DEFAULT_PREFS);
    expect(DEFAULT_PREFS).toEqual({
      theme: 'default',
      zoom: 1,
      sidebarOpen: false,
      sidebarWidth: 240,
      autosize: false,
    });
  });

  it('setPref updates state and persists to localStorage', () => {
    const { result } = renderHook(() => usePreferences());
    act(() => result.current.setPref('theme', 'sage'));
    expect(result.current.prefs.theme).toBe('sage');

    const stored = JSON.parse(localStorage.getItem(PREFERENCES_STORAGE_KEY)!);
    expect(stored.theme).toBe('sage');
  });

  it('setPref updates zoom / sidebar / autosize independently', () => {
    const { result } = renderHook(() => usePreferences());
    act(() => result.current.setPref('zoom', 1.4));
    act(() => result.current.setPref('sidebarOpen', true));
    act(() => result.current.setPref('sidebarWidth', 320));
    act(() => result.current.setPref('autosize', true));
    expect(result.current.prefs).toEqual({
      theme: 'default',
      zoom: 1.4,
      sidebarOpen: true,
      sidebarWidth: 320,
      autosize: true,
    });
  });

  it('falls back to defaults if localStorage JSON is corrupt', () => {
    localStorage.setItem(PREFERENCES_STORAGE_KEY, 'not{valid]json');
    const { result } = renderHook(() => usePreferences());
    expect(result.current.prefs).toEqual(DEFAULT_PREFS);
  });

  it('ignores unknown theme values in stored prefs', () => {
    localStorage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({ theme: 'hyper-purple', zoom: 1.3 }),
    );
    const { result } = renderHook(() => usePreferences());
    expect(result.current.prefs.theme).toBe(DEFAULT_PREFS.theme);
    expect(result.current.prefs.zoom).toBe(1.3);
  });

  it('coerces non-numeric zoom to the default', () => {
    localStorage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({ theme: 'default', zoom: 'huge' }),
    );
    const { result } = renderHook(() => usePreferences());
    expect(result.current.prefs.zoom).toBe(DEFAULT_PREFS.zoom);
  });

  it('a second mount reads the persisted state', () => {
    const first = renderHook(() => usePreferences());
    act(() => first.result.current.setPref('theme', 'cobalt'));
    act(() => first.result.current.setPref('zoom', 1.2));
    first.unmount();

    const second = renderHook(() => usePreferences());
    expect(second.result.current.prefs.theme).toBe('cobalt');
    expect(second.result.current.prefs.zoom).toBe(1.2);
  });

  it('loadPreferences returns defaults for missing storage', () => {
    expect(loadPreferences()).toEqual(DEFAULT_PREFS);
  });
});
