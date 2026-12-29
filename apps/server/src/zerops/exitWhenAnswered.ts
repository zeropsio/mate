// @effect-diagnostics nodeBuiltinImport:off
// @effect-diagnostics globalTimers:off
/**
 * An update's exit, once the answer that said it is out: the release loader reads the answer as
 * the go of its switch, and an answer cut by the process ending reads as a refusal (the loader then
 * abandons the new version, and the old one starts again).
 */
import type * as NodeHttp from "node:http";
import type * as NodeHttp2 from "node:http2";

/** The longest an exit waits for its answer to leave: a line that never takes it holds no update. */
export const EXIT_ANSWER_WAIT_MS = 2_000;

/**
 * Runs `go` once `response` is handed whole to its socket (`finish`), or once its line closed
 * before that, or after `EXIT_ANSWER_WAIT_MS`: a process that ends then cuts no answer.
 */
export function exitWhenAnswered(
  response: NodeHttp.ServerResponse | NodeHttp2.Http2ServerResponse,
  go: () => void,
): void {
  let gone = false;
  const once = () => {
    if (gone) return;
    gone = true;
    clearTimeout(bound);
    go();
  };
  const bound = setTimeout(once, EXIT_ANSWER_WAIT_MS);
  response.once("finish", once);
  response.once("close", once);
}
