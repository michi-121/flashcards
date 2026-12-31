# Flashcards (desktop)

Tauri v2 desktop app for Windows and macOS, standalone: flashcards on a local
SQLite store, plus a hotkey study overlay. No website: it talks only to GitHub
(update check) and OpenRouter (AI, with the user's key), or starts the user's own
Claude Code for the AI instead. Sibling apps with the
same shape: `C:\dev\dash`, `C:\dev\lingo`. The same screens also build as a
browser app (see "Web version"), separate from the desktop app.

## Commands
- `npm install` — once.
- `npm run tauri:dev` — run the app (Vite on :1430 + Rust debug build).
- `npm test` — Vitest: ported study logic + the store against node:sqlite.
- `npm run typecheck` — tsc.
- `cargo test --manifest-path src-tauri/Cargo.toml` — Rust unit tests (needs `dist/` to exist; `mkdir dist` if missing).
- `npm run tauri:build` — local installer in `src-tauri/target/release/bundle/`.
- `npm run dev:web` (:1431), `npm run build:web` (→ `dist-web/`), `npm run publish:web` — the web version (below).
- Icon: drawn in `app-icon.svg`: `npx tauri icon app-icon.svg`, then delete everything in `src-tauri/icons/` except the five files `tauri.conf.json` lists.

## Layout
- `src-tauri/src/lib.rs` — windows (built in Rust with a navigation guard), tray, hotkey, every command.
- `src-tauri/src/db.rs` — the one SQLite connection; `db_select` / `db_batch` (a batch = one transaction, `{"$lastId": k}` params). Schema in `src-tauri/schema/*.sql`.
- `src-tauri/src/ai.rs` — OpenRouter key in the OS credential store; fixed endpoints only.
- `src-tauri/src/claude.rs` — the user's own Claude Code instead of a key (Settings → AI, `aiSource`). Same process code as Prep's `claude.rs` (reasons for every flag: `C:\dev\prep\docs\RUNNER.md`); change both. No tools, an empty folder, no user text in arguments; images go in as `--input-format stream-json` on stdin. `ANTHROPIC_*` settings in the environment are used only once the user has chosen (`useEnvSignIn`). Not in the web version.
- `src/lib/store/` — what the web API routes did (`repo.ts`), export/import (`transfer.ts`).
- `src/lib/flashcards/client.ts` — what the screens call, backed by the store.
- `src/screens/`, `src/components/flashcards/` — the study screens.
- `src/overlay/` — the hotkey window: Cards, Write, Learn and Test (Ctrl+1 to 4; Test keeps one fixed height and scrolls, no PDF there). One header line (mode tabs, the set as a button, "⋯", open in the main window, close; the set list and "⋯" are popovers); screens put their extra controls in "⋯" with `MoreControls` (`components/flashcards/overlaySlot.tsx`) and Write and Learn skip their setup screens there (`useInOverlay`).
- `src/screens/SetsClient.tsx` — the library: sets as little decks (first term face up on a pile as thick as the set), folders as open folders with a card per set; the line under a set comes from `glance` (`listSets` in `repo.ts`).
- `src/styles/` — `tokens.css` (every colour/font for light, dark and both eye-comfort sets; nothing else defines a token), `base.css` (shared `rt-*` pieces), `flashcards.css` (components), `motion.css` (all motion, the Motion setting's `data-motion` rules).
- `src/components/motion/` — `CountUp`, `Confetti`, `SetTitle` (view-transition name), `useFlip` (lists glide). Screens slide via `<ViewTransition>` in `App.tsx`; `Link` tags the direction and primes the next screen's data (`lib/app/prime.ts`).
- `/dev/motion` (`src/screens/MotionLab.tsx`, dev builds only) — every animation on one screen, with replay buttons.

## Conventions
- Nothing is drawn by the system: `src/styles/controls.css` (the same file in Dash, Lingo, Flashcards, Prep and QuickSpace; colours are `--ctl-*`) styles scrollbars, `<select>` (`base-select`; macOS keeps its own list) and number fields. No `scrollbar-width`/`scrollbar-color` in page CSS (it switches the bars off), no `<datalist>`, no `type="time"`. Suggestions are `components/Suggest.tsx`, and `lib/app/selectKeys.ts` keeps an open list's keys from the page (both the same in Flashcards and Prep). A button that opens a menu (`aria-haspopup`) gets no press scale: even `scale: 1` starts an animation that makes its letters soft, which looks like a nudge.
- A list under a button gets `fx-drop` (`controls.css`): it unrolls, its words never move. No translate, scale or opacity on it, and nothing beside it may animate a transform meanwhile (the button's arrow turns at once), or its letters go soft. Check with photographed pixels. The release history in Settings is the bundled CHANGELOG.md.
- Card text only ever goes into SQL as a bound `?` parameter. `db.rs` refuses ATTACH/VACUUM/PRAGMA from the UI.
- The UI never names a file path or URL for Rust to use: files go through native dialogs in Rust, links through the `open_link` allow-list.
- User settings live in `settings.rs` (`settings.json`, tmp + rename), never in localStorage: WebView2 drops recent writes when the tray app is killed at a restart. localStorage holds only caches and bookkeeping (theme flash cache, reminder/backup dates).
- Unfinished study rounds live in the `study_sessions` table (one row per set and mode: cards, write, learn, test), as card ids plus per-card state in the shapes of `src/lib/flashcards/saved.ts`, not card text (only answers as typed or picked, including what is in an answer box not yet checked): loading rebuilds them from the set, dropping cards deleted since. Both windows share them, so every mode carries over between the overlay and the main window. Save through `saveDeck`/`saveWrite`/`saveLearn`/`saveTest` in `client.ts` (queued in order, announced as data changes; saves made by typing wait for a pause and are flushed on blur and before a load); change a stored shape only with a reader for the old one. A saved test expires 12 h after it was started (`TEST_KEPT_MS`).
- Schema changes: add `src-tauri/schema/00N_*.sql`, list it in `db.rs` MIGRATIONS, in `src/lib/store/testDb.ts` and in `src/web/engine.ts` MIGRATIONS. Never edit a shipped step.
- No `window.confirm/prompt` (WKWebView): use `ask` from `src/components/Dialogs.tsx`.
- Motion: Settings → Motion is full / calm / off (`data-motion` on <html>). Off stills everything; calm drops `.fx-big` effects and screen slides. Effects run from script ask `motionLevel()` (`lib/app/theme.ts`). Never make input wait for an animation: a new press finishes the running one. Animate with `translate`/`scale` properties where the element's `transform` is written by script (the deck's drag).
- Title bar: the native one, in the page's background (`titlebar.rs`, the same file in Dash, Lingo, Flashcards and Prep; Windows 11 only). The page sends the colour (`tintTitleBar in src/lib/app/theme.ts`), because only it knows its theme, and again whenever Windows switches light/dark.
- Settings are laid out as in Prep (`Section` with a `tab`, `Row`/`Block` with `find` words, `src/lib/app/find.ts`). The web edition has no overlay tab.
- Cards to review: Learn sets a card's next day by itself, so the panel says so; "not today" is `dueHiddenOn`, off for good is `dueReviews`.
- Taskbar icon: Windows keeps the picture it stored for a program after an update replaced it, so the first run of a version asks it to read the new one (`taskicon.rs`, the same file in all five apps). `SHChangeNotify` or `WM_SETICON` alone did nothing; `SHUpdateImageW` did.
- Identifier `com.michi-121.flashcards`, publisher `michi-121` since 2.0.0. Version 1.9.0 (branch `last-old-id`, `moving.rs`) is the last with the old ones: it copies the data here, and only it knows the old name. `latest.json` on every release stays that of v1.9.0 (release.yml), so older installs always go through it; this version's updater reads `update.json`. Never change either again without the same kind of move.
- The update check reads `api.github.com/repos/michi-121/flashcards/releases/latest` (no token), so it needs the repo to be public.
- Version lives in three places: `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`. The release job refuses a tag that does not match all three.

## Web version
The same React app for the browser, at https://404canvas.ch/flashcards (phones and computers, installable, offline). It is **not connected** to the desktop app, the site or any server: sets live in that browser's IndexedDB, and the only way between the two is an export file. Keep it that way.
- `--mode web` loads `.env.web` (`VITE_TARGET=web` → `IS_WEB`, `src/lib/app/platform.ts`) and `vite.config.ts` aliases each `@tauri-apps/*` import to its stand-in in `src/web/`. `tauri-core.ts` runs every Rust command in the browser: the database is sql.js on the same schema with the same batch rules (`engine.ts`; the whole file goes to IndexedDB after each batch; a Web Lock plus a version counter keeps tabs from overwriting each other), settings and the OpenRouter key in IndexedDB, export = download, import = file picker, PDF = print dialog. Unknown commands reject: **a new Rust command needs its web counterpart there.**
- Desktop-only UI (overlay, reminders, backups, updates, login item, What's new) is hidden behind `IS_WEB`; `src/web/WebNotice.tsx` says where the sets are. Import web modules into shared code only if they have no top-level side effects (`links.ts`, `pwa.ts`), so the desktop bundle stays without sql.js.
- Offline: `web/sw.js` is a template the build fills with every file's name (cache `fcweb-<hash>`; never `flashcards-*`, the site's retired worker deletes those). Icons: `npx tauri icon web/app-icon-full.svg -p 180 -p 192 -p 512 -o <temp>`, copied to `web/public/` (`apple-touch-icon.png` is the 180 one).
- Publishing: `npm run build:web && npm run publish:web` replaces `C:\dev\404canvas\public\flashcards\`; then commit "web: Flashcards vX.Y.Z" in the site and push (Vercel deploys). On the site, `next.config.mjs` rewrites `/flashcards` to the build's `index.html` and sets its headers (incl. `Service-Worker-Allowed`), and `middleware.ts` lets `/flashcards*` through without an account under `buildFlashcardsWebCsp` (`lib/csp.ts`): a new host the app talks to goes there.

## Releasing
Add the version's section to `CHANGELOG.md` (newest first, Added / Changed / Fixed / Removed, written for users, one line per change, matching the commits since the last tag), bump the three versions, commit, tag `vX.Y.Z`, push the tag. `.github/workflows/release.yml` refuses a tag whose CHANGELOG section is missing (`.github/changelog_notes.py`, which also writes the release notes), builds Windows x64 + macOS arm64/x64 signed for the updater, uploads installers, `.sha256`, `.sig`, `update.json` and `latest.json`, and publishes. The app's update check and its in-app updater (`install_update`, endpoint `releases/latest/download/update.json`) read that release.
Updater key: `C:\Users\miche\.tauri\flashcards-updater.key` and `.password` (never in the repo or the vault), stored as repo secrets `TAURI_SIGNING_PRIVATE_KEY` / `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`; the public key is `plugins.updater.pubkey` in `tauri.conf.json`. Builds signed with another key are refused by installed apps, so losing it means everyone installs by hand once more.
Publish the web version with it (see "Web version"). The download page (404canvas.ch/projects/flashcards) shows the newest published release by itself. Installs from before 0.1.7 ask that site for updates.

## Only Michele can do
- Keep the repo public (the update check reads its releases without a token).
- Code signing certificates (Apple Developer ID, Windows signing) if wanted.
- Keep a backup of the updater key and its password (a password manager), and set the two repo secrets from them.
