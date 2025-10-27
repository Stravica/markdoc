import { useMemo } from 'react';

export interface HeadingNode {
  id: string;
  level: number;
  text: string;
  element?: HTMLElement;
}

/**
 * Extracts heading structure from markdown content for navigation.
 * Parses h1-h6 tags and generates stable IDs for each heading.
 */
export function useDocumentOutline(htmlContent: string): HeadingNode[] {
  return useMemo(() => {
    if (!htmlContent) return [];

    // Create a temporary DOM element to parse the HTML
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = htmlContent;

    const headings: HeadingNode[] = [];
    const headingElements = tempDiv.querySelectorAll('h1, h2, h3, h4, h5, h6');

    // Track heading text occurrences for unique ID generation
    const headingCounts = new Map<string, number>();

    headingElements.forEach((element) => {
      const level = parseInt(element.tagName[1], 10);
      const text = element.textContent?.trim() || '';

      if (!text) return;

      // Generate a stable, URL-safe ID from the heading text
      const baseId = text
        .toLowerCase()
        .replace(/[^\w\s-]/g, '') // Remove non-word chars except spaces and hyphens
        .replace(/\s+/g, '-')      // Replace spaces with hyphens
        .replace(/-+/g, '-')       // Replace multiple hyphens with single hyphen
        .replace(/^-|-$/g, '');    // Remove leading/trailing hyphens

      // Handle duplicate headings by appending a counter
      const count = headingCounts.get(baseId) || 0;
      headingCounts.set(baseId, count + 1);
      const id = count === 0 ? baseId : `${baseId}-${count}`;

      headings.push({
        id,
        level,
        text,
      });
    });

    return headings;
  }, [htmlContent]);
}
