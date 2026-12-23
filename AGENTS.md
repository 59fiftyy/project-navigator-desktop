<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Rules
- Colours live only as CSS variables in `src/styles.css` (`.dark` default, `.light`); components use semantic classes (`bg-surface`, `bg-hover`, `bg-selected`, `text-signal`) so both themes stay in sync.
- The app shell is TopBar + Sidebar + keep-alive panes + StatusBar in `App.tsx`; screens never own global chrome, so navigation keeps each screen's state.
- Pure product rules (doc ordering/paths, brief, theme default) are covered by Vitest tests in `src/app/*.test.ts`; run `bunx vitest run`.
- Code intelligence runs only in the canonical full engine pipeline through ProjectFileSystem; documentation refresh preserves its snapshot to avoid repeated source reads.
- Dependency extraction uses the TypeScript parser/resolver for JS/TS and conservative static Python/CSS/SCSS adapters; runtime imports, custom Python paths and other languages remain explicit gaps, never definitive unused-code claims.
- Project Map uses pointer gestures for internal moves and Tauri native drop events for external copies so Windows native drops remain enabled; native transfers enforce opt-in, no-clobber moves/copies and symlink refusal, then refresh through the canonical engine.
- Dependency graph layout runs in a dedicated worker with Dagre; React Flow renders visible elements and the complete file tree remains independently virtualized to keep large projects usable.
- Full structure graphs use the scanned ProjectNode tree and linear hierarchy layout in a worker, keeping containment distinct from dependency analysis and retaining every scanned file.
- Documentation deletion goes through ProjectFileSystem to a single-file native command and incremental documentation refresh, never a recursive delete or full analysis.
- Native fullscreen and uninstall go through desktopService and Tauri commands; uninstall only launches the installed Windows uninstaller, never direct application-directory deletion, to preserve OS ownership and project safety.
