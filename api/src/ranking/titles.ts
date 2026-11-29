/** Add-ons that ride on the base game's reviews and would crowd the list. */
const EXTRA_CONTENT = /\b(soundtrack|ost|season pass|dlc|artbook|art book|expansion pass|upgrade pack|costume|skin pack|cosmetic)\b/i;

/** Edition words removed so "X", "X GOTY" and "X - Definitive Edition" collapse into one entry. */
const EDITION_SUFFIX =
  /\s*[-:–]?\s*\b(game of the year|goty|definitive|complete|deluxe|gold|ultimate|enhanced|remastered|director'?s cut|anniversary|standard|premium|digital deluxe)\b.*$/i;

export const isExtraContent = (title: string): boolean => EXTRA_CONTENT.test(title);

export function editionKey(title: string): string {
  const clean = title.toLowerCase().replace(/[™®©]/g, '');
  const base = normalize(clean.replace(EDITION_SUFFIX, '').replace(/\b(edition|bundle)\b/g, ''));
  // "Ultimate Chicken Horse" would strip to nothing; keep the full title then.
  return base.length >= 3 ? base : normalize(clean);
}

const normalize = (text: string): string => text.replace(/[^a-z0-9]+/g, ' ').trim();
