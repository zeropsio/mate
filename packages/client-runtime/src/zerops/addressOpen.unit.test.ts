import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";
import { addressOpenTarget } from "./addressOpen.ts";

const url = "https://draft.example:8443/cart?item=2";
const conversation = {
  environmentId: EnvironmentId.make("mate"),
  threadId: ThreadId.make("work"),
};

// witness: packages/client-runtime/src/zerops/addressOpen.ts | return conversation === null → return conversation === null || new URL(url).port !== ""
it("ZV467: Open uses the current conversation's panel when it can show the address. Elsewhere it opens that host in the Mate bar window.", () => {
  expect(addressOpenTarget(url, conversation, "open")).toEqual({
    kind: "panel",
    conversation,
    url,
  });
  expect(addressOpenTarget(url, null, "open")).toEqual({
    kind: "window",
    host: "draft.example",
  });
});

// witness: packages/client-runtime/src/zerops/addressOpen.ts | if (press === "arrow") → if (press === "arrow" && conversation === null)
it("ZV468: The arrow opens the address directly in a new tab, including from a conversation.", () => {
  for (const from of [conversation, null]) {
    expect(addressOpenTarget(url, from, "arrow")).toEqual({ kind: "new-tab", url });
  }
});

// witness: packages/client-runtime/src/zerops/addressOpen.ts | if (url === undefined || !isBrowsableUrl(url)) → if (url === undefined)
it("ZV469: An absent or unsupported URL offers no address destination.", () => {
  for (const unsupported of [
    undefined,
    "no public address",
    "file:///page",
    "https://name:password@draft.example",
  ]) {
    expect(addressOpenTarget(unsupported, conversation, "open")).toBeUndefined();
    expect(addressOpenTarget(unsupported, null, "arrow")).toBeUndefined();
  }
});

// witness: packages/client-runtime/src/zerops/addressOpen.ts | own.mate !== own.conversationMate → own.mate === own.conversationMate
it("ZV583: Open shows a Mate's own address beside that Mate's conversation: in this panel when it is open, else in its conversation, never another Mate's; breaks: a Draft opened from Settings or another Mate's chat lands in the wrong browser", () => {
  const own = (conversationMate: string | undefined) => ({ mate: "wren", conversationMate });
  expect(addressOpenTarget(url, conversation, "open", own("wren"))).toEqual({
    kind: "panel",
    conversation,
    url,
  });
  for (const [from, mate] of [
    [conversation, "lark"],
    [null, undefined],
  ] as const)
    expect(addressOpenTarget(url, from, "open", own(mate))).toEqual({
      kind: "mate",
      projectId: "wren",
      url,
    });
  expect(addressOpenTarget(url, null, "arrow", own(undefined))).toEqual({ kind: "new-tab", url });
});
