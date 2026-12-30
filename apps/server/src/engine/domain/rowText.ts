/**
 * A text as a row carries it: masked, cut, and an agent's answer as plain words. The fold keeps an
 * answer this way, so the header and the row quote the same words.
 *
 * @module engine/domain/rowText
 */
import { maskSecrets, messageWords } from "@t3tools/shared/messagePreview";

/** The longest text a row carries (wire.md §2.3). */
const ROW_TEXT_MAX = 280;

/** A text as a row carries it: its credentials masked, trimmed, cut; none where nothing is left. */
export const rowText = (value: string | null | undefined, max = ROW_TEXT_MAX): string | null => {
  const text = maskSecrets(value ?? "").trim();
  if (text.length === 0) return null;
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
};

/** Mask while quoted credentials are intact, and drop destinations before the row's limit. */
export const answerPreview = (text: string): string =>
  rowText(messageWords(maskSecrets(text))) ?? "";
