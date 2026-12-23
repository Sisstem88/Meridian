# Meridian Architecture

## Design Overview

Meridian organises process intelligence around three local-first layers shared across the web app (`/app/`), the native Tauri 2 desktop binary (`src-tauri/`), and the offline MCP server (`mcp/server.ts`):

1. **Presentation & Interactive Spine Canvas (`src/components/`)**
   - **`SpineCanvas.tsx` & `ProcessShapeNode.tsx`**: Infinite 2D workspace centred vertically around `x = 0` (`External` `x < 0` on the left, neutral `Spine` `x = 0`, `Internal` `x > 0` on the right), with magnetic lane snapping, non-zero SVG bounds (`FlowEdgeLayer.tsx`), orthogonal/river routing, and `SubProcessModal.tsx` for nested workflows.
   - **Modes**: *The Spine* (modelling), *Flow Audit* (step-level ROI ledger & CSV calibration), *Walkthrough* (`StoryModeOverlay.tsx`), and *As-Is / To-Be* (`CompareStudioView.tsx`, lazy-loaded).
   - **Resilience & Theming**: Top-level `ErrorBoundary.tsx` recovery console and lazy-loaded `ThemeStudioModal.tsx` powered by the Sanzo Wada 348-palette engine (`src/store/sanzoWada.ts`).

2. **Pure Domain, Economics & Interchange Engines (`src/utils/`, `src/mcp/`)**
   - **`analytics.ts`**: Recursive process tree analytics computing Lead Time, Process Efficiency %, Boundary Tax (`boundaryCrossings` + `systemHops`), annual GBP cost exposure, branch probability resolution, and critical-path `AND` gateway weighting.
   - **`subprocess.ts`, `diff.ts`, `eventLog.ts`, `issueHooks.ts`**: Cycle-safe nested map hierarchy resolution, As-Is vs To-Be comparison diffs, CSV timestamp calibration, and Jira/Linear/Markdown/Webhook friction generators.
   - **`interchange.ts` & `exporters.ts`**: Bidirectional Mermaid (`flowchart`), OMG BPMN 2.0 XML (`callActivity` + linked `<bpmn:process>`), Visio (`.vsdx`) import, vector SVG/PNG/Markdown, and self-contained single-file Executive HTML Packs.
   - **`meridianMcpCore.ts` + `mcp/server.ts`**: Offline stdio JSON-RPC MCP server bundled cleanly via `esbuild` to `dist-mcp/meridian-mcp.mjs`.

3. **Persistence & Native Desktop Bridge (`src/store/`, `src/utils/desktopFile.ts`, `src-tauri/`)**
   - **Clean Initial State (`src/data/blankWorkspace.ts`)**: New downloads boot cleanly with a single empty `Untitled Process` canvas (`nodes: []`, `edges: []`).
   - **Browser Storage (`src/store/persistence.ts`)**: IndexedDB primary store (`meridian-workspace`) with fast synchronous `localStorage` cache (`meridian.maps.v3`) and per-map undo/redo history stacks (`useMeridianStore.ts`).
   - **Native Tauri 2 Shell (`src-tauri/`)**: Wraps the compiled `dist/` frontend with offline-bundled WOFF2 fonts (`src/assets/fonts/`), `.meridian` OS file associations, single-instance launch-file forwarding (`take_launch_file` / `meridian://open-file`), and native OS Save/Open dialogues via `tauri-plugin-dialog` and `tauri-plugin-fs`.
