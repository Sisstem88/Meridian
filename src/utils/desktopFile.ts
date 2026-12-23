export interface NativeFileFilter {
  name: string;
  extensions: string[];
}

export interface LoadedDesktopFile {
  name: string;
  bytes: Uint8Array;
}

const WORKFLOW_OPEN_FILTERS: NativeFileFilter[] = [
  {
    name: 'Meridian & Workflow Files',
    extensions: ['meridian', 'json', 'mmd', 'mermaid', 'bpmn', 'xml', 'vsdx'],
  },
];

const SAVE_FILTER_MAP: Record<string, NativeFileFilter> = {
  meridian: { name: 'Meridian Workspace', extensions: ['meridian'] },
  json: { name: 'JSON Data', extensions: ['json'] },
  html: { name: 'Executive HTML Pack', extensions: ['html'] },
  png: { name: 'PNG Image', extensions: ['png'] },
  svg: { name: 'SVG Vector Image', extensions: ['svg'] },
  mmd: { name: 'Mermaid Flowchart', extensions: ['mmd'] },
  bpmn: { name: 'BPMN 2.0 XML', extensions: ['bpmn'] },
  md: { name: 'Markdown Specification', extensions: ['md'] },
};

/**
 * Returns true when running inside the Tauri desktop shell rather than a browser tab.
 */
export function isTauriDesktop(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
  );
}

/**
 * Extracts the filename portion from a POSIX or Windows path.
 */
export function extractFileBasename(filePath: string): string {
  return filePath.split(/[/\\]/).pop() || 'workspace.meridian';
}

/**
 * Maps an output filename extension to Tauri native Save dialog filters.
 */
export function buildSaveFilters(filename: string): NativeFileFilter[] {
  const lower = filename.toLowerCase();
  const ext = lower.includes('.') ? lower.split('.').pop() || '' : '';
  const match = SAVE_FILTER_MAP[ext];
  return match ? [match] : [{ name: 'All Files', extensions: ['*'] }];
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function readBlobBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  return new Uint8Array(await new Response(blob).arrayBuffer());
}

/**
 * Reads a browser File into raw bytes cleanly across real browsers and JSDOM mocks.
 */
export async function readBrowserFileAsBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') {
    return new Uint8Array(await file.arrayBuffer());
  }
  const text = await file.text();
  return new TextEncoder().encode(text);
}

/**
 * Saves an exported Blob either through Tauri's native OS Save dialog or via browser download.
 */
export async function saveBlobWithNativeOrBrowser(
  blob: Blob,
  filename: string
): Promise<boolean> {
  if (!isTauriDesktop()) {
    triggerBrowserDownload(blob, filename);
    return true;
  }

  const [{ save }, { writeFile }] = await Promise.all([
    import('@tauri-apps/plugin-dialog'),
    import('@tauri-apps/plugin-fs'),
  ]);

  const targetPath = await save({
    defaultPath: filename,
    filters: buildSaveFilters(filename),
  });

  if (!targetPath) {
    return false;
  }

  const bytes = await readBlobBytes(blob);
  await writeFile(targetPath, bytes);
  return true;
}

/**
 * Prompts a native OS Open dialog in Tauri desktop and returns the chosen file name and bytes.
 */
export async function pickWorkflowFile(): Promise<LoadedDesktopFile | null> {
  if (!isTauriDesktop()) {
    return null;
  }

  const [{ open }, { readFile }] = await Promise.all([
    import('@tauri-apps/plugin-dialog'),
    import('@tauri-apps/plugin-fs'),
  ]);

  const selected = await open({
    multiple: false,
    filters: WORKFLOW_OPEN_FILTERS,
  });

  const targetPath = Array.isArray(selected) ? selected[0] : selected;
  if (!targetPath) {
    return null;
  }

  const bytes = await readFile(targetPath);
  return {
    name: extractFileBasename(targetPath),
    bytes,
  };
}

/**
 * Subscribes to native file-open events and consumes any launch file passed on desktop startup.
 */
export function wireDesktopFileOpen(
  onOpenFile: (file: LoadedDesktopFile) => void
): () => void {
  if (!isTauriDesktop()) {
    return () => {};
  }

  let disposed = false;
  let unlistenFn: (() => void) | null = null;

  void (async () => {
    const [{ invoke }, { listen }] = await Promise.all([
      import('@tauri-apps/api/core'),
      import('@tauri-apps/api/event'),
    ]);

    if (disposed) return;

    const initial = await invoke<LoadedDesktopFile | null>('take_launch_file');
    if (!disposed && initial && Array.isArray(initial.bytes)) {
      onOpenFile({
        name: initial.name,
        bytes: new Uint8Array(initial.bytes),
      });
    }

    const unlisten = await listen<LoadedDesktopFile>('meridian://open-file', (event) => {
      if (disposed || !event.payload) return;
      onOpenFile({
        name: event.payload.name,
        bytes: new Uint8Array(event.payload.bytes),
      });
    });

    if (disposed) {
      unlisten();
    } else {
      unlistenFn = unlisten;
    }
  })().catch(() => {
    // Non-fatal if desktop bridge is unavailable during teardown
  });

  return () => {
    disposed = true;
    unlistenFn?.();
  };
}
