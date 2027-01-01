import {
  keptProjectPress,
  makeAccountStore,
  type OperationExecutor,
  type ProjectPressIntent,
} from "@t3tools/client-runtime/data";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";
import { afterAll, beforeEach, expect, it } from "vite-plus/test";
import { kitExecutors } from "~/design/mount";
import { noticeDoor } from "~/lib/notices";
import { accountLocalStorage, accountStorageKey, openAccountLifetime } from "./accountLifetime";
import { accountOperations } from "./accountOperations";
import { accountBrowser } from "./accountBrowser.testing";
import { beginCreation, tryCreationAgain } from "./creations";
import type { NewProjectAsk, NewProjectBirth, NewProjectFailure } from "./newProjectBirth";

const values = accountBrowser();
const address = "https://hq.invalid:443/";
const key = (id: string, orgId = "org") => `hq-press:https%3A%2F%2Fhq.invalid:${orgId}:${id}`;
const turn = () => new Promise<void>((resolve) => setImmediate(resolve));
/** Whatever opens over the page; a project's press opens nothing. */
let told: unknown[] = [];
const { add, close } = noticeDoor;
Object.assign(noticeDoor, {
  add: ({ description }: { description?: unknown }) => told.push(description).toString(),
  close: () => {},
});
/** The time every window here reads; only what is waited for moves. */
const NOW = 1_000_000;
const { now } = Date;
Object.assign(Date, { now: () => NOW });
afterAll(() => {
  Object.assign(noticeDoor, { add, close });
  Object.assign(Date, { now });
});

beforeEach(() => {
  told = [];
});

const TAKEN = (id: string) =>
  ({
    requestId: id,
    operationId: id,
    executor: "hq",
    affected: [],
    handles: [],
    acceptance: { kind: "accepted" },
    outcome: { kind: "succeeded", evidence: "HQ took it." },
  }) as const;
const hqId = (intent: { readonly id?: string; readonly start?: { readonly id: string } }) =>
  intent.start?.id ?? intent.id;

/** One window of the account: what it sends, what it asks HQ to settle, and what it reads. */
function tab(orgId = "org", send?: OperationExecutor["submit"]) {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const sent: Array<string | undefined> = [];
  const asked: string[] = [];
  const answers = new Map<string, (became: "done" | "refused") => void>();
  const ops = accountOperations(store, registry, {
    ...kitExecutors,
    hq: {
      ...kitExecutors.hq,
      submit: (id, intent, canSend) => {
        sent.push(hqId(intent as Parameters<typeof hqId>[0]));
        return send ? send(id, intent, canSend) : Effect.succeed(TAKEN(id));
      },
      settlePress: ({ requestId }) =>
        Effect.callback((resume) => {
          asked.push(requestId);
          answers.set(requestId, (became) =>
            resume(
              Effect.succeed(
                became === "done" ? { became } : { became, code: "not_found", reason: "not_found" },
              ),
            ),
          );
        }),
    },
  });
  return {
    ops,
    sent,
    asked,
    answers,
    /** What the things its presses act on say of them. */
    said: () =>
      [...store.state().heldPresses.values()].map(({ kind, refused }) => [
        kind,
        refused ?? "not confirmed",
      ]),
    stop: ops.observePresses(orgId, address),
  };
}
/** What a page that closed before HQ answered left in the browser. */
const left = (intent: ProjectPressIntent, sentAt = 1) => {
  const press = keptProjectPress(intent, "", sentAt);
  accountLocalStorage.setItem(key(press.requestId, press.orgId), JSON.stringify(press));
  return press;
};
const changed = (press: { readonly requestId: string }, there: boolean) => {
  const value = JSON.stringify(press);
  window.dispatchEvent(
    Object.assign(new Event("storage"), {
      key: accountStorageKey(key(press.requestId)),
      oldValue: there ? null : value,
      newValue: there ? value : null,
    }),
  );
};

const stage = (id: string) =>
  ({
    kind: "start-environment",
    orgId: "org",
    appId: "shop",
    start: { id, tier: "stage", create: { name: "Shop - Stage", access: { changes: [] } } },
  }) as const;
const move = (id: string, appId: string) =>
  ({
    kind: "start-project-move",
    orgId: "org",
    projectId: "p-1",
    id,
    to: { appId, kind: "dev" },
  }) as unknown as Extract<ProjectPressIntent, { kind: "start-project-move" }>;
const removal = (id: string, environmentId: string) =>
  ({
    kind: "start-stage-removal",
    orgId: "org",
    appId: "shop",
    name: "preview",
    id,
    deleteProject: true,
    environmentId,
  }) as const;
// witness: apps/web/src/zerops/accountOperations.ts | if (recordId === undefined) return { intent: same }; → if (recordId === undefined) return { intent };
it("CDS-PRESS-STAGE: Add Stage pressed again after a reload goes under the first press's id, and a page nobody presses on says beside Add a Stage that it is not confirmed, then nothing once HQ took it, or why HQ refused it; breaks: a second Stage is made, the reload leaves no answer, or a window opens over the page", async () => {
  left(stage("first"));
  const again = tab();
  const answer = await again.ops.submit(stage("second"));
  expect(again.sent).toEqual(["first"]);
  expect(answer.operationId).toBe("first");
  again.stop();

  left(stage("first"));
  const page = tab();
  await turn();
  expect(page.asked).toEqual(["first"]);
  expect(page.said()).toEqual([["start-environment", "not confirmed"]]);
  page.answers.get("first")?.("done");
  await turn();
  await turn();
  expect(page.sent).toEqual([]);
  expect([page.said(), told, values.size]).toEqual([[], [], 0]);
  page.stop();

  left(stage("first"));
  const refused = tab();
  await turn();
  refused.answers.get("first")?.("refused");
  await turn();
  await turn();
  const [[kind, why] = []] = refused.said();
  expect(kind).toBe("start-environment");
  expect(why).not.toBe("not confirmed");
  expect([told, values.size]).toEqual([[], 0]);
  void refused.ops.submit(stage("second"));
  await turn();
  expect(refused.said()).toEqual([]);
});

// witness: apps/web/src/zerops/accountOperations.ts | if (!(await pane.answered(requestId))) return { heldId: requestId }; → return { intent };
it("CDS-PRESS-MOVE: A move to another application waits for HQ's answer to the one before and goes under its own id, and the same move goes under the first one's; breaks: the project moves twice, or to the earlier destination", async () => {
  left(move("first", "garden"));
  const page = tab();
  await turn();
  const other = page.ops.submit(move("second", "kitchen"));
  await turn();
  expect(page.sent).toEqual([]);
  page.answers.get("first")?.("done");
  await other;
  expect(page.sent).toEqual(["second"]);
  page.stop();

  left(move("first", "garden"));
  const same = tab();
  await same.ops.submit(move("third", "garden"));
  expect(same.sent).toEqual(["first"]);
});

// witness: apps/web/src/zerops/pressWindow.ts | press.kind !== own.kind || press.subject !== own.subject) → press.kind !== own.kind)
it("CDS-PRESS-DELETE: Removing a Stage that took a removed one's name is a removal of its own, and the earlier removal stays told at its own Stage until HQ answers; breaks: the new Stage is answered with the old one's removal", async () => {
  left(removal("first", "env-old"));
  const page = tab();
  await turn();
  void page.ops.submit(removal("second", "env-new"));
  await turn();
  expect(page.sent).toEqual(["second"]);
  expect(page.said()).toEqual([["start-stage-removal", "not confirmed"]]);
  page.answers.get("first")?.("done");
  await turn();
  await turn();
  expect([page.said(), told, values.size]).toEqual([[], [], 0]);
});

const ask = (birthId: string) =>
  ({ birthId, organizationId: "org", name: "Shop" }) as unknown as NewProjectAsk;
const stopped = (birthId: string, failed: NewProjectFailure) =>
  ({ ...ask(birthId), failed }) as unknown as NewProjectBirth;

// witness: apps/web/src/zerops/creations.ts | ask: { ...refused.ask, birthId }, → ask: refused.ask,
it("CDS-PRESS-REFUSED: Try again after HQ refused a Create for good asks for it under a new id, and after a lost answer under the same one; breaks: every Try again is answered with the first refusal, or a lost Create is made twice", () => {
  const run: string[] = [];
  const begin = (birthId: string) =>
    beginCreation({
      ask: ask(birthId),
      hq: {} as never,
      now: 1,
      run: (held) => run.push(held.ask.birthId),
    });
  begin("first");
  const next = tryCreationAgain(
    stopped("first", { reason: "Add credit.", uncertain: false, code: "insufficient_credit" }),
  );
  expect(next).toBeDefined();
  expect(run).toEqual(["first", next]);
  expect(next).not.toBe("first");

  begin("lost");
  expect(
    tryCreationAgain(stopped("lost", { reason: "Not confirmed yet.", uncertain: false })),
  ).toBeUndefined();
  expect(run.slice(2)).toEqual(["lost", "lost"]);
});

// witness: apps/web/src/zerops/pressWindow.ts | misses: 0, leave, alone: true, other }; → misses: 0, leave, alone: true, other: false };
it("CDS-PRESS-ACCOUNT: A press is told in the window that made it alone, and another organization or account never sees it; breaks: a second window sends or tells it too, or another person reads the answer", async () => {
  const fresh = keptProjectPress(stage("first"), "", NOW - 15_000);
  const second = tab();
  accountLocalStorage.setItem(key("first"), JSON.stringify(fresh));
  changed(fresh, true);
  await turn();
  expect([second.asked, second.said()]).toEqual([[], []]);
  accountLocalStorage.removeItem(key("first"));
  changed(fresh, false);
  await turn();
  expect([second.asked, second.said(), told]).toEqual([[], [], []]);
  second.stop();

  left(stage("first"));
  const elsewhere = tab("other");
  await turn();
  expect(elsewhere.asked).toEqual([]);
  elsewhere.stop();
  openAccountLifetime("another");
  const stranger = tab();
  await turn();
  expect([stranger.asked, stranger.said(), told]).toEqual([[], [], []]);
  expect(values.size).toBe(1);
});
