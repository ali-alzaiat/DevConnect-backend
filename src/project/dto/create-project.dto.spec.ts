import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateProjectDto } from './create-project.dto';
import { UpdateProjectDto } from './update-project.dto';

const build = (repoUrl: unknown) =>
  plainToInstance(CreateProjectDto, { title: 'API', repoUrl });

describe('CreateProjectDto.repoUrl', () => {
  it('stores pasted addresses in one canonical form', async () => {
    const dto = build('github.com/nestjs/nest.git');
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.repoUrl).toBe('https://github.com/nestjs/nest');
  });

  it('turns an empty string into null so a repo can be unlinked', async () => {
    const dto = plainToInstance(UpdateProjectDto, { repoUrl: '  ' });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.repoUrl).toBeNull();
  });

  it('rejects addresses that are not GitHub repositories', async () => {
    const errors = await validate(build('https://gitlab.com/a/b'));
    expect(errors[0].constraints?.matches).toContain('GitHub repository');
  });

  it('is optional', async () => {
    expect(
      await validate(plainToInstance(CreateProjectDto, { title: 'API' })),
    ).toHaveLength(0);
  });
});
