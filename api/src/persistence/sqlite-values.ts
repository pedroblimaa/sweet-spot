/** SQLite row values are untrusted until their expected column type is checked. */
export function sqlText(value: unknown): string {
  if (typeof value !== 'string')
    throw new Error('Unexpected non-text SQLite column');
  return value;
}
