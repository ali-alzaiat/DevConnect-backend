import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export class HealthResponseDto {
  @ApiProperty({ example: 'ok', description: 'Application health status' })
  @IsIn(['ok'])
  status: 'ok';
}
