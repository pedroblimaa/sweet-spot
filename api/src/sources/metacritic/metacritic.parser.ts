import { load } from 'cheerio';

export function titleKey(title: string): string {
  return title
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[™®:'’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Nuxt's flattened payload keeps per-platform scores; JSON-LD may use another
 * platform. With a null title the page's first game record is used.
 */
export function parseMetacritic(
  html: string,
  expectedTitle: string | null,
): number | null {
  const $ = load(html);
  const raw = $('#__NUXT_DATA__').text();
  if (!raw) throw new Error('Metacritic page structure changed');
  const values: unknown[] = JSON.parse(raw);
  const deref = (index: unknown): unknown =>
    typeof index === 'number' && index >= 0 ? values[index] : null;
  const record = (value: unknown): Record<string, unknown> | null =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  const game = values
    .map(record)
    .find(
      (entry) =>
        entry &&
        (expectedTitle === null ||
          titleKey(String(deref(entry.title))) === titleKey(expectedTitle)) &&
        entry.platforms !== undefined &&
        entry.criticScoreSummary !== undefined,
    );
  if (!game) return null;
  const platforms = deref(game.platforms);
  if (!Array.isArray(platforms)) return null;
  for (const ref of platforms) {
    const platform = record(deref(ref));
    if (!platform || deref(platform.name) !== 'PlayStation 5') continue;
    const summary = record(deref(platform.criticScoreSummary));
    const score = summary ? deref(summary.score) : null;
    return typeof score === 'number' &&
      Number.isInteger(score) &&
      score >= 0 &&
      score <= 100
      ? score
      : null;
  }
  return null;
}
