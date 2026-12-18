import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { escapeLike, toFullTextQuery } from './full-text-query';

/** One page of ranked ids, best match first, plus the total number of matches */
export interface RankedPage {
  ids: number[];
  total: number;
}

export interface RankOptions {
  page: number;
  limit: number;
}

export interface ScopedRankOptions extends RankOptions {
  /** Only items this user owns or was given access to, unless they are an admin */
  userId?: number;
}

export interface UserRankOptions extends RankOptions {
  /** Also match the start of the email address (admin user list only) */
  matchEmail?: boolean;
  /** Leave this user out, e.g. the person searching */
  excludeUserId?: number;
}

/**
 * Ranked search over the FULLTEXT indexes added in the
 * `add_full_text_indexes` migration.
 *
 * Each method returns `null` when the query has no word the index can match
 * (see `toFullTextQuery`), so callers keep their `contains` search for those.
 * Otherwise it returns one page of ids ordered by relevance; callers load the
 * rows with Prisma and put them back in this order with `sortByRank`.
 *
 * Relevance is MySQL's own score for the combined index plus twice the score
 * for the title (or name) alone, so a word in the title beats the same word
 * buried in the body. Raw SQL is used because Prisma's `search` filter and
 * `_relevance` ordering cannot weight columns or count matches in one query.
 */
@Injectable()
export class FullTextSearchService {
  constructor(private prisma: PrismaService) {}

  async rankArticles(
    q: string | undefined,
    { page, limit, userId }: ScopedRankOptions,
  ): Promise<RankedPage | null> {
    const fts = toFullTextQuery(q);
    if (!fts) return null;
    const bq = fts.booleanQuery;

    const where = Prisma.sql`
      MATCH (a.title, a.description, a.content) AGAINST (${bq} IN BOOLEAN MODE)
      AND ${this.canSee(
        userId,
        Prisma.sql`a.authorId`,
        Prisma.sql`SELECT 1 FROM ArticlePermission p WHERE p.articleId = a.id AND p.userId = ${userId ?? 0}`,
      )}`;

    const [rows, count] = await Promise.all([
      this.prisma.$queryRaw<{ id: number }[]>`
        SELECT a.id FROM Article a
        WHERE ${where}
        ORDER BY MATCH (a.title) AGAINST (${bq} IN BOOLEAN MODE) * 2
               + MATCH (a.title, a.description, a.content) AGAINST (${bq} IN BOOLEAN MODE) DESC,
                 a.createdAt DESC, a.id DESC
        LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      this.prisma.$queryRaw<{ total: bigint }[]>`
        SELECT COUNT(*) AS total FROM Article a WHERE ${where}`,
    ]);
    return toPage(rows, count);
  }

  /** Snippets also match by tag: a tag that starts with the whole query counts as a hit */
  async rankSnippets(
    q: string | undefined,
    { page, limit, userId }: ScopedRankOptions,
  ): Promise<RankedPage | null> {
    const fts = toFullTextQuery(q);
    if (!fts || !q) return null;
    const bq = fts.booleanQuery;

    const matches = Prisma.sql`
      SELECT s.id,
             MATCH (s.name) AGAINST (${bq} IN BOOLEAN MODE) * 2
           + MATCH (s.name, s.description, s.code) AGAINST (${bq} IN BOOLEAN MODE) AS score
      FROM Snippet s
      WHERE MATCH (s.name, s.description, s.code) AGAINST (${bq} IN BOOLEAN MODE)
      UNION ALL
      SELECT st.A AS id, 1 AS score
      FROM _SnippetTags st JOIN Tag t ON t.id = st.B
      WHERE t.name LIKE ${`${escapeLike(q.trim())}%`}`;

    const visible = this.canSee(
      userId,
      Prisma.sql`s.creatorId`,
      Prisma.sql`SELECT 1 FROM SnippetPermission p WHERE p.snippetId = s.id AND p.userId = ${userId ?? 0}`,
    );

    const [rows, count] = await Promise.all([
      this.prisma.$queryRaw<{ id: number }[]>`
        SELECT m.id FROM (${matches}) m JOIN Snippet s ON s.id = m.id
        WHERE ${visible}
        GROUP BY m.id, s.createdAt
        ORDER BY SUM(m.score) DESC, s.createdAt DESC, m.id DESC
        LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      this.prisma.$queryRaw<{ total: bigint }[]>`
        SELECT COUNT(DISTINCT m.id) AS total
        FROM (${matches}) m JOIN Snippet s ON s.id = m.id
        WHERE ${visible}`,
    ]);
    return toPage(rows, count);
  }

  async rankProjects(
    q: string | undefined,
    { page, limit, userId }: ScopedRankOptions,
  ): Promise<RankedPage | null> {
    const fts = toFullTextQuery(q);
    if (!fts) return null;
    const bq = fts.booleanQuery;

    const where = Prisma.sql`
      MATCH (p.title, p.description) AGAINST (${bq} IN BOOLEAN MODE)
      AND ${this.canSee(
        userId,
        Prisma.sql`p.ownerId`,
        Prisma.sql`SELECT 1 FROM ProjectPermission pp WHERE pp.projectId = p.id AND pp.userId = ${userId ?? 0}`,
      )}`;

    const [rows, count] = await Promise.all([
      this.prisma.$queryRaw<{ id: number }[]>`
        SELECT p.id FROM Project p
        WHERE ${where}
        ORDER BY MATCH (p.title) AGAINST (${bq} IN BOOLEAN MODE) * 2
               + MATCH (p.title, p.description) AGAINST (${bq} IN BOOLEAN MODE) DESC,
                 p.updatedAt DESC, p.id DESC
        LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      this.prisma.$queryRaw<{ total: bigint }[]>`
        SELECT COUNT(*) AS total FROM Project p WHERE ${where}`,
    ]);
    return toPage(rows, count);
  }

  async rankUsers(
    q: string | undefined,
    { page, limit, matchEmail = false, excludeUserId }: UserRankOptions,
  ): Promise<RankedPage | null> {
    const fts = toFullTextQuery(q);
    if (!fts || !q) return null;
    const bq = fts.booleanQuery;

    // UNION instead of OR, so each branch can use its own index
    const matches = Prisma.sql`
      SELECT u.id, MATCH (u.name) AGAINST (${bq} IN BOOLEAN MODE) AS score
      FROM \`User\` u
      WHERE MATCH (u.name) AGAINST (${bq} IN BOOLEAN MODE)
      ${
        matchEmail
          ? Prisma.sql`UNION ALL
            SELECT u.id, 1 AS score FROM \`User\` u
            WHERE u.email LIKE ${`${escapeLike(q.trim())}%`}`
          : Prisma.empty
      }`;
    const exclude =
      excludeUserId !== undefined
        ? Prisma.sql`WHERE u.id <> ${excludeUserId}`
        : Prisma.empty;

    const [rows, count] = await Promise.all([
      this.prisma.$queryRaw<{ id: number }[]>`
        SELECT m.id FROM (${matches}) m JOIN \`User\` u ON u.id = m.id
        ${exclude}
        GROUP BY m.id, u.name
        ORDER BY SUM(m.score) DESC, u.name ASC, m.id ASC
        LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      this.prisma.$queryRaw<{ total: bigint }[]>`
        SELECT COUNT(DISTINCT m.id) AS total
        FROM (${matches}) m JOIN \`User\` u ON u.id = m.id
        ${exclude}`,
    ]);
    return toPage(rows, count);
  }

  /**
   * The same rule the list endpoints use: admins see everything, everyone
   * else sees what they own or what was shared with them.
   */
  private canSee(
    userId: number | undefined,
    ownerColumn: Prisma.Sql,
    sharedWithUser: Prisma.Sql,
  ): Prisma.Sql {
    const id = userId ?? 0;
    return Prisma.sql`(
      ${ownerColumn} = ${id}
      OR EXISTS (${sharedWithUser})
      OR EXISTS (SELECT 1 FROM \`User\` admin WHERE admin.id = ${id} AND admin.role = 'ADMIN')
    )`;
  }
}

function toPage(
  rows: { id: number }[],
  count: { total: bigint | number }[],
): RankedPage {
  return {
    ids: rows.map((r) => Number(r.id)),
    total: Number(count[0]?.total ?? 0),
  };
}

/** Sorts rows in place into the order of `ids` (the ranking from this service) */
export function sortByRank<T extends { id: number }>(
  rows: T[],
  ids: number[],
): T[] {
  const position = new Map(ids.map((id, i) => [id, i]));
  return rows.sort(
    (a, b) =>
      (position.get(a.id) ?? Infinity) - (position.get(b.id) ?? Infinity),
  );
}
