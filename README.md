<div align="center">

<img src="assets/meridian_logo.svg" alt="Meridian Logo" width="100" height="100" />

# Meridian

**Process mapping designed around a single truth: the straighter your workflow, the more efficient it is.**

[Website](https://sisstem88.github.io/Meridian/) &middot; [Live Web App](https://sisstem88.github.io/Meridian/app/) &middot; [Releases](https://github.com/Sisstem88/Meridian/releases) &middot; [Changelog](CHANGELOG.md) &middot; [Architecture](docs/ARCHITECTURE.md) &middot; [Contributing](CONTRIBUTING.md) &middot; [Security](SECURITY.md) &middot; [Licence](LICENSE)

</div>

---

Messy processes behave like winding rivers—sprawling across wide swimlanes into slow detours where handoffs get lost. Meridian brings order around a single vertical spine.

The closer your steps stay to this centre line, the faster and cleaner the work moves. Every extension out into external or internal territory represents friction, wait times, and operational cost. Meridian gives you the spatial clarity to spot those bends, straighten the flow, and cut out the bloat.

## How Meridian Works

Instead of sprawling horizontal swimlanes, Meridian splits external customer actions on the left from internal operations on the right across a single central spine. Every cross-boundary handoff is marked automatically, making it immediately obvious where work leaves the main channel and starts to drag.

Process modelling stays clean and readable through minimal-noise BPMN 2.0. You get the core building blocks you actually need—start, intermediate, and end events, XOR, AND, and OR gateways, manual, automated, rule, and loop tasks, folded data objects, and dedicated friction flows—without cluttering the canvas.

## Live Process Economics & Compare Studio

As you build or refine a map, Meridian calculates your operational economics live. It measures end-to-end lead time, process efficiency, handoff boundary tax, and annual GBP cost exposure automatically, factoring in branch probabilities and parallel paths so your numbers reflect how work really flows.

When you are ready to redesign a broken workflow, the As-Is vs To-Be Compare Studio lets you place your current process side by side with your proposed improvement. You can diff the two versions directly and prove the time and cost savings before rolling out any changes.

## Governance, Calibration & Interchange

Meridian keeps process changes controlled by moving diagrams through Draft, In Review, and Approved workflow locks. Rather than guessing how long steps take, you can calibrate touch and wait durations from real CSV event logs and send friction bottlenecks straight out to Jira, Linear, Slack, or custom webhooks.

It also works cleanly alongside the tools you already use. Meridian supports bidirectional Mermaid flowcharts, imports `.bpmn` and Visio (`.vsdx`) files, and exports to SVG, PNG, Markdown, or standalone single-file Executive HTML Packs. For local AI workflows, it ships with an offline MCP server (`dist-mcp/meridian-mcp.mjs`) so local AI tools can read and build process models with zero cloud dependencies.

## Theme Studio & Sanzo Wada Colour Engine

Meridian includes a contrast-verified Theme Studio inspired by Sanzo Wada's *A Dictionary of Colour Combinations*. You can start with curated Dark Ink and warm Washi Paper presets tuned for long mapping sessions, or open the Custom Builder to browse all 348 two-, three-, and four-colour combinations by pigment family and swatch count. You can flip between dark and light canvas surfaces while preserving pigment undertones, protecting semantic status contrast, and rotating swatch roles—or export portable suite themes to share across Parallax, Loom, and Apogee.

## Local-First Architecture

Meridian runs locally on your machine with no backend, no accounts, no cloud storage, and no tracking. Your process maps, operational figures, and themes stay completely on your device until you choose to export them.

---

## Quick Start

### Native Desktop App (Recommended for Offline Work)
Download the installer for **macOS** (`.dmg`), **Windows** (`.exe` / `.msi`), or **Linux** (`.AppImage` / `.deb` / `.rpm`) from **[GitHub Releases](https://github.com/Sisstem88/Meridian/releases)**.

### Browser Web App (Zero Install)
Launch the **[Live Web App](https://sisstem88.github.io/Meridian/app/)** directly in your browser (`IndexedDB` + `localStorage` with `ErrorBoundary` emergency JSON backup).

### Local Source, Desktop Dev & Offline MCP

```bash
git clone https://github.com/Sisstem88/Meridian.git
cd Meridian
npm install

npm test             # Run Vitest suite (16 suites, 59 tests)
npm run test:rust    # Run Tauri Rust tests
npm run dev          # Start web dev server with workspace sync (http://localhost:5173)
npm run dev:desktop  # Launch native Tauri desktop app in dev mode
npm run build        # Typecheck + Vite web bundle + offline MCP build
npm run build:desktop # Package native desktop installers (.dmg / .exe / .AppImage)
```

---

## Licence

Released under the [GNU General Public License v3.0](LICENSE). Includes the MIT-licensed [`dictionary-of-colour-combinations`](https://github.com/mattdesl/dictionary-of-colour-combinations) dataset for the Sanzo Wada Colour Engine.
