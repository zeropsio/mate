import { expect, it } from "vite-plus/test";

import { accountOf } from "../__fixtures__/operations.ts";
import { readsOfState } from "../store.ts";
import { outsideProductionPress } from "./outsideProductionPress.ts";

// witness: packages/client-runtime/src/data/projections/outsideProductionPress.ts | const lifting = intent?.kind === "set-outside-production" && intent.outside === null; → const lifting = intent?.kind === "set-outside-production" && intent.outside !== null;
it("PJ172: An outside-production press is saving while its record waits, refused in HQ's words once unsent with the next press under a new request id, and a removal while it takes the statement back; breaks: Save stays offered while HQ is asked, a retry goes under a spent request id, or taking it back reads as saving an address", () => {
  const key = { orgId: "example", appId: "docs" };
  const store = accountOf([]);
  const view = () => outsideProductionPress.derive(readsOfState(store.state()), key);
  const first = view();
  expect(first).toMatchObject({ last: null, press: { kind: "idle" } });

  const intent = { kind: "set-outside-production", ...key } as const;
  store.dispatch({
    kind: "operation-recorded",
    requestId: first.next,
    intent: { ...intent, outside: { address: "https://docs.example.com" } },
  });
  expect(view()).toMatchObject({ last: first.next, press: { kind: "saving", lifting: false } });

  const reason = "HQ refused the address.";
  store.dispatch({ kind: "operation-unsent", requestId: first.next, reason });
  const refused = view();
  expect(refused).toMatchObject({ last: first.next, press: { kind: "refused", words: reason } });
  expect(refused.next).not.toBe(first.next);

  store.dispatch({
    kind: "operation-recorded",
    requestId: refused.next,
    intent: { ...intent, outside: null },
  });
  expect(view()).toMatchObject({ last: refused.next, press: { kind: "saving", lifting: true } });
});
