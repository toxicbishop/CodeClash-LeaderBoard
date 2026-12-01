export const themeStorageKey = 'code-clash-theme';

// Run before paint so a saved choice also applies to the server-rendered page.
export const restoreThemeScript = `
  (() => {
    function restore() {
      try {
        const theme = localStorage.getItem('${themeStorageKey}');
        if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
        else delete document.documentElement.dataset.theme;
      } catch { /* Use the device setting when storage is unavailable. */ }
    }
    restore();
    window.addEventListener('storage', event => {
      if (event.key === '${themeStorageKey}' || event.key === null) restore();
    });
  })();
`;
