/**
 * What every shader file of a design is compiled after: its varyings, the page's uniforms and a few
 * helpers written for Mate. A file then holds only its own functions and `main`, which sets
 * `fragColor`. `uv` runs 0–1 from the element's top left, `u_size` is its size in CSS pixels,
 * `u_time` seconds, `u_pointer` where the pointer is in `uv` terms (−1, −1 when it is elsewhere). Its `@input`s are declared here too, by the runtime, from its own `@input` lines:
 * a number is a `float`, a colour a `vec4` (straight alpha), a choice the `float` index of its value.
 */
export const SHADER_PRELUDE = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 fragColor;
uniform float u_time;
uniform vec2 u_size;
uniform vec2 u_pointer;
#define PI 3.14159265
#define TAU 6.28318531
bool pointed() { return u_pointer.x >= 0.0; }
float aspect() { return u_size.x / max(u_size.y, 1.0); }
vec2 centered() { return (uv - 0.5) * vec2(aspect(), 1.0); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
float hash(vec2 p) {
  p = fract(p * vec2(0.1371, 0.2939));
  p += dot(p, p.yx + 27.53);
  return fract((p.x + p.y) * p.x);
}
vec2 hash2(vec2 p) { float n = hash(p); return vec2(n, hash(p + n * 41.7)); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = hash(i), b = hash(i + vec2(1, 0)), c = hash(i + vec2(0, 1)), d = hash(i + vec2(1, 1));
  return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
}
float fbm(vec2 p) {
  float sum = 0.0, amp = 0.5;
  mat2 turn = mat2(1.62, 1.18, -1.18, 1.62);
  for (int i = 0; i < 5; i++) { sum += amp * noise(p); p = turn * p + 3.1; amp *= 0.5; }
  return sum;
}
vec3 wave(float t, vec3 base, vec3 swing, vec3 rate, vec3 phase) {
  return base + swing * cos(TAU * (rate * t + phase));
}
vec3 mix3(vec3 a, vec3 b, vec3 c, float t) {
  return t < 0.5 ? mix(a, b, t * 2.0) : mix(b, c, t * 2.0 - 1.0);
}
vec2 cell(vec2 p, float t) {
  vec2 i = floor(p), f = fract(p);
  float best = 9.0, second = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(x, y);
    vec2 h = hash2(i + o);
    vec2 at = o + 0.5 + 0.42 * sin(t + TAU * h);
    float d = length(at - f);
    if (d < best) { second = best; best = d; } else if (d < second) { second = d; }
  }
  return vec2(best, second);
}
`;

/** Lines of the prelude, for an error's line number in the person's own file. */
export const PRELUDE_LINES = SHADER_PRELUDE.split("\n").length - 1;
