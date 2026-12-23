# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `1.0.x` | Yes |

---

## Security Model Overview

Meridian operates local-first with zero mandatory cloud services or telemetry:

- **Offline Assets & Execution**: Application scripts, Tailwind styles, UI fonts (`src/assets/fonts/`), and the Sanzo Wada palette dataset are bundled directly inside the web build and Tauri desktop binaries.
- **Native File Guardrails**: Tauri IPC file commands validate `.meridian`, `.json`, `.mmd`, `.mermaid`, `.bpmn`, `.xml`, and `.vsdx` extensions and cap launch-file imports at `25 MB`; runtime saves and imports use scoped OS dialog selections via `tauri-plugin-dialog` and `tauri-plugin-fs`.
- **Safe Export Rendering**: Self-contained Executive HTML Packs escape embedded JSON script sequences (`<`) and SVG strings to prevent script injection inside exported reports.
- **Opt-In Webhooks**: Friction Hooks ticket exports stay local unless the user explicitly dispatches to a configured webhook URL.

---

## Reporting a Vulnerability

If you discover a security vulnerability in Meridian (such as HTML/SVG export XSS, unsafe file parsing, or Tauri capability/IPC bypasses):

1. **Do not open a public issue** with exploit details before a fix is released.
2. Report privately via [GitHub Security Advisories](https://github.com/Sisstem88/Meridian/security/advisories/new) on `Sisstem88/Meridian`.
3. Include affected components, reproduction steps, and potential impact.

We aim to acknowledge reports promptly and issue a fix and advisory cleanly.
