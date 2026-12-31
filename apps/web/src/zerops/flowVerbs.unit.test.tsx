import { RegistryContext } from "@effect/atom-react";
import { makeAccountStore, type OperationExecutor } from "@t3tools/client-runtime/data";
import { liveZerops, ORG } from "@t3tools/client-runtime/data/fixtures";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";
import { kitExecutors } from "~/design/mount";
import { AccountDataContext, type AccountData } from "~/zerops/accountData";
import { accountOperations, AccountOperationsContext } from "~/zerops/accountOperations";
import { useFlowVerbs, type FlowVerbs } from "~/zerops/flowVerbs";
import type { ZeropsProjectFlow } from "~/zerops/projectFlows";

// witness: apps/web/src/zerops/flowVerbs.ts | await operations.press(intent(orgId)) → await operations.submit(intent(orgId))
it("CDS-VERB-AGAIN: A roll back pressed again after its answer was lost goes to HQ as the same request; breaks: the second press makes a second roll back of a production that already went back", async () => {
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
    hq: { ...kitExecutors.hq, submit, settlePress: () => Effect.fail("retry" as const) },
  });
  const page = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), { document: new EventTarget() }),
  });
  const stop = operations.observePresses(ORG, "https://hq.invalid");
  let verbs: FlowVerbs | undefined;
  function Verbs() {
    verbs = useFlowVerbs();
    return null;
  }
  const press = async () => {
    renderToStaticMarkup(
      <RegistryContext value={registry}>
        <AccountDataContext value={{ orgId: ORG, data: store.data } as AccountData}>
          <AccountOperationsContext value={operations}>
            <Verbs />
          </AccountOperationsContext>
        </AccountDataContext>
      </RegistryContext>,
    );
    return verbs?.rollBack(flow, "v0.1.55", "rb1.x");
  };
  const flow = {
    groupId: "shop",
    release: {},
  } as unknown as ZeropsProjectFlow;
  const wait = globalThis.setTimeout;
  // The waits between the sends are passed over.
  globalThis.setTimeout = ((then: () => void) => wait(then, 0)) as typeof setTimeout;
  try {
    const said = "It isn't confirmed whether this finished. Check the project before trying again.";
    expect(await press()).toMatchObject({ ok: false, reason: said });
    expect(await press()).toMatchObject({ ok: false, reason: said });
    expect(new Set(sent).size).toBe(1);
  } finally {
    stop();
    if (page) Object.defineProperty(globalThis, "window", page);
    else Reflect.deleteProperty(globalThis, "window");
    globalThis.setTimeout = wait;
  }
});
