import { Schema } from "effect";
import { HqMateServiceAsk } from "@t3tools/shared/hqStream";
import { expect, it } from "vite-plus/test";
import { mateServiceAsks, askedServiceName } from "./mateServiceAsks.ts";

const decodeAsk = Schema.decodeUnknownSync(HqMateServiceAsk);
const cache = {
  id: "a",
  hostname: "cache",
  type: "valkey@7.2",
  answer: "asked",
  change: { number: 4, title: "Faster search" },
} as const;
const db = {
  id: "b",
  hostname: "postgresql",
  type: "postgresql@18",
  answer: "asked",
  change: { number: 5, title: "Save orders" },
} as const;
const own = { answersServices: true } as const;

// witness: packages/client-runtime/src/zerops/mateServiceAsks.ts | const plural = selected.length > 1; → const plural = selected.length > 2;
it("ZV-ASKWORDS: A service ask names the products, changes and billing before Create and explains a failed creation before Try again", () => {
  const one = mateServiceAsks(
    { ...own, serviceAsks: [{ ...cache, failed: "No capacity" }] },
    "Wren",
  );
  expect(one).toMatchObject({
    state: "open",
    title: "Wren's merged app needs cache (Valkey 7.2)",
    failures: ["Zerops could not create cache (Valkey 7.2): No capacity"],
    label: "Try again",
  });
  expect(one?.remark).toContain("#4 “Faster search” added it.");
  const both = mateServiceAsks({ ...own, serviceAsks: [cache, db] }, "Wren");
  expect(both).toMatchObject({
    title: "Wren's merged app needs cache (Valkey 7.2) and PostgreSQL 18",
    badge: "Needs 2 services",
    remark:
      "#4 and #5 added them. They would run in Wren's Zerops project, and Zerops bills for them. Until then the merged app stays on its last version.",
  });
});

// witness: packages/client-runtime/src/zerops/mateServiceAsks.ts | selected.every(({ answer }) => answer === "asked" || answer === "not_now") → selected.length > 0
it("ZV-ASKRIGHT: A reader without permission or with an unfamiliar answer sees the need without a press", () => {
  const viewer = mateServiceAsks({ serviceAsks: [cache] }, "Wren");
  expect(viewer?.remark).toContain("Wren's owner can create it.");
  expect(viewer?.create).toBeUndefined();
  const unknown = mateServiceAsks(
    { ...own, serviceAsks: [decodeAsk({ ...db, answer: "later" }), cache] },
    "Wren",
  );
  expect(unknown?.state).toBe("open");
  expect(unknown?.create).toBeUndefined();
  expect(unknown?.notNow).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateServiceAsks.ts | const selected = open.length ? open : declined.length ? declined : creating; → const selected = open.length ? all : declined.length ? declined : creating;
it("ZV-ASKIDS: Both presses cover only unanswered ids, then Create covers declined ids alone while approved services show as creating", () => {
  const busy = { id: "c", hostname: "worker", type: "", answer: "create" } as const;
  const later = { ...db, answer: "not_now" } as const;
  const ask = (serviceAsks: ReadonlyArray<HqMateServiceAsk>) =>
    mateServiceAsks({ ...own, serviceAsks }, "Wren");
  expect(ask([cache, busy, later, { ...db, id: "d" }])).toMatchObject({
    create: { answer: "create", asks: ["a", "d"] },
    notNow: { answer: "not_now", asks: ["a", "d"] },
    remark: expect.stringContaining("Creating worker"),
  });
  expect(ask([busy, later])).toMatchObject({
    state: "declined",
    create: { answer: "create", asks: ["b"] },
  });
  expect(ask([later])?.notNow).toBeUndefined();
  expect(ask([busy])).toMatchObject({ state: "creating", badge: "Creating worker" });
  expect(ask([busy])?.create).toBeUndefined();
  expect(ask([])).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/mateServiceAsks.ts | .slice(0, 50) → .slice(0)
it("ZV-ASKMANY: One press answers the fifty asks HQ takes at once, the rest stay asked; breaks: HQ refuses the answer to fifty-one", () => {
  const serviceAsks = Array.from({ length: 51 }, (_, at) => ({ ...cache, id: String(at) }));
  expect(mateServiceAsks({ ...own, serviceAsks }, "Wren")?.create?.asks).toHaveLength(50);
});

// witness: packages/client-runtime/src/zerops/serviceTypeWords.ts | return unsaid || type.startsWith("swarm") → return unsaid
it('ZV-POOLWORDS: A pool reads as a container pool with no version; breaks: a person is asked to allow "apppool (swarm 1)"', () => {
  expect(askedServiceName({ hostname: "apppool", type: "swarm@1" })).toBe(
    "apppool (Container pool)",
  );
});
