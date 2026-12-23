import { describe, expect, it } from 'vitest';
import { testSchedule } from '../src/scripts/add-test-doctor-slots';
describe('fictional test slot schedule', () => {
  it('provides two distinct Bangladesh local time slots for seven days', () => {
    const slots = testSchedule('2027-01-01');
    expect(slots).toHaveLength(14);
    expect(slots[0]).toMatchObject({ startAt: new Date('2027-01-01T04:00:00Z'), mode: 'In-Person' });
    expect(slots[1]).toMatchObject({ startAt: new Date('2027-01-01T05:00:00Z'), mode: 'Online' });
    expect(slots[13].startAt.toISOString()).toBe('2027-01-07T05:00:00.000Z');
  });
  it('rejects invalid dates', () => { expect(() => testSchedule('2027-02-30')).toThrow(); });
});
