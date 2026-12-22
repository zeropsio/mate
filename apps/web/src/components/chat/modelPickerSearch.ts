import { normalizeSearchQuery, scoreQueryMatch } from "@t3tools/shared/searchRanking";

type ModelPickerSearchableModel = {
  /** Driver kind — indexed so "codex" still matches a Codex Personal instance. */
  driverKind: string;
  /**
   * Instance display name (e.g. "Codex Personal"). Indexed as a search
   * field so typing the custom instance's user-authored name matches its
   * models directly instead of just the driver kind.
   */
  providerDisplayName: string;
  name: string;
  shortName?: string;
  subProvider?: string;
  isFavorite?: boolean;
};

const MODEL_PICKER_FAVORITE_SCORE_BOOST = 24;

function getModelPickerSearchFields(model: ModelPickerSearchableModel): string[] {
  return [
    normalizeSearchQuery(model.name),
    ...(model.shortName ? [normalizeSearchQuery(model.shortName)] : []),
    ...(model.subProvider ? [normalizeSearchQuery(model.subProvider)] : []),
    normalizeSearchQuery(model.driverKind),
    normalizeSearchQuery(model.providerDisplayName),
    buildModelPickerSearchText(model),
  ];
}

/** A token's best match in one field: `literal` where its letters stand together (a word, a part of one). */
function scoreModelPickerSearchToken(
  field: string,
  token: string,
  fieldBase: number,
): { readonly score: number; readonly literal: boolean } | null {
  const literal = scoreQueryMatch({
    value: field,
    query: token,
    exactBase: fieldBase,
    prefixBase: fieldBase + 2,
    boundaryBase: fieldBase + 4,
    includesBase: fieldBase + 6,
  });
  if (literal !== null) return { score: literal, literal: true };
  if (token.length < 3) return null;
  const fuzzy = scoreQueryMatch({
    value: field,
    query: token,
    exactBase: fieldBase,
    fuzzyBase: fieldBase + 100,
  });
  return fuzzy === null ? null : { score: fuzzy, literal: false };
}

export function buildModelPickerSearchText(model: ModelPickerSearchableModel): string {
  return normalizeSearchQuery(
    [model.name, model.shortName, model.subProvider, model.driverKind, model.providerDisplayName]
      .filter((value): value is string => typeof value === "string" && value.length > 0)
      .join(" "),
  );
}

/**
 * How well a model matches the query, lower first, and whether every word of it stands in the
 * model's words as typed (`literal`): a literal match outranks a loose one of scattered letters
 * whatever the scores, so "sol" finds GPT-6.2 Sol before a model whose letters merely spell it.
 */
export function scoreModelPickerSearch(
  model: ModelPickerSearchableModel,
  query: string,
): { readonly score: number; readonly literal: boolean } | null {
  const tokens = normalizeSearchQuery(query)
    .split(/\s+/u)
    .filter((token) => token.length > 0);

  if (tokens.length === 0) {
    return { score: 0, literal: true };
  }

  const fields = getModelPickerSearchFields(model);
  let score = 0;
  let literal = true;

  for (const token of tokens) {
    let best: { readonly score: number; readonly literal: boolean } | null = null;
    for (let index = 0; index < fields.length; index += 1) {
      const match = scoreModelPickerSearchToken(fields[index]!, token, index * 10);
      if (match === null) continue;
      if (best === null || (match.literal && !best.literal)) best = match;
      else if (match.literal === best.literal && match.score < best.score) best = match;
    }

    if (best === null) {
      return null;
    }

    score += best.score;
    literal &&= best.literal;
  }

  return {
    score: model.isFavorite ? score - MODEL_PICKER_FAVORITE_SCORE_BOOST : score,
    literal,
  };
}
