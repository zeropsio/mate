/**
 * A person's pointer as the others see it: the path their hand took, each point at its time on
 * the hand's own clock, played back a short, steady time behind, at the hand's own pace whatever
 * the arrival of their words does. Each word brings the path since a little before the last one,
 * so a word folded into the next or lost loses nothing. Between two points the pointer goes
 * straight; it never runs ahead of the path it has, never back along it.
 *
 * How far behind it plays follows what arrives: just before each word, a little path is left to
 * play (`KEEP_AHEAD_MS`). Left more, it goes a little faster; left less, a little slower; far
 * behind (a stall, then everything at once) it catches up at up to half again the hand's pace,
 * never in one step. Time the hand stood still is skipped where nothing moves.
 */

/** A point of a hand's path: where it was (the world's pixels) when (its own clock, ms). */
export interface HandPoint {
  readonly t: number;
  readonly x: number;
  readonly y: number;
}

/** A hand played back: what of its path is known, and where in it the playback is. */
export interface HandPlayback {
  /** The path from the point the playback is on, oldest first. */
  points: Array<HandPoint>;
  /** Where the playback is, on the hand's clock. */
  play: number;
  /** How fast the playback goes against the hand's clock: 1 at its own pace. */
  rate: number;
  /** How much path was left to play just before each of the last words. */
  lows: Array<number>;
  /** When the last word that brought path arrived, on this side's clock. */
  heardAt: number;
  /** When the playback last stepped, on this side's clock; null before its first step. */
  steppedAt: number | null;
}

/** The least path left to play just before a word arrives: room for a word a little late. */
const KEEP_AHEAD_MS = 12;
/** How often a moving hand's words come (the room's 20 a second). */
const WORD_MS = 50;
/** Words this close follow each other in a stream; a longer silence is a hand at rest. */
const STREAM_MS = 150;
/** How many words' leftovers the rate is kept by. */
const LOWS = 4;
/** Path left over or missing within this much keeps the rate at the hand's own. */
const STEADY_MS = 10;
/** Beyond it, the rate drifts by one per this much path left over or missing. */
const CATCH_MS = 400;
const SLOWEST = 0.95;
const FASTEST = 1.5;
/** How long the rate takes to settle on a new one. */
const RATE_SETTLES_MS = 120;
/** Less path than this left, the playback slows down to stand at its end, never past it. */
const BRAKE_MS = 10;
/** This close to the end of the path it stands there. */
const REST_MS = 0.5;
/** A frame longer than this: the page was hidden, and the playback goes on from near the end. */
const HIDDEN_MS = 250;
/** The most the playback stays behind the newest point. */
const FAR_BEHIND_MS = 1000;
/** A point's time is said in whole ms: a hand standing still starts to move within a frame. */
const FRAME_MS = 16;

/**
 * Takes in a word's path, oldest first. `stillMs`: a gap this long between two points of an
 * unbroken path is the hand standing still at the first. `joined`: the path goes on from the last
 * point known (a path's first point may be one known already, which joins it too).
 */
export function hearPath(
  playback: HandPlayback | null,
  path: ReadonlyArray<HandPoint>,
  now: number,
  stillMs: number,
  joined = false,
): HandPlayback | null {
  const newest = path.at(-1);
  if (newest === undefined) return playback;
  const end = playback?.points.at(-1);
  // A first word, or a clock gone back (another tab of theirs): it stands at the newest point.
  if (!playback || !end || newest.t < end.t - FAR_BEHIND_MS)
    return {
      points: [newest],
      play: newest.t,
      rate: 1,
      lows: [],
      heardAt: now,
      steppedAt: null,
    };
  if (newest.t <= end.t) return playback;
  if (now - playback.heardAt < STREAM_MS) {
    // As of now: the playback went on since its last step.
    const since = playback.steppedAt === null ? 0 : Math.max(0, now - playback.steppedAt);
    playback.lows.push(Math.max(0, end.t - playback.play - since * playback.rate));
    if (playback.lows.length > LOWS) playback.lows.shift();
  } else playback.lows = [];
  playback.heardAt = now;
  let unbroken = joined || path[0]!.t <= end.t;
  let previous = end;
  for (const point of path) {
    if (point.t <= previous.t) continue;
    if (unbroken && point.t - previous.t > stillMs)
      playback.points.push({ t: point.t - FRAME_MS, x: previous.x, y: previous.y });
    playback.points.push(point);
    previous = point;
    unbroken = true;
  }
  if (newest.t - playback.play > FAR_BEHIND_MS) playback.play = newest.t - FAR_BEHIND_MS;
  const { points } = playback;
  while (points.length > 1 && points[1]!.t <= playback.play) points.shift();
  return playback;
}

/** Where the path is at a time: straight between the two points around it. */
function pathAt(points: ReadonlyArray<HandPoint>, t: number): { x: number; y: number } {
  let before = points[0]!;
  for (const point of points) {
    if (point.t >= t) {
      const span = point.t - before.t;
      const share = span <= 0 ? 1 : (t - before.t) / span;
      return {
        x: before.x + (point.x - before.x) * share,
        y: before.y + (point.y - before.y) * share,
      };
    }
    before = point;
  }
  return { x: before.x, y: before.y };
}

/** Moves the playback on to this side's `now` and answers where the pointer stands. */
export function stepPlayback(playback: HandPlayback, now: number): { x: number; y: number } {
  const { points } = playback;
  const end = points.at(-1)!.t;
  const ms = playback.steppedAt === null ? 0 : Math.max(0, now - playback.steppedAt);
  playback.steppedAt = now;
  if (ms > HIDDEN_MS) playback.play = Math.max(playback.play, end - KEEP_AHEAD_MS);
  skipStill(playback, end - KEEP_AHEAD_MS - WORD_MS);
  const least = playback.lows.length === 0 ? KEEP_AHEAD_MS : Math.min(...playback.lows);
  // Within a little of it the playback keeps the hand's pace: a word a little early or late
  // changes nothing.
  const off = least - KEEP_AHEAD_MS;
  const beyond = Math.sign(off) * Math.max(0, Math.abs(off) - STEADY_MS);
  const wanted = Math.min(FASTEST, Math.max(SLOWEST, 1 + beyond / CATCH_MS));
  playback.rate += (wanted - playback.rate) * Math.min(1, ms / RATE_SETTLES_MS);
  const brake = Math.min(1, (end - playback.play) / BRAKE_MS);
  playback.play = Math.min(end, playback.play + ms * playback.rate * brake);
  // At the end it rests: its next step, whenever a word comes, starts from then.
  if (end - playback.play < REST_MS) {
    playback.play = end;
    playback.steppedAt = null;
  }
  while (points.length > 1 && points[1]!.t <= playback.play) points.shift();
  return pathAt(points, playback.play);
}

/** Time where the hand stood still is passed at once, up to `until`: nothing moves meanwhile. */
function skipStill(playback: HandPlayback, until: number) {
  const { points } = playback;
  for (let index = 0; index + 1 < points.length; index += 1) {
    const from = points[index]!;
    const to = points[index + 1]!;
    if (to.t <= playback.play) continue;
    if (from.t > playback.play || from.x !== to.x || from.y !== to.y) return;
    playback.play = Math.max(playback.play, Math.min(to.t, until));
    if (playback.play < to.t) return;
  }
}

/** Whether the playback stands at the end of what it knows: nothing to play until a word comes. */
export function playedOut(playback: HandPlayback): boolean {
  return playback.play >= playback.points.at(-1)!.t;
}

/** The hand's whole path at once, for less motion: the pointer stands at its newest point. */
export function playNewest(playback: HandPlayback): { x: number; y: number } {
  const end = playback.points.at(-1)!;
  playback.play = end.t;
  playback.points = [end];
  return { x: end.x, y: end.y };
}
