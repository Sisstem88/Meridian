# Contributing to Meridian

Thank you for contributing to Meridian! This guide covers local prerequisites, project layout, and verification commands.

---

## Prerequisites

1. **Node.js**: v22 LTS or newer (`node -v`) and `npm`
2. **Rust Toolchain**: Stable `1.77.2+` with `cargo` (`rustc --version`) for desktop builds and Rust tests
3. **Linux System Libraries** (for Tauri 2 desktop compilation on Ubuntu/Debian):
   ```bash
   sudo apt-get update && sudo apt-get install -y \
     libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev \
     patchelf libsoup-3.0-dev libjavascriptcoregtk-4.1-dev
   ```

---

## Local Development

```bash
git clone https://github.com/Sisstem88/Meridian.git
cd Meridian
npm install
```

### Common Commands

1. **Web Development Server**:
   ```bash
   npm run dev
   ```
2. **Native Desktop Window (Tauri 2)**:
   ```bash
   npm run dev:desktop
   ```
3. **Production Web + Offline MCP Build**:
   ```bash
   npm run build
   ```
4. **Package Native Desktop Bundles**:
   ```bash
   npm run build:desktop
   ```

---

## Verification & Testing

Ensure all suites and builds succeed before opening a pull request:

```bash
npm test            # Vitest unit & UI integration suites
npm run build       # TypeScript check + Vite bundle + dist-mcp/meridian-mcp.mjs
npm run test:rust   # Tauri Rust shell tests
```

---

## Repository Layout

```text
Meridian/
├── .github/workflows/   # CI verification, GitHub Pages (/ + /app), and Tauri release builds
├── assets/              # Vector brand artwork
├── docs/                # Architecture documentation
├── mcp/                 # Offline stdio MCP server entry point
├── site/                # Static Swiss-Grid landing page (self-hosted fonts & cipher UI)
├── src/                 # React 18 + TypeScript application (canvas, store, exports, themes)
├── src-tauri/           # Tauri 2 Rust desktop shell, icons, capabilities, and file associations
├── CHANGELOG.md
├── CONTRIBUTING.md
├── LICENSE              # GNU General Public License v3.0
├── README.md
└── SECURITY.md
```
