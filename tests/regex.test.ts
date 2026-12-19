import { describe, expect, it } from 'vitest';
import { escapeRegex } from '../src/utils/regex';
describe('literal specialist search', () => {
  it('treats regex syntax as ordinary text', () => {
    const value = 'Dr. [A] (.*) \\';
    const search = new RegExp(escapeRegex(value), 'i');
    expect(search.test(value)).toBe(true);
    expect(search.test('Drx A anything')).toBe(false);
  });
});
