import { BadRequestException } from '@nestjs/common';
import {
  decodeCursor,
  encodeCursor,
  keysetOrderBy,
  keysetWhere,
  pageMeta,
  takePage,
} from './cursor';

describe('cursor pagination helpers', () => {
  const date = new Date('2026-12-18T10:00:00.000Z');

  it('round-trips a date cursor', () => {
    const cursor = encodeCursor(
      { id: 7, createdAt: date },
      'createdAt',
      'desc',
    );
    expect(decodeCursor(cursor, 'createdAt', 'desc')).toEqual({
      value: date,
      id: 7,
    });
  });

  it('round-trips a string cursor', () => {
    const cursor = encodeCursor({ id: 3, name: 'Ada' }, 'name', 'asc');
    expect(decodeCursor(cursor, 'name', 'asc')).toEqual({
      value: 'Ada',
      id: 3,
    });
  });

  it('rejects garbage', () => {
    expect(() => decodeCursor('not-a-cursor', 'createdAt', 'desc')).toThrow(
      BadRequestException,
    );
    const noId = Buffer.from(JSON.stringify({ s: 'createdAt', v: 1 })).toString(
      'base64url',
    );
    expect(() => decodeCursor(noId, 'createdAt', 'desc')).toThrow(
      BadRequestException,
    );
  });

  it('rejects a cursor made for another sort', () => {
    const cursor = encodeCursor(
      { id: 1, createdAt: date },
      'createdAt',
      'desc',
    );
    expect(() => decodeCursor(cursor, 'updatedAt', 'desc')).toThrow(
      BadRequestException,
    );
    expect(() => decodeCursor(cursor, 'createdAt', 'asc')).toThrow(
      BadRequestException,
    );
  });

  it('seeks after the cursor with id as the tiebreaker', () => {
    expect(keysetWhere('createdAt', 'desc', { value: date, id: 9 })).toEqual({
      OR: [{ createdAt: { lt: date } }, { createdAt: date, id: { lt: 9 } }],
    });
    expect(keysetWhere('name', 'asc', { value: 'Ada', id: 9 })).toEqual({
      OR: [{ name: { gt: 'Ada' } }, { name: 'Ada', id: { gt: 9 } }],
    });
    expect(keysetOrderBy('name', 'asc')).toEqual([
      { name: 'asc' },
      { id: 'asc' },
    ]);
  });

  it('returns a next cursor only when an extra row came back', () => {
    const rows = [1, 2, 3].map((id) => ({ id, createdAt: date }));
    const last = takePage(rows, 3, 'createdAt', 'desc');
    expect(last.rows).toHaveLength(3);
    expect(last.nextCursor).toBeNull();

    const more = takePage(rows, 2, 'createdAt', 'desc');
    expect(more.rows.map((r) => r.id)).toEqual([1, 2]);
    expect(decodeCursor(more.nextCursor!, 'createdAt', 'desc').id).toBe(2);
  });

  it('includes totals only when they were counted', () => {
    expect(pageMeta(10, null)).toEqual({ limit: 10, nextCursor: null });
    expect(pageMeta(10, 'c', { page: 2, total: 25 })).toEqual({
      page: 2,
      limit: 10,
      total: 25,
      totalPages: 3,
      nextCursor: 'c',
    });
  });
});
