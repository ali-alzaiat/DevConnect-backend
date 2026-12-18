/**
 * Seeds 10,000 articles and times full-text search against the old
 * `contains` search, for DC-107's "under 200 ms on 10,000 articles" check.
 *
 *   npm run benchmark:search            # seed (once) and time
 *   npm run benchmark:search -- --clean # remove the benchmark data
 *
 * Uses the database in DATABASE_URL. Benchmark rows belong to a user with the
 * email below, so they are easy to spot and remove; never run it against
 * production.
 */
import { faker } from '@faker-js/faker';
import { PrismaClient } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import {
  FullTextSearchService,
  sortByRank,
} from 'src/common/full-text/full-text-search.service';

const EMAIL = 'search-benchmark@devconnect.local';
const ARTICLES = 10_000;
const RUNS = 20;
const QUERIES = [
  'react hooks',
  'database index',
  'typescript generics',
  'docker',
];

const prisma = new PrismaClient();

async function seed(): Promise<number> {
  const user = await prisma.user.upsert({
    where: { email: EMAIL },
    update: {},
    create: { email: EMAIL, name: 'Search Benchmark', password: '-' },
  });
  const existing = await prisma.article.count({ where: { authorId: user.id } });
  const topics = [
    'React hooks',
    'database index',
    'TypeScript generics',
    'Docker',
    'NestJS guards',
    'CSS grid',
  ];
  for (let i = existing; i < ARTICLES; i += 1000) {
    await prisma.article.createMany({
      data: Array.from({ length: Math.min(1000, ARTICLES - i) }, () => ({
        title: `${faker.helpers.arrayElement(topics)}: ${faker.lorem.sentence()}`,
        description: faker.lorem.sentences(2),
        content: faker.lorem.paragraphs(8),
        authorId: user.id,
      })),
    });
  }
  console.log(`${ARTICLES} benchmark articles ready (user ${user.id})`);
  return user.id;
}

async function time(label: string, fn: () => Promise<unknown>) {
  await fn(); // warm up
  const ms: number[] = [];
  for (let i = 0; i < RUNS; i++) {
    const start = performance.now();
    await fn();
    ms.push(performance.now() - start);
  }
  ms.sort((a, b) => a - b);
  const p = (q: number) => ms[Math.floor(q * (ms.length - 1))].toFixed(1);
  console.log(`${label.padEnd(44)} median ${p(0.5)} ms   p95 ${p(0.95)} ms`);
}

async function main() {
  if (process.argv.includes('--clean')) {
    const user = await prisma.user.findUnique({ where: { email: EMAIL } });
    if (user) {
      await prisma.article.deleteMany({ where: { authorId: user.id } });
      await prisma.user.delete({ where: { id: user.id } });
    }
    console.log('Benchmark data removed');
    return;
  }
  const userId = await seed();
  const fullText = new FullTextSearchService(prisma as PrismaService);

  for (const q of QUERIES) {
    // What ArticleService.getAllArticles does on a cache miss
    await time(`full-text  "${q}"`, async () => {
      const ranked = await fullText.rankArticles(q, {
        page: 1,
        limit: 10,
        userId,
      });
      const rows = await prisma.article.findMany({
        where: { id: { in: ranked?.ids ?? [] } },
        include: { author: { select: { id: true, name: true } } },
      });
      return sortByRank(rows, ranked?.ids ?? []);
    });
    // The search this replaces
    const where = {
      authorId: userId,
      OR: [
        { title: { contains: q } },
        { description: { contains: q } },
        { content: { contains: q } },
      ],
    };
    await time(`contains   "${q}"`, () =>
      Promise.all([
        prisma.article.findMany({
          where,
          take: 10,
          orderBy: { createdAt: 'desc' },
        }),
        prisma.article.count({ where }),
      ]),
    );
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
