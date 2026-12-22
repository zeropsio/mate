import { expect, it } from "vite-plus/test";

import { runningAppShellWorker } from "./appShellClient";

/** A browser whose first registration starts a worker the test installs or fails. */
function browser() {
  const worker = Object.assign(new EventTarget(), { state: "installing" });
  const registration = { active: null as object | null, installing: worker, waiting: null };
  const container = {
    getRegistration: async () => registration,
    register: async () => registration,
  } as unknown as ServiceWorkerContainer;
  const becomes = (state: string) => {
    worker.state = state;
    if (state === "activating") registration.active = worker;
    worker.dispatchEvent(new Event("statechange"));
  };
  return { container, registration, becomes };
}
const settle = async () => {
  for (let step = 0; step < 20; step += 1) await Promise.resolve();
};

// witness: apps/web/src/appShell/appShellClient.ts | if (held?.active) return held; → if (held) return held;
it("SW-BELL-FIRST-OPEN: On the first open the switch waits until the worker runs, and gives up when its install fails or outlasts the wait; breaks: a first press fails with the browser's own words.", async () => {
  const slow = browser();
  let answered = false;
  const waits = runningAppShellWorker(slow.container, 5_000).finally(() => (answered = true));
  await settle();
  slow.becomes("installed");
  await settle();
  expect(answered).toBe(false);
  slow.becomes("activating");
  expect(await waits).toBe(slow.registration);

  const failed = browser();
  const fails = runningAppShellWorker(failed.container, 5_000);
  await settle();
  failed.becomes("redundant");
  expect(await fails).toBeNull();

  expect(await runningAppShellWorker(browser().container, 10)).toBeNull();
});
