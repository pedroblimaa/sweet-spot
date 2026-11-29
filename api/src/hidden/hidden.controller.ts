import { Body, Controller, Delete, Get, HttpCode, Param, Put } from '@nestjs/common';
import { z } from 'zod';
import type { HiddenGame } from '../deals/deal.contract.js';
import { HiddenGamesRepository } from './hidden-games.repository.js';

const gameId = z.string().regex(/^(steam|cs):\d{1,12}$/, 'game id such as steam:620');
const hideBody = z.object({ title: z.string().trim().min(1).max(200) });

@Controller('hidden')
export class HiddenController {
  constructor(private readonly hidden: HiddenGamesRepository) {}

  @Get()
  list(): Promise<HiddenGame[]> {
    return this.hidden.list();
  }

  @Put(':id')
  hide(@Param('id', { schema: gameId }) id: string, @Body({ schema: hideBody }) body: z.infer<typeof hideBody>): Promise<HiddenGame> {
    return this.hidden.hide(id, body.title);
  }

  @Delete(':id')
  @HttpCode(204)
  unhide(@Param('id', { schema: gameId }) id: string): Promise<void> {
    return this.hidden.unhide(id);
  }
}
