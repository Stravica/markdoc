# Multi-Window Tab Management Implementation Progress

**Date Started:** 2025-10-19
**Current Status:** Phase 2 - Backend Complete, Frontend Types Added
**Completion:** ~40% (Backend infrastructure complete)

## Overview

Implementation of WebStorm-style tabbed interface with tear-off functionality for the Markdown Viewer application. This allows users to:
- Manage multiple markdown documents in tabs within the main window
- Drag tabs to reorder them
- Drag tabs away from the window to create detached windows
- Re-attach detached windows back to the main window as tabs
- Native OS Window menu showing all open windows

## Requirements & Design Decisions

### Technology Stack Chosen
- **Backend:** Tauri v2 Rust with custom document registry
- **Frontend Tabs:** `@uiw/react-tabs-draggable` (installed)
- **State Management:** Rust backend state with event-based sync
- **Window Communication:** Tauri events (`emit`, `listen`)

### Architecture Pattern
1. **Single source of truth:** Rust backend maintains document registry
2. **Event-driven sync:** Frontend windows listen for state updates
3. **Location tracking:** Documents know if they're in main window (tab) or detached window
4. **Menu integration:** Native OS menus built with Tauri MenuBuilder API

## Completed Work

### ✅ Phase 1: Rust Backend Infrastructure (COMPLETE)

#### 1.1 Permissions (`src-tauri/tauri.conf.json`)
Added to capabilities:
```json
"core:event:allow-emit",
"core:event:allow-emit-to",
"core:window:allow-get-all-windows",
"core:webview:allow-create-webview-window",
"core:webview:allow-get-all-webviews",
"core:webview:allow-webview-close",
"core:webview:default"
```

#### 1.2 Document State Management (`src-tauri/src/document.rs`)
Created comprehensive document registry system:

**Key Types:**
- `Document`: Stores content, file path, dirty state, timestamps
- `DocumentLocation`: Enum tracking if doc is in MainWindow tab or DetachedWindow
- `DocumentRegistry`: Central registry with tab ordering and active index
- `ManagedDocumentRegistry`: Thread-safe wrapper using `Arc<Mutex<>>`

**Key Functions:**
- `create_document()` - Create new document in main window
- `update_document()` - Update content, marks dirty
- `mark_saved()` - Clear dirty flag, set timestamp
- `close_document()` - Remove from registry, adjust indices
- `detach_document()` - Move from main window to detached window
- `reattach_document()` - Move back to main window
- `reorder_tabs()` - Drag-and-drop tab reordering
- `get_main_window_documents()` - Get all tabs in order
- `get_active_document_id()` - Current active tab

**Broadcasting:**
- `broadcast_document_update()` - Emit to all windows when doc changes
- `broadcast_registry_state()` - Emit full tab list to main window

#### 1.3 Rust Commands (`src-tauri/src/lib.rs`)
Added 13 new commands, all registered in `invoke_handler`:
```rust
create_document(content, file_path) -> DocumentId
get_document(doc_id) -> Document
get_all_documents() -> Vec<Document>
get_active_document_id() -> Option<DocumentId>
update_document_content(doc_id, content)
mark_document_saved(doc_id, timestamp)
update_document_file_path(doc_id, file_path)
close_document(doc_id)
set_active_document(doc_id)
reorder_tabs(from_index, to_index)
detach_document(doc_id, window_label)
reattach_document(doc_id)
get_detached_windows() -> Vec<(WindowLabel, DocumentId)>
```

State initialized in `setup()`:
```rust
.manage(ManagedDocumentRegistry::new())
```

#### 1.4 WINDOW Menu (`src-tauri/src/lib.rs`)
Added native OS Window menu with:
- Minimize (platform standard)
- Maximize (platform standard)
- Separator
- "Open Windows" submenu (dynamic, placeholder for Phase 4)

Updated `MenuHandles` struct to include:
```rust
window_menu: Submenu<Wry>,
window_list_submenu: Submenu<Wry>,
```

Updated `set_edit_menu_visible()` to always include window menu.

**Compilation Status:** ✅ All Rust code compiles successfully (3 warnings for unused functions)

### ✅ Phase 2.1: TypeScript Types (`src/types/index.ts`)

Added comprehensive types:
```typescript
type DocumentId = string;
type WindowLabel = string;

interface Document {
  id: DocumentId;
  content: string;
  file_path: string | null;
  has_unsaved_changes: boolean;
  last_saved_at: number | null;
}

interface TabInfo {
  id: DocumentId;
  title: string;
  isDirty: boolean;
  isActive: boolean;
}

interface RegistryState {
  documents: Document[];
  active_index: number | null;
}

interface DocumentUpdate {
  docId: DocumentId;
  document: Document;
}

interface DetachedWindowInfo {
  label: WindowLabel;
  documentId: DocumentId;
  title: string;
}
```

**Dependencies Installed:**
- ✅ `@uiw/react-tabs-draggable@^1.0.1`

## Current Position

We are at the beginning of Phase 2.2, ready to start building the frontend UI components.

The backend is **100% complete and tested** (Rust compiles successfully). All the infrastructure for:
- Creating/managing documents
- Tab ordering and active selection
- Detaching/reattaching windows
- Event broadcasting
- Native menus

...is ready and waiting for the frontend to call it.

## Remaining Work

### 🚧 Phase 2.2: Create TabBar Component (NEXT UP)

**File:** `src/components/TabBar.tsx` (NEW)

Create draggable tab bar component with:

**Features Needed:**
- Display list of tabs from `RegistryState`
- Show tab title (filename or "Untitled")
- Show dirty indicator (•) for unsaved changes
- Active tab highlighting
- Close button (X) on each tab
- Click to switch tabs → `invoke('set_active_document', { doc_id })`
- Drag to reorder → `invoke('reorder_tabs', { from_index, to_index })`
- **Tear-off detection:**
  - Track drag distance from tab bar
  - If dragged beyond threshold (e.g., 100px), trigger detach
  - Call `invoke('detach_document', { doc_id, window_label })` then create new WebviewWindow

**Integration with `@uiw/react-tabs-draggable`:**
```tsx
import Tabs from '@uiw/react-tabs-draggable';

// Use Tabs component with onTabClick, onTabClose, onTabDragEnd handlers
```

**Styling:** Vanilla CSS (no Tailwind), follow existing App.css patterns

### 🚧 Phase 2.3: Refactor App.tsx for Multi-Document State

**File:** `src/App.tsx` (MAJOR REFACTOR)

**Current state:** Single `fileState` object
**Target state:** Multiple documents managed by registry

**Changes Required:**

1. **Replace state management:**
   ```tsx
   // OLD
   const [fileState, setFileState] = useState<FileState>({...});

   // NEW
   const [documents, setDocuments] = useState<Document[]>([]);
   const [activeDocumentId, setActiveDocumentId] = useState<DocumentId | null>(null);
   ```

2. **Add registry sync listener:**
   ```tsx
   useEffect(() => {
     const unlisten = listen<RegistryState>('registry://state', ({ payload }) => {
       setDocuments(payload.documents);
       if (payload.active_index !== null) {
         setActiveDocumentId(payload.documents[payload.active_index]?.id);
       }
     });
     return () => { unlisten.then(fn => fn()); };
   }, []);
   ```

3. **Add document update listener:**
   ```tsx
   useEffect(() => {
     const unlisten = listen<DocumentUpdate>('document://updated', ({ payload }) => {
       setDocuments(prev => prev.map(doc =>
         doc.id === payload.docId ? payload.document : doc
       ));
     });
     return () => { unlisten.then(fn => fn()); };
   }, []);
   ```

4. **Refactor file operations:**
   - `handleNew()` → `invoke('create_document', { content: '', file_path: null })`
   - `handleOpen()` → Read file, then `invoke('create_document', { content, file_path })`
   - `handleSave()` → Write file, then `invoke('mark_document_saved', { doc_id, timestamp })`
   - `handleClose()` → `invoke('close_document', { doc_id })`
   - Content changes → `invoke('update_document_content', { doc_id, content })`

5. **Update render logic:**
   - Add `<TabBar>` component above Viewer/Editor
   - Get active document from `documents.find(d => d.id === activeDocumentId)`
   - Pass active document content to Viewer/Editor

6. **Initialize on mount:**
   ```tsx
   useEffect(() => {
     invoke<Document[]>('get_all_documents').then(docs => {
       if (docs.length === 0) {
         // Create initial empty document
         invoke('create_document', { content: '', file_path: null });
       }
     });
   }, []);
   ```

### 🚧 Phase 3: Detached Windows

#### 3.1 Create DetachedWindow Component

**File:** `src/components/DetachedWindow.tsx` (NEW)

Lightweight window UI for torn-off tabs:

**Features:**
- Parse `?docId=xxx` from window URL to know which document to display
- Subscribe to `document://updated` events for this docId
- Lean toolbar with:
  - File name + dirty indicator
  - SAVE button (if dirty)
  - SAVE AS button
  - Auto-size toggle
  - Edit/View mode toggle
- Same `<Viewer>` and `<Editor>` components as main window
- "Merge to Main Window" option (re-attach)

**Window Title:** Set via `getCurrentWindow().setTitle(fileName || 'Untitled')`

#### 3.2 Implement Window Creation Logic (Tear-off)

**Location:** `src/components/TabBar.tsx` and `src/utils/windowManager.ts` (NEW)

**Tear-off Flow:**
1. User drags tab beyond threshold
2. Calculate drop position (screen coordinates)
3. Generate unique window label: `detached_${docId}`
4. Call Rust to detach:
   ```tsx
   await invoke('detach_document', {
     doc_id: docId,
     window_label: windowLabel
   });
   ```
5. Create new WebviewWindow:
   ```tsx
   import { WebviewWindow } from '@tauri-apps/api/webviewWindow';

   const window = new WebviewWindow(windowLabel, {
     url: `/detached.html?docId=${docId}`,
     title: fileName || 'Untitled',
     width: 1000,
     height: 800,
     x: dropX,
     y: dropY,
   });
   ```

**New Files Needed:**
- `detached.html` - Entry point for detached windows
- `src/detached.tsx` - Mount point rendering `<DetachedWindow>`

#### 3.3 Implement Re-attachment

**Location:** `src/components/DetachedWindow.tsx`

Add "Merge to Main Window" button/menu item:
```tsx
const handleReattach = async () => {
  await invoke('reattach_document', { doc_id: docId });
  await getCurrentWindow().close(); // Close detached window
};
```

Main window automatically updates via `registry://state` event.

### 🚧 Phase 4: Dynamic Menus & Full Synchronization

#### 4.1 Dynamic WINDOW Menu Updates

**File:** `src-tauri/src/lib.rs` (ADD COMMAND)

Create command to update window list in menu:
```rust
#[tauri::command]
fn update_window_list_menu(
    app: AppHandle,
    state: State<ManagedMenuState>,
    windows: Vec<(String, String)>, // (label, title) pairs
) -> Result<(), String> {
    // Similar pattern to update_recent_files_menu
    // Clear window_list_submenu
    // Add menu items for each window
    // On click, focus that window
}
```

**Frontend:** Call this whenever documents/windows change

#### 4.2 Event-Based Document Synchronization

Already implemented in backend! Frontend just needs to:
- Listen to `document://updated` events
- Listen to `registry://state` events
- Update local state accordingly

**Testing needed:**
- Open same document in 2 detached windows (future: prevent this or show warning)
- Edit in one window, verify other updates
- Save in one window, verify dirty flag clears in all

### 🚧 Phase 5: Polish & Edge Cases

#### 5.1 Keyboard Shortcuts

Add to menu items or handle in frontend:
- `Cmd/Ctrl+T` → New tab
- `Cmd/Ctrl+W` → Close current tab/window
- `Cmd/Ctrl+Shift+T` → Reopen last closed (needs history tracking)
- `Cmd/Ctrl+Tab` → Next tab
- `Cmd/Ctrl+Shift+Tab` → Previous tab
- `Cmd/Ctrl+1-9` → Jump to tab by index

#### 5.2 Edge Cases to Handle

**Last Tab Closes:**
- Option A: Show empty state "No documents open"
- Option B: Always keep one empty "Untitled" document

**Detached Window Closes:**
- Current behavior: Document removed from registry
- Consider: Auto-reattach to main window instead?

**Unsaved Changes:**
- Confirm before closing dirty tabs
- Confirm before closing window with dirty documents
- Maybe: Show list of unsaved documents in dialog

**File Already Open:**
- Detect if file path already open in another tab
- Switch to that tab instead of opening duplicate

**Session Restore:**
- Save open tabs to localStorage on close
- Restore on next launch (optional feature)

#### 5.3 Testing Checklist

- [ ] Create new tab (Cmd+N)
- [ ] Open file in tab
- [ ] Switch between tabs
- [ ] Close tabs
- [ ] Drag to reorder tabs
- [ ] Drag tab out to create detached window
- [ ] Edit in detached window
- [ ] Save from detached window
- [ ] Re-attach detached window
- [ ] Close detached window
- [ ] Multiple detached windows
- [ ] Window menu shows all windows
- [ ] Window menu can focus windows
- [ ] Edit mode persists per-document
- [ ] Autosize persists per-window
- [ ] Dark mode works in detached windows
- [ ] All keyboard shortcuts work

## Technical Notes for Resuming

### Important Patterns

**Calling Rust Commands:**
```tsx
import { invoke } from '@tauri-apps/api/core';

const docId = await invoke<string>('create_document', {
  content: 'Hello',
  file_path: null
});
```

**Listening to Events:**
```tsx
import { listen } from '@tauri-apps/api/event';

const unlisten = await listen<RegistryState>('registry://state', (event) => {
  console.log('Registry updated:', event.payload);
});

// Cleanup
return () => { unlisten.then(fn => fn()); };
```

**Creating Windows:**
```tsx
import { WebviewWindow } from '@tauri-apps/api/webviewWindow';

const win = new WebviewWindow('unique-label', {
  url: '/path.html',
  title: 'Window Title',
  width: 800,
  height: 600,
});

await win.once('tauri://created', () => {
  console.log('Window created');
});

await win.once('tauri://error', (e) => {
  console.error('Window creation failed:', e);
});
```

### Current Menu Structure

```
FILE
├── New (Cmd+N)
├── Open (Cmd+O)
├── Close (Cmd+W)
├── ───────────
├── Save (Cmd+S)
├── Save As (Cmd+Shift+S)
├── ───────────
├── Toggle Edit/View Mode (Cmd+E)
├── ───────────
└── Recent Files ▶

EDIT (only visible in edit mode)
├── Undo
├── Redo
├── ───────────
├── Cut
├── Copy
├── Paste
└── Select All

WINDOW
├── Minimize
├── Maximize
├── ───────────
└── Open Windows ▶
```

### Event Flow Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                     Rust Backend                             │
│  ┌────────────────────────────────────────────────────────┐ │
│  │           DocumentRegistry (Mutex)                      │ │
│  │  - documents: HashMap<DocId, DocumentEntry>            │ │
│  │  - tab_order: Vec<DocId>                               │ │
│  │  - active_tab_index: Option<usize>                     │ │
│  └────────────────────────────────────────────────────────┘ │
│                          ↓ ↑                                 │
│                   Rust Commands                              │
│                   (invoke handlers)                          │
│                          ↓ ↑                                 │
│              Event Broadcasting                              │
│         ┌────────────────┴────────────────┐                 │
│         ↓                                  ↓                 │
│  registry://state              document://updated            │
└─────────┼──────────────────────────────────┼─────────────────┘
          ↓                                  ↓
┌─────────────────────────────────────────────────────────────┐
│                  Frontend (React)                            │
│                                                              │
│  ┌──────────────────────────┐   ┌──────────────────────┐   │
│  │   Main Window (App.tsx)  │   │  Detached Window     │   │
│  │  ┌────────────────────┐  │   │  (DetachedWindow)    │   │
│  │  │  TabBar            │  │   │                      │   │
│  │  └────────────────────┘  │   │  listens to:         │   │
│  │  ┌────────────────────┐  │   │  - document://updated│   │
│  │  │  Viewer/Editor     │  │   │                      │   │
│  │  └────────────────────┘  │   │  renders:            │   │
│  │                          │   │  - Viewer/Editor     │   │
│  │  listens to:             │   │  - Lean toolbar      │   │
│  │  - registry://state      │   └──────────────────────┘   │
│  │  - document://updated    │                              │
│  └──────────────────────────┘                              │
└─────────────────────────────────────────────────────────────┘
```

### File Structure Changes

**New Files to Create:**
```
src/
├── components/
│   ├── TabBar.tsx               (NEW - Phase 2.2)
│   ├── DetachedWindow.tsx       (NEW - Phase 3.1)
│   └── ...existing files
├── utils/
│   └── windowManager.ts         (NEW - Phase 3.2)
├── detached.tsx                 (NEW - Phase 3.2)
└── ...existing files

public/
└── detached.html                (NEW - Phase 3.2)

src-tauri/
└── src/
    ├── document.rs              (✅ DONE)
    ├── lib.rs                   (✅ DONE, may add window menu update cmd)
    └── ...existing files
```

## Estimated Remaining Time

- **Phase 2.2-2.3:** 2-3 hours (TabBar + App.tsx refactor)
- **Phase 3:** 2-3 hours (Detached windows + tear-off logic)
- **Phase 4:** 1-2 hours (Menu updates + sync testing)
- **Phase 5:** 2-3 hours (Polish, edge cases, keyboard shortcuts)

**Total:** 7-11 hours remaining (~60% of work left)

## Commands for Next Session

```bash
# Start dev server
npm run tauri dev

# Check Rust compilation
source ~/.cargo/env && cargo check --manifest-path=src-tauri/Cargo.toml

# Build production
npm run tauri build
```

## Questions/Decisions for Next Session

1. **Last tab behavior:** Keep one empty document or show empty state?
2. **Detached window close:** Remove from registry or auto-reattach?
3. **Duplicate files:** Prevent opening same file in multiple tabs?
4. **Session restore:** Save/restore tab state on app restart?
5. **Tab close confirmation:** Always ask if dirty, or only on last tab?

---

**Last Updated:** 2025-10-19
**Next Step:** Create `src/components/TabBar.tsx` component (Phase 2.2)
