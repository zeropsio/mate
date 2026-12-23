import { expect, it } from "vite-plus/test";

import { pageAddress, readPageAnswer } from "./designBrowser.ts";

/**
 * What `agent-browser --session design-page batch --json` printed on a Mate (agent-browser 0.45.0,
 * 2026-12-23), its eval's value replaced by a snapshot as our script answers one; the rest as it
 * came, warnings and all.
 */
const BATCH = (evalResult: string, evalSuccess = true) =>
  JSON.stringify([
    {
      command: ["open", "https://example.com"],
      error: null,
      result: {
        targetId: "42868B6BF5BBD0FF708887BFF2BEEF5A",
        title: "Example Domain",
        url: "https://example.com/",
      },
      success: true,
      warning: "Chrome 158.0.8127.88 is behind the current stable release 159.0.8154.112.",
    },
    {
      command: ["set", "viewport", "1440", "900"],
      error: null,
      result: { deviceScaleFactor: 1.0, height: 900, mobile: false, width: 1440 },
      success: true,
    },
    {
      command: ["eval", "…"],
      error: evalSuccess ? null : "Execution context was destroyed",
      result: evalSuccess ? { origin: "https://example.com/", result: evalResult } : null,
      success: evalSuccess,
    },
    { command: ["close"], error: null, result: { closed: true }, success: true },
  ]);

const SNAPSHOT = JSON.stringify({
  title: "Example Domain",
  width: 1440,
  truncated: false,
  snapshot: {
    tag: "body",
    styles: { "padding-top": "32px" },
    attributes: {},
    children: [
      {
        tag: "h1",
        styles: { "font-size": "32px" },
        attributes: { onclick: "steal()" },
        children: [{ text: "Example Domain" }],
      },
      {
        tag: "a",
        styles: {},
        attributes: { href: "javascript:steal()" },
        children: [{ text: "Go" }],
      },
      { tag: "script!", styles: {}, attributes: {}, children: [] },
    ],
  },
});

// witness: apps/server/src/zerops/design/designBrowser.ts | (step) => isRecord(step) && Array.isArray(step.command) && step.command[0] === "eval", → (step) => isRecord(step) && Array.isArray(step.command) && step.command[0] === "open",
it("DG-PAGEREAD: A page the Mate's browser read is its batch's eval answer, checked whole: its title, its elements with their styles and words, and nothing the page names that is no element or attribute of ours", () => {
  const answer = readPageAnswer(BATCH(SNAPSHOT));
  expect(answer.kind).toBe("read");
  if (answer.kind !== "read") return;
  expect(answer.page.title).toBe("Example Domain");
  expect(answer.page.cut).toBe(false);
  expect(answer.page.snapshot).toEqual({
    tag: "body",
    styles: { "padding-top": "32px" },
    attributes: {},
    children: [
      {
        tag: "h1",
        styles: { "font-size": "32px" },
        attributes: {},
        children: [{ text: "Example Domain" }],
      },
      { tag: "a", styles: {}, attributes: {}, children: [{ text: "Go" }] },
    ],
  });
  const failed = readPageAnswer(BATCH("", false));
  expect(failed).toEqual({
    kind: "unreadable",
    message: "The page could not be read: Execution context was destroyed",
  });
  expect(readPageAnswer("Chrome crashed").kind).toBe("unreadable");
});

// witness: apps/server/src/zerops/design/designBrowser.ts | if (url.protocol !== "http:" && url.protocol !== "https:") return null; → if (url.protocol === "ftp:") return null;
it("DG-PAGEADDRESS: Only a page at an http or https address of another site is brought in: never a file, a script address or the container's own loopback", () => {
  expect(pageAddress(" https://shop.example/plants?page=2 ")).toBe(
    "https://shop.example/plants?page=2",
  );
  expect(pageAddress("http://app:3000/")).toBe("http://app:3000/");
  for (const address of [
    "file:///etc/passwd",
    "javascript:alert(1)",
    "http://localhost:3773/",
    "http://127.0.0.1/api",
    "http://[::1]/",
    "not an address",
  ]) {
    expect(pageAddress(address)).toBeNull();
  }
});
