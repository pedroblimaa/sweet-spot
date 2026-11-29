import type { Money } from '@contract';

/** Rough value in reais of a dollar price; null when it is already in reais or there is no rate. */
export function approxBrl(money: Money, usdToBrl: number | null): number | null {
  return money.currency === 'BRL' || usdToBrl === null ? null : money.amount * usdToBrl;
}
