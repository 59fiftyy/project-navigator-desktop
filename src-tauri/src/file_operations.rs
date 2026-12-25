//! Local, opt-in filesystem transfers. No replacement, no symlink traversal.
use std::{
    fs, io,
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
};
pub static ENABLED: AtomicBool = AtomicBool::new(false);

fn canonical_plain(path: &Path) -> Result<PathBuf, String> {
    // Reject symlinks in every existing component, including parents.
    for component in path.ancestors() {
        let meta = fs::symlink_metadata(component).map_err(|e| e.to_string())?;
        if meta.file_type().is_symlink() {
            return Err("Symbolic links are not supported for transfers.".into());
        }
    }
    fs::canonicalize(path).map_err(|e| e.to_string())
}
fn inspect_tree(path: &Path) -> Result<(), String> {
    let meta = fs::symlink_metadata(path).map_err(|e| e.to_string())?;
    if meta.is_file() {
        return Ok(());
    }
    if !meta.is_dir() {
        return Err("Only regular files and folders can be transferred; links are refused.".into());
    }
    for item in fs::read_dir(path).map_err(|e| e.to_string())? {
        inspect_tree(&item.map_err(|e| e.to_string())?.path())?;
    }
    Ok(())
}
fn plan(
    root: &Path,
    source: &Path,
    destination: &Path,
    copy: bool,
) -> Result<(PathBuf, PathBuf), String> {
    let root = canonical_plain(root)?;
    let source = canonical_plain(source)?;
    let destination = canonical_plain(destination)?;
    if !root.is_dir() || !destination.is_dir() {
        return Err("Choose an existing destination folder.".into());
    }
    if source == root || (!copy && !source.starts_with(&root)) {
        return Err(
            "The project root cannot be moved, and moves must start inside the project.".into(),
        );
    }
    if copy && !destination.starts_with(&root) {
        return Err("Imported files must be copied into the project.".into());
    }
    if destination.starts_with(&source) {
        return Err("A folder cannot be dropped inside itself.".into());
    }
    inspect_tree(&source)?;
    let target = destination.join(source.file_name().ok_or("Invalid source name")?);
    if fs::symlink_metadata(&target).is_ok() {
        return Err(format!(
            "Already exists: {}. Nothing was overwritten.",
            target.display()
        ));
    }
    Ok((source, target))
}
fn copy_new(source: &Path, target: &Path) -> io::Result<()> {
    let metadata = fs::symlink_metadata(source)?;
    if metadata.is_file() {
        let mut input = fs::File::open(source)?;
        let mut output = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(target)?;
        let copied = io::copy(&mut input, &mut output).and_then(|_| output.sync_all());
        if copied.is_err() {
            drop(output);
            let _ = fs::remove_file(target);
        }
        copied
    } else if metadata.is_dir() {
        fs::create_dir(target)?;
        let copied = (|| {
            for item in fs::read_dir(source)? {
                let item = item?;
                copy_new(&item.path(), &target.join(item.file_name()))?;
            }
            Ok(())
        })();
        if copied.is_err() {
            let _ = fs::remove_dir_all(target);
        }
        copied
    } else {
        Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "Links and special files are not supported",
        ))
    }
}
#[cfg(target_os = "linux")]
fn move_new(source: &Path, target: &Path) -> io::Result<()> {
    use std::{ffi::CString, os::unix::ffi::OsStrExt};
    extern "C" {
        fn renameat2(
            olddirfd: i32,
            oldpath: *const std::ffi::c_char,
            newdirfd: i32,
            newpath: *const std::ffi::c_char,
            flags: u32,
        ) -> i32;
    }
    let source = CString::new(source.as_os_str().as_bytes())?;
    let target = CString::new(target.as_os_str().as_bytes())?;
    // RENAME_NOREPLACE makes collision refusal atomic, including empty directories.
    if unsafe { renameat2(-100, source.as_ptr(), -100, target.as_ptr(), 1) } == 0 {
        Ok(())
    } else {
        Err(io::Error::last_os_error())
    }
}
#[cfg(target_os = "windows")]
fn move_new(source: &Path, target: &Path) -> io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    #[link(name = "kernel32")]
    extern "system" {
        fn MoveFileW(source: *const u16, target: *const u16) -> i32;
    }
    let source: Vec<u16> = source.as_os_str().encode_wide().chain(Some(0)).collect();
    let target: Vec<u16> = target.as_os_str().encode_wide().chain(Some(0)).collect();
    if unsafe { MoveFileW(source.as_ptr(), target.as_ptr()) } != 0 {
        Ok(())
    } else {
        Err(io::Error::last_os_error())
    }
}
#[cfg(not(any(target_os = "linux", target_os = "windows")))]
fn move_new(_: &Path, _: &Path) -> io::Result<()> {
    Err(io::Error::new(
        io::ErrorKind::Unsupported,
        "Safe moves are supported on Windows and Linux",
    ))
}

pub fn transfer(
    root: &Path,
    sources: &[String],
    destination: &Path,
    copy: bool,
) -> Result<(), String> {
    if !ENABLED.load(Ordering::SeqCst) {
        return Err("Enable file drag & drop in Settings first.".into());
    }
    if sources.is_empty() || (!copy && sources.len() != 1) {
        return Err("Move one item at a time.".into());
    }
    let plans: Vec<_> = sources
        .iter()
        .map(|source| plan(root, Path::new(source), destination, copy))
        .collect::<Result<_, _>>()?;
    let mut targets = std::collections::HashSet::new();
    for (_, target) in &plans {
        if !targets.insert(target.clone()) {
            return Err(
                "Two items have the same destination name. Nothing was transferred.".into(),
            );
        }
    }
    let mut completed = 0;
    for (source, target) in plans {
        let result = if copy {
            copy_new(&source, &target)
        } else {
            move_new(&source, &target)
        };
        result.map_err(|e| format!("Transfer stopped after {completed} completed item(s): {e}. No existing files were overwritten. Moves between disks may be unsupported; the source is retained on a failed move."))?;
        completed += 1;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    static SETTING_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
    fn fixture(name: &str) -> PathBuf {
        let path =
            std::env::temp_dir().join(format!("atlas-transfer-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&path);
        fs::create_dir_all(path.join("project/dest")).unwrap();
        path
    }
    #[test]
    fn disabled_refuses_writes() {
        let _guard = SETTING_LOCK.lock().unwrap();
        ENABLED.store(false, Ordering::SeqCst);
        let p = fixture("disabled");
        let source = p.join("project/a");
        fs::write(&source, "unchanged").unwrap();
        assert_eq!(
            transfer(
                &p.join("project"),
                &[source.to_string_lossy().into_owned()],
                &p.join("project/dest"),
                false
            )
            .unwrap_err(),
            "Enable file drag & drop in Settings first."
        );
        assert!(source.exists());
        assert!(!p.join("project/dest/a").exists());
        fs::remove_dir_all(p).unwrap();
    }
    #[test]
    fn move_and_collision_preserve_contents() {
        let p = fixture("move");
        let root = p.join("project");
        fs::write(root.join("a"), "original").unwrap();
        let (source, target) = plan(&root, &root.join("a"), &root.join("dest"), false).unwrap();
        move_new(&source, &target).unwrap();
        assert!(!source.exists());
        assert_eq!(fs::read_to_string(&target).unwrap(), "original");
        fs::write(&source, "new").unwrap();
        assert!(move_new(&source, &target).is_err());
        assert_eq!(fs::read_to_string(&target).unwrap(), "original");
        assert!(source.exists());
        fs::remove_dir_all(p).unwrap();
    }
    #[test]
    fn copy_folder_keeps_source_and_refuses_replacement() {
        let p = fixture("copy");
        fs::create_dir(p.join("external")).unwrap();
        fs::write(p.join("external/a"), "data").unwrap();
        let (source, target) = plan(
            &p.join("project"),
            &p.join("external"),
            &p.join("project/dest"),
            true,
        )
        .unwrap();
        copy_new(&source, &target).unwrap();
        assert!(source.join("a").exists());
        assert!(target.join("a").exists());
        assert!(copy_new(&source, &target).is_err());
        fs::remove_dir_all(p).unwrap();
    }
    #[test]
    fn rejects_root_descendant_and_outside_source() {
        let p = fixture("scope");
        let root = p.join("project");
        assert!(plan(&root, &root, &root.join("dest"), false).is_err());
        assert!(plan(&root, &root.join("dest"), &root.join("dest"), false).is_err());
        fs::write(p.join("outside"), "x").unwrap();
        assert!(plan(&root, &p.join("outside"), &root, false).is_err());
        assert!(plan(&root, &p.join("outside"), &p, true).is_err());
        fs::remove_dir_all(p).unwrap();
    }
    #[cfg(unix)]
    #[test]
    fn rejects_links_in_source_and_destination() {
        let p = fixture("links");
        let root = p.join("project");
        fs::write(root.join("a"), "x").unwrap();
        std::os::unix::fs::symlink(root.join("a"), root.join("link")).unwrap();
        assert!(plan(&root, &root.join("link"), &root.join("dest"), false).is_err());
        std::os::unix::fs::symlink(root.join("dest"), root.join("alias")).unwrap();
        assert!(plan(&root, &root.join("a"), &root.join("alias"), false).is_err());
        fs::remove_dir_all(p).unwrap();
    }
    #[test]
    fn directory_move_never_replaces_even_an_empty_folder() {
        let p = fixture("directory-move");
        let root = p.join("project");
        fs::create_dir(root.join("folder")).unwrap();
        fs::write(root.join("folder/a"), "original").unwrap();
        fs::create_dir(root.join("dest/folder")).unwrap();
        assert!(move_new(&root.join("folder"), &root.join("dest/folder")).is_err());
        assert!(root.join("folder/a").exists());
        assert!(!root.join("dest/folder/a").exists());
        fs::remove_dir(root.join("dest/folder")).unwrap();
        move_new(&root.join("folder"), &root.join("dest/folder")).unwrap();
        assert_eq!(
            fs::read_to_string(root.join("dest/folder/a")).unwrap(),
            "original"
        );
        assert!(!root.join("folder").exists());
        fs::remove_dir_all(p).unwrap();
    }
    #[test]
    fn duplicate_batch_names_are_refused_before_any_write() {
        let _guard = SETTING_LOCK.lock().unwrap();
        let p = fixture("duplicates");
        fs::create_dir(p.join("one")).unwrap();
        fs::create_dir(p.join("two")).unwrap();
        fs::write(p.join("one/a"), "one").unwrap();
        fs::write(p.join("two/a"), "two").unwrap();
        ENABLED.store(true, Ordering::SeqCst);
        let result = transfer(
            &p.join("project"),
            &[
                p.join("one/a").to_string_lossy().into_owned(),
                p.join("two/a").to_string_lossy().into_owned(),
            ],
            &p.join("project/dest"),
            true,
        );
        ENABLED.store(false, Ordering::SeqCst);
        assert_eq!(
            result.unwrap_err(),
            "Two items have the same destination name. Nothing was transferred."
        );
        assert!(!p.join("project/dest/a").exists());
        fs::remove_dir_all(p).unwrap();
    }
}
