import type { Offer } from './deal.contract.js';
import type { CheapsharkDeal } from '../sources/cheapshark/cheapshark.client.js';
import { storeByCheapsharkId } from '../stores/store-catalog.js';
import type { QualityInput } from '../ranking/quality.js';
import { editionKey, isExtraContent } from '../ranking/titles.js';

/** One game with every CheapShark offer it has in the pool (prices in USD). */
export interface GameCandidate {
  /** Stable across refreshes ("steam:<app id>", else "cs:<CheapShark id>"); what "não me interessa" stores. */
  id: string;
  /** CheapShark id of the first listing, used for its price history. */
  cheapsharkGameId: string;
  title: string;
  /** Same value for "X" and "X GOTY", so the ranking shows one of them. */
  editionKey: string;
  steamAppId: string | null;
  releaseYear: number | null;
  thumb: string;
  qualityInput: QualityInput;
  usdOffers: Offer[];
}

/**
 * Groups pool rows into games. Rows that point at the same Steam app are one
 * game even when CheapShark lists them under separate ids, so their offers
 * merge. Add-ons such as soundtracks and expansions are dropped.
 */
export function groupCandidates(deals: readonly CheapsharkDeal[], dealUrl: (dealId: string) => string): GameCandidate[] {
  const games = new Map<string, GameCandidate>();

  for (const deal of deals) {
    const store = storeByCheapsharkId(deal.storeID);
    if (!store || isExtraContent(deal.title)) continue;

    const key = deal.steamAppID ? `steam:${deal.steamAppID}` : `cs:${deal.gameID}`;
    const game = games.get(key) ?? newCandidate(key, deal);
    games.set(key, game);
    if (game.usdOffers.some((offer) => offer.storeKey === store.key)) continue;

    game.usdOffers.push({
      storeKey: store.key,
      storeName: store.name,
      price: { amount: Number(deal.salePrice), currency: 'USD' },
      regular: { amount: Number(deal.normalPrice), currency: 'USD' },
      cutPercent: Math.round(Number(deal.savings)),
      url: dealUrl(deal.dealID),
    });
  }
  return [...games.values()].filter((game) => !looksLikeExpansion(game));
}

/**
 * CheapShark lists expansions ("XCOM 2: War of the Chosen") with the base
 * game's Metacritic score but no Steam app id and no Steam reviews. A
 * subtitle plus both gaps is a reliable sign, and real games rarely hit all three.
 */
function looksLikeExpansion(game: GameCandidate): boolean {
  return game.steamAppId === null && game.qualityInput.players === null && /:\s/.test(game.title);
}

function newCandidate(id: string, deal: CheapsharkDeal): GameCandidate {
  const metacritic = Number(deal.metacriticScore);
  const steamPercent = Number(deal.steamRatingPercent);
  return {
    id,
    cheapsharkGameId: deal.gameID,
    title: deal.title,
    editionKey: editionKey(deal.title),
    steamAppId: deal.steamAppID || null,
    releaseYear: deal.releaseDate > 0 ? new Date(deal.releaseDate * 1000).getUTCFullYear() : null,
    thumb: deal.thumb,
    qualityInput: {
      metacritic: metacritic > 0 ? metacritic : null,
      players:
        steamPercent > 0
          ? {
              source: 'steam',
              percentPositive: steamPercent,
              count: Number(deal.steamRatingCount) || 0,
              label: deal.steamRatingText,
            }
          : null,
    },
    usdOffers: [],
  };
}
