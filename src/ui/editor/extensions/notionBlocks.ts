import type { Extensions } from '@tiptap/core';

import { AudioBlockNode } from './audioBlock';
import { InternalPageLinkNode } from './internalPageLink';
import { MathBlockNode } from './mathBlock';
import { ToggleBlockNode } from './toggleBlock';

export { AudioBlockNode, type AudioBlockAttributes, type AudioBlockOptions } from './audioBlock';
export {
  InternalPageLinkNode,
  OPEN_INTERNAL_PAGE_EVENT,
  type InternalPageLinkAttributes,
  type InternalPageLinkOptions,
  type OpenInternalPageDetail,
} from './internalPageLink';
export { MathBlockNode } from './mathBlock';
export { ToggleBlockNode } from './toggleBlock';

export const NOTION_BLOCK_EXTENSIONS: Extensions = [
  ToggleBlockNode,
  InternalPageLinkNode,
  AudioBlockNode,
  MathBlockNode,
];
