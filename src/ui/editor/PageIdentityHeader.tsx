import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import { isSingleGraphemeIcon, type PageSummary } from '../../domain/page';
import { useT } from '../../i18n/useT';

const PAGE_ICONS = [
  '📝',
  '💡',
  '📚',
  '✅',
  '🧠',
  '📌',
  '🚀',
  '🎨',
  '💻',
  '🌿',
  '⭐',
  '❤️',
  '✦',
  '☀',
  '⌘',
  '∞',
] as const;

type PageIdentityHeaderProps = {
  page: PageSummary;
  onRename: (title: string) => Promise<void>;
  onIconChange: (icon: string | null) => Promise<void>;
};

export function PageIdentityHeader({ page, onRename, onIconChange }: PageIdentityHeaderProps) {
  const { t } = useT();
  const [title, setTitle] = useState(page.title);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [customIcon, setCustomIcon] = useState('');
  const [iconError, setIconError] = useState('');
  const pickerRef = useRef<HTMLDivElement>(null);
  const pageIdRef = useRef(page.id);
  const pageTitleRef = useRef(page.title);
  const pendingTitleRef = useRef<string | null>(null);
  const editingTitleRef = useRef(false);
  const cancelTitleCommitRef = useRef(false);

  useEffect(() => {
    pageTitleRef.current = page.title;
  }, [page.title]);

  useEffect(() => {
    if (pageIdRef.current !== page.id) {
      pageIdRef.current = page.id;
      pendingTitleRef.current = null;
      editingTitleRef.current = false;
      setTitle(page.title);
      return;
    }

    if (pendingTitleRef.current === page.title) {
      pendingTitleRef.current = null;
    }
    if (!editingTitleRef.current && pendingTitleRef.current === null) {
      setTitle(page.title);
    }
  }, [page.id, page.title]);

  useEffect(() => {
    if (!pickerOpen) {
      return;
    }
    const closeOutside = (event: PointerEvent): void => {
      if (!pickerRef.current?.contains(event.target as Node)) {
        setPickerOpen(false);
        setIconError('');
      }
    };
    window.addEventListener('pointerdown', closeOutside);
    return () => window.removeEventListener('pointerdown', closeOutside);
  }, [pickerOpen]);

  const commitTitle = (): void => {
    editingTitleRef.current = false;
    if (cancelTitleCommitRef.current) {
      cancelTitleCommitRef.current = false;
      return;
    }

    const nextTitle = title.trim() || t('untitled');
    setTitle(nextTitle);
    if (nextTitle !== page.title) {
      pendingTitleRef.current = nextTitle;
      void onRename(nextTitle).catch(() => {
        if (pendingTitleRef.current === nextTitle) {
          pendingTitleRef.current = null;
          if (!editingTitleRef.current) {
            setTitle(pageTitleRef.current);
          }
        }
      });
    }
  };

  const chooseIcon = (icon: string | null): void => {
    if (icon !== null && !isSingleGraphemeIcon(icon)) {
      setIconError('Use só um emoji ou símbolo (1 caractere).');
      return;
    }
    setPickerOpen(false);
    setCustomIcon('');
    setIconError('');
    if (icon !== page.icon) {
      void onIconChange(icon);
    }
  };

  const onCustomIconChange = (raw: string): void => {
    setIconError('');
    // Mantém no máximo 1 grapheme enquanto digita / cola.
    if (!raw) {
      setCustomIcon('');
      return;
    }
    if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
      const first = [
        ...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(raw),
      ][0]?.segment;
      setCustomIcon(first ?? '');
      return;
    }
    setCustomIcon(Array.from(raw)[0] ?? '');
  };

  return (
    <header className="page-identity-header">
      <div className="page-icon-control" ref={pickerRef}>
        <button
          type="button"
          className={page.icon ? 'page-icon-button selected' : 'page-icon-button empty'}
          onClick={() => setPickerOpen((open) => !open)}
          aria-label={page.icon ? 'Alterar ícone da página' : 'Adicionar ícone à página'}
          aria-expanded={pickerOpen}
        >
          {page.icon ?? <span aria-hidden="true">＋</span>}
        </button>
        {pickerOpen ? (
          <div className="page-icon-picker" role="dialog" aria-label="Escolher ícone da página">
            <div className="page-icon-grid">
              {PAGE_ICONS.map((icon) => (
                <button
                  key={icon}
                  type="button"
                  className={page.icon === icon ? 'active' : ''}
                  onClick={() => chooseIcon(icon)}
                  aria-label={`Usar ${icon} como ícone`}
                >
                  {icon}
                </button>
              ))}
            </div>
            <div className="custom-page-icon">
              <input
                value={customIcon}
                onChange={(event) => onCustomIconChange(event.target.value)}
                onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
                  if (event.key === 'Enter' && customIcon) {
                    chooseIcon(customIcon);
                  }
                  if (event.key === 'Escape') {
                    setPickerOpen(false);
                    setIconError('');
                  }
                }}
                placeholder="1 emoji"
                maxLength={8}
                aria-label="Emoji ou símbolo único"
              />
              <button
                type="button"
                disabled={!customIcon || !isSingleGraphemeIcon(customIcon)}
                onClick={() => chooseIcon(customIcon)}
              >
                Usar
              </button>
            </div>
            {iconError ? (
              <p className="page-icon-error" role="alert">
                {iconError}
              </p>
            ) : null}
            {page.icon ? (
              <button className="remove-page-icon" type="button" onClick={() => chooseIcon(null)}>
                Remover ícone
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      <h1>
        <input
          value={title}
          onFocus={() => {
            editingTitleRef.current = true;
          }}
          onChange={(event) => {
            editingTitleRef.current = true;
            setTitle(event.target.value);
          }}
          onBlur={commitTitle}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              event.currentTarget.blur();
            }
            if (event.key === 'Escape') {
              cancelTitleCommitRef.current = true;
              editingTitleRef.current = false;
              setTitle(page.title);
              event.currentTarget.blur();
            }
          }}
          aria-label={t('pageTitle')}
          placeholder={t('untitled')}
        />
      </h1>
    </header>
  );
}
