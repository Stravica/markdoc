// User guide content loaded from markdown file at build time
// This uses Vite's ?raw import to bundle the markdown as a string
// Single source of truth: edit public/USERGUIDE.md to update content

import USERGUIDE_CONTENT from '../../public/USERGUIDE.md?raw';

export { USERGUIDE_CONTENT };
