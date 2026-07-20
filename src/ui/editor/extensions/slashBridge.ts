import type { PageSummary } from '../../../domain/page';
import type { SlashMenuState } from './slashCommands';

/** Callbacks mutáveis — o TextLayer registra no mount (evita refs no render do useEditor). */
export const slashBridge = {
  onMenuChange: (state: SlashMenuState | null): void => {
    void state;
  },
  onPickPage: (): void => undefined,
  onPickImage: (): void => undefined,
  getPages: (): readonly PageSummary[] => [],
};
