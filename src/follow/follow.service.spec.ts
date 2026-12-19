import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { FollowService, MAX_FOLLOW_PAGE } from './follow.service';

describe('FollowService', () => {
  let service: FollowService;
  let prisma: {
    user: Record<string, jest.Mock>;
    userFollow: Record<string, jest.Mock>;
    tag: Record<string, jest.Mock>;
    tagFollow: Record<string, jest.Mock>;
    article: Record<string, jest.Mock>;
    snippet: Record<string, jest.Mock>;
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FollowService,
        {
          provide: PrismaService,
          useValue: {
            user: { findUnique: jest.fn() },
            userFollow: {
              createMany: jest.fn(),
              deleteMany: jest.fn(),
              findMany: jest.fn(),
              count: jest.fn(),
            },
            tag: { findUnique: jest.fn(), upsert: jest.fn() },
            tagFollow: {
              createMany: jest.fn(),
              deleteMany: jest.fn(),
              findMany: jest.fn(),
              count: jest.fn(),
            },
            article: { count: jest.fn() },
            snippet: { count: jest.fn() },
          },
        },
      ],
    }).compile();

    service = module.get(FollowService);
    prisma = module.get(PrismaService);
  });

  describe('getProfile', () => {
    it('returns counts and whether the viewer follows them', async () => {
      const createdAt = new Date('2026-01-01');
      prisma.user.findUnique.mockResolvedValue({
        id: 2,
        name: 'Sara',
        createdAt,
        _count: { followers: 3, following: 1, followedTags: 4 },
        followers: [{ followerId: 1 }],
      });

      await expect(service.getProfile(2, 1)).resolves.toEqual({
        id: 2,
        name: 'Sara',
        createdAt,
        followerCount: 3,
        followingCount: 1,
        followedTagCount: 4,
        isFollowing: true,
        isMe: false,
      });
    });

    it('throws when the user is missing', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(service.getProfile(9, 1)).rejects.toThrow(NotFoundException);
    });
  });

  describe('followUser', () => {
    it('refuses to follow yourself', async () => {
      await expect(service.followUser(1, 1)).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.userFollow.createMany).not.toHaveBeenCalled();
    });

    it('creates the follow without failing on repeats', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 2 });
      prisma.userFollow.count.mockResolvedValue(5);

      await expect(service.followUser(2, 1)).resolves.toEqual({
        isFollowing: true,
        followerCount: 5,
      });
      expect(prisma.userFollow.createMany).toHaveBeenCalledWith({
        data: [{ followerId: 1, followingId: 2 }],
        skipDuplicates: true,
      });
    });

    it('throws when the user is missing', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(service.followUser(2, 1)).rejects.toThrow(NotFoundException);
    });
  });

  it('unfollowUser deletes the follow and returns the new count', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 2 });
    prisma.userFollow.count.mockResolvedValue(4);

    await expect(service.unfollowUser(2, 1)).resolves.toEqual({
      isFollowing: false,
      followerCount: 4,
    });
    expect(prisma.userFollow.deleteMany).toHaveBeenCalledWith({
      where: { followerId: 1, followingId: 2 },
    });
  });

  describe('getFollowers', () => {
    it('lists followers and marks the ones the viewer follows', async () => {
      const at = new Date('2026-02-01');
      prisma.user.findUnique.mockResolvedValue({ id: 2 });
      prisma.userFollow.findMany
        .mockResolvedValueOnce([
          {
            createdAt: at,
            follower: { id: 1, name: 'Me' },
            following: { id: 2, name: 'Sara' },
          },
          {
            createdAt: at,
            follower: { id: 3, name: 'Omar' },
            following: { id: 2, name: 'Sara' },
          },
        ])
        .mockResolvedValueOnce([{ followingId: 3 }]);
      prisma.userFollow.count.mockResolvedValue(2);

      const res = await service.getFollowers(2, 1, 1, 20);

      expect(res.data).toEqual([
        { id: 1, name: 'Me', followedAt: at, isFollowing: false, isMe: true },
        { id: 3, name: 'Omar', followedAt: at, isFollowing: true, isMe: false },
      ]);
      expect(res.meta).toEqual({ page: 1, limit: 20, total: 2, totalPages: 1 });
    });

    it('caps the page size', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 2 });
      prisma.userFollow.findMany.mockResolvedValue([]);
      prisma.userFollow.count.mockResolvedValue(0);

      const res = await service.getFollowing(2, 1, 1, 500);

      expect(res.meta.limit).toBe(MAX_FOLLOW_PAGE);
      expect(prisma.userFollow.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { followerId: 2 },
          take: MAX_FOLLOW_PAGE,
        }),
      );
    });
  });

  it('getFollowedTags maps tags with counts', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 2 });
    prisma.tagFollow.findMany.mockResolvedValue([
      { tag: { name: 'go', _count: { follows: 7 }, follows: [] } },
    ]);

    await expect(service.getFollowedTags(2, 1)).resolves.toEqual([
      { name: 'go', followerCount: 7, isFollowing: false },
    ]);
  });

  describe('getTag', () => {
    it('normalizes the name and counts visible items', async () => {
      prisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      prisma.tag.findUnique.mockResolvedValue({
        _count: { follows: 2 },
        follows: [{ userId: 1 }],
      });
      prisma.article.count.mockResolvedValue(3);
      prisma.snippet.count.mockResolvedValue(4);

      await expect(service.getTag('#React', 1)).resolves.toEqual({
        name: 'react',
        followerCount: 2,
        articleCount: 3,
        snippetCount: 4,
        isFollowing: true,
      });
      expect(prisma.tag.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { name: 'react' } }),
      );
    });

    it('answers with zeros for a tag nobody used yet', async () => {
      prisma.user.findUnique.mockResolvedValue({ role: 'USER' });
      prisma.tag.findUnique.mockResolvedValue(null);
      prisma.article.count.mockResolvedValue(0);
      prisma.snippet.count.mockResolvedValue(0);

      await expect(service.getTag('new', 1)).resolves.toMatchObject({
        followerCount: 0,
        isFollowing: false,
      });
    });

    it('rejects an empty name', async () => {
      await expect(service.getTag(' # ', 1)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  it('followTag creates the tag when needed and follows it', async () => {
    prisma.tag.upsert.mockResolvedValue({ id: 8 });
    prisma.tagFollow.count.mockResolvedValue(1);

    await expect(service.followTag('Rust', 1)).resolves.toEqual({
      isFollowing: true,
      followerCount: 1,
    });
    expect(prisma.tag.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { name: 'rust' } }),
    );
    expect(prisma.tagFollow.createMany).toHaveBeenCalledWith({
      data: [{ userId: 1, tagId: 8 }],
      skipDuplicates: true,
    });
  });

  it('unfollowTag is a no-op for an unknown tag', async () => {
    prisma.tag.findUnique.mockResolvedValue(null);

    await expect(service.unfollowTag('nope', 1)).resolves.toEqual({
      isFollowing: false,
      followerCount: 0,
    });
    expect(prisma.tagFollow.deleteMany).not.toHaveBeenCalled();
  });
});
