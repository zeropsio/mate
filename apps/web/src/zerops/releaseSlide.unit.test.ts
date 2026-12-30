// @vitest-environment happy-dom
import { createElement } from "react";
import { Slider } from "@base-ui/react/slider";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterAll, beforeAll, expect, it } from "vite-plus/test";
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
      confirmation: { owner, hash, gaps },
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
