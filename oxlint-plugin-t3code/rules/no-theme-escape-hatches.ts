import { defineRule, type ESTree } from "@oxlint/plugins";
import * as Option from "effect/Option";

import {
  formatFindingMessage,
  loadExceptionLedger,
  normalizeFingerprint,
  shouldReportLedgered,
} from "../exceptions.ts";
import {
  classAttributeName,
  createClassLikeMatcher,
  getPropertyName,
  unwrapExpression,
} from "../utils.ts";

const RULE_NAME = "no-theme-escape-hatches";
const LEDGER_DIRECTORY_ENV = "T3CODE_THEME_ESCAPE_HATCHES_LEDGER_DIRECTORY";
const WEB_SOURCE_MARKER = "/apps/web/src/";
const SKIPPED_FILE_PATTERN = /\.(?:stories|test)\.[^/]+$/u;
const APPEARANCE_VARIANT_PATTERN = /\b(?:dark|light):(?=\S)/u;
const RAW_COLOR_PATTERN =
  /#[0-9a-fA-F]{3,8}(?![0-9a-fA-F])|\b(?:rgb|rgba|hsl|hsla|oklch)\(\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+)/u;
const DYNAMIC_RAW_COLOR_START_PATTERN = /^\s*(?:#|rgba?\(|hsla?\(|oklch\()/u;
const COLOR_UTILITY_PREFIX =
  "(?:text|bg|border|ring|fill|stroke|from|to|via|outline|shadow|accent|caret|decoration|divide|placeholder|ring-offset)";
const COLOR_UTILITY = `(?:${COLOR_UTILITY_PREFIX}|border-(?:x|y|s|e|t|r|b|l)|divide-(?:x|y))`;
const PALETTE_COLOR =
  "(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)";
const SPECIAL_COLOR = "(?:white|black)";
const ARBITRARY_RAW_COLOR_PATTERN = new RegExp(
  `(?:^|[_,([:])(?:` +
    `#[0-9a-fA-F]{3,8}(?![0-9a-fA-F])|` +
    `(?:rgb|rgba|hsl|hsla|oklch)\\(\\s*[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)|` +
    `(?:${PALETTE_COLOR}|${SPECIAL_COLOR})(?![a-zA-Z0-9-]))`,
  "u",
);
const OPACITY_MODIFIER = "(?:/(?:\\d{1,3}|\\[[^\\]\\s]+\\]))?";
const TRAILING_OPACITY_MODIFIER_PATTERN = /\/(?:\d{1,3}|\[[^\]\s]+\])$/u;
const TAILWIND_PALETTE_TOKEN_PATTERN = new RegExp(
  `^!?(?:${COLOR_UTILITY}-${PALETTE_COLOR}-\\d{2,3}${OPACITY_MODIFIER}|` +
    `${COLOR_UTILITY}-${SPECIAL_COLOR}${OPACITY_MODIFIER})!?$`,
  "u",
);
const DYNAMIC_TAILWIND_PALETTE_TOKEN_PATTERN = new RegExp(
  `^!?${COLOR_UTILITY}-\\$\\{[^}]+\\}-\\d{2,3}${OPACITY_MODIFIER}!?$`,
  "u",
);
const JSX_COLOR_ATTRIBUTES = new Set([
  "fill",
  "stroke",
  "stopColor",
  "color",
  "floodColor",
  "lightingColor",
]);
const STYLE_COLOR_KEYS = new Set([
  "color",
  "backgroundColor",
  "background",
  "borderColor",
  "outlineColor",
  "fill",
  "stroke",
  "stopColor",
  "shadowColor",
  "tintColor",
  "textDecorationColor",
  "caretColor",
  "placeholderTextColor",
]);
const ZERO_TOLERANCE_MARKERS = [
  "/apps/web/src/zerops/",
  "/apps/web/src/components/zerops/",
] as const;

/**
 * Status tables are widened sinks with an F3 baseline. This intentionally also catches hex-shaped ids, SVG data, and commit references in these files.
 */
const STATUS_CONSUMER_MODULES = [
  "/apps/web/src/components/Sidebar.tsx",
  "/apps/web/src/components/Sidebar.logic.ts",
  "/apps/web/src/components/ThreadStatusIndicators.tsx",
] as const;

/** These modules define the semantic roles protected by this rule, so their palettes are sources. */
const THEME_SOURCE_MODULES = [
  "/packages/shared/src/brand.ts",
  "/packages/shared/src/themePalettes.ts",
] as const;

const normalizedFilename = (filename: string): string => `/${filename.replaceAll("\\", "/")}`;

const isStyleColorKey = (key: string): boolean =>
  STYLE_COLOR_KEYS.has(key) || /^border.*Color$/u.test(key);

const directValueContainer = (node: ESTree.Node): ESTree.Node =>
  node.type === "TemplateElement" ? node.parent : node;

const directPropertySink = (node: ESTree.Node): string | undefined => {
  const container = directValueContainer(node);
  const parent = container.parent;
  if (parent === null || parent.type !== "Property" || !("value" in parent) || !("key" in parent)) {
    return undefined;
  }

  const value = unwrapExpression(parent.value);
  if (Option.isNone(value) || value.value !== container) return undefined;

  const key = getPropertyName(parent.key);
  if (Option.isNone(key)) return undefined;
  return key.value.startsWith("--") || isStyleColorKey(key.value) ? key.value : undefined;
};

const directJsxAttributeSink = (node: ESTree.Node): string | undefined => {
  let container = directValueContainer(node);
  if (container.parent?.type === "JSXExpressionContainer") container = container.parent;
  if (container.parent === null) return undefined;
  const attributeName = classAttributeName(container.parent);
  return attributeName !== undefined && JSX_COLOR_ATTRIBUTES.has(attributeName)
    ? attributeName
    : undefined;
};

const withoutUrls = (value: string): string => value.replace(/\burl\([^)]*\)/giu, "");

const withoutQuotedSubstrings = (value: string): string => {
  let result = "";
  let quote: "'" | '"' | undefined;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (quote === undefined) {
      if (character === "'" || character === '"') quote = character;
      else result += character;
      continue;
    }

    if (character === "\\") index += 1;
    else if (character === quote) quote = undefined;
  }
  return result;
};

const withoutNonColorPayloads = (value: string): string =>
  withoutQuotedSubstrings(withoutUrls(value));

const normalizeArbitraryToken = (token: string): string => {
  const withoutImportant = token.endsWith("!") ? token.slice(0, -1) : token;
  return withoutImportant
    .replace(TRAILING_OPACITY_MODIFIER_PATTERN, "")
    .replace(/(^|:)!\[/u, "$1[");
};

const scanBracketDepth = (
  value: string,
  start: number,
  visit: (character: string, index: number, bracketDepth: number) => boolean,
): number => {
  let bracketDepth = 0;
  let quote: "'" | '"' | undefined;
  for (let index = start; index < value.length; index += 1) {
    const character = value.charAt(index);
    if (quote !== undefined) {
      if (character === "\\") index += 1;
      else if (character === quote) quote = undefined;
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
      continue;
    }
    if (character === "[") bracketDepth += 1;
    else if (character === "]") bracketDepth -= 1;
    if (!visit(character, index, bracketDepth)) return bracketDepth;
  }
  return bracketDepth;
};

const tailwindUtility = (token: string): string | undefined => {
  let utilityStart = 0;
  let valid = true;
  const bracketDepth = scanBracketDepth(token, 0, (character, index, depth) => {
    if (depth < 0) {
      valid = false;
      return false;
    }
    if (character === ":" && depth === 0) {
      if (index === utilityStart) {
        valid = false;
        return false;
      }
      utilityStart = index + 1;
    }
    return true;
  });
  return valid && bracketDepth === 0 ? token.slice(utilityStart) : undefined;
};

const hasPaletteToken = (value: string): boolean =>
  value.split(/\s+/u).some((token) => {
    const utility = tailwindUtility(token);
    return utility !== undefined && TAILWIND_PALETTE_TOKEN_PATTERN.test(utility);
  });

const closingBracket = (value: string, openingBracket: number): number | undefined => {
  let closing: number | undefined;
  scanBracketDepth(value, openingBracket, (character, index, bracketDepth) => {
    if (character !== "]" || bracketDepth !== 0) return true;
    closing = index;
    return false;
  });
  return closing;
};

const hasArbitraryColorToken = (value: string): boolean =>
  value.split(/\s+/u).some((token) => {
    const utility = tailwindUtility(token);
    if (utility === undefined) return false;
    const normalized = normalizeArbitraryToken(utility);
    const arbitraryValueStart = normalized.indexOf("-[");
    if (arbitraryValueStart !== -1) {
      const openingBracket = arbitraryValueStart + 1;
      const closing = closingBracket(normalized, openingBracket);
      if (closing !== normalized.length - 1) return false;
      return ARBITRARY_RAW_COLOR_PATTERN.test(
        withoutNonColorPayloads(normalized.slice(openingBracket + 1, closing)),
      );
    }

    if (!normalized.startsWith("[")) return false;
    const closing = closingBracket(normalized, 0);
    if (closing !== normalized.length - 1) return false;
    const propertyValue = normalized.slice(1, closing);
    const colon = propertyValue.indexOf(":");
    return (
      colon > 0 &&
      ARBITRARY_RAW_COLOR_PATTERN.test(withoutNonColorPayloads(propertyValue.slice(colon + 1)))
    );
  });

const hasDynamicPaletteToken = (source: string): boolean =>
  source
    .slice(1, -1)
    .split(/\s+/u)
    .some((token) => {
      const utility = tailwindUtility(token);
      return utility !== undefined && DYNAMIC_TAILWIND_PALETTE_TOKEN_PATTERN.test(utility);
    });

const ledgerDirectory = globalThis.process.env[LEDGER_DIRECTORY_ENV];
const ledger = loadExceptionLedger(RULE_NAME, ledgerDirectory);

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Keep web styling on semantic theme tokens, with fingerprinted exceptions for existing chrome.",
    },
  },
  create(context) {
    const filename = normalizedFilename(context.filename);
    if (THEME_SOURCE_MODULES.some((candidate) => filename.endsWith(candidate))) return {};

    if (!filename.includes(WEB_SOURCE_MARKER) || SKIPPED_FILE_PATTERN.test(filename)) {
      return {};
    }

    const zeroTolerance = ZERO_TOLERANCE_MARKERS.some((candidate) => filename.includes(candidate));
    const statusConsumer = STATUS_CONSUMER_MODULES.some((candidate) =>
      filename.endsWith(candidate),
    );
    const isClassLike = createClassLikeMatcher(context);

    const reportFinding = (
      node: ESTree.Node,
      summary: string,
      fingerprintNode: ESTree.Node = node,
    ) => {
      const kind = node.type;
      const fingerprint = normalizeFingerprint(
        context.sourceCode.text.slice(fingerprintNode.start, fingerprintNode.end),
      );
      const ledgered = !zeroTolerance && ledger.has({ path: context.filename, kind, fingerprint });
      if (ledgered && !shouldReportLedgered()) return;

      context.report({
        node,
        message: formatFindingMessage({
          ruleName: RULE_NAME,
          summary,
          kind,
          fingerprint,
          ledgered,
        }),
      });
    };

    const reportStringFinding = ({
      node,
      values,
      fingerprintNode,
      semanticSink,
      dynamicRawColor = false,
    }: {
      readonly node: ESTree.Node;
      readonly values: ReadonlyArray<string>;
      readonly fingerprintNode: ESTree.Node;
      readonly semanticSink: string | undefined;
      readonly dynamicRawColor?: boolean;
    }) => {
      const classLike = isClassLike(fingerprintNode);
      const source = context.sourceCode.text.slice(fingerprintNode.start, fingerprintNode.end);
      const palette =
        values.some((value) => hasPaletteToken(value) || hasArbitraryColorToken(value)) ||
        (classLike && hasDynamicPaletteToken(source));
      const appearance = values.some((value) => APPEARANCE_VARIANT_PATTERN.test(value));
      const rawColor =
        values.some((value) => RAW_COLOR_PATTERN.test(withoutUrls(value))) ||
        (semanticSink !== undefined && dynamicRawColor);
      const semanticRawColor = semanticSink !== undefined && rawColor;
      const statusValue = statusConsumer && (palette || appearance || rawColor);
      const classValue = classLike && (palette || appearance);
      if (!semanticRawColor && !statusValue && !classValue) return;

      const findings = [
        rawColor ? "raw colour" : undefined,
        palette ? "Tailwind palette utility" : undefined,
        appearance ? "dark:/light: variant" : undefined,
      ].filter((candidate): candidate is string => candidate !== undefined);
      const sink = statusValue
        ? "named status table"
        : semanticRawColor
          ? `${semanticSink} semantic sink`
          : "class-like literal";
      reportFinding(
        node,
        `${findings.join(", ")} in a ${sink} bypasses adaptive semantic theme tokens.`,
        fingerprintNode,
      );
    };

    return {
      Literal(node) {
        if (typeof node.value !== "string") return;
        reportStringFinding({
          node,
          values: [node.value],
          fingerprintNode: node,
          semanticSink: directPropertySink(node) ?? directJsxAttributeSink(node),
        });
      },
      TemplateElement(node) {
        const template = node.parent;
        if (template.type !== "TemplateLiteral" || template.quasis[0] !== node) return;
        const quasiValues = template.quasis.map((quasi) => quasi.value.cooked ?? "");
        reportStringFinding({
          node,
          values: [...quasiValues, quasiValues.join("${expression}")],
          fingerprintNode: template,
          semanticSink: directPropertySink(node) ?? directJsxAttributeSink(node),
          dynamicRawColor: quasiValues.some((value) => DYNAMIC_RAW_COLOR_START_PATTERN.test(value)),
        });
      },
    };
  },
});
