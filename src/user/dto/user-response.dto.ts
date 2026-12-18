import { ApiProperty } from '@nestjs/swagger';
import { PreferencesResponseDto } from './preferences.dto';

export class UserResponseDTO {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiProperty()
  email: string;

  @ApiProperty()
  role: string;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty({ type: PreferencesResponseDto, nullable: true })
  preferences: PreferencesResponseDto | null;
}
