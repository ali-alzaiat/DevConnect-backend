import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Sends transactional emails.
 *
 * No email provider is wired up yet, so in development the reset link is
 * written to the console log so the flow can be tested end to end. In
 * production nothing is logged (reset links are credentials) and a warning is
 * emitted instead; plug a real provider into `send` before going live.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly configService: ConfigService) {}

  async sendPasswordResetEmail(to: string, resetUrl: string): Promise<void> {
    await this.send(
      to,
      'Reset your DevConnect password',
      `Use this link to choose a new password. It expires in 1 hour.\n\n${resetUrl}\n\nIf you did not ask for this, you can ignore this email.`,
    );
  }

  private send(to: string, subject: string, body: string): Promise<void> {
    if (this.configService.get<string>('NODE_ENV') === 'production') {
      this.logger.warn(
        `No email provider configured; "${subject}" was not sent`,
      );
      return Promise.resolve();
    }
    this.logger.log(`[dev mail] To: ${to}\nSubject: ${subject}\n\n${body}`);
    return Promise.resolve();
  }
}
