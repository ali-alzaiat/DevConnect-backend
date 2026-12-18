import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateTaskDto } from './create-task.dto';

const toDto = (body: Record<string, unknown>) =>
  plainToInstance(CreateTaskDto, body);

describe('CreateTaskDto', () => {
  const valid = {
    title: '  Write the release notes ',
    dueDate: '2026-12-24T00:00:00.000Z',
    status: 'TO_DO',
  };

  it('accepts a valid task and trims the title', async () => {
    const dto = toDto(valid);
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.title).toBe('Write the release notes');
    expect(dto.dueDate).toBeInstanceOf(Date);
  });

  it('rejects a blank title', async () => {
    const errors = await validate(toDto({ ...valid, title: '   ' }));
    expect(errors.map((e) => e.property)).toEqual(['title']);
  });

  it('rejects an unknown status and priority', async () => {
    const errors = await validate(
      toDto({ ...valid, status: 'LATER', priority: 'URGENT' }),
    );
    expect(errors.map((e) => e.property).sort()).toEqual([
      'priority',
      'status',
    ]);
  });

  it('rejects a missing due date', async () => {
    const errors = await validate(toDto({ ...valid, dueDate: undefined }));
    expect(errors.map((e) => e.property)).toEqual(['dueDate']);
  });
});
