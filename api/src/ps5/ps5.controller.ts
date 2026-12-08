import {
  Controller,
  Get,
  Headers,
  Inject,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';
import type { Env } from '../config/env.js';
import { Ps5SyncService } from './ps5-sync.service.js';
import type { Ps5Job } from './ps5.types.js';

/** The job routes start minutes of scraping; a short secret is refused rather than trusted. */
export const MIN_CRON_SECRET_LENGTH = 32;

@Controller('jobs/ps5')
export class Ps5Controller {
  private readonly logger = new Logger(Ps5Controller.name);

  constructor(
    @Inject(Ps5SyncService) private readonly sync: Ps5SyncService,
    @Inject(ConfigService) private readonly config: ConfigService<Env, true>,
  ) {}

  @Get('prices')
  prices(@Headers('authorization') authorization: string | undefined) {
    this.authorize(authorization);
    return this.run('prices');
  }

  @Get('metadata')
  metadata(@Headers('authorization') authorization: string | undefined) {
    this.authorize(authorization);
    return this.run('metadata');
  }

  private async run(job: Ps5Job): Promise<Response> {
    const result = await this.sync.run(job);
    return Response.json(result, {
      headers: {
        'Cache-Control': 'no-store',
        'Vercel-CDN-Cache-Control': 'no-store',
      },
    });
  }

  private authorize(header: string | undefined): void {
    const secret = this.config.get('CRON_SECRET') ?? '';
    if (secret.length < MIN_CRON_SECRET_LENGTH) {
      this.logger.warn(
        `CRON_SECRET must have at least ${MIN_CRON_SECRET_LENGTH} characters; job refused`,
      );
      throw new UnauthorizedException();
    }
    if (!sameText(header ?? '', `Bearer ${secret}`))
      throw new UnauthorizedException();
  }
}

/** Constant-time comparison, so the secret can't be guessed from response timing. */
function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
