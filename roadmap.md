# Current update

- [x] Bound long document names without changing filenames; full name remains available.
- [x] Fix Windows path mismatch in the complete scanned structure and canonical scanner paths.
- [x] Add three layouts to both graphs, defaulting to balanced horizontal; retain every node.
- [x] Clarify practical Insights usage; 39 tests and changed-file lint pass. Browser checks exercised all six graph/layout combinations, full Windows-path inventory through a test-only real-file IPC adapter, selection highlighting, collapse/expand, zoom, and bounded document labels. Native Windows/Linux packaging remains unverified.

- [x] Replace Dashboard map preview with expandable full file tree; keep only TopBar Re-analyze.
- [x] Add confirmed, real documentation deletion with incremental refresh and regression tests.
- [x] Stabilize dependency selection and highlight both connection directions.
- [x] Add switchable complete project hierarchy graph with no inventory truncation.
- [x] Add concise explanations for graph types, insights and impact.
- [x] Run regression tests and exercise updated UI flows: 28 tests; repeated graph selection, full structure, confirmed/cancelled real disk deletion without rescanning, Dashboard tree and compact viewport verified through a test-only IPC adapter.

- [x] Fix custom documentation discovery and immediate refresh.
- [x] Show explicit task totals, five open tasks, expandable list, content-sized panel.
- [x] Fix concurrent LOC counting and surface unreadable-file uncertainty.
- [x] Add static dependency analysis, impact traversal and conservative orphan detection.
- [x] Add Project Map Graph and Insights while preserving the full virtualized tree.
- [x] Add Dashboard dependency statistics and Graph navigation.
- [x] Run regression tests and verify the available desktop boundary: 23 tests pass; lint has zero errors; browser UI exercised using real temporary files through a test-only native IPC adapter, with no application mocks added.
- [ ] Verify packaged Tauri runtime on Windows/Linux — blocked by unavailable native desktop window in this sandbox; browser IPC verification does not establish native packaging or OS actions.