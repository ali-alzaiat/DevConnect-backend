import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import CreateSnippetDTO from './create-snippet.dto';

const build = (language?: unknown) =>
  plainToInstance(CreateSnippetDTO, {
    name: 'n',
    code: 'c',
    tags: [],
    ...(language === undefined ? {} : { language }),
  });

describe('CreateSnippetDTO language', () => {
  it('accepts a listed language', async () => {
    expect(await validate(build('typescript'))).toHaveLength(0);
  });

  it('accepts no language', async () => {
    expect(await validate(build())).toHaveLength(0);
    expect(await validate(build(null))).toHaveLength(0);
  });

  it('rejects a language that is not listed', async () => {
    const errors = await validate(build('brainfuck'));
    expect(errors[0]?.property).toBe('language');
  });
});
