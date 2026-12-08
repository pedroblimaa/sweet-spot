/** Calendar year in São Paulo; recency is scored against the Brazilian year. */
export function currentYearInBrazil(now: Date = new Date()): number {
  return Number(
    new Intl.DateTimeFormat('en', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
    }).format(now),
  );
}
