import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { useEffect, useEffectEvent, useRef } from "react";

import { mateTintStyle } from "~/components/zerops/mateTint";
import { onReducedMotionChange, prefersReducedMotion } from "~/lib/reducedMotion";
import { type Call, callPose } from "~/zerops/voice/call/call.logic";
import { CallFigure, type CallLevels } from "~/zerops/voice/call/callFigure";
import { type CallLoop, createCallLoop } from "~/zerops/voice/call/callLoop";

import { CALL_ABOVE, CALL_BELOW, callColorsOf, callShapeOf, drawCall } from "./callDrawing";

/** What stands on the box's top edge: a drawer, a tab, the crew's line, a question. */
const ON_THE_EDGE =
  ".chat-composer-top-drawer, .chat-composer-shoulder-tab, .chat-composer-glass-shell-attached, [data-composer-notices], [data-composer-crew-line], [data-chat-composer-asks]";
/** A mark at its loudest across the edge, and over what stands on that edge, px. */
const HEIGHT = 7;
const HEIGHT_OVER = 4;
const OVER = 6;
const LEAP = 118;

export interface CallSound {
  readonly levels: () => CallLevels;
  /** Tells when a voice can be heard; returns what stops the telling. */
  readonly onSound: (listener: () => void) => () => void;
}

/**
 * The Mate's face over the edge it stands on, and both voices as marks along that edge. It lies over
 * the lane's foot; the message box under it is never touched.
 */
export function CallStage({
  call,
  sound,
  tint,
  shape,
  size,
  faceX,
  from,
}: {
  readonly call: Call;
  readonly sound: CallSound;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
  /** The face, px. */
  readonly size: number;
  /** Its centre from the left. */
  readonly faceX: number;
  /** Where on the page the press that called stood; `null`: it stands in its place at once. */
  readonly from: number | null;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<{ readonly figure: CallFigure; readonly loop: CallLoop } | null>(null);
  const pose = callPose(call);
  const levels = useEffectEvent(() => sound.levels());
  const enter = useEffectEvent((figure: CallFigure, canvas: HTMLCanvasElement) => {
    figure.still = prefersReducedMotion();
    if (call.muted) figure.mute(true);
    if (call.link === "connecting" && from !== null)
      figure.call(from - canvas.getBoundingClientRect().left);
    else figure.stand(pose);
    if (call.link === "dropped") figure.dropped();
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const figure = new CallFigure(callShapeOf(shape, size, faceX));
    let colors = callColorsOf(canvas);
    const footer = canvas.closest("[data-footer-composer]");
    const covered = () => footer !== null && footer.querySelector(ON_THE_EDGE) !== null;
    const loop = createCallLoop(
      {
        now: () => performance.now(),
        requestFrame: (callback) => requestAnimationFrame(callback),
        cancelFrame: (handle) => cancelAnimationFrame(handle),
        after: (ms, callback) => {
          const timer = setTimeout(callback, ms);
          return () => clearTimeout(timer);
        },
        reducedMotion: prefersReducedMotion,
      },
      figure,
      {
        levels,
        draw: () => {
          const over = covered();
          drawCall(canvas, figure, {
            shape,
            size,
            colors,
            height: over ? HEIGHT_OVER : HEIGHT,
            over: over ? OVER : 0,
          });
        },
      },
    );
    const fit = () => {
      canvas.width = Math.round(canvas.clientWidth * devicePixelRatio);
      canvas.height = Math.round((CALL_ABOVE + CALL_BELOW) * devicePixelRatio);
      figure.resize(canvas.clientWidth);
      loop.wake();
    };
    fit();
    enter(figure, canvas);
    const resized = new ResizeObserver(fit);
    resized.observe(canvas);
    const themed = new MutationObserver(() => {
      colors = callColorsOf(canvas);
      loop.wake();
    });
    themed.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    const undoMotion = onReducedMotionChange(loop.wake);
    stageRef.current = { figure, loop };
    return () => {
      stageRef.current = null;
      undoMotion();
      themed.disconnect();
      resized.disconnect();
      loop.stop();
    };
  }, [shape, size, faceX]);

  useEffect(() => sound.onSound(() => stageRef.current?.loop.wake()), [sound]);

  const { link, muted } = call;
  const sent = call.message?.phase === "sent";
  // What changed since the last picture is played once, never what a call already was when shown.
  const seen = useRef({ link, sent });
  useEffect(() => {
    const stage = stageRef.current;
    if (stage === null) return;
    const { figure, loop } = stage;
    const was = seen.current;
    seen.current = { link, sent };
    if (link !== was.link) {
      // Called again from its last words: the face that went under the edge comes back.
      if (was.link === "ended") figure.stand(pose);
      if (link === "live") figure.answered();
      if (link === "dropped") figure.dropped();
      if (link === "ended") figure.leave();
    }
    if (sent && !was.sent) figure.bow();
    figure.mute(muted);
    figure.strike(pose);
    if (pose === "done") figure.leap(LEAP);
    loop.wake();
  }, [link, muted, sent, pose]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 w-full"
      data-call-stage={pose}
      style={{ ...mateTintStyle(tint), height: CALL_ABOVE + CALL_BELOW, bottom: -CALL_BELOW }}
    />
  );
}
