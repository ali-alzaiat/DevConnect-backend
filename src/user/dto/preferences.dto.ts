import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';

/** Themes the frontend understands. "system" follows the device's setting. */
export const THEMES = ['light', 'dark', 'system'] as const;
export type Theme = (typeof THEMES)[number];

/** A user's saved preferences, shared by every device they sign in on. */
export class PreferencesResponseDto {
  @ApiProperty({ enum: THEMES, example: 'system' })
  theme: string;

  @ApiProperty({ example: 'en' })
  language: string;
}

/** Fields to change in the signed-in user's preferences. Omitted fields keep their value. */
export class UpdatePreferencesDto {
  @ApiPropertyOptional({ enum: THEMES, example: 'dark' })
  @IsOptional()
  @IsIn(THEMES)
  theme?: Theme;

  @ApiPropertyOptional({ example: 'en' })
  @IsOptional()
  @IsString()
  @Length(2, 10)
  language?: string;
}
