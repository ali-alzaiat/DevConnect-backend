import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';

export const DEFAULT_AI_MODEL = 'claude-opus-5-5';

export interface AiRequest {
  system: string;
  prompt: string;
  /** JSON schema the reply must follow; omit for a Markdown reply. */
  schema?: Record<string, unknown>;
}

/**
 * Thin wrapper around the Anthropic SDK. All AI calls go through here, so the
 * provider, model and request settings live in one place and tests can mock it.
 *
 * Configured with ANTHROPIC_API_KEY (required to turn the features on) and
 * AI_MODEL (optional, defaults to Claude Opus 5.5).
 */
@Injectable()
export class AiClientService {
  private readonly logger = new Logger(AiClientService.name);
  private readonly client?: Anthropic;
  readonly model: string;

  constructor(configService: ConfigService) {
    const apiKey = configService.get<string>('ANTHROPIC_API_KEY');
    this.model = configService.get<string>('AI_MODEL') || DEFAULT_AI_MODEL;
    if (apiKey) {
      this.client = new Anthropic({ apiKey, timeout: 60_000, maxRetries: 2 });
    } else {
      this.logger.warn('ANTHROPIC_API_KEY is not set; AI helpers are off');
    }
  }

  get enabled(): boolean {
    return this.client != null;
  }

  /** Returns the model's text reply (Markdown, or JSON when a schema is set). */
  async complete({ system, prompt, schema }: AiRequest): Promise<string> {
    if (!this.client) {
      throw new ServiceUnavailableException('AI features are not configured');
    }

    let response: Anthropic.Beta.BetaMessage;
    try {
      response = await this.client.beta.messages.create({
        model: this.model,
        max_tokens: 16000,
        // If the main model declines, the API retries on a fallback model
        // chosen by the refusal category, inside the same call.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: {
          // Short, routine tasks: low effort keeps cost and latency down.
          effort: 'low',
          ...(schema ? { format: { type: 'json_schema', schema } } : {}),
        },
        system,
        messages: [{ role: 'user', content: prompt }],
      });
    } catch (error) {
      if (error instanceof Anthropic.RateLimitError) {
        this.logger.warn('AI provider rate limit reached');
        throw new ServiceUnavailableException(
          'The AI service is busy, please try again in a minute',
        );
      }
      if (error instanceof Anthropic.APIError) {
        this.logger.error(
          `AI provider error ${error.status}: ${error.message}`,
        );
        throw new ServiceUnavailableException('The AI service failed');
      }
      throw error;
    }

    if (response.stop_reason === 'refusal') {
      throw new UnprocessableEntityException(
        'The AI declined to help with this content',
      );
    }

    const text = response.content
      .map((block) => (block.type === 'text' ? block.text : ''))
      .join('')
      .trim();
    if (!text) throw new ServiceUnavailableException('The AI returned nothing');
    return text;
  }
}
