import { RegistryContext } from "@effect/atom-react";
import { makeAccountStore, type OperationExecutor } from "@t3tools/client-runtime/data";
import { liveZerops, ORG } from "@t3tools/client-runtime/data/fixtures";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vite-plus/test";
import { kitExecutors } from "~/design/mount";
import { AccountDataContext, type AccountData } from "~/zerops/accountData";
import { accountOperations, AccountOperationsContext } from "~/zerops/accountOperations";
import { closeAccountLifetime, openAccountLifetime } from "~/zerops/accountLifetime";
import { useFlowVerbs, type FlowVerbs } from "~/zerops/flowVerbs";
import type { ZeropsProjectFlow } from "~/zerops/projectFlows";

const said = "It isn't confirmed whether this finished. Check the project before trying again.";

function keptStorage() {
  const values = new Map<string, string>();
  const localStorage = {
    get length() {
      return values.size;
    },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (name: string) => values.get(name) ?? null,
    setItem: (name: string, value: string) => void values.set(name, value),
    removeItem: (name: string) => void values.delete(name),
  };
  return localStorage;
}

async function lostAnswers(
  run: (page: {
    readonly sent: ReadonlyArray<string>;
    readonly read: () => FlowVerbs | undefined;
    readonly rollBack: (tag: string) => ReturnType<FlowVerbs["rollBack"]> | undefined;
  }) => Promise<void>,
  storage: { readonly localStorage?: unknown } = {},
  settlePress: OperationExecutor["settlePress"] = () => Effect.fail("retry" as const),
) {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  for (const input of liveZerops({ running: [] })) store.dispatch(input);
  const sent: string[] = [];
  const submit: OperationExecutor["submit"] = (id) => {
    sent.push(id);
    return Effect.fail({ outcome: "uncertain-acceptance", message: "No answer." });
  };
  const operations = accountOperations(store, registry, {
    ...kitExecutors,
    hq: { ...kitExecutors.hq, submit, settlePress },
  });
  const page = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), { document: new EventTarget(), ...storage }),
  });
  if ("localStorage" in storage) openAccountLifetime("viewer");
  const stop = operations.observePresses(ORG, "https://hq.invalid");
  let verbs: FlowVerbs | undefined;
  function Verbs() {
    verbs = useFlowVerbs();
    return null;
  }
  const read = () => {
    renderToStaticMarkup(
      <RegistryContext value={registry}>
        <AccountDataContext value={{ orgId: ORG, data: store.data } as AccountData}>
          <AccountOperationsContext value={operations}>
            <Verbs />
          </AccountOperationsContext>
        </AccountDataContext>
      </RegistryContext>,
    );
    return verbs;
  };
  const flow = {
    groupId: "shop",
    release: {},
  } as unknown as ZeropsProjectFlow;
  const wait = globalThis.setTimeout;
  // The waits between the sends are passed over.
  globalThis.setTimeout = ((then: () => void) => wait(then, 0)) as typeof setTimeout;
  try {
    await run({ sent, read, rollBack: (tag) => read()?.rollBack(flow, tag, "rb1.x") });
  } finally {
    stop();
    if ("localStorage" in storage) await closeAccountLifetime();
    if (page) Object.defineProperty(globalThis, "window", page);
    else Reflect.deleteProperty(globalThis, "window");
    globalThis.setTimeout = wait;
  }
}

// witness: apps/web/src/zerops/flowVerbs.ts | await operations.press(intent(orgId)) → await operations.submit(intent(orgId))
it("CDS-VERB-AGAIN: A roll back pressed again after its answer was lost goes to HQ as the same request; breaks: the second press makes a second roll back of a production that already went back", () =>
  lostAnswers(async ({ rollBack, sent }) => {
    expect(await rollBack("v0.1.55")).toMatchObject({ ok: false, reason: said });
    expect(await rollBack("v0.1.55")).toMatchObject({ ok: false, reason: said });
    expect(new Set(sent).size).toBe(1);
  }));

// witness: apps/web/src/zerops/flowVerbs.ts | if (says && own) → if (says)
it("CDS-VERB-HELD: A roll back held behind an unconfirmed one is told so, and the project's page keeps the earlier one's word; breaks: the page says a hold for as long as it is open, though it has passed", () => {
  return lostAnswers(
    async ({ rollBack, read, sent }) => {
      const held = "Another release or roll back isn't confirmed yet. Try again once it is.";
      expect(await rollBack("v0.1.55")).toMatchObject({ ok: false, reason: said });
      expect(await rollBack("v0.1.54")).toMatchObject({ ok: false, reason: held });
      expect(read()?.trouble).toBe(said);
      expect(new Set(sent).size).toBe(1);
    },
    { localStorage: keptStorage() },
  );
});

// witness: apps/web/src/zerops/flowVerbs.ts | operations.readProgress(requestId).stage === "refused" → false
it("CDS-VERB-SETTLED: A roll back whose lost answer HQ then says it refused is no longer said as unconfirmed; breaks: the page keeps the red line until it is opened anew", () => {
  let settled = false;
  return lostAnswers(
    async ({ rollBack, read }) => {
      expect(await rollBack("v0.1.55")).toMatchObject({ ok: false, reason: said });
      settled = true;
      // HQ is asked again once its wait has passed.
      const later = Date.now() + 3_600_000;
      const clock = vi.spyOn(Date, "now").mockReturnValue(later);
      for (let turn = 0; turn < 20 && read()?.trouble !== null; turn++)
        await new Promise((done) => setTimeout(done, 0));
      clock.mockRestore();
      expect(read()?.trouble).toBeNull();
    },
    { localStorage: keptStorage() },
    () =>
      settled
        ? Effect.succeed({ became: "refused", code: "release_running", reason: "release_running" })
        : Effect.fail("retry" as const),
  );
});
