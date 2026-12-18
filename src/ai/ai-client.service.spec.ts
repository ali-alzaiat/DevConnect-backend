import { ConfigService } from '@nestjs/config';
import {
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AiClientService, DEFAULT_AI_MODEL } from './ai-client.service';

const create = jest.fn();
jest.mock('@anthropic-ai/sdk', () => {
  class APIError extends Error {
    status = 500;
  }
  class RateLimitError extends APIError {}
  const Anthropic = jest.fn(() => ({ beta: { messages: { create } } }));
  return {
    __esModule: true,
    default: Object.assign(Anthropic, { APIError, RateLimitError }),
  };
});

describe('AiClientService', () => {
  const make = (values: Record<string, unknown>) =>
    new AiClientService(new ConfigService(values));

  beforeEach(() => create.mockReset());

  it('is off without an API key', async () => {
    const client = make({});
    expect(client.enabled).toBe(false);
    await expect(client.complete({ system: 's', prompt: 'p' })).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('sends a low-effort request with fallbacks and returns the text', async () => {
    create.mockResolvedValue({
      stop_reason: 'end_turn',
      content: [
        { type: 'thinking', thinking: '' },
        { type: 'text', text: ' Hello ' },
      ],
    });
    const client = make({ ANTHROPIC_API_KEY: 'k' });

    await expect(
      client.complete({ system: 's', prompt: 'p', schema: { type: 'object' } }),
    ).resolves.toBe('Hello');
    expect(client.model).toBe(DEFAULT_AI_MODEL);
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        model: DEFAULT_AI_MODEL,
        fallbacks: 'default',
        output_config: {
          effort: 'low',
          format: { type: 'json_schema', schema: { type: 'object' } },
        },
      }),
    );
  });

  it('uses AI_MODEL when set', () => {
    expect(make({ ANTHROPIC_API_KEY: 'k', AI_MODEL: 'other' }).model).toBe(
      'other',
    );
  });

  it('turns a refusal into 422', async () => {
    create.mockResolvedValue({ stop_reason: 'refusal', content: [] });
    await expect(
      make({ ANTHROPIC_API_KEY: 'k' }).complete({ system: 's', prompt: 'p' }),
    ).rejects.toThrow(UnprocessableEntityException);
  });
});
