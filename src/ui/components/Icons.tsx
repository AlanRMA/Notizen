import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & {
  size?: number;
};

const iconProps = ({ size = 18, ...props }: IconProps): SVGProps<SVGSVGElement> => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  ...props,
});

export const SearchIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.1-3.1" />
  </svg>
);

export const PlusIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const ChevronIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <path d="m9 18 6-6-6-6" />
  </svg>
);

export const PageIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <path d="M6 3h8l4 4v14H6z" />
    <path d="M14 3v5h5" />
    <path d="M9 13h6M9 17h4" />
  </svg>
);

export const MoreIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
    <circle cx="19" cy="12" r="1" fill="currentColor" stroke="none" />
  </svg>
);

export const TrashIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <path d="M4 7h16M9 7V4h6v3M7 7l1 14h8l1-14M10 11v6M14 11v6" />
  </svg>
);

export const PanelIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M9 4v16" />
  </svg>
);

export const PenIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <path d="m4 20 4.2-1 10.9-10.9a2.1 2.1 0 0 0-3-3L5.2 16z" />
    <path d="m14.8 6.4 3 3M4 20l1.2-4" />
  </svg>
);

export const DrawIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <path d="M4 19c4-1 4-5 7-8s5-4 8-6" />
    <path d="m14 5 5-1-1 5" />
    <path d="M4 19c2-4 4-4 6-2s4 2 7 0" />
  </svg>
);

export const SunIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
);

export const MoonIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <path d="M20 15.5A8.2 8.2 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5Z" />
  </svg>
);

export const MonitorIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <rect x="3" y="4" width="18" height="13" rx="2" />
    <path d="M9 21h6M12 17v4" />
  </svg>
);

export const BackgroundIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <rect x="3" y="3" width="18" height="18" rx="3" />
    <path d="M8 3v18M16 3v18M3 8h18M3 16h18" />
  </svg>
);

export const CheckIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <path d="m5 12 4 4L19 6" />
  </svg>
);

export const ZoomInIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="m16 16 4 4M10.5 7.5v6M7.5 10.5h6" />
  </svg>
);

export const ZoomOutIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="m16 16 4 4M7.5 10.5h6" />
  </svg>
);

export const LocateIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <circle cx="12" cy="12" r="3" />
    <circle cx="12" cy="12" r="8" />
    <path d="M12 2v2M12 20v2M2 12h2M20 12h2" />
  </svg>
);

export const CloseIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

export const CommandIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <path d="M9 7V5a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v14a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3z" />
  </svg>
);

export const ChevronDownIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <path d="m6 9 6 6 6-6" />
  </svg>
);

export const LinkIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <path d="m10 13.8 4-4" />
    <path d="m7.2 16.6-1.4 1.4a3.6 3.6 0 0 1-5-5l3.1-3.1a3.6 3.6 0 0 1 5 0" />
    <path d="m16.8 7.4 1.4-1.4a3.6 3.6 0 0 1 5 5l-3.1 3.1a3.6 3.6 0 0 1-5 0" />
  </svg>
);

export const ExternalLinkIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <path d="M14 4h6v6M20 4l-9 9" />
    <path d="M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6" />
  </svg>
);

export const ListIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <circle cx="5" cy="7" r="1" fill="currentColor" stroke="none" />
    <circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" />
    <circle cx="5" cy="17" r="1" fill="currentColor" stroke="none" />
    <path d="M9 7h10M9 12h10M9 17h10" />
  </svg>
);

/** Um único tick — checklist/tarefa. */
export const ChecklistIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <path d="m5 12.5 4 4 10-11" />
  </svg>
);

/** Uma aspas duplas — citação. */
export const QuoteIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <path
      d="M9.2 17H5.6A2.6 2.6 0 0 1 3 14.4V12c0-3.4 1.7-5.8 5-7.2l.9 1.6C6.8 7.3 6 8.7 5.8 10.4H9.2V17Z"
      fill="currentColor"
      stroke="none"
    />
  </svg>
);

export const CodeIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <path d="m8 6-6 6 6 6M16 6l6 6-6 6M14 3l-4 18" />
  </svg>
);

export const DividerIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <path d="M3 12h18" />
    <path d="M8 7h8M8 17h8" opacity=".45" />
  </svg>
);

export const ToggleIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <path d="m5 8 4 4-4 4" />
    <path d="M12 8h9M12 12h7M12 16h9" />
  </svg>
);

export const ColumnsIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <rect x="3" y="4" width="5" height="16" rx="1" />
    <rect x="10" y="4" width="4" height="16" rx="1" />
    <rect x="16" y="4" width="5" height="16" rx="1" />
  </svg>
);

export const TableIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M3 9h18M9 4v16M15 4v16" />
  </svg>
);

export const ImageIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <circle cx="9" cy="9" r="1.6" />
    <path d="m4 17 5-5 3.5 3.5 2.5-2.5 5 5" />
  </svg>
);

export const AudioIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <path d="M9 18V6l10-2v12" />
    <ellipse cx="6.5" cy="18" rx="2.5" ry="2" />
    <ellipse cx="16.5" cy="16" rx="2.5" ry="2" />
  </svg>
);

export const EquationIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <path d="M17 5H7l6 7-6 7h10" />
    <path d="M18.5 9h3M18.5 15h3" />
  </svg>
);

export const FilePdfIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <path d="M6 3h8l4 4v14H6zM14 3v5h5" />
    <path d="M8.5 16.5v-4h1.3a1.3 1.3 0 0 1 0 2.6H8.5M12.8 12.5v4h1a2 2 0 0 0 0-4z" />
  </svg>
);

export const SettingsIcon = (props: IconProps) => (
  <svg {...iconProps(props)}>
    <circle cx="12" cy="12" r="3.1" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1.08 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.86 1.01 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
);
