import { useCallback } from 'react';

import { useUiStore } from '../ui/store/uiStore';
import { translate, type MessageKey } from './index';

export function useT(): {
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
  locale: ReturnType<typeof useUiStore.getState>['locale'];
} {
  const locale = useUiStore((state) => state.locale);
  const t = useCallback(
    (key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars),
    [locale],
  );
  return { t, locale };
}
