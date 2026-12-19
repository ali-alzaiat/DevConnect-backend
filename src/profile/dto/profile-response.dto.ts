import { ApiProperty } from '@nestjs/swagger';
import { PinKind, Visibility } from '@prisma/client';

export class ProfileStatsDto {
  @ApiProperty({ description: 'Articles the viewer can see in lists' })
  articles: number;

  @ApiProperty()
  snippets: number;

  @ApiProperty()
  projects: number;
}

export class PinnedItemDto {
  @ApiProperty({ enum: PinKind, enumName: 'PinKind' })
  kind: PinKind;

  @ApiProperty()
  id: number;

  @ApiProperty()
  title: string;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ enum: Visibility, enumName: 'Visibility' })
  visibility: Visibility;

  @ApiProperty()
  updatedAt: Date;
}

export class ProfileResponseDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Profile picture address. Uploaded pictures are a path on this API (starting with /v1/), so prefix the API address.',
  })
  avatarUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  bio: string | null;

  @ApiProperty({ type: String, nullable: true })
  location: string | null;

  @ApiProperty({ type: String, nullable: true })
  websiteUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  githubUrl: string | null;

  @ApiProperty({ type: String, nullable: true })
  linkedinUrl: string | null;

  @ApiProperty({ type: [String] })
  skills: string[];

  @ApiProperty()
  createdAt: Date;

  @ApiProperty({ description: 'True when the viewer is this person' })
  isMe: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Only filled in on your own profile',
  })
  email: string | null;

  @ApiProperty({ type: ProfileStatsDto })
  stats: ProfileStatsDto;

  @ApiProperty({
    type: [PinnedItemDto],
    description: 'Pinned items the viewer may see, in the chosen order',
  })
  pins: PinnedItemDto[];
}
