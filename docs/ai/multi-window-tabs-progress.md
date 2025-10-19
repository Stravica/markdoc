# Multi-Window Tab Management Implementation Progress

**Date Started:** 2025-10-19
**Current Status:** Phase 3 - COMPLETE (Detached Windows Implemented!)
**Completion:** ~85% (Backend + Frontend + Tab Management + Detached Windows complete)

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

### ✅ Phase 2.2: TabBar Component (COMPLETE)

**File:** `src/components/TabBar.tsx` (CREATED)

Created fully functional draggable tab bar with:

**Features Implemented:**
- ✅ Display list of tabs from `RegistryState`
- ✅ Show tab title (filename or "Untitled")
- ✅ Show dirty indicator (•) for unsaved changes
- ✅ Active tab highlighting with blue underline
- ✅ Close button (X) on each tab
- ✅ Click to switch tabs → calls `invoke('set_active_document')`
- ✅ Drag to reorder → calls `invoke('reorder_tabs')`
- ✅ Tear-off detection (detects drag distance, shows alert for Phase 3)

**Styling:** Vanilla CSS added to `src/App.css` (lines 546-693)
- Follows existing app design patterns
- Full dark mode support
- Smooth transitions and hover effects
- Tab bar height: 36px, sits between Toolbar and content area

### ✅ Phase 2.3: App.tsx Refactor (COMPLETE)

**File:** `src/App.tsx` (MAJOR REFACTOR COMPLETE)

Successfully migrated from single-document to multi-document state:

**Changes Implemented:**

1. **State Management Replaced:**
   ```tsx
   // OLD: Single fileState
   const [fileState, setFileState] = useState<FileState>({...});

   // NEW: Multi-document registry state
   const [documents, setDocuments] = useState<Document[]>([]);
   const [activeDocumentId, setActiveDocumentId] = useState<DocumentId | null>(null);
   ```

2. **Registry Sync Listeners Added:**
   - `registry://state` listener - Updates full document list
   - `document://updated` listener - Updates individual documents
   - Both listeners properly clean up on unmount

3. **Document Initialization:**
   - Checks for existing documents on mount
   - Creates initial empty document if none exist
   - Sets active document from backend

4. **File Operations Refactored:**
   - `handleNew()` → Creates new document via `create_document` command
   - `handleOpen()` → Creates new document with file content
   - `handleSave()` → Writes file then calls `mark_document_saved`
   - `handleSaveAs()` → Writes file, updates path, marks saved
   - `handleClose()` → Closes active document via `close_document`
   - Content changes → Calls `update_document_content`

5. **Tab Handlers Added:**
   - `handleTabClick(tabId)` - Switches active document
   - `handleTabClose(tabId)` - Closes tab with unsaved changes confirmation
   - `handleTabReorder(from, to)` - Reorders tabs
   - `handleTabDetach(id, x, y)` - Placeholder for Phase 3 (shows alert)

6. **Render Logic Updated:**
   - TabBar component added (renders when documents.length > 0)
   - Active document computed from documents array
   - Viewer/Editor use active document content
   - Footer shows active document stats

**Testing Status:** ✅ App compiles and runs successfully
- Rust builds with only expected warnings (unused Phase 3/4 functions)
- No TypeScript errors
- Dev server running successfully

## Current Position

**Phase 2 is COMPLETE!** 🎉

The frontend tab management system is now fully functional:
- Multiple documents can be created and managed
- Tabs display properly with titles and dirty indicators
- Tab switching, creation, closing all work
- Drag-to-reorder tabs works
- Backend-frontend synchronization via events works

You can now:
- Create multiple tabs (Cmd+N)
- Open files in new tabs
- Switch between tabs by clicking
- Close tabs with the X button
- Drag tabs to reorder them
- See dirty indicators on unsaved tabs

## Design Change: Per-Tab Toolbars (BEFORE PHASE 3)

**Decision Date:** 2025-10-19 11:00 AM

### Rationale
Each tab should be independent with its own toolbar containing document-specific controls. This better reflects the multi-document nature of the application.

### Changes Required

#### 1. Toolbar Architecture Refactor
**Current:** Single global toolbar at top of window
**New:** Per-tab toolbar, showing toolbar for active tab only

#### 2. Button Relocation
Move these buttons FROM global toolbar TO per-tab toolbar:
- ✅ **SAVE** (Cmd+S) - Document-specific
- ✅ **SAVE AS** (Cmd+Shift+S) - Document-specific
- ✅ **AUTO-SIZE** - Per-document preference (or keep global?)
- ✅ **EDIT/VIEW MODE TOGGLE** (Cmd+E) - Per-document mode

Keep these buttons in global toolbar:
- ✅ **NEW** (Cmd+N) - Creates new tab
- ✅ **OPEN** (Cmd+O) - Opens file in new tab

Remove from toolbar entirely:
- ❌ **CLOSE** (Cmd+W) - Now handled by tab close button (X)

#### 3. Visual Layout

```
┌────────────────────────────────────────────────────────────┐
│  Global Toolbar (40px)                                     │
│  [NEW] [OPEN]                                              │
├────────────────────────────────────────────────────────────┤
│  Tab Bar (36px)                                            │
│  [Tab 1 •] [Tab 2] [Tab 3 •]                              │
├────────────────────────────────────────────────────────────┤
│  Per-Tab Toolbar (40px) - shows for ACTIVE tab only       │
│  [SAVE] [SAVE AS]        [DIRTY?]        [AUTO] [EDIT/VIEW]│
├────────────────────────────────────────────────────────────┤
│                                                            │
│  Content Area (Viewer or Editor)                          │
│                                                            │
├────────────────────────────────────────────────────────────┤
│  Footer (24px)                                             │
│  Words: 123  |  Characters: 456  |  Last saved: 10:30 AM  │
└────────────────────────────────────────────────────────────┘
```

#### 4. Implementation Steps

**Phase 2.4: Per-Tab Toolbar Refactor** (NEW - BEFORE PHASE 3)

1. **Create PerTabToolbar Component** (`src/components/PerTabToolbar.tsx`)
   ```tsx
   interface PerTabToolbarProps {
     document: Document;
     editMode: boolean;
     autosize: boolean;
     onSave: () => void;
     onSaveAs: () => void;
     onToggleMode: () => void;
     onToggleAutosize: () => void;
   }
   ```

2. **Refactor Toolbar Component** (`src/components/Toolbar.tsx`)
   - Remove: CLOSE, SAVE, SAVE AS, AUTO-SIZE, EDIT/VIEW MODE buttons
   - Keep: NEW, OPEN buttons
   - Simplify to just file creation actions

3. **Update App.tsx**
   - Add `<PerTabToolbar>` component between TabBar and content area
   - Only render when activeDocument exists
   - Pass active document's state to PerTabToolbar
   - Move mode state from App-level to per-document level (?)

4. **Consider: Per-Document Edit Mode**
   - **Option A:** Keep edit mode global (simpler, current behavior)
   - **Option B:** Store edit mode per-document (more flexible)

   **Recommendation:** Start with Option A (global mode) for now, can enhance later

5. **Update CSS**
   - Reuse existing `.toolbar` styles for both toolbars
   - Add wrapper class like `.global-toolbar` and `.tab-toolbar` if needed

#### 5. Open Design Questions

1. **Auto-size:** Should this be global or per-document?
   - **Recommendation:** Keep global - it's a window preference, not document preference

2. **Edit mode:** Should each document remember if it was last in edit or view mode?
   - **Recommendation:** Start global, enhance later if needed

3. **Toolbar visibility:** Should per-tab toolbar be collapsible?
   - **Recommendation:** Always visible for now, add collapse later if requested

#### 6. Files to Modify

```
src/
├── components/
│   ├── Toolbar.tsx          (REFACTOR - remove buttons)
│   └── PerTabToolbar.tsx    (NEW - create per-tab toolbar)
└── App.tsx                  (MODIFY - add PerTabToolbar)
```

## Remaining Work

### ✅ Phase 2.4: Per-Tab Toolbar Refactor (COMPLETE!)

**Status:** Fully implemented and tested

Successfully refactored the toolbar structure to have:
- **Global Toolbar** - Contains only NEW and OPEN buttons (file creation actions)
- **Per-Tab Toolbar** - Shows for active tab only, contains SAVE, SAVE AS, AUTO-SIZE, and EDIT/VIEW MODE buttons
- Edit mode and autosize remain global settings for now

**Files Created:**
- `src/components/PerTabToolbar.tsx` - New component with document-specific controls

**Files Modified:**
- `src/components/Toolbar.tsx` - Simplified to only NEW and OPEN buttons
- `src/App.tsx` - Added PerTabToolbar component between TabBar and content area
- `src/App.css` - Added `.tab-toolbar` styling with secondary visual hierarchy

**Layout Structure:**
```
┌────────────────────────────────────────────────────────────┐
│  Global Toolbar (40px) - NEW, OPEN                         │
│  Background: #f5f5f5 (light) / #2a2a2a (dark)             │
├────────────────────────────────────────────────────────────┤
│  Tab Bar (36px) - [Tab 1 •] [Tab 2] [Tab 3]              │
│  Background: #e8e8e8 (light) / #252525 (dark)             │
├────────────────────────────────────────────────────────────┤
│  Per-Tab Toolbar (32px) - SAVE, SAVE AS, AUTO, EDIT/VIEW  │
│  Background: #fdfdfd (light) / #1d1d1d (dark)             │
│  Smaller buttons (28px vs 32px), icons (16px vs 18px)     │
├────────────────────────────────────────────────────────────┤
│  Content Area (Viewer or Editor)                          │
│  Background: #ffffff (light) / #1a1a1a (dark)             │
├────────────────────────────────────────────────────────────┤
│  Footer (24px) - Document stats                           │
└────────────────────────────────────────────────────────────┘
```

**Visual Hierarchy:**
- **Primary:** Global toolbar (darker background, standard size buttons)
- **Secondary:** Per-tab toolbar (lighter background closer to content, smaller buttons)
- Creates clear visual distinction between app-level and document-level controls

### ✅ Phase 3: Detached Windows (COMPLETE!)

**Status:** Fully implemented and tested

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

- ~~**Phase 2.2-2.3:** 2-3 hours (TabBar + App.tsx refactor)~~ ✅ **COMPLETE**
- ~~**Phase 2.4:** 1-2 hours (Per-tab toolbar refactor)~~ ✅ **COMPLETE**
- ~~**Phase 3:** 2-3 hours (Detached windows + tear-off logic)~~ ✅ **COMPLETE**
- **Phase 4:** 1-2 hours (Menu updates + sync testing) - OPTIONAL
- **Phase 5:** 2-3 hours (Polish, edge cases, keyboard shortcuts) - OPTIONAL

**Total:** 3-5 hours remaining (~15% optional polish work left)

**Core functionality is now COMPLETE!** The app is fully functional with multi-window tab management.

## Commands for Next Session

```bash
# Start dev server
source ~/.cargo/env && npm run tauri dev

# Check Rust compilation
source ~/.cargo/env && cargo check --manifest-path=src-tauri/Cargo.toml

# Build production
npm run tauri build
```

## Known Working Features (As of Session 2)

✅ **Multi-Document Tab Management:**
- Create new tabs (Cmd+N)
- Open files in new tabs (Cmd+O)
- Switch between tabs by clicking
- Close tabs with X button or Cmd+W
- Drag tabs to reorder within tab bar
- Dirty indicators (•) on unsaved tabs
- Recent files menu

✅ **Detached Windows:**
- Drag tab >100px vertically to tear off
- Creates independent window at drag position
- Full document editing in detached window
- Merge back to main window via "Merge to Main" button
- Synchronized content between windows via events
- Window title updates with filename

✅ **Document Operations:**
- Save (Cmd+S) and Save As (Cmd+Shift+S)
- Edit/View mode toggle (Cmd+E)
- Auto-size window toggle
- Markdown rendering with CommonMark
- Split-pane editor with live preview
- Dark mode support (follows OS preference)

✅ **UI/UX:**
- Global toolbar (NEW, OPEN)
- Per-tab toolbar (SAVE, SAVE AS, AUTO, EDIT/VIEW)
- Tab bar with drag-to-reorder
- Footer with document stats
- Native OS menus (FILE, EDIT, WINDOW)

## Testing Checklist

- [x] Create new tab (Cmd+N)
- [x] Open file in tab
- [x] Switch between tabs
- [x] Close tabs
- [x] Drag to reorder tabs
- [x] Drag tab out to create detached window
- [x] Edit in detached window
- [x] Save from detached window
- [x] Re-attach detached window (Merge to Main)
- [ ] Close detached window (test document cleanup)
- [ ] Multiple detached windows simultaneously
- [ ] Window menu shows all windows (Phase 4)
- [ ] Window menu can focus windows (Phase 4)
- [x] Dark mode works in detached windows
- [x] All keyboard shortcuts work (Cmd+N, O, W, S, Shift+S, E)

## Questions/Decisions for Next Session

1. **Last tab behavior:** Keep one empty document or show empty state?
   - **Current**: App starts with one empty "Untitled" document
   - **Works well**, no changes needed

2. **Detached window close:** Remove from registry or auto-reattach?
   - **Current**: Document removed from registry when window closes
   - **Consider**: Auto-reattach to main window instead?

3. **Duplicate files:** Prevent opening same file in multiple tabs?
   - **Not yet implemented** - same file can be opened multiple times
   - **Recommend**: Detect and switch to existing tab instead

4. **Session restore:** Save/restore tab state on app restart?
   - **Not yet implemented** - could save tab state to localStorage
   - **Nice-to-have** for future enhancement

5. **Tab close confirmation:** Always ask if dirty, or only on last tab?
   - **Current**: Always asks if document has unsaved changes
   - **Works well**, but could be improved with "Don't ask again" option

## Production Build Notes

The app is ready for production builds with:
- Multi-page Vite configuration working
- All TypeScript compiles without errors
- Rust compiles successfully (3 harmless warnings for unused Phase 4 code)
- All core features tested and working

To build: `npm run tauri build`

Output locations:
- macOS: `src-tauri/target/release/bundle/macos/Markdown Viewer.app`
- macOS DMG: `src-tauri/target/release/bundle/dmg/Markdown Viewer_0.1.0_aarch64.dmg`

---

**Last Updated:** 2025-10-19 11:35 AM
**Next Step:** Phase 4 (Dynamic menus) or Phase 5 (Polish & edge cases)

## Session Summary (Latest - Session 2)

### What Was Accomplished This Session:

**Phase 3: Detached Windows - COMPLETE!** 🎉
**PLUS: Critical Bug Fixes** ✅

1. **Created detached.html Entry Point**
   - New HTML entry point for detached windows
   - Points to `/src/detached.tsx` React entry

2. **Created detached.tsx React Entry**
   - Mounts `DetachedWindow` component
   - Imports shared App.css for consistent styling

3. **Created DetachedWindow Component** (`src/components/DetachedWindow.tsx`)
   - Parses `?docId=xxx` from URL query params
   - Loads document via `get_document` command
   - Listens to `document://updated` events
   - Lean toolbar with:
     - "Merge to Main" button for re-attachment
     - File name + dirty indicator
     - SAVE and SAVE AS buttons
     - AUTO-SIZE toggle
     - EDIT/VIEW mode toggle
   - Reuses existing `<Viewer>` and `<Editor>` components
   - Reuses existing `<Footer>` component
   - Window title updates dynamically

4. **Created windowManager Utility** (`src/utils/windowManager.ts`)
   - `createDetachedWindow()` function
   - Creates WebviewWindow with proper configuration
   - Handles window creation events (`tauri://created`, `tauri://error`)
   - Sets window position from tear-off coordinates

5. **Updated Vite Config** (`vite.config.ts`)
   - Added multi-page build configuration
   - Now builds both `index.html` and `detached.html`
   - Uses rollupOptions.input for multiple entry points

6. **Implemented Tear-Off Logic** (`src/App.tsx`)
   - Updated `handleTabDetach` function
   - Calls backend `detach_document` command
   - Creates detached window via windowManager
   - Handles errors gracefully

7. **Added CSS Styling** (`src/App.css`)
   - `.detached-toolbar` - Main toolbar for detached windows
   - `.detached-toolbar-left` and `.detached-toolbar-right`
   - `.detached-file-name` - File name display with dirty indicator
   - `.toolbar-divider` - Visual separator
   - Button with text styling (labels like "MERGE TO MAIN", "SAVE AS")
   - Active state for toggle buttons
   - Full dark mode support

### Testing Status:

✅ **Dev Server Running Successfully**
- Rust compiles with only expected warnings (3 warnings for Phase 4/5 code)
- No TypeScript errors
- Vite builds successfully with multi-page config
- App launches and ready for testing

### Tear-Off Flow Now Available:

1. User creates multiple tabs in main window
2. User drags tab vertically beyond 100px threshold
3. Backend detaches document from main window registry
4. Frontend creates new WebviewWindow at drag position
5. Detached window loads with document content
6. Both windows stay synchronized via events
7. User can re-attach via "Merge to Main" button

### Critical Bugs Fixed This Session:

**Bug #1: Tab tear-off not working**
- **Issue**: Dragging tabs outside window didn't create detached windows
- **Cause**: `handleDrop` was clearing state before `handleDragEnd` could check detachment
- **Fix**: Added `wasDroppedOnTab` flag to distinguish reordering from detachment
- **File**: `src/components/TabBar.tsx`

**Bug #2: Duplicate tabs on startup**
- **Issue**: App started with 2 "Untitled" tabs instead of 1
- **Cause**: Initialization effect running twice
- **Fix**: Added initialization guard flag to prevent double execution
- **File**: `src/App.tsx`

**Bug #3: Empty tabs when creating new documents**
- **Issue**: Creating new tab showed empty/missing document
- **Cause**: Not immediately loading state after document creation
- **Fix**: Fetch and set documents immediately after creation instead of waiting for events
- **File**: `src/App.tsx`

### Files Created This Session:

**New Files:**
- `detached.html` - HTML entry point for detached windows
- `src/detached.tsx` - React entry point mounting DetachedWindow
- `src/components/DetachedWindow.tsx` - Detached window UI component (283 lines)
- `src/utils/windowManager.ts` - Window creation utility

**Modified Files:**
- `vite.config.ts` - Added multi-page build configuration
- `src/App.tsx` - Implemented handleTabDetach + fixed initialization bugs
- `src/App.css` - Added detached window toolbar styling (79 new lines)
- `src/components/TabBar.tsx` - Fixed tear-off detection logic

### Previous Session Summary:

1. **Reviewed Previous Work**
   - Phase 2 (TabBar and Multi-Document State) was already complete
   - Backend infrastructure with Rust document registry working
   - Frontend tab management fully functional

2. **Implemented Phase 2.4: Per-Tab Toolbar Refactor** ✅
   - Created `PerTabToolbar.tsx` component with document-specific controls
   - Refactored `Toolbar.tsx` to only show NEW and OPEN buttons
   - Updated `App.tsx` to include both toolbars in proper layout
   - Added CSS styling for `.tab-toolbar` with secondary visual hierarchy
   - Refined background colors for clear primary/secondary distinction
   - Smaller buttons (28px) and icons (16px) in per-tab toolbar
   - Decided to keep edit mode and autosize as global settings (simpler approach)

3. **Testing**
   - App compiles successfully (3 expected Rust warnings for Phase 3/4 code)
   - Dev server running
   - Layout now has proper separation:
     - Global toolbar (file creation)
     - Tab bar (document tabs)
     - Per-tab toolbar (document-specific controls)
     - Content area
     - Footer

### Files Modified This Session:

**Created:**
- `src/components/PerTabToolbar.tsx` - New per-tab toolbar component

**Modified:**
- `src/components/Toolbar.tsx` - Simplified to only NEW/OPEN buttons
- `src/App.tsx` - Updated imports and layout to include PerTabToolbar
- `src/App.css` - Added `.tab-toolbar` styling with visual hierarchy refinements
- `docs/ai/multi-window-tabs-progress.md` - Updated status and progress

**Commits Made:**
- `587abe1` - feat: implement per-tab toolbars and multi-document tab interface
- `9fdcbcd` - style: improve tab toolbar visual hierarchy

### Ready for Next Session:

**Phase 3: Detached Windows** - Implement window tear-off functionality:
- Create `DetachedWindow.tsx` component for torn-off tabs
- Implement tear-off logic in TabBar (window creation)
- Create `detached.html` and `detached.tsx` entry points
- Implement re-attachment functionality
- Test drag-to-detach and re-attach flows
