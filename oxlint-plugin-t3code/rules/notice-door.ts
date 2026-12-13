import { defineRule, type ESTree } from "@oxlint/plugins";

/**
 * Notices go through one door, `apps/web/src/lib/notices.ts` (design-system §9, Failures and
 * notices): the toast managers and the stacked builder of `lib/toasts.ts` are imported only by
 * the door and the kit that draws them, so no surface raises a toast of its own.
 */
const RULE_NAME = "notice-door";
const PRIVATE: ReadonlySet<string> = new Set([
  "toastManager",
  "anchoredToastManager",
  "stackedThreadToast",
]);
const SOURCE_PATH = /(?:^|\/)(apps\/web\/src\/.+)$/u;
const MAY_IMPORT =
  /^apps\/web\/src\/(?:lib\/notices\.ts|lib\/toasts\.ts|components\/ui\/toast\.tsx|kit\/)/u;
const TEST_PATH =
  /(?:^|\/)(?:__tests__\/|__fixtures__\/|testing\/|[^/]+\.(?:test|spec|bench|browser)\.[cm]?[jt]sx?$)/u;
const TOASTS_MODULE = /(?:^|\/)lib\/toasts(?:\.ts)?$/u;
const MESSAGE =
  "Raise a notice through the notice door (noticeDoor from ~/lib/notices); a press's own failure shows in place under its press.";

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Reach the toast managers only through the notice door." },
  },
  create(context) {
    const path = SOURCE_PATH.exec(context.filename.replaceAll("\\", "/"))?.[1];
    if (path === undefined || MAY_IMPORT.test(path) || TEST_PATH.test(path)) return {};
    return {
      ImportDeclaration(node: ESTree.ImportDeclaration) {
        if (!TOASTS_MODULE.test(String(node.source.value))) return;
        for (const specifier of node.specifiers) {
          if (specifier.type !== "ImportSpecifier") continue;
          const imported =
            specifier.imported.type === "Identifier"
              ? specifier.imported.name
              : String(specifier.imported.value);
          if (PRIVATE.has(imported))
            context.report({ node: specifier, message: `[${RULE_NAME}] ${MESSAGE}` });
        }
      },
    };
  },
});
