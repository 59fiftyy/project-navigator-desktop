mod file_operations;
use std::fs;
use std::path::Path;

use walkdir::WalkDir;

/// Directories that are never useful for project analysis and would otherwise
/// dominate the scan.
const IGNORED_DIRS: &[&str] = &[
    "node_modules",
    ".git",
    "target",
    "dist",
    "build",
    ".next",
    ".turbo",
    ".cache",
    ".venv",
    "venv",
    "__pycache__",
    ".idea",
    ".svelte-kit",
    "vendor",
    "Pods",
    ".DS_Store",
];

/// Upper bound so a mistakenly selected home directory can't hang the app.
const MAX_FILES: usize = 60_000;
const MAX_DEPTH: usize = 24;

/// Maximum size of a file Atlas will read into memory (2 MB).
const MAX_FILE_BYTES: u64 = 2 * 1024 * 1024;

fn is_ignored(name: &str) -> bool {
    IGNORED_DIRS.contains(&name)
}

/// Recursively lists every file under `path`, using forward slashes so the
/// engine's path handling stays platform-independent.
///
/// Runs on a blocking worker thread: walking a large project takes seconds and
/// would otherwise stall the window's event loop.
#[tauri::command]
async fn scan_directory(path: String) -> Result<Vec<String>, String> {
    blocking_task(move || scan_directory_blocking(path)).await
}

fn scan_directory_blocking(path: String) -> Result<Vec<String>, String> {
    let root = Path::new(&path);

    if !root.exists() {
        return Err(format!("Path does not exist: {path}"));
    }

    if !root.is_dir() {
        return Err(format!("Path is not a directory: {path}"));
    }

    let mut files: Vec<String> = Vec::new();

    let walker = WalkDir::new(root)
        .max_depth(MAX_DEPTH)
        .follow_links(false)
        .into_iter()
        .filter_entry(|entry| {
            if entry.depth() == 0 {
                return true;
            }

            let name = entry.file_name().to_string_lossy();

            if entry.file_type().is_dir() {
                !is_ignored(name.as_ref())
            } else {
                true
            }
        });

    for entry in walker {
        let entry = match entry {
            Ok(entry) => entry,
            Err(_) => continue,
        };

        if !entry.file_type().is_file() {
            continue;
        }

        files.push(entry.path().to_string_lossy().replace('\\', "/"));

        if files.len() >= MAX_FILES {
            break;
        }
    }

    Ok(files)
}

/// Reads a UTF-8 text file from disk, off the main thread.
#[tauri::command]
async fn read_file(path: String) -> Result<String, String> {
    blocking_task(move || {
        let file_path = Path::new(&path);

        let metadata = fs::metadata(file_path).map_err(|error| format!("{path}: {error}"))?;

        if !metadata.is_file() {
            return Err(format!("Not a file: {path}"));
        }

        if metadata.len() > MAX_FILE_BYTES {
            return Err(format!("File too large to read: {path}"));
        }

        fs::read_to_string(file_path).map_err(|error| format!("{path}: {error}"))
    })
    .await
}

/// Writes a UTF-8 text file to disk, creating parent directories when needed.
#[tauri::command]
async fn write_file(path: String, content: String) -> Result<(), String> {
    blocking_task(move || {
        let file_path = Path::new(&path);

        if let Some(parent) = file_path.parent() {
            fs::create_dir_all(parent).map_err(|error| format!("{path}: {error}"))?;
        }

        fs::write(file_path, content).map_err(|error| format!("{path}: {error}"))
    })
    .await
}

/// Deletes a single regular file. Directories are refused so a wrong path can
/// never remove a folder tree.
#[tauri::command]
async fn delete_file(path: String) -> Result<(), String> {
    blocking_task(move || {
        let file_path = Path::new(&path);
        let metadata =
            fs::symlink_metadata(file_path).map_err(|error| format!("{path}: {error}"))?;
        if !metadata.is_file() {
            return Err(format!("Not a file: {path}"));
        }
        fs::remove_file(file_path).map_err(|error| format!("{path}: {error}"))
    })
    .await
}

#[tauri::command]
fn set_file_drag_enabled(enabled: bool) {
    file_operations::ENABLED.store(enabled, std::sync::atomic::Ordering::SeqCst);
}

#[tauri::command]
async fn transfer_project_items(
    root: String,
    sources: Vec<String>,
    destination: String,
    copy: bool,
) -> Result<(), String> {
    blocking_task(move || {
        file_operations::transfer(Path::new(&root), &sources, Path::new(&destination), copy)
    })
    .await
}

/// Shows `path` in the operating system's file manager, off the main thread.
#[tauri::command]
async fn reveal_in_file_manager(path: String) -> Result<(), String> {
    blocking_task(move || {
        let target = Path::new(&path);

        if !target.exists() {
            return Err(format!("Path does not exist: {path}"));
        }

        #[cfg(target_os = "windows")]
        {
            std::process::Command::new("explorer")
                .arg(format!("/select,{path}"))
                .spawn()
                .map_err(|error| format!("Could not open the file manager: {error}"))?;
        }

        #[cfg(target_os = "macos")]
        {
            std::process::Command::new("open")
                .args(["-R", &path])
                .spawn()
                .map_err(|error| format!("Could not open the file manager: {error}"))?;
        }

        #[cfg(all(unix, not(target_os = "macos")))]
        {
            // Prefer the desktop file manager's ShowItems over opening the
            // parent folder; fall back to xdg-open on the parent directory.
            let shown = std::process::Command::new("dbus-send")
                .args([
                    "--session",
                    "--dest=org.freedesktop.FileManager1",
                    "--type=method_call",
                    "/org/freedesktop/FileManager1",
                    "org.freedesktop.FileManager1.ShowItems",
                    &format!("array:string:file://{path}"),
                    "string:",
                ])
                .status()
                .map(|status| status.success())
                .unwrap_or(false);

            if !shown {
                let parent = target.parent().unwrap_or(target);
                std::process::Command::new("xdg-open")
                    .arg(parent)
                    .spawn()
                    .map_err(|error| format!("Could not open the file manager: {error}"))?;
            }
        }

        Ok(())
    })
    .await
}

/// Opens `path` with the operating system's default application.
#[tauri::command]
async fn open_path(path: String) -> Result<(), String> {
    blocking_task(move || {
        let target = Path::new(&path);

        if !target.exists() {
            return Err(format!("Path does not exist: {path}"));
        }

        #[cfg(target_os = "windows")]
        {
            std::process::Command::new("cmd")
                .args(["/C", "start", "", &path])
                .spawn()
                .map_err(|error| format!("Could not open the item: {error}"))?;
        }

        #[cfg(target_os = "macos")]
        {
            std::process::Command::new("open")
                .arg(&path)
                .spawn()
                .map_err(|error| format!("Could not open the item: {error}"))?;
        }

        #[cfg(all(unix, not(target_os = "macos")))]
        {
            std::process::Command::new("xdg-open")
                .arg(&path)
                .spawn()
                .map_err(|error| format!("Could not open the item: {error}"))?;
        }

        Ok(())
    })
    .await
}

/// Result of a Git command execution.
#[derive(serde::Serialize)]
pub struct GitOutput {
    pub stdout: String,
    pub stderr: String,
}

/// Safety net against hung Git processes (credential prompts, dead remotes).
/// Generous on purpose — it is not meant to cut off legitimate long clones.
/// Adjust here; every Git command shares this value.
const GIT_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(300);

/// How often the blocking task checks whether Git has finished.
const GIT_POLL_INTERVAL: std::time::Duration = std::time::Duration::from_millis(50);

/// Spawns `git` with all interactive prompting disabled and waits for it with a
/// timeout. Runs on a blocking worker thread — never on the Tauri main thread.
///
/// stdout and stderr are drained by dedicated threads *while* Git runs. Draining
/// only after exit deadlocks: `git clone` writes progress to stderr, fills the
/// OS pipe buffer, and then blocks forever waiting for a reader that never comes
/// until it exits — which it never does.
fn run_git(args: &[&str], cwd: Option<&str>) -> Result<GitOutput, String> {
    use std::io::Read;
    use std::process::{Command, Stdio};

    let mut command = Command::new("git");

    // Never let Git try to ask the user for anything: there is no terminal
    // attached to the app, so a prompt would hang the operation forever.
    command
        .arg("-c")
        .arg("credential.helper=")
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_ASKPASS", "")
        .env("SSH_ASKPASS", "")
        .env("GCM_INTERACTIVE", "never")
        .env(
            "GIT_SSH_COMMAND",
            "ssh -oBatchMode=yes -oStrictHostKeyChecking=accept-new",
        )
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    if let Some(dir) = cwd {
        command.current_dir(dir);
    }

    let mut child = command
        .spawn()
        .map_err(|error| format!("Failed to run git: {error}. Is Git installed?"))?;

    // Drain both pipes concurrently so Git can never block on a full buffer.
    let mut stdout_pipe = child.stdout.take();
    let mut stderr_pipe = child.stderr.take();

    let stdout_reader = std::thread::spawn(move || {
        let mut buffer = Vec::new();

        if let Some(pipe) = stdout_pipe.as_mut() {
            let _ = pipe.read_to_end(&mut buffer);
        }

        String::from_utf8_lossy(&buffer).to_string()
    });

    let stderr_reader = std::thread::spawn(move || {
        let mut buffer = Vec::new();

        if let Some(pipe) = stderr_pipe.as_mut() {
            let _ = pipe.read_to_end(&mut buffer);
        }

        String::from_utf8_lossy(&buffer).to_string()
    });

    let started = std::time::Instant::now();
    let mut timed_out = false;

    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => {
                if started.elapsed() >= GIT_TIMEOUT {
                    let _ = child.kill();
                    timed_out = true;
                    break child
                        .wait()
                        .map_err(|error| format!("Failed to wait for git: {error}"))?;
                }

                std::thread::sleep(GIT_POLL_INTERVAL);
            }
            Err(error) => return Err(format!("Failed to wait for git: {error}")),
        }
    };

    // The readers finish as soon as the pipes close, which happens when the
    // child exits or is killed.
    let stdout = stdout_reader.join().unwrap_or_default();
    let stderr = stderr_reader.join().unwrap_or_default();

    if timed_out {
        return Err(
            "The Git operation timed out and was stopped. It may need credentials, or the remote is unreachable."
                .to_string(),
        );
    }

    if status.success() {
        Ok(GitOutput { stdout, stderr })
    } else {
        Err(if stderr.trim().is_empty() {
            stdout
        } else {
            stderr
        })
    }
}

/// Runs a Git operation on a blocking worker thread so the UI event loop keeps
/// running while Git works.
async fn blocking_task<T, F>(work: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|error| format!("Git task failed to run: {error}"))?
}

/// True when `path` is inside (or is) a Git working tree.
#[tauri::command]
async fn git_is_repository(path: String) -> Result<bool, String> {
    blocking_task(move || {
        if !Path::new(&path).is_dir() {
            return Ok(false);
        }

        match run_git(&["rev-parse", "--is-inside-work-tree"], Some(&path)) {
            Ok(output) => Ok(output.stdout.trim() == "true"),
            Err(_) => Ok(false),
        }
    })
    .await
}

/// Short status/branch/remote summary for a repository.
#[tauri::command]
async fn git_status(path: String) -> Result<GitOutput, String> {
    blocking_task(move || run_git(&["status", "--porcelain=v1", "--branch"], Some(&path))).await
}

/// Recent commits as unit-separated fields: hash, author, unix time, subject.
#[tauri::command]
async fn git_log(path: String, limit: u32) -> Result<String, String> {
    blocking_task(move || {
        let count = format!("-n{}", limit.clamp(1, 50));
        match run_git(
            &["log", &count, "--pretty=format:%H%x1f%an%x1f%at%x1f%s"],
            Some(&path),
        ) {
            Ok(output) => Ok(output.stdout),
            // Empty repositories have no commits yet.
            Err(_) => Ok(String::new()),
        }
    })
    .await
}

/// Configured origin remote URL, when present.
#[tauri::command]
async fn git_remote_url(path: String) -> Result<String, String> {
    blocking_task(
        move || match run_git(&["remote", "get-url", "origin"], Some(&path)) {
            Ok(output) => Ok(output.stdout.trim().to_string()),
            Err(_) => Ok(String::new()),
        },
    )
    .await
}

/// True when `path` looks like a clone Atlas started but never finished.
///
/// A usable clone always has a `.git` entry, so its absence means the clone
/// never got far enough to be a repository. The caller only ever passes a
/// directory that this same clone call created.
fn is_incomplete_clone(path: &Path) -> bool {
    !path.join(".git").exists()
}

/// Clones `url` into `destination`, optionally under `folder_name`.
#[tauri::command]
async fn git_clone(
    url: String,
    destination: String,
    folder_name: Option<String>,
) -> Result<String, String> {
    blocking_task(move || {
        let root = Path::new(&destination);

        if !root.is_dir() {
            return Err(format!("Destination is not a directory: {destination}"));
        }

        let name = folder_name
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| {
                url.trim_end_matches('/')
                    .rsplit('/')
                    .next()
                    .unwrap_or("repository")
                    .trim_end_matches(".git")
                    .to_string()
            });

        if name.contains('/') || name.contains('\\') || name == ".." {
            return Err(format!("Invalid folder name: {name}"));
        }

        let target = root.join(&name);

        // Atlas never touches a folder that already existed.
        if target.exists() {
            return Err(format!("Target folder already exists: {}", target.display()));
        }

        let target_string = target.to_string_lossy().to_string();

        match run_git(&["clone", url.as_str(), target_string.as_str()], None) {
            Ok(_) => Ok(target_string.replace('\\', "/")),
            Err(error) => {
                // Git creates the target folder before it contacts the remote, so a
                // failed or timed-out clone can leave an unusable directory behind.
                // It was created by this call, so removing it is safe.
                let mut message = error;

                if target.exists() && is_incomplete_clone(&target) {
                    match fs::remove_dir_all(&target) {
                        Ok(()) => {
                            message.push_str("\n\nThe incomplete folder was removed.");
                        }
                        Err(remove_error) => {
                            message.push_str(&format!(
                                "\n\nAn incomplete folder remains at {} and could not be removed: {remove_error}",
                                target.display()
                            ));
                        }
                    }
                }

                Err(message)
            }
        }
    })
    .await
}

/// Pulls from the configured remote. Refuses to run when the working tree is dirty.
#[tauri::command]
async fn git_pull(path: String) -> Result<String, String> {
    blocking_task(move || {
        let status = run_git(&["status", "--porcelain"], Some(&path))?;

        if !status.stdout.trim().is_empty() {
            return Err(
                "This repository has uncommitted local changes. Commit or stash them before updating."
                    .to_string(),
            );
        }

        let output = run_git(&["pull", "--ff-only"], Some(&path))?;

        Ok(if output.stdout.trim().is_empty() {
            output.stderr
        } else {
            output.stdout
        })
    })
    .await
}

/// Graph fullscreen uses the real native window, not just a maximized canvas.
#[tauri::command]
fn set_graph_fullscreen(window: tauri::WebviewWindow, fullscreen: bool) -> Result<bool, String> {
    let previous = window.is_fullscreen().map_err(|error| error.to_string())?;
    window
        .set_fullscreen(fullscreen)
        .map_err(|error| error.to_string())?;
    Ok(previous)
}

#[derive(serde::Serialize)]
struct UninstallAvailability {
    available: bool,
    explanation: String,
}

/// NSIS installs uninstall.exe beside the application. Never accept a path
/// from the frontend or recursively delete anything as an uninstall shortcut.
#[cfg(any(target_os = "windows", test))]
fn installed_uninstaller(executable: &Path) -> Option<std::path::PathBuf> {
    let candidate = executable.parent()?.join("uninstall.exe");
    let metadata = fs::symlink_metadata(&candidate).ok()?;
    if metadata.file_type().is_file() {
        Some(candidate)
    } else {
        None
    }
}

#[tauri::command]
fn uninstall_availability() -> UninstallAvailability {
    #[cfg(all(target_os = "windows", not(debug_assertions)))]
    {
        if std::env::current_exe()
            .ok()
            .and_then(|exe| installed_uninstaller(&exe))
            .is_some()
        {
            return UninstallAvailability { available: true, explanation: "Opens the installed Windows uninstaller and closes Atlas. Review the uninstaller's choices before continuing. Atlas does not delete your project folders.".into() };
        }
    }
    let explanation = if cfg!(debug_assertions) {
        "Uninstall is unavailable in a development build. Use an installed Windows setup version, or your system's application manager."
    } else if cfg!(target_os = "windows") {
        "No installed uninstaller was found. Remove Atlas through Windows Settings → Apps → Installed apps."
    } else if cfg!(target_os = "linux") {
        "On Linux, remove a packaged Atlas installation using your software manager. For AppImage, close Atlas and remove the AppImage file. Atlas never deletes itself or your project folders."
    } else {
        "Remove Atlas through your operating system's application manager. In-app uninstall is available for installed Windows setup versions."
    };
    UninstallAvailability {
        available: false,
        explanation: explanation.into(),
    }
}

#[tauri::command]
async fn uninstall_application(_app: tauri::AppHandle) -> Result<(), String> {
    #[cfg(all(target_os = "windows", not(debug_assertions)))]
    {
        blocking_task(|| {
            let executable = std::env::current_exe().map_err(|error| error.to_string())?;
            let uninstaller = installed_uninstaller(&executable)
                .ok_or("No installed Windows uninstaller was found.")?;
            // Interactive, never silent. Exit only after a successful process launch.
            std::process::Command::new(uninstaller)
                .spawn()
                .map_err(|error| format!("Could not start the uninstaller: {error}"))?;
            Ok(())
        })
        .await?;
        _app.exit(0);
        return Ok(());
    }
    #[cfg(not(all(target_os = "windows", not(debug_assertions))))]
    Err(uninstall_availability().explanation)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_clipboard_manager::init())
        .invoke_handler(tauri::generate_handler![
            scan_directory,
            read_file,
            write_file,
            delete_file,
            set_file_drag_enabled,
            transfer_project_items,
            reveal_in_file_manager,
            open_path,
            set_graph_fullscreen,
            uninstall_availability,
            uninstall_application,
            git_is_repository,
            git_status,
            git_remote_url,
            git_log,
            git_clone,
            git_pull
        ])
        .run(tauri::generate_context!())
        .expect("error while running Atlas");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    #[test]
    fn uninstall_only_finds_regular_installed_uninstaller() {
        let dir = temp_dir("uninstaller");
        let executable = dir.join("atlas.exe");
        assert!(installed_uninstaller(&executable).is_none());
        fs::create_dir(dir.join("uninstall.exe")).unwrap();
        assert!(installed_uninstaller(&executable).is_none());
        fs::remove_dir(dir.join("uninstall.exe")).unwrap();
        fs::write(dir.join("uninstall.exe"), "test only; never executed").unwrap();
        assert_eq!(
            installed_uninstaller(&executable),
            Some(dir.join("uninstall.exe"))
        );
    }

    #[cfg(unix)]
    #[test]
    fn uninstall_refuses_symlink() {
        let dir = temp_dir("uninstaller-link");
        let other = dir.join("other");
        fs::write(&other, "test").unwrap();
        std::os::unix::fs::symlink(&other, dir.join("uninstall.exe")).unwrap();
        assert!(installed_uninstaller(&dir.join("atlas.exe")).is_none());
    }

    fn temp_dir(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("atlas-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn sh(cwd: &Path, args: &[&str]) {
        let status = std::process::Command::new("git")
            .args(["-c", "user.name=t", "-c", "user.email=t@t"])
            .args(args)
            .current_dir(cwd)
            .output()
            .unwrap();
        assert!(status.status.success(), "{:?}", status);
    }

    fn make_repo(dir: &Path) {
        sh(dir, &["init", "-q", "-b", "main"]);
        fs::write(dir.join("a.txt"), "x".repeat(400_000)).unwrap();
        sh(dir, &["add", "."]);
        sh(dir, &["commit", "-q", "-m", "init"]);
    }

    #[test]
    fn large_output_does_not_deadlock() {
        let dir = temp_dir("large");
        make_repo(&dir);
        let started = Instant::now();
        let out = run_git(&["show", "HEAD"], Some(dir.to_str().unwrap())).unwrap();
        assert!(out.stdout.len() > 400_000);
        assert!(started.elapsed().as_secs() < 10);
    }

    #[test]
    fn clone_and_pull_flow() {
        let base = temp_dir("flow");
        let origin = base.join("origin");
        fs::create_dir_all(&origin).unwrap();
        make_repo(&origin);
        let dest = base.join("dest");
        fs::create_dir_all(&dest).unwrap();

        let cloned = tauri::async_runtime::block_on(git_clone(
            origin.to_string_lossy().to_string(),
            dest.to_string_lossy().to_string(),
            Some("copy".into()),
        ))
        .unwrap();
        assert!(Path::new(&cloned).join(".git").exists());

        // Existing target is refused and left untouched.
        let again = tauri::async_runtime::block_on(git_clone(
            origin.to_string_lossy().to_string(),
            dest.to_string_lossy().to_string(),
            Some("copy".into()),
        ));
        assert!(again.is_err());
        assert!(Path::new(&cloned).join("a.txt").exists());

        // Remote moves ahead; pull fast-forwards.
        fs::write(origin.join("b.txt"), "new").unwrap();
        sh(&origin, &["add", "."]);
        sh(&origin, &["commit", "-q", "-m", "second"]);
        tauri::async_runtime::block_on(git_pull(cloned.clone())).unwrap();
        assert!(Path::new(&cloned).join("b.txt").exists());

        // Dirty tree: refuse to pull.
        fs::write(Path::new(&cloned).join("a.txt"), "local edit").unwrap();
        let dirty = tauri::async_runtime::block_on(git_pull(cloned.clone()));
        assert!(dirty.unwrap_err().contains("uncommitted"));
        assert_eq!(
            fs::read_to_string(Path::new(&cloned).join("a.txt")).unwrap(),
            "local edit"
        );
    }

    #[test]
    fn failed_clone_removes_its_folder() {
        let dest = temp_dir("fail");
        let result = tauri::async_runtime::block_on(git_clone(
            dest.join("missing-repo").to_string_lossy().to_string(),
            dest.to_string_lossy().to_string(),
            Some("broken".into()),
        ));
        assert!(result.is_err());
        assert!(!dest.join("broken").exists());
    }

    #[test]
    fn private_https_repo_fails_fast_without_prompting() {
        let dest = temp_dir("private");
        let started = Instant::now();
        let result = tauri::async_runtime::block_on(git_clone(
            "https://github.com/atlas-nonexistent-org-xyz/private-repo-xyz.git".into(),
            dest.to_string_lossy().to_string(),
            None,
        ));
        assert!(result.is_err());
        assert!(started.elapsed().as_secs() < 60);
        assert!(!dest.join("private-repo-xyz").exists());
    }

    #[test]
    fn incomplete_clone_detection() {
        let dir = temp_dir("incomplete");
        fs::write(dir.join("file"), "x").unwrap();
        assert!(is_incomplete_clone(&dir));
        fs::create_dir_all(dir.join(".git")).unwrap();
        assert!(!is_incomplete_clone(&dir));
    }
}
