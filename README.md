# Notizen

**Notizen** is a desktop notes app where **structured writing** and **freehand drawing** share the same infinite canvas.

- **Write** with a block editor (headings, lists, checklists, tables, code, math, images, audio, page links).
- **Draw** with [tldraw](https://tldraw.dev/) on top of the page, with a shared camera.
- **Autosave** text and drawings independently to a local SQLite database (Tauri).
- **Settings**: theme, language, workspace backup (export/import JSON), PDF export of the paper.

Built with **Tauri 2**, **React**, **TipTap**, **tldraw**, and **SQLite** (rusqlite).

---

## Requirements

| Tool | Version |
|------|---------|
| [Node.js](https://nodejs.org/) | 20+ |
| [Rust](https://rustup.rs/) | stable |
| Platform deps | [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS |

**macOS (Apple Silicon):** Xcode CLT recommended for packaging `.dmg`.

---

## Quick start

```bash
# install JS deps
npm install

# web app (browser cache + JSON backup — great for hosting)
npm run dev

# optional: full desktop app (SQLite + native dialogs)
npm run tauri dev
```

| Command | What it does |
|---------|----------------|
| `npm run dev` | Vite dev server (web edition) |
| `npm run build:web` | Static site → `dist/` for hosting |
| `npm run preview:web` | Preview production `dist/` locally |
| `npm run tauri dev` | Desktop app with hot reload |
| `npm run tauri build` | Native bundle (macOS `.app` / `.dmg`) |

### Web edition (host instead of `.dmg`)

The **web build** is a full SPA:

- Notes & drawings are **cached in the browser** (IndexedDB, with localStorage mirror when space allows).
- **Settings → Export / Import backup** moves the whole workspace as **JSON** (pick where to save when the browser supports it).
- No server database required — pure static files.

```bash
npm run build:web
# upload the contents of dist/ to any static host
# (Netlify, Cloudflare Pages, GitHub Pages, S3, nginx, …)
```

`vite` is configured with `base: './'` so the app works from a site root **or** a subdirectory.

| Host | Tip |
|------|-----|
| **Netlify / Cloudflare Pages** | Publish directory = `dist` |
| **GitHub Pages** | Upload `dist/` (or set Actions to build `npm run build:web`) |
| **nginx** | Serve `dist` as static files; SPA needs no rewrite if you only use `/` |

Desktop `.dmg` remains optional for users who want a native window + SQLite.

Release binaries under `src-tauri/target/...` and `releases/` are **gitignored**.

---

## Scripts

```bash
# quality
npm run typecheck
npm run lint
npm run test:run          # Vitest (frontend)
npm run test:rust         # cargo test
npm run check:frontend    # format + lint + types + tests + build
npm run check             # frontend + Rust checks

# optional
npm run gen:fixtures      # large fixtures for bench
npm run bench             # performance probes
```

---

## Project layout

```
src/                 # React UI, TipTap, tldraw, i18n, export
src-tauri/           # Rust backend, SQLite, Tauri commands & plugins
public/              # static assets
docs/                # architecture notes & gate reports
scripts/             # fixtures / bench helpers
```

| Area | Path |
|------|------|
| Editor & workspace UI | `src/ui/` |
| Domain models | `src/domain/` |
| Persistence contracts | `src/application/` |
| Browser vs Tauri repos | `src/infrastructure/pageRepository.ts` |
| SQLite & commands | `src-tauri/src/` |
| App config | `src-tauri/tauri.conf.json` |

More detail: [ARCHITECTURE.md](./ARCHITECTURE.md), [docs/DESKTOP_DATA.md](./docs/DESKTOP_DATA.md).

---

## Features (0.1)

- Hierarchical **pages** (sidebar, search, rename, icons)
- **Slash commands** (`/`) for blocks; English slash IDs, UI strings localized
- **Write / Draw** modes; drawing layer over the paper
- **PDF export** of the paper (text + drawing overlay)
- **Backup** export/import (JSON); on desktop, native **Save** dialog chooses folder/file
- First-run **language picker** (default English)
- Themes: light / dark / system

---

## Data

- **Desktop:** SQLite file in the OS app data directory (`notizen.sqlite3`, WAL mode).
- **Browser preview:** `localStorage` snapshot (for UI lab only).

Do not commit local databases or personal backups.

---

## Packaging (macOS)

```bash
npm run tauri build
# or: npx tauri build --bundles app
```

On some setups the Tauri DMG script may fail with paths containing spaces; you can still package the built `.app` with `hdiutil`:

```bash
# after a successful app bundle exists:
# src-tauri/target/release/bundle/macos/Notizen.app
hdiutil create -volname "Notizen" \
  -srcfolder "src-tauri/target/release/bundle/macos/Notizen.app" \
  -ov -format UDZO "Notizen.dmg"
```

---

## License

This repository’s license is defined by the `LICENSE` file in the GitHub repo (or the license you attach when publishing). Keep that file at the repository root when you push.

---

## Status

Early **0.1** desktop MVP — local-first notes + drawing. Mobile direction and gates are sketched in [MOBILE_STRATEGY.md](./MOBILE_STRATEGY.md).
