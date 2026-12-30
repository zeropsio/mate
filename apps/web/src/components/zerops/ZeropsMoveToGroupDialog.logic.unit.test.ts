import { expect, it } from "vite-plus/test";
import { moveMateFixtures } from "../../design/move-mate.fixtures.ts";
import { movesNothing, moveReview } from "./ZeropsMoveToGroupDialog.logic.ts";

const { one, two, unknown } = moveMateFixtures;
const group = { kind: "group", appId: "app", role: "dev" } as const;
const review = (fixture: typeof one | typeof two | typeof unknown) =>
  moveReview(group, "Shop", fixture.name, fixture.offers, fixture.live);

// witness: apps/web/src/components/zerops/ZeropsMoveToGroupDialog.logic.ts | !present.has(hostname) → present.has(hostname)
it("MN-MOVENEEDS: Move lists only services missing by hostname and says who bills for them", () => {
  expect(review(one).line).toBe(
    "Shop's merged code needs cache (Valkey 7.2), which Lark's project doesn't have. Moving creates it there, and Zerops bills for it.",
  );
  expect(review(two).line).toBe(
    "Shop's merged code needs cache (Valkey 7.2) and PostgreSQL 18, which Lark's project doesn't have. Moving creates them there, and Zerops bills for them.",
  );
  expect(
    moveReview(group, "Shop", "Lark", { app: [one.offers.app[1]] }, one.live).line,
  ).toBeUndefined();
});

// witness: apps/web/src/components/zerops/ZeropsMoveToGroupDialog.logic.ts | membership.appId === current.groupId && → true &&
it("MN-MOVESTAYS: The project a Mate is in already is nothing to move to, another one or leaving is; breaks: Move is pressable on the project it opens on, or is held on every other", () => {
  const here = { groupId: "app", role: "dev" } as const;
  expect(movesNothing(group, here)).toBe(true);
  expect(movesNothing({ ...group, appId: "other" }, here)).toBe(false);
  expect(movesNothing({ kind: "none" }, here)).toBe(false);
  expect(movesNothing(group, { groupId: undefined, role: undefined })).toBe(false);
});

// witness: apps/web/src/components/zerops/ZeropsMoveToGroupDialog.logic.ts | !live.live → false
it("MN-MOVEUNKNOWN: Move waits for a complete live listing and grants nothing for an unknown destination, new project, detach or Stage", () => {
  const line =
    "If Shop's merged code needs a service Lark's project doesn't have, Lark's owner will be asked.";
  const partial = moveReview(group, "Shop", "Lark", one.offers, { ...one.live, live: false });
  expect(partial).toMatchObject({ reading: true, line });
  expect(review(unknown)).toMatchObject({ reading: false, line });
  for (const other of [
    { kind: "none" },
    { kind: "new", name: "New", role: "dev" },
    { ...group, role: "stage" },
  ] as const) {
    const result = moveReview(other, "Shop", "Lark", one.offers, one.live);
    expect(result.line).toBeUndefined();
    expect(result.start).not.toHaveProperty("services");
  }
  expect(moveReview(group, "Shop", "Lark", undefined, one.live).line).toBeUndefined();
  const unread = moveReview(group, "Shop", "Lark", one.offers, {
    ...one.live,
    services: undefined,
  });
  expect(unread).toMatchObject({ reading: true, line });
  expect(unread.start).not.toHaveProperty("services");
  const refused = moveReview(group, "Shop", "Lark", one.offers, {
    ...one.live,
    services: undefined,
    unavailableReason: "forbidden",
  });
  expect(refused).toMatchObject({ reading: false, line });
  expect(refused.start).not.toHaveProperty("services");
  expect(partial.start).not.toHaveProperty("services");
  expect(review(unknown).start).not.toHaveProperty("services");
});

// witness: apps/web/src/components/zerops/ZeropsMoveToGroupDialog.logic.ts | missing.slice(0, 50) → missing
it("MN-MOVEMANY: A move allows the fifty services HQ takes and names no more; breaks: HQ refuses the move of a Mate that lacks fifty-one", () => {
  const app = Array.from({ length: 51 }, (_, at) => ({
    ...one.offers.app[0]!,
    hostname: `cache${at}`,
  }));
  const many = moveReview(group, "Shop", "Lark", { app }, one.live);
  expect("services" in many.start && many.start.services).toHaveLength(50);
  expect(many.line).not.toContain("cache50");
});

// witness: apps/web/src/components/zerops/ZeropsMoveToGroupDialog.logic.ts | services: allowed.map → services: required.map
it("MN-MOVEGRANT: The move start grants only the declarations shown at the press as live services change", () => {
  const cache = { hostname: "cache", definition: "a".repeat(64) };
  const db = { hostname: "postgresql", definition: "b".repeat(64) };
  const to = { appId: "app", kind: "mate" };
  expect(review(two).start).toEqual({ to, services: [cache, db] });
  expect(review(one).start).toEqual({ to, services: [cache] });
});
