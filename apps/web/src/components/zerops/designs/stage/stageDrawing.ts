/**
 * The stage's drawing: one canvas under the live pages that shows every other page as the
 * picture its page drew of itself, its ground until one is made, and every page's edge. The rest
 * of the canvas knows only `StageDrawing`; WebGL2 answers it here (every browser has it, and a few
 * thousand pictures are far inside what it draws in a frame).
 */
import type { Box } from "@t3tools/shared/design/model";

import type { CanvasView } from "../designSession";
import type { PageStill } from "./pageStills";
import { PICTURE_BYTES } from "./stillNeed";

/** One page as the stage draws it. */
export interface StagePage {
  readonly screen: string;
  /** Where it stands on the canvas, as tall as it stands, in the canvas's own pixels. */
  readonly box: Box;
  /** Its picture; none made yet: its ground. */
  readonly still: PageStill | undefined;
  /** Its live page stands over it: only its edge is drawn here. */
  readonly covered: boolean;
  /** A thing lying loose, no page: no edge is drawn round it. */
  readonly bare?: true;
  /** The ground its page paints (`groundOf`): what stands in its place until its picture comes. */
  readonly ground: StageColour;
  /** Close up, the part in sight its live page drew sharp (`closePieces.ts`), over its frame. */
  readonly piece?: { readonly box: Box; readonly bitmap: ImageBitmap };
}

/** Colours as straight sRGB 0–1 with alpha. */
export type StageColour = readonly [number, number, number, number];

export interface StageLook {
  /** A page's edge, one canvas pixel outside it at any zoom (the frames' `ring-1`). */
  readonly edge: StageColour;
}

export interface StageDrawing {
  /**
   * Draws the view now: `pages` in the order they stand, under each other. Answers whether some
   * picture waits to be taken in (the next frame should draw again).
   */
  readonly draw: (
    view: CanvasView,
    pages: ReadonlyArray<StagePage>,
    look: StageLook,
    /** A page's first picture fades in over its ground (the canvas is seen); else it stands. */
    fades: boolean,
    /** The view moves: only a page with no picture yet takes one in. */
    moving: boolean,
  ) => {
    /** Pictures wait for a frame with room: draw again next frame. */
    readonly behind: boolean;
    /** Pictures wait for the view to rest: draw again once it does. */
    readonly resting: boolean;
  };
  /** Whether it draws a picture of the page now (after the last `draw`). */
  readonly holds: (screen: string) => boolean;
  /** The canvas's size in device pixels changed. */
  readonly resize: (width: number, height: number, scale: number) => void;
  readonly dispose: () => void;
}

/** Pixels of pictures taken in per frame at most: a big one goes alone, the rest the next frame. */
const TAKEN_PER_FRAME = 3_000_000;
/** How long a page's first picture takes to come in over its ground. */
const FADES_MS = 160;
/** What a mark that paints no ground (an edge, a live page's hole) carries in its place. */
const NO_GROUND: StageColour = [0, 0, 0, 0];
/**
 * Bytes of pictures held at most, the ones drawn longest ago first to go: the pictures' budget
 * with their smaller levels (a third more), as every texture is of a picture the budget holds.
 */
const HELD_BYTES = Math.round(PICTURE_BYTES * 1.34);

const VERTEX = `#version 300 es
layout(location=0) in vec4 box;
layout(location=1) in float mode;
layout(location=2) in vec4 tint;
flat out vec4 ground;
uniform vec3 view;
uniform vec2 size;
uniform float scale;
out vec4 deviceBox;
flat out float drawn;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec4 d = vec4(box.xy * view.z + view.xy, box.zw * view.z);
  deviceBox = d;
  drawn = mode;
  ground = tint;
  // Out by one canvas pixel for the edge, by one device pixel for the page's own soft border.
  float out_ = mode < 0.5 ? scale + 1.0 : 1.0;
  vec2 p = d.xy - out_ + corner * (d.zw + 2.0 * out_);
  gl_Position = vec4(p / size * 2.0 - 1.0, 0.0, 1.0);
  gl_Position.y = -gl_Position.y;
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec4 deviceBox;
flat in float drawn;
uniform vec2 size;
uniform float scale;
uniform vec4 edge;
flat in vec4 ground;
uniform sampler2D picture;
// Where the picture lies, in device pixels: its page's box, or whole pixels ('laidOf').
uniform vec4 laid;
uniform float fade;
out vec4 colour;
// How much of this device pixel the box covers: the box filter the browser rasterizes with.
float cover(vec2 pixel, vec4 b) {
  vec2 lo = max(pixel - 0.5, b.xy);
  vec2 hi = min(pixel + 0.5, b.xy + b.zw);
  vec2 c = clamp(hi - lo, 0.0, 1.0);
  return c.x * c.y;
}
void main() {
  vec2 pixel = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  float inside = cover(pixel, deviceBox);
  if (drawn < 0.5) {
    float ring = cover(pixel, deviceBox + vec4(-scale, -scale, 2.0 * scale, 2.0 * scale)) - inside;
    if (ring <= 0.0) discard;
    colour = vec4(edge.rgb, 1.0) * edge.a * ring;
    return;
  }
  if (inside <= 0.0) discard;
  if (drawn > 2.5) {
    if (inside < 0.5) discard;
    colour = vec4(0.0);
    return;
  }
  if (drawn < 1.5) {
    colour = vec4(ground.rgb, 1.0) * ground.a * inside;
    return;
  }
  vec2 at = pixel - laid.xy;
  // Below what the picture shows of a page grown since: its ground.
  if (at.y > laid.w + 1.0) {
    colour = vec4(ground.rgb, 1.0) * ground.a * inside;
    return;
  }
  colour = texture(picture, at / laid.zw) * inside * fade;
}`;

/**
 * Where a picture lies on the canvas, in device pixels. One as fine as its page stands, or twice as
 * fine, lies on whole pixels, as the browser rasters a live page: half a pixel off, every thin line
 * would be smeared over two. Any other fills the part of the box it shows.
 */
function laidOf(
  box: Box,
  shown: number,
  picture: { readonly width: number; readonly height: number },
): readonly [number, number, number, number] {
  const fine = [1, 2].find((by) => Math.abs(picture.width / by - box.width) <= 1);
  return fine === undefined
    ? [box.x, box.y, box.width, box.height * shown]
    : [Math.round(box.x), Math.round(box.y), picture.width / fine, picture.height / fine];
}

/** The pages whose boxes, `margin` wider, touch another's: drawn in order, one by one. */
function overlapping(pages: ReadonlyArray<StagePage>, margin: number): ReadonlySet<string> {
  const byLeft = pages.toSorted((a, b) => a.box.x - b.box.x);
  const tangled = new Set<string>();
  const open: StagePage[] = [];
  for (const page of byLeft) {
    const { x, y, height } = page.box;
    for (let i = open.length - 1; i >= 0; i -= 1) {
      const other = open[i]!;
      if (other.box.x + other.box.width + margin < x) {
        open.splice(i, 1);
        continue;
      }
      if (other.box.y < y + height + margin && y < other.box.y + other.box.height + margin) {
        tangled.add(page.screen);
        tangled.add(other.screen);
      }
    }
    open.push(page);
  }
  return tangled;
}

interface Held {
  readonly texture: WebGLTexture;
  readonly bitmap: ImageBitmap;
  /** Its size in pixels, known once its store closed it too. */
  readonly width: number;
  readonly height: number;
  readonly bytes: number;
  used: number;
  /** When it was first drawn, for a first picture's fade; -Infinity: it stands at once. */
  since: number;
}

/** The stage's drawing on `canvas`; null where the browser draws no WebGL2 at all. */
export function createStageDrawing(
  canvas: HTMLCanvasElement,
  /** Told when the graphics card gave the canvas back after losing it: draw again. */
  onRestored: () => void,
): StageDrawing | null {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
  });
  if (!gl) return null;
  let scale = 1;
  let frame = 0;
  let lost = false;
  let parts: ReturnType<typeof makeParts> | null = null;
  const held = new Map<string, Held>();
  /**
   * Pages seen here, as their picture or live, kept across a lost context: theirs never fades in
   * again (a picture that follows its live page is the same pixels).
   */
  const pictured = new Set<string>();
  let heldBytes = 0;
  /** Each page's piece, taken in as it comes: one a page, as large as the stage at most. */
  const pieces = new Map<
    string,
    { readonly bitmap: ImageBitmap; readonly texture: WebGLTexture }
  >();

  const makeParts = () => {
    const shader = (kind: number, source: string) => {
      const made = gl.createShader(kind)!;
      gl.shaderSource(made, source);
      gl.compileShader(made);
      return made;
    };
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    const where = (name: string) => gl.getUniformLocation(program, name);
    const boxes = gl.createBuffer();
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, boxes);
    for (const at of [0, 1, 2]) {
      gl.enableVertexAttribArray(at);
      gl.vertexAttribDivisor(at, 1);
    }
    return {
      program,
      boxes,
      vao,
      view: where("view"),
      size: where("size"),
      scale: where("scale"),
      edge: where("edge"),
      picture: where("picture"),
      laid: where("laid"),
      fade: where("fade"),
    };
  };

  const letGo = (screen: string) => {
    const one = held.get(screen);
    if (!one) return;
    if (!lost) gl.deleteTexture(one.texture);
    heldBytes -= one.bytes;
    held.delete(screen);
  };

  /** The texture of a still, taken in now if the frame has room; else the one held before, if any. */
  const take = (
    still: PageStill,
    room: { pixels: number; resting: boolean },
    comes: boolean,
    moving: boolean,
  ): Held | undefined => {
    const known = held.get(still.screen);
    if (known?.bitmap === still.bitmap) return known;
    const { bitmap } = still;
    // A picture let go of by its store (closed): what was held stays.
    if (bitmap.width === 0 || bitmap.height === 0) return known;
    // While the view moves only a page with no picture at all takes one in; the others wait for
    // it to rest.
    if (moving && known) {
      room.resting = true;
      return known;
    }
    const pixels = bitmap.width * bitmap.height;
    if (pixels > room.pixels && room.pixels < TAKEN_PER_FRAME) {
      room.pixels = -1;
      return known;
    }
    // Never more than the stage holds: what is drawn now stays, the new one waits.
    const bytes = Math.round(pixels * 4 * 1.34);
    if (heldBytes - (known?.bytes ?? 0) + bytes > HELD_BYTES) {
      loseOldest(bytes - (known?.bytes ?? 0));
      if (heldBytes - (known?.bytes ?? 0) + bytes > HELD_BYTES) return known;
    }
    room.pixels -= pixels;
    // A picture that takes another's place stands at once: the same page, drawn again.
    const first = known === undefined && comes && !pictured.has(still.screen);
    pictured.add(still.screen);
    letGo(still.screen);
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const one: Held = {
      texture,
      bitmap,
      width: bitmap.width,
      height: bitmap.height,
      bytes,
      used: frame,
      since: first ? Number.NaN : -Infinity,
    };
    held.set(still.screen, one);
    heldBytes += one.bytes;
    return one;
  };

  /** A page's piece as a texture: taken in at once, whatever the frame's room (it is one). */
  const pieceOf = (screen: string, bitmap: ImageBitmap): WebGLTexture => {
    const known = pieces.get(screen);
    if (known?.bitmap === bitmap) return known.texture;
    if (known) gl.deleteTexture(known.texture);
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
    // Made smaller as the view zooms out: the levels keep its words whole until it goes.
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    pieces.set(screen, { bitmap, texture });
    return texture;
  };

  /** Lets go of pictures not drawn this frame, the oldest drawn first, until `more` fits. */
  const loseOldest = (more = 0) => {
    if (heldBytes + more <= HELD_BYTES) return;
    const oldest = [...held]
      .filter(([, one]) => one.used < frame)
      .sort((a, b) => a[1].used - b[1].used);
    for (const [screen] of oldest) {
      if (heldBytes + more <= HELD_BYTES) break;
      letGo(screen);
    }
  };

  /** Each draw's floats: its box (4), its mode (1), its ground (4). */
  const FLOATS = 9;
  /** The attributes read from the `at`th draw in the buffer on. */
  const pointAt = (at: number) => {
    const bytes = at * FLOATS * 4;
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, FLOATS * 4, bytes);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, FLOATS * 4, bytes + 16);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, FLOATS * 4, bytes + 20);
  };
  let boxData = new Float32Array(0);
  const draw: StageDrawing["draw"] = (view, pages, look, fades, moving) => {
    if (lost) return { behind: false, resting: false };
    parts ??= makeParts();
    frame += 1;
    const { width, height } = canvas;
    const v = { x: view.x * scale, y: view.y * scale, z: view.zoom * scale };
    // A page gone from the design lets go of its picture at once.
    if (held.size > pages.length) {
      const standing = new Set(pages.map((page) => page.screen));
      for (const screen of held.keys()) if (!standing.has(screen)) letGo(screen);
      for (const screen of pictured) if (!standing.has(screen)) pictured.delete(screen);
    }
    // Only what stands in the view, with its edge's pixel of margin.
    const seen = pages.filter(({ box }) => {
      const left = box.x * v.z + v.x;
      const top = box.y * v.z + v.y;
      return (
        left - scale < width &&
        left + box.width * v.z + scale > 0 &&
        top - scale < height &&
        top + box.height * v.z + scale > 0
      );
    });
    const tangled = overlapping(seen, (2 * scale) / v.z);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(parts.program);
    gl.uniform3f(parts.view, v.x, v.y, v.z);
    gl.uniform2f(parts.size, width, height);
    gl.uniform1f(parts.scale, scale);
    gl.uniform4f(parts.edge, ...look.edge);
    gl.uniform1i(parts.picture, 0);
    gl.activeTexture(gl.TEXTURE0);
    const room = { pixels: TAKEN_PER_FRAME, resting: false };
    const now = performance.now();
    let fading = false;
    /** One draw: a box in a mode (0 edge, 1 ground, 2 picture, 3 a live page's hole). */
    interface Mark {
      readonly box: Box;
      readonly mode: number;
      readonly ground?: StageColour;
      readonly one?: Held;
      readonly shown?: number;
      readonly fade?: number;
      /** A piece: its box in device pixels, its texture. */
      readonly piece?: WebGLTexture;
    }
    /** A page's piece over it, its box worked out here in device pixels: at rest whole ones. */
    const pieceMark = (page: StagePage): Mark[] => {
      if (!page.piece) return [];
      const { box, bitmap } = page.piece;
      return [
        {
          box: {
            x: box.x * v.z + v.x,
            y: box.y * v.z + v.y,
            width: box.width * v.z,
            height: box.height * v.z,
          },
          mode: 2,
          piece: pieceOf(page.screen, bitmap),
        },
      ];
    };
    const marksOf = (page: StagePage): Mark[] => {
      if (page.covered) {
        pictured.add(page.screen);
        return [{ box: page.box, mode: 3 }, ...pieceMark(page)];
      }
      const one = page.still ? take(page.still, room, fades, moving) : undefined;
      const { ground } = page;
      if (!one || !page.still) return [{ box: page.box, mode: 1, ground }];
      one.used = frame;
      // Its fade starts as it is first drawn; its ground stands under it meanwhile.
      if (Number.isNaN(one.since)) one.since = now;
      const fade = Math.min(1, (now - one.since) / FADES_MS);
      if (fade < 1) fading = true;
      const { box } = page;
      // The picture shows its page as tall as it was drawn; the page may stand taller now.
      const shown = Math.min(
        1,
        (page.still.page.height * (box.width / page.still.page.width)) / box.height,
      );
      const picture = { box, mode: 2, one, shown, fade, ground };
      return [...(fade < 1 ? [{ box, mode: 1, ground }] : []), picture, ...pieceMark(page)];
    };
    // Pages that touch no other in one go: every edge and ground at once, then each picture.
    // Where pages overlap, each is drawn whole in the pages' order, over the one under it, and a
    // live page there clears what stands under it so its frame shows.
    const piecesDrawn = new Set<string>();
    const edges: Mark[] = [];
    const grounds: Mark[] = [];
    const pictures: Mark[] = [];
    const ordered: Mark[] = [];
    for (const page of seen) {
      const marks = marksOf(page);
      if (page.piece) piecesDrawn.add(page.screen);
      if (tangled.has(page.screen)) {
        if (!page.covered && !page.bare) ordered.push({ box: page.box, mode: 0 });
        ordered.push(...marks);
        continue;
      }
      if (!page.bare) edges.push({ box: page.box, mode: 0 });
      for (const mark of marks) {
        if (mark.mode === 1) grounds.push(mark);
        else if (mark.mode === 2) pictures.push(mark);
      }
    }
    const all = [...edges, ...grounds, ...pictures, ...ordered];
    if (boxData.length < all.length * FLOATS) boxData = new Float32Array(all.length * FLOATS * 2);
    for (const [i, { box, mode, ground }] of all.entries()) {
      const at = i * FLOATS;
      boxData[at] = box.x;
      boxData[at + 1] = box.y;
      boxData[at + 2] = box.width;
      boxData[at + 3] = box.height;
      boxData[at + 4] = mode;
      boxData.set(ground ?? NO_GROUND, at + 5);
    }
    gl.bindVertexArray(parts.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, parts.boxes);
    gl.bufferData(gl.ARRAY_BUFFER, boxData.subarray(0, all.length * FLOATS), gl.STREAM_DRAW);
    pointAt(0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, edges.length + grounds.length);
    const one = (mark: Mark, at: number) => {
      pointAt(at);
      if (mark.piece) {
        // Its box is in device pixels already: worked out in doubles, whole at rest.
        gl.uniform3f(parts!.view, 0, 0, 1);
        gl.uniform4f(parts!.laid, mark.box.x, mark.box.y, mark.box.width, mark.box.height);
        gl.uniform1f(parts!.fade, 1);
        gl.bindTexture(gl.TEXTURE_2D, mark.piece);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
        gl.uniform3f(parts!.view, v.x, v.y, v.z);
        return;
      }
      if (mark.mode === 2) {
        const on = {
          x: mark.box.x * v.z + v.x,
          y: mark.box.y * v.z + v.y,
          width: mark.box.width * v.z,
          height: mark.box.height * v.z,
        };
        gl.uniform4f(parts!.laid, ...laidOf(on, mark.shown ?? 1, mark.one!));
        gl.uniform1f(parts!.fade, mark.fade ?? 1);
        gl.bindTexture(gl.TEXTURE_2D, mark.one!.texture);
      }
      // A hole writes the stage clear where a live page stands, whatever was drawn under it.
      if (mark.mode === 3) gl.disable(gl.BLEND);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
      if (mark.mode === 3) gl.enable(gl.BLEND);
    };
    const first = edges.length + grounds.length;
    for (let i = first; i < all.length; i += 1) one(all[i]!, i);
    pointAt(0);
    for (const [screen, { texture }] of pieces) {
      if (piecesDrawn.has(screen)) continue;
      gl.deleteTexture(texture);
      pieces.delete(screen);
    }
    loseOldest();
    return { behind: room.pixels < 0 || fading, resting: room.resting };
  };

  const onLost = (event: Event) => {
    event.preventDefault();
    lost = true;
    parts = null;
    held.clear();
    pieces.clear();
    heldBytes = 0;
  };
  const onBack = () => {
    lost = false;
    onRestored();
  };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onBack);

  return {
    draw,
    holds: (screen) => held.has(screen),
    resize: (width, height, next) => {
      scale = next;
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
    },
    dispose: () => {
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onBack);
      for (const screen of held.keys()) letGo(screen);
      for (const { texture } of pieces.values()) gl.deleteTexture(texture);
      pieces.clear();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
