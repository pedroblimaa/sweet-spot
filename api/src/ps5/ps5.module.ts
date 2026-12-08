import { Module } from '@nestjs/common';
import { tursoProvider } from '../persistence/turso.provider.js';
import { Ps5Repository } from './persistence/ps5.repository.js';
import { PlaystationClient } from '../sources/playstation/playstation.client.js';
import { MetacriticClient } from '../sources/metacritic/metacritic.client.js';
import { PspricesClient } from '../sources/psprices/psprices.client.js';
import { Ps5Controller } from './ps5.controller.js';
import { Ps5DealsService } from './ps5-deals.service.js';
import { Ps5SyncService } from './ps5-sync.service.js';

@Module({
  controllers: [Ps5Controller],
  providers: [
    tursoProvider,
    Ps5Repository,
    PlaystationClient,
    MetacriticClient,
    PspricesClient,
    Ps5DealsService,
    Ps5SyncService,
  ],
  exports: [Ps5DealsService],
})
export class Ps5Module {}
