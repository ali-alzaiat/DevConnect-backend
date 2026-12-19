import { Test, TestingModule } from '@nestjs/testing';
import { SeriesController } from './series.controller';
import { SeriesService } from './series.service';

describe('SeriesController', () => {
  let controller: SeriesController;
  const seriesService = {
    listMine: jest.fn(),
    getById: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    reorder: jest.fn(),
    remove: jest.fn(),
  };
  const user = { userId: 7 } as never;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SeriesController],
      providers: [{ provide: SeriesService, useValue: seriesService }],
    }).compile();
    controller = module.get(SeriesController);
  });

  it('passes the current user to each call', async () => {
    await controller.getMySeries(user);
    expect(seriesService.listMine).toHaveBeenCalledWith(7);

    await controller.createSeries({ title: 'S' }, user);
    expect(seriesService.create).toHaveBeenCalledWith({ title: 'S' }, 7);

    await controller.reorderSeries(1, { articleIds: [2, 3] }, user);
    expect(seriesService.reorder).toHaveBeenCalledWith(1, [2, 3], 7);

    await controller.deleteSeries(1, user);
    expect(seriesService.remove).toHaveBeenCalledWith(1, 7);
  });
});
