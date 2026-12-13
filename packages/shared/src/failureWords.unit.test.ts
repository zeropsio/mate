import { expect, it } from "vite-plus/test";
import { failureWords } from "./failureWords.ts";

// witness: packages/shared/src/failureWords.ts | if (typeof message === "string" && message.trim() !== "") return message; → if (typeof message === "string") return message;
it("SH-FAILURE: A failure reads as its writer's words, a Mate error's detail before its empty message, and as the caller's sentence when it carries none; breaks: an error with an empty message leaves the person a blank line", () => {
  const tagged = Object.assign(new Error(""), { detail: "The Mate is offline." });
  expect([
    failureWords(new Error("HQ refused: no access."), "Not saved."),
    failureWords(tagged, "Not saved."),
    failureWords(new Error(""), "Not saved."),
    failureWords({ message: "Zerops did not answer." }, "Not saved."),
    failureWords("Timed out.", "Not saved."),
    failureWords("  ", "Not saved."),
    failureWords(undefined, "Not saved."),
    failureWords(42, "Not saved."),
  ]).toEqual([
    "HQ refused: no access.",
    "The Mate is offline.",
    "Not saved.",
    "Zerops did not answer.",
    "Timed out.",
    "Not saved.",
    "Not saved.",
    "Not saved.",
  ]);
});
