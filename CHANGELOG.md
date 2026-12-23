# Changelog

All notable changes to **Meridian** are documented in this file.

The format loosely follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [1.0.0] — 2026-12-23

### Added
- **Dual-Territory Vertical Spine Canvas**: Splits External actions (left) from Internal operations (right) across a balanced vertical spine (`x = 0`), with zoomed-to-fit spine centring, magnetic alignment, orthogonally and river-routed edges, and minimal-noise BPMN 2.0 stages (events, gateways, tasks, data objects, and collapsed sub-processes).
- **Nested Sub-Processes & Flow Drill-Down**: Floating interactive sub-canvas window with cycle-safe linking, breadcrumb navigation, recursive operational economics rollup, expandable Flow Audit sub-rows, and Walkthrough step-in.
- **Live Operational Economics & As-Is vs To-Be Compare Studio**: Computes End-to-End Lead Time, Process Efficiency %, Boundary Tax, and annual GBP exposure factoring in branch weights and parallel critical paths, alongside side-by-side As-Is / To-Be scenario diffing.
- **Governance, Calibration & Interchange**: *Draft → In Review → Approved* soft-locks, CSV event-log duration calibration, Friction Hook exports (Jira, Linear, Slack, Webhook), Mermaid & BPMN 2.0 XML round-tripping, Visio (`.vsdx`) import, single-file Executive HTML Packs, PNG/SVG/Markdown exports, and offline JSON-RPC MCP server (`dist-mcp/meridian-mcp.mjs`).
- **Sanzo Wada Theme Studio**: Contrast-verified Dark Ink and Washi Paper presets plus all 348 two-, three-, and four-colour combinations with role rotation and portable `meridian.suite-theme.v1` suite exports.
- **Native Desktop App & Web App Parity**: Tauri 2 desktop builds for macOS (`.dmg`), Windows (`.exe` / `.msi`), and Linux (`.AppImage` / `.deb` / `.rpm`), offline bundled UI fonts, native `.meridian` file open/save/associations, empty initial workspace startup, and browser `/app/` hosting under GNU GPLv3.
