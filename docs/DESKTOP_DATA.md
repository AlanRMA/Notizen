# Desktop: dados, backup e empacotamento

## Por que Tauri (e não Electron)

O Notizen **já é Tauri 2** (`src-tauri/`). Manter Tauri é a opção certa:

| | Tauri 2 | Electron |
|---|---------|----------|
| Runtime | WebView do SO + Rust | Chromium embutido |
| Tamanho do .dmg / .exe | ~pequeno (MBs) | ~grande (100MB+) |
| Persistência nativa | SQLite via `rusqlite` já ligado | Precisaria reescrever o backend |
| Ícones / installers | `tauri build` → `.dmg`, `.app`, NSIS/MSI | `electron-builder` |

**Electron só faria sentido** se o WebView do SO falhasse em recursos críticos (tldraw, media). Enquanto isso não acontecer, **não migrar**.

## Onde ficam os dados locais

Em runtime Tauri (`src-tauri/src/lib.rs`):

```
{app_data_dir}/notizen.sqlite3
```

- **macOS:** `~/Library/Application Support/app.notizen.desktop/`
- **Windows:** `%APPDATA%\app.notizen.desktop\` (ou equivalente do identifier)
- **Linux:** `~/.local/share/app.notizen.desktop/`

Schema (resumo):

- `pages` — árvore, título, ícone, ordem
- `page_content` — `doc_json` (TipTap) + `drawing_json` (tldraw)
- SQLite em **WAL** (`PRAGMA journal_mode=WAL`)

No `npm run dev` (só browser) a persistência é **localStorage/IndexedDB de desenvolvimento** — não é o SQLite de produção.

## Modelo de backup (a implementar na UI)

### 1. Backup manual (exportar)

- Comando Rust: `export_backup(dest_path)` →
  1. `PRAGMA wal_checkpoint(FULL)` (já existe lógica de checkpoint)
  2. copiar `notizen.sqlite3` (e, se existirem, `-wal`/`-shm` **após** checkpoint, ou usar `VACUUM INTO 'backup.sqlite3'`)
- Diálogo nativo “Salvar como…” → ficheiro `notizen-backup-YYYYMMDD.sqlite3`
- Opcional: zip com metadados (`version`, `exported_at`)

### 2. Importar / restaurar

- Comando: `import_backup(src_path)` →
  1. validar que o ficheiro abre e tem `pages` / `page_content`
  2. fechar a conexão atual
  3. substituir o SQLite em `app_data_dir` (ou importar para um DB novo e trocar o path)
  4. reabrir e recarregar a UI
- Confirmar com diálogo: “Isto substitui todas as notas locais”

### 3. Backup automático (fase 2)

- Cópia diária em `{app_data_dir}/backups/notizen-YYYYMMDD.sqlite3`
- Manter N últimas (ex.: 7)
- Rodar no idle / ao fechar a app (após `flush_pending_saves`)

### 4. O que **não** misturar

- **Autosave** da página (texto/desenho) ≠ backup de base
- **Export PDF** de uma página ≠ backup completo
- Desenhos e mídia embutida (data URLs no JSON) viajam **dentro** do SQLite — um único ficheiro basta para restore completo

## Empacotamento .dmg e .exe

### Pré-requisitos

```bash
# Node 20+, Rust stable, deps do Tauri 2
npm install
```

### Ícones (já no repositório)

Em `src-tauri/icons/`:

- `icon.icns` → macOS (.app / .dmg)
- `icon.ico` → Windows (.exe / installer)
- PNGs 32 / 128 / 128@2x

Referenciados em `src-tauri/tauri.conf.json` → `bundle.icon`.

Para regenerar a partir do logo do produto:

```bash
# com Tauri CLI
npm run tauri icon path/to/notizen_logo.png
# gera icns/ico/pngs em src-tauri/icons/
```

### Build

```bash
# macOS → .app + .dmg
npm run tauri build
# artefactos: src-tauri/target/release/bundle/dmg/  e  macos/

# Windows (em máquina Windows ou CI) → NSIS .exe installer + MSI
npm run tauri build
# artefactos: src-tauri/target/release/bundle/nsis/  e  msi/
```

Targets configurados: `dmg`, `app`, `nsis`, `msi`.

### Assinatura (produção)

- **macOS:** Apple Developer ID + notarização
- **Windows:** certificado Authenticode (evita SmartScreen)

Sem assinatura o app ainda instala, mas o SO avisa o utilizador.

## Roadmap sugerido (PRs)

1. **P0** — tabela estável + ícones toolbar + ícones no bundle *(esta rodada)*
2. **P1** — comandos `export_backup` / `import_backup` + botões no UI “Dados”
3. **P2** — backups automáticos rotativos + indicador de último backup
4. **P3** — CI GitHub Actions: build macOS dmg + Windows nsis com ícones
