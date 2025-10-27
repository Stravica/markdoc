use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};

/// Unique identifier for documents
pub type DocumentId = String;

/// Unique identifier for windows
pub type WindowLabel = String;

/// Represents a markdown document
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Document {
    pub id: DocumentId,
    pub content: String,
    pub file_path: Option<String>,
    pub has_unsaved_changes: bool,
    pub last_saved_at: Option<i64>, // Unix timestamp
}

impl Document {
    pub fn with_content(id: DocumentId, content: String, file_path: Option<String>) -> Self {
        Self {
            id,
            content,
            file_path,
            has_unsaved_changes: false,
            last_saved_at: None,
        }
    }
}

/// Location of a document (main window tab or detached window)
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub enum DocumentLocation {
    MainWindow { tab_index: usize },
    DetachedWindow { window_label: WindowLabel },
}

/// Registry entry tracking document and its location
#[derive(Clone, Debug)]
struct DocumentEntry {
    document: Document,
    location: DocumentLocation,
}

/// Global document registry
#[derive(Default)]
pub struct DocumentRegistry {
    documents: HashMap<DocumentId, DocumentEntry>,
    tab_order: Vec<DocumentId>, // Ordered list of documents in main window
    active_tab_index: Option<usize>,
    next_id: u64,
}

impl DocumentRegistry {
    pub fn new() -> Self {
        Self {
            documents: HashMap::new(),
            tab_order: Vec::new(),
            active_tab_index: None,
            next_id: 1,
        }
    }

    /// Generate a unique document ID
    pub fn generate_id(&mut self) -> DocumentId {
        let id = format!("doc_{}", self.next_id);
        self.next_id += 1;
        id
    }

    /// Create a new document in the main window
    /// If a document with the same file_path already exists, returns that document's ID
    /// instead of creating a duplicate. This provides atomic duplicate detection.
    pub fn create_document(
        &mut self,
        content: String,
        file_path: Option<String>,
    ) -> Result<DocumentId, String> {
        // Check for existing document with same file_path (atomic duplicate detection)
        if let Some(ref path) = file_path {
            for (doc_id, entry) in &self.documents {
                if entry.document.file_path.as_ref() == Some(path) {
                    println!("[Registry] Document with file_path '{}' already exists (ID: {}), returning existing ID", path, doc_id);
                    // Document already exists, return its ID instead of creating duplicate
                    return Ok(doc_id.clone());
                }
            }
        }

        let id = self.generate_id();
        let document = Document::with_content(id.clone(), content, file_path.clone());
        let tab_index = self.tab_order.len();

        if let Some(ref path) = file_path {
            println!("[Registry] Creating new document with file_path '{}' (ID: {})", path, id);
        } else {
            println!("[Registry] Creating new untitled document (ID: {})", id);
        }

        self.tab_order.push(id.clone());
        self.documents.insert(
            id.clone(),
            DocumentEntry {
                document,
                location: DocumentLocation::MainWindow { tab_index },
            },
        );

        // If this is the first document, make it active
        if self.active_tab_index.is_none() {
            self.active_tab_index = Some(0);
        }

        Ok(id)
    }

    /// Get a document by ID
    pub fn get_document(&self, id: &DocumentId) -> Option<&Document> {
        self.documents.get(id).map(|entry| &entry.document)
    }

    /// Update document content
    pub fn update_document(&mut self, id: &DocumentId, content: String) -> Result<(), String> {
        let entry = self
            .documents
            .get_mut(id)
            .ok_or_else(|| format!("Document {} not found", id))?;

        entry.document.content = content;
        entry.document.has_unsaved_changes = true;

        Ok(())
    }

    /// Mark document as saved
    pub fn mark_saved(&mut self, id: &DocumentId, timestamp: i64) -> Result<(), String> {
        let entry = self
            .documents
            .get_mut(id)
            .ok_or_else(|| format!("Document {} not found", id))?;

        entry.document.has_unsaved_changes = false;
        entry.document.last_saved_at = Some(timestamp);

        Ok(())
    }

    /// Update document file path
    pub fn update_file_path(&mut self, id: &DocumentId, file_path: String) -> Result<(), String> {
        let entry = self
            .documents
            .get_mut(id)
            .ok_or_else(|| format!("Document {} not found", id))?;

        entry.document.file_path = Some(file_path);

        Ok(())
    }

    /// Get all documents in main window (ordered by tab position)
    pub fn get_main_window_documents(&self) -> Vec<Document> {
        self.tab_order
            .iter()
            .filter_map(|id| self.get_document(id))
            .cloned()
            .collect()
    }

    /// Get active document ID in main window
    pub fn get_active_document_id(&self) -> Option<DocumentId> {
        self.active_tab_index
            .and_then(|idx| self.tab_order.get(idx))
            .cloned()
    }

    /// Set active tab by document ID
    pub fn set_active_document(&mut self, id: &DocumentId) -> Result<(), String> {
        let index = self
            .tab_order
            .iter()
            .position(|doc_id| doc_id == id)
            .ok_or_else(|| format!("Document {} not in main window", id))?;

        self.active_tab_index = Some(index);
        Ok(())
    }

    /// Close a document
    pub fn close_document(&mut self, id: &DocumentId) -> Result<DocumentLocation, String> {
        let entry = self
            .documents
            .remove(id)
            .ok_or_else(|| format!("Document {} not found", id))?;

        // If in main window, remove from tab order and adjust active index
        if let DocumentLocation::MainWindow { tab_index } = entry.location {
            self.tab_order.remove(tab_index);

            // Update tab indices for remaining documents
            for (_doc_id, entry) in self.documents.iter_mut() {
                if let DocumentLocation::MainWindow {
                    tab_index: existing_index,
                } = &mut entry.location
                {
                    if *existing_index > tab_index {
                        *existing_index -= 1;
                    }
                }
            }

            // Adjust active tab index
            if let Some(active_idx) = self.active_tab_index {
                if active_idx >= self.tab_order.len() {
                    self.active_tab_index = if self.tab_order.is_empty() {
                        None
                    } else {
                        Some(self.tab_order.len() - 1)
                    };
                }
            }
        }

        Ok(entry.location)
    }

    /// Move document to detached window
    pub fn detach_document(
        &mut self,
        id: &DocumentId,
        window_label: WindowLabel,
    ) -> Result<(), String> {
        // First, get the current location and check if it exists
        let current_location = self
            .documents
            .get(id)
            .ok_or_else(|| format!("Document {} not found", id))?
            .location
            .clone();

        // If in main window, remove from tab order
        if let DocumentLocation::MainWindow { tab_index } = current_location {
            self.tab_order.remove(tab_index);

            // Update tab indices for remaining documents
            for (_doc_id, other_entry) in self.documents.iter_mut() {
                if let DocumentLocation::MainWindow {
                    tab_index: existing_index,
                } = &mut other_entry.location
                {
                    if *existing_index > tab_index {
                        *existing_index -= 1;
                    }
                }
            }

            // Adjust active tab index
            if let Some(active_idx) = self.active_tab_index {
                if active_idx == tab_index {
                    self.active_tab_index = if self.tab_order.is_empty() {
                        None
                    } else if active_idx >= self.tab_order.len() {
                        Some(self.tab_order.len() - 1)
                    } else {
                        Some(active_idx)
                    };
                } else if active_idx > tab_index {
                    self.active_tab_index = Some(active_idx - 1);
                }
            }
        }

        // Now update the location
        if let Some(entry) = self.documents.get_mut(id) {
            entry.location = DocumentLocation::DetachedWindow { window_label };
        }

        Ok(())
    }

    /// Reattach document to main window, returning the window label of the detached window
    pub fn reattach_document(&mut self, id: &DocumentId) -> Result<Option<WindowLabel>, String> {
        let entry = self
            .documents
            .get_mut(id)
            .ok_or_else(|| format!("Document {} not found", id))?;

        // Only reattach if currently detached
        if let DocumentLocation::DetachedWindow { window_label } = &entry.location {
            let window_label = window_label.clone();
            let tab_index = self.tab_order.len();
            self.tab_order.push(id.clone());
            entry.location = DocumentLocation::MainWindow { tab_index };

            // Make it active
            self.active_tab_index = Some(tab_index);

            Ok(Some(window_label))
        } else {
            Err("Document is already in main window".to_string())
        }
    }

    /// Reorder tabs in main window
    pub fn reorder_tabs(&mut self, from_index: usize, to_index: usize) -> Result<(), String> {
        if from_index >= self.tab_order.len() || to_index >= self.tab_order.len() {
            return Err("Index out of bounds".to_string());
        }

        let doc_id = self.tab_order.remove(from_index);
        self.tab_order.insert(to_index, doc_id);

        // Update location indices
        for (index, doc_id) in self.tab_order.iter().enumerate() {
            if let Some(entry) = self.documents.get_mut(doc_id) {
                entry.location = DocumentLocation::MainWindow { tab_index: index };
            }
        }

        // Update active tab index if needed
        if let Some(active_idx) = self.active_tab_index {
            if active_idx == from_index {
                self.active_tab_index = Some(to_index);
            } else if from_index < active_idx && to_index >= active_idx {
                self.active_tab_index = Some(active_idx - 1);
            } else if from_index > active_idx && to_index <= active_idx {
                self.active_tab_index = Some(active_idx + 1);
            }
        }

        Ok(())
    }

    /// Get all detached window labels with their document titles
    pub fn get_detached_windows(&self) -> Vec<(WindowLabel, DocumentId, String)> {
        self.documents
            .iter()
            .filter_map(|(id, entry)| {
                if let DocumentLocation::DetachedWindow { window_label } = &entry.location {
                    let title = entry.document.file_path
                        .as_ref()
                        .and_then(|path| {
                            std::path::Path::new(path)
                                .file_name()
                                .and_then(|name| name.to_str())
                                .map(|s| s.to_string())
                        })
                        .unwrap_or_else(|| "Untitled".to_string());
                    Some((window_label.clone(), id.clone(), title))
                } else {
                    None
                }
            })
            .collect()
    }
}

/// Managed state wrapper
#[derive(Default)]
pub struct ManagedDocumentRegistry(pub Arc<Mutex<DocumentRegistry>>);

impl ManagedDocumentRegistry {
    pub fn new() -> Self {
        Self(Arc::new(Mutex::new(DocumentRegistry::new())))
    }
}

/// Broadcast document update to all relevant windows
pub fn broadcast_document_update(app: &AppHandle, doc_id: &DocumentId, document: &Document) {
    let _ = app.emit("document://updated", (doc_id.clone(), document.clone()));
}

/// Broadcast registry state to main window
pub fn broadcast_registry_state(app: &AppHandle, registry: &DocumentRegistry) {
    #[derive(Serialize, Clone)]
    struct RegistryState {
        documents: Vec<Document>,
        active_index: Option<usize>,
    }

    let state = RegistryState {
        documents: registry.get_main_window_documents(),
        active_index: registry.active_tab_index,
    };

    let _ = app.emit("registry://state", state);
}
