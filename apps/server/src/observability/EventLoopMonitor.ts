// @effect-diagnostics nodeBuiltinImport:off - event loop utilization and the clock come from node:perf_hooks.
import * as NodePerfHooks from "node:perf_hooks";

import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schedule from "effect/Schedule";

import { makeLagTracker } from "./lagTracker.ts";

// A timer every LAG_TIMER_MS records how late it fires (`makeLagTracker`), and each read
// takes the gap still pending, so a stall reads in full whenever it falls, a sample's own
// moment included; every stall over 3 s is caught. The cost is one JS callback a second.
// Node's native delay histogram costs none, but it drops the first gap after each reset:
// a stall the sample read raced, or one in the second after a read, never showed.
const LAG_TIMER_MS = 1000;
const STALL_THRESHOLD_MS = 2000;
const SAMPLE_INTERVAL = "30 seconds";

/** One sample interval as Node reports it. Delay and active time in ms, CPU in µs. */
interface EventLoopReadings {
  readonly delayMaxMs: number;
  readonly activeMs: number;
  readonly utilization: number;
  readonly usage: Pick<
    NodeJS.ResourceUsage,
    | "userCPUTime"
    | "systemCPUTime"
    | "majorPageFault"
    | "minorPageFault"
    | "involuntaryContextSwitches"
  >;
  readonly rssBytes: number;
}

// Runs the lag timer for the layer's lifetime. Each read returns the readings since
// the previous read.
const makeNodeSampler = Effect.gen(function* () {
  const lag = makeLagTracker(LAG_TIMER_MS, NodePerfHooks.performance.now());
  yield* Effect.sync(() => lag.tick(NodePerfHooks.performance.now())).pipe(
    Effect.repeat(Schedule.spaced(`${LAG_TIMER_MS} millis`)),
    Effect.forkScoped,
  );
  let elu = NodePerfHooks.performance.eventLoopUtilization();
  let usage = process.resourceUsage();

  // @effect-diagnostics-next-line returnEffectInGen:off - the read effect is the result.
  return Effect.sync(() => {
    const nextElu = NodePerfHooks.performance.eventLoopUtilization();
    const nextUsage = process.resourceUsage();
    const loop = NodePerfHooks.performance.eventLoopUtilization(nextElu, elu);
    const readings: EventLoopReadings = {
      delayMaxMs: Math.round(lag.take(NodePerfHooks.performance.now())),
      activeMs: loop.active,
      utilization: loop.utilization,
      usage: {
        userCPUTime: nextUsage.userCPUTime - usage.userCPUTime,
        systemCPUTime: nextUsage.systemCPUTime - usage.systemCPUTime,
        majorPageFault: nextUsage.majorPageFault - usage.majorPageFault,
        minorPageFault: nextUsage.minorPageFault - usage.minorPageFault,
        involuntaryContextSwitches:
          nextUsage.involuntaryContextSwitches - usage.involuntaryContextSwitches,
      },
      rssBytes: process.memoryUsage.rss(),
    };
    elu = nextElu;
    usage = nextUsage;
    return readings;
  });
});

/**
 * Returns the stall to report for one sample in ms, or undefined when there was none.
 */
const stallMs = ({ delayMaxMs: delayMs, activeMs }: EventLoopReadings) => {
  // A stall is time the loop spent running code, so it counts as active time. libuv's
  // clock keeps running while the system sleeps on macOS and Windows, so a sleep also
  // reads as delay, but the loop spent it idle in poll.
  if (delayMs <= STALL_THRESHOLD_MS || activeMs < delayMs) return undefined;
  return delayMs;
};

/**
 * Samples event loop health every 30 s and records a `server.eventLoop.stall` span
 * with a warning when the loop stalled for more than 2 s, so stalls land in
 * the local trace file and Settings > Diagnostics without OTLP.
 */
export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const sample = yield* makeNodeSampler;
    const tick = Effect.gen(function* () {
      const readings = yield* sample;
      const delayMaxMs = stallMs(readings);
      if (delayMaxMs === undefined) return;
      const { utilization, usage, rssBytes } = readings;
      // Root, as the stall has no caller to attach to. Warn level keeps it when
      // T3CODE_TRACE_MIN_LEVEL is raised to cut trace noise.
      yield* Effect.logWarning(`event loop stalled for ${delayMaxMs} ms`).pipe(
        Effect.withSpan("server.eventLoop.stall", {
          root: true,
          level: "Warn",
          attributes: {
            delayMaxMs,
            utilization: Math.round(utilization * 100) / 100,
            cpuUserMs: Math.round(usage.userCPUTime / 1000),
            cpuSystemMs: Math.round(usage.systemCPUTime / 1000),
            majorPageFaults: usage.majorPageFault,
            minorPageFaults: usage.minorPageFault,
            involuntaryContextSwitches: usage.involuntaryContextSwitches,
            rssMb: Math.round(rssBytes / 1024 / 1024),
          },
        }),
      );
    });
    const wait = Effect.sleep(SAMPLE_INTERVAL);
    // The layer builds before the rest of the server, so the first sample covers
    // startup work such as migrations and projection bootstrap. That can block the
    // loop for seconds on a large database, so skip it rather than warn at every
    // launch. Layers build outside any span, so this fiber retains no parent span.
    yield* wait.pipe(
      Effect.andThen(sample),
      Effect.andThen(wait.pipe(Effect.andThen(tick), Effect.forever)),
      Effect.forkScoped,
    );
  }),
);
