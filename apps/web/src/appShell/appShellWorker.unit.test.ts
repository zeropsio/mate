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

/** The page an answer holds, and what follows it when it does not end there; never waits for its close. */
const ended = async (answer: Response | undefined) => {
  if (answer === undefined) return undefined;
  const reader = answer.body!.getReader();
  const first = await reader.read();
  const next = await reader.read();
  await reader.cancel();
  return new TextDecoder().decode(first.value) + new TextDecoder().decode(next.value);
};

const navigation = (path = "zerops") => {
  const request = new Request(`${scope}${path}`);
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

// witness: apps/web/src/appShell/appShellWorker.ts | if (!response.ok) return failed(); → if (!response.ok) return "<p>failed</p>";
it("SW-ORIGINFAILS: A kept page runs when the origin answers with an error; breaks: a failing origin takes Mate away from everyone who has it kept.", async () => {
  const worker = makeAppShellWorker(host([], page("one")));
  const failed = Promise.resolve(new Response("Bad gateway", { status: 502 }));
  const answer = await worker.answer(navigation(), () => undefined, failed);
  expect(await ended(answer)).toBe(page("one"));
});

// witness: apps/web/src/appShell/appShellWorker.ts | keepAlive(refreshShell(shells)); → keepAlive(Promise.resolve());
it("SW-FAILEDASKEDAGAIN: An origin that failed while a kept page ran is asked once more behind it; breaks: a new version published during a failed connection waits for another load.", async () => {
  const fetched: string[] = [];
  const worker = makeAppShellWorker(host(fetched, page("one")));
  const failed = Promise.resolve(new Response("Origin is unreachable", { status: 523 }));
  const answer = await worker.answer(navigation(), () => undefined, failed);
  expect(await ended(answer)).toBe(page("one"));
  expect(fetched).toEqual([scope]);
});

// witness: apps/web/src/appShell/appShellWorker.ts | ? askedTwice(answered, askAgain) → ? answered
it("SW-NOTHINGKEPT: A proxy's error page is asked for once more before a browser with nothing kept shows it; breaks: one lost connection shows a person the proxy's page.", async () => {
  const fetched: string[] = [];
  const worker = makeAppShellWorker(host(fetched));
  const failed = Promise.resolve(new Response("Origin is unreachable", { status: 523 }));
  const answer = await worker.answer(navigation(), () => undefined, failed);
  expect(await answer?.text()).toBe("<html>origin</html>");
  expect(fetched).toEqual([`${scope}zerops`]);
});

// witness: apps/web/src/appShell/appShell.logic.ts | const NEVER_THE_PAGE_PREFIXES = ["/assets", → const NEVER_THE_PAGE_PREFIXES = ["/mate", "/assets",
it("SW-MATEPAGE: A Mate's page is answered with the kept page; breaks: every opening of a Mate waits for the origin, and shows the proxy's page when it fails.", async () => {
  const worker = makeAppShellWorker(host([], page("one")));
  const failed = Promise.resolve(new Response("Origin is unreachable", { status: 523 }));
  const answer = await worker.answer(navigation("mate/a-mate"), () => undefined, failed);
  expect(await ended(answer)).toBe(page("one"));
});

// witness: apps/web/src/appShell/appShellWorker.ts | const response = await askedTwice(ask(), ask); → const response = await ask();
it("SW-FILEASKEDAGAIN: A file of the build a proxy answered with its own error is asked for once more; breaks: one lost connection between the proxy and the origin takes the conversation's code away and the page says Something went wrong.", async () => {
  const fetched: string[] = [];
  const base = host(fetched);
  const file = `${scope}assets/ChatView-D1bQ.js`;
  const worker = makeAppShellWorker({
    ...base,
    fetch: async (input) => {
      fetched.push(input instanceof Request ? input.url : input);
      return fetched.length === 1
        ? new Response("Web server is returning an unknown error", { status: 520 })
        : new Response("export {}", { headers: { "content-type": "application/javascript" } });
    },
  });
  const answer = await worker.answer(new Request(file), () => undefined);
  expect(await answer?.text()).toBe("export {}");
  expect(fetched).toEqual([file, file]);
});
