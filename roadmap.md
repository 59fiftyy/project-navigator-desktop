# Current update

- [x] Add circular layout and physical spacing to both graphs without truncating inventory.
- [x] Add true graph fullscreen with Escape and a visible exit control.
- [x] Add confirmed uninstall in Settings using the installed Windows uninstaller; explain unsupported installations.
- [x] Run layout regression tests and browser interaction checks.
- [x] Extend dependency analysis with conservative Python and CSS/SCSS static import adapters and explicit coverage gaps.
- [x] Add opt-in Project Map file/folder moves, external copies, destination picker, confirmation, collision refusal and canonical re-analysis.
- [ ] Verify packaged file transfers and native OS drop events on Windows/Linux — requires the installed desktop app, unavailable here.
- [ ] Verify packaged fullscreen and uninstall on Windows/Linux — requires a native installed desktop application, unavailable in this sandbox.

Checks: 49 Vitest regression tests passed; changed-file lint has no errors (two existing provider export warnings). Seven native transfer tests exercised disabled-by-default, file/folder moves, copies preserving originals, collisions including empty folders, duplicate batch names, project-root/descendant restrictions and symlink refusal using the actual Rust module. Browser checks with a test-only IPC adapter and real local files exercised setting persistence after reload, pointer-drag confirm/cancel, actual native moves, external folder copy, collision errors, moving outside the project through the picker, disabling transfers and coverage explanations with no page errors. Full Tauri compilation remains unverified: Cargo offline check cannot resolve cached serde. Packaged Windows/Linux interactions require local verification. Safe cross-disk moves may be refused without removing the source.
