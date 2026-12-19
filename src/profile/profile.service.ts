import {
  BadRequestException,
  Injectable,
  Logger,
  LoggerService,
  NotFoundException,
} from '@nestjs/common';
import { PinKind, Prisma, Visibility } from '@prisma/client';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { PinRefDto, UpdatePinsDto } from './dto/update-pins.dto';
import {
  PinnedItemDto,
  ProfileResponseDto,
  ProfileStatsDto,
} from './dto/profile-response.dto';
import {
  ActivityDayDto,
  ActivityResponseDto,
} from './dto/activity-response.dto';
import {
  MAX_AVATAR_BYTES,
  activityStart,
  avatarPath,
  detectImageType,
  normalizeSkills,
  readSkills,
  toUtcDay,
} from './profile.utils';

/** The parts of an uploaded file this service reads */
export interface UploadedImage {
  buffer: Buffer;
  size: number;
}

export interface StoredAvatar {
  data: Uint8Array;
  mimeType: string;
  updatedAt: Date;
}

const PROFILE_SELECT = {
  id: true,
  name: true,
  email: true,
  createdAt: true,
  bio: true,
  location: true,
  websiteUrl: true,
  githubUrl: true,
  linkedinUrl: true,
  skills: true,
  avatar: { select: { updatedAt: true } },
  profilePins: {
    select: { kind: true, itemId: true },
    orderBy: { position: 'asc' },
  },
} satisfies Prisma.UserSelect;

const ITEM_SELECT = {
  id: true,
  description: true,
  visibility: true,
  updatedAt: true,
} as const;

/**
 * Rich profiles (DC-315): profile fields, avatar, pinned items and the
 * activity heatmap. Other people see only someone's public work; you see all
 * of your own.
 */
@Injectable()
export class ProfileService {
  private readonly logger: LoggerService = new Logger(ProfileService.name);

  constructor(private readonly prisma: PrismaService) {}

  async getProfile(
    userId: number,
    viewerId: number,
  ): Promise<ProfileResponseDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: PROFILE_SELECT,
    });
    if (!user) throw new NotFoundException('User not found');

    const isMe = userId === viewerId;
    const [stats, pins] = await Promise.all([
      this.countWork(userId, isMe),
      this.resolvePins(
        userId,
        user.profilePins.map((pin) => ({ kind: pin.kind, id: pin.itemId })),
        isMe,
      ),
    ]);

    return {
      id: user.id,
      name: user.name,
      avatarUrl: user.avatar
        ? avatarPath(user.id, user.avatar.updatedAt)
        : null,
      bio: user.bio,
      location: user.location,
      websiteUrl: user.websiteUrl,
      githubUrl: user.githubUrl,
      linkedinUrl: user.linkedinUrl,
      skills: readSkills(user.skills),
      createdAt: user.createdAt,
      isMe,
      email: isMe ? user.email : null,
      stats,
      pins,
    };
  }

  async updateProfile(
    userId: number,
    dto: UpdateProfileDto,
  ): Promise<ProfileResponseDto> {
    const { skills, ...fields } = dto;
    const data: Prisma.UserUpdateInput = {};
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined) {
        data[key as keyof typeof fields] = value;
      }
    }
    if (skills !== undefined) data.skills = normalizeSkills(skills);

    await this.prisma.user.update({ where: { id: userId }, data });
    this.logger.log(`Updated profile of user ${userId}`);
    return this.getProfile(userId, userId);
  }

  async setAvatar(
    userId: number,
    file: UploadedImage | undefined,
  ): Promise<{ avatarUrl: string }> {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Attach an image in the "file" field');
    }
    if (file.size > MAX_AVATAR_BYTES) {
      throw new BadRequestException('The picture must be 512 KB or smaller');
    }
    const mimeType = detectImageType(file.buffer);
    if (!mimeType) {
      throw new BadRequestException('Use a PNG, JPEG or WebP picture');
    }

    const data = new Uint8Array(file.buffer);
    const avatar = await this.prisma.userAvatar.upsert({
      where: { userId },
      create: { userId, data, mimeType },
      update: { data, mimeType },
      select: { updatedAt: true },
    });
    this.logger.log(`Saved avatar of user ${userId}`);
    return { avatarUrl: avatarPath(userId, avatar.updatedAt) };
  }

  async removeAvatar(userId: number): Promise<void> {
    await this.prisma.userAvatar.deleteMany({ where: { userId } });
  }

  async getAvatar(userId: number): Promise<StoredAvatar> {
    const avatar = await this.prisma.userAvatar.findUnique({
      where: { userId },
      select: { data: true, mimeType: true, updatedAt: true },
    });
    if (!avatar) throw new NotFoundException('No profile picture');
    return avatar;
  }

  /** Replaces the pins with the given ordered list of your own items */
  async setPins(userId: number, dto: UpdatePinsDto): Promise<PinnedItemDto[]> {
    const seen = new Set<string>();
    const pins = dto.pins.filter((pin) => {
      const key = `${pin.kind}:${pin.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    const owned = await this.resolvePins(userId, pins, true);
    if (owned.length !== pins.length) {
      throw new BadRequestException(
        'You can only pin your own articles, snippets and projects',
      );
    }

    await this.prisma.$transaction([
      this.prisma.profilePin.deleteMany({ where: { userId } }),
      this.prisma.profilePin.createMany({
        data: pins.map((pin, position) => ({
          userId,
          kind: pin.kind,
          itemId: pin.id,
          position,
        })),
      }),
    ]);
    this.logger.log(`Saved ${pins.length} pins of user ${userId}`);
    return owned;
  }

  /**
   * Daily counts for the heatmap over the last 53 weeks: articles written,
   * snippets saved and tasks finished (by their assignee, or the project
   * owner when nobody is assigned).
   */
  async getActivity(
    userId: number,
    viewerId: number,
    now: Date = new Date(),
  ): Promise<ActivityResponseDto> {
    const exists = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    if (!exists) throw new NotFoundException('User not found');

    const isMe = userId === viewerId;
    const from = activityStart(now);
    const publicOnly = isMe ? {} : { visibility: Visibility.PUBLIC };

    const [articles, snippets, tasks] = await Promise.all([
      this.prisma.article.findMany({
        where: { authorId: userId, createdAt: { gte: from }, ...publicOnly },
        select: { createdAt: true },
      }),
      this.prisma.snippet.findMany({
        where: { creatorId: userId, createdAt: { gte: from }, ...publicOnly },
        select: { createdAt: true },
      }),
      this.prisma.task.findMany({
        where: {
          completedAt: { gte: from },
          OR: [
            { assigneeId: userId },
            { assigneeId: null, project: { ownerId: userId } },
          ],
          ...(isMe ? {} : { project: { visibility: Visibility.PUBLIC } }),
        },
        select: { completedAt: true },
      }),
    ]);

    const days = new Map<string, ActivityDayDto>();
    const bump = (
      date: Date | null,
      key: 'articles' | 'snippets' | 'tasks',
    ) => {
      if (!date) return;
      const day = toUtcDay(date);
      const entry = days.get(day) ?? {
        date: day,
        articles: 0,
        snippets: 0,
        tasks: 0,
      };
      entry[key] += 1;
      days.set(day, entry);
    };
    articles.forEach((item) => bump(item.createdAt, 'articles'));
    snippets.forEach((item) => bump(item.createdAt, 'snippets'));
    tasks.forEach((item) => bump(item.completedAt, 'tasks'));

    return {
      from: toUtcDay(from),
      to: toUtcDay(now),
      total: articles.length + snippets.length + tasks.length,
      days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
    };
  }

  private async countWork(
    userId: number,
    isMe: boolean,
  ): Promise<ProfileStatsDto> {
    const publicOnly = isMe ? {} : { visibility: Visibility.PUBLIC };
    const [articles, snippets, projects] = await Promise.all([
      this.prisma.article.count({ where: { authorId: userId, ...publicOnly } }),
      this.prisma.snippet.count({
        where: { creatorId: userId, ...publicOnly },
      }),
      this.prisma.project.count({ where: { ownerId: userId, ...publicOnly } }),
    ]);
    return { articles, snippets, projects };
  }

  /**
   * Looks up pinned items owned by the user, in the order given. Items that
   * were deleted, changed owner or (for other viewers) are not public are
   * left out.
   */
  private async resolvePins(
    userId: number,
    pins: PinRefDto[],
    includeHidden: boolean,
  ): Promise<PinnedItemDto[]> {
    if (pins.length === 0) return [];
    const idsOf = (kind: PinKind) =>
      pins.filter((pin) => pin.kind === kind).map((pin) => pin.id);
    const visible = includeHidden ? {} : { visibility: Visibility.PUBLIC };

    const [articles, snippets, projects] = await Promise.all([
      this.prisma.article.findMany({
        where: {
          id: { in: idsOf(PinKind.ARTICLE) },
          authorId: userId,
          ...visible,
        },
        select: { ...ITEM_SELECT, title: true },
      }),
      this.prisma.snippet.findMany({
        where: {
          id: { in: idsOf(PinKind.SNIPPET) },
          creatorId: userId,
          ...visible,
        },
        select: { ...ITEM_SELECT, name: true },
      }),
      this.prisma.project.findMany({
        where: {
          id: { in: idsOf(PinKind.PROJECT) },
          ownerId: userId,
          ...visible,
        },
        select: { ...ITEM_SELECT, title: true },
      }),
    ]);

    const found = new Map<string, PinnedItemDto>();
    articles.forEach((item) =>
      found.set(`${PinKind.ARTICLE}:${item.id}`, {
        kind: PinKind.ARTICLE,
        ...item,
      }),
    );
    snippets.forEach(({ name, ...item }) =>
      found.set(`${PinKind.SNIPPET}:${item.id}`, {
        kind: PinKind.SNIPPET,
        title: name,
        ...item,
      }),
    );
    projects.forEach((item) =>
      found.set(`${PinKind.PROJECT}:${item.id}`, {
        kind: PinKind.PROJECT,
        ...item,
      }),
    );

    return pins
      .map((pin) => found.get(`${pin.kind}:${pin.id}`))
      .filter((item): item is PinnedItemDto => item !== undefined);
  }
}
