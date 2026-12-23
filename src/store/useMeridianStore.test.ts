// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { SAMPLE_MAPS } from '../data/sampleMaps';
import { STORAGE_KEYS } from './persistence';
import { useMeridianStore } from './useMeridianStore';

describe('useMeridianStore — per-map undo, coalesced typing & storage error surfacing', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(STORAGE_KEYS.maps, JSON.stringify(SAMPLE_MAPS));
    localStorage.setItem(STORAGE_KEYS.activeMapId, SAMPLE_MAPS[0].id);
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('preserves independent undo/redo stacks across map switches and coalesces rapid typing', () => {
    const { result } = renderHook(() => useMeridianStore());
    const firstMapId = result.current.maps[0].id;
    const secondMapId = result.current.maps[1].id;
    const node0Id = result.current.maps[0].nodes[0].id;
    const originalTitle = result.current.maps[0].nodes[0].title;

    // Rapid keystrokes on first map coalesce within 800ms window into one undo step
    act(() => {
      result.current.mutateActiveMap(
        (cur) => ({
          ...cur,
          nodes: cur.nodes.map((n) => (n.id === node0Id ? { ...n, title: 'Step A' } : n)),
        }),
        { coalesceKey: `node:${node0Id}:title` }
      );
      vi.advanceTimersByTime(200);
      result.current.mutateActiveMap(
        (cur) => ({
          ...cur,
          nodes: cur.nodes.map((n) => (n.id === node0Id ? { ...n, title: 'Step AB' } : n)),
        }),
        { coalesceKey: `node:${node0Id}:title` }
      );
      vi.advanceTimersByTime(200);
      result.current.mutateActiveMap(
        (cur) => ({
          ...cur,
          nodes: cur.nodes.map((n) => (n.id === node0Id ? { ...n, title: 'Step ABC' } : n)),
        }),
        { coalesceKey: `node:${node0Id}:title` }
      );
    });

    expect(result.current.activeMap.nodes[0].title).toBe('Step ABC');

    // Switch to second map, make an edit, then switch back — first map's undo stack must remain intact
    act(() => {
      result.current.selectMap(secondMapId);
    });
    expect(result.current.activeMapId).toBe(secondMapId);
    expect(result.current.canUndo).toBe(false);

    act(() => {
      result.current.mutateActiveMap((cur) => ({ ...cur, title: 'Modified Second' }));
    });
    expect(result.current.canUndo).toBe(true);

    act(() => {
      result.current.selectMap(firstMapId);
    });
    expect(result.current.canUndo).toBe(true);

    // Single Ctrl+Z reverts the entire coalesced burst back to originalTitle
    act(() => {
      result.current.undo();
    });
    expect(result.current.activeMap.nodes[0].title).toBe(originalTitle);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(true);

    // Flushing coalescing window starts a fresh undo snapshot even inside 800ms
    act(() => {
      result.current.mutateActiveMap(
        (cur) => ({
          ...cur,
          nodes: cur.nodes.map((n) => (n.id === node0Id ? { ...n, title: 'Draft 1' } : n)),
        }),
        { coalesceKey: `node:${node0Id}:title` }
      );
      result.current.flushHistoryCoalescing();
      result.current.mutateActiveMap(
        (cur) => ({
          ...cur,
          nodes: cur.nodes.map((n) => (n.id === node0Id ? { ...n, title: 'Draft 2' } : n)),
        }),
        { coalesceKey: `node:${node0Id}:title` }
      );
    });
    act(() => {
      result.current.undo();
    });
    expect(result.current.activeMap.nodes[0].title).toBe('Draft 1');
  });

  it('invokes onError when storage quota fails rather than swallowing errors silently', async () => {
    const onError = vi.fn();
    const setItemSpy = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('QuotaExceededError');
      });

    renderHook(() => useMeridianStore({ onError }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(setItemSpy).toHaveBeenCalled();
    expect(onError).toHaveBeenCalled();
  });
});
