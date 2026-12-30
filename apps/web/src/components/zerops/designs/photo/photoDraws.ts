// Whether this browser draws a photo's layers at all: the editor's screen is WebGL2. Asked once,
// on a canvas of its own that is let go at once, so it costs no context the page keeps. Outside
// the editor's code, so a press that opens the editor can say so before any of it loads.

let draws: boolean | null = null;

export function photoDraws(): boolean {
  if (draws === null) {
    const gl = document.createElement("canvas").getContext("webgl2");
    draws = gl !== null;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  }
  return draws;
}

/** What a person is told where the editor cannot open. */
export const NO_PHOTO_DRAWING = "This browser cannot draw layered photos (it has no WebGL2)";
