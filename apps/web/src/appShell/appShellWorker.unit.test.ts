import { expect, it } from "vite-plus/test";

import { makeAppShellWorker } from "./appShellWorker";

const scope = "https://mate.example/";

function host(fetched: string[]) {
  const cache = {
    match: async () => undefined,
    put: async () => undefined,
    keys: async () => [],
    delete: async () => true,
  } as unknown as Cache;
  return {
    caches: {
      open: async () => cache,
      keys: async () => [],
      delete: async () => true,
    } as unknown as CacheStorage,
    fetch: async (input: RequestInfo | URL) => {
      fetched.push(String(input instanceof Request ? input.url : input));
      return new Response("<html>origin</html>", { headers: { "content-type": "text/html" } });
    },
    scope,
  };
}

const navigation = () => {
  const request = new Request(`${scope}zerops`);
  Object.defineProperty(request, "mode", { value: "navigate" });
  Object.defineProperty(request, "destination", { value: "document" });
  return request;
};

// witness: apps/web/src/appShell/appShellWorker.ts | ? serveShell(request, keepAlive, preloaded) → ? serveShell(request, keepAlive, undefined)
it("SW-PRELOAD: A navigation is answered with the browser's navigation preload and the page is not requested a second time; breaks: the page's request waits for the worker to start.", async () => {
  const fetched: string[] = [];
  const worker = makeAppShellWorker(host(fetched));
  const preloaded = Promise.resolve(new Response("<html>preloaded</html>"));
  const answer = await worker.answer(navigation(), () => undefined, preloaded);
  expect(await answer?.text()).toBe("<html>preloaded</html>");
  expect(fetched).not.toContain(`${scope}zerops`);
});
