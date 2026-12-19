/**
 * The output of an operator's command HQ asked for in parts (`LinkCommandDown.output`; mate-hq
 * `spec/mate-link.md`): `command-output` frames, stdout's then stderr's, `seq` from 0 across both,
 * each within the link's frame bound and cut between code points, and the `command-result` that
 * counts them. Each stream keeps its first {@link LINK_COMMAND_OUTPUT_MAX} UTF-8 bytes.
 *
 * @module linkCommandParts.logic
 */
import type { ExecRunResult } from "@t3tools/contracts";
import {
  LINK_COMMAND_OUTPUT_MAX,
  type LinkCommandOutputUp,
  type LinkCommandResultUp,
  linkFrameBytes,
  MATE_LINK_FRAME_MAX,
} from "@t3tools/shared/mateLink";

/** The bytes `text` takes inside a JSON frame, quotes not counted. */
const jsonBytes = (text: string): number => linkFrameBytes(JSON.stringify(text)) - 2;

/** Whether `text` fits one stream in parts whole. */
const fits = (text: string): boolean => Buffer.byteLength(text, "utf8") <= LINK_COMMAND_OUTPUT_MAX;

/** The longest start of `text` within {@link LINK_COMMAND_OUTPUT_MAX} UTF-8 bytes, cut between code points. */
const keptStart = (text: string): string => {
  if (fits(text)) return text;
  const kept = Buffer.from(text, "utf8").subarray(0, LINK_COMMAND_OUTPUT_MAX).toString("utf8");
  // A code point the cut split decodes as U+FFFD at the end: drop it.
  return kept.endsWith("\uFFFD") && !text.startsWith(kept) ? kept.slice(0, -1) : kept;
};

/** The parts of one stream from `seq`, made as they are sent, so the stream is held once. */
function* streamParts(
  id: string,
  stream: "stdout" | "stderr",
  whole: string,
  seq: number,
): Generator<LinkCommandOutputUp> {
  const text = keptStart(whole);
  // The frame around the data, with the widest seq a stream of parts can reach.
  const room =
    MATE_LINK_FRAME_MAX -
    linkFrameBytes(JSON.stringify({ type: "command-output", id, seq: 2 ** 31, stream, data: "" }));
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + room);
    for (;;) {
      const unit = text.charCodeAt(end - 1);
      if (end < text.length && unit >= 0xd800 && unit <= 0xdbff) end -= 1;
      const cost = jsonBytes(text.slice(start, end));
      if (cost <= room) break;
      end = start + Math.max(1, Math.floor(((end - start) * room) / cost) - 1);
    }
    yield { type: "command-output", id, seq, stream, data: text.slice(start, end) };
    seq += 1;
    start = end;
  }
}

/** The `command-output` frames of `result`, stdout's then stderr's, in `seq` order. */
export function* commandOutputParts(
  id: string,
  result: Pick<ExecRunResult, "stdout" | "stderr">,
): Generator<LinkCommandOutputUp> {
  let seq = 0;
  for (const part of streamParts(id, "stdout", result.stdout, seq)) {
    yield part;
    seq = part.seq + 1;
  }
  yield* streamParts(id, "stderr", result.stderr, seq);
}

/** The `command-result` after `parts` frames of `result`'s output: empty streams, each cut one marked. */
export const partsResult = (
  id: string,
  result: ExecRunResult,
  parts: number,
): LinkCommandResultUp => ({
  type: "command-result",
  id,
  ran: true,
  ...result,
  stdout: "",
  stderr: "",
  stdoutTruncated: result.stdoutTruncated || !fits(result.stdout),
  stderrTruncated: result.stderrTruncated || !fits(result.stderr),
  parts,
});
