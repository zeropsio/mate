import type { SessionView } from "@zerops/session/session.model";
import { expect, it } from "vite-plus/test";

import { noRenewalUnderWay } from "./sessionRenewal";

const now = Date.parse("2026-01-01T00:00:00Z");
const endingIn = (minutes: number) =>
  ({ expiresAt: new Date(now + minutes * 60_000).toISOString() }) as SessionView;

// witness: apps/web/src/zerops/sessionRenewal.ts | if (view === null || Date.parse(view.expiresAt) - now > RENEWED_WITHIN_MS) return; → if (view !== undefined) return;
it("CDS-MAYLEAVE: A page may leave at once while the session has long to go, and with one near its end only after the renewed one came; breaks: the reload after a deploy signs the person out of every Zerops app.", async () => {
  const order: string[] = [];
  let renewed: (view: SessionView | null) => void = () => undefined;
  const client = (minutes: number) => ({
    ready: () => Promise.resolve(endingIn(minutes)),
    changes: (hear: typeof renewed) => {
      renewed = hear;
      return () => undefined;
    },
  });
  await noRenewalUnderWay(client(60), now).then(() => order.push("left"));
  const near = noRenewalUnderWay(client(10), now).then(() => order.push("left"));
  for (let turn = 0; turn < 20; turn++) await new Promise((resolve) => setImmediate(resolve));
  order.push("renewed");
  renewed(endingIn(60));
  await near;
  expect(order).toEqual(["left", "renewed", "left"]);
});
