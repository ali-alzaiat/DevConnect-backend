import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsNumber } from 'class-validator';

export class AiUsageDto {
  @IsBoolean()
  @ApiProperty({ description: 'False when the server has no AI key set' })
  enabled: boolean;

  @IsNumber()
  @ApiProperty()
  dailyLimit: number;

  @IsNumber()
  @ApiProperty()
  usedToday: number;
}
