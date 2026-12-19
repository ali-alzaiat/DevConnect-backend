import { BadRequestException } from '@nestjs/common';
import { ArticleStatus } from '@prisma/client';
import { PublishingState, resolvePublishing } from './article-publishing';

const now = new Date('2026-12-19T10:00:00Z');
const later = new Date('2026-12-19T12:00:00Z');
const earlier = new Date('2026-12-19T08:00:00Z');

const state = (over: Partial<PublishingState> = {}): PublishingState => ({
  status: ArticleStatus.PUBLISHED,
  publishAt: null,
  publishedAt: earlier,
  ...over,
});

describe('resolvePublishing', () => {
  it('publishes new articles now when no status is given', () => {
    expect(resolvePublishing(null, {}, now)).toEqual({
      status: ArticleStatus.PUBLISHED,
      publishAt: null,
      publishedAt: now,
    });
  });

  it('creates drafts without dates', () => {
    expect(
      resolvePublishing(null, { status: ArticleStatus.DRAFT }, now),
    ).toEqual({
      status: ArticleStatus.DRAFT,
      publishAt: null,
      publishedAt: null,
    });
  });

  it('schedules for a future time', () => {
    expect(
      resolvePublishing(
        null,
        { status: ArticleStatus.SCHEDULED, publishAt: later },
        now,
      ),
    ).toEqual({
      status: ArticleStatus.SCHEDULED,
      publishAt: later,
      publishedAt: null,
    });
  });

  it('refuses to schedule without a time or in the past', () => {
    expect(() =>
      resolvePublishing(null, { status: ArticleStatus.SCHEDULED }, now),
    ).toThrow(BadRequestException);
    expect(() =>
      resolvePublishing(
        null,
        { status: ArticleStatus.SCHEDULED, publishAt: earlier },
        now,
      ),
    ).toThrow(BadRequestException);
  });

  it('refuses a publish time with another status', () => {
    expect(() =>
      resolvePublishing(
        null,
        { status: ArticleStatus.DRAFT, publishAt: later },
        now,
      ),
    ).toThrow(BadRequestException);
  });

  it('keeps the first publish date when saving a published article', () => {
    expect(resolvePublishing(state(), {}, now)).toBeNull();
    expect(
      resolvePublishing(state(), { status: ArticleStatus.PUBLISHED }, now),
    ).toBeNull();
  });

  it('publishes a scheduled article right away', () => {
    expect(
      resolvePublishing(
        state({
          status: ArticleStatus.SCHEDULED,
          publishAt: later,
          publishedAt: null,
        }),
        { status: ArticleStatus.PUBLISHED },
        now,
      ),
    ).toEqual({
      status: ArticleStatus.PUBLISHED,
      publishAt: null,
      publishedAt: now,
    });
  });

  it('moves the time of a scheduled article without a status', () => {
    const evenLater = new Date('2026-12-20T12:00:00Z');
    expect(
      resolvePublishing(
        state({
          status: ArticleStatus.SCHEDULED,
          publishAt: later,
          publishedAt: null,
        }),
        { publishAt: evenLater },
        now,
      ),
    ).toEqual({
      status: ArticleStatus.SCHEDULED,
      publishAt: evenLater,
      publishedAt: null,
    });
  });

  it('unpublishes back to a draft and clears the dates', () => {
    expect(
      resolvePublishing(state(), { status: ArticleStatus.DRAFT }, now),
    ).toEqual({
      status: ArticleStatus.DRAFT,
      publishAt: null,
      publishedAt: null,
    });
  });

  it('returns null when a draft stays a draft', () => {
    expect(
      resolvePublishing(
        state({ status: ArticleStatus.DRAFT, publishedAt: null }),
        { status: ArticleStatus.DRAFT },
        now,
      ),
    ).toBeNull();
  });
});
