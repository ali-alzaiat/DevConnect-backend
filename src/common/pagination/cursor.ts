import { BadRequestException } from '@nestjs/common';

export type SortOrder = 'asc' | 'desc';

/** A value a list can be sorted by; dates travel through the cursor as ISO strings */
export type SortValue = string | number | Date;

/** The row fields keyset pagination needs: the sort column and the id tiebreaker */
export type KeysetRow = { id: number } & Record<string, unknown>;

interface CursorPayload {
  /** Sort column the cursor was made for */
  s: string;
  /** Sort direction the cursor was made for */
  o: SortOrder;
  /** Sort column value of the last row on the previous page */
  v: string | number;
  /** 1 when v is a date */
  d?: 1;
  /** Id of the last row on the previous page */
  id: number;
}

export interface DecodedCursor {
  value: SortValue;
  id: number;
}

/**
 * Builds the opaque cursor that points just after `row` in a list sorted by
 * `sortBy` then `id`. Clients pass it back unchanged as `?cursor=`.
 */
export function encodeCursor(
  row: KeysetRow,
  sortBy: string,
  sortOrder: SortOrder,
): string {
  const raw = row[sortBy];
  const isDate = raw instanceof Date;
  const value = isDate ? raw.toISOString() : raw;
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new Error(`Cannot build a cursor from ${sortBy}`);
  }
  const payload: CursorPayload = {
    s: sortBy,
    o: sortOrder,
    v: value,
    id: row.id,
    ...(isDate ? { d: 1 as const } : {}),
  };
  return Buffer.from(JSON.stringify(payload)).toString('base64url');
}

/**
 * Reads a cursor made by `encodeCursor`. A cursor that is malformed or was
 * made for another sort order is rejected, since reusing it would skip or
 * repeat rows.
 */
export function decodeCursor(
  cursor: string,
  sortBy: string,
  sortOrder: SortOrder,
): DecodedCursor {
  let payload: Partial<CursorPayload>;
  try {
    payload = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    ) as Partial<CursorPayload>;
  } catch {
    throw new BadRequestException('Invalid cursor');
  }
  if (
    !payload ||
    typeof payload !== 'object' ||
    typeof payload.id !== 'number' ||
    (typeof payload.v !== 'string' && typeof payload.v !== 'number')
  ) {
    throw new BadRequestException('Invalid cursor');
  }
  if (payload.s !== sortBy || payload.o !== sortOrder) {
    throw new BadRequestException(
      'This cursor belongs to a different sort order; start again from the first page',
    );
  }
  if (payload.d) {
    const date = new Date(payload.v);
    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException('Invalid cursor');
    }
    return { value: date, id: payload.id };
  }
  return { value: payload.v, id: payload.id };
}

/**
 * Prisma `where` fragment for the rows that come after the cursor in a list
 * ordered by `[sortBy, id]` in `sortOrder`. Combine it with the list's own
 * filter through `AND`. Lets the database seek straight to the next page
 * through the index instead of counting past every earlier row like OFFSET.
 */
export function keysetWhere(
  sortBy: string,
  sortOrder: SortOrder,
  cursor: DecodedCursor,
) {
  const op = sortOrder === 'desc' ? 'lt' : 'gt';
  return {
    OR: [
      { [sortBy]: { [op]: cursor.value } },
      { [sortBy]: cursor.value, id: { [op]: cursor.id } },
    ],
  };
}

/** Prisma `orderBy` for `[sortBy, id]`, so rows with equal sort values keep a fixed order */
export function keysetOrderBy(sortBy: string, sortOrder: SortOrder) {
  return [{ [sortBy]: sortOrder }, { id: sortOrder }];
}

/**
 * Splits the `limit + 1` rows a list query fetched into the page to return
 * and the cursor for the next page (`null` on the last page).
 */
export function takePage<T extends KeysetRow>(
  rows: T[],
  limit: number,
  sortBy: string,
  sortOrder: SortOrder,
): { rows: T[]; nextCursor: string | null } {
  if (rows.length <= limit) return { rows, nextCursor: null };
  const page = rows.slice(0, limit);
  return {
    rows: page,
    nextCursor: encodeCursor(page[page.length - 1], sortBy, sortOrder),
  };
}

/**
 * Response meta for a list page. Page number and totals are only included
 * for page-number requests, where `total` was counted.
 */
export function pageMeta(
  limit: number,
  nextCursor: string | null,
  counted?: { page: number; total: number },
) {
  return counted
    ? {
        page: counted.page,
        limit,
        total: counted.total,
        totalPages: Math.ceil(counted.total / limit),
        nextCursor,
      }
    : { limit, nextCursor };
}
