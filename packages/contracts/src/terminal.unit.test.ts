import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import { TerminalAttachInput, TerminalOpenInput, TerminalRestartInput } from "./terminal.ts";

// witness: packages/contracts/src/baseSchemas.ts | export const NonBlankString = Schema.String.check(isNonBlank); → export const NonBlankString = TrimmedNonEmptyString;
it("CT-EDGESPACES: A terminal opened, attached or restarted in a folder whose name starts or ends with a space keeps that folder and its checkout exactly as sent; breaks: the shell is refused because the trimmed folder does not exist", () => {
  const input = {
    threadId: "thread-1",
    terminalId: "term-1",
    cwd: "/var/www/ notes ",
    worktreePath: "/var/www/ notes ",
    cols: 80,
    rows: 24,
  };
  for (const schema of [TerminalOpenInput, TerminalAttachInput, TerminalRestartInput]) {
    const decoded = Schema.decodeUnknownSync(schema)(input);
    expect([decoded.cwd, decoded.worktreePath]).toEqual(["/var/www/ notes ", "/var/www/ notes "]);
  }
});
