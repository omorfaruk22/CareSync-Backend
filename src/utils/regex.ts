/** Escape regex metacharacters in user-supplied search text. */
export function escapeRegex(value: string): string {
  const slash = String.fromCharCode(92);
  const metacharacters = '.*+?^${}()|[]' + slash;
  return Array.from(value, c => metacharacters.includes(c) ? slash + c : c).join('');
}
