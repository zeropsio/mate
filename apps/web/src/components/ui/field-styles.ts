/**
 * The least size typed words have under a finger: iOS zooms the page into a smaller field and leaves
 * it zoomed.
 */
export const TOUCH_FIELD_TEXT = "pointer-coarse:text-[length:max(1em,16px)]";

/**
 * What a phone's keyboard is told by a field that turns spelling off (a name to match, a branch, a
 * domain, a key's value): iOS otherwise writes the first letter as a capital and corrects words.
 */
export const asTypedField = (spellCheck: unknown) =>
  spellCheck === false || spellCheck === "false"
    ? ({ autoCapitalize: "off", autoCorrect: "off" } as const)
    : undefined;
