import { ApiProperty } from '@nestjs/swagger';

export class RepositoryCommitDto {
  @ApiProperty({ description: 'Short commit hash', example: 'a1b2c3d' })
  sha: string;

  @ApiProperty({ description: 'First line of the commit message' })
  message: string;

  @ApiProperty({ type: String, format: 'date-time' })
  date: string;

  @ApiProperty({ type: String, nullable: true, required: false })
  author: string | null;

  @ApiProperty({ description: 'Link to the commit on GitHub' })
  url: string;
}

export const REPOSITORY_STATUSES = ['ok', 'not_found', 'unavailable'] as const;
export type RepositoryStatus = (typeof REPOSITORY_STATUSES)[number];

export class ProjectRepositoryDto {
  @ApiProperty({
    enum: REPOSITORY_STATUSES,
    description:
      'ok: details below are filled in. not_found: GitHub has no public repository at this address (it may be private, renamed or deleted). unavailable: GitHub could not be reached or rate limited the server; try again later.',
  })
  status: RepositoryStatus;

  @ApiProperty({ example: 'https://github.com/nestjs/nest' })
  repoUrl: string;

  @ApiProperty({ example: 'nestjs/nest' })
  fullName: string;

  @ApiProperty({ type: String, nullable: true, required: false })
  description?: string | null;

  @ApiProperty({ required: false })
  stars?: number;

  @ApiProperty({ required: false })
  forks?: number;

  @ApiProperty({ required: false })
  openIssues?: number;

  @ApiProperty({
    type: String,
    nullable: true,
    required: false,
    description: 'Main language as GitHub detects it',
  })
  language?: string | null;

  @ApiProperty({ required: false })
  defaultBranch?: string;

  @ApiProperty({ required: false })
  archived?: boolean;

  @ApiProperty({
    type: RepositoryCommitDto,
    nullable: true,
    required: false,
    description: 'Latest commit on the default branch; null for an empty repo',
  })
  lastCommit?: RepositoryCommitDto | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'When DevConnect last read this from GitHub',
  })
  fetchedAt: string;
}
