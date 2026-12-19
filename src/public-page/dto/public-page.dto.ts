import { ApiProperty } from '@nestjs/swagger';
import { TaskStatus } from '@prisma/client';
import {
  IsArray,
  IsDate,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

/** The person shown as the author on a public page. Never includes an email. */
export class PublicPersonDto {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsString()
  @ApiProperty()
  name: string;
}

export class PublicArticleDto {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsString()
  @ApiProperty()
  title: string;

  @IsString()
  @IsOptional()
  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @IsString()
  @ApiProperty({ description: 'Markdown body' })
  content: string;

  @ValidateNested()
  @Type(() => PublicPersonDto)
  @IsOptional()
  @ApiProperty({ type: PublicPersonDto, nullable: true })
  author: PublicPersonDto | null;

  @IsDate()
  @ApiProperty()
  createdAt: Date;

  @IsDate()
  @ApiProperty()
  updatedAt: Date;
}

export class PublicSnippetDto {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsString()
  @ApiProperty()
  name: string;

  @IsString()
  @IsOptional()
  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @IsString()
  @ApiProperty()
  code: string;

  @IsArray()
  @IsString({ each: true })
  @ApiProperty({ type: [String] })
  tags: string[];

  @ValidateNested()
  @Type(() => PublicPersonDto)
  @IsOptional()
  @ApiProperty({ type: PublicPersonDto, nullable: true })
  creator: PublicPersonDto | null;

  @IsDate()
  @ApiProperty()
  createdAt: Date;

  @IsDate()
  @ApiProperty()
  updatedAt: Date;
}

export class PublicTaskCountDto {
  @IsEnum(TaskStatus)
  @ApiProperty({ enum: TaskStatus, enumName: 'TaskStatus' })
  status: TaskStatus;

  @IsNumber()
  @ApiProperty()
  count: number;
}

export class PublicProjectDto {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsString()
  @ApiProperty()
  title: string;

  @IsString()
  @IsOptional()
  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ValidateNested()
  @Type(() => PublicPersonDto)
  @IsOptional()
  @ApiProperty({ type: PublicPersonDto, nullable: true })
  owner: PublicPersonDto | null;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PublicTaskCountDto)
  @ApiProperty({
    type: [PublicTaskCountDto],
    description: 'How many tasks the board has in each column',
  })
  taskCounts: PublicTaskCountDto[];

  @IsDate()
  @ApiProperty()
  createdAt: Date;

  @IsDate()
  @ApiProperty()
  updatedAt: Date;
}

/** A link to one public item, used in profile lists */
export class PublicItemLinkDto {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsString()
  @ApiProperty()
  title: string;

  @IsDate()
  @ApiProperty()
  updatedAt: Date;
}

export class PublicProfileDto {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsString()
  @ApiProperty()
  name: string;

  @IsDate()
  @ApiProperty()
  createdAt: Date;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PublicItemLinkDto)
  @ApiProperty({ type: [PublicItemLinkDto] })
  articles: PublicItemLinkDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PublicItemLinkDto)
  @ApiProperty({ type: [PublicItemLinkDto] })
  snippets: PublicItemLinkDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PublicItemLinkDto)
  @ApiProperty({ type: [PublicItemLinkDto] })
  projects: PublicItemLinkDto[];
}

export class SitemapEntryDto {
  @IsString()
  @ApiProperty({ example: '/articles/42', description: 'Path on the web app' })
  path: string;

  @IsDate()
  @ApiProperty()
  lastModified: Date;
}

export class SitemapDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SitemapEntryDto)
  @ApiProperty({ type: [SitemapEntryDto] })
  entries: SitemapEntryDto[];
}
