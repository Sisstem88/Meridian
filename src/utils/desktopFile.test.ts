// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildSaveFilters,
  extractFileBasename,
  isTauriDesktop,
  pickWorkflowFile,
  saveBlobWithNativeOrBrowser,
} from './desktopFile';

const saveMock = vi.fn();
const openMock = vi.fn();
const writeFileMock = vi.fn();
const readFileMock = vi.fn();

vi.mock('@tauri-apps/plugin-dialog', () => ({
  save: (...args: unknown[]) => saveMock(...args),
  open: (...args: unknown[]) => openMock(...args),
}));

vi.mock('@tauri-apps/plugin-fs', () => ({
  writeFile: (...args: unknown[]) => writeFileMock(...args),
  readFile: (...args: unknown[]) => readFileMock(...args),
}));

describe('desktopFile native Tauri & browser helpers', () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  afterEach(() => {
    delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.clearAllMocks();
  });

  it('detects Tauri runtime and maps save filters & basenames across POSIX and Windows paths', () => {
    expect(isTauriDesktop()).toBe(false);
    (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};
    expect(isTauriDesktop()).toBe(true);

    expect(extractFileBasename('C:\\Users\\james\\flows\\ops.meridian')).toBe('ops.meridian');
    expect(extractFileBasename('/home/james/flows/kyc.bpmn')).toBe('kyc.bpmn');

    expect(buildSaveFilters('workspace.meridian')).toEqual([
      { name: 'Meridian Workspace', extensions: ['meridian'] },
    ]);
    expect(buildSaveFilters('pack.html')).toEqual([
      { name: 'Executive HTML Pack', extensions: ['html'] },
    ]);
    expect(buildSaveFilters('diagram.png')).toEqual([
      { name: 'PNG Image', extensions: ['png'] },
    ]);
  });

  it('uses browser anchor downloads when outside Tauri', async () => {
    const createSpy = vi.fn(() => 'blob:meridian-test');
    URL.createObjectURL = createSpy;
    URL.revokeObjectURL = vi.fn();

    const blob = new Blob(['{"maps":[]}'], { type: 'application/json' });
    const saved = await saveBlobWithNativeOrBrowser(blob, 'workspace.meridian');

    expect(saved).toBe(true);
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(saveMock).not.toHaveBeenCalled();
    expect(await pickWorkflowFile()).toBeNull();
  });

  it('uses native Tauri dialog + fs writeFile/readFile when inside desktop runtime', async () => {
    (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};

    saveMock.mockResolvedValueOnce('/tmp/my-process.meridian');
    writeFileMock.mockResolvedValueOnce(undefined);

    const blob = new Blob(['{"suite":"SISSTEM88-MERIDIAN"}'], { type: 'application/json' });
    const saved = await saveBlobWithNativeOrBrowser(blob, 'workspace.meridian');
    expect(saved).toBe(true);
    expect(saveMock).toHaveBeenCalledWith({
      defaultPath: 'workspace.meridian',
      filters: [{ name: 'Meridian Workspace', extensions: ['meridian'] }],
    });
    expect(writeFileMock).toHaveBeenCalledTimes(1);

    openMock.mockResolvedValueOnce('/tmp/imported-map.meridian');
    readFileMock.mockResolvedValueOnce(new Uint8Array([123, 125]));
    const opened = await pickWorkflowFile();
    expect(opened?.name).toBe('imported-map.meridian');
    expect(Array.from(opened?.bytes ?? [])).toEqual([123, 125]);
  });
});
