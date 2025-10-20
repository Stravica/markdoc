import { useEffect, useState } from 'react';

export type MarkdownTheme = 'default' | 'cobalt' | 'sage';

const STORAGE_KEY = 'markdoc-md-theme';

export function useMarkdownTheme() {
  const [theme, setTheme] = useState<MarkdownTheme>(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'default' || stored === 'cobalt' || stored === 'sage') {
      return stored;
    }
    return 'default';
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, theme);
  }, [theme]);

  return [theme, setTheme] as const;
}
