import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useZoom } from '../useZoom';

describe('useZoom', () => {
  it('starts at 1.0 by default', () => {
    const { result } = renderHook(() => useZoom());
    expect(result.current.zoomLevel).toBe(1);
    expect(result.current.zoomPercentage).toBe('100%');
  });

  it('zoomIn increments by 0.1 (rounded)', () => {
    const { result } = renderHook(() => useZoom());
    act(() => result.current.zoomIn());
    expect(result.current.zoomLevel).toBeCloseTo(1.1, 10);
    expect(result.current.zoomPercentage).toBe('110%');
  });

  it('zoomOut decrements by 0.1 (rounded)', () => {
    const { result } = renderHook(() => useZoom());
    act(() => result.current.zoomOut());
    expect(result.current.zoomLevel).toBeCloseTo(0.9, 10);
    expect(result.current.zoomPercentage).toBe('90%');
  });

  it('resetZoom returns to 1.0', () => {
    const { result } = renderHook(() => useZoom({ initialZoom: 1.5 }));
    expect(result.current.zoomLevel).toBe(1.5);
    act(() => result.current.resetZoom());
    expect(result.current.zoomLevel).toBe(1);
  });

  it('clamps at the max zoom (3.0)', () => {
    const { result } = renderHook(() => useZoom({ initialZoom: 3 }));
    act(() => result.current.zoomIn());
    act(() => result.current.zoomIn());
    expect(result.current.zoomLevel).toBe(3);
  });

  it('clamps at the min zoom (0.5)', () => {
    const { result } = renderHook(() => useZoom({ initialZoom: 0.5 }));
    act(() => result.current.zoomOut());
    act(() => result.current.zoomOut());
    expect(result.current.zoomLevel).toBe(0.5);
  });

  it('respects custom min/max/step', () => {
    const { result } = renderHook(() =>
      useZoom({ initialZoom: 1, minZoom: 0.8, maxZoom: 1.2, zoomStep: 0.2 }),
    );
    act(() => result.current.zoomIn());
    expect(result.current.zoomLevel).toBeCloseTo(1.2, 10);
    act(() => result.current.zoomIn());
    expect(result.current.zoomLevel).toBe(1.2); // clamped
  });

  it('invokes onZoomChange on every update', () => {
    const onZoomChange = vi.fn();
    const { result } = renderHook(() => useZoom({ onZoomChange }));
    act(() => result.current.zoomIn());
    expect(onZoomChange).toHaveBeenCalledWith(1.1);
    act(() => result.current.resetZoom());
    expect(onZoomChange).toHaveBeenLastCalledWith(1);
  });

  it('setZoomLevel directly clamps and rounds to 1dp', () => {
    const { result } = renderHook(() => useZoom());
    act(() => result.current.setZoomLevel(5));
    expect(result.current.zoomLevel).toBe(3);
    act(() => result.current.setZoomLevel(0.1));
    expect(result.current.zoomLevel).toBe(0.5);
    act(() => result.current.setZoomLevel(1.23));
    expect(result.current.zoomLevel).toBe(1.2);
  });

  it('handles Cmd/Ctrl + "+" as zoom in', () => {
    const { result } = renderHook(() => useZoom());
    act(() => {
      const ev = new KeyboardEvent('keydown', { key: '+', metaKey: true, bubbles: true });
      document.dispatchEvent(ev);
    });
    expect(result.current.zoomLevel).toBeCloseTo(1.1, 10);
  });

  it('handles Cmd/Ctrl + "-" as zoom out', () => {
    const { result } = renderHook(() => useZoom());
    act(() => {
      const ev = new KeyboardEvent('keydown', { key: '-', ctrlKey: true, bubbles: true });
      document.dispatchEvent(ev);
    });
    expect(result.current.zoomLevel).toBeCloseTo(0.9, 10);
  });

  it('handles Cmd/Ctrl + "0" as zoom reset', () => {
    const { result } = renderHook(() => useZoom({ initialZoom: 1.6 }));
    act(() => {
      const ev = new KeyboardEvent('keydown', { key: '0', metaKey: true, bubbles: true });
      document.dispatchEvent(ev);
    });
    expect(result.current.zoomLevel).toBe(1);
  });

  it('ignores key presses without the modifier', () => {
    const { result } = renderHook(() => useZoom());
    act(() => {
      const ev = new KeyboardEvent('keydown', { key: '+', bubbles: true });
      document.dispatchEvent(ev);
    });
    expect(result.current.zoomLevel).toBe(1);
  });
});
