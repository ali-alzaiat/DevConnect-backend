import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsDate, IsNumber, IsString } from 'class-validator';

/** A person's public profile: no email or role, safe for any signed-in user */
export class UserProfileDto {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsString()
  @ApiProperty()
  name: string;

  @IsDate()
  @ApiProperty()
  createdAt: Date;

  @IsNumber()
  @ApiProperty({ description: 'People who follow this user' })
  followerCount: number;

  @IsNumber()
  @ApiProperty({ description: 'People this user follows' })
  followingCount: number;

  @IsNumber()
  @ApiProperty({ description: 'Tags this user follows' })
  followedTagCount: number;

  @IsBoolean()
  @ApiProperty({ description: 'Whether the signed-in user follows them' })
  isFollowing: boolean;

  @IsBoolean()
  @ApiProperty({ description: 'Whether this is the signed-in user' })
  isMe: boolean;
}

/** A row in a followers or following list */
export class FollowPersonDto {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsString()
  @ApiProperty()
  name: string;

  @IsDate()
  @ApiProperty({ description: 'When this follow started' })
  followedAt: Date;

  @IsBoolean()
  @ApiProperty({ description: 'Whether the signed-in user follows them' })
  isFollowing: boolean;

  @IsBoolean()
  @ApiProperty({ description: 'Whether this is the signed-in user' })
  isMe: boolean;
}

/** Follow state after a follow or unfollow, for updating buttons and counts */
export class FollowStateDto {
  @IsBoolean()
  @ApiProperty()
  isFollowing: boolean;

  @IsNumber()
  @ApiProperty()
  followerCount: number;
}

/** A tag page header */
export class TagDetailDto {
  @IsString()
  @ApiProperty({ example: 'react' })
  name: string;

  @IsNumber()
  @ApiProperty()
  followerCount: number;

  @IsNumber()
  @ApiProperty({
    description: 'Articles with this tag the signed-in user can see',
  })
  articleCount: number;

  @IsNumber()
  @ApiProperty({
    description: 'Snippets with this tag the signed-in user can see',
  })
  snippetCount: number;

  @IsBoolean()
  @ApiProperty({ description: 'Whether the signed-in user follows this tag' })
  isFollowing: boolean;
}

/** A tag someone follows */
export class FollowedTagDto {
  @IsString()
  @ApiProperty({ example: 'react' })
  name: string;

  @IsNumber()
  @ApiProperty()
  followerCount: number;

  @IsBoolean()
  @ApiProperty({ description: 'Whether the signed-in user follows this tag' })
  isFollowing: boolean;
}
