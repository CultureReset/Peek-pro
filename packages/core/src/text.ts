/**
 * Text helpers shared by the domain and both surfaces.
 *
 * Kept here rather than in a UI package because slugs end up in URLs, in the
 * database and in channel listings — the operator dashboard, the storefront and
 * the OTA push all have to derive exactly the same string from a product name,
 * or a listing silently points at nothing.
 */

/** Lowercase, ASCII-folded, hyphen-separated. Stable for the same input. */
export function slugify(input: string): string {
  return input
    .normalize('NFKD')
    // Strip combining marks so "Kayak Ãœber" and "Kayak Uber" collide rather
    // than producing two URLs for one product.
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/** Title-cases a snake_case or kebab-case enum for display. */
export function humanize(input: string): string {
  return input
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

/** First letters of up to two words — avatar and partner-badge fallbacks. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0]}${words[words.length - 1]![0]}`.toUpperCase();
}

/** Truncates on a word boundary so a summary never ends mid-word. */
export function truncate(input: string, max: number): string {
  if (input.length <= max) return input;
  const cut = input.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}
