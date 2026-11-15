/**
 * cmdk filter: every whitespace-separated word must appear (as a substring)
 * in the item's keywords. The item `value` is just a unique id, so it is
 * deliberately not searched.
 */
export const paletteFilter = (
  _value: string,
  search: string,
  keywords: string[] = []
): number => {
  const haystack = keywords.join(" ").toLowerCase();
  const words = search.toLowerCase().split(/\s+/u).filter(Boolean);
  return words.every((w) => haystack.includes(w)) ? 1 : 0;
};
