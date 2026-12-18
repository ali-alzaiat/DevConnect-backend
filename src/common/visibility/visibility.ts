import { Visibility } from '@prisma/client';

/**
 * Which items a list endpoint returns.
 * - all: the caller's own items, items shared with them, and everyone's
 *   public items (admins see every item)
 * - mine: only the caller's own items and items shared with them
 */
export enum ListScope {
  ALL = 'all',
  MINE = 'mine',
}

/** Visibilities that let anyone signed in open an item by its link */
export const LINK_VISIBLE: Visibility[] = [
  Visibility.PUBLIC,
  Visibility.UNLISTED,
];

/**
 * Builds the list filter for a content type.
 * `ownAccess` is the owner-or-shared condition for that model, so this stays
 * independent of each model's owner column name.
 */
export function listAccessFilter<T extends object>(
  ownAccess: T[],
  scope: ListScope,
  isAdmin: boolean,
): { OR?: (T | { visibility: Visibility })[] } {
  if (scope === ListScope.MINE) return { OR: ownAccess };
  if (isAdmin) return {};
  return { OR: [...ownAccess, { visibility: Visibility.PUBLIC }] };
}

/**
 * Builds the detail filter: owners, people it is shared with, and anyone
 * with the link for public and unlisted items.
 */
export function detailAccessFilter<T extends object>(
  ownAccess: T[],
  isAdmin: boolean,
): { OR?: (T | { visibility: { in: Visibility[] } })[] } {
  if (isAdmin) return {};
  return { OR: [...ownAccess, { visibility: { in: LINK_VISIBLE } }] };
}
