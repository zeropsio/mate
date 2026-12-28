// SPDX-License-Identifier: GPL-2.0-or-later
// The game's page: it gives the engine its clock and keys, and shows and sounds what it makes.
// Mate's page hands it the engine and the data, and hears "ready", "leave" or "failed".

const FORWARD = 0xad;
const BACK = 0xaf;
const LEFT = 0xac;
const RIGHT = 0xae;
const OPEN = 0xa2;
const FIRE = 0xa3;
const RUN = 0xf0;
const GUN = 0xf1;
const GUN_BEFORE = 0xf2;
const TAB = 9;

const STEP_LEFT = "a".charCodeAt(0);
const STEP_RIGHT = "d".charCodeAt(0);

/** A and D step aside by the engine's own keys: another key sent with them would break a cheat. */
const KEYS = {
  ArrowUp: FORWARD,
  ArrowDown: BACK,
  ArrowLeft: LEFT,
  ArrowRight: RIGHT,
  KeyW: FORWARD,
  KeyS: BACK,
  KeyE: OPEN,
  Enter: OPEN,
  Space: FIRE,
  Comma: STEP_LEFT,
  Period: STEP_RIGHT,
  Tab: TAB,
};
const PRESSES = { fire: FIRE, open: OPEN, gun: GUN };

const canvas = document.querySelector("canvas");
const picture = canvas.getContext("2d", { alpha: false });
const line = document.querySelector(".line");
const tell = (kind) => parent.postMessage({ kind }, "*");

/** What holds each engine key down, so two keys for one act release it only together. */
const holders = new Map();
let game = null;

function hold(key, holder) {
  const held = holders.get(key) ?? new Set();
  holders.set(key, held);
  if (held.size === 0) game?._game_key(1, key);
  held.add(holder);
}

function release(key, holder) {
  const held = holders.get(key);
  if (held?.delete(holder) && held.size === 0) game?._game_key(0, key);
}

function tap(key) {
  game?._game_key(1, key);
  game?._game_key(0, key);
}

function releaseAll() {
  for (const [key, held] of holders) {
    if (held.size > 0) game?._game_key(0, key);
    held.clear();
  }
}

// The game goes on only while it has the player: with the mouse kept in it, or under a finger.
// Everything else that can happen to the mouse, the page or the window leaves it standing still.

let playing = false;
let touched = matchMedia("(pointer: coarse)").matches;
/** This browser never gives the mouse: at the picture's edge it goes on turning instead. */
let mouseIsFree = !canvas.requestPointerLock;
let mouseWasKept = false;
let mouseBackAt = -Infinity;
let asking = false;
let refusals = 0;

function showState() {
  const over = playing && overSince !== null && performance.now() - overSince > 1000;
  const press = touched ? "Tap" : "Click";
  const text = playing ? (over ? `${press} to start again` : "") : `${press} to play`;
  if (line.textContent !== text) line.textContent = text;
  document.body.classList.toggle("still", !playing);
}

function play() {
  if (playing || game === null) return;
  playing = true;
  before = null;
  if (!touched) hold(RUN, "always");
  void audio?.resume();
  showState();
}

function standStill() {
  if (!playing) return;
  playing = false;
  releaseAll();
  void audio?.suspend();
  showState();
}

function askForMouse() {
  return new Promise((answer) => {
    const done = (kept) => {
      document.removeEventListener("pointerlockchange", changed);
      document.removeEventListener("pointerlockerror", refused);
      answer(kept);
    };
    const changed = () => done(document.pointerLockElement === canvas);
    const refused = () => done(false);
    document.addEventListener("pointerlockchange", changed);
    document.addEventListener("pointerlockerror", refused);
    // Some browsers answer by a promise, some by the events alone.
    canvas.requestPointerLock()?.catch?.(refused);
    setTimeout(refused, 1000);
  });
}

/** Chrome refuses the mouse for about a second after Escape gave it back, so one press asks on. */
async function start() {
  if (playing || asking || game === null) return;
  // Only the press itself may wake the sound in some browsers.
  void audio?.resume();
  if (touched || mouseIsFree) {
    play();
    return;
  }
  asking = true;
  // The press itself may be what brings the focus here, so it isn't asked about.
  focus();
  const until = performance.now() + (mouseWasKept ? 3000 : 1500);
  let kept = false;
  while (!kept && asking && performance.now() < until) {
    kept = await askForMouse();
    if (!kept) await new Promise((next) => setTimeout(next, 150));
  }
  const gaveUp = !asking;
  asking = false;
  if (kept || gaveUp) return;
  void audio?.suspend();
  refusals++;
  if (!mouseWasKept && refusals === 2) {
    mouseIsFree = true;
    play();
  }
}

document.addEventListener("pointerlockchange", () => {
  if (document.pointerLockElement === canvas) {
    mouseWasKept = true;
    firstMove = true;
    play();
  } else {
    mouseBackAt = performance.now();
    standStill();
  }
});

function lose() {
  asking = false;
  if (document.pointerLockElement) document.exitPointerLock();
  if (!playing) void audio?.suspend();
  standStill();
}
addEventListener("blur", lose);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") lose();
});

/** A press after the end starts again; true when it did, so it does nothing else. */
function startsAgain() {
  if (overSince === null || performance.now() - overSince < 1000) return false;
  overSince = null;
  game._game_again();
  return true;
}

addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    if (document.pointerLockElement) document.exitPointerLock();
    // Some browsers pass on the Escape that gave the mouse back, and that one leaves nothing.
    else if (!event.repeat && performance.now() - mouseBackAt > 300) tell("leave");
    return;
  }
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const key = KEYS[event.code];
  const letter = /^[a-z0-9]$/i.test(event.key) ? event.key.toLowerCase() : null;
  const walks = event.key === "Shift";
  if (key === undefined && letter === null && !walks) return;
  event.preventDefault();
  if (!playing) {
    if (!event.repeat) void start();
    return;
  }
  if (walks) release(RUN, "always");
  if ((key === FIRE || key === OPEN) && !event.repeat && startsAgain()) return;
  if (key !== undefined) hold(key, event.code);
  if (letter !== null) hold(letter.charCodeAt(0), event.code);
});
addEventListener("keyup", (event) => {
  if (event.key === "Shift" && playing) hold(RUN, "always");
  for (const key of holders.keys()) release(key, event.code);
});
addEventListener("contextmenu", (event) => event.preventDefault());

// The mouse turns, its buttons fire and open, its wheel changes the gun; a finger has the pad.

/** How far the mouse goes for one full turn, in the pixels it would cross on the screen. */
const PIXELS_AROUND = 1200;
const MOUSE_PRESSES = { 0: FIRE, 2: OPEN };
const EDGE = 0.12;
const EDGE_CIRCLES_A_SECOND = 0.5;

let firstMove = false;
let mouseX = null;
/** How fast it turns on by itself, 1 at most: by the picture's edge or by the stick. */
let edge = 0;
let wheeledAt = -Infinity;

addEventListener("mousedown", (event) => {
  if (touched) return;
  if (!playing) {
    void start();
    return;
  }
  const key = MOUSE_PRESSES[event.button];
  if (key !== undefined && !startsAgain()) hold(key, "mouse");
});
addEventListener("mouseup", (event) => {
  const key = MOUSE_PRESSES[event.button];
  if (key !== undefined) release(key, "mouse");
});
addEventListener("mousemove", (event) => {
  if (touched) return;
  let right = event.movementX;
  if (!document.pointerLockElement) {
    // Over the page Safari doesn't always say how far the mouse went; kept in the game, it does.
    right = event.screenX - (mouseX ?? event.screenX);
    mouseX = event.screenX;
    if (!playing) return;
    const share = event.clientX / innerWidth;
    edge = Math.min(0, (share - EDGE) / EDGE) + Math.max(0, (share - 1 + EDGE) / EDGE);
  } else if (firstMove) {
    // The first one still counts from where the pointer was on the page.
    firstMove = false;
    return;
  }
  game._game_turn(right / PIXELS_AROUND);
});
document.addEventListener("mouseleave", () => {
  mouseX = null;
  edge = Math.sign(edge);
});
addEventListener(
  "wheel",
  (event) => {
    event.preventDefault();
    if (!playing || event.deltaY === 0 || performance.now() - wheeledAt < 200) return;
    wheeledAt = performance.now();
    tap(event.deltaY > 0 ? GUN : GUN_BEFORE);
  },
  { passive: false },
);

function showPads(on) {
  touched = on;
  document.body.classList.toggle("touch", on);
  showState();
}
addEventListener("pointerdown", (event) => {
  if (event.pointerType !== "touch") {
    if (touched) showPads(false);
    return;
  }
  // No mouse is made up from this finger.
  event.preventDefault();
  if (!touched) showPads(true);
  if (!playing) void start();
  else if (event.target === canvas || event.target === line) startsAgain();
});

addEventListener("pointerup", () => {
  if (playing) void audio?.resume();
});

const stick = document.querySelector(".stick");
const knob = stick.firstElementChild;
const REACH = 44;
const DEAD = 14;

function steer(event) {
  const box = stick.getBoundingClientRect();
  const x = event.clientX - box.left - box.width / 2;
  const y = event.clientY - box.top - box.height / 2;
  const pull = Math.min(1, REACH / Math.max(1, Math.hypot(x, y)));
  knob.style.transform = `translate(${x * pull}px, ${y * pull}px)`;
  for (const [key, on] of [
    [FORWARD, y < -DEAD],
    [BACK, y > DEAD],
    [RUN, y < -REACH],
  ]) {
    if (on) hold(key, "stick");
    else release(key, "stick");
  }
  // The farther aside, the faster it turns: a finger aims by a small pull.
  const aside = Math.min(1, Math.max(0, Math.abs(x) - DEAD) / (REACH - DEAD));
  edge = Math.sign(x) * aside;
}

function letStickGo() {
  knob.style.transform = "";
  for (const key of [FORWARD, BACK, RUN]) release(key, "stick");
  edge = 0;
}

stick.addEventListener("pointerdown", (event) => {
  stick.setPointerCapture(event.pointerId);
  steer(event);
});
stick.addEventListener("pointermove", (event) => {
  if (stick.hasPointerCapture(event.pointerId)) steer(event);
});
stick.addEventListener("lostpointercapture", letStickGo);

for (const press of document.querySelectorAll("[data-key]")) {
  const key = PRESSES[press.dataset.key];
  press.addEventListener("pointerdown", (event) => {
    press.setPointerCapture(event.pointerId);
    press.classList.add("held");
    hold(key, press);
  });
  press.addEventListener("lostpointercapture", () => {
    press.classList.remove("held");
    release(key, press);
  });
}

// Sound

const MUSIC_CHUNK = 2048;
const MUSIC_AHEAD_SECONDS = 0.15;
let audio = null;
let loudness = null;
let musicAt = 0;
const samples = new Map();
const sounding = new Map();

function soundsNow() {
  return audio?.state === "running";
}

function setSoundParams(channel, volume, separation) {
  const sound = sounding.get(channel);
  if (sound === undefined) return;
  sound.gain.gain.value = volume / 127;
  sound.pan.pan.value = Math.max(-1, Math.min(1, (separation - 128) / 127));
}

function stopSound(channel) {
  const sound = sounding.get(channel);
  sounding.delete(channel);
  sound?.source.stop();
}

function startSound(lump, bytes, rate, channel, volume, separation) {
  stopSound(channel);
  if (!soundsNow()) return;
  let buffer = samples.get(lump);
  if (buffer === undefined) {
    buffer = audio.createBuffer(1, bytes.length, rate);
    buffer.copyToChannel(
      Float32Array.from(bytes, (byte) => (byte - 128) / 128),
      0,
    );
    samples.set(lump, buffer);
  }
  const source = audio.createBufferSource();
  const gain = audio.createGain();
  const pan = audio.createStereoPanner();
  source.buffer = buffer;
  source.connect(gain).connect(pan).connect(loudness);
  source.onended = () => {
    if (sounding.get(channel)?.source === source) sounding.delete(channel);
  };
  sounding.set(channel, { source, gain, pan });
  setSoundParams(channel, volume, separation);
  source.start();
}

function playMusic() {
  if (!soundsNow()) return;
  if (musicAt < audio.currentTime) musicAt = audio.currentTime + 0.05;
  while (musicAt < audio.currentTime + MUSIC_AHEAD_SECONDS) {
    const at = game._game_music(MUSIC_CHUNK) >> 1;
    const made = game.HEAP16.subarray(at, at + MUSIC_CHUNK * 2);
    const buffer = audio.createBuffer(2, MUSIC_CHUNK, audio.sampleRate);
    for (const side of [0, 1]) {
      const channel = buffer.getChannelData(side);
      for (let i = 0; i < MUSIC_CHUNK; i++) channel[i] = made[i * 2 + side] / 32768;
    }
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(loudness);
    source.start(musicAt);
    musicAt += buffer.duration;
  }
}

// The clock and the picture

const WIDTH = 640;
const HEIGHT = 400;
const small = new OffscreenCanvas(WIDTH, HEIGHT);
const smallPicture = small.getContext("2d", { alpha: false });
const image = new ImageData(WIDTH, HEIGHT);
let fresh = false;
/** Pictures the engine drew ahead of the clock: the melt between two screens comes in one go. */
let pictures = [];
let clock = 1;
let before = null;
let cheat = "";
let ended = false;
let overSince = null;

function end(kind) {
  if (ended) return;
  ended = true;
  void audio?.close();
  tell(kind);
}

function takePicture(bytes, at) {
  if (at > clock) {
    pictures.push({ bytes: bytes.slice(), at });
    return;
  }
  image.data.set(bytes);
  fresh = true;
}

/** Whole pixels first, then the browser fits them to the screen: none comes out wider than another. */
function paint() {
  smallPicture.putImageData(image, 0, 0);
  picture.imageSmoothingEnabled = false;
  picture.drawImage(small, 0, 0, canvas.width, canvas.height);
  fresh = false;
}

function show(now) {
  if (ended) return;
  requestAnimationFrame(show);
  if (!playing) return;
  const passed = Math.min(100, now - (before ?? now));
  before = now;
  clock += passed;
  try {
    if (mouseIsFree || touched) game._game_turn((edge * EDGE_CIRCLES_A_SECOND * passed) / 1000);
    if (clock >= game._game_now()) game._game_frame(clock);
    if (cheat !== "" && pictures.length === 0) {
      for (const letter of cheat) game._game_type(letter.charCodeAt(0));
      cheat = "";
    }
    if (!game._game_over()) overSince = null;
    else overSince ??= performance.now();
    playMusic();
  } catch (error) {
    console.error(error);
    end("failed");
    return;
  }
  while (pictures.length > 0 && pictures[0].at <= clock) {
    image.data.set(pictures.shift().bytes);
    fresh = true;
  }
  if (fresh) paint();
  showState();
}

/** The game opens on its first level, already standing there. */
function openLevel() {
  for (let i = 0; i < 100 && !(game._game_in_level() && game._game_reads(5) > 2); i++) {
    clock = Math.max(clock, game._game_now()) + 30;
    game._game_frame(clock);
  }
  clock = Math.max(clock, game._game_now());
  const last = pictures.at(-1);
  if (last !== undefined) image.data.set(last.bytes);
  pictures = [];
  paint();
}

/** Colours no picture of the game uses, in its own table of 256. */
const FACE_COLORS = [168, 190, 191, 208, 224, 182, 240];
/** The blood is the game's own red. */
const GAME_RED = 182;
const FACE_TOP = -2;

/** Puts the Mate's face where the game reads its marine's: new pictures, under the old names. */
function wearFaces(data, faces) {
  const old = new DataView(data);
  const count = old.getInt32(4, true);
  const directory = old.getInt32(8, true);
  const nameAt = (at) => {
    let name = "";
    for (let i = 0; i < 8 && old.getUint8(at + 8 + i) !== 0; i++)
      name += String.fromCharCode(old.getUint8(at + 8 + i));
    return name;
  };
  const patches = new Map(
    Object.entries(faces.pictures).map(([name, pixels]) => [
      name,
      patchOf(pixels, faces.width, faces.height),
    ]),
  );
  let end = data.byteLength;
  const made = new Uint8Array(
    [...patches.values()].reduce((sum, patch) => sum + patch.length, end),
  );
  made.set(new Uint8Array(data));
  const view = new DataView(made.buffer);
  for (let i = 0; i < count; i++) {
    const at = directory + 16 * i;
    const name = nameAt(at);
    if (name === "PLAYPAL") tintPalettes(made, old.getInt32(at, true), faces.colors);
    const patch = patches.get(name);
    if (patch === undefined) continue;
    made.set(patch, end);
    view.setInt32(at, end, true);
    view.setInt32(at + 4, patch.length, true);
    end += patch.length;
  }
  return made;
}

/** The six new colours in each of the game's palettes, tinted as it tints for a wound, a find or a suit. */
function tintPalettes(made, at, colors) {
  for (let palette = 0; palette < 14; palette++) {
    const [toward, share] =
      palette === 0
        ? [[0, 0, 0], 0]
        : palette < 9
          ? [[255, 0, 0], palette / 9]
          : palette < 13
            ? [[215, 186, 69], (palette - 8) / 8]
            : [[0, 256, 0], 1 / 8];
    FACE_COLORS.forEach((slot, i) => {
      if (slot === GAME_RED) return;
      for (const part of [0, 1, 2]) {
        const color = colors[i][part];
        made[at + 768 * palette + 3 * slot + part] = color + (toward[part] - color) * share;
      }
    });
  }
}

/** One picture in the game's own format: columns, each of runs of pixels with nothing between. */
function patchOf(pixels, width, height) {
  const columns = [];
  for (let x = 0; x < width; x++) {
    const column = [];
    for (let y = 0; y < height; y++) {
      const from = y;
      const run = [];
      while (y < height && pixels[y * width + x] < FACE_COLORS.length)
        run.push(FACE_COLORS[pixels[y++ * width + x]]);
      if (run.length > 0) column.push(from, run.length, run[0], ...run, run.at(-1));
    }
    columns.push([...column, 255]);
  }
  const start = 8 + 4 * width;
  const patch = new Uint8Array(start + columns.reduce((sum, column) => sum + column.length, 0));
  const view = new DataView(patch.buffer);
  view.setInt16(0, width, true);
  view.setInt16(2, height, true);
  view.setInt16(6, FACE_TOP, true);
  let at = start;
  columns.forEach((column, x) => {
    view.setInt32(8 + 4 * x, at, true);
    patch.set(column, at);
    at += column.length;
  });
  return patch;
}

async function begin(message) {
  if (message.sound) {
    audio = new AudioContext();
    loudness = audio.createGain();
    loudness.gain.value = 0.7;
    loudness.connect(audio.destination);
    void audio.suspend();
  }
  // The other mode is chosen before its level is loaded; the other cheats are typed into it.
  const aiMode = message.cheat === "idkai";
  cheat = aiMode ? "" : message.cheat;
  const made = await createDoom({
    wasmBinary: message.engine,
    print: () => {},
    printErr: () => {},
    onPicture: takePicture,
    onSound: startSound,
    onSoundParams: setSoundParams,
    onSoundStop: stopSound,
    soundPlays: (channel) => sounding.has(channel),
  });
  made.FS.writeFile("/freedoom1.wad", wearFaces(message.data, message.faces));
  game = made;
  game._game_start(audio?.sampleRate ?? 44100, aiMode);
  openLevel();
  if (touched) showPads(true);
  showState();
  tell("ready");
  requestAnimationFrame(show);
}

addEventListener("message", (event) => {
  if (event.source !== parent || event.data?.kind !== "start" || game !== null) return;
  begin(event.data).catch((error) => {
    console.error(error);
    end("failed");
  });
});
