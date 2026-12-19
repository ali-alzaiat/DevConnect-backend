import { TaskStatus } from '@prisma/client';

/**
 * Color names a label can use. The frontend maps each name to a theme token,
 * so labels stay readable in light and dark mode.
 */
export const LABEL_COLORS = [
  'gray',
  'red',
  'orange',
  'yellow',
  'green',
  'teal',
  'blue',
  'purple',
  'pink',
] as const;

export type LabelColor = (typeof LABEL_COLORS)[number];

/** The columns every new project starts with */
export const DEFAULT_COLUMNS: { name: string; category: TaskStatus }[] = [
  { name: 'To do', category: TaskStatus.TO_DO },
  { name: 'In progress', category: TaskStatus.IN_PROGRESS },
  { name: 'Done', category: TaskStatus.DONE },
];

export const MAX_COLUMNS_PER_PROJECT = 20;
export const MAX_LABELS_PER_PROJECT = 50;
