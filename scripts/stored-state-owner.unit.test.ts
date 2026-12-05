import storedStateOwner from "@t3tools/oxlint-plugin-t3code/rules/stored-state-owner";
import { parseSync, Visitor, type VisitorObject } from "oxc-parser";
import { expect, it } from "vite-plus/test";

function reportedSources(filename: string, source: string): string[] {
  const { program, errors } = parseSync(filename, source, { range: true });
  expect(errors).toEqual([]);

  const create = storedStateOwner.create;
  if (create === undefined) throw new Error("The storage guard has no visitor.");

  const reported: string[] = [];
  const getText = (node: { range: readonly [number, number] }) => source.slice(...node.range);
  const context = {
    filename,
    sourceCode: { getText },
    report: ({ node }: { node?: Parameters<typeof getText>[0] }) => {
      if (node !== undefined) reported.push(getText(node));
    },
  } as unknown as Parameters<typeof create>[0];
  const visitor = create(context) as unknown as VisitorObject;
  new Visitor({
    ...visitor,
    CallExpression(node) {
      // Oxlint gives the rule the call as the callee's parent.
      Object.assign(node.callee, { parent: node });
      visitor.CallExpression?.(node);
    },
  }).visit(program);
  return reported;
}

// witness: oxlint-plugin-t3code/rules/stored-state-owner.ts | if (path === undefined || path === OWNER_PATH || TEST_PATH.test(path)) return {}; → if (path === undefined || TEST_PATH.test(path)) return {};
it("GA30: Lint reports browser storage bypasses outside the stored-state owner and the reviewed sites", () => {
  const composerImport =
    'import { persist, type PersistStorage, type StorageValue } from "zustand/middleware";';
  const legacyHook = 'import { useLocalStorage as useKept } from "~/hooks/useLocalStorage";';
  const legacyRead = 'import { getLocalStorageItem as readKept } from "./hooks/useLocalStorage";';
  const direct = 'localStorage.getItem("theme")';
  const session = 'window.sessionStorage.getItem?.("link")';
  const account = 'accountLocalStorage["getItem"]("width")';
  const source = [
    composerImport,
    legacyHook,
    legacyRead,
    direct,
    session,
    account,
    'import { setLocalStorageItem } from "./hooks/useLocalStorage";',
    'memory.getItem("theme");',
  ].join("\n");

  expect(reportedSources("/checkout/apps/web/src/newPreferences.ts", source)).toEqual([
    composerImport,
    legacyHook,
    legacyRead,
    direct,
    session,
    account,
  ]);
  expect(reportedSources("/checkout/apps/web/src/lib/storedState.ts", source)).toEqual([]);
  expect(reportedSources("apps/web/src/composerDraftStore.ts", composerImport)).toEqual([]);
  expect(
    reportedSources("apps/web/src/zerops/chatLinkCode.ts", "window.sessionStorage.getItem(KEPT)"),
  ).toEqual([]);
});
