import { expect, it } from "vite-plus/test";
import { runMove } from "./runPhase.ts";

// witness: apps/server/src/zerops/crew/engine/runPhase.ts | from === "paused-wrapping-up" ? "wrapping-up" → from === "paused-wrapping-up" ? "running"
it("CD-RP-MOVES: Every phase answers every input as the engine moves", () => {
  const N = "none",
    Q = "up-next",
    S = "starting",
    R = "running",
    P = "paused",
    W = "wrapping-up",
    H = "paused-wrapping-up";
  const X = "refused",
    L = "late",
    A = "stay";
  const phases = [N, Q, S, R, P, W, H] as const;
  const cases = [
    [{ type: "start", turn: "busy" }, Q, X, X, X, X, X, X],
    [{ type: "start", turn: "setup" }, S, S, X, X, X, X, X],
    [{ type: "start", turn: "ready" }, R, R, X, X, X, X, X],
    [{ type: "turnFree", turn: "setup" }, L, S, L, L, L, L, L],
    [{ type: "turnFree", turn: "ready" }, L, R, L, L, L, L, L],
    [{ type: "turnFree", turn: "missed" }, L, N, L, L, L, L, L],
    [{ type: "copiesReady", ready: false }, L, L, A, L, L, L, L],
    [{ type: "copiesReady", ready: true }, L, L, R, L, L, L, L],
    [{ type: "startBlocked", held: true }, L, L, A, L, L, L, L],
    [{ type: "startBlocked", held: false }, L, L, N, L, L, L, L],
    [{ type: "retryStart", held: true }, X, X, A, X, X, X, X],
    [{ type: "retryStart", held: false }, X, X, X, X, X, X, X],
    [{ type: "pause", reason: "refused" }, X, X, X, P, X, H, X],
    [{ type: "resume" }, X, X, X, X, R, X, W],
    [{ type: "finish", push: true }, X, X, X, W, X, A, X],
    [{ type: "finish", push: false }, X, X, X, N, X, A, X],
    [{ type: "handBackOk", result: "follow" }, L, L, A, A, A, A, A],
    [{ type: "handBackOk", result: "partial" }, L, L, A, A, A, A, A],
    [{ type: "handBackOk", result: "changed" }, L, L, A, A, A, R, P],
    [{ type: "handBackOk", result: "complete" }, L, L, A, A, A, N, P],
    [{ type: "handBackFailed" }, L, L, N, A, A, R, P],
    [{ type: "stop" }, X, X, N, N, N, N, N],
    [{ type: "dropNext", matches: true }, X, N, X, X, X, X, X],
    [{ type: "dropNext", matches: false }, X, X, X, X, X, X, X],
  ] as const;
  for (const [input, ...expected] of cases) {
    expect
      .soft(
        phases.map((from) => runMove(from, input)),
        JSON.stringify(input),
      )
      .toEqual(expected);
  }
});
