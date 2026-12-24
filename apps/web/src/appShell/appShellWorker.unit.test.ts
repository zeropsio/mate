import { expect, it } from "vite-plus/test";

import { PASS_OVER } from "./appShell.logic";
import { makeAppShellWorker } from "./appShellWorker";

const scope = "https://mate.example/";

const page = (name: string) =>
  `<html><head><script type="application/json" id="app-shell-files">["/assets/${name}.js"]</script></head></html>`;

/** `kept`: the page an earlier load kept. */
function host(fetched: string[], kept?: string) {
  const cache = {
    match: async (key: string) =>
      kept === undefined || key !== scope ? undefined : new Response(kept, { status: 200 }),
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

/** The origin's answer to a navigation, sent when the case says so. */
const originAnswers = () => Promise.withResolvers<Response>();
const html = (body: string) =>
  Object.defineProperty(new Response(body, { headers: { "content-type": "text/html" } }), "type", {
    value: "basic",
  });

// witness: apps/web/src/appShell/appShellWorker.ts | stream.enqueue(encoder.encode(kept)); → await end; stream.enqueue(encoder.encode(kept));
it("SW-KEPTFIRST: The kept page arrives while the origin has not answered and ends unchanged when the origin has the same page; breaks: every load waits for the origin before anything begins.", async () => {
  const worker = makeAppShellWorker(host([], page("one")));
  const origin = originAnswers();
  const answer = await worker.answer(navigation(), () => undefined, origin.promise);
  const reader = answer!.body!.pipeThrough(new TextDecoderStream()).getReader();
  const order: string[] = [];
  const first = reader.read().then(({ value }) => order.push(value ?? "nothing"));
  for (let turn = 0; turn < 20; turn++) await new Promise((resolve) => setImmediate(resolve));
  order.push("the origin answers");
  origin.resolve(html(page("one")));
  await first;
  expect(order).toEqual([page("one"), "the origin answers"]);
  expect((await reader.read()).done).toBe(true);
});

// witness: apps/web/src/appShell/appShellWorker.ts | if (body === kept) return ""; → return "";
it("SW-DEPLOYFIRST: A kept page the origin has a newer one for ends with its reload, which is answered with the newer page; breaks: the first load after a deploy runs the build before it, or reloads without end.", async () => {
  const worker = makeAppShellWorker(host([], page("one")));
  const answer = await worker.answer(
    navigation(),
    () => undefined,
    Promise.resolve(html(page("two"))),
  );
  const reader = answer!.body!.pipeThrough(new TextDecoderStream()).getReader();
  expect((await reader.read()).value).toBe(page("one"));
  expect((await reader.read()).value).toBe(PASS_OVER);
  await reader.cancel();
  const reloaded = await worker.answer(navigation(), () => undefined, originAnswers().promise);
  expect(await reloaded?.text()).toBe(page("two"));
});

// witness: apps/web/src/appShell/appShellWorker.ts | newer = { ...passedOver, page: null }; → newer = { ...passedOver };
it("SW-NEWERONCE: The newer page answers one reload and the load after it is answered by the origin; breaks: a page whose files the next deploy took is given back to the reload that came to replace it.", async () => {
  const worker = makeAppShellWorker(host([], page("one")));
  const answer = await worker.answer(
    navigation(),
    () => undefined,
    Promise.resolve(html(page("two"))),
  );
  const reader = answer!.body!.getReader();
  await reader.read();
  await reader.read();
  await reader.cancel();
  await worker.answer(navigation(), () => undefined, originAnswers().promise);
  const third = await worker.answer(
    navigation(),
    () => undefined,
    Promise.resolve(html(page("three"))),
  );
  expect(await third?.text()).toBe(page("three"));
});

// witness: apps/web/src/appShell/appShellWorker.ts | if (!response.ok) return ""; → if (response.ok === undefined) return "";
it("SW-ORIGINFAILS: A kept page runs when the origin answers with an error; breaks: a failing origin takes Mate away from everyone who has it kept.", async () => {
  const worker = makeAppShellWorker(host([], page("one")));
  const failed = Promise.resolve(new Response("Bad gateway", { status: 502 }));
  const answer = await worker.answer(navigation(), () => undefined, failed);
  expect(await answer?.text()).toBe(page("one"));
});
