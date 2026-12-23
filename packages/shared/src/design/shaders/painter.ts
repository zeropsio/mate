/**
 * Draws shaders through one WebGL2 context into any number of 2D canvases. A page's paint runtime
 * uses it for every element of the page; the inspector's gallery for its previews. It stands alone
 * (no outer name; its imports are types only), because the runtime carries its source into pages
 * as text. The page it draws in is handed to it: a page's `window`.
 */
import type { Gl, GlHandle, PageSurface, PainterScope, Pen2D } from "./page.ts";

/** A code file as the painter compiles it: its text and the inputs it declares. */
export interface PainterCode {
  readonly text: string;
  readonly inputs: ReadonlyArray<{
    readonly name: string;
    readonly kind: "number" | "color" | "text" | "choice";
  }>;
}

/** An input's value as the shader takes it: a number, or a colour as straight RGBA 0–1. */
export type PainterValue = number | ReadonlyArray<number>;

export interface PainterTarget<Surface extends PageSurface = PageSurface> {
  readonly pen: Pick<Pen2D<Surface>, "drawImage" | "globalCompositeOperation">;
  /** The element's size in CSS pixels, which the shader sees as `u_size`. */
  readonly width: number;
  readonly height: number;
  /** The pen's canvas size in device pixels. */
  readonly pixels: readonly [width: number, height: number];
  readonly time: number;
  /** The pointer over the element, 0–1 from its top left; null when it is elsewhere. */
  readonly pointer: readonly [x: number, y: number] | null;
}

export interface ShaderPainter<Surface extends PageSurface = PageSurface> {
  /** Draws `code` into the target; answers null, or why it could not, with lines of its own file. */
  readonly draw: (
    code: PainterCode,
    values: Readonly<Record<string, PainterValue>>,
    target: PainterTarget<Surface>,
  ) => string | null;
  /** Gives the context back; the next draw makes a new one. */
  readonly release: () => void;
}

export function makeShaderPainter<Surface extends PageSurface>(
  page: PainterScope<Surface>,
  prelude: string,
): ShaderPainter<Surface> {
  interface Program {
    program: GlHandle;
    time: GlHandle | null;
    size: GlHandle | null;
    pointer: GlHandle | null;
    inputs: Map<string, GlHandle | null>;
  }
  let gl: Gl | null = null;
  let surface: Surface | null = null;
  const programs = new Map<string, Program | string>();

  const VERTEX =
    "#version 300 es\nin vec2 corner;out vec2 uv;void main(){uv=vec2(corner.x*0.5+0.5,0.5-corner.y*0.5);gl_Position=vec4(corner,0.0,1.0);}";

  const context = (): Gl | null => {
    if (gl && !gl.isContextLost()) return gl;
    programs.clear();
    surface = page.OffscreenCanvas
      ? new page.OffscreenCanvas(64, 64)
      : page.document.createElement("canvas");
    const made = surface.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: "low-power",
    }) as Gl | null;
    if (!made) return null;
    gl = made;
    const buffer = made.createBuffer();
    made.bindBuffer(made.ARRAY_BUFFER, buffer);
    // One triangle that covers the whole viewport.
    made.bufferData(made.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), made.STATIC_DRAW);
    return made;
  };

  const compile = (context: Gl, code: PainterCode): Program | string => {
    const known = programs.get(code.text);
    if (known !== undefined) return known;
    const declared = code.inputs
      .filter((input) => input.kind !== "text")
      .map((input) => `uniform ${input.kind === "color" ? "vec4" : "float"} ${input.name};`)
      .join("\n");
    const body = code.text
      .replace(/^\s*#version[^\n]*\n?/m, "")
      .replace(/^\s*precision\s[^\n]*\n?/gm, "");
    const head = `${prelude}${declared}\n`;
    const offset = head.split("\n").length - 1;
    const shader = (type: number, source: string) => {
      const made = context.createShader(type)!;
      context.shaderSource(made, source);
      context.compileShader(made);
      if (context.getShaderParameter(made, context.COMPILE_STATUS)) return made;
      const log = context.getShaderInfoLog(made) ?? "does not compile";
      context.deleteShader(made);
      // Line numbers of the person's own file, not of what it was compiled after.
      return log
        .split("\n")
        .filter((line) => line.trim() !== "")
        .slice(0, 2)
        .map((line) =>
          line.replace(
            /ERROR:\s*\d+:(\d+):/,
            (_whole, at: string) => `line ${Number(at) - offset}:`,
          ),
        )
        .join("\n");
    };
    const vertex = shader(context.VERTEX_SHADER, VERTEX);
    const fragment = shader(context.FRAGMENT_SHADER, head + body);
    let made: Program | string;
    if (typeof vertex === "string") made = vertex;
    else if (typeof fragment === "string") made = fragment;
    else {
      const program = context.createProgram()!;
      context.attachShader(program, vertex);
      context.attachShader(program, fragment);
      context.bindAttribLocation(program, 0, "corner");
      context.linkProgram(program);
      if (!context.getProgramParameter(program, context.LINK_STATUS)) {
        made = context.getProgramInfoLog(program) ?? "does not link";
      } else {
        const inputs = new Map<string, GlHandle | null>();
        for (const input of code.inputs) {
          inputs.set(input.name, context.getUniformLocation(program, input.name));
        }
        made = {
          program,
          time: context.getUniformLocation(program, "u_time"),
          size: context.getUniformLocation(program, "u_size"),
          pointer: context.getUniformLocation(program, "u_pointer"),
          inputs,
        };
      }
    }
    programs.set(code.text, made);
    return made;
  };

  const draw = (
    code: PainterCode,
    values: Readonly<Record<string, PainterValue>>,
    target: PainterTarget<Surface>,
  ): string | null => {
    const made = context();
    if (!made || !surface) return "this browser draws no WebGL2";
    const program = compile(made, code);
    if (typeof program === "string") return program;
    const [width, height] = target.pixels;
    // The shared surface grows to the largest target and never shrinks between them.
    if (surface.width < width || surface.height < height) {
      surface.width = Math.max(surface.width, Math.ceil(width / 64) * 64);
      surface.height = Math.max(surface.height, Math.ceil(height / 64) * 64);
    }
    made.viewport(0, 0, width, height);
    made.useProgram(program.program);
    made.enableVertexAttribArray(0);
    made.vertexAttribPointer(0, 2, made.FLOAT, false, 0, 0);
    made.uniform1f(program.time, target.time);
    made.uniform2f(program.size, Math.max(1, target.width), Math.max(1, target.height));
    made.uniform2f(program.pointer, target.pointer?.[0] ?? -1, target.pointer?.[1] ?? -1);
    for (const [name, location] of program.inputs) {
      const value = values[name];
      if (location === null || value === undefined) continue;
      if (typeof value === "number") made.uniform1f(location, value);
      else made.uniform4f(location, value[0] ?? 0, value[1] ?? 0, value[2] ?? 0, value[3] ?? 1);
    }
    made.drawArrays(made.TRIANGLES, 0, 3);
    target.pen.globalCompositeOperation = "copy";
    // WebGL draws from the bottom left: the target's picture is the surface's lowest rows.
    target.pen.drawImage(surface, 0, surface.height - height, width, height, 0, 0, width, height);
    return null;
  };

  const release = () => {
    if (!gl) return;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    gl = null;
    surface = null;
    programs.clear();
  };

  return { draw, release };
}
