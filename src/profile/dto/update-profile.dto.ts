import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { MAX_SKILLS, MAX_SKILL_LENGTH } from '../profile.utils';

/** Turns blank strings into null so a cleared field is saved as empty */
const blankToNull = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

const URL_OPTIONS = {
  protocols: ['http', 'https'],
  require_protocol: true,
};

/**
 * Fields a person edits on their own profile. Every field is optional; send
 * null or an empty string to clear one.
 */
export class UpdateProfileDto {
  @ApiProperty({
    required: false,
    nullable: true,
    type: String,
    maxLength: 500,
    description: 'A short introduction, plain text',
  })
  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500)
  bio?: string | null;

  @ApiProperty({
    required: false,
    nullable: true,
    type: String,
    maxLength: 100,
    example: 'Cairo, Egypt',
  })
  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(100)
  location?: string | null;

  @ApiProperty({
    required: false,
    nullable: true,
    type: String,
    maxLength: 300,
    example: 'https://example.dev',
  })
  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf((_, value) => value !== null)
  @IsUrl(URL_OPTIONS, { message: 'websiteUrl must be a full web address' })
  @MaxLength(300)
  websiteUrl?: string | null;

  @ApiProperty({
    required: false,
    nullable: true,
    type: String,
    maxLength: 300,
    example: 'https://github.com/octocat',
  })
  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf((_, value) => value !== null)
  @IsUrl(URL_OPTIONS)
  @Matches(/^https?:\/\/(www\.)?github\.com\/[^/?#]+\/?$/i, {
    message: 'githubUrl must be a github.com profile address',
  })
  @MaxLength(300)
  githubUrl?: string | null;

  @ApiProperty({
    required: false,
    nullable: true,
    type: String,
    maxLength: 300,
    example: 'https://www.linkedin.com/in/someone',
  })
  @IsOptional()
  @Transform(blankToNull)
  @ValidateIf((_, value) => value !== null)
  @IsUrl(URL_OPTIONS)
  @Matches(/^https?:\/\/([a-z]{2,3}\.)?linkedin\.com\/(in|company)\/[^?#]+$/i, {
    message: 'linkedinUrl must be a linkedin.com profile address',
  })
  @MaxLength(300)
  linkedinUrl?: string | null;

  @ApiProperty({
    required: false,
    type: [String],
    maxItems: MAX_SKILLS,
    example: ['TypeScript', 'NestJS', 'React'],
    description: `Up to ${MAX_SKILLS} skills; duplicates are dropped`,
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SKILLS)
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(MAX_SKILL_LENGTH, { each: true })
  skills?: string[];
}
