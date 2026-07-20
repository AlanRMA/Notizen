import { useMemo, useState } from 'react';

import {
  LOCALE_LABELS,
  SUPPORTED_LOCALES,
  type Locale,
} from '../../i18n';
import { LOCALE_FLAGS } from '../../i18n/onboarding';
import { useT } from '../../i18n/useT';

type LanguageOnboardingDialogProps = {
  open: boolean;
  initialLocale?: Locale;
  busy?: boolean;
  onConfirm: (locale: Locale) => void;
};

export function LanguageOnboardingDialog({
  open,
  initialLocale = 'en',
  busy = false,
  onConfirm,
}: LanguageOnboardingDialogProps) {
  const { t } = useT();
  const [selected, setSelected] = useState<Locale>(initialLocale);
  const options = useMemo(
    () =>
      SUPPORTED_LOCALES.map((code) => ({
        code,
        flag: LOCALE_FLAGS[code],
        label: LOCALE_LABELS[code],
      })),
    [],
  );

  if (!open) {
    return null;
  }

  return (
    <div className="dialog-backdrop language-onboarding-backdrop" role="presentation">
      <div
        className="dialog language-onboarding-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="language-onboarding-title"
        aria-describedby="language-onboarding-lead"
      >
        <div className="language-onboarding-brand" aria-hidden="true">
          <img src="/notizen_logo.jpeg" alt="" />
        </div>
        <h2 id="language-onboarding-title">{t('chooseLanguage')}</h2>
        <p id="language-onboarding-lead" className="language-onboarding-lead">
          {t('onboardingLead')}
        </p>

        <div className="language-onboarding-grid" role="listbox" aria-label={t('language')}>
          {options.map((option) => {
            const active = option.code === selected;
            return (
              <button
                key={option.code}
                type="button"
                role="option"
                aria-selected={active}
                className={`language-onboarding-option${active ? ' is-active' : ''}`}
                disabled={busy}
                onClick={() => {
                  setSelected(option.code);
                  // Um clique confirma o idioma e fecha o onboarding.
                  onConfirm(option.code);
                }}
              >
                <span className="language-onboarding-flag" aria-hidden="true">
                  {option.flag}
                </span>
                <span className="language-onboarding-label">{option.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="button button-primary language-onboarding-continue"
          disabled={busy}
          onClick={() => onConfirm(selected)}
        >
          {busy ? t('loading') : t('onboardingContinue')}
        </button>
      </div>
    </div>
  );
}
