import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsArray, IsOptional, IsString, Matches } from 'class-validator';
import { Task } from '../entities/task.entity';
import {
  GITHUB_REPO_URL_PATTERN,
  toCanonicalGithubRepoUrl,
} from '../github/github-repo-url';

export class CreateProjectDto {
  @IsString()
  @ApiProperty()
  title: string;

  @IsString()
  @ApiProperty({ type: String, required: false })
  @IsOptional()
  description?: string;

  @ApiProperty({
    type: String,
    nullable: true,
    required: false,
    description:
      'GitHub repository to link, such as https://github.com/owner/repo or owner/repo. Stored as https://github.com/owner/repo. Send null or an empty string to unlink.',
    example: 'https://github.com/nestjs/nest',
  })
  @IsOptional()
  // Accept what people paste (owner/repo, .git clone URLs, links inside the
  // repo) and store one canonical address; anything else fails @Matches
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    if (value.trim() === '') return null;
    return toCanonicalGithubRepoUrl(value) ?? value;
  })
  @IsString()
  @Matches(GITHUB_REPO_URL_PATTERN, {
    message:
      'repoUrl must be a GitHub repository address, like https://github.com/owner/repo',
  })
  repoUrl?: string | null;

  @IsArray()
  @ApiProperty({ type: [Task], required: false })
  @IsOptional()
  tasks?: Task[];
}
