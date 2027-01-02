import { defineRule, type ESTree } from "@oxlint/plugins";
import * as Option from "effect/Option";

import {
  formatFindingMessage,
  loadExceptionLedger,
  normalizeFingerprint,
  shouldReportLedgered,
} from "../exceptions.ts";
import { compactSyntax } from "./boundaries.ts";
import { getPropertyName, resolveVariable, unwrapExpression } from "../utils.ts";

/**
 * Data a source answered never lands in browser storage: it lives in memory, in the store, and a
 * reload reads it again. Browser storage holds what the person chose and typed and how they sign
 * in. Every use of `localStorage`, `sessionStorage`, IndexedDB, a `storage` event, the app's own
 * storage helpers and zustand's `persist` (local storage by default)
 * is reported outside the modules allowed below.
 */
const RULE_NAME = "no-remote-data-in-browser-storage";
const LEDGER_DIRECTORY_ENV = "T3CODE_BROWSER_STORAGE_LEDGER_DIRECTORY";
const SCOPE_MARKERS = ["/apps/web/src/", "/packages/client-runtime/src/"] as const;
const TEST_FILE_PATTERN =
  /(?:^|\/)(?:__tests__\/|__fixtures__\/|testing\/|[^/]+\.(?:test|spec|bench)\.[cm]?[jt]sx?$)/u;

/**
 * The modules that may touch browser storage, each for what the person chose or typed, or for how
 * they sign in, never for what a source answered. A new module joins by review, by kind.
 */
const ALLOWED_MODULES: ReadonlySet<string> = new Set([
  // The storage helpers themselves.
  "apps/web/src/hooks/useLocalStorage.ts",
  "apps/web/src/lib/storedState.ts",
  "apps/web/src/zerops/accountLifetime.ts",
  // Sign-in: sessions, a trip through HQ's request, the sign-in return path and kept tokens.
  "apps/web/src/zerops/storage.ts",
  "apps/web/src/zerops/ZeropsSessionProvider.tsx",
  // A chat account link's code, carried from its address across a sign-in (never a source's answer).
  "apps/web/src/zerops/chatLinkCode.ts",
  // A trip to GitHub the person pressed on an origin card, carried across GitHub's pages so the
  // pick made before leaving runs on return (design D1/D2: in the browser, never in HQ).
  "apps/web/src/components/zerops/github/githubTripPress.ts",
  "apps/web/src/zerops/keptSessions.ts",
  "packages/client-runtime/src/zerops/hq/browserKey.ts",
  // The first frame follows whether this browser holds a session, never what a source said.
  "apps/web/src/zerops/bootFrame.ts",
  // The tab's reads of the kept sign-in and organization, for the app and the page's boot entry.
  "apps/web/src/zerops/tabSelection.ts",
  // The first frame names the account's Mates as its last visit had HQ name them, until HQ's
  // answer replaces them: a reload paints nothing it takes back (the owner's rule).
  "apps/web/src/zerops/mateIdentityMemory.ts",
  // The first frame draws the person as their last visit had Zerops name them, on the session
  // host's answer and until Zerops' answer replaces them; it opens nothing (the owner's rule).
  "apps/web/src/zerops/personMemory.ts",
  // The model picker names and lists the models a Mate last offered until that Mate answers, which
  // replaces them; no message goes on them.
  "apps/web/src/zerops/modelMemory.ts",
  // A design's canvas draws what its view last showed (one picture of its pages, no text) until its
  // Mate's answer is drawn; nothing is edited or sent on it, and it is the account's alone.
  "apps/web/src/zerops/designs/designMemory.ts",
  // Drafts: unsent composer text and stashed prompts.
  "apps/web/src/zerops/draftStorage.ts",
  // The person turned notifications on in this browser, and the id this browser is kept under.
  "apps/web/src/zerops/bellDevice.ts",
  "apps/web/src/composerDraftStore.ts",
  // Which messages the person pressed here to take back, by id: never their words.
  "apps/web/src/composerTakeBack.ts",
  "apps/web/src/promptStashStore.ts",
  // The file a person pasted whose cropped picture stands in an unsent draft, until no draft does.
  "apps/web/src/lib/composerOriginals.ts",
  // Unsent notes on a change's pages on the canvas (its sent ones and their elements stay in memory).
  "apps/web/src/components/zerops/designs/review/reviewNotes.ts",
  // What the person drew on a design until their Mate holds it (its steps), and the tab's own mark
  // that ends its seat; the design itself stays the Mate's.
  "apps/web/src/zerops/designs/unsentSteps.ts",
  // Preferences: layout, theme, order, filters, dismissed hints, settings.
  "apps/web/src/appearanceFonts.ts",
  "apps/web/src/clientPersistenceStorage.ts",
  "apps/web/src/components/AppSidebarLayout.tsx",
  "apps/web/src/components/ChatView.tsx",
  "apps/web/src/components/ThreadTerminalDrawer.tsx",
  "apps/web/src/components/files/FilePreviewPanel.tsx",
  "apps/web/src/components/settings/SettingsPanels.logic.ts",
  "apps/web/src/components/settings/SettingsPanels.tsx",
  "apps/web/src/components/ui/sidebar.tsx",
  "apps/web/src/components/usage/usagePagePreferences.ts",
  "apps/web/src/components/zerops/designs/designPreferences.ts",
  "apps/web/src/design/sidebarHarness.tsx",
  "apps/web/src/diffPanelStore.ts",
  "apps/web/src/editorPreferences.ts",
  "apps/web/src/hooks/useResizableWidth.ts",
  "apps/web/src/hooks/useTheme.ts",
  "apps/web/src/lib/threadSidebarWidth.ts",
  "apps/web/src/providerUpdateDismissal.ts",
  "apps/web/src/remoteOpen.ts",
  "apps/web/src/rightPanelStore.ts",
  "apps/web/src/terminalUiStateStore.ts",
  "apps/web/src/uiStateStore.ts",
  "apps/web/src/zerops/collapsedProjects.ts",
  "apps/web/src/zerops/composerReviewDismissal.ts",
  "apps/web/src/zerops/mateScope.ts",
  "apps/web/src/zerops/platformProjects.ts",
  "apps/web/src/zerops/projectOrderPreference.ts",
  // Own-action records: what this browser itself did or owes, never a copy of a source's answer.
  "apps/web/src/lib/backgroundActivityReporter.ts",
  "apps/web/src/lib/newVersion.ts",
  // Which build this browser last told HQ an opening of.
  "apps/web/src/zerops/openMarks.ts",
  "apps/web/src/lib/staleChunk.ts",
  // Which of its own errors this tab told HQ's log of (name and place in our code, no words).
  "apps/web/src/zerops/browserErrors.ts",
  // What each conversation's agent was told its production and stage answer on, as digests: what
  // this browser said, never the addresses a source answered.
  "apps/web/src/zerops/addressTurnMemory.ts",
  // Which messages this browser sent or took back, by id: what the person did here, never their words.
  "apps/web/src/composerWordsBack.ts",
  // Which drafts' Send was pressed as their page went, for a minute: a press, never the words.
  "apps/web/src/composerHeldSends.ts",
  // Which presses on a change this browser sent and has no answer to, by id and the change: what
  // the person did here, never their words nor HQ's answer.
  "apps/web/src/zerops/pressWindow.ts",
  // The names an inviter typed for invitations not joined yet, and whether a welcome was said.
  "apps/web/src/zerops/invitationMemory.ts",
  // Which Mates' conversations this browser opened last, by id: what the person did here.
  "apps/web/src/zerops/matesOpened.ts",
  // Which organizations this browser opened last, by membership: what the person did here.
  "apps/web/src/zerops/organizationsOpened.ts",
  "apps/web/src/zerops/diagnostics.ts",
  // The person turned on, by an address, a call that sees a window they share.
  "apps/web/src/zerops/voice/call/callSight.ts",
]);

const ledger = loadExceptionLedger(RULE_NAME, globalThis.process.env[LEDGER_DIRECTORY_ENV]);

const coveredPath = (filename: string): string | undefined => {
  const normalized = `/${filename.replaceAll("\\", "/")}`;
  for (const marker of SCOPE_MARKERS) {
    const index = normalized.lastIndexOf(marker);
    if (index === -1) continue;
    const path = normalized.slice(index + 1);
    return TEST_FILE_PATTERN.test(path) || ALLOWED_MODULES.has(path) ? undefined : path;
  }
  return undefined;
};

/** The browser's storage globals. */
const STORAGE_GLOBALS: ReadonlySet<string> = new Set([
  "localStorage",
  "sessionStorage",
  "indexedDB",
]);
/** The app's own storage helpers, each a front for one of those globals. */
const STORAGE_HELPERS: ReadonlySet<string> = new Set([
  "accountLocalStorage",
  "accountDraftStorage",
  "createDraftStorage",
  "browserZeropsStorage",
  "getLocalStorageItem",
  "setLocalStorageItem",
  "removeLocalStorageItem",
  "storedStore",
  "storedValue",
  "useLocalStorage",
]);
const GLOBAL_OBJECTS: ReadonlySet<string> = new Set(["globalThis", "window", "self"]);

const STORED_IN_MEMORY =
  "Source data stays out of browser storage: hold it in the store; storage keeps preferences, drafts and sign-in.";

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Browser storage holds preferences, drafts and sign-in only; data a source answered is held in memory.",
    },
  },
  create(context) {
    const path = coveredPath(context.filename);
    if (path === undefined) return {};

    // Existing tab intent port: only account-keyed opaque input, never a source result.
    // Keep this scoped to the typed record until its codec moves; the rest of this file is guarded.
    const ownIntentUse = (reference: ESTree.Node): boolean => {
      if (path !== "apps/web/src/zerops/environmentPorts.ts") return false;
      let declaration: ESTree.Node | null = reference;
      while (declaration !== null && declaration.type !== "VariableDeclarator")
        declaration = declaration.parent;
      // A nested key declaration belongs to the same object, so find the enclosing intent binding.
      while (declaration !== null) {
        if (
          declaration.type === "VariableDeclarator" &&
          declaration.id.type === "Identifier" &&
          declaration.id.name === "intentStorage"
        )
          break;
        declaration = declaration.parent;
      }
      if (declaration?.type !== "VariableDeclarator") return false;
      const contract = compactSyntax(context, declaration.id);
      if (!contract.includes('AccountEnvironmentPorts["intents"]')) return false;
      const member = reference.parent;
      const call = member?.parent;
      if (
        member?.type !== "MemberExpression" ||
        call?.type !== "CallExpression" ||
        call.callee !== member
      )
        return false;
      const method = getPropertyName(member.property).pipe(Option.getOrUndefined);
      const key = call.arguments[0];
      if (key?.type !== "Identifier" || key.name !== "key") return false;
      const keyBinding = resolveVariable(context, key)?.defs[0]?.node;
      if (
        keyBinding?.type !== "VariableDeclarator" ||
        keyBinding.init === null ||
        compactSyntax(context, keyBinding.init) !== 'accountStorageKey("container-intents.v1")'
      )
        return false;
      if (method === "getItem" || method === "removeItem") return call.arguments.length === 1;
      if (method !== "setItem" || call.arguments.length !== 2) return false;
      const value = call.arguments[1];
      if (value?.type !== "Identifier" || value.name !== "value") return false;
      const binding = resolveVariable(context, value);
      return (
        binding?.defs[0]?.type === "Parameter" &&
        binding.references.every((reference) => !reference.isWrite())
      );
    };

    const textOf = (node: ESTree.Node): string => context.sourceCode.getText(node);

    const report = (node: ESTree.Node, fingerprintText: string) => {
      const kind = node.type;
      const fingerprint = normalizeFingerprint(fingerprintText);
      const ledgered = ledger.has({ path, kind, fingerprint });
      if (ledgered && !shouldReportLedgered()) return;
      context.report({
        node,
        message: formatFindingMessage({
          ruleName: RULE_NAME,
          summary: STORED_IN_MEMORY,
          kind,
          fingerprint,
          ledgered,
        }),
      });
    };

    /**
     * Reports a storage reference at the use it is put to: `storage.getItem(KEY)` or
     * `helper(KEY, …)` as that call, keyed by its first argument, or the bare reference where it is
     * passed on.
     */
    const reportUse = (reference: ESTree.Node) => {
      if (ownIntentUse(reference)) return;
      const parent = reference.parent;
      if (parent?.type === "CallExpression" && parent.callee === reference) {
        const key = parent.arguments[0];
        return report(parent, `${textOf(reference)}(${key === undefined ? "" : textOf(key)})`);
      }
      if (
        parent?.type === "MemberExpression" &&
        parent.object === reference &&
        parent.parent?.type === "CallExpression" &&
        parent.parent.callee === parent
      ) {
        const call = parent.parent;
        const key = call.arguments[0];
        return report(call, `${textOf(parent)}(${key === undefined ? "" : textOf(key)})`);
      }
      report(reference, textOf(reference));
    };

    return {
      CallExpression(node) {
        const callee = Option.getOrUndefined(unwrapExpression(node.callee));
        const method =
          callee?.type === "MemberExpression" && !callee.computed
            ? Option.getOrUndefined(getPropertyName(callee.property))
            : callee?.type === "Identifier"
              ? callee.name
              : undefined;
        const [event] = node.arguments;
        if (
          method === "addEventListener" &&
          event?.type === "Literal" &&
          event.value === "storage"
        ) {
          report(node, `${textOf(node.callee)}("storage")`);
        }
      },
      ImportDeclaration(node) {
        if (node.importKind === "type") return;
        const source = String(node.source.value);
        if (source !== "zustand/middleware") return;
        for (const specifier of node.specifiers) {
          if (
            specifier.type === "ImportSpecifier" &&
            specifier.importKind !== "type" &&
            specifier.imported.type === "Identifier" &&
            specifier.imported.name === "persist"
          ) {
            report(specifier, `${source} persist`);
          }
        }
      },
      Identifier(node) {
        const global = STORAGE_GLOBALS.has(node.name);
        if (!global && !STORAGE_HELPERS.has(node.name)) return;
        const parent = node.parent;
        if (parent?.type === "MemberExpression" && parent.property === node && !parent.computed) {
          return;
        }
        if (parent?.type.startsWith("Import") || parent?.type.startsWith("Export")) return;
        const definitions = resolveVariable(context, node)?.defs ?? [];
        const used = global
          ? definitions.length === 0
          : definitions.length === 1 && definitions[0]?.type === "ImportBinding";
        if (used) reportUse(node);
      },
      MemberExpression(node) {
        if (node.computed) return;
        const name = Option.getOrUndefined(getPropertyName(node.property));
        if (name === undefined || !STORAGE_GLOBALS.has(name)) return;
        const object = Option.getOrUndefined(unwrapExpression(node.object));
        if (object?.type !== "Identifier" || !GLOBAL_OBJECTS.has(object.name)) return;
        reportUse(node);
      },
    };
  },
});
