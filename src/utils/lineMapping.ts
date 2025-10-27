/**
 * Line mapping utilities for synchronized scrolling between editor and preview.
 * Maps markdown source lines to rendered HTML elements for accurate scroll sync.
 */

export interface LineMapEntry {
  sourceLine: number;      // Line number in markdown source (1-indexed)
  element: HTMLElement;     // Corresponding DOM element in preview
  offsetTop: number;        // Cached position from container top
  height: number;          // Element height
}

export interface SyncScrollMap {
  entries: LineMapEntry[];
  lastUpdated: number;
  documentLength: number;
}

/**
 * Build a scroll sync map from preview container.
 * Scans all elements with data-source-line attributes and caches their positions.
 *
 * @param contentContainer - Container with data-source-line elements (markdown-body)
 * @param scrollContainer - The scrolling container (h-screen div)
 */
export function buildScrollMap(
  contentContainer: HTMLElement,
  scrollContainer: HTMLElement
): SyncScrollMap {
  const entries: LineMapEntry[] = [];

  // Validate containers exist and have dimensions
  if (!contentContainer || !scrollContainer) {
    return {
      entries: [],
      lastUpdated: Date.now(),
      documentLength: 0,
    };
  }

  const elements = contentContainer.querySelectorAll<HTMLElement>('[data-source-line]');

  // If no elements with source lines, return empty map
  if (elements.length === 0) {
    return {
      entries: [],
      lastUpdated: Date.now(),
      documentLength: 0,
    };
  }

  // Get scroll container's bounding rect for position calculations
  const scrollContainerRect = scrollContainer.getBoundingClientRect();
  const currentScrollTop = scrollContainer.scrollTop;

  elements.forEach((element) => {
    const sourceLine = parseInt(element.getAttribute('data-source-line') || '0', 10);
    if (sourceLine > 0 && element.offsetHeight > 0) {
      // Only include elements with valid height
      // Calculate position relative to scroll container's scrollable area
      const elementRect = element.getBoundingClientRect();
      const offsetTop = elementRect.top - scrollContainerRect.top + currentScrollTop;

      // Validate the calculated position
      if (offsetTop >= 0 && offsetTop < scrollContainer.scrollHeight) {
        entries.push({
          sourceLine,
          element,
          offsetTop,
          height: element.offsetHeight,
        });
      }
    }
  });

  // Sort by source line for binary search
  entries.sort((a, b) => a.sourceLine - b.sourceLine);

  // Remove duplicates (keep first occurrence of each source line)
  const uniqueEntries: LineMapEntry[] = [];
  let lastSourceLine = -1;
  for (const entry of entries) {
    if (entry.sourceLine !== lastSourceLine) {
      uniqueEntries.push(entry);
      lastSourceLine = entry.sourceLine;
    }
  }

  return {
    entries: uniqueEntries,
    lastUpdated: Date.now(),
    documentLength: uniqueEntries.length > 0 ? uniqueEntries[uniqueEntries.length - 1].sourceLine : 0,
  };
}

/**
 * Find the map entry at or before the given source line using binary search.
 */
export function findEntryForLine(map: SyncScrollMap, line: number): LineMapEntry | null {
  if (map.entries.length === 0) return null;

  // Binary search for the entry at or before the line
  let left = 0;
  let right = map.entries.length - 1;
  let result: LineMapEntry | null = null;

  while (left <= right) {
    const mid = Math.floor((left + right) / 2);
    const entry = map.entries[mid];

    if (entry.sourceLine === line) {
      return entry;
    } else if (entry.sourceLine < line) {
      result = entry;
      left = mid + 1;
    } else {
      right = mid - 1;
    }
  }

  return result;
}

/**
 * Find the map entry at or before the given scroll position.
 */
export function findEntryForScrollTop(map: SyncScrollMap, scrollTop: number): LineMapEntry | null {
  if (map.entries.length === 0) return null;

  // Linear search is acceptable here as we only search visible entries
  let result: LineMapEntry | null = null;

  for (const entry of map.entries) {
    if (entry.offsetTop <= scrollTop) {
      result = entry;
    } else {
      break;
    }
  }

  return result;
}

/**
 * Calculate scroll position for a given line with interpolation.
 * Returns the pixel position where the line should be scrolled to.
 */
export function calculateScrollTop(
  map: SyncScrollMap,
  line: number,
  percentWithinLine: number = 0
): number {
  if (map.entries.length === 0) return 0;

  const entry = findEntryForLine(map, line);

  if (!entry) {
    // Line is before first entry, scroll to top
    return 0;
  }

  // Find the next entry for interpolation
  const entryIndex = map.entries.indexOf(entry);
  const nextEntry = entryIndex < map.entries.length - 1 ? map.entries[entryIndex + 1] : null;

  if (!nextEntry || entry.sourceLine === line) {
    // No next entry or exact match, use current entry with percentage
    return entry.offsetTop + (entry.height * percentWithinLine);
  }

  // Interpolate between current and next entry
  const lineProgress = (line - entry.sourceLine) / (nextEntry.sourceLine - entry.sourceLine);
  const interpolatedTop = entry.offsetTop + lineProgress * (nextEntry.offsetTop - entry.offsetTop);

  return interpolatedTop;
}

/**
 * Calculate which source line corresponds to a given scroll position.
 * Returns line number and percentage within that line.
 */
export function calculateLineFromScrollTop(
  map: SyncScrollMap,
  scrollTop: number
): { line: number; percent: number } {
  if (map.entries.length === 0) {
    return { line: 1, percent: 0 };
  }

  const entry = findEntryForScrollTop(map, scrollTop);

  if (!entry) {
    // Before first entry
    return { line: 1, percent: 0 };
  }

  // Calculate percentage within the element
  const offsetWithinElement = scrollTop - entry.offsetTop;
  const percent = entry.height > 0 ? Math.max(0, Math.min(1, offsetWithinElement / entry.height)) : 0;

  return {
    line: entry.sourceLine,
    percent,
  };
}

/**
 * Check if the scroll map is outdated and needs rebuilding.
 */
export function isMapOutdated(
  map: SyncScrollMap | null,
  documentLength: number,
  maxAgeMs: number = 5000
): boolean {
  if (!map) return true;

  // Check if document length changed
  if (map.documentLength !== documentLength) return true;

  // Check if map is too old
  if (Date.now() - map.lastUpdated > maxAgeMs) return true;

  return false;
}
