import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { envSchema } from './config/env.js';
import { DealsController } from './deals/deals.controller.js';
import { DealsService } from './deals/deals.service.js';
import { HiddenController } from './hidden/hidden.controller.js';
import { HiddenGamesRepository } from './hidden/hidden-games.repository.js';
import { CheapsharkClient } from './sources/cheapshark/cheapshark.client.js';
import { ExchangeRateClient } from './sources/exchange/exchange-rate.client.js';
import { GgDealsClient } from './sources/ggdeals/ggdeals.client.js';
import { ItadClient } from './sources/itad/itad.client.js';
import { SteamStoreClient } from './sources/steam/steam-store.client.js';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true, validate: (raw) => envSchema.parse(raw) })],
  controllers: [DealsController, HiddenController],
  providers: [
    DealsService,
    HiddenGamesRepository,
    CheapsharkClient,
    SteamStoreClient,
    ItadClient,
    GgDealsClient,
    ExchangeRateClient,
  ],
})
export class AppModule {}
