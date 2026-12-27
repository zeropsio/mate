import { Component, Suspense, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vite-plus/test";

import { appLazy } from "./appChunks";

class Failing extends Component<{ readonly children: ReactNode }, { readonly met: boolean }> {
  override state = { met: false };
  static getDerivedStateFromError() {
    return { met: true };
  }
  override render() {
    return this.state.met ? "failed" : this.props.children;
  }
}

/** A surface on the page, whose code comes as `load` says; `tries` counts its loads. */
async function surface(answers: ReadonlyArray<"fails" | "comes">, recover: () => boolean) {
  let tries = 0;
  const Surface = appLazy(async () => {
    const answer = answers[tries];
    tries += 1;
    // A load that runs away ends here instead of never.
    if (answer === undefined && tries > 20) return { default: () => "ran away" };
    if (answer !== "comes") throw new TypeError("Failed to fetch dynamically imported module");
    return { default: () => "here" };
  }, recover);
  const page = (key: string) => (
    <Failing key={key}>
      <Suspense fallback="waiting">
        <Surface />
      </Suspense>
    </Failing>
  );
  let drawn!: ReactTestRenderer;
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
  await act(async () => {
    drawn = create(page("first"));
    await settle();
  });
  return {
    says: () => drawn.toJSON(),
    tries: () => tries,
    openAgain: () =>
      act(async () => {
        drawn.update(page("again"));
        await settle();
      }),
  };
}

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);

// witness: apps/web/src/lib/appChunks.ts | setTimeout(() => forget(promise)) → forget(promise)
it("LAZY-FAILSONCE: A surface whose code did not come loads once, shows its failure, and loads again when it is opened again; breaks: the render's own retry loads it again without end, the failure is never shown and the origin is asked a hundred times a second.", async () => {
  const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    const opened = await surface(["fails", "comes"], () => false);
    expect([opened.says(), opened.tries()]).toEqual(["failed", 1]);
    await opened.openAgain();
    expect([opened.says(), opened.tries()]).toEqual(["here", 2]);
  } finally {
    errors.mockRestore();
  }
});

// witness: apps/web/src/lib/appChunks.ts | if (current === promise && awaited && recover(error)) → if (false)
it("LAZY-WAITSFORRELOAD: A surface whose file the page reloads for keeps what stands in for it until the reload; breaks: the whole page goes blank while the origin's answer is waited on.", async () => {
  const opened = await surface(["fails"], () => true);
  expect([opened.says(), opened.tries()]).toEqual(["waiting", 1]);
});
