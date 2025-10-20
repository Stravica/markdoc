import { openUrl } from '@tauri-apps/plugin-opener';

/**
 * Dangerous URL protocols that should never be opened
 */
const DANGEROUS_PROTOCOLS = [
  'javascript:',
  'data:',
  'vbscript:',
  'file:',
  'about:',
];

/**
 * Safe protocols that can be opened in the system browser
 */
const SAFE_EXTERNAL_PROTOCOLS = ['http:', 'https:'];

/**
 * Link type classification
 */
export type LinkType =
  | 'external'      // http/https links
  | 'dangerous'     // javascript:, data:, etc.
  | 'invalid'       // malformed URLs
  | 'hash'          // Same-page anchors (#section)
  | 'relative';     // Relative paths (./file.md, ../other.md)

export interface LinkInfo {
  type: LinkType;
  href: string;
  protocol?: string;
  error?: string;
}

/**
 * Classifies a link by analyzing its href
 */
export function classifyLink(href: string): LinkInfo {
  if (!href || href.trim() === '') {
    return { type: 'invalid', href, error: 'Empty href' };
  }

  const trimmedHref = href.trim();

  // Check for hash-only links (same-page anchors)
  if (trimmedHref.startsWith('#')) {
    return { type: 'hash', href: trimmedHref };
  }

  // Try to parse as URL
  try {
    const url = new URL(trimmedHref);
    const protocol = url.protocol.toLowerCase();

    // Check for dangerous protocols
    if (DANGEROUS_PROTOCOLS.includes(protocol)) {
      return {
        type: 'dangerous',
        href: trimmedHref,
        protocol,
        error: `Dangerous protocol: ${protocol}`,
      };
    }

    // Check for safe external protocols
    if (SAFE_EXTERNAL_PROTOCOLS.includes(protocol)) {
      return { type: 'external', href: trimmedHref, protocol };
    }

    // Other protocols are considered dangerous
    return {
      type: 'dangerous',
      href: trimmedHref,
      protocol,
      error: `Unsupported protocol: ${protocol}`,
    };
  } catch (e) {
    // URL parsing failed - likely a relative path or malformed URL

    // Check if it starts with a dangerous protocol pattern (case-insensitive)
    const lowerHref = trimmedHref.toLowerCase();
    for (const dangerousProto of DANGEROUS_PROTOCOLS) {
      if (lowerHref.startsWith(dangerousProto)) {
        return {
          type: 'dangerous',
          href: trimmedHref,
          error: `Dangerous protocol: ${dangerousProto}`,
        };
      }
    }

    // Treat as relative path (could be markdown file, etc.)
    return { type: 'relative', href: trimmedHref };
  }
}

/**
 * Handles a link click safely based on its type
 * Returns true if the link was handled, false otherwise
 */
export async function handleLink(href: string, currentFilePath?: string | null): Promise<boolean> {
  const linkInfo = classifyLink(href);

  console.log('[LinkHandler] Handling link:', { href, linkInfo, currentFilePath });

  switch (linkInfo.type) {
    case 'external':
      // Open external http/https links in system browser
      try {
        await openUrl(linkInfo.href);
        console.log('[LinkHandler] Opened external link:', linkInfo.href);
        return true;
      } catch (error) {
        console.error('[LinkHandler] Failed to open external link:', error);
        alert(`Failed to open link: ${error}`);
        return false;
      }

    case 'dangerous':
      // Block dangerous links
      console.warn('[LinkHandler] Blocked dangerous link:', linkInfo);
      alert(`Security: Blocked dangerous link with protocol ${linkInfo.protocol || 'unknown'}`);
      return false;

    case 'invalid':
      // Block invalid links
      console.warn('[LinkHandler] Blocked invalid link:', linkInfo);
      alert(`Invalid link: ${linkInfo.error || 'Malformed URL'}`);
      return false;

    case 'hash':
      // Allow same-page anchor links (let browser handle)
      console.log('[LinkHandler] Allowing hash link:', linkInfo.href);
      return false; // Return false to allow default browser behavior

    case 'relative':
      // For now, just log relative links
      // In the future, this could:
      // - Open .md files in MarkDoc
      // - Open other files with system default app
      // - Resolve relative to current file path
      console.log('[LinkHandler] Relative link detected:', linkInfo.href);

      // If it's a markdown file, could open it in MarkDoc
      if (linkInfo.href.match(/\.md(arkdown)?$/i)) {
        console.log('[LinkHandler] Markdown file link - could open in MarkDoc');
        // TODO: Implement opening in MarkDoc
        // For now, just alert the user
        alert(`Opening markdown files in MarkDoc is not yet implemented.\nLink: ${linkInfo.href}`);
        return true;
      }

      // For other relative links, could try to open with system default
      console.log('[LinkHandler] Relative link - ignoring for now');
      return false;

    default:
      console.warn('[LinkHandler] Unknown link type:', linkInfo);
      return false;
  }
}

/**
 * Sets up click event interception for all links in a container
 * Returns a cleanup function to remove the event listener
 */
export function interceptLinksInContainer(
  container: HTMLElement,
  currentFilePath?: string | null
): () => void {
  const clickHandler = (e: MouseEvent) => {
    // Find the closest anchor tag
    const target = e.target as HTMLElement;
    const anchor = target.closest('a');

    if (!anchor) {
      return;
    }

    const href = anchor.getAttribute('href');
    if (!href) {
      return;
    }

    // Prevent default behavior
    e.preventDefault();
    e.stopPropagation();

    // Handle the link
    void handleLink(href, currentFilePath);
  };

  container.addEventListener('click', clickHandler);

  // Return cleanup function
  return () => {
    container.removeEventListener('click', clickHandler);
  };
}
