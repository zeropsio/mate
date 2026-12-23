/**
 * The few parts of a browser page the paint runtime and the painter use, as plain interfaces. They
 * run only in a page, but compose carries them as text into every page it makes, so a program with
 * no DOM library (the Mate server) reads their source too: these types add no global to it. A real
 * `window` and its objects satisfy them, so a page hands its own over unchanged.
 */

export interface PagePointerEvent {
  readonly clientX: number;
  readonly clientY: number;
}

export interface PageMessageEvent {
  readonly source: unknown;
  readonly data: unknown;
}

export interface PageStyle {
  display: string;
  opacity: string;
  backgroundImage: string;
}

export interface PageRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface PageNode {
  readonly nodeType: number;
  readonly nodeName: string;
  readonly parentNode: PageNode | null;
}

export interface PageElement extends PageNode {
  readonly shadowRoot: PageShadowRoot | null;
  readonly clientWidth: number;
  readonly clientHeight: number;
  readonly isConnected: boolean;
  readonly style: PageStyle;
  textContent: string | null;
  innerHTML: string;
  getAttribute(name: string): string | null;
  hasAttribute(name: string): boolean;
  attachShadow(init: { mode: "open" }): PageShadowRoot;
  getBoundingClientRect(): PageRect;
  querySelector(selector: string): PageElement | null;
  replaceChildren(...nodes: PageNode[]): void;
  contains(node: PageNode | null): boolean;
  addEventListener(type: string, listener: () => void): void;
}

export interface PageShadowRoot {
  innerHTML: string;
  querySelector(selector: string): PageElement | null;
}

export interface PageImageData {
  readonly data: ArrayLike<number> & { [index: number]: number };
}

/** A 2D context, `Surface` what it copies a picture from. */
export interface Pen2D<Surface = PageSurface> {
  globalCompositeOperation: string;
  fillStyle: unknown;
  fillRect(x: number, y: number, width: number, height: number): void;
  getImageData(x: number, y: number, width: number, height: number): PageImageData;
  createImageData(width: number, height: number): PageImageData;
  putImageData(image: PageImageData, x: number, y: number): void;
  drawImage(
    image: Surface,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
}

/** What a canvas is to the painter: a size and its contexts. */
export interface PageSurface {
  width: number;
  height: number;
  getContext(kind: "webgl2", options: Readonly<Record<string, unknown>>): unknown;
}

export interface PageCanvas extends PageElement, PageSurface {
  getContext(kind: "2d", options?: Readonly<Record<string, unknown>>): Pen2D | null;
  getContext(kind: "webgl2", options: Readonly<Record<string, unknown>>): unknown;
  toDataURL(): string;
}

export interface PageDocument {
  readonly readyState: string;
  readonly documentElement: PageElement;
  readonly head: PageElement;
  querySelector(selector: string): PageElement | null;
  querySelectorAll(selector: string): ArrayLike<PageElement>;
  createElement(tag: "canvas"): PageCanvas;
  addEventListener(type: string, listener: () => void): void;
}

export interface PageMutation {
  readonly type: string;
  readonly target: PageNode;
  readonly attributeName: string | null;
}

export interface PageObserved {
  readonly target: unknown;
  readonly isIntersecting?: boolean;
}

export interface PageObserver {
  observe(target: PageElement, options?: Readonly<Record<string, boolean>>): void;
  unobserve(target: PageElement): void;
}

/** A page's window, as much of it as paint uses. */
export interface PageScope {
  readonly parent: unknown;
  readonly devicePixelRatio: number;
  readonly document: PageDocument;
  readonly CSS: { escape(text: string): string };
  readonly performance: { now(): number };
  matchMedia(query: string): {
    readonly matches: boolean;
    addEventListener(type: "change", listener: () => void): void;
  };
  addEventListener(type: "message", listener: (event: PageMessageEvent) => void): void;
  addEventListener(type: "pointermove", listener: (event: PagePointerEvent) => void): void;
  getComputedStyle(element: PageElement): { getPropertyValue(name: string): string };
  requestAnimationFrame(callback: (now: number) => void): number;
  queueMicrotask(callback: () => void): void;
  readonly ResizeObserver: new (
    callback: (entries: ReadonlyArray<PageObserved>) => void,
  ) => PageObserver;
  readonly IntersectionObserver: new (
    callback: (entries: ReadonlyArray<PageObserved>) => void,
  ) => PageObserver;
  readonly OffscreenCanvas?: new (width: number, height: number) => PageSurface;
  readonly MutationObserver: new (
    callback: (records: ReadonlyArray<PageMutation>) => void,
  ) => Pick<PageObserver, "observe">;
}

/** What the painter needs of a page: a canvas to draw through, `Surface` the page's own kind. */
export interface PainterScope<Surface extends PageSurface = PageSurface> {
  readonly document: { createElement(tag: "canvas"): Surface };
  /** Missing where the browser has none; a plain canvas stands in. */
  readonly OffscreenCanvas?: new (width: number, height: number) => Surface;
}

// ── WebGL2, as much as the painter uses ───────────────────────────────────────────────────────

/** A shader, a program, a buffer or a uniform's place: handles only WebGL itself reads. */
export type GlHandle = object;

export interface Gl {
  readonly ARRAY_BUFFER: number;
  readonly STATIC_DRAW: number;
  readonly VERTEX_SHADER: number;
  readonly FRAGMENT_SHADER: number;
  readonly COMPILE_STATUS: number;
  readonly LINK_STATUS: number;
  readonly FLOAT: number;
  readonly TRIANGLES: number;
  isContextLost(): boolean;
  getExtension(name: "WEBGL_lose_context"): { loseContext(): void } | null;
  createBuffer(): GlHandle | null;
  bindBuffer(target: number, buffer: GlHandle | null): void;
  bufferData(target: number, data: Float32Array, usage: number): void;
  createShader(type: number): GlHandle | null;
  shaderSource(shader: GlHandle, source: string): void;
  compileShader(shader: GlHandle): void;
  getShaderParameter(shader: GlHandle, name: number): unknown;
  getShaderInfoLog(shader: GlHandle): string | null;
  deleteShader(shader: GlHandle | null): void;
  createProgram(): GlHandle | null;
  attachShader(program: GlHandle, shader: GlHandle): void;
  bindAttribLocation(program: GlHandle, index: number, name: string): void;
  linkProgram(program: GlHandle): void;
  getProgramParameter(program: GlHandle, name: number): unknown;
  getProgramInfoLog(program: GlHandle): string | null;
  getUniformLocation(program: GlHandle, name: string): GlHandle | null;
  viewport(x: number, y: number, width: number, height: number): void;
  useProgram(program: GlHandle | null): void;
  enableVertexAttribArray(index: number): void;
  vertexAttribPointer(
    index: number,
    size: number,
    type: number,
    normalized: boolean,
    stride: number,
    offset: number,
  ): void;
  uniform1f(location: GlHandle | null, x: number): void;
  uniform2f(location: GlHandle | null, x: number, y: number): void;
  uniform4f(location: GlHandle | null, x: number, y: number, z: number, w: number): void;
  drawArrays(mode: number, first: number, count: number): void;
}
