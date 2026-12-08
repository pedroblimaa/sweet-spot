import { parseMetacritic, titleKey } from './metacritic.parser.js';
import { criticHtml } from '../../../test/support/ps5-fixtures.js';

describe('Metacritic platform matching', () => {
  it('takes PS5 score even when PC is listed first', () => {
    expect(
      parseMetacritic(criticHtml(), "Ghost of Tsushima: Director's Cut"),
    ).toBe(87);
  });
  it('does not substitute another game or platform', () => {
    expect(parseMetacritic(criticHtml(), 'Another game')).toBeNull();
    expect(
      parseMetacritic(
        criticHtml().replace('PlayStation 5', 'Xbox Series X'),
        "Ghost of Tsushima: Director's Cut",
      ),
    ).toBeNull();
  });
  it('detects source changes and normalizes punctuation', () => {
    expect(() => parseMetacritic('blocked', 'Game')).toThrow('structure');
    expect(titleKey('The Last of Us™: Part I')).toBe('the-last-of-us-part-i');
  });
});
