import { vi } from 'vitest';
import { MetacriticClient } from './metacritic.client.js';
import { criticHtml } from '../../../test/support/ps5-fixtures.js';

const TITLE = "Ghost of Tsushima: Director's Cut";
const MAPPED =
  'https://www.metacritic.com/game/ghost-of-tsushima-directors-cut/';

afterEach(() => vi.unstubAllGlobals());

describe('Metacritic score lookup', () => {
  beforeEach(() =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(criticHtml())),
    ),
  );

  it('reads the PS5 score of a guessed page whose title matches', async () => {
    expect(await new MetacriticClient().score(TITLE)).toEqual({
      score: 87,
      url: `${MAPPED}?platform=playstation-5`,
    });
  });

  it('rejects a guessed page that shows another game', async () => {
    const client = new MetacriticClient();
    expect((await client.score('Another game')).score).toBeNull();
  });

  it('trusts a confirmed mapping even when the store title differs', async () => {
    const client = new MetacriticClient();
    expect(
      (await client.score('Ghost of Tsushima VERSÃO DO DIRETOR', MAPPED)).score,
    ).toBe(87);
  });

  it('keeps guessed and mapped lookups of one page in separate cache entries', async () => {
    const client = new MetacriticClient();
    const guessed = `${MAPPED}?platform=playstation-5`;
    expect((await client.score('Another game', guessed)).score).toBe(87);
    expect((await client.score('Another game')).score).toBeNull();
  });

  it('refuses a mapping outside Metacritic game pages', async () => {
    await expect(
      new MetacriticClient().score(TITLE, 'https://evil.example/game/x/'),
    ).rejects.toThrow('Invalid Metacritic mapping URL');
  });
});
