import { useT } from '../../i18n/useT';
import { PageIcon, PlusIcon } from './Icons';

type EmptyStateProps = {
  searchQuery?: string;
  onCreate?: () => void;
};

export function EmptyState({ searchQuery, onCreate }: EmptyStateProps) {
  const { t } = useT();

  if (searchQuery) {
    return (
      <div className="sidebar-empty">
        <SearchScribble />
        <p>{t('noBlocksFound')}</p>
      </div>
    );
  }

  return (
    <div className="workspace-empty">
      <div className="empty-glyph">
        <PageIcon size={28} />
      </div>
      <p>{t('emptyBody')}</p>
      {onCreate ? (
        <button className="button button-primary" onClick={onCreate}>
          <PlusIcon size={16} />
          {t('emptyCta')}
        </button>
      ) : null}
    </div>
  );
}

function SearchScribble() {
  return (
    <svg className="search-scribble" viewBox="0 0 80 52" aria-hidden="true">
      <path d="M12 38c10-22 42-25 52-8M17 44c17-9 29-8 48-2" />
      <circle cx="29" cy="22" r="12" />
      <path d="m38 31 11 11" />
    </svg>
  );
}
