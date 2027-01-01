// @vitest-environment happy-dom
import { createElement } from "react";
import { Slider } from "@base-ui/react/slider";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";
import { ReleaseReviewView } from "~/components/zerops/review/ZeropsReleaseReview";
import type { ReleaseOutcome } from "@t3tools/client-runtime/zerops/reviewVerdict";
import { ReleaseSlide } from "~/components/zerops/review/ReleaseCard";

const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
beforeAll(() => {
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
});
afterAll(() => {
  if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
  else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
});

// witness: apps/web/src/components/ui/slide-go.tsx | key={confirmation} → key={track.label}
it("CDS-RELEASE-SLIDE: Replacing the shown plan during a slide returns the handle and sends no release", () => {
  let sent = 0;
  const gap = { id: "x", key: "KEY", scope: "shared", holder: null, readers: ["api"] };
  const slide = (owner: string, hash: string, gaps: (typeof gap)[], held = false) =>
    createElement(ReleaseSlide, {
      tag: "v1.0.0",
      held,
      confirmation: {
        owner,
        basis: undefined,
        hash,
        gaps,
        tag: "v1.0.0",
        byHand: [],
        selection: undefined,
      },
      run: undefined,
      onRelease: () => sent++,
    });
  let drawn!: ReactTestRenderer;
  act(() => {
    drawn = create(slide("one", "a", [], true));
  });
  const control = () => drawn.root.findByType(Slider.Root).props;
  const drag = () => act(() => control().onValueChange(100, { reason: "drag" }));
  const release = () => act(() => control().onValueCommitted(100, { reason: "drag" }));
  drag();
  release();
  act(() => drawn.update(slide("one", "a", [])));
  expect(sent).toBe(0);
  for (const changed of [
    slide("one", "b", []),
    slide("one", "b", [gap]),
    slide("two", "b", [gap]),
  ]) {
    drag();
    act(() => drawn.update(changed));
    release();
    expect(sent).toBe(0);
  }
  drag();
  act(() => drawn.update(slide("two", "b", [gap])));
  release();
  expect(sent).toBe(1);
  act(() => drawn.unmount());
});

function reviewOf({
  activeVersionId,
  basis,
  onRelease,
  untold = [],
  services = ["api"],
  leftByHand,
  outcome = { kind: "offered" },
}: {
  activeVersionId: string;
  basis?: string;
  untold?: string[];
  services?: string[];
  leftByHand?: string[];
  outcome?: ReleaseOutcome;
  onRelease: () => void;
}) {
  return createElement(ReleaseReviewView, {
    project: { name: "test", board: 0, onProject() {}, onBoard() {}, onAccess() {} },
    reader: { person: { id: "reader", name: "reader" }, now: 0, clock: () => "" },
    tag: "v1.0.0",
    gate: { allowed: true },
    permission: { allowed: true },
    rows: [],
    untold,
    hasStage: false,
    services,
    replaces: { kind: "unnamed" },
    outcome,
    press: { kind: "idle" },
    fixer: undefined,
    now: 0,
    releasePress: { kind: "ready" },
    reviewOwner: "one",
    servicePlan: {
      ...(basis === undefined ? {} : { basis }),
      hash: "a".repeat(64),
      vault: { state: "known", gaps: [] },
      operations: [{ kind: "deploy", service: "api", sha: "b".repeat(40) }],
      tags: [],
      byHand: [{ service: "api", serviceId: "a", activeVersionId }],
      ...(leftByHand === undefined ? {} : { leftByHand }),
    },
    onRelease,
    onFix() {},
    onClose() {},
  });
}

// witness: apps/web/src/components/zerops/review/ZeropsReleaseReview.tsx | byHand: plan.byHand, → byHand: undefined,
it("CDS-HAND-TURN: A different version put there by hand during a slide needs a fresh slide even under the same review owner", () => {
  let sent = 0;
  const review = (activeVersionId: string) =>
    reviewOf({ activeVersionId, onRelease: () => sent++ });
  let drawn!: ReactTestRenderer;
  act(() => {
    drawn = create(review("first"));
  });
  const control = () => drawn.root.findByType(Slider.Root).props;
  const drag = () => act(() => control().onValueChange(100, { reason: "drag" }));
  const release = () => act(() => control().onValueCommitted(100, { reason: "drag" }));
  drag();
  act(() => drawn.update(review("second")));
  release();
  expect(sent).toBe(0);
  drag();
  release();
  expect(sent).toBe(1);
  act(() => drawn.unmount());
});

// witness: apps/web/src/components/zerops/review/ZeropsReleaseReview.tsx | ...(plan?.leftByHand ?? []), →
// witness: apps/web/src/components/zerops/review/ZeropsReleaseReview.tsx | ...(plan?.byHand ?? []).map(({ service }) => service), →
// witness: apps/web/src/components/zerops/review/ZeropsReleaseReview.tsx | ...(ahead ? { tag } : {}) →
it("RV-HAND-ONCE: A release's sheet says what it does to a version put there by hand once, and never that it puts the merged code on a service HQ leaves as it is; breaks: the sheet promises new code on a service the release does not touch", () => {
  // witness: apps/web/src/zerops/releaseSheet.logic.ts | const left = tag === undefined ? [] : (plan?.leftByHand ?? []); → const left: string[] = [];
  const review = (outcome: ReleaseOutcome) =>
    reviewOf({
      activeVersionId: "first",
      services: ["api", "web", "worker"],
      untold: ["api", "web", "worker"],
      leftByHand: ["web"],
      outcome,
      onRelease() {},
    });
  let drawn!: ReactTestRenderer;
  act(() => {
    drawn = create(review({ kind: "offered" }));
  });
  const said = () =>
    drawn.root
      .findAll((node) => typeof node.type === "string")
      .flatMap((node) => {
        const words = node.children.filter((child) => typeof child === "string").join("");
        return /by hand|no release made/u.test(words) ? [words] : [];
      });
  expect(said()).toEqual([
    "worker runs a version no release made: this release puts the merged code on it.",
    "api runs a version put there by hand. This release replaces it with v1.0.0.",
    "This release leaves web on the version put there by hand.",
  ]);
  act(() => drawn.update(review({ kind: "releasing" })));
  expect(said().slice(-2)).toEqual([
    "api runs a version put there by hand. This release replaces it with v1.0.0.",
    "This release leaves web on the version put there by hand.",
  ]);
  act(() => drawn.unmount());
});

// witness: apps/web/src/components/zerops/review/ZeropsReleaseReview.tsx | basis: plan.basis, → basis: undefined,
it("R-HAND-TURN: A slide confirms only the review it began on, even where the next one reads the same; breaks: a slide begun on one review sends the approval of another", () => {
  const sent: string[] = [];
  const review = (basis: string) =>
    reviewOf({ activeVersionId: "first", basis, onRelease: () => sent.push(basis) });
  let drawn!: ReactTestRenderer;
  act(() => {
    drawn = create(review("r1.one"));
  });
  const control = () => drawn.root.findByType(Slider.Root).props;
  const drag = () => act(() => control().onValueChange(100, { reason: "drag" }));
  const release = () => act(() => control().onValueCommitted(100, { reason: "drag" }));
  drag();
  act(() => drawn.update(review("r1.two")));
  release();
  expect(sent).toEqual([]);
  drag();
  release();
  expect(sent).toEqual(["r1.two"]);
  act(() => drawn.unmount());
});
