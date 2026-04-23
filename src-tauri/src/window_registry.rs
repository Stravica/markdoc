use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// Canonical path → window label registry for the one-window-per-file model.
///
/// Every file currently shown in a viewer window is registered here so we can:
///   1. Route subsequent opens of the same file to the existing window (focus it
///      instead of spawning a duplicate).
///   2. Build the Window menu with labels/paths/titles of all open viewers.
///   3. Release entries when a window is destroyed.
#[derive(Default)]
pub struct WindowRegistry {
    /// Canonical absolute path → window label.
    by_path: HashMap<PathBuf, String>,
    /// Window label → canonical path.
    by_label: HashMap<String, PathBuf>,
    /// Allocator for new `viewer-<N>` labels. Monotonic within a process run.
    next_viewer_index: u32,
}

impl WindowRegistry {
    pub fn new() -> Self {
        Self {
            by_path: HashMap::new(),
            by_label: HashMap::new(),
            next_viewer_index: 1,
        }
    }

    /// Look up the window label currently hosting `path`. The lookup is exact
    /// on the canonical key — callers should canonicalise first.
    pub fn lookup_by_path(&self, path: &Path) -> Option<&str> {
        self.by_path.get(path).map(String::as_str)
    }

    /// Look up the path registered for `label`.
    pub fn lookup_by_label(&self, label: &str) -> Option<&Path> {
        self.by_label.get(label).map(PathBuf::as_path)
    }

    /// Register a `label ↔ path` mapping. Overwrites any previous mapping
    /// for either side (callers should release stale entries explicitly).
    pub fn register(&mut self, label: String, path: PathBuf) {
        // If the label was previously pointed at a different path, drop that reverse entry.
        if let Some(old_path) = self.by_label.insert(label.clone(), path.clone()) {
            if old_path != path {
                self.by_path.remove(&old_path);
            }
        }
        // If the path was previously owned by a different label, drop that forward entry.
        if let Some(old_label) = self.by_path.insert(path, label.clone()) {
            if old_label != label {
                self.by_label.remove(&old_label);
            }
        }
    }

    /// Release the mapping indexed by label.
    pub fn release_label(&mut self, label: &str) {
        if let Some(path) = self.by_label.remove(label) {
            self.by_path.remove(&path);
        }
    }

    /// Release the mapping indexed by path.
    #[allow(dead_code)]
    pub fn release_path(&mut self, path: &Path) {
        if let Some(label) = self.by_path.remove(path) {
            self.by_label.remove(&label);
        }
    }

    /// Allocate the next `viewer-<N>` label. The counter is monotonic for the
    /// lifetime of the process — reuse is avoided even if windows close.
    pub fn next_viewer_label(&mut self) -> String {
        let label = format!("viewer-{}", self.next_viewer_index);
        self.next_viewer_index += 1;
        label
    }

    /// List all registered mappings. Order is unspecified.
    pub fn list(&self) -> Vec<(String, PathBuf)> {
        self.by_label
            .iter()
            .map(|(label, path)| (label.clone(), path.clone()))
            .collect()
    }
}

/// Serialisable shape returned by `list_open_file_windows`.
#[derive(Serialize, Clone, Debug)]
pub struct OpenFileWindow {
    pub label: String,
    pub path: String,
    pub title: String,
}

/// Managed state wrapper suitable for Tauri's `State<T>` injection.
#[derive(Default)]
pub struct ManagedWindowRegistry(pub Mutex<WindowRegistry>);

impl ManagedWindowRegistry {
    pub fn new() -> Self {
        Self(Mutex::new(WindowRegistry::new()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn empty_registry_has_no_entries() {
        let registry = WindowRegistry::new();
        assert!(registry
            .lookup_by_path(Path::new("/tmp/whatever.md"))
            .is_none());
        assert!(registry.lookup_by_label("main").is_none());
        assert!(registry.list().is_empty());
    }

    #[test]
    fn register_and_lookup_round_trip() {
        let mut registry = WindowRegistry::new();
        let path = PathBuf::from("/tmp/example.md");
        registry.register("main".to_string(), path.clone());

        assert_eq!(registry.lookup_by_path(&path), Some("main"));
        assert_eq!(registry.lookup_by_label("main"), Some(path.as_path()));

        let listed = registry.list();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].0, "main");
        assert_eq!(listed[0].1, path);
    }

    #[test]
    fn release_label_clears_both_sides() {
        let mut registry = WindowRegistry::new();
        let path = PathBuf::from("/tmp/bye.md");
        registry.register("viewer-1".to_string(), path.clone());
        assert!(registry.lookup_by_label("viewer-1").is_some());
        assert!(registry.lookup_by_path(&path).is_some());

        registry.release_label("viewer-1");
        assert!(registry.lookup_by_label("viewer-1").is_none());
        assert!(registry.lookup_by_path(&path).is_none());
    }

    #[test]
    fn release_path_clears_both_sides() {
        let mut registry = WindowRegistry::new();
        let path = PathBuf::from("/tmp/gone.md");
        registry.register("viewer-9".to_string(), path.clone());

        registry.release_path(&path);
        assert!(registry.lookup_by_label("viewer-9").is_none());
        assert!(registry.lookup_by_path(&path).is_none());
    }

    #[test]
    fn label_allocator_is_monotonic() {
        let mut registry = WindowRegistry::new();
        assert_eq!(registry.next_viewer_label(), "viewer-1");
        assert_eq!(registry.next_viewer_label(), "viewer-2");
        // Register then release — next label should still advance, not reuse.
        registry.register("viewer-2".to_string(), PathBuf::from("/tmp/a.md"));
        registry.release_label("viewer-2");
        assert_eq!(registry.next_viewer_label(), "viewer-3");
    }

    #[test]
    fn re_registering_same_path_to_same_label_keeps_mapping() {
        let mut registry = WindowRegistry::new();
        let path = PathBuf::from("/tmp/stable.md");
        registry.register("main".to_string(), path.clone());
        registry.register("main".to_string(), path.clone());
        assert_eq!(registry.lookup_by_label("main"), Some(path.as_path()));
        assert_eq!(registry.lookup_by_path(&path), Some("main"));
        assert_eq!(registry.list().len(), 1);
    }

    #[test]
    fn re_registering_path_under_new_label_releases_old_label() {
        let mut registry = WindowRegistry::new();
        let path = PathBuf::from("/tmp/moved.md");
        registry.register("main".to_string(), path.clone());
        registry.register("viewer-3".to_string(), path.clone());

        assert_eq!(registry.lookup_by_path(&path), Some("viewer-3"));
        assert!(registry.lookup_by_label("main").is_none());
        assert_eq!(registry.lookup_by_label("viewer-3"), Some(path.as_path()));
    }

    #[test]
    fn label_allocator_does_not_reuse_released_labels() {
        let mut registry = WindowRegistry::new();
        let first = registry.next_viewer_label();
        assert_eq!(first, "viewer-1");

        // Register, then release it — the next allocation must still advance.
        registry.register(first.clone(), PathBuf::from("/tmp/a.md"));
        registry.release_label(&first);
        assert_eq!(registry.next_viewer_label(), "viewer-2");

        // Even across many register/release cycles, the counter is monotonic.
        for _ in 0..5 {
            let label = registry.next_viewer_label();
            registry.register(label.clone(), PathBuf::from(format!("/tmp/{}.md", label)));
            registry.release_label(&label);
        }
        // Two labels were allocated (viewer-1, viewer-2) before this loop, so
        // we've now allocated up to viewer-7.
        assert_eq!(registry.next_viewer_label(), "viewer-8");
    }

    /// Verifies that two paths which canonicalise to the same absolute path
    /// (here, a file and a symlink to it) collapse to a single registry entry
    /// when callers normalise with `fs::canonicalize`.
    #[cfg(unix)]
    #[test]
    fn canonical_path_via_symlink_collapses_to_same_entry() {
        use std::fs;
        use std::os::unix::fs::symlink;

        let dir = tempfile::tempdir().expect("tempdir");
        let real = dir.path().join("real.md");
        fs::write(&real, b"# Hi\n").expect("write file");

        let link = dir.path().join("alias.md");
        if symlink(&real, &link).is_err() {
            // Environment forbids symlinks — skip cleanly.
            return;
        }

        let canon_real = fs::canonicalize(&real).expect("canonicalize real");
        let canon_link = fs::canonicalize(&link).expect("canonicalize link");
        assert_eq!(
            canon_real, canon_link,
            "symlink should canonicalize to the real path",
        );

        let mut registry = WindowRegistry::new();
        registry.register("main".to_string(), canon_real.clone());
        // Re-opening via the symlinked path should resolve to the same registry
        // entry — we must look up using the canonical form.
        assert_eq!(registry.lookup_by_path(&canon_link), Some("main"));
        assert_eq!(registry.list().len(), 1);
    }

    /// Paths containing `..` components should collapse after canonicalisation.
    /// We build a path like `<tmp>/a/../a/file.md` and expect it to match the
    /// already-registered canonical entry for `<tmp>/a/file.md`.
    #[test]
    fn canonical_path_via_dotdot_collapses_to_same_entry() {
        use std::fs;

        let dir = tempfile::tempdir().expect("tempdir");
        let sub = dir.path().join("a");
        fs::create_dir_all(&sub).expect("mkdir");
        let file = sub.join("file.md");
        fs::write(&file, b"# Hi\n").expect("write file");

        let canonical = fs::canonicalize(&file).expect("canonicalize file");
        let dotdot = dir.path().join("a").join("..").join("a").join("file.md");
        let canon_dotdot = fs::canonicalize(&dotdot).expect("canonicalize dotdot");
        assert_eq!(canonical, canon_dotdot);

        let mut registry = WindowRegistry::new();
        registry.register("main".to_string(), canonical.clone());
        assert_eq!(registry.lookup_by_path(&canon_dotdot), Some("main"));
    }
}
