import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PinKind, Visibility } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { ProfileService } from './profile.service';

type MockModel = Record<string, jest.Mock>;

const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);

const baseUser = {
  id: 7,
  name: 'Ada',
  email: 'ada@example.com',
  createdAt: new Date('2025-01-01T00:00:00Z'),
  bio: 'Builds things',
  location: 'Cairo',
  websiteUrl: null,
  githubUrl: 'https://github.com/ada',
  linkedinUrl: null,
  skills: ['TypeScript'],
  avatar: null,
  profilePins: [] as { kind: PinKind; itemId: number }[],
};

/** The `where` of a mocked Prisma call */
const whereOf = (mock: jest.Mock, call = 0): Record<string, unknown> =>
  (mock.mock.calls[call] as [{ where: Record<string, unknown> }])[0].where;

describe('ProfileService', () => {
  let service: ProfileService;
  let prisma: {
    user: MockModel;
    article: MockModel;
    snippet: MockModel;
    project: MockModel;
    task: MockModel;
    userAvatar: MockModel;
    profilePin: MockModel;
    $transaction: jest.Mock;
  };

  beforeEach(async () => {
    const model = (): MockModel => ({
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      update: jest.fn(),
      upsert: jest.fn(),
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    });
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProfileService,
        {
          provide: PrismaService,
          useValue: {
            user: model(),
            article: model(),
            snippet: model(),
            project: model(),
            task: model(),
            userAvatar: model(),
            profilePin: model(),
            $transaction: jest.fn().mockResolvedValue([]),
          },
        },
      ],
    }).compile();

    service = module.get(ProfileService);
    prisma = module.get(PrismaService);
  });

  describe('getProfile', () => {
    it('throws 404 for an unknown user', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(service.getProfile(99, 1)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('hides the email and counts only public work for other people', async () => {
      prisma.user.findUnique.mockResolvedValue(baseUser);
      prisma.article.count.mockResolvedValue(2);

      const profile = await service.getProfile(7, 1);

      expect(profile.isMe).toBe(false);
      expect(profile.email).toBeNull();
      expect(profile.stats.articles).toBe(2);
      expect(whereOf(prisma.article.count)).toEqual({
        authorId: 7,
        visibility: Visibility.PUBLIC,
      });
      expect(whereOf(prisma.project.count)).toEqual({
        ownerId: 7,
        visibility: Visibility.PUBLIC,
      });
    });

    it('shows the email and counts all work on your own profile', async () => {
      prisma.user.findUnique.mockResolvedValue(baseUser);

      const profile = await service.getProfile(7, 7);

      expect(profile.isMe).toBe(true);
      expect(profile.email).toBe('ada@example.com');
      expect(whereOf(prisma.snippet.count)).toEqual({ creatorId: 7 });
    });

    it('returns a versioned avatar path when a picture was uploaded', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...baseUser,
        avatar: { updatedAt: new Date(5000) },
      });
      const profile = await service.getProfile(7, 1);
      expect(profile.avatarUrl).toBe('/v1/user/7/avatar?v=5000');
    });

    it('keeps pin order and drops pins the viewer cannot see', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...baseUser,
        profilePins: [
          { kind: PinKind.SNIPPET, itemId: 3 },
          { kind: PinKind.ARTICLE, itemId: 1 },
          { kind: PinKind.PROJECT, itemId: 9 },
        ],
      });
      const updatedAt = new Date();
      prisma.article.findMany.mockResolvedValue([
        {
          id: 1,
          title: 'Hello',
          description: null,
          visibility: Visibility.PUBLIC,
          updatedAt,
        },
      ]);
      prisma.snippet.findMany.mockResolvedValue([
        {
          id: 3,
          name: 'debounce',
          description: 'A hook',
          visibility: Visibility.PUBLIC,
          updatedAt,
        },
      ]);
      // project 9 is private, so the query returns nothing for a visitor

      const profile = await service.getProfile(7, 1);

      expect(profile.pins.map((pin) => `${pin.kind}:${pin.id}`)).toEqual([
        'SNIPPET:3',
        'ARTICLE:1',
      ]);
      expect(profile.pins[0].title).toBe('debounce');
      expect(whereOf(prisma.project.findMany)).toMatchObject({
        ownerId: 7,
        visibility: Visibility.PUBLIC,
      });
    });
  });

  describe('updateProfile', () => {
    it('saves only the fields sent, with skills cleaned up', async () => {
      prisma.user.findUnique.mockResolvedValue(baseUser);

      await service.updateProfile(7, {
        bio: 'New bio',
        websiteUrl: null,
        skills: ['Go', 'go', ' Rust '],
      });

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 7 },
        data: { bio: 'New bio', websiteUrl: null, skills: ['Go', 'Rust'] },
      });
    });
  });

  describe('setAvatar', () => {
    it('stores a PNG and returns its path', async () => {
      prisma.userAvatar.upsert.mockResolvedValue({ updatedAt: new Date(42) });

      const result = await service.setAvatar(7, {
        buffer: PNG,
        size: PNG.length,
      });

      expect(result.avatarUrl).toBe('/v1/user/7/avatar?v=42');
      const call = prisma.userAvatar.upsert.mock.calls[0] as [
        { create: { mimeType: string } },
      ];
      expect(call[0].create.mimeType).toBe('image/png');
    });

    it('refuses a missing file', async () => {
      await expect(service.setAvatar(7, undefined)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('refuses files that are not PNG, JPEG or WebP', async () => {
      const svg = Buffer.from('<svg onload="alert(1)"></svg>');
      await expect(
        service.setAvatar(7, { buffer: svg, size: svg.length }),
      ).rejects.toThrow('Use a PNG, JPEG or WebP picture');
      expect(prisma.userAvatar.upsert).not.toHaveBeenCalled();
    });

    it('refuses files over 512 KB', async () => {
      await expect(
        service.setAvatar(7, { buffer: PNG, size: 600 * 1024 }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('getAvatar', () => {
    it('throws 404 when there is no picture', async () => {
      prisma.userAvatar.findUnique.mockResolvedValue(null);
      await expect(service.getAvatar(7)).rejects.toThrow(NotFoundException);
    });
  });

  describe('setPins', () => {
    const item = {
      description: null,
      visibility: Visibility.PRIVATE,
      updatedAt: new Date(),
    };

    it('replaces the pins in order, dropping duplicates', async () => {
      prisma.article.findMany.mockResolvedValue([
        { id: 1, title: 'A', ...item },
      ]);
      prisma.project.findMany.mockResolvedValue([
        { id: 2, title: 'P', ...item },
      ]);

      const pins = await service.setPins(7, {
        pins: [
          { kind: PinKind.PROJECT, id: 2 },
          { kind: PinKind.ARTICLE, id: 1 },
          { kind: PinKind.PROJECT, id: 2 },
        ],
      });

      expect(pins.map((pin) => pin.id)).toEqual([2, 1]);
      expect(prisma.profilePin.createMany).toHaveBeenCalledWith({
        data: [
          { userId: 7, kind: PinKind.PROJECT, itemId: 2, position: 0 },
          { userId: 7, kind: PinKind.ARTICLE, itemId: 1, position: 1 },
        ],
      });
      expect(prisma.$transaction).toHaveBeenCalled();
    });

    it("refuses someone else's item", async () => {
      // the ownership query finds nothing
      await expect(
        service.setPins(7, { pins: [{ kind: PinKind.SNIPPET, id: 5 }] }),
      ).rejects.toThrow('You can only pin your own');
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('clears all pins with an empty list', async () => {
      await expect(service.setPins(7, { pins: [] })).resolves.toEqual([]);
      expect(prisma.profilePin.deleteMany).toHaveBeenCalledWith({
        where: { userId: 7 },
      });
    });
  });

  describe('getActivity', () => {
    const now = new Date('2026-12-18T12:00:00Z');

    it('groups counts by UTC day, oldest first', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 7 });
      prisma.article.findMany.mockResolvedValue([
        { createdAt: new Date('2026-12-18T01:00:00Z') },
      ]);
      prisma.snippet.findMany.mockResolvedValue([
        { createdAt: new Date('2026-12-18T23:00:00Z') },
        { createdAt: new Date('2026-03-02T10:00:00Z') },
      ]);
      prisma.task.findMany.mockResolvedValue([
        { completedAt: new Date('2026-03-02T11:00:00Z') },
      ]);

      const activity = await service.getActivity(7, 7, now);

      expect(activity).toEqual({
        from: '2025-12-13',
        to: '2026-12-18',
        total: 4,
        days: [
          { date: '2026-03-02', articles: 0, snippets: 1, tasks: 1 },
          { date: '2026-12-18', articles: 1, snippets: 1, tasks: 0 },
        ],
      });
    });

    it('counts only public items and public projects for other people', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 7 });

      await service.getActivity(7, 1, now);

      expect(whereOf(prisma.article.findMany)).toMatchObject({
        authorId: 7,
        visibility: Visibility.PUBLIC,
      });
      expect(whereOf(prisma.task.findMany)).toMatchObject({
        project: { visibility: Visibility.PUBLIC },
        OR: [{ assigneeId: 7 }, { assigneeId: null, project: { ownerId: 7 } }],
      });
    });

    it('counts private work on your own heatmap', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 7 });

      await service.getActivity(7, 7, now);

      expect(whereOf(prisma.snippet.findMany)).not.toHaveProperty('visibility');
      expect(whereOf(prisma.task.findMany)).not.toHaveProperty('project');
    });

    it('throws 404 for an unknown user', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(service.getActivity(99, 1, now)).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
