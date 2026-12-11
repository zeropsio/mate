import { expect, it } from "vite-plus/test";
import { orderRefusal, previousTag } from "./release-tag-order.ts";

// main's history, oldest first: a release's source must contain the newest release's source.
const main = ["s1", "s2", "s3", "s4"];
const contains = (ancestor: string, descendant: string) =>
  main.indexOf(ancestor) !== -1 && main.indexOf(ancestor) <= main.indexOf(descendant);

// witness: scripts/release-tag-order.ts | newest === undefined || contains(newest.source, source) → true
it("GA-RELEASE-ORDER: a Mate release is cut and published only from a source that contains the newest release before it; breaks: two clones seconds apart cut 564 then 565 from an older main and Latest took every Mate back (12-11)", () => {
  // 12-11: v0.16.564 from s3, then v0.16.565 from s2, which lacks s3.
  expect(orderRefusal({ tag: "v0.16.564", source: "s3" }, "s2", contains)).toContain(
    "the newest release v0.16.564 (source s3) is not in source s2",
  );
  expect(orderRefusal({ tag: "v0.16.564", source: "s3" }, "s4", contains)).toBeUndefined();
  expect(orderRefusal({ tag: "v0.16.564", source: "s3" }, "s3", contains)).toBeUndefined();
  expect(orderRefusal(undefined, "s1", contains)).toBeUndefined();
});

// witness: scripts/release-tag-order.ts | .filter((name) => tag === undefined || byVersion(name, tag) < 0) → .filter(() => true)
it("GA-RELEASE-PREVIOUS: the release before a tag is the highest version below it, and Latest is the highest published one, by number not by name; breaks: 565 is checked against itself or v0.16.99, or a lower release published last becomes Latest", () => {
  const tags = ["v0.16.99", "v0.16.563", "v0.16.564", "v0.16.565", "web-v0.1.1050", "v0.17.0-rc.1"];
  expect(previousTag(tags, "v0.16.565")).toBe("v0.16.564");
  expect(previousTag(tags, "v0.16.564")).toBe("v0.16.563");
  expect(previousTag(tags)).toBe("v0.16.565");
  expect(previousTag(["v0.16.565"], "v0.16.565")).toBeUndefined();
  // Published out of order (566 before 565 finished): Latest is still the highest.
  expect(previousTag(["v0.16.566", "v0.16.565", "v0.16.99"])).toBe("v0.16.566");
});
