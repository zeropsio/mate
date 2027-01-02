import { accountReadsAtom, makeAccountStore } from "@t3tools/client-runtime/data";
import { fixtureOrganization, ORG, seedHqNavigation } from "@t3tools/client-runtime/data/fixtures";
import { ConversationId, EnvironmentId, RunId } from "@t3tools/contracts";
import type { MateLiveView, NavigationConversationRow } from "@t3tools/shared/hqMates";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { aheadShell } from "./aheadConversation";
import { followsShells, mateRunningChatsAtom } from "./mateActivityAtoms";

const at = Date.parse("2027-01-02T09:00:00Z");
const environmentId = EnvironmentId.make("mate-env");
const ATTENTION = {
  source: { kind: "environment", environmentId, startedAt: "2027-01-02T08:00:00Z" },
  mainThreadId: null,
  lastThreadId: null,
  working: 0,
  waiting: 0,
  results: [],
  questions: [],
};

const row = (id: string, subject: string | null, works: boolean): NavigationConversationRow => ({
  conversationId: ConversationId.make(id),
  agent: null,
  state: works ? { kind: "working", since: at, waitsOnHelpers: false } : { kind: "idle" },
  activeRunId: works ? RunId.make(`${id}-run`) : null,
  latestRun: null,
  subject,
  snippet: null,
  at,
  askedAt: at,
});

/** What the page reads of a Mate HQ relays with these conversations alone. */
function relayed(rows: ReadonlyArray<NavigationConversationRow>, mainConversation: string | null) {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  registry.set(accountReadsAtom, {
    data: store.data,
    organization: fixtureOrganization(ORG),
    demandDetail: () => () => {},
    renewHeld: () => {},
  });
  const mate = {
    presence: { link: "online", overview: "live", overviewAt: null },
    identity: { environmentId },
    mainConversation,
    conversations: rows,
  } as unknown as MateLiveView;
  seedHqNavigation(store, ORG, { mates: { mate }, attention: { mate: ATTENTION as never } });
  return registry;
}

// witness: apps/web/src/zerops/mateActivityAtoms.ts | title?.trim() || activity.task → title?.trim()
it("CDS-RUNTITLES: A running conversation is named by what it was asked, whichever of the Mate's it is; breaks: the list of running work names a conversation wrongly or leaves one out", () => {
  const registry = relayed(
    [
      row("main", "Add a login page", true),
      row("other", "Fix the footer", true),
      row("rests", "Old", false),
    ],
    "main",
  );
  const chats = registry.get(mateRunningChatsAtom("mate"));
  expect(chats.map(({ ref, title }) => [ref.threadId, title])).toEqual([
    ["main", "Add a login page"],
    ["other", "Fix the footer"],
  ]);
  registry.dispose();
});

// witness: apps/web/src/zerops/aheadConversation.ts | title: row.subject ?? "New thread", → title: "New thread",
it("CDS-AHEADROW: A Mate's own conversation opens under what it was asked before the Mate answers, and no other conversation does; breaks: the header is empty until the Mate wakes", () => {
  const rows = [row("main", "Add a login page", false), row("other", "Fix the footer", false)];
  const shellOf = (main: string | null, id: string) => {
    const registry = relayed(rows, main);
    const shell = registry.get(aheadShell(`${environmentId}/${id}`));
    registry.dispose();
    return shell === null ? null : { id: shell.id, title: shell.title };
  };
  expect(shellOf("main", "main")).toEqual({ id: "main", title: "Add a login page" });
  expect(shellOf("main", "other")).toBeNull();
  expect(shellOf(null, "main")).toBeNull();
});

// witness: apps/web/src/zerops/mateActivityAtoms.ts | ? followed || status === "live" → ? true
it("CDS-SHELLKEPT: A Mate's row says what HQ relays until the page's own socket to the Mate has answered, and keeps its own word through a replacement socket; breaks: a row whose run just ended says an older answer for a moment", () => {
  expect([
    followsShells("connected", "cached", false),
    followsShells("connected", "synchronizing", false),
    followsShells("connected", "live", false),
    followsShells("reconnecting", "cached", false),
    followsShells("reconnecting", "synchronizing", true),
    followsShells("connected", "synchronizing", true),
    followsShells("offline", "live", true),
  ]).toEqual([false, false, true, false, true, true, false]);
});
