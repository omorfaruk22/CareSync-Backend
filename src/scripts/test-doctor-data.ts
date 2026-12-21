export const TEST_DOCTOR_NAME = '[TEST ONLY - NOT A DOCTOR] Booking Demo';
export const TEST_DOCTOR_BIO = 'Fictional profile for assignment testing only. No medical professional, consultation, appointment or service is provided. Fee and times are simulated. Use only sandbox payments; never use real patient data.';
export function testSlotTimes(now: Date) {
  // Fixed UTC times over the next five days, always at least 24 hours away.
  const startOfToday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Array.from({ length: 5 }, (_, index) => {
    const startAt = new Date(startOfToday + (index + 2) * 86400_000 + 6 * 3600_000);
    return { startAt, endAt: new Date(startAt.getTime() + 30 * 60_000) };
  });
}
