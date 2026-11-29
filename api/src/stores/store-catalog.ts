import type { StoreInfo, StoreKind } from '../deals/deal.contract.js';

export interface StoreDefinition {
  key: string;
  name: string;
  kind: StoreKind;
  selectedByDefault: boolean;
  cheapsharkId: string | null;
  itadId: number | null;
}

/**
 * Stores the ranking may use. Grey-market key shops are not here on purpose:
 * they only show up as a separate, labelled price (see GgDealsClient).
 */
export const STORES: readonly StoreDefinition[] = [
  { key: 'steam', name: 'Steam', kind: 'official', selectedByDefault: true, cheapsharkId: '1', itadId: 61 },
  { key: 'gog', name: 'GOG', kind: 'official', selectedByDefault: false, cheapsharkId: '7', itadId: 35 },
  { key: 'epic', name: 'Epic Games Store', kind: 'official', selectedByDefault: false, cheapsharkId: '25', itadId: 16 },
  { key: 'ubisoft', name: 'Ubisoft Store', kind: 'official', selectedByDefault: false, cheapsharkId: '13', itadId: 62 },
  { key: 'nuuvem', name: 'Nuuvem', kind: 'reseller', selectedByDefault: true, cheapsharkId: null, itadId: 50 },
  { key: 'gmg', name: 'Green Man Gaming', kind: 'reseller', selectedByDefault: true, cheapsharkId: '3', itadId: 36 },
  { key: 'fanatical', name: 'Fanatical', kind: 'reseller', selectedByDefault: true, cheapsharkId: '15', itadId: 6 },
  { key: 'humble', name: 'Humble Store', kind: 'reseller', selectedByDefault: true, cheapsharkId: null, itadId: 37 },
  { key: 'gamesplanet', name: 'Gamesplanet', kind: 'reseller', selectedByDefault: true, cheapsharkId: '27', itadId: 29 },
  { key: 'gamersgate', name: 'GamersGate', kind: 'reseller', selectedByDefault: true, cheapsharkId: '2', itadId: 24 },
  { key: 'gamebillet', name: 'GameBillet', kind: 'reseller', selectedByDefault: true, cheapsharkId: '23', itadId: 20 },
  { key: 'wingamestore', name: 'WinGameStore', kind: 'reseller', selectedByDefault: true, cheapsharkId: '21', itadId: 64 },
  { key: 'indiegala', name: 'IndieGala', kind: 'reseller', selectedByDefault: true, cheapsharkId: '30', itadId: 42 },
  { key: 'dreamgame', name: 'DreamGame', kind: 'reseller', selectedByDefault: true, cheapsharkId: '35', itadId: 15 },
];

const byKey = new Map(STORES.map((s) => [s.key, s]));
const byCheapsharkId = new Map(STORES.flatMap((s) => (s.cheapsharkId ? [[s.cheapsharkId, s] as const] : [])));
const byItadId = new Map(STORES.flatMap((s) => (s.itadId === null ? [] : [[s.itadId, s] as const])));

export const storeByKey = (key: string): StoreDefinition => byKey.get(key)!;
export const storeByCheapsharkId = (id: string): StoreDefinition | undefined => byCheapsharkId.get(id);
export const storeByItadId = (id: number): StoreDefinition | undefined => byItadId.get(id);

export const STORE_KEYS = STORES.map((s) => s.key) as [string, ...string[]];
export const CHEAPSHARK_STORE_IDS = [...byCheapsharkId.keys()];
export const ITAD_SHOP_IDS = [...byItadId.keys()];
export const STEAM = storeByKey('steam');

export const defaultStoreKeys = (): string[] => STORES.filter((s) => s.selectedByDefault).map((s) => s.key);

/** A store only listed by IsThereAnyDeal is available once that source is on. */
export function toStoreInfo(store: StoreDefinition, itadEnabled: boolean): StoreInfo {
  return {
    key: store.key,
    name: store.name,
    kind: store.kind,
    selectedByDefault: store.selectedByDefault,
    available: store.cheapsharkId !== null || itadEnabled,
  };
}
