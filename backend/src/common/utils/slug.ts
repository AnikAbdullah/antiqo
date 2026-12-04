// "Lamps & Lighting" -> "lamps-lighting". Matches the backfill in the
// MarketplacePolish migration.
export function slugify(text: string, maxLength = 80) {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');
}
