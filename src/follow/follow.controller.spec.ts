import { Test, TestingModule } from '@nestjs/testing';
import { FollowController } from './follow.controller';
import { FollowService } from './follow.service';
import { UserEntity } from 'src/user/entities/user.entity';

describe('FollowController', () => {
  let controller: FollowController;
  const service = {
    getProfile: jest.fn(),
    followUser: jest.fn(),
    unfollowUser: jest.fn(),
    getFollowers: jest.fn(),
    getFollowing: jest.fn(),
    getFollowedTags: jest.fn(),
    getTag: jest.fn(),
    followTag: jest.fn(),
    unfollowTag: jest.fn(),
  };
  const me = { userId: 1, email: 'me@example.com' } as UserEntity;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [FollowController],
      providers: [{ provide: FollowService, useValue: service }],
    }).compile();
    controller = module.get(FollowController);
  });

  afterEach(() => jest.clearAllMocks());

  it('passes the signed-in user to every call', async () => {
    await controller.getUserProfile(2, me);
    await controller.followUser(2, me);
    await controller.unfollowUser(2, me);
    await controller.getFollowers(2, me, 1, 20);
    await controller.getFollowing(2, me, 3, 10);
    await controller.getFollowedTags(2, me);
    await controller.getTag('go', me);
    await controller.followTag('go', me);
    await controller.unfollowTag('go', me);

    expect(service.getProfile).toHaveBeenCalledWith(2, 1);
    expect(service.followUser).toHaveBeenCalledWith(2, 1);
    expect(service.unfollowUser).toHaveBeenCalledWith(2, 1);
    expect(service.getFollowers).toHaveBeenCalledWith(2, 1, 1, 20);
    expect(service.getFollowing).toHaveBeenCalledWith(2, 1, 3, 10);
    expect(service.getFollowedTags).toHaveBeenCalledWith(2, 1);
    expect(service.getTag).toHaveBeenCalledWith('go', 1);
    expect(service.followTag).toHaveBeenCalledWith('go', 1);
    expect(service.unfollowTag).toHaveBeenCalledWith('go', 1);
  });
});
