import { expect, it } from "vite-plus/test";
import { moveMateFixtures } from "../../design/move-mate.fixtures.ts";
import { moveReview } from "./ZeropsMoveToGroupDialog.logic.ts";

const { one, two, unknown } = moveMateFixtures;
const group = { kind: "group", appId: "app", role: "dev" } as const;
const review = (fixture: typeof one | typeof two | typeof unknown) =>
  moveReview(group, "Shop", fixture.name, fixture.offers, fixture.live);

// witness: apps/web/src/components/zerops/ZeropsMoveToGroupDialog.logic.ts | !present.has(hostname) → present.has(hostname)
it("MN-MOVENEEDS: Move lists only services missing by hostname and says who bills for them", () => {
  expect(review(one).line).toBe(
    "Shop's merged app needs cache (Valkey 7.2), which Mate's project doesn't have. Moving creates it there, and Zerops bills for it.",
  );
  expect(review(two).line).toBe(
    "Shop's merged app needs cache (Valkey 7.2) and PostgreSQL 18, which Mate's project doesn't have. Moving creates them there, and Zerops bills for them.",
  );
  expect(
    moveReview(group, "Shop", "Mate", { app: [one.offers.app[1]] }, one.live).line,
  ).toBeUndefined();
});

// witness: apps/web/src/components/zerops/ZeropsMoveToGroupDialog.logic.ts | !live.live → false
it("MN-MOVEUNKNOWN: Move waits for a complete live listing and grants nothing for an unknown destination, new project, detach or Stage", () => {
  const line = "If Shop's merged app needs a service Mate's project doesn't have, you'll be asked.";
  const partial = moveReview(group, "Shop", "Mate", one.offers, { ...one.live, live: false });
  expect(partial).toMatchObject({ reading: true, line });
  expect(review(unknown)).toMatchObject({ reading: false, line });
  for (const other of [
    { kind: "none" },
    { kind: "new", name: "New", role: "dev" },
    { ...group, role: "stage" },
  ] as const) {
    const result = moveReview(other, "Shop", "Mate", one.offers, one.live);
    expect(result.line).toBeUndefined();
    expect(result.start).not.toHaveProperty("services");
  }
  expect(moveReview(group, "Shop", "Mate", undefined, one.live).line).toBeUndefined();
  const unread = moveReview(group, "Shop", "Mate", one.offers, {
    ...one.live,
    services: undefined,
  });
  expect(unread).toMatchObject({ reading: true, line });
  expect(unread.start).not.toHaveProperty("services");
  const refused = moveReview(group, "Shop", "Mate", one.offers, {
    ...one.live,
    services: undefined,
    unavailableReason: "forbidden",
  });
  expect(refused).toMatchObject({ reading: false, line });
  expect(refused.start).not.toHaveProperty("services");
  expect(partial.start).not.toHaveProperty("services");
  expect(review(unknown).start).not.toHaveProperty("services");
});

// witness: apps/web/src/components/zerops/ZeropsMoveToGroupDialog.logic.ts | services: missing.map → services: required.map
it("MN-MOVEGRANT: The move start grants only the declarations shown at the press as live services change", () => {
  const cache = { hostname: "cache", definition: "a".repeat(64) };
  const db = { hostname: "postgresql", definition: "b".repeat(64) };
  const to = { appId: "app", kind: "mate" };
  expect(review(two).start).toEqual({ to, services: [cache, db] });
  expect(review(one).start).toEqual({ to, services: [cache] });
});
