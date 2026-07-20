import { create } from 'zustand';

import type { AutosaveStatus } from '../../application/autosave';
import type { PageId, PageSummary } from '../../domain/page';
import { detectLocale, persistLocale, type Locale } from '../../i18n';

export type InteractionMode = 'write' | 'draw';
export type Theme = 'light' | 'dark' | 'system';

type UiState = {
  pages: PageSummary[];
  activePageId: PageId | null;
  expandedPageIds: ReadonlySet<PageId>;
  searchQuery: string;
  interactionMode: InteractionMode;
  theme: Theme;
  locale: Locale;
  sidebarCollapsed: boolean;
  loading: boolean;
  error: string | null;
  saveStatus: AutosaveStatus;
  setPages: (pages: PageSummary[]) => void;
  upsertPage: (page: PageSummary) => void;
  removePages: (pageIds: ReadonlySet<PageId>) => void;
  setActivePage: (pageId: PageId | null) => void;
  setSearchQuery: (query: string) => void;
  setInteractionMode: (mode: InteractionMode) => void;
  setTheme: (theme: Theme) => void;
  setLocale: (locale: Locale) => void;
  toggleExpanded: (pageId: PageId) => void;
  expandPage: (pageId: PageId) => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  setSaveStatus: (status: AutosaveStatus) => void;
};

const storedTheme = (): Theme => {
  if (typeof localStorage === 'undefined') {
    return 'light';
  }
  const stored = localStorage.getItem('notizen.theme');
  if (stored === 'light' || stored === 'dark') {
    return stored;
  }
  if (stored === 'system') {
    return 'system';
  }
  return 'system';
};

export const useUiStore = create<UiState>((set) => ({
  pages: [],
  activePageId: null,
  expandedPageIds: new Set(),
  searchQuery: '',
  interactionMode: 'write',
  theme: storedTheme(),
  locale: detectLocale(),
  sidebarCollapsed:
    typeof window !== 'undefined' && window.matchMedia('(max-width: 899px)').matches,
  loading: true,
  error: null,
  saveStatus: 'saved',
  setPages: (pages) => set({ pages }),
  upsertPage: (page) =>
    set((state) => {
      const exists = state.pages.some((item) => item.id === page.id);
      return {
        pages: exists
          ? state.pages.map((item) => (item.id === page.id ? page : item))
          : [...state.pages, page],
      };
    }),
  removePages: (pageIds) =>
    set((state) => ({
      pages: state.pages.filter((page) => !pageIds.has(page.id)),
    })),
  setActivePage: (activePageId) => set({ activePageId, saveStatus: 'saved' }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setInteractionMode: (interactionMode) => set({ interactionMode }),
  setLocale: (locale) => {
    persistLocale(locale);
    set({ locale });
  },
  setTheme: (theme) => {
    localStorage.setItem('notizen.theme', theme);
    set({ theme });
  },
  toggleExpanded: (pageId) =>
    set((state) => {
      const expandedPageIds = new Set(state.expandedPageIds);
      if (expandedPageIds.has(pageId)) {
        expandedPageIds.delete(pageId);
      } else {
        expandedPageIds.add(pageId);
      }
      return { expandedPageIds };
    }),
  expandPage: (pageId) =>
    set((state) => {
      const expandedPageIds = new Set(state.expandedPageIds);
      expandedPageIds.add(pageId);
      return { expandedPageIds };
    }),
  toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
  setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error }),
  setSaveStatus: (saveStatus) => set({ saveStatus }),
}));
