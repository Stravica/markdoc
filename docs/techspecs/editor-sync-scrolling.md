# Editor Synchronized Scrolling

## Overview

MarkDoc implements synchronized scrolling between the CodeMirror editor and the Markdown preview pane in edit mode. When the user scrolls in either pane, the other pane automatically scrolls to maintain alignment.

## Architecture

### Core Components

1. **`useSyncScrollSimple` Hook** (`src/hooks/useSyncScrollSimple.ts`)
   - Manages synchronized scrolling state and logic
   - Provides handlers for editor and viewer scroll events
   - Handles position capture and restoration when switching modes

2. **`Editor` Component** (`src/components/Editor.tsx`)
   - Split-pane layout with CodeMirror editor and Markdown preview
   - Integrates the sync scroll hook
   - Handles direct scroll events on CodeMirror's scrollDOM

3. **`Viewer` Component** (`src/components/Viewer.tsx`)
   - Markdown preview with scroll event handling
   - Can operate standalone or within the Editor

## Implementation Strategy

### Percentage-Based Scrolling

The implementation uses a **simple percentage-based approach** rather than complex line mapping:

```typescript
// Calculate scroll percentage (0-1 range)
const scrollPercent = scrollTop / (scrollHeight - clientHeight);

// Apply same percentage to target pane
const targetScrollTop = scrollPercent * (targetScrollHeight - targetClientHeight);
```

#### Why Percentage-Based?

- **Reliable**: Works consistently across all documents
- **Simple**: Easy to understand and maintain
- **Predictable**: No sudden jumps to unrelated positions
- **Fast**: Minimal calculations, no DOM scanning

#### Trade-offs

- Less precise than line-level synchronization
- May drift slightly in documents with very different element heights
- **Acceptable**: Prioritizes reliability over perfect precision

### Preventing Feedback Loops

The hook uses a simple lock mechanism to prevent infinite scrolling loops:

```typescript
const scrollSourceRef = useRef<ScrollSource>(null);  // 'editor' | 'viewer' | null
const isScrollingRef = useRef(false);

// Before syncing
if (scrollSourceRef.current === 'viewer') return;  // Don't sync if viewer initiated
scrollSourceRef.current = 'editor';  // Mark as editor-initiated

// Clear lock after timeout
setTimeout(() => {
  scrollSourceRef.current = null;
}, 100);
```

## Critical CSS Requirements

### Editor Container Constraints

The synchronized scrolling **requires specific CSS setup** to work correctly:

```css
/* Editor pane must not scroll - CodeMirror handles scrolling internally */
.editor-pane {
  overflow: hidden;           /* Prevent outer scroll */
  display: flex;              /* Flex container */
  flex-direction: column;
}

/* CodeMirror must fill container and handle its own scrolling */
.editor-pane .cm-editor {
  height: 100%;               /* Fill parent */
  overflow: hidden;
}

.editor-pane .cm-scroller {
  overflow: auto !important;  /* CodeMirror's internal scroller */
}
```

#### Why This Matters

**BEFORE (Broken):**
- `editor-pane` had `overflow: auto`
- CodeMirror expanded to full content height
- Scrolling happened on outer container
- `cm-scroller` had `scrollHeight === clientHeight` (no scrollable area)
- **Result**: Sync percentage always 0, no scrolling

**AFTER (Working):**
- `editor-pane` has `overflow: hidden`
- CodeMirror constrained to viewport height
- Scrolling happens within `cm-scroller`
- `cm-scroller` has `scrollHeight > clientHeight` (scrollable area exists)
- **Result**: Sync percentage calculated correctly, scrolling works

## Data Flow

### Editor → Viewer Sync

1. User scrolls in CodeMirror editor
2. Direct `scroll` event listener fires on `cm-scroller`
3. `editorScrollHandler` called with current `EditorView`
4. Calculate scroll percentage from `view.scrollDOM`
5. Apply percentage to viewer's scroll container
6. Set lock to prevent feedback

### Viewer → Editor Sync

1. User scrolls in Markdown preview
2. React `onScroll` event fires
3. `viewerScrollHandler` called with scroll event
4. Calculate scroll percentage from scroll container
5. Apply percentage to editor's `scrollDOM`
6. Set lock to prevent feedback

## Position Preservation

When switching from viewer mode to editor mode:

1. **Capture**: Call `captureViewerPosition()` to get current scroll percentage
2. **Store**: Save percentage in App state per document ID
3. **Restore**: Pass percentage to Editor as `initialScrollPosition` prop
4. **Apply**: `applyInitialEditorPosition()` sets editor scroll after initialization

```typescript
// In App.tsx - before switching to edit mode
const position = captureViewerPositionRef.current();
setScrollPositions(prev => ({
  ...prev,
  [activeDocumentId]: position
}));

// In Editor - after CodeMirror initializes
if (initialScrollPosition !== null) {
  applyInitialEditorPosition(viewRef.current, initialScrollPosition);
}
```

## Initialization Timing

### Preventing Premature Sync

The editor uses an initialization flag to prevent sync during setup:

```typescript
const isInitializingRef = useRef(true);

// In editor initialization
setTimeout(() => {
  isInitializingRef.current = false;
}, 500);

// In update listener
if (!isInitializingRef.current && (update.geometryChanged || update.viewportChanged)) {
  scrollHandlerRef.current(update.view);
}
```

This prevents:
- Initial geometry calculations from triggering sync
- Position restoration from being overwritten
- Unnecessary scroll events during mounting

## Refs vs State

The hook uses **refs instead of state** for DOM elements:

```typescript
const contentRefState = useRef<HTMLDivElement | null>(null);
const scrollContainerRefState = useRef<HTMLDivElement | null>(null);

const setContentRef = useCallback((ref: HTMLDivElement | null) => {
  contentRefState.current = ref;  // No setState, no re-render
}, []);
```

### Why Refs?

- **Immediate access**: No waiting for state update
- **No re-renders**: Setting refs doesn't trigger component updates
- **Stable references**: Callbacks use current ref value directly
- **Avoids loops**: State updates were causing infinite render cycles

## Scroll Event Handling

### Dual Event Sources

The editor listens to scroll events from **two sources**:

1. **CodeMirror update listener**: Catches geometry and viewport changes
2. **Direct scroll event**: Immediate response to scroll events

```typescript
// Update listener - catches CodeMirror state changes
EditorView.updateListener.of((update) => {
  if (!isInitializingRef.current && (update.geometryChanged || update.viewportChanged)) {
    scrollHandlerRef.current(update.view);
  }
});

// Direct listener - catches native scroll events
viewRef.current.scrollDOM.addEventListener('scroll', handleScroll);
```

Both approaches ensure scrolling is captured reliably.

## Edge Cases Handled

1. **No scrollable content**: Returns early if `scrollHeight <= clientHeight`
2. **Missing refs**: Returns early if containers not yet mounted
3. **Concurrent scrolling**: Lock prevents multiple simultaneous syncs
4. **Mode switching**: Position preserved and restored correctly
5. **Zoom changes**: Scroll position maintained during zoom operations
6. **Initial load**: Initialization delay prevents premature sync

## Performance Considerations

- **Simple calculations**: O(1) percentage computation
- **No DOM scanning**: No querying for elements or line mapping
- **Throttled updates**: Lock mechanism limits update frequency
- **RAF for critical path**: Animation frames used for position application
- **Minimal re-renders**: Refs avoid unnecessary state updates

## Future Enhancements

While the current percentage-based approach works reliably, potential improvements include:

1. **Header anchoring**: Use headers as anchor points to reduce drift in long documents
2. **Smooth scrolling**: Add `behavior: 'smooth'` option for animated scrolling
3. **Configurable sync delay**: Allow users to adjust responsiveness vs. performance
4. **Line-based refinement**: Hybrid approach with percentage as primary and line mapping as refinement

These enhancements should only be added if users report issues with the current approach.

## Debugging

If synchronized scrolling breaks:

1. **Check CSS**: Ensure `.editor-pane` has `overflow: hidden` and `.cm-scroller` has `overflow: auto`
2. **Verify refs**: Confirm `scrollContainerRef` is set for viewer
3. **Check dimensions**: Editor's `cm-scroller` should have `scrollHeight > clientHeight`
4. **Test locks**: Ensure lock clears after 100ms
5. **Initialization**: Verify `isInitializingRef` clears after 500ms

## Related Files

- `src/hooks/useSyncScrollSimple.ts` - Main synchronization logic
- `src/components/Editor.tsx` - Editor implementation
- `src/components/Viewer.tsx` - Viewer component
- `src/App.tsx` - Position tracking and mode switching
- `src/App.css` - Critical CSS for editor scrolling

## History

The synchronized scrolling feature went through several iterations:

1. **Complex line mapping**: Used `data-source-line` attributes and interpolation - caused jumps
2. **Viewport center tracking**: Calculated center block positions - unstable and complex
3. **Percentage-based** (final): Simple, reliable, maintainable approach

The lesson: **Simplicity wins**. The most straightforward solution proved most effective.
