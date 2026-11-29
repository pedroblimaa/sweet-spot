import { Injectable } from '@nestjs/common';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import type { HiddenGame } from '../deals/deal.contract.js';

/** Games the user marked "não me interessa", kept in a small JSON file. */
@Injectable()
export class HiddenGamesRepository {
  private readonly filePath: string;
  private games: Map<string, HiddenGame> | null = null;
  private writing: Promise<void> = Promise.resolve();

  constructor(config: ConfigService<Env, true>) {
    this.filePath = resolve(config.get('HIDDEN_GAMES_FILE'));
  }

  async list(): Promise<HiddenGame[]> {
    return [...(await this.load()).values()].sort((a, b) => b.hiddenAt.localeCompare(a.hiddenAt));
  }

  async ids(): Promise<Set<string>> {
    return new Set((await this.load()).keys());
  }

  async hide(id: string, title: string): Promise<HiddenGame> {
    const games = await this.load();
    const game = games.get(id) ?? { id, title, hiddenAt: new Date().toISOString() };
    games.set(id, game);
    await this.save();
    return game;
  }

  async unhide(id: string): Promise<void> {
    if ((await this.load()).delete(id)) await this.save();
  }

  private async load(): Promise<Map<string, HiddenGame>> {
    if (this.games) return this.games;
    try {
      const stored = JSON.parse(await readFile(this.filePath, 'utf8')) as HiddenGame[];
      this.games = new Map(stored.map((game) => [game.id, game]));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      this.games = new Map();
    }
    return this.games;
  }

  /** Writes go one after another, through a temp file, so a crash never leaves half a file. */
  private save(): Promise<void> {
    const snapshot = JSON.stringify([...this.games!.values()], null, 2);
    this.writing = this.writing.then(async () => {
      await mkdir(dirname(this.filePath), { recursive: true });
      const temp = `${this.filePath}.tmp`;
      await writeFile(temp, snapshot, 'utf8');
      await rename(temp, this.filePath);
    });
    return this.writing;
  }
}
