import { Test, TestingModule } from '@nestjs/testing';
import { BoardColumnController } from './board-column.controller';
import { BoardService } from './board.service';
import { UserEntity } from 'src/user/entities/user.entity';

describe('BoardColumnController', () => {
  let controller: BoardColumnController;
  const user = { userId: 5 } as UserEntity;
  const mockService = {
    createColumn: jest.fn(),
    updateColumn: jest.fn(),
    reorderColumns: jest.fn(),
    deleteColumn: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [BoardColumnController],
      providers: [{ provide: BoardService, useValue: mockService }],
    }).compile();
    controller = module.get(BoardColumnController);
  });

  it('passes column changes and the current user to the service', async () => {
    await controller.createColumn(3, { name: 'Review' }, user);
    expect(mockService.createColumn).toHaveBeenCalledWith(
      3,
      { name: 'Review' },
      5,
    );
    await controller.updateColumn(3, 9, { name: 'QA' }, user);
    expect(mockService.updateColumn).toHaveBeenCalledWith(
      3,
      9,
      { name: 'QA' },
      5,
    );
    await controller.reorderColumns(3, { columnIds: [2, 1] }, user);
    expect(mockService.reorderColumns).toHaveBeenCalledWith(
      3,
      { columnIds: [2, 1] },
      5,
    );
    await controller.deleteColumn(3, 9, { moveTasksTo: 2 }, user);
    expect(mockService.deleteColumn).toHaveBeenCalledWith(3, 9, 2, 5);
  });
});
