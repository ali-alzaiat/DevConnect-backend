/**
 * Prisma `_count` selection for the comments shown on a card. Deleted
 * comments kept only to hold their replies are not counted.
 */
export const COMMENT_COUNT = {
  select: { comments: { where: { deletedAt: null } } },
} as const;

/** Reads the count selected with COMMENT_COUNT, 0 when it was not selected */
export const commentCountOf = (row: {
  _count?: { comments?: number };
}): number => row._count?.comments ?? 0;
