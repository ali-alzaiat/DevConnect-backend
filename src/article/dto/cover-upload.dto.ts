import { ApiProperty } from '@nestjs/swagger';
import { IsOptional } from 'class-validator';

/** Swagger shape of the multipart upload; the file itself is read by multer */
export class CoverUploadDto {
  @ApiProperty({ type: 'string', format: 'binary' })
  @IsOptional()
  file: unknown;
}
