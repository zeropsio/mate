import { defineRule, type ESTree } from "@oxlint/plugins";
import {
  formatFindingMessage,
  loadExceptionLedger,
  normalizeFingerprint,
  shouldReportLedgered,
} from "../exceptions.ts";

/**
 * A verdict is drawn from its owner's draw state, never folded from its kind: `x.kind === "allowed"`
 * (or `!==`) turns not read yet, unreadable and refused into one no (the read states,
 * `docs/engineering-rules.md`: unreadable is never none). The owner exports the state a screen
 * draws (offered, held, no); a new fold anywhere is refused. The folds that stood when the rule
 * landed are its ledger, one refactoring's countdown (`migrations.ts`).
 */
const RULE = "no-allowed-fold";
const ledger = loadExceptionLedger(RULE);
const KIND = "allowed-fold";
const TEST_FILE =
  /(?:^|\/)(?:__tests__|__fixtures__|testing)\/|\.(?:test|spec|bench)\.[cm]?[jt]sx?$/u;

const isKindRead = (node: ESTree.Node): boolean =>
  node.type === "MemberExpression" &&
  !node.computed &&
  node.property.type === "Identifier" &&
  node.property.name === "kind";

const isAllowed = (node: ESTree.Node): boolean =>
  node.type === "Literal" && node.value === "allowed";

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Draw a verdict from its owner's draw state, never by folding its kind to allowed.",
    },
  },
  create(context) {
    const path = /(?:^|\/)((?:apps|packages)\/[^/]+\/src\/.*\.[cm]?[jt]sx?)$/u.exec(
      context.filename.replaceAll("\\", "/"),
    )?.[1];
    if (path === undefined || TEST_FILE.test(path)) return {};
    return {
      BinaryExpression(node) {
        if (node.operator !== "===" && node.operator !== "!==") return;
        const { left, right } = node;
        if (!((isKindRead(left) && isAllowed(right)) || (isAllowed(left) && isKindRead(right))))
          return;
        const key = {
          path,
          kind: KIND,
          fingerprint: normalizeFingerprint(context.sourceCode.getText(node)),
        };
        const ledgered = ledger.has(key);
        if (ledgered && !shouldReportLedgered()) return;
        context.report({
          node,
          message: formatFindingMessage({
            ruleName: RULE,
            kind: KIND,
            fingerprint: key.fingerprint,
            ledgered,
            summary:
              'A verdict folded to "allowed" draws not read yet and unreadable as a no: draw the state its owner exports (offered, held, no) instead.',
          }),
        });
      },
    };
  },
});
