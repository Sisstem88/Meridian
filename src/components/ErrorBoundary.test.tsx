// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SAMPLE_MAPS } from '../data/sampleMaps';
import { STORAGE_KEYS } from '../store/persistence';
import { ErrorBoundary } from './ErrorBoundary';

function CrashingChild({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error('Simulated canvas crash');
  }
  return <div>Workspace healthy</div>;
}

describe('ErrorBoundary', () => {
  const originalLocation = window.location;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: originalLocation,
    });
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  it('renders children normally when no error is thrown', () => {
    render(
      <ErrorBoundary>
        <CrashingChild shouldThrow={false} />
      </ErrorBoundary>
    );

    expect(screen.getByText('Workspace healthy')).toBeTruthy();
  });

  it('captures a render crash and shows recovery controls with error details', () => {
    render(
      <ErrorBoundary>
        <CrashingChild shouldThrow />
      </ErrorBoundary>
    );

    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('Simulated canvas crash')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Download Emergency Workspace JSON' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reload Meridian' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reset Workspace' })).toBeTruthy();
  });

  it('exports saved maps from localStorage as a .meridian.json download', async () => {
    const customMaps = [{ ...SAMPLE_MAPS[0], id: 'custom-map-1', title: 'Emergency Custom Map' }];
    localStorage.setItem(STORAGE_KEYS.maps, JSON.stringify(customMaps));

    let capturedBlob: Blob | null = null;
    URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => {
      capturedBlob = blob as Blob;
      return 'blob:meridian-emergency';
    });
    URL.revokeObjectURL = vi.fn();

    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(
      <ErrorBoundary>
        <CrashingChild shouldThrow />
      </ErrorBoundary>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Download Emergency Workspace JSON' }));

    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(capturedBlob).not.toBeNull();

    const downloadedText = await capturedBlob!.text();
    const parsed = JSON.parse(downloadedText) as { suite: string; version: number; maps: typeof customMaps };
    expect(parsed.suite).toBe('SISSTEM88-MERIDIAN');
    expect(parsed.version).toBe(2);
    expect(parsed.maps).toHaveLength(1);
    expect(parsed.maps[0].id).toBe('custom-map-1');
    expect(parsed.maps[0].title).toBe('Emergency Custom Map');
  });

  it('falls back to a blank workspace for emergency download when localStorage is empty or corrupt', async () => {
    localStorage.setItem(STORAGE_KEYS.maps, '{corrupt-json');

    let capturedBlob: Blob | null = null;
    URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => {
      capturedBlob = blob as Blob;
      return 'blob:meridian-fallback';
    });
    URL.revokeObjectURL = vi.fn();

    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(
      <ErrorBoundary>
        <CrashingChild shouldThrow />
      </ErrorBoundary>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Download Emergency Workspace JSON' }));

    const downloadedText = await capturedBlob!.text();
    const parsed = JSON.parse(downloadedText) as { maps: typeof SAMPLE_MAPS };
    expect(parsed.maps).toHaveLength(1);
    expect(parsed.maps[0].id).toBe('map-workspace-1');
    expect(parsed.maps[0].nodes).toEqual([]);
    expect(parsed.maps[0].edges).toEqual([]);
  });

  it('reloads the page when Reload Meridian is clicked', () => {
    const reloadSpy = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: { ...originalLocation, reload: reloadSpy },
    });

    render(
      <ErrorBoundary>
        <CrashingChild shouldThrow />
      </ErrorBoundary>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Reload Meridian' }));
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it('clears meridian.maps.v3 and meridian.activeMapId.v3 and reloads on Reset Workspace', () => {
    localStorage.setItem(STORAGE_KEYS.maps, JSON.stringify(SAMPLE_MAPS));
    localStorage.setItem(STORAGE_KEYS.activeMapId, SAMPLE_MAPS[0].id);

    const reloadSpy = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: { ...originalLocation, reload: reloadSpy },
    });

    render(
      <ErrorBoundary>
        <CrashingChild shouldThrow />
      </ErrorBoundary>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Reset Workspace' }));

    expect(localStorage.getItem('meridian.maps.v3')).toBeNull();
    expect(localStorage.getItem('meridian.activeMapId.v3')).toBeNull();
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });
});
