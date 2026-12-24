/**
 * Joining shapes: two or more drawn shapes (rectangles, ellipses, polygons, stars, pen paths, the
 * shapes of a dropped drawing) become one joined shape (`joined.ts`) that keeps them as its parts,
 * at the very place and size they had. Its kind can change afterwards; Flatten keeps only its
 * outline, Separate gives its parts back.
 *
 * A shape drawn as a page element becomes the SVG shape it draws, read from the page as laid out:
 * a box with alike corners a `<rect>`, a round one an `<ellipse>`, uneven corners a path, a turn
 * or a stretch its `transform`. A drawing (`<svg>`) brings its shapes, placed by its view box.
 */
import { applyEdit } from "@t3tools/shared/design/edit";
import { readScreenSource } from "@t3tools/shared/design/tree";
import type { Box, NodeId, ScreenEdit, ScreenNode, ScreenTree } from "@t3tools/shared/design/model";
import {
  isJoinedOutline,
  JOIN_ATTRIBUTE,
  JOIN_WORDS,
  JOINED_ATTRIBUTE,
  joinKindOf,
  joinOfPart,
  joinPartsOf,
  type JoinKind,
} from "@t3tools/shared/design/joined";
import type { Matrix } from "@t3tools/shared/design/joinedPath";

import type { DesignSession, DesignSessionStore } from "../designSession";
import type { NodeLook } from "../frame/protocol";
import { loadJoinedPath } from "./joinedLoader";

type Geometry = Awaited<ReturnType<typeof loadJoinedPath>>;

/** Shapes inside a drawing: what a joined shape there may hold. */
const DRAWN_SHAPES = new Set(["rect", "circle", "ellipse", "polygon", "polyline", "path", "g"]);

const isDrawnShape = (node: ScreenNode | undefined) =>
  node !== undefined &&
  (DRAWN_SHAPES.has(node.tag) || joinKindOf(node) !== null) &&
  !isJoinedOutline(node);

/** A page element that draws a shape: an empty painted box, or a drawing. */
const isPageShape = (node: ScreenNode | undefined) =>
  node !== undefined &&
  (node.tag === "svg" ||
    ((node.layer.kind === "shape" || node.layer.kind === "line") && node.children.length === 0));

/** What a join would take: the selected shapes as siblings, lowest first; null when it cannot. */
export function joinableOf(
  session: DesignSession,
): { screen: string; nodes: NodeId[]; inside: boolean } | null {
  if (!session.mayEdit || session.selection.kind !== "nodes") return null;
  const { screen, nodes } = session.selection;
  const tree = session.tree(screen);
  if (!tree || nodes.length < 2) return null;
  const first = tree.nodes.get(nodes[0]!);
  const parent = first?.parent == null ? undefined : tree.nodes.get(first.parent);
  if (!first || !parent) return null;
  if (!nodes.every((node) => parent.children.includes(node))) return null;
  const inside = parent.tag === "svg" || parent.tag === "g";
  const fits = inside ? isDrawnShape : isPageShape;
  if (!nodes.every((node) => fits(tree.nodes.get(node)))) return null;
  return { screen, nodes: parent.children.filter((node) => nodes.includes(node)), inside };
}

/** The joined shape selected: one alone. */
export function joinSelectedOf(
  session: DesignSession,
): { screen: string; join: ScreenNode } | null {
  if (session.selection.kind !== "nodes" || session.selection.nodes.length !== 1) return null;
  const tree = session.tree(session.selection.screen);
  const node = tree?.nodes.get(session.selection.nodes[0]!);
  return node !== undefined && joinKindOf(node) !== null
    ? { screen: session.selection.screen, join: node }
    : null;
}

// ── Where a page shape stands ─────────────────────────────────────────────────────────────────

const number = (value: string | undefined, fallback = 0) => {
  const read = Number.parseFloat(value ?? "");
  return Number.isFinite(read) ? read : fallback;
};

const angleOf = (value: string) => {
  const match = /(-?[\d.]+)(deg|rad|turn|grad)?\s*$/u.exec(value);
  if (!match) return 0;
  const amount = Number(match[1]);
  const unit = match[2] ?? "deg";
  const turns =
    unit === "rad"
      ? amount / (2 * Math.PI)
      : unit === "turn"
        ? amount
        : unit === "grad"
          ? amount / 400
          : amount / 360;
  return turns * 2 * Math.PI;
};

/** Its turn, scale and transform (the CSS order), as one matrix about its transform origin. */
function turnOf(geometry: Geometry, style: Readonly<Record<string, string>>): Matrix {
  const { multiply, NO_TRANSFORM } = geometry;
  let matrix: Matrix = NO_TRANSFORM;
  const rotate = style.rotate ?? "none";
  if (rotate !== "none" && !/^[xy]\s/u.test(rotate)) {
    const angle = angleOf(rotate);
    matrix = multiply(matrix, [
      Math.cos(angle),
      Math.sin(angle),
      -Math.sin(angle),
      Math.cos(angle),
      0,
      0,
    ]);
  }
  const scale = style.scale ?? "none";
  if (scale !== "none") {
    const [sx = 1, sy = sx] = scale.split(/\s+/u).map(Number);
    matrix = multiply(matrix, [sx, 0, 0, sy, 0, 0]);
  }
  const transform = /^matrix\(([^)]+)\)$/u.exec(style.transform ?? "");
  if (transform) {
    const n = transform[1]!.split(",").map(Number);
    if (n.length === 6 && n.every(Number.isFinite))
      matrix = multiply(matrix, n as unknown as Matrix);
  }
  return matrix;
}

/**
 * A page shape as it stands: its own width and height, and the matrix that takes a point of its
 * untransformed box to the page. The box's middle is found where the page draws it, whatever
 * turned it, so a shape in a layout stands as surely as one placed freely.
 */
function standing(geometry: Geometry, look: NodeLook) {
  const { multiply, translation } = geometry;
  const width = number(look.style.width, look.box.width);
  const height = number(look.style.height, look.box.height);
  const turn = turnOf(geometry, look.style);
  const [ox = width / 2, oy = height / 2] = (look.style["transform-origin"] ?? "")
    .split(/\s+/u)
    .map((value) => number(value, Number.NaN))
    .map((value, index) => (Number.isFinite(value) ? value : index === 0 ? width / 2 : height / 2));
  const middle = { x: look.box.x + look.box.width / 2, y: look.box.y + look.box.height / 2 };
  const [a, b, c, d, e, f] = turn;
  const dx = width / 2 - ox;
  const dy = height / 2 - oy;
  // middle = X + o + turn(c − o): solved for X, the untransformed box's corner.
  const x = middle.x - ox - (a * dx + c * dy + e);
  const y = middle.y - oy - (b * dx + d * dy + f);
  const matrix = multiply(translation(x + ox, y + oy), multiply(turn, translation(-ox, -oy)));
  return { width, height, matrix, corner: { x, y }, turned: turn !== geometry.NO_TRANSFORM };
}

/** A drawing's view box as a matrix into its box (`preserveAspectRatio` as SVG reads it). */
function viewBoxMatrix(node: ScreenNode, width: number, height: number): Matrix {
  const box = (node.attributes.get("viewBox") ?? "")
    .split(/[\s,]+/u)
    .filter(Boolean)
    .map(Number);
  if (box.length !== 4 || !box.every(Number.isFinite) || box[2]! <= 0 || box[3]! <= 0) {
    return [1, 0, 0, 1, 0, 0];
  }
  const [vx, vy, vw, vh] = box as [number, number, number, number];
  const ratio = (node.attributes.get("preserveAspectRatio") ?? "xMidYMid meet").trim();
  if (ratio.startsWith("none"))
    return [width / vw, 0, 0, height / vh, -vx * (width / vw), -vy * (height / vh)];
  const scale = ratio.includes("slice")
    ? Math.max(width / vw, height / vh)
    : Math.min(width / vw, height / vh);
  const along = (word: string, room: number) =>
    ratio.includes(`${word}Min`) ? 0 : ratio.includes(`${word}Max`) ? room : room / 2;
  const tx = along("x", width - vw * scale);
  const ty = along("Y", height - vh * scale);
  return [scale, 0, 0, scale, tx - vx * scale, ty - vy * scale];
}

// ── A page shape as SVG ───────────────────────────────────────────────────────────────────────

const esc = (value: string) =>
  value.replace(/&/gu, "&amp;").replace(/"/gu, "&quot;").replace(/</gu, "&lt;");

const style = (look: NodeLook, name: string) => look.style[name] ?? "";

/** A corner's radii, horizontal and vertical, from its computed value. */
const cornerOf = (value: string | undefined, width: number, height: number): [number, number] => {
  const [h = "0", v = h] = (value ?? "0").trim().split(/\s+/u);
  const read = (text: string, side: number) =>
    text.endsWith("%") ? (side * number(text)) / 100 : number(text);
  return [read(h, width), read(v, height)];
};

/**
 * A box's shape: a `<rect>`, an `<ellipse>`, or a path when its corners differ, CSS's rule for
 * corners that would overlap applied first.
 */
function boxShape(geometry: Geometry, look: NodeLook, width: number, height: number): string {
  const corners = [
    "border-top-left-radius",
    "border-top-right-radius",
    "border-bottom-right-radius",
    "border-bottom-left-radius",
  ].map((name) => cornerOf(look.style[name], width, height));
  const [tl, tr, br, bl] = corners as [
    [number, number],
    [number, number],
    [number, number],
    [number, number],
  ];
  const sums = [
    width / (tl[0] + tr[0]),
    width / (bl[0] + br[0]),
    height / (tl[1] + bl[1]),
    height / (tr[1] + br[1]),
  ].filter(Number.isFinite);
  const fit = Math.min(1, ...sums);
  const fitted = corners.map(([h, v]) => [h * fit, v * fit] as const);
  const round =
    fitted.every(([h, v]) => h === fitted[0]![0] && v === fitted[0]![1]) &&
    fitted[0]![0] >= width / 2 - 0.01 &&
    fitted[0]![1] >= height / 2 - 0.01;
  // CSS draws a border inside the box, an SVG line on the outline: the outline is taken in by half
  // the border, its corners with it, so the line's outer edge stands where the border's did.
  const edge =
    style(look, "border-top-style") === "none" ? 0 : number(look.style["border-top-width"]);
  const half = Math.min(edge / 2, width / 2, height / 2);
  const inner = fitted.map(([h, v]) => [Math.max(0, h - half), Math.max(0, v - half)] as const);
  const [x, y, w, h] = [half, half, width - 2 * half, height - 2 * half];
  const { short } = geometry;
  if (round) {
    return `<ellipse cx="${short(width / 2)}" cy="${short(height / 2)}" rx="${short(w / 2)}" ry="${short(h / 2)}"`;
  }
  const alike = inner.every(([a, b]) => a === inner[0]![0] && b === inner[0]![1]);
  const [rx, ry] = inner[0]!;
  if (alike) {
    const corners = rx > 0 ? ` rx="${short(rx)}"${ry !== rx ? ` ry="${short(ry)}"` : ""}` : "";
    return `<rect x="${short(x)}" y="${short(y)}" width="${short(w)}" height="${short(h)}"${corners}`;
  }
  return `<path d="${geometry.roundedRectData(x, y, w, h, inner)}"`;
}

/** The look a joined shape takes from the part it is drawn after, in its own properties' names. */
function paintOf(look: NodeLook, drawing: boolean): Record<string, string> {
  const { style, declared } = look;
  const set: Record<string, string> = {};
  const clear = (value: string | undefined) =>
    value === undefined ||
    value === "none" ||
    /rgba\(.*,\s*0\)$/u.test(value) ||
    value === "transparent";
  if (drawing) {
    const fill = declared.fill ?? style.fill;
    if (fill !== undefined && fill !== "") set.fill = fill;
    // A line only where it draws one: its width and dashes with it.
    if (!clear(style.stroke)) {
      for (const name of ["stroke", "stroke-width", "stroke-dasharray"]) {
        const value = declared[name] ?? style[name];
        if (value !== undefined && value !== "" && value !== "none") set[name] = value;
      }
    }
  } else {
    const ground = declared["background-color"] ?? style["background-color"];
    set.fill = clear(style["background-color"]) ? "none" : (ground ?? "none");
    const edge = number(style["border-top-width"]);
    if (edge > 0 && style["border-top-style"] !== "none") {
      set.stroke = declared["border-top-color"] ?? style["border-top-color"] ?? "currentColor";
      set["stroke-width"] = `${edge}px`;
    }
  }
  const opacity = number(style.opacity, 1);
  if (opacity < 1) set.opacity = String(opacity);
  if (style.filter !== undefined && style.filter !== "none")
    set.filter = declared.filter ?? style.filter;
  return set;
}

/** The file's text of an element, as written. */
const sourceOf = (text: string, node: ScreenNode) => text.slice(node.range[0], node.range[1]);

/** What a drawing's own data names its shape by (a polygon's corners): its shape keeps them. */
const SHAPE_DATA = ["data-shape", "data-corners", "data-inner"];

/**
 * A page shape as a part, in the space whose top left is `origin` on the page: the markup and, for
 * a drawing, the matrix its shapes are put through.
 */
function partOf(
  geometry: Geometry,
  text: string,
  tree: ScreenTree,
  node: ScreenNode,
  look: NodeLook,
  origin: { x: number; y: number },
): string {
  const { multiply, translation, writeTransform } = geometry;
  const place = standing(geometry, look);
  const toJoin = multiply(translation(-origin.x, -origin.y), place.matrix);
  const name = node.attributes.get("data-name");
  const named = name === undefined ? "" : ` data-name="${esc(name)}"`;
  if (node.tag !== "svg") {
    // A turned box stands where it stands unturned, turned about its own middle.
    const [a, b] = toJoin;
    const middle = {
      x: (toJoin[0] * place.width) / 2 + (toJoin[2] * place.height) / 2 + toJoin[4],
      y: (toJoin[1] * place.width) / 2 + (toJoin[3] * place.height) / 2 + toJoin[5],
    };
    const shift = translation(middle.x - place.width / 2, middle.y - place.height / 2);
    const turn = geometry.invert(shift);
    const steps =
      turn !== null && Math.abs(a * a + b * b - 1) < 1e-9 && Math.abs(toJoin[0] - toJoin[3]) < 1e-9
        ? [shift, multiply(toJoin, turn)]
        : [toJoin];
    return placed(
      geometry,
      `${boxShape(geometry, look, place.width, place.height)} />`,
      steps,
      named,
    );
  }
  const inner = multiply(toJoin, viewBoxMatrix(node, place.width, place.height));
  const shapes = node.children
    .map((id) => tree.nodes.get(id))
    .filter((child): child is ScreenNode => child !== undefined && child.tag !== "defs");
  const data = SHAPE_DATA.flatMap((key) => {
    const value = node.attributes.get(key);
    return value === undefined ? [] : [` ${key}="${esc(value)}"`];
  }).join("");
  // A drawing of one shape gives that shape; a drawing of several, a group of them.
  if (shapes.length === 1 && joinKindOf(node) === null) {
    return placed(geometry, sourceOf(text, shapes[0]!), [inner], `${named}${data}`);
  }
  const body = node.children.map((id) => sourceOf(text, tree.nodes.get(id)!)).join("");
  const kind = joinKindOf(node);
  const join = kind === null ? "" : ` ${JOIN_ATTRIBUTE}="${kind}"`;
  const matrix = writeTransform(inner);
  return `<g${named}${join} visibility="hidden"${matrix === null ? "" : ` transform="${matrix}"`}>${body}</g>`;
}

/** A shape's markup put through `matrix`, unseen, with `extra` attributes on it. */
function placed(
  geometry: Geometry,
  markup: string,
  matrices: ReadonlyArray<Matrix>,
  extra: string,
): string {
  let out = `<body>${markup}</body>`;
  const first = () => {
    const tree = readScreenSource(out).tree;
    return tree.nodes.get(tree.nodes.get(tree.body)?.children[0] ?? "");
  };
  for (const matrix of [...matrices, null]) {
    const node = first();
    if (node === undefined) return "";
    const edits =
      matrix === null
        ? [{ kind: "attribute" as const, nodes: [node.id], name: "visibility", value: "hidden" }]
        : geometry.reshapeEdits(node, matrix);
    for (const edit of edits) out = applyEdit(out, edit)?.text ?? out;
  }
  const body = out.slice("<body>".length, -"</body>".length);
  return body.replace(/^<([a-zA-Z][\w:-]*)/u, `<$1${extra}`);
}

// ── Acts ───────────────────────────────────────────────────────────────────────────────────────

const px = (value: number) => `${Math.round(value * 100) / 100}px`;

/** Joins the selected shapes: one joined shape where they stood, selected. */
export async function joinShapes(store: DesignSessionStore, kind: JoinKind): Promise<void> {
  const session = store.getState();
  const taken = joinableOf(session);
  if (!taken) return;
  const geometry = await loadJoinedPath();
  const { screen, nodes } = taken;
  const tree = session.tree(screen);
  const text = session.files.get(screen)?.text;
  if (!tree || text === undefined) return;
  const parentId = tree.nodes.get(nodes[0]!)!.parent!;
  // The look is the top shape's; a subtraction's the lowest's, the one cut.
  const painter = kind === "subtract" ? nodes[0]! : nodes.at(-1)!;
  const name = JOIN_WORDS[kind].name;
  if (taken.inside) {
    const outlineLook = attributesOf(tree.nodes.get(painter)!, PAINT_ATTRIBUTES);
    const parts = nodes
      .map((id) => sourceOf(text, tree.nodes.get(id)!))
      .map((markup) => hiddenMarkup(markup));
    const markup = `<g data-name="${name}" ${JOIN_ATTRIBUTE}="${kind}"><path ${JOINED_ATTRIBUTE}="" fill-rule="evenodd"${outlineLook} d=""></path>${parts.join("")}</g>`;
    write(store, screen, tree, parentId, nodes, withOutline(geometry, markup), null);
    return;
  }
  const looks = (await session.frame(screen)?.looks(nodes)) ?? [];
  if (looks.length !== nodes.length) return;
  const byNode = new Map(looks.map((look) => [look.node, look]));
  const left = Math.min(...looks.map((look) => look.box.x));
  const top = Math.min(...looks.map((look) => look.box.y));
  const origin = { x: left, y: top };
  const parts = nodes.map((id) =>
    partOf(geometry, text, tree, tree.nodes.get(id)!, byNode.get(id)!, origin),
  );
  const draft = withOutline(
    geometry,
    // Stretched, it stretches as its parts would; its line keeps its width.
    `<svg class="overflow-visible" viewBox="0 0 1 1" preserveAspectRatio="none" data-name="${name}" ${JOIN_ATTRIBUTE}="${kind}"><path ${JOINED_ATTRIBUTE}="" fill-rule="evenodd" vector-effect="non-scaling-stroke" d="" />${parts.join("")}</svg>`,
  );
  // The shape is as large as its outline, which an intersection makes smaller than its parts.
  const outlineBox = geometry.pathDataBox(/ d="([^"]*)"/u.exec(draft)?.[1] ?? "") ?? {
    x: 0,
    y: 0,
    width: Math.max(...looks.map((look) => look.box.x + look.box.width)) - left,
    height: Math.max(...looks.map((look) => look.box.y + look.box.height)) - top,
  };
  const box = roundOut(outlineBox);
  const markup = draft.replace(
    'viewBox="0 0 1 1"',
    `viewBox="${box.x} ${box.y} ${box.width} ${box.height}"`,
  );
  // It stands where its first part stood against: freely placed, or in the flow there.
  const first = byNode.get(nodes[0]!)!;
  const free = first.position === "absolute" || first.position === "fixed";
  const firstPlace = standing(geometry, first).corner;
  const style: Record<string, string> = {
    width: px(box.width),
    height: px(box.height),
    ...(free
      ? {
          position: "absolute",
          left: px(origin.x + box.x - (firstPlace.x - number(first.style.left))),
          top: px(origin.y + box.y - (firstPlace.y - number(first.style.top))),
        }
      : { "flex-shrink": "0" }),
    ...paintOf(byNode.get(painter)!, tree.nodes.get(painter)!.tag === "svg"),
  };
  write(store, screen, tree, parentId, nodes, markup, style);
  // A gradient ground is no SVG fill of the shape: said, never dropped unseen.
  if (/gradient\(/u.test(byNode.get(painter)!.style["background-image"] ?? "")) {
    store.getState().say("The joined shape is filled with one colour: its gradient stayed behind.");
  }
}

/** A box grown out to whole pixels, so the drawing's edge never cuts its outline. */
const roundOut = (box: Box): Box => {
  // A hair over a whole pixel is the arithmetic's, not the outline's.
  const x = Math.floor(box.x + 0.01);
  const y = Math.floor(box.y + 0.01);
  return {
    x,
    y,
    width: Math.max(1, Math.ceil(box.x + box.width - 0.01) - x),
    height: Math.max(1, Math.ceil(box.y + box.height - 0.01) - y),
  };
};

/** The joined shape's markup with its outline computed. */
function withOutline(geometry: Geometry, markup: string): string {
  // Read inside a drawing, as SVG: a group alone would be read as HTML.
  const inside = !markup.startsWith("<svg");
  const page = inside ? `<body><svg>${markup}</svg></body>` : `<body>${markup}</body>`;
  const tree = readScreenSource(page).tree;
  const first = tree.nodes.get(tree.nodes.get(tree.body)?.children[0] ?? "");
  const join = inside ? tree.nodes.get(first?.children[0] ?? "") : first;
  const d = join === undefined ? null : geometry.joinedPathData(tree, join);
  return d === null ? markup : markup.replace(' d=""', ` d="${d}"`);
}

const PAINT_ATTRIBUTES = [
  "fill",
  "stroke",
  "stroke-width",
  "stroke-dasharray",
  "stroke-linecap",
  "stroke-linejoin",
  "opacity",
  "class",
  "style",
];

const attributesOf = (node: ScreenNode, names: ReadonlyArray<string>) =>
  names
    .flatMap((name) => {
      const value = node.attributes.get(name);
      return value === undefined ? [] : [` ${name}="${esc(value)}"`];
    })
    .join("");

const hiddenMarkup = (markup: string) =>
  closedTags(markup.replace(/^<([a-zA-Z][\w:-]*)/u, '<$1 visibility="hidden"'));

/**
 * Markup with every self-closed tag (`<rect … />`) written with its end tag: put into a drawing
 * as a group, it is read as HTML first, where a self-closed shape would hold all that follows.
 */
const closedTags = (markup: string) =>
  markup.replace(
    /<([a-zA-Z][\w:-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*\/>/gu,
    "<$1$2></$1>",
  );

/**
 * Puts `markup` where the shapes stood (after the top one), takes them away, sets its look, and
 * selects it: one step.
 */
function write(
  store: DesignSessionStore,
  screen: string,
  tree: ScreenTree,
  parentId: NodeId,
  nodes: ReadonlyArray<NodeId>,
  markup: string,
  style: Record<string, string> | null,
) {
  const siblings = tree.nodes.get(parentId)?.children ?? [];
  const after = siblings.indexOf(nodes.at(-1)!) + 1;
  // The new element stands after the shapes, so their names hold until they are taken away.
  const made = readScreenSource(insertInto(store, screen, parentId, after, markup) ?? "").tree;
  const newId = made.nodes.get(parentId)?.children[after];
  if (newId === undefined) return;
  const applied = store
    .getState()
    .edit(screen, [
      { kind: "insert", parent: parentId, index: after, html: markup },
      ...(style === null ? [] : [{ kind: "style" as const, nodes: [newId], set: style }]),
      { kind: "remove", nodes },
    ]);
  if (!applied) return;
  const now = readScreenSource(applied.text).tree;
  const joined = now.nodes.get(parentId)?.children[after - nodes.length];
  if (joined !== undefined) store.getState().select({ kind: "nodes", screen, nodes: [joined] });
}

/** The screen's text with `markup` put in, unwritten: to learn the new element's name. */
function insertInto(
  store: DesignSessionStore,
  screen: string,
  parent: NodeId,
  index: number,
  markup: string,
): string | null {
  const text = store.getState().files.get(screen)?.text;
  if (text === undefined) return null;
  return applyEdit(text, { kind: "insert", parent, index, html: markup })?.text ?? null;
}

/**
 * Another way of joining for the selected joined shape: its outline follows, and its box takes
 * what the new outline covers, in the same step.
 */
export async function setJoinKind(store: DesignSessionStore, kind: JoinKind): Promise<void> {
  const session = store.getState();
  const found = joinSelectedOf(session);
  const was = joinKindOf(found?.join);
  const text = found === null ? undefined : session.files.get(found.screen)?.text;
  if (!found || was === null || was === kind || text === undefined) return;
  const geometry = await loadJoinedPath();
  const [look] = (await session.frame(found.screen)?.looks([found.join.id])) ?? [];
  // A name it was given by its kind follows the kind; one a person gave it stays.
  const named = found.join.attributes.get("data-name");
  const edits: ScreenEdit[] = [
    { kind: "attribute", nodes: [found.join.id], name: JOIN_ATTRIBUTE, value: kind },
    ...(named === JOIN_WORDS[was].name
      ? [
          {
            kind: "attribute" as const,
            nodes: [found.join.id],
            name: "data-name",
            value: JOIN_WORDS[kind].name,
          },
        ]
      : []),
  ];
  // The outline the new kind draws, read from the text as it will be (an attribute keeps names).
  const after = applyEdit(text, edits[0]!)?.text;
  const tree = after === undefined ? null : readScreenSource(after).tree;
  const join = tree?.nodes.get(found.join.id);
  const d = tree && join ? geometry.joinedPathData(tree, join) : null;
  store
    .getState()
    .edit(found.screen, [
      ...edits,
      ...(join === undefined ? [] : refitEdits(geometry, join, look ?? null, d)),
    ]);
}

/** Flatten: the outline alone stays, a plain path; the parts go. */
export function flattenJoin(store: DesignSessionStore): void {
  const found = joinSelectedOf(store.getState());
  const tree = found === null ? null : store.getState().tree(found.screen);
  if (!found || !tree) return;
  const outline = found.join.children.find((id) => isJoinedOutline(tree.nodes.get(id)));
  if (outline === undefined) return;
  store.getState().edit(found.screen, [
    { kind: "attribute", nodes: [found.join.id], name: JOIN_ATTRIBUTE, value: null },
    { kind: "attribute", nodes: [outline], name: JOINED_ATTRIBUTE, value: null },
    { kind: "remove", nodes: joinPartsOf(tree, found.join) },
  ]);
  store.getState().select({ kind: "nodes", screen: found.screen, nodes: [found.join.id] });
}

/**
 * Separate: the parts come back as shapes of their own where they stood. On a page each is a
 * drawing as large as itself, in the joined shape's look; in a drawing they stand there again.
 */
export async function separateJoin(store: DesignSessionStore): Promise<void> {
  const session = store.getState();
  const found = joinSelectedOf(session);
  const tree = found === null ? null : session.tree(found.screen);
  const text = found === null ? undefined : session.files.get(found.screen)?.text;
  if (!found || !tree || text === undefined) return;
  const { screen, join } = found;
  const parts = joinPartsOf(tree, join);
  const outline = join.children.find((id) => isJoinedOutline(tree.nodes.get(id)));
  if (join.tag !== "svg") {
    store
      .getState()
      .edit(screen, [
        { kind: "attribute", nodes: parts, name: "visibility", value: null },
        ...(outline === undefined ? [] : [{ kind: "remove" as const, nodes: [outline] }]),
        { kind: "unwrap", node: join.id },
      ]);
    return;
  }
  const geometry = await loadJoinedPath();
  const [look] = (await session.frame(screen)?.looks([join.id])) ?? [];
  if (!look || join.parent === null) return;
  const view = (join.attributes.get("viewBox") ?? "").split(/[\s,]+/u).map(Number);
  const [vx = 0, vy = 0, vw = look.box.width, vh = look.box.height] = view.length === 4 ? view : [];
  const sx = vw > 0 ? number(look.style.width, look.box.width) / vw : 1;
  const sy = vh > 0 ? number(look.style.height, look.box.height) / vh : 1;
  const free = look.position === "absolute" || look.position === "fixed";
  const left = number(look.style.left);
  const top = number(look.style.top);
  // A turned shape turns round its middle; each part keeps the turn round its own, so its
  // middle goes where the turn round the shape's middle had put it.
  const rotate = look.style.rotate ?? "none";
  const angle = /^[xy]\s/u.test(rotate) ? 0 : angleOf(rotate);
  const middle = {
    x: left + number(look.style.width, look.box.width) / 2,
    y: top + number(look.style.height, look.box.height) / 2,
  };
  const turned = (x: number, y: number, width: number, height: number) => {
    const dx = x + width / 2 - middle.x;
    const dy = y + height / 2 - middle.y;
    return {
      left: middle.x + dx * Math.cos(angle) - dy * Math.sin(angle) - width / 2,
      top: middle.y + dx * Math.sin(angle) + dy * Math.cos(angle) - height / 2,
    };
  };
  const keep = attributesOf(join, [
    "class",
    "style",
    ...PAINT_ATTRIBUTES.filter((name) => name !== "class" && name !== "style"),
  ]);
  const made = parts.flatMap((id) => {
    const part = tree.nodes.get(id)!;
    const box = geometry.partBox(tree, part);
    if (box === null) return [];
    const own = roundOut(box);
    const name = part.attributes.get("data-name");
    // Seen again, and named once: by the drawing that is its own now.
    const shape = sourceOf(text, part)
      .replace(/\svisibility="hidden"/u, "")
      .replace(/^(<[^>]*?)\sdata-name="[^"]*"/u, "$1");
    return [
      {
        markup: `<svg${keep} viewBox="${own.x} ${own.y} ${own.width} ${own.height}"${name === undefined ? "" : ` data-name="${esc(name)}"`}>${shape}</svg>`,
        style: {
          width: px(own.width * sx),
          height: px(own.height * sy),
          ...(free
            ? (() => {
                const at = turned(
                  left + (own.x - vx) * sx,
                  top + (own.y - vy) * sy,
                  own.width * sx,
                  own.height * sy,
                );
                return { left: px(at.left), top: px(at.top) };
              })()
            : {}),
        },
      },
    ];
  });
  const parent = join.parent;
  const after = (tree.nodes.get(parent)?.children.indexOf(join.id) ?? -1) + 1;
  // Put in one by one, unwritten, to learn each new drawing's name for its place.
  let draft = text;
  const inserts = made.map((each, index) => ({
    kind: "insert" as const,
    parent,
    index: after + index,
    html: each.markup,
  }));
  for (const insert of inserts) draft = applyEdit(draft, insert)?.text ?? draft;
  const drafted = readScreenSource(draft).tree;
  const ids = made.map((_, index) => drafted.nodes.get(parent)?.children[after + index]);
  if (ids.some((id) => id === undefined)) return;
  const applied = store.getState().edit(screen, [
    ...inserts,
    ...made.map((each, index) => ({
      kind: "style" as const,
      nodes: [ids[index]!],
      set: each.style,
    })),
    { kind: "remove", nodes: [join.id] },
  ]);
  if (!applied) return;
  const now = readScreenSource(applied.text).tree.nodes.get(parent)?.children ?? [];
  store.getState().select({
    kind: "nodes",
    screen,
    nodes: now.slice(after - 1, after - 1 + made.length),
  });
}

// ── A part moved or resized by hand ───────────────────────────────────────────────────────────

/** A hand on parts of one joined shape: what it needs to show the outline follow and write it. */
export interface JoinedDrag {
  readonly screen: string;
  readonly join: NodeId;
  readonly outline: NodeId;
  readonly parts: ReadonlyArray<NodeId>;
  readonly tree: ScreenTree;
  /** From the joined shape's own units to the screen's pixels. */
  readonly toScreen: Matrix;
  /** The joined shape's look on the page, for its box to follow its outline. */
  readonly look: NodeLook | null;
  readonly geometry: Geometry;
}

/** The hand's drag when every one of `nodes` is a part of the same joined shape; else null. */
export async function joinedDragOf(
  session: DesignSession,
  screen: string,
  nodes: ReadonlyArray<NodeId>,
): Promise<JoinedDrag | null> {
  const tree = session.tree(screen);
  const first = tree?.nodes.get(nodes[0] ?? "");
  const join = first?.parent == null ? undefined : tree?.nodes.get(first.parent);
  if (!tree || !join || joinKindOf(join) === null) return null;
  if (!nodes.every((node) => joinPartsOf(tree, join).includes(node))) return null;
  const outline = join.children.find((id) => isJoinedOutline(tree.nodes.get(id)));
  if (outline === undefined) return null;
  const geometry = await loadJoinedPath();
  const looks = (await session.frame(screen)?.looks([...nodes, join.id])) ?? [];
  const byNode = new Map(looks.map((look) => [look.node, look]));
  // Its units against the screen's, read from where the page draws a part.
  let toScreen: Matrix | null = null;
  for (const node of nodes) {
    const own = geometry.partBox(tree, tree.nodes.get(node)!);
    const box = byNode.get(node)?.box;
    if (own === null || box === undefined || own.width <= 0 || own.height <= 0) continue;
    const sx = box.width / own.width;
    const sy = box.height / own.height;
    toScreen = [sx, 0, 0, sy, box.x - sx * own.x, box.y - sy * own.y];
    break;
  }
  if (toScreen === null) return null;
  return {
    screen,
    join: join.id,
    outline,
    parts: nodes,
    tree,
    toScreen,
    look: byNode.get(join.id) ?? null,
    geometry,
  };
}

/** The matrix, in the joined shape's units, that takes the parts' box `from` to `to` (screen). */
function partsMatrix(drag: JoinedDrag, from: Box, to: Box): Matrix | null {
  const { multiply, invert } = drag.geometry;
  const back = invert(drag.toScreen);
  if (back === null || from.width <= 0 || from.height <= 0) return null;
  const sx = to.width / from.width;
  const sy = to.height / from.height;
  const screen: Matrix = [sx, 0, 0, sy, to.x - sx * from.x, to.y - sy * from.y];
  return multiply(back, multiply(screen, drag.toScreen));
}

const movedOf = (drag: JoinedDrag, matrix: Matrix) =>
  new Map(drag.parts.map((part) => [part, matrix] as const));

/** What the frame shows while the parts are dragged from `from` to `to`: the outline following. */
export function joinedPreview(
  drag: JoinedDrag,
  from: Box,
  to: Box,
): Readonly<Record<NodeId, Readonly<Record<string, string>>>> {
  const matrix = partsMatrix(drag, from, to);
  const join = drag.tree.nodes.get(drag.join);
  const d =
    matrix === null || join === undefined
      ? null
      : drag.geometry.joinedPathData(drag.tree, join, movedOf(drag, matrix));
  return d === null ? {} : { [drag.outline]: { d } };
}

/**
 * The writes for parts let go at `to`: their own numbers, the outline, and the joined shape's
 * view box and box grown or shrunk to what its outline covers now, so it stays where it is drawn.
 */
export function joinedEdits(drag: JoinedDrag, from: Box, to: Box): ReadonlyArray<ScreenEdit> {
  const { geometry, tree } = drag;
  const matrix = partsMatrix(drag, from, to);
  const join = tree.nodes.get(drag.join);
  if (matrix === null || join === undefined) return [];
  const edits: ScreenEdit[] = drag.parts.flatMap((part) => {
    const node = tree.nodes.get(part);
    return node === undefined ? [] : [...geometry.reshapeEdits(node, matrix)];
  });
  const d = geometry.joinedPathData(tree, join, movedOf(drag, matrix));
  return [...edits, ...refitEdits(geometry, join, drag.look, d)];
}

/**
 * The writes that make a joined shape as large as its outline `d` covers, where it stands: its
 * view box, and its box in the page by the same scale. None inside a drawing, or where it fits.
 */
function refitEdits(
  geometry: Geometry,
  join: ScreenNode,
  look: NodeLook | null,
  d: string | null,
): ReadonlyArray<ScreenEdit> {
  const box = d === null ? null : geometry.pathDataBox(d);
  if (join.tag !== "svg" || box === null || look === null) return [];
  const view = (join.attributes.get("viewBox") ?? "").split(/[\s,]+/u).map(Number);
  if (view.length !== 4 || !view.every(Number.isFinite)) return [];
  const [vx, vy, vw, vh] = view as [number, number, number, number];
  const own = roundOut(box);
  if (own.x === vx && own.y === vy && own.width === vw && own.height === vh) return [];
  const kx = vw > 0 ? number(look.style.width, look.box.width) / vw : 1;
  const ky = vh > 0 ? number(look.style.height, look.box.height) / vh : 1;
  const free = look.position === "absolute" || look.position === "fixed";
  return [
    {
      kind: "attribute",
      nodes: [join.id],
      name: "viewBox",
      value: `${own.x} ${own.y} ${own.width} ${own.height}`,
    },
    {
      kind: "style",
      nodes: [join.id],
      set: {
        width: px(own.width * kx),
        height: px(own.height * ky),
        ...(free
          ? {
              left: px(number(look.style.left) + (own.x - vx) * kx),
              top: px(number(look.style.top) + (own.y - vy) * ky),
            }
          : {}),
      },
    },
  ];
}

/** Whether edits of the properties touch a joined shape's part: they go through `partValueEdits`. */
export const touchesParts = (tree: ScreenTree, edits: ReadonlyArray<ScreenEdit>): boolean =>
  edits.some(
    (edit) => "nodes" in edit && edit.nodes.some((node) => joinOfPart(tree, node) !== null),
  );

/**
 * The edits a field of the properties writes, as a joined shape's parts take them, with the shape's
 * box following its outline, as one change: a place or a size (`left`, `width`, in the page's
 * pixels as the fields show them) becomes the part's own numbers in the shape's units, whatever
 * the shape was resized to; anything else (a corner, a corner count) passes as it is.
 */
export async function partValueEdits(
  store: DesignSessionStore,
  screen: string,
  edits: ReadonlyArray<ScreenEdit>,
): Promise<ReadonlyArray<ScreenEdit> | null> {
  const session = store.getState();
  const tree = session.tree(screen);
  const text = session.files.get(screen)?.text;
  if (!tree || text === undefined) return null;
  const geometry = await loadJoinedPath();
  const joins = [
    ...new Set(
      edits.flatMap((edit) =>
        "nodes" in edit ? edit.nodes.flatMap((node) => joinOfPart(tree, node)?.id ?? []) : [],
      ),
    ),
  ];
  const looks = new Map(
    ((await session.frame(screen)?.looks(joins)) ?? []).map((look) => [look.node, look]),
  );
  // The shape's units against the page's pixels, and where its view box begins.
  const unitsOf = (join: ScreenNode | null) => {
    const view = (join?.attributes.get("viewBox") ?? "").split(/[\s,]+/u).map(Number);
    const look = join === null ? undefined : looks.get(join.id);
    if (view.length !== 4 || !view.every(Number.isFinite) || look === undefined) {
      return { vx: 0, vy: 0, kx: 1, ky: 1 };
    }
    const [vx, vy, vw, vh] = view as [number, number, number, number];
    return {
      vx,
      vy,
      kx: vw > 0 ? number(look.style.width, look.box.width) / vw : 1,
      ky: vh > 0 ? number(look.style.height, look.box.height) / vh : 1,
    };
  };
  const placed = edits.flatMap((edit): ReadonlyArray<ScreenEdit> => {
    if (edit.kind !== "style") return [edit];
    const parts = edit.nodes.filter((node) => joinOfPart(tree, node) !== null);
    if (parts.length === 0) return [edit];
    const others = edit.nodes.filter((node) => !parts.includes(node));
    const read = (name: string) => {
      const value = edit.set[name];
      return value == null || !/^-?[\d.]+(?:px)?$/u.test(value) ? null : Number.parseFloat(value);
    };
    const moved = parts.flatMap((id) => {
      const node = tree.nodes.get(id);
      const box = node === undefined ? null : geometry.partBox(tree, node);
      if (node === undefined || box === null || box.width <= 0 || box.height <= 0) return [];
      const { vx, vy, kx, ky } = unitsOf(joinOfPart(tree, id));
      const [left, top, width, height] = ["left", "top", "width", "height"].map(read);
      const to = {
        x: left == null ? box.x : vx + left / kx,
        y: top == null ? box.y : vy + top / ky,
        width: width == null ? box.width : width / kx,
        height: height == null ? box.height : height / ky,
      };
      const sx = to.width / box.width;
      const sy = to.height / box.height;
      return geometry.reshapeEdits(node, [sx, 0, 0, sy, to.x - sx * box.x, to.y - sy * box.y]);
    });
    return [...moved, ...(others.length === 0 ? [] : [{ ...edit, nodes: others }])];
  });
  // The text as it will stand, outlines drawn: each shape takes the box its outline covers.
  let after = text;
  for (const edit of placed) after = applyEdit(after, edit)?.text ?? after;
  for (const edit of geometry.rejoinEdits(after)) after = applyEdit(after, edit)?.text ?? after;
  const now = readScreenSource(after).tree;
  const refits = joins.flatMap((id) => {
    const join = now.nodes.get(id);
    const outline = join?.children.map((child) => now.nodes.get(child)).find(isJoinedOutline);
    return join === undefined || outline === undefined
      ? []
      : refitEdits(geometry, join, looks.get(id) ?? null, outline.attributes.get("d") ?? null);
  });
  return [...placed, ...refits];
}

/**
 * What the frame shows while a part's value is pulled in a field: the part's own numbers and the
 * outline they make, as attributes; nothing written. Null where the value touches no part.
 */
export async function partPreview(
  store: DesignSessionStore,
  screen: string,
  edit: ScreenEdit,
): Promise<Readonly<Record<NodeId, Readonly<Record<string, string>>>> | null> {
  const tree = store.getState().tree(screen);
  const text = store.getState().files.get(screen)?.text;
  if (!tree || text === undefined || !touchesParts(tree, [edit])) return null;
  const [placed, geometry] = await Promise.all([
    partValueEdits(store, screen, [edit]),
    loadJoinedPath(),
  ]);
  if (placed === null) return null;
  const attributes: Record<NodeId, Record<string, string>> = {};
  let after = text;
  for (const each of placed) {
    // The joined shape's own box follows once the value is let go: shown, it would stretch.
    if (each.kind !== "attribute" || joinOfPart(tree, each.nodes[0] ?? "") === null) continue;
    after = applyEdit(after, each)?.text ?? after;
    for (const node of each.nodes) {
      if (each.value !== null) attributes[node] = { ...attributes[node], [each.name]: each.value };
    }
  }
  for (const each of geometry.rejoinEdits(after)) {
    if (each.kind === "attribute" && each.value !== null) {
      attributes[each.nodes[0]!] = { [each.name]: each.value };
    }
  }
  return attributes;
}
