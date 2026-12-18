import { Test, TestingModule } from '@nestjs/testing';
import { TaskMoveController } from './task-move.controller';
import { TaskMoveService } from './task-move.service';
import { TaskStatusEnum } from './entities/task.entity';
import { UserEntity } from 'src/user/entities/user.entity';

describe('TaskMoveController', () => {
  let controller: TaskMoveController;
  const mockService = { moveTask: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [TaskMoveController],
      providers: [{ provide: TaskMoveService, useValue: mockService }],
    }).compile();
    controller = module.get(TaskMoveController);
  });

  it('passes the move and the current user to the service', async () => {
    mockService.moveTask.mockResolvedValue([]);
    const body = { status: TaskStatusEnum.DONE, index: 2 };
    await controller.moveTask(3, 7, body, { userId: 5 } as UserEntity);
    expect(mockService.moveTask).toHaveBeenCalledWith(3, 7, body, 5);
  });
});
