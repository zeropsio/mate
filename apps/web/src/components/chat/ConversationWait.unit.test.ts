import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { ConversationWait } from "./ConversationWait";

/** What the wait says in words, without its screen reader's name. */
const said = (wait: Parameters<typeof ConversationWait>[0]) =>
  /data-part="line".*$/s
    .exec(renderToStaticMarkup(createElement(ConversationWait, wait)))![0]
    .replace(/^[^>]*>/, "")
    .replaceAll(/<[^>]*>/g, "");

// witness: apps/web/src/components/chat/ConversationWait.tsx | (checksSend ? checkingSendWords(name) : → (!checksSend ? checkingSendWords(name) :
it("CS-RELOAD-ONELINE: A conversation still read says one sentence about its wait: whether the last message arrived where that is asked, HQ's refusal over either; breaks: it waited for the Mate in one line and checked the message in another", () => {
  expect(said({ name: "Ada" })).toBe("Waiting for Ada…");
  expect(said({ checksSend: true, name: "Ada" })).toBe(
    "Checking whether Ada got your last message…",
  );
  expect(said({ checksSend: true, name: "Ada", refusal: "Ada is off." })).toBe("Ada is off.");
});
