import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdatePreferencesDto } from './preferences.dto';

const errorsFor = (body: object) =>
  validate(plainToInstance(UpdatePreferencesDto, body));

describe('UpdatePreferencesDto', () => {
  it.each(['light', 'dark', 'system'])(
    'accepts the %s theme',
    async (theme) => {
      expect(await errorsFor({ theme })).toHaveLength(0);
    },
  );

  it('rejects an unknown theme', async () => {
    const errors = await errorsFor({ theme: 'purple' });
    expect(errors[0].property).toBe('theme');
  });

  it('accepts an empty body', async () => {
    expect(await errorsFor({})).toHaveLength(0);
  });
});
