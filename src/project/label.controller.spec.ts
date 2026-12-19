import { Test, TestingModule } from '@nestjs/testing';
import { LabelController } from './label.controller';
import { BoardService } from './board.service';
import { UserEntity } from 'src/user/entities/user.entity';

describe('LabelController', () => {
  let controller: LabelController;
  const user = { userId: 5 } as UserEntity;
  const mockService = {
    createLabel: jest.fn(),
    updateLabel: jest.fn(),
    deleteLabel: jest.fn(),
    setTaskLabels: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [LabelController],
      providers: [{ provide: BoardService, useValue: mockService }],
    }).compile();
    controller = module.get(LabelController);
  });

  it('passes label changes and the current user to the service', async () => {
    const label = { name: 'bug', color: 'red' };
    await controller.createLabel(3, label, user);
    expect(mockService.createLabel).toHaveBeenCalledWith(3, label, 5);
    await controller.updateLabel(3, 4, { color: 'blue' }, user);
    expect(mockService.updateLabel).toHaveBeenCalledWith(
      3,
      4,
      { color: 'blue' },
      5,
    );
    await controller.deleteLabel(3, 4, user);
    expect(mockService.deleteLabel).toHaveBeenCalledWith(3, 4, 5);
    await controller.setTaskLabels(3, 8, { labelIds: [4] }, user);
    expect(mockService.setTaskLabels).toHaveBeenCalledWith(3, 8, [4], 5);
  });
});
