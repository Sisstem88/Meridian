# Meridian

A zero-backend, local-first vertical-spine process mapping and operational economics studio built with React 18, TypeScript, and Vite.

## Core Capabilities

- **Dual-Territory Spine Canvas**: Separates **External** (`EXT`, left wash) and **Internal** (`INT`, right canvas) across a single central **Meridian** balance line (`x = 0`), with automatic cross-boundary diamond markers and edge routing.
- **Minimal-Noise BPMN 2.0 Visual Grammar**: Events (`Start`, `Intermediate`, `End`), Gateways (`XOR ×`, `AND +`, `OR ○`), Task classifications (`Manual`, `Automated`, `Rule`, `Loop`), folded Data Objects, and Semantic Flows (`Sequence`, `Default`, `Message`, `Association`, `Friction`).
- **Branch-Aware Economics & As-Is vs To-Be Compare Studio**: Computes End-to-End Lead Time, Process Efficiency %, Boundary Tax (`boundaryCrossings` + `systemHops`), and annual GBP exposure with `XOR`/`OR` branch probabilities, `AND` critical-path parallel weighting, and side-by-side baseline diffing.
- **Review Governance & Operational Calibration**: *Draft → In Review → Approved* workflow locks, CSV event-log timestamp calibration (`touchMinutes` / `waitMinutes`), and Friction Bottleneck ticket/webhook exports (Jira, Linear, Slack, Webhook).
- **Zero-Backend Interchange & Offline MCP**: Bidirectional Mermaid (`flowchart`), OMG BPMN 2.0 XML (`.bpmn`), Visio (`.vsdx`) import, self-contained single-file Executive HTML Packs, SVG/PNG/Markdown exports, and an offline `dist-mcp/meridian-mcp.mjs` JSON-RPC MCP server.

## Theme Studio & Sanzo Wada Colour Engine

**Sanzo Wada themes are now available in Meridian Theme Studio:**

- **Gallery Filter (`Sanzo Wada`)**: `7` contrast-verified curated presets (`4` Dark Ink + `3` warm Washi Paper) derived from Sanzo Wada's *A Dictionary of Colour Combinations* (`dictionary-of-colour-combinations`, MIT licence).
- **Progressive Disclosure Custom Seeder**: Expand `Seed from Palette · Sanzo Wada (348)` inside **Custom Builder** to browse all `348` 2-, 3-, and 4-colour combinations filtered by pigment family and swatch count, flip between **Dark Ink ↔ Washi Paper** canvas surfaces while keeping pigment undertones and protecting semantic `danger`/`success`/`warning` visibility, and cycle role assignments with **Rotate Swatch Roles**.
- **Portable Suite Theme JSON (`TOML / JSON`)**: Export/import lightweight `meridian.suite-theme.v1` palettes with per-app adapters targeting **Parallax**, **Loom**, and **Apogee**.

## Development

```bash
npm install
npm test        # Vitest suite (13 suites, 42 tests)
npm run build   # tsc + Vite bundle + offline MCP build
npm run dev     # Start local dev server
```
