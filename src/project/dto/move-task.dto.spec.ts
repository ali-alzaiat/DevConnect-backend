import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { MoveTaskDto } from './move-task.dto';

const errorsFor = async (body: object) =>
  (await validate(plainToInstance(MoveTaskDto, body))).map((e) => e.property);

describe('MoveTaskDto', () => {
  it('accepts a column id', async () => {
    expect(await errorsFor({ columnId: 4, index: 0 })).toEqual([]);
  });

  it('accepts a status for older clients', async () => {
    expect(await errorsFor({ status: 'DONE', index: 0 })).toEqual([]);
  });

  it('needs a column id or a status', async () => {
    expect(await errorsFor({ index: 0 })).toEqual(
      expect.arrayContaining(['columnId', 'status']),
    );
  });

  it('rejects a bad status when no column is given', async () => {
    expect(await errorsFor({ status: 'LATER', index: 0 })).toEqual(['status']);
  });
});
