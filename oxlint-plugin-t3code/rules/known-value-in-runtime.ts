import { defineRule } from "@oxlint/plugins";

// A Known's `.value` is read only in `cr/zerops` — the
// knowledge kernel, the stores' selectors and the projections — so web and
// mobile render presentations and view models, never a raw value. Without
// types a Known is recognised by its narrowing: an expression compared with
// `.state === "known"` (or `!==`, or switched on with a `case "known"`) whose
// `.value` the same file reads. A Known destructured (`const { value } = …`),
// passed through a helper, or read in a file that never narrows it is a gap;
// inside `cr/zerops` a selector and its store share modules, so no file split
// is checked there.
const NARROWED_EXPRESSION = String.raw`[A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*`;
const KNOWN_NARROWING_PATTERNS = [
  new RegExp(String.raw`(${NARROWED_EXPRESSION})\??\.state\s*[!=]==?\s*["']known["']`, "gu"),
  new RegExp(String.raw`["']known["']\s*[!=]==?\s*(${NARROWED_EXPRESSION})\??\.state`, "gu"),
];
const KNOWN_SWITCH_PATTERN = new RegExp(
  String.raw`switch\s*\(\s*(${NARROWED_EXPRESSION})\??\.state\s*\)`,
  "gu",
);
const KNOWN_CASE_PATTERN = /case\s*["']known["']/u;

function knownNarrowings(source: string): ReadonlySet<string> {
  const narrowed = new Set<string>();
  for (const pattern of KNOWN_NARROWING_PATTERNS) {
    for (const match of source.matchAll(pattern)) {
      narrowed.add(match[1]!.replaceAll("?.", "."));
    }
  }
  if (KNOWN_CASE_PATTERN.test(source)) {
    for (const match of source.matchAll(KNOWN_SWITCH_PATTERN)) {
      narrowed.add(match[1]!.replaceAll("?.", "."));
    }
  }
  return narrowed;
}

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Clients read projected Known values through runtime selectors." },
  },
  create(context) {
    const path = context.filename.replaceAll("\\", "/");
    if (
      !/(?:^|\/)apps\/(?:web|mobile)\/src\/.+\.tsx?$/u.test(path) ||
      /\.test\.tsx?$/u.test(path)
    ) {
      return {};
    }
    return {
      Program(node) {
        const source = context.sourceCode.text;
        for (const expression of knownNarrowings(source)) {
          const segments = expression
            .split(".")
            .map((segment) => segment.replaceAll("$", String.raw`\$`));
          const valueRead = new RegExp(
            String.raw`(?<![\w$.])${segments.join(String.raw`\??\.`)}\??\.value(?![\w$])`,
            "u",
          );
          if (valueRead.test(source)) {
            context.report({ node, message: `Read ${expression}.value in the runtime selector.` });
          }
        }
      },
    };
  },
});
