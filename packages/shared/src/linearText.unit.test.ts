import { expect, it } from "vite-plus/test";

import { splitPictureText } from "./composerPictures.ts";
import { brokeOffReason } from "./threadStatus.ts";
import { deriveToolActivityPresentation } from "./toolActivity.ts";

// Long enough that the patterns these scans replaced took seconds on it, quadratic in it; each case's timeout is the
// bound (the replaced patterns put back: "Test timed out in 1000ms" in all three).
const LONG = 100_000;
const shownDetail = (detail: string) =>
  deriveToolActivityPresentation({ itemType: "dynamic_tool_call", title: "Tool", detail }).detail;

// witness: packages/shared/src/composerPictures.ts | const joined = trimNewlines(words.join("\n")); → const joined = words.join("\n");
it(
  "SH-PICTURETEXT: A message's words keep their text without the line breaks around them, and a long run of line breaks costs the server no more than reading it; breaks: one message of blank lines holds the Mate's server for seconds",
  { timeout: 1000 },
  () => {
    expect(splitPictureText("\n\nfirst\n\nsecond\n\n", 0)).toEqual([
      { kind: "text", text: "first\n\nsecond" },
    ]);
    expect(splitPictureText("\n\n\n", 0)).toEqual([]);
    splitPictureText(`x${"\n".repeat(LONG)}x`, 0);
  },
);

// witness: packages/shared/src/toolActivity.ts | const start = trimmed.lastIndexOf("<"); → const start = trimmed.indexOf("<");
it(
  "SH-EXITMARKER: A tool's shown output drops only its last exit-code marker, and a long output costs the server no more than reading it; breaks: one long tool output holds the Mate's server for seconds",
  { timeout: 1000 },
  () => {
    expect(shownDetail("built 3 files\n<exited with exit code 0>")).toBe("built 3 files");
    expect(shownDetail("İstanbul\n<exited with exit code 127>")).toBe("İstanbul");
    expect(shownDetail("a <EXITED WITH EXIT CODE 1>  <exited with exit code 2>")).toBe(
      "a <EXITED WITH EXIT CODE 1>",
    );
    expect(shownDetail("ends <exited with exit code >")).toBe("ends <exited with exit code >");
    expect(shownDetail("<exited with exit code 1>")).toBeUndefined();
    shownDetail(`x${" ".repeat(LONG)}y`);
  },
);

// witness: packages/shared/src/threadStatus.ts | if (!words.endsWith(NEXT_STEP_END)) return words.trim().length > 0 ? words.trim() : words; → if (words.endsWith(NEXT_STEP_END)) return words.trim().length > 0 ? words.trim() : words;
it(
  "SH-BROKEOFF: An earlier run that broke off says what happened without the sentence of what to do next, and a long reason costs the server no more than reading it; breaks: one long failure reason holds the Mate's server for seconds",
  { timeout: 1000 },
  () => {
    expect(
      brokeOffReason("Codex stopped unexpectedly. Send a message to pick up where it left off."),
    ).toBe("Codex stopped unexpectedly.");
    expect(brokeOffReason("Send a message to pick up where it left off.")).toBe(
      "Send a message to pick up where it left off.",
    );
    expect(brokeOffReason("  Codex stopped.  ")).toBe("Codex stopped.");
    brokeOffReason(`${" a".repeat(LONG / 2)} and no next step`);
  },
);
