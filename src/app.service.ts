import { Injectable } from '@nestjs/common';
import { HealthResponseDto } from './dto/health-response.dto';

@Injectable()
export class AppService {
  /**
   * Returns the application health status.
   */
  getHealth(): HealthResponseDto {
    return { status: 'ok' };
  }
}
