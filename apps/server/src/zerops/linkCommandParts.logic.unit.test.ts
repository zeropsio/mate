import { assert, it } from "@effect/vitest";
import {
  LINK_COMMAND_OUTPUT_MAX,
  linkFrameBytes,
  MATE_LINK_FRAME_MAX,
} from "@t3tools/shared/mateLink";

import { commandOutputParts, partsResult } from "./linkCommandParts.logic.ts";

const ran = {
  exitCode: 0,
  timedOut: false,
  stdoutTruncated: false,
  stderrTruncated: false,
} as const;

/** Each stream joined back from its parts. */
const joined = (parts: ReadonlyArray<{ stream: string; data: string }>) => ({
  stdout: parts
    .filter((part) => part.stream === "stdout")
    .map((part) => part.data)
    .join(""),
  stderr: parts
    .filter((part) => part.stream === "stderr")
    .map((part) => part.data)
    .join(""),
});

// witness: apps/server/src/zerops/linkCommandParts.logic.ts | seq = part.seq + 1; → seq = part.seq;
it("RH-OUTPUTPARTS: A command's output in parts is stdout's parts then stderr's, numbered from 0 without a gap across both, and each stream joins back to exactly what the command printed; breaks: HQ reads stderr's first part as a repeat of stdout's last and hands the operator an output with a hole", () => {
  const stdout = "line of a journal \u010D\u0159\n".repeat(9000);
  const stderr = "warn\n".repeat(30000);
  const parts = [...commandOutputParts("c1", { stdout, stderr })];
  assert.deepStrictEqual(
    parts.map((part) => part.seq),
    parts.map((_, index) => index),
  );
  const firstErr = parts.findIndex((part) => part.stream === "stderr");
  assert.isTrue(firstErr > 1 && parts.slice(firstErr).every((part) => part.stream === "stderr"));
  assert.deepStrictEqual(joined(parts), { stdout, stderr });
  assert.isTrue(parts.every((part) => part.type === "command-output" && part.id === "c1"));
});

// witness: apps/server/src/zerops/linkCommandParts.logic.ts | const cost = jsonBytes(text.slice(start, end)); → const cost = end - start;
it("RH-OUTPUTFRAME: Every part of an output full of characters JSON escapes and of characters past the BMP fits one link frame and is whole UTF-8, cut between code points; breaks: the link closes 1009 on a binary file's part, or a split emoji arrives as two replacement characters", () => {
  const stdout = '\u0001"\\\u{1F600}a'.repeat(40000);
  const parts = [...commandOutputParts("c2", { stdout, stderr: "" })];
  assert.isTrue(parts.length > 1);
  for (const part of parts) {
    assert.isAtMost(linkFrameBytes(JSON.stringify(part)), MATE_LINK_FRAME_MAX);
    assert.strictEqual(Buffer.from(part.data, "utf8").toString("utf8"), part.data);
  }
  assert.strictEqual(joined(parts).stdout, stdout);
});

// witness: apps/server/src/zerops/linkCommandParts.logic.ts | stdoutTruncated: result.stdoutTruncated || !fits(result.stdout), → stdoutTruncated: result.stdoutTruncated,
it("RH-OUTPUTBOUND: A stream longer than 10 MiB keeps its first 10 MiB, cut between code points, and its result says it was cut, carries no output of its own and counts the parts sent; breaks: the operator reads a cut file as whole", () => {
  const stdout = "\u{1F600}".repeat(LINK_COMMAND_OUTPUT_MAX / 4) + "the end";
  const result = { ...ran, stdout, stderr: "short" };
  const parts = [...commandOutputParts("c3", result)];
  const kept = joined(parts);
  assert.strictEqual(Buffer.byteLength(kept.stdout, "utf8"), LINK_COMMAND_OUTPUT_MAX);
  assert.isTrue(stdout.startsWith(kept.stdout));
  assert.strictEqual(kept.stderr, "short");
  assert.deepStrictEqual(partsResult("c3", result, parts.length), {
    type: "command-result",
    id: "c3",
    ran: true,
    exitCode: 0,
    timedOut: false,
    stdout: "",
    stderr: "",
    stdoutTruncated: true,
    stderrTruncated: false,
    parts: parts.length,
  });
});
