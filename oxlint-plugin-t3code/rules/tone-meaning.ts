import { defineRule, type ESTree } from "@oxlint/plugins";

/**
 * A state's colour means one thing everywhere: the five meanings of `ServiceStatusToneId`
 * (packages/shared/src/brand.ts) are green ok, blue busy, amber attention (needs you), red failed
 * and grey off, and the kit's Badge, Dot, StateWord and StatusMark paint them. A table that turns
 * one surface's tones into another's repaints a meaning when a key that names one meaning maps to a
 * word or a status class of another (`attention: "failed"` painted Needs you red on a chat row),
 * whatever the table is called, so that shape is refused. A deliberate move (a failed release that
 * left the last one running is amber, not red) says why in a disable comment.
 */
const RULE_NAME = "tone-meaning";
const SOURCE_PATH =
  /(?:^|\/)((?:apps\/web\/src|packages\/client-runtime\/src|packages\/shared\/src)\/.+)$/u;
const TEST_PATH =
  /(?:^|\/)(?:__tests__\/|__fixtures__\/|testing\/|design\/|kit\/|[^/]+\.(?:test|spec|bench|browser)\.[cm]?[jt]sx?$)/u;
// The words surfaces use for the five meanings.
const MEANING: ReadonlyMap<string, string> = new Map([
  ["ok", "ok"],
  ["success", "ok"],
  ["good", "ok"],
  ["green", "ok"],
  ["busy", "busy"],
  ["info", "busy"],
  ["blue", "busy"],
  ["attention", "attention"],
  ["asks", "attention"],
  ["needs", "attention"],
  ["warning", "attention"],
  ["warn", "attention"],
  ["amber", "attention"],
  ["your-turn", "attention"],
  ["failed", "failed"],
  ["fail", "failed"],
  ["danger", "failed"],
  ["error", "failed"],
  ["red", "failed"],
  ["broken", "failed"],
  ["off", "off"],
  ["muted", "off"],
  ["quiet", "off"],
  ["neutral", "off"],
  ["rest", "off"],
]);
// The keys that name a meaning, not a state that a surface may colour as it sees fit.
const MEANING_KEYS: ReadonlySet<string> = new Set([
  "ok",
  "success",
  "busy",
  "attention",
  "asks",
  "needs",
  "warning",
  "failed",
  "danger",
  "error",
  "off",
]);
const STATUS_CLASS = /\bstatus-(ok|busy|attention|failed|off)\b/u;
const MESSAGE =
  "This maps a tone of one meaning to another's colour. Keep the meaning (ok green, busy blue, attention amber, failed red, off grey; ServiceStatusToneId in packages/shared/src/brand.ts), or say why in a disable comment.";

const keyName = (node: ESTree.Node): string | undefined =>
  node.type === "Identifier"
    ? node.name
    : node.type === "Literal" && typeof node.value === "string"
      ? node.value
      : undefined;

const valueMeaning = (value: string): string | undefined =>
  STATUS_CLASS.exec(value)?.[1] ?? MEANING.get(value);

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "A tone table keeps each state colour's one meaning." },
  },
  create(context) {
    const path = SOURCE_PATH.exec(context.filename.replaceAll("\\", "/"))?.[1];
    if (path === undefined || TEST_PATH.test(path)) return {};
    return {
      Property(node: ESTree.ObjectProperty) {
        if (node.computed) return;
        const key = keyName(node.key);
        if (key === undefined || !MEANING_KEYS.has(key)) return;
        const value = node.value;
        if (value.type !== "Literal" || typeof value.value !== "string") return;
        const meant = valueMeaning(value.value);
        if (meant !== undefined && meant !== MEANING.get(key))
          context.report({ node, message: `[${RULE_NAME}] ${MESSAGE}` });
      },
    };
  },
});
