import { BadRequestException } from '@nestjs/common';
import { ArticleStatus } from '@prisma/client';

/** The publishing fields as stored on an article */
export interface PublishingState {
  status: ArticleStatus;
  publishAt: Date | null;
  publishedAt: Date | null;
}

/** What a create or update request asks for */
export interface PublishingRequest {
  status?: ArticleStatus;
  publishAt?: Date;
}

/**
 * Works out the publishing fields to store for a create or update.
 *
 * - DRAFT clears both dates, so a later publish counts as a fresh one
 * - SCHEDULED needs a publishAt in the future; the publish job does the rest
 * - PUBLISHED keeps the first publish date, or stamps `now`
 *
 * `current` is null on create. Returns null when nothing changes.
 */
export function resolvePublishing(
  current: PublishingState | null,
  request: PublishingRequest,
  now: Date = new Date(),
): PublishingState | null {
  // Moving the date of an already scheduled article keeps it scheduled
  const status =
    request.status ??
    (request.publishAt && current?.status === ArticleStatus.SCHEDULED
      ? ArticleStatus.SCHEDULED
      : current?.status) ??
    ArticleStatus.PUBLISHED;

  if (request.publishAt && status !== ArticleStatus.SCHEDULED) {
    throw new BadRequestException(
      'publishAt is only used with the SCHEDULED status',
    );
  }

  switch (status) {
    case ArticleStatus.DRAFT:
      return unchanged(current, status, null, null)
        ? null
        : { status, publishAt: null, publishedAt: null };

    case ArticleStatus.SCHEDULED: {
      const publishAt = request.publishAt ?? current?.publishAt ?? null;
      if (!publishAt) {
        throw new BadRequestException(
          'Choose a publish time to schedule this article',
        );
      }
      if (publishAt.getTime() <= now.getTime()) {
        throw new BadRequestException('The publish time must be in the future');
      }
      return unchanged(current, status, publishAt, null)
        ? null
        : { status, publishAt, publishedAt: null };
    }

    case ArticleStatus.PUBLISHED: {
      if (current?.status === ArticleStatus.PUBLISHED) return null;
      return { status, publishAt: null, publishedAt: now };
    }
  }
}

function unchanged(
  current: PublishingState | null,
  status: ArticleStatus,
  publishAt: Date | null,
  publishedAt: Date | null,
): boolean {
  return (
    !!current &&
    current.status === status &&
    current.publishAt?.getTime() === publishAt?.getTime() &&
    current.publishedAt?.getTime() === publishedAt?.getTime()
  );
}
