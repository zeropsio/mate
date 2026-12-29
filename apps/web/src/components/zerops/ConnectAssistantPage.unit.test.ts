import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import connectAssistant from "../../design/connect-assistant.flow.tsx";
import { stateElement } from "../../design/mount.tsx";
import { assistantNamed, followedAddress } from "./connectAssistant.logic";

const drawn = (state: string) => renderToStaticMarkup(stateElement(connectAssistant, state));

// witness: apps/web/src/components/zerops/connectAssistant.logic.ts | if (url.protocol === "http:" && isLoopback(url.hostname.toLowerCase())) return url.href; → if (url.protocol === "http:") return url.href;
it("MN-ASSISTANT-FOLLOWS: The page that lets an app use Mate sends the person on only to an https address or an http one on this computer; breaks: an app's address over plain http to another host, or a script, is followed from the page.", () => {
  expect(followedAddress("https://chatgpt.com/cb?code=1")).toBe("https://chatgpt.com/cb?code=1");
  expect(followedAddress("http://127.0.0.1:53682/callback")).toBe(
    "http://127.0.0.1:53682/callback",
  );
  expect(followedAddress("http://localhost:8976/cb")).toBe("http://localhost:8976/cb");
  expect(followedAddress("http://chatgpt.com/cb")).toBeNull();
  expect(followedAddress("javascript:alert(1)")).toBeNull();
});

// witness: apps/web/src/components/zerops/connectAssistant.logic.ts | hostname.endsWith(`.${maker}`) → hostname.endsWith(maker)
it("MN-ASSISTANT-HOST-LEADS: An app whose sign-in returns to a host none of the known makers own is named by that host first and by what it calls itself second; breaks: a lookalike app wears a maker's name and logo where the person decides whether to let it in.", () => {
  expect(assistantNamed({ name: "ChatGPT", returnHost: "chatgpt.com" }).lead).toBe("ChatGPT");
  expect(assistantNamed({ name: "Claude Code", returnHost: "127.0.0.1:53682" }).lead).toBe(
    "Claude Code",
  );
  expect(assistantNamed({ name: "ChatGPT", returnHost: "notchatgpt.com" })).toEqual({
    lead: "notchatgpt.com",
    line: "Calls itself ChatGPT",
    backed: false,
  });
  // The lookalike's mark is a letter: its host holds the maker's name, and draws no logo.
  const mark = (state: string) =>
    drawn(state).split('data-slot="logo-tile"')[1]?.split("</span>")[0];
  expect(mark("ask")).toContain("<svg");
  expect(mark("ask-unknown-host")).not.toContain("<svg");
});

// witness: apps/web/src/components/zerops/ConnectAssistantPage.tsx | {shown.request === null ? GENERIC_APP : assistantNamed(shown.request).lead}. → {GENERIC_APP}.
it("MN-ASSISTANT-STALE: A request HQ no longer takes says to start again in the app by its name where the page read it, and in the app the person came from where it never did; breaks: the person is not told where to start again.", () => {
  expect(drawn("stale-known")).toContain("Start again in ChatGPT.");
  expect(drawn("stale")).toContain("Start again in the app you came from.");
});

// witness: apps/web/src/components/zerops/ConnectAssistantPage.tsx | actions={<Button onClick={onAgain}>Try again</Button>} → actions={null}
it("MN-ASSISTANT-AWAY: While Mate's servers cannot be reached the page offers to try again, and a request HQ no longer takes offers no press; breaks: the person waits on a page that never asks again, or retries a request that can only fail.", () => {
  expect(drawn("away")).toContain("Try again");
  expect(drawn("stale")).not.toContain("<button");
});

// witness: apps/web/src/components/zerops/ConnectAssistantPage.tsx | title={`${organization ?? "Your organization"} has turned off connected apps`} → title="Connected apps are turned off"
it("MN-ASSISTANT-OFF: An organization that turned connected apps off is named on the page; breaks: a person in several organizations cannot tell whose Owner to ask.", () => {
  expect(drawn("off")).toContain("Acme has turned off connected apps");
});
