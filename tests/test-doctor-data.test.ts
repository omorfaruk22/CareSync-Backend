import { describe, expect, it } from 'vitest';
import { TEST_DOCTOR_BIO, TEST_DOCTOR_NAME, testSlotTimes } from '../src/scripts/test-doctor-data';
describe('fictional test doctor fixtures', () => {
  it('clearly identifies the profile as a non-doctor test', () => {
    expect(TEST_DOCTOR_NAME).toContain('TEST ONLY');
    expect(TEST_DOCTOR_NAME).toContain('NOT A DOCTOR');
    expect(TEST_DOCTOR_BIO).toMatch(/no medical professional/i);
  });
  it('generates five future non-overlapping half-hour slots', () => {
    const now = new Date('2026-12-17T23:59:59Z'); const slots = testSlotTimes(now);
    expect(slots).toHaveLength(5);
    for (const [i, slot] of slots.entries()) {
      expect(slot.startAt.getTime()).toBeGreaterThan(now.getTime() + 24 * 3600_000);
      expect(slot.endAt.getTime() - slot.startAt.getTime()).toBe(30 * 60_000);
      if (i) expect(slot.startAt.getTime()).toBeGreaterThan(slots[i - 1].endAt.getTime());
    }
  });
});
