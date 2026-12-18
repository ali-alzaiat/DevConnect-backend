import { ApiProperty } from '@nestjs/swagger';

export class UserResponseDTO {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;

  @ApiProperty()
  email: string;

  @ApiProperty()
  role: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Profile picture URL, imported from GitHub',
  })
  avatarUrl: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Linked GitHub username, for the profile link',
  })
  githubUsername: string | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  preferences: {
    theme: string;
    language: string;
  } | null;
}
