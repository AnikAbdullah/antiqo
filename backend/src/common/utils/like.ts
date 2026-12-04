// A "contains" pattern for ILIKE with %, _ and \ in the input matched
// literally.
export function containsPattern(text: string) {
  return `%${text.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
