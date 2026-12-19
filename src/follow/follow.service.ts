import {
  BadRequestException,
  Injectable,
  Logger,
  LoggerService,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { PaginatedResponseDto } from 'src/common/dto/pagination.dto';
import { normalizeTag } from 'src/common/tags/tags';
import { ListScope, listAccessFilter } from 'src/common/visibility/visibility';
import {
  FollowPersonDto,
  FollowStateDto,
  FollowedTagDto,
  TagDetailDto,
  UserProfileDto,
} from './dto/follow.dto';

/** Largest page a followers or following list returns */
export const MAX_FOLLOW_PAGE = 50;

@Injectable()
export class FollowService {
  private readonly logger: LoggerService = new Logger(FollowService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getProfile(id: number, viewerId: number): Promise<UserProfileDto> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        createdAt: true,
        _count: {
          select: { followers: true, following: true, followedTags: true },
        },
        followers: {
          where: { followerId: viewerId },
          select: { followerId: true },
        },
      },
    });
    if (!user) throw new NotFoundException('User not found');

    return {
      id: user.id,
      name: user.name,
      createdAt: user.createdAt,
      followerCount: user._count.followers,
      followingCount: user._count.following,
      followedTagCount: user._count.followedTags,
      isFollowing: user.followers.length > 0,
      isMe: user.id === viewerId,
    };
  }

  async followUser(id: number, viewerId: number): Promise<FollowStateDto> {
    if (id === viewerId) {
      throw new BadRequestException("You can't follow yourself");
    }
    await this.assertUserExists(id);
    // skipDuplicates makes a second follow a no-op instead of an error
    await this.prisma.userFollow.createMany({
      data: [{ followerId: viewerId, followingId: id }],
      skipDuplicates: true,
    });
    this.logger.log(`User ${viewerId} followed user ${id}`);
    return this.userFollowState(id, true);
  }

  async unfollowUser(id: number, viewerId: number): Promise<FollowStateDto> {
    await this.assertUserExists(id);
    await this.prisma.userFollow.deleteMany({
      where: { followerId: viewerId, followingId: id },
    });
    this.logger.log(`User ${viewerId} unfollowed user ${id}`);
    return this.userFollowState(id, false);
  }

  /** People who follow `id`, newest first */
  getFollowers(
    id: number,
    viewerId: number,
    page: number,
    limit: number,
  ): Promise<PaginatedResponseDto<FollowPersonDto>> {
    return this.listPeople(
      id,
      viewerId,
      page,
      limit,
      { followingId: id },
      'follower',
    );
  }

  /** People `id` follows, newest first */
  getFollowing(
    id: number,
    viewerId: number,
    page: number,
    limit: number,
  ): Promise<PaginatedResponseDto<FollowPersonDto>> {
    return this.listPeople(
      id,
      viewerId,
      page,
      limit,
      { followerId: id },
      'following',
    );
  }

  /** Tags `id` follows, A to Z */
  async getFollowedTags(
    id: number,
    viewerId: number,
  ): Promise<FollowedTagDto[]> {
    await this.assertUserExists(id);
    const follows = await this.prisma.tagFollow.findMany({
      where: { userId: id },
      orderBy: { tag: { name: 'asc' } },
      select: {
        tag: {
          select: {
            name: true,
            _count: { select: { follows: true } },
            follows: { where: { userId: viewerId }, select: { userId: true } },
          },
        },
      },
    });
    return follows.map(({ tag }) => ({
      name: tag.name,
      followerCount: tag._count.follows,
      isFollowing: tag.follows.length > 0,
    }));
  }

  /**
   * A tag page header. Tags nobody has used yet still answer, with zero
   * counts, so any tag link opens a page that can be followed.
   */
  async getTag(name: string, viewerId: number): Promise<TagDetailDto> {
    const tagName = this.tagNameOrThrow(name);
    const isAdmin = await this.isAdmin(viewerId);

    const [tag, articleCount, snippetCount] = await Promise.all([
      this.prisma.tag.findUnique({
        where: { name: tagName },
        select: {
          _count: { select: { follows: true } },
          follows: { where: { userId: viewerId }, select: { userId: true } },
        },
      }),
      this.prisma.article.count({
        where: {
          tags: { some: { name: tagName } },
          ...listAccessFilter<Prisma.ArticleWhereInput>(
            [
              { authorId: viewerId },
              { permissions: { some: { userId: viewerId } } },
            ],
            ListScope.ALL,
            isAdmin,
          ),
        },
      }),
      this.prisma.snippet.count({
        where: {
          tags: { some: { name: tagName } },
          ...listAccessFilter<Prisma.SnippetWhereInput>(
            [
              { creatorId: viewerId },
              { permissions: { some: { userId: viewerId } } },
            ],
            ListScope.ALL,
            isAdmin,
          ),
        },
      }),
    ]);

    return {
      name: tagName,
      followerCount: tag?._count.follows ?? 0,
      articleCount,
      snippetCount,
      isFollowing: (tag?.follows.length ?? 0) > 0,
    };
  }

  async followTag(name: string, viewerId: number): Promise<FollowStateDto> {
    const tagName = this.tagNameOrThrow(name);
    const tag = await this.prisma.tag.upsert({
      where: { name: tagName },
      create: { name: tagName },
      update: {},
      select: { id: true },
    });
    await this.prisma.tagFollow.createMany({
      data: [{ userId: viewerId, tagId: tag.id }],
      skipDuplicates: true,
    });
    this.logger.log(`User ${viewerId} followed tag ${tagName}`);
    return this.tagFollowState(tag.id, true);
  }

  async unfollowTag(name: string, viewerId: number): Promise<FollowStateDto> {
    const tagName = this.tagNameOrThrow(name);
    const tag = await this.prisma.tag.findUnique({
      where: { name: tagName },
      select: { id: true },
    });
    if (!tag) return { isFollowing: false, followerCount: 0 };
    await this.prisma.tagFollow.deleteMany({
      where: { userId: viewerId, tagId: tag.id },
    });
    this.logger.log(`User ${viewerId} unfollowed tag ${tagName}`);
    return this.tagFollowState(tag.id, false);
  }

  private async listPeople(
    id: number,
    viewerId: number,
    page: number,
    limit: number,
    where: Prisma.UserFollowWhereInput,
    side: 'follower' | 'following',
  ): Promise<PaginatedResponseDto<FollowPersonDto>> {
    await this.assertUserExists(id);
    const take = Math.min(Math.max(limit, 1), MAX_FOLLOW_PAGE);
    const current = Math.max(page, 1);
    const person = { select: { id: true, name: true } };

    const [rows, total] = await Promise.all([
      this.prisma.userFollow.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (current - 1) * take,
        take,
        select: { createdAt: true, follower: person, following: person },
      }),
      this.prisma.userFollow.count({ where }),
    ]);

    const people = rows.map((row) => ({
      ...row[side],
      followedAt: row.createdAt,
    }));

    // One query for "do I follow them" across the whole page
    const mine = await this.prisma.userFollow.findMany({
      where: {
        followerId: viewerId,
        followingId: { in: people.map((p) => p.id) },
      },
      select: { followingId: true },
    });
    const followed = new Set(mine.map((f) => f.followingId));

    return {
      data: people.map((p) => ({
        ...p,
        isFollowing: followed.has(p.id),
        isMe: p.id === viewerId,
      })),
      meta: {
        page: current,
        limit: take,
        total,
        totalPages: Math.ceil(total / take),
      },
    };
  }

  private async userFollowState(
    id: number,
    isFollowing: boolean,
  ): Promise<FollowStateDto> {
    const followerCount = await this.prisma.userFollow.count({
      where: { followingId: id },
    });
    return { isFollowing, followerCount };
  }

  private async tagFollowState(
    tagId: number,
    isFollowing: boolean,
  ): Promise<FollowStateDto> {
    const followerCount = await this.prisma.tagFollow.count({
      where: { tagId },
    });
    return { isFollowing, followerCount };
  }

  private async assertUserExists(id: number) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!user) throw new NotFoundException('User not found');
  }

  private tagNameOrThrow(name: string): string {
    const tagName = normalizeTag(name);
    if (!tagName) throw new BadRequestException('Tag name is empty');
    return tagName;
  }

  private async isAdmin(userId: number): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    return user?.role === 'ADMIN';
  }
}
