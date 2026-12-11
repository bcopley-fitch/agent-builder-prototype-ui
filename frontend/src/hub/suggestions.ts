import { HUB_CATALOG, type HubCatalogItem } from './catalog';

export interface HubSuggestion {
  item: HubCatalogItem;
  pinnedVersion: string;
  reason: string;
}

/**
 * Isolated keyword-based suggestion matcher. Replace this function when
 * server-side semantic recommendations become available.
 */
export function computeHubSuggestions(
  promptAndContext: string,
  alreadySelectedIds: string[] = [],
  limit = 4
): HubSuggestion[] {
  const normalized = promptAndContext.toLowerCase();
  if (!normalized.trim()) return [];

  const selectedBaseIds = new Set(alreadySelectedIds.map((id) => id.split('@')[0]));

  const scored: Array<{ item: HubCatalogItem; score: number }> = [];

  for (const item of HUB_CATALOG) {
    if (item.status === 'deprecated') continue;
    if (selectedBaseIds.has(item.id)) continue;

    let score = 0;
    for (const kw of item.keywords) {
      if (normalized.includes(kw)) {
        score += 2;
      }
    }
    if (item.type === 'skill' && item.id === 'skill-summarising' && score === 0) {
      score += 1;
    }
    if (score > 0) {
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);

  const chosen = scored.slice(0, limit).map(({ item }) => ({
    item,
    pinnedVersion: item.defaultVersion,
    reason: item.reasonHint,
  }));

  // Guarantee helpful baseline suggestions when a valid descriptive prompt uses synonyms
  if (chosen.length === 0 && normalized.split(/\s+/).filter(Boolean).length >= 6) {
    const fallbackIds = ['tool-web-search', 'tool-file-reader', 'skill-summarising', 'prompt-report-template'];
    for (const id of fallbackIds) {
      if (selectedBaseIds.has(id)) continue;
      const item = HUB_CATALOG.find((c) => c.id === id);
      if (item) {
        chosen.push({
          item,
          pinnedVersion: item.defaultVersion,
          reason: item.reasonHint,
        });
      }
      if (chosen.length >= limit) break;
    }
  }

  return chosen;
}
