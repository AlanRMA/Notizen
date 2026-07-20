import type { Theme } from './store/uiStore';

type ResolvedTheme = Exclude<Theme, 'system'>;

export function applyAppearance(theme: Theme): () => void {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const updateTheme = (): void => {
    applyAppearanceSnapshot(theme, media.matches);
  };

  updateTheme();

  if (theme !== 'system') {
    return () => undefined;
  }

  media.addEventListener('change', updateTheme);
  return () => media.removeEventListener('change', updateTheme);
}

export function applyAppearanceSnapshot(
  theme: Theme,
  systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches,
): void {
  const resolved = resolveTheme(theme, systemPrefersDark);
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.themePreference = theme;
  // Fundo do canvas é sempre liso — texturas grid/pontos/papel foram removidas.
  document.documentElement.dataset.background = 'plain';
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', resolved === 'dark' ? '#181816' : '#f5f3ee');

  // Limpa preferência legada de textura, se existir.
  try {
    localStorage.removeItem('notizen.background');
  } catch {
    // ignore storage failures
  }
}

export function resolveTheme(theme: Theme, systemPrefersDark: boolean): ResolvedTheme {
  return theme === 'system' ? (systemPrefersDark ? 'dark' : 'light') : theme;
}
