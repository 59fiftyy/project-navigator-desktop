# Current update

- [x] Add circular layout and physical spacing to both graphs without truncating inventory.
- [x] Add true graph fullscreen with Escape and a visible exit control.
- [x] Add confirmed uninstall in Settings using the installed Windows uninstaller; explain unsupported installations.
- [x] Run layout regression tests and browser interaction checks.
- [ ] Extend dependency analysis beyond JS/TS — awaits approval of the second agreed implementation step.
- [ ] Add safe file/folder drag and drop with an on/off setting — awaits approval of the second agreed implementation step.
- [ ] Verify packaged fullscreen and uninstall on Windows/Linux — requires a native installed desktop application, unavailable in this sandbox.

Checks: 44 Vitest tests and changed-file lint passed. Browser checks exercised both circular graphs, spacing without camera zoom, fullscreen with Escape/button exit, actual browser fullscreen, and uninstall confirm/cancel/failure through a test-only IPC adapter with real local source files. Two uninstaller discovery/symlink safety tests passed using the actual Rust functions in isolation. Full Tauri compilation and installed OS behavior remain unverified; Cargo offline check lacked cached dependencies.
