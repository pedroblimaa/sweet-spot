import { ConfigService } from '@nestjs/config';
import { createClient, type Client } from '@libsql/client/web';
import type { Env } from '../config/env.js';

export const TURSO_CLIENT = Symbol('TURSO_CLIENT');
export type SqlClient = Pick<Client, 'execute' | 'batch'>;

export const tursoProvider = {
  provide: TURSO_CLIENT,
  inject: [ConfigService],
  useFactory(config: ConfigService<Env, true>): SqlClient | null {
    const url = config.get('TURSO_DATABASE_URL');
    const authToken = config.get('TURSO_AUTH_TOKEN');
    if (!url || !authToken) return null;
    if (!/^(libsql|https):\/\//.test(url))
      throw new Error('TURSO_DATABASE_URL must use libsql:// or https://');
    return createClient({ url, authToken });
  },
};
