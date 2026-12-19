import { ApiProperty } from '@nestjs/swagger';
import { IsOptional } from 'class-validator';

/** Swagger shape of the multipart upload; the file itself is read by multer */
export class AvatarUploadDto {
  @ApiProperty({ type: 'string', format: 'binary' })
  @IsOptional()
  file: unknown;
}

export class AvatarResponseDto {
  @ApiProperty({
    example: '/v1/user/7/avatar?v=1766102400000',
    description: 'Path of the new picture on this API',
  })
  avatarUrl: string;
}
