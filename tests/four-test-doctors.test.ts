import { describe, expect, it } from 'vitest';
import { TEST_PROFILES } from '../src/scripts/seed-four-test-doctors';
import { testSlotTimes } from '../src/scripts/test-doctor-data';

describe('four fictional booking profiles', () => {
  it('uses distinct reserved addresses and clearly labels all profiles', () => {
    expect(TEST_PROFILES).toHaveLength(4);
    expect(new Set(TEST_PROFILES.map(p => p.email)).size).toBe(4);
    for (const p of TEST_PROFILES) {
      expect(p.name).toContain('TEST ONLY - NOT A DOCTOR');
      expect(p.email).toMatch(/@example\.invalid$/);
    }
    expect(testSlotTimes(new Date())).toHaveLength(5);
  });
});
