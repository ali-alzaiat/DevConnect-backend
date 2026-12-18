import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsNumber, IsString } from 'class-validator';

/** Someone who can be assigned tasks in a project */
export class ProjectMemberDto {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsString()
  @ApiProperty()
  name: string;

  @IsIn(['OWNER', 'EDIT', 'SHARE', 'VIEW'])
  @ApiProperty({ enum: ['OWNER', 'EDIT', 'SHARE', 'VIEW'] })
  role: 'OWNER' | 'EDIT' | 'SHARE' | 'VIEW';
}
