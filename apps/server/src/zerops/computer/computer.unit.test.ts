// @effect-diagnostics nodeBuiltinImport:off globalTimers:off
import * as NodeEvents from "node:events";
import * as NodeFS from "node:fs";
import * as NodeHttp2 from "node:http2";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeStream from "node:stream";

import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import type { ZeropsComputerAct } from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

import { admit, arrived } from "./attach.ts";
import { forgetComputer, saidWhy, updateWaits } from "./client.ts";
import { misplaced } from "./host/beside.ts";
import { confine, macProfile } from "./host/confine.ts";
import { copyName } from "./copyName.ts";
import { filesOf, newestMade, plan, receive, wanted } from "./host/files.ts";
import { ruleIn } from "./host/macApp.ts";
import { placeTools, toolsIn } from "./host/macTools.ts";
import { labelOf, makeRuns, powershellFile, upTo } from "./host/runs.ts";
import { makeGoAhead } from "./host/goAhead.ts";
import { makeScreen } from "./host/screen.ts";
import {
  isFront,
  listOf,
  makeApps,
  personWorking,
  pressRefused,
  withheldIn,
  workOver,
} from "./host/apps.ts";
import { writeSettings } from "./host/settings.ts";
import { makeStop } from "./host/stop.ts";
import { makeWhole, throughStreamer } from "./host/window.ts";
import {
  ATTACH_ELSEWHERE,
  ATTACH_FORGOTTEN,
  CHECKING_WORDS,
  DOOR_WORDS,
  END,
  type FileHead,
  FilesCut,
  forward,
  hasEnd,
  headLine,
  type HostState,
  landsAt,
  makeSilence,
  makePieceReader,
  NOT_ALLOWED_EXIT,
  NOT_OWN_WORK,
  NOT_OWN_WORK_WORDS,
  OUT,
  OVER_WORDS,
  piece,
  readFiles,
} from "./wire.ts";
import {
  chooseComputer,
  computerPaths,
  connectLines,
  type ComputerRecord,
  describeComputer,
  keptComputers,
  NONE_EXIT,
  renderComputerRun,
  renderComputerStatus,
  reported,
} from "./record.ts";
import { askedNow } from "./turnsAsked.ts";
import { processWork } from "./ownWork.ts";
import { openWhole, putWhereFree, savePicture } from "./whole.ts";
import type { WindowMessage } from "./windowWire.ts";
import { runReportingFailure } from "../../cli/computer.ts";
import { ServerConfig } from "../../config.ts";
import { ZeropsComputerEntry } from "../ZeropsComputerEntry.ts";
import {
  computersState,
  drawPreview,
  goAheadWords,
  layer as computersLayer,
  make,
  pressOf,
  screenPoint,
  ZeropsComputers,
} from "../ZeropsComputers.ts";

const computer: ComputerRecord["computer"] = {
  name: "Studio",
  system: "linux",
  version: "Ubuntu 24.04",
  confined: true,
  apps: "none",
  missing: [],
};
const kept: ComputerRecord = { id: "0123456789abcdef", computer };
const hello = { project: "P1", id: kept.id, claim: false };

/** An empty folder of a test's own, removed after it. */
const withFolder = async (body: (folder: string) => Promise<void>) => {
  const folder = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "computer-"));
  try {
    await body(folder);
  } finally {
    NodeFS.rmSync(folder, { recursive: true, force: true });
  }
};

// witness: apps/server/src/zerops/computer/attach.ts | if (kept === undefined && ended) return ATTACH_FORGOTTEN; → if (kept === undefined) return ATTACH_FORGOTTEN;
it("YC-ADMIT: A computer leaves for good only when its own Mate says its connection was ended; breaks: a VPN on another project, a Mate in a new container, or a record that cannot be read just now makes the person's computer remove itself", () => {
  const cases = [
    [hello, "P1", kept, 0],
    [{ ...hello, claim: true }, "P1", undefined, 0],
    [hello, "P2", kept, ATTACH_ELSEWHERE],
    [{ ...hello, claim: true }, "P2", undefined, ATTACH_ELSEWHERE],
    [hello, "P1", "unreadable", ATTACH_ELSEWHERE],
    [hello, "P1", undefined, ATTACH_ELSEWHERE],
  ] as const;
  for (const [asks, project, record, answer] of cases) {
    expect(admit(asks, project, record, false)).toBe(answer);
  }
  expect(admit(hello, "P1", undefined, true)).toBe(ATTACH_FORGOTTEN);
  expect(admit({ ...hello, claim: true }, "P1", undefined, true)).toBe(0);
});

// witness: apps/server/src/zerops/computer/attach.ts | if (before === undefined || before === "unreadable") → if (before === undefined)
it("YC-ARRIVED: A computer that comes back stays its person's, and a record that cannot be read just now is left as it is; breaks: one failed read makes a computer nobody's, and it stays after its person left", () => {
  const evas = { ...kept, person: "eva" };
  const updated = { ...computer, version: "Ubuntu 26.04" };
  expect(arrived(hello, updated, evas, "jan")).toEqual({ ...evas, computer: updated });
  expect(arrived(hello, updated, kept, "jan")).toEqual({ ...kept, computer: updated });
  expect(arrived(hello, updated, "unreadable", "jan")).toBeUndefined();
  const claim = { ...hello, claim: true };
  expect(arrived(claim, updated, "unreadable", "jan")).toEqual({
    id: kept.id,
    computer: updated,
    person: "jan",
  });
});

// witness: apps/server/src/zerops/computer/wire.ts | silent = bytes === had ? silent + 1 : 0; → silent += 1;
it("YC-SLOWLINE: A link is given up only when no byte came since the last two questions; breaks: a film on its way over a slow line cuts its own link and starts again for ever", () => {
  const silent = makeSilence();
  expect([1, 2, 3, 4, 4, 5, 5, 5].map(silent)).toEqual([...Array(7).fill(false), true]);
});

// witness: apps/server/src/zerops/computer/host/runs.ts | if (endedIn(file)) { → if (id === "") {
it("YC-RUNKEPT: What a finished run said is there after the program starts again, and what was cut off is not; breaks: a render ends while the Mate updates and its result is gone", () =>
  withFolder(async (dir) => {
    const said = Buffer.concat([
      piece(OUT, Buffer.from("42\n")),
      piece(END, Buffer.from('{"code":0}')),
    ]);
    NodeFS.writeFileSync(NodePath.join(dir, "ended"), said);
    NodeFS.writeFileSync(NodePath.join(dir, "cut"), piece(OUT, Buffer.from("4")));
    const runs = makeRuns({
      system: "linux",
      dir,
      env: () => ({}),
      held: (command) => command,
      changed: () => {},
    });
    expect(NodeFS.readdirSync(dir)).toEqual(["ended"]);
    expect(runs.running()).toEqual([]);
    expect(runs.has("ended")).toBe(true);
    expect(runs.has("cut")).toBe(false);
  }));

// witness: apps/server/src/zerops/computer/host/runs.ts | told = true; → told = false;
it("YC-OUTPUTLIMIT: A run that prints more than is kept says so once, after what is kept; breaks: a long render's output stops in the middle and reads as all of it", () => {
  const kept = upTo(10);
  let size = 0;
  const words: string[] = [];
  for (const text of ["line 1\n", "line 2\n", "line 3\n", "line 4\n"]) {
    const written = kept(OUT, Buffer.from(text), size);
    if (written === undefined) continue;
    size += written.length;
    words.push(
      ...makePieceReader()
        .push(written)
        .map(({ bytes }) => bytes.toString()),
    );
  }
  expect(words).toEqual(["line 1\n", "\n[The rest of this output is not kept.]\n"]);
});

// witness: apps/server/src/zerops/computer/host/files.ts | kept.push(as); → kept.length = 0;
it("YC-COPYKEEPS: A copy that is cut changes nothing on the computer, and a whole one moves what the person changed there aside; breaks: a person's edits are gone after the Mate's next copy", () =>
  withFolder(async (folder) => {
    const head = (to: string, text: string, at = 5_000): FileHead => ({
      to,
      size: text.length,
      at,
      mode: 0o644,
    });
    const copy = async (files: Readonly<Record<string, string>>, at: number, whole = true) => {
      const all = Object.entries(files).map(([to, text]) => head(to, text, at));
      const wants = new Set(await plan(folder, "app", all));
      return receive(
        folder,
        "app",
        (async function* () {
          for (const file of all) {
            if (!wants.has(file.to)) continue;
            yield headLine(file);
            yield Buffer.from(files[file.to] ?? "");
          }
          if (whole) yield headLine({ last: true, all });
        })(),
      );
    };
    const here = () =>
      Object.fromEntries(
        NodeFS.readdirSync(NodePath.join(folder, "app"))
          .toSorted()
          .map((name) => [name, NodeFS.readFileSync(NodePath.join(folder, "app", name), "utf8")]),
      );
    const first = { "a.txt": "one", "b.txt": "two", "gone.txt": "three" };
    expect((await copy(first, 5_000)).kept).toEqual([]);
    const cut = await copy({ "a.txt": "newer" }, 9_000, false).then(
      () => "whole",
      (error: unknown) => error instanceof FilesCut,
    );
    expect([cut, here()]).toEqual([true, first]);
    NodeFS.writeFileSync(NodePath.join(folder, "app", "a.txt"), "the person's");
    NodeFS.writeFileSync(NodePath.join(folder, "app", "built.txt"), "made here");
    const { kept: own, in: aside } = await copy({ "a.txt": "newer", "b.txt": "two" }, 9_000);
    expect(own).toEqual(["a.txt"]);
    expect(NodeFS.readFileSync(NodePath.join(folder, aside, "a.txt"), "utf8")).toBe("the person's");
    expect(here()).toEqual({ "a.txt": "newer", "b.txt": "two", "built.txt": "made here" });
  }));

// witness: apps/server/src/zerops/computer/host/files.ts | (await digestIn(path)) === was.digest; → true;
it("YC-COPYSAMELOOK: What the person changed in a copy is kept also where its length and its time stayed, whether the next copy has that file or not; breaks: their edit is deleted with the Mate's next copy and nobody is told", () =>
  withFolder(async (folder) => {
    const place = (name: string) => NodePath.join(folder, "app", name);
    const copy = async (files: Readonly<Record<string, string>>, at: number) => {
      const all = Object.entries(files).map(([to, text]): FileHead => ({
        to,
        size: text.length,
        at,
        mode: 0o644,
      }));
      const wants = new Set(await plan(folder, "app", all));
      return receive(
        folder,
        "app",
        (async function* () {
          for (const file of all) {
            if (wants.has(file.to))
              yield Buffer.concat([headLine(file), Buffer.from(files[file.to]!)]);
          }
          yield headLine({ last: true, all });
        })(),
      );
    };
    await copy({ "a.txt": "one", "b.txt": "two", "same.txt": "same" }, 5_000);
    for (const name of ["a.txt", "b.txt"]) {
      NodeFS.writeFileSync(place(name), "own");
      NodeFS.utimesSync(place(name), 5, 5);
    }
    // Nothing of it was sent again, and what came before is still known.
    expect(
      (await copy({ "a.txt": "one", "b.txt": "two", "same.txt": "same" }, 5_000)).kept,
    ).toEqual([]);
    const { kept, in: aside } = await copy({ "a.txt": "six" }, 9_000);
    expect(kept.toSorted()).toEqual(["a.txt", "b.txt"]);
    for (const name of kept) {
      expect(NodeFS.readFileSync(NodePath.join(folder, aside, name), "utf8")).toBe("own");
    }
    expect(NodeFS.readdirSync(NodePath.join(folder, "app"))).toEqual(["a.txt"]);
  }));

// witness: apps/server/src/zerops/computer/host/files.ts | (to) => !came.has(to) → () => false
it("YC-COPYMEANWHILE: A file saved on the computer while a copy is on its way stays, also one saved in the second of the last copy; breaks: a person's edit is replaced and nobody is told", () =>
  withFolder(async (folder) => {
    const own = NodePath.join(folder, "app", "a.txt");
    const copy = async (text: string, at: number, meanwhile = () => {}) => {
      const all: ReadonlyArray<FileHead> = [{ to: "a.txt", size: text.length, at, mode: 0o644 }];
      const wants = await plan(folder, "app", all);
      meanwhile();
      return receive(
        folder,
        "app",
        (async function* () {
          if (wants.length > 0) yield Buffer.concat([headLine(all[0]!), Buffer.from(text)]);
          yield headLine({ last: true, all });
        })(),
      );
    };
    await copy("one", 5_000);
    // The same length, 680 ms after the time it came with.
    NodeFS.writeFileSync(own, "two");
    NodeFS.utimesSync(own, 5.68, 5.68);
    const first = await copy("six", 9_000);
    expect(first.kept).toEqual(["a.txt"]);
    expect(NodeFS.readFileSync(NodePath.join(folder, first.in, "a.txt"), "utf8")).toBe("two");
    // As many bytes again, a quarter of a millisecond later and in the next second.
    await copy("six", 9_999.75);
    NodeFS.writeFileSync(own, "ten");
    NodeFS.utimesSync(own, 10.0001, 10.0001);
    const next = await copy("six", 9_000);
    expect(NodeFS.readFileSync(NodePath.join(folder, next.in, next.kept[0]!), "utf8")).toBe("ten");
    // Nothing to send when it was planned, and saved before the last line came.
    const stale = await copy("six", 9_000, () => NodeFS.writeFileSync(own, "the person's")).then(
      () => "replaced",
      (error: unknown) => error instanceof FilesCut,
    );
    expect([stale, NodeFS.readFileSync(own, "utf8")]).toEqual([true, "the person's"]);
    // Twice in one second: the second never takes the first one's place in Changed here.
    const again = await copy("ten", 11_000);
    NodeFS.writeFileSync(own, "more of theirs");
    const third = await copy("six", 12_000);
    expect(NodeFS.readFileSync(NodePath.join(folder, again.in, "a.txt"), "utf8")).toBe(
      "the person's",
    );
    expect(NodeFS.readFileSync(NodePath.join(folder, third.in, "a.txt"), "utf8")).toBe(
      "more of theirs",
    );
  }));

// witness: apps/server/src/zerops/computer/host/files.ts | if (error.code === "EPERM") unmade.add(to); → if (error.code === "EPERM") return true;
it("YC-LINKUNMADE: A link the computer's system refuses to make is told and tried again with the next copy, any other failure fails the copy; breaks: the Mate is told a copy is whole and the build there does not find the link", () =>
  withFolder(async (folder) => {
    const link: FileHead = { to: "current", size: 0, at: 5_000, mode: 0o777, link: "v1" };
    const copy = () =>
      receive(
        folder,
        "app",
        NodeStream.Readable.from([headLine(link), headLine({ last: true, all: [link] })]),
      );
    const made = NodeFS.promises.symlink;
    const refusing = async <A>(code: string, work: () => Promise<A>) => {
      NodeFS.promises.symlink = () => Promise.reject(Object.assign(new Error(code), { code }));
      return work().finally(() => (NodeFS.promises.symlink = made));
    };
    expect((await refusing("EPERM", copy)).unmade).toEqual(["current"]);
    expect(await plan(folder, "app", [link])).toEqual(["current"]);
    expect(await refusing("ENOSPC", copy).catch((error: Error) => error.message)).toBe("ENOSPC");
    expect((await copy()).unmade).toBeUndefined();
    expect(NodeFS.readlinkSync(NodePath.join(folder, "app", "current"))).toBe("v1");
    expect(await plan(folder, "app", [link])).toEqual([]);
  }));

// witness: apps/server/src/zerops/computer/host/files.ts | return there.digest("hex") === went; → return true;
it("YC-SHORTFILE: A file that is cut or rewritten while it is read fails the transfer; breaks: a render still being written comes back as a whole file filled up with zeros, or half old and half new", () =>
  withFolder(async (folder) => {
    const film = NodePath.join(folder, "film.mov");
    const sent = async (meanwhile: () => void) => {
      NodeFS.writeFileSync(film, Buffer.alloc(600 * 1024, 1));
      let pieces = 0;
      let whole = 0;
      const ended = await readFiles(
        (async function* () {
          for await (const bytes of filesOf(film)) {
            pieces += 1;
            yield bytes;
            // After its head and its first bytes.
            if (pieces === 2) meanwhile();
          }
        })(),
        async () => ({ write: async () => {}, end: async () => void (whole += 1) }),
      ).then(
        () => "whole",
        (error: unknown) => error instanceof FilesCut,
      );
      return [ended, whole];
    };
    expect(await sent(() => NodeFS.truncateSync(film, 300 * 1024))).toEqual([true, 0]);
    expect(
      await sent(() => {
        const file = NodeFS.openSync(film, "r+");
        NodeFS.writeSync(file, Buffer.alloc(600 * 1024, 2));
        NodeFS.closeSync(file);
        NodeFS.utimesSync(film, 7, 7);
      }),
    ).toEqual([true, 0]);
    // Written anew, and longer.
    expect(await sent(() => NodeFS.writeFileSync(film, Buffer.alloc(700 * 1024, 2)))).toEqual([
      true,
      0,
    ]);
    // A log that only grows is sent as long as it was.
    expect(await sent(() => NodeFS.appendFileSync(film, "more"))).toEqual(["whole", 1]);
  }));

// witness: apps/server/src/zerops/computer/copyName.ts | if (NodeFS.readFileSync(file, "utf8") === cwd) return name; → return name;
it("YC-COPYNAME: Two folders of one name have a copy each on the computer, always the same one; breaks: the copy of one project removes the files of another", () =>
  withFolder(async (folder) => {
    const first = copyName(folder, "/var/www/shop/app");
    const second = copyName(folder, "/var/www/admin/App");
    expect(first).toBe("app");
    expect(second).toMatch(/^App-[0-9a-f]{4}$/);
    expect(copyName(folder, "/var/www/shop/app")).toBe(first);
    expect(copyName(folder, "/var/www/admin/App")).toBe(second);
    const long = "\u6f22".repeat(80);
    expect(copyName(folder, `/var/www/${long}`)).toBe(long);
    expect(copyName(folder, "/")).toBe("");
  }));

// witness: apps/server/src/zerops/computer/host/files.ts | if (old.has(to.slice(0, at).toLowerCase())) return true; → if (at < 0) return true;
it("YC-COPYLINK: A folder that takes the place of a link comes whole; breaks: the copy says it is done and the folder is empty there", () =>
  withFolder(async (folder) => {
    const link: FileHead = { to: "current", size: 0, at: 5_000, mode: 0o777, link: "v1" };
    const inV1: FileHead = { to: "v1/index.html", size: 4, at: 5_000, mode: 0o644 };
    NodeFS.mkdirSync(NodePath.join(folder, "app", "v1"), { recursive: true });
    NodeFS.writeFileSync(NodePath.join(folder, "app", inV1.to), "page");
    NodeFS.utimesSync(NodePath.join(folder, "app", inV1.to), 5, 5);
    NodeFS.symlinkSync("v1", NodePath.join(folder, "app", "current"));
    NodeFS.mkdirSync(NodePath.join(folder, ".zerops-copies"));
    NodeFS.writeFileSync(
      NodePath.join(folder, ".zerops-copies", "app.json"),
      JSON.stringify([link, inV1]),
    );
    const inCurrent = { ...inV1, to: "current/index.html" };
    expect(await plan(folder, "app", [inV1, inCurrent])).toEqual([inCurrent.to]);
    // A Mac takes Current for current.
    const cased = { ...inV1, to: "Current/index.html" };
    expect(await plan(folder, "app", [inV1, cased])).toEqual([cased.to]);
  }));

// witness: apps/server/src/zerops/computer/client.ts | // A full disk: whoever takes the computer away must not wait for room. → throw new Error("no room");
it("YC-SHUTOUT: A computer taken away is shut out even when the Mate cannot write down why; breaks: on a full disk the Mate's next owner still runs commands on the last one's Mac", () =>
  withFolder(async (folder) => {
    const paths = computerPaths(folder);
    NodeFS.mkdirSync(paths.ended(kept.id), { recursive: true });
    NodeFS.writeFileSync(paths.record(kept.id), JSON.stringify(kept));
    expect(await forgetComputer(paths, kept.id).catch(() => "failed")).toBe(false);
    expect(NodeFS.existsSync(paths.record(kept.id))).toBe(false);
  }));

// witness: apps/server/src/zerops/computer/whole.ts | NodeFS.writeFileSync(path, bytes, { flag: "wx" }); → NodeFS.writeFileSync(path, bytes);
it("YC-PICTURE: A screenshot reports an existing JPEG and leaves it intact; breaks: asking for a PNG overwrites the JPEG beside it", () =>
  withFolder(async (folder) => {
    const path = NodePath.join(folder, "shot.jpg");
    expect(savePicture(Buffer.from("first"), NodePath.join(folder, "shot.png"))).toBe(path);
    for (const name of ["shot.png", "shot.JPEG", "shot.jpg", "shot"]) {
      const result = savePicture(Buffer.from("next"), NodePath.join(folder, name));
      expect(NodeFS.readFileSync(path, "utf8"), name).toBe("first");
      expect(result, name).toEqual({ exists: path });
    }
  }));

// witness: apps/server/src/zerops/computer/whole.ts | `${NodePath.dirname(place)}/${link}` → NodePath.resolve(NodePath.dirname(place), link)
it("YC-GETWHOLE: A file brought back changes its own place only, and only once it came whole; breaks: a cut download destroys the old file or one beside it, or a link to the current render turns into a file", () =>
  withFolder(async (folder) => {
    const at = (name: string) => NodePath.join(folder, name);
    const bring = async (name: string, whole: boolean) => {
      const file = await openWhole(at(name), 5_000, Number.POSITIVE_INFINITY);
      await file.write(Buffer.from("new"));
      await (whole ? file.end() : file.drop());
    };
    NodeFS.mkdirSync(at("renders"));
    NodeFS.symlinkSync("renders/current.png", at("latest.png"));
    NodeFS.writeFileSync(at("film.mov"), "old");
    NodeFS.writeFileSync(at("film.mov.part"), "somebody's");
    await bring("film.mov", false);
    expect(NodeFS.readFileSync(at("film.mov"), "utf8")).toBe("old");
    await bring("film.mov", true);
    await bring("latest.png", true);
    expect(NodeFS.readdirSync(folder).toSorted()).toEqual([
      "film.mov",
      "film.mov.part",
      "latest.png",
      "renders",
    ]);
    expect(NodeFS.readFileSync(at("film.mov"), "utf8")).toBe("new");
    expect(NodeFS.lstatSync(at("latest.png")).isSymbolicLink()).toBe(true);
    expect(NodeFS.readFileSync(at("renders/current.png"), "utf8")).toBe("new");
    // The folder above is the one the linked folder is in, not the one the link is in.
    NodeFS.mkdirSync(at("releases/v1"), { recursive: true });
    NodeFS.symlinkSync("releases/v1", at("active"));
    NodeFS.symlinkSync("active/../film.mov", at("last"));
    NodeFS.writeFileSync(at("film.mov"), "mine");
    await bring("last", true);
    expect(NodeFS.readFileSync(at("film.mov"), "utf8")).toBe("mine");
    expect(NodeFS.readFileSync(at("releases/film.mov"), "utf8")).toBe("new");
  }));

// witness: apps/server/src/zerops/computer/whole.ts | NodeFS.lstatSync(place, { throwIfNoEntry: false })?.ctimeMs === before?.ctimeMs → true
it("YC-GETMEANWHILE: A file saved in the Mate while the computer's is on its way stays, and both are there; breaks: an edit of the last minute is gone under a file that took a minute to come", () =>
  withFolder(async (folder) => {
    const at = (name: string) => NodePath.join(folder, name);
    const bring = async (name: string, meanwhile: () => void) => {
      const file = await openWhole(at(name), 5_000, Number.POSITIVE_INFINITY);
      await file.write(Buffer.from("computer's"));
      meanwhile();
      return NodePath.basename(await file.end());
    };
    const save = (name: string, text: string) => () => NodeFS.writeFileSync(at(name), text);
    save("a.txt", "one")();
    NodeFS.utimesSync(at("a.txt"), 5, 5);
    // As many bytes as before, in the same file.
    expect(await bring("a.txt", save("a.txt", "two"))).toBe("a (from the computer).txt");
    expect(await bring("a.txt", save("a.txt", "six"))).toBe("a (from the computer) 2.txt");
    // Given back the time it had, too.
    NodeFS.utimesSync(at("a.txt"), 5, 5);
    const quietly = () => {
      save("a.txt", "ten")();
      NodeFS.utimesSync(at("a.txt"), 5, 5);
    };
    expect(await bring("a.txt", quietly)).toBe("a (from the computer) 3.txt");
    // Nothing was there when it was asked for.
    expect(await bring("new.txt", save("new.txt", "mine"))).toBe("new (from the computer).txt");
    expect(await bring("new.txt", () => {})).toBe("new.txt");
    expect(
      NodeFS.readdirSync(folder)
        .toSorted()
        .map((name) => [name, NodeFS.readFileSync(at(name), "utf8")]),
    ).toEqual([
      ["a (from the computer) 2.txt", "computer's"],
      ["a (from the computer) 3.txt", "computer's"],
      ["a (from the computer).txt", "computer's"],
      ["a.txt", "ten"],
      ["new (from the computer).txt", "computer's"],
      ["new.txt", "computer's"],
    ]);
    expect(putWhereFree(at("new.txt"), at("a.txt"))).toBe(false);
    // Saved while the folder's other files came, before this one began.
    const later = await openWhole(at("a.txt"), 5_000, NodeFS.statSync(at("a.txt")).ctimeMs);
    expect(NodePath.basename(await later.end())).toBe("a (from the computer) 4.txt");
  }));

// witness: apps/server/src/zerops/computer/wire.ts | read += size; → read += size - PIECE_HEADER;
it("YC-RESUME: A run's output read on after a dropped connection starts right after the last whole piece; breaks: a line of a long render is printed twice, or lost, when the VPN drops", () => {
  const all = Buffer.concat(["one", "two", "three"].map((text) => piece(OUT, Buffer.from(text))));
  const reader = makePieceReader();
  const first = reader.push(all.subarray(0, 12));
  reader.restart();
  const rest = reader.push(all.subarray(reader.read));
  expect([...first, ...rest].map(({ bytes }) => bytes.toString())).toEqual(["one", "two", "three"]);
});

// witness: apps/server/src/zerops/computer/wire.ts | at += PIECE_HEADER + header.readUInt32BE(1); → at += PIECE_HEADER;
it("YC-REPASTE: A run counts as ended only once its last piece says so; breaks: the line pasted again stops the render that is still going", () => {
  const said = piece(OUT, Buffer.from('frame 12 {"code":0}'));
  const end = piece(END, Buffer.from('{"code":0}'));
  const ended = (bytes: Buffer) => hasEnd((at, length) => bytes.subarray(at, at + length));
  expect(ended(said)).toBe(false);
  expect(ended(Buffer.alloc(0))).toBe(false);
  // A program that prints what reads as an end.
  expect(ended(piece(OUT, end))).toBe(false);
  expect(ended(Buffer.concat([said, end]))).toBe(true);
});

// witness: apps/server/src/zerops/computer/record.ts | | sh -s -- ${ → | sh -s ${
it("YC-LINE: The line connects a project whose id starts with a dash; breaks: the shell takes the id for an option and the paste ends in an error", () => {
  const { mac, windows } = connectLines("-abc", "zcp2");
  expect(mac).toMatch(/ \| sh -s -- -abc zcp2$/);
  expect(windows).toMatch(/^\$MateLine = '-abc', 'zcp2'; irm /);
});

// witness: apps/server/src/zerops/computer/wire.ts | throw new FilesCut(why); → return last!;
it("YC-CUT: Files that stop coming before their last line are not taken for all of them; breaks: half a folder of renders is brought back and called done", async () => {
  const head: FileHead = { to: "a.txt", size: 1, at: 0, mode: 0o644 };
  const got: string[] = [];
  const read = (...sent: ReadonlyArray<Buffer>) =>
    readFiles(
      (async function* () {
        yield* sent;
      })(),
      async ({ to }) => ({ write: async () => {}, end: async () => void got.push(to) }),
    );
  const cut = await read(headLine(head), Buffer.from("x")).then(
    () => "all of them",
    (error: unknown) => error instanceof FilesCut,
  );
  expect(cut).toBe(true);
  await read(headLine(head), Buffer.from("x"), headLine({ last: true }));
  expect(got).toEqual(["a.txt", "a.txt"]);
  // The answer goes on the same stream: left before its end, it would close under it.
  let over = false;
  await readFiles(
    (async function* () {
      yield headLine({ last: true });
      over = true;
    })(),
    () => Promise.reject(new Error("no file was sent")),
  );
  expect(over).toBe(true);
});

// witness: apps/server/src/zerops/computer/host/files.ts | !sameTime(mine.at, file.at) → Math.floor(mine.at / 1000) !== Math.floor(file.at / 1000)
it("YC-WANTED: A copy sends the files that differ and no others; breaks: a changed file stays old on the computer, or every copy sends everything", () => {
  const sent: ReadonlyArray<FileHead> = [
    { to: "same", size: 3, at: 5_000, mode: 0o644 },
    { to: "longer", size: 4, at: 5_000, mode: 0o644 },
    // Edited in the very second of the last copy, to as many bytes.
    { to: "newer", size: 3, at: 5_680, mode: 0o644 },
    { to: "new", size: 3, at: 5_000, mode: 0o644 },
    { to: "link", size: 0, at: 5_000, mode: 0o777, link: "same" },
    { to: "moved-link", size: 0, at: 5_000, mode: 0o777, link: "same" },
  ];
  const here = new Map<string, { size: number; at: number; link?: string }>([
    // A disk gives a time back with a little less than it was told.
    ["same", { size: 3, at: 4_999.9998 }],
    ["longer", { size: 3, at: 5_000 }],
    ["newer", { size: 3, at: 5_000 }],
    ["link", { size: 4, at: 1, link: "same" }],
    ["moved-link", { size: 4, at: 1, link: "other" }],
  ]);
  expect(wanted(sent, (to) => here.get(to))).toEqual(["longer", "newer", "new", "moved-link"]);
});

// witness: apps/server/src/zerops/computer/host/files.ts | if (count >= MADE_PER_FOLDER) continue; → if (count < 0) continue;
it("YC-MADE: A film's thousands of frames do not hide the other things made; breaks: Made here shows eight frames of one film and not the film", () => {
  const frames = Array.from({ length: 50 }, (_, index) => ({
    path: `takes/1/${index}.jpg`,
    name: `${index}.jpg`,
    kind: "picture" as const,
    at: 1_000 + index,
    size: 1,
  }));
  const film = {
    path: "takes/play.mp4",
    name: "play.mp4",
    kind: "video" as const,
    at: 900,
    size: 1,
  };
  expect(newestMade([...frames, film]).map(({ name }) => name)).toEqual([
    "49.jpg",
    "48.jpg",
    "play.mp4",
  ]);
});

// witness: apps/server/src/zerops/computer/host/apps.ts | now - lastDrive > idle + 2; → now - lastDrive > -1;
it("YC-WORKING: The Mate's own last click never makes the Mac look used by its person; breaks: the Mate waits a minute after each of its own clicks", () => {
  expect(personWorking(5, 1_000, 995)).toBe(false);
  expect(personWorking(5, 1_000, 900)).toBe(true);
  expect(personWorking(90, 1_000, 0)).toBe(false);
  expect(personWorking(undefined, 1_000, 0)).toBe(false);
});

// witness: apps/server/src/zerops/computer/host/confine.ts | return { file: place.own, → return { file: "/usr/bin/env",
it("YC-OWN: What the Mate runs on a Mac starts without the permissions its person gave the connector; breaks: with apps off, a command still photographs the whole screen", () => {
  const place = {
    system: "mac" as const,
    home: "/Users/eva",
    workspace: "/Users/eva/ZeropsMate/shop",
    temp: "/private/tmp/zerops-mate-1",
    reads: [],
    own: "/Users/eva/tools/own",
    hidden: [],
  };
  const command = { file: "/bin/bash", args: ["-c", "make"] };
  const held = confine(place, command, true);
  expect(held.file).toBe(place.own);
  expect(held.args.slice(0, 2)).toEqual(["/usr/bin/sandbox-exec", "-p"]);
  expect(held.args.slice(-3)).toEqual(["/bin/bash", "-c", "make"]);
  expect(confine(place, command, false).file).toBe(place.own);
});

// witness: apps/server/src/zerops/computer/host/confine.ts | "(allow signal (target same-sandbox))", → "(allow signal)",
it("YC-OWNSIGNALS: What the Mate runs on a Mac signals only what it started; breaks: a command ends or takes over the connector, which has the person's permissions", () => {
  const profile = macProfile({
    system: "mac",
    home: "/Users/eva",
    workspace: "/Users/eva/ZeropsMate/shop",
    temp: "/private/tmp/zerops-mate-1",
    reads: [],
    own: "/Users/eva/tools/own",
    hidden: [],
  });
  // The last rule that matches decides.
  expect(profile.split("\n").filter((rule) => rule.includes("signal"))).toEqual([
    "(deny signal)",
    "(allow signal (target same-sandbox))",
  ]);
});

// witness: apps/server/src/zerops/computer/host/apps.ts | uses the apps did not start."); → uses the apps did not start."); return say("off");
it("YC-NOTSTARTED: Apps that do not start on an allowed Mac are off until the person turns them on; breaks: the page says the Mac asks first, and the next start turns them on without asking", () =>
  withFolder(async (root) => {
    NodeFS.mkdirSync(toolsIn(root), { recursive: true });
    NodeFS.writeFileSync(
      NodePath.join(toolsIn(root), "permissions"),
      "#!/bin/sh\necho 'control yes'\necho 'screen yes'\n",
      { mode: 0o755 },
    );
    const answers: boolean[] = [];
    await new Promise<void>((resolve) => {
      const apps = makeApps({
        root,
        workspace: root,
        // What uses the apps is not there, so it cannot start.
        path: "/usr/bin:/bin",
        listedAs: "Zerops Mate Connector",
        version: "26.0",
        allowed: true,
        screen: { take: async () => true, done: () => {}, driven: () => 0 },
        goAhead: makeGoAhead(),
        closed: () => undefined,
        keep: (allowed) => answers.push(allowed) > 0,
        changed: () => {
          if (apps.state().apps === "off") resolve();
        },
        granted: () => {},
      });
    });
    expect(answers).toEqual([false]);
  }));

// witness: apps/server/src/zerops/computer/host/runs.ts | if (bundle !== undefined) return bundle; → if (bundle === "") return bundle;
it("YC-LABEL: A run the Mate gave no name shows the program a person would name; breaks: the tab says bash, env or a path while Blender renders", () => {
  const cases = [
    ["blender -b lamp.blend -a", "Blender"],
    [
      "'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' --headless=new",
      "Google Chrome",
    ],
    ["cd out && FRAMES=3 node ../take.cjs --fast", "node take.cjs"],
    ["sudo nice", "nice"],
  ] as const;
  for (const [line, name] of cases) {
    expect(labelOf(line)).toBe(name);
  }
});

const connect = { mac: "m", windows: "w", linux: "l" };

// witness: apps/server/src/zerops/ZeropsComputers.ts | ${heard.why ?? → ${
it("YC-HANDSWHY: A go-ahead the computer refused hands on the computer's own reason; breaks: the loan is over and the Mate asks the person for clicks instead of the computer", () => {
  expect(goAheadWords({ held: false, why: OVER_WORDS }, "Studio").text).toBe(
    `Not taken on Studio: ${OVER_WORDS}`,
  );
  expect(goAheadWords({ held: false }, "Studio").text).toContain("Ask them again");
});

// witness: apps/server/src/zerops/computer/record.ts | unreadable: files.includes("unreadable"), → unreadable: false,
it("YC-UNREADABLE: A computer whose record cannot be read is never left out unsaid; breaks: the tab tells a person to connect the computer they have connected", () => {
  const some = keptComputers(["unreadable", undefined, kept]);
  expect(computersState(some, new Map(), connect)).toMatchObject({
    computers: [{ id: kept.id, presence: "asking" }],
    unreadable: true,
  });
  expect(computersState(keptComputers([]), new Map(), connect)).toMatchObject({
    computers: [],
    unreadable: false,
  });
});

// witness: apps/server/src/zerops/computer/record.ts | if (one !== undefined && another === undefined) return one; → if (one !== undefined) return one;
it("YC-CHOSEN: With several computers a command runs only on the one it names; breaks: a command meant for the Windows PC runs on the Mac", () => {
  const pc: ComputerRecord = { id: "fedcba9876543210", computer: { ...computer, name: "Desk" } };
  const twin: ComputerRecord = { ...kept, id: "aaaaaaaaaaaaaaaa" };
  const cases = [
    [[kept], undefined, kept.id],
    [[kept, pc], "desk", pc.id],
    [[kept, twin], twin.id, twin.id],
    [[], undefined, 69],
    [[kept, pc], undefined, 64],
    // One that is nobody's makes no question of which is meant, and is still reached by its name.
    [[{ ...kept, person: "one" }, pc], undefined, kept.id],
    [[{ ...kept, person: "one" }, pc], "Desk", pc.id],
    [
      [
        { ...kept, person: "one" },
        { ...pc, person: "one" },
      ],
      undefined,
      64,
    ],
    [[kept, twin], "Studio", 64],
    [[kept], "Desk", 64],
  ] as const;
  for (const [all, on, answer] of cases) {
    const chosen = chooseComputer(all, on);
    expect("refused" in chosen ? chosen.exitCode : chosen.id).toBe(answer);
  }
});

// witness: apps/server/src/zerops/ZeropsComputers.ts | x: Math.round(bounds.x + (pixel.x * bounds.width) / (width || bounds.width || 1)), → x: Math.round(bounds.x + pixel.x),
it("YC-POINT: A click on the picture of a window lands on the same spot of the window; breaks: every click on a Retina Mac lands twice as far from the corner", () => {
  const frame = { width: 800, height: 600, bounds: { x: 100, y: 50, width: 400, height: 300 } };
  expect(screenPoint(frame, { x: 400, y: 300 })).toEqual({ x: 300, y: 200 });
});

// witness: apps/server/src/zerops/computer/record.ts | askToAllow(listedName(computer.listedAs), computer.missing) → askToAllow("Zerops Mate Connector", computer.missing)
it("YC-LISTED: The Mate names the entry the Mac's own settings show; breaks: a person whose Mac still lists node is sent to look for an app that is not there", () => {
  const blocked = { ...computer, apps: "blocked" as const, missing: ["Accessibility"] };
  expect(reported({ id: "mac", computer: blocked }, true).allow).toContain(
    'turn on node (the Zerops Mate Connector) under "Accessibility".',
  );
  expect(
    reported({ id: "mac", computer: { ...blocked, listedAs: "Zerops Mate Connector" } }, true)
      .allow,
  ).toContain('turn on Zerops Mate Connector under "Accessibility".');
});

// witness: apps/server/src/zerops/computer/record.ts | asking: computer.settingUp → asking: false
it("YC-READY: A Mac still getting ready after the person allowed it says that; breaks: the person is sent to a question that no longer stands on their Mac", () => {
  const asking = reported({ id: "mac", computer: { ...computer, apps: "asking" } }, true);
  expect(describeComputer(asking)).toContain("is being asked");
  expect(describeComputer({ ...asking, settingUp: true })).toContain("still gets ready");
});

// witness: apps/server/src/zerops/computer/host/apps.ts | return major === 27 && minor < 3 → return major >= 27
it("YC-MACLIST: A permission is named by the list this Mac's settings have; breaks: a person is sent to a list their macOS does not show", () => {
  expect(
    ["14.7", "26.1", "27.2", "27.3.1", "28.0"].map((version) => listOf("control", version)),
  ).toEqual([
    "Accessibility",
    "Accessibility",
    "Device Control and Data Access",
    "System & App Protection Override",
    "System & App Protection Override",
  ]);
  expect(["14.7", "15.0"].map((version) => listOf("screen", version))).toEqual([
    "Screen Recording",
    "Screen & System Audio Recording",
  ]);
  expect(withheldIn("control yes\nscreen no\n")).toEqual(["screen"]);
  expect(withheldIn("")).toEqual(["control", "screen"]);
});

// witness: apps/server/src/zerops/computer/host/screen.ts | (running > 0 || now() - last < BETWEEN_COMMANDS_MS) → running > 0
it("YC-SCREEN: One Mate at a time uses a computer's screen, and keeps it while it thinks about its next step; breaks: two Mates click into each other's work on a person's computer", () => {
  let now = 0;
  const screen = makeScreen(() => now);
  expect(screen.take("A")).toBe(true);
  now = 200_000;
  expect(screen.take("B")).toBe(false);
  screen.done("A", true);
  now += 59_000;
  expect(screen.take("B")).toBe(false);
  expect(screen.take("A")).toBe(true);
  screen.done("A", false);
  now += 60_000;
  expect(screen.take("B")).toBe(true);
  // Its program ended in the middle: the screen is free at once.
  screen.gone("B");
  expect(screen.take("A")).toBe(true);
});

// witness: apps/server/src/zerops/ZeropsComputers.ts | const on = act.on ?? (seen && { → const on = (seen && {
it("YC-PRESSEDON: Words typed for one window name that window however late they come; breaks: another window is there by then and gets them, or the last word typed before the tab closed is lost", () => {
  const bounds = { x: 0, y: 0, width: 10, height: 10 };
  const on = { app: "Mail", bounds: { ...bounds, x: 40 } };
  const frame = {
    type: "frame" as const,
    computer: kept.id,
    mimeType: "image/jpeg",
    data: "",
    width: 10,
    height: 10,
    bounds,
  };
  const seen = { app: "Notes", frame };
  expect(pressOf({ kind: "text", text: "a", on }, seen)).toEqual({ ...on, text: "a" });
  expect(pressOf({ kind: "click", x: 5, y: 5, on }, seen)).toEqual({ ...on, at: { x: 45, y: 5 } });
  // The tab closed right after, and its picture with it.
  expect(pressOf({ kind: "text", text: "a", on }, undefined)).toEqual({ ...on, text: "a" });
  expect(pressOf({ kind: "click", x: 5, y: 5, on }, undefined)).toBeUndefined();
  // A page from before presses named their window.
  expect(pressOf({ kind: "text", text: "a" }, seen)).toEqual({ app: "Notes", bounds, text: "a" });
});

// witness: apps/server/src/zerops/computer/host/stop.ts | let held = stoppedIn(root); → let held: number | undefined = undefined;
it("YC-STOPHOLDS: A Stop holds over a restart and the line pasted again until the person ends that very one; breaks: the Mate works again on a computer its person stopped it on", () =>
  withFolder(async (root) => {
    const settings = {
      project: "P1",
      host: "zcp",
      id: kept.id,
      claim: false,
      workspace: root,
      path: "/bin",
      apps: true,
    };
    writeSettings(root, settings);
    const first = makeStop(root);
    const before = first.admit();
    expect(before()).toBe(true);
    expect(first.press()).toBe(true);
    const seen = first.held()!;
    writeSettings(root, settings);
    const next = makeStop(root);
    expect(next.held()).toBe(seen);
    expect(next.admit()()).toBe(false);
    expect(next.press()).toBe(true);
    // The page still shows the first one.
    expect(next.goOn(seen)).toContain("stopped again");
    expect(next.goOn(next.held()!)).toBeUndefined();
    expect(next.admit()()).toBe(true);
    expect(makeStop(root).held()).toBeUndefined();
    // Asked for before the Stop: that never comes after it.
    first.goOn(seen);
    expect([first.admit()(), before()]).toEqual([true, false]);
  }));

// witness: apps/server/src/zerops/computer/host/stop.ts | const at = held === undefined && (loan?.open() ?? true) ? presses : undefined; → const at = presses;
it("YC-STOPEARLY: What was asked for while the person's Stop held never acts, also once they let the Mate go on; breaks: a refused run starts by itself later", () =>
  withFolder(async (root) => {
    const stop = makeStop(root);
    stop.press();
    const asked = stop.admit();
    stop.goOn(stop.held()!);
    expect([asked(), stop.admit()()]).toEqual([false, true]);
  }));

// witness: apps/server/src/zerops/computer/host/stop.ts | const state = begun && !door?.cuts() ? undefined : door?.why()?.state; → const state = door?.why()?.state;
it("YC-BEGUNGOESON: While the computer only checks who came in, what the Mate began goes on and nothing new begins; a closing ends both; breaks: each look at who came in tears a click in the middle of an app", () =>
  withFolder(async (root) => {
    let state: "judging" | "closed" = "judging";
    const door = { cuts: () => state === "closed", open: () => false, why: () => ({ state }) };
    const stop = makeStop(root, undefined, undefined, door as never);
    expect([stop.why(), stop.why(true)]).toEqual([CHECKING_WORDS, undefined]);
    state = "closed";
    expect([stop.why(), stop.why(true)]).toEqual([DOOR_WORDS, DOOR_WORDS]);
  }));

// witness: apps/server/src/zerops/computer/host/stop.ts | for (const one of which) one.close → for (const one of [] as Lent[]) one.close
it("YC-STOPCUTS: Stop cuts a picture the Mate still waits for and files on their way; breaks: the Mate gets a picture of a window the person opened after Stop", () =>
  withFolder(async (root) => {
    const cut: string[] = [];
    const answer = (name: string) =>
      Object.assign(new NodeEvents.EventEmitter(), {
        close: (code: number) => cut.push(`${name} ${code}`),
      });
    const stop = makeStop(root);
    const [over, waiting] = [answer("over"), answer("waiting")];
    stop.lend(over);
    stop.lend(waiting);
    over.emit("close");
    stop.press();
    expect(cut).toEqual(["waiting 2"]);
  }));

// witness: apps/server/src/zerops/computer/host/files.ts | if (gone()) throw → if (false) throw
it("YC-COPYSTOPPED: A copy that came whole and waited when the person stopped it replaces nothing; breaks: files change on the computer after Stop", () =>
  withFolder(async (folder) => {
    const all = [{ to: "a.txt", size: 1, at: 5_000, mode: 0o644 }];
    const files = async function* () {
      yield headLine(all[0]!);
      yield Buffer.from("a");
      yield headLine({ last: true, all });
    };
    const answered = await receive(folder, "app", files(), () => true).catch(String);
    expect(String(answered)).toContain("nothing was");
    expect(NodeFS.existsSync(NodePath.join(folder, "app", "a.txt"))).toBe(false);
  }));

// witness: apps/server/src/zerops/computer/host/files.ts | if (cut) throw new FilesCut( → if (false) throw new FilesCut(
it("YC-COPYHALTED: A copy the person stops in the middle finishes the file it is at and touches no other, and the next copy knows which came; breaks: files go on changing after Stop, or the next copy takes the Mate's own files for the person's", () =>
  withFolder(async (folder) => {
    const text = (name: string) => {
      const path = NodePath.join(folder, "app", name);
      return NodeFS.existsSync(path) ? NodeFS.readFileSync(path, "utf8") : undefined;
    };
    const files = async function* (contents: Record<string, string>, at: number) {
      const all = Object.entries(contents).map(([to, { length: size }]) => ({
        to,
        size,
        at,
        mode: 0o644,
      }));
      for (const head of all) {
        yield headLine(head);
        yield Buffer.from(contents[head.to]!);
      }
      yield headLine({ last: true, all });
    };
    await receive(
      folder,
      "app",
      files({ "b.txt": "old b", "c.txt": "old c", "d.txt": "old d" }, 5_000),
    );
    const next = { "a.txt": "new", "b.txt": "new b", "c.txt": "new c" };
    const stopped = () => text("b.txt") === "new b";
    const answered = await receive(folder, "app", files(next, 9_000), stopped).catch(String);
    expect(String(answered)).toContain("only a part");
    const names = ["a.txt", "b.txt", "c.txt", "d.txt"];
    expect(names.map(text)).toEqual(["new", "new b", "old c", undefined]);
    expect((await receive(folder, "app", files(next, 9_000))).kept).toEqual([]);
    expect(names.map(text)).toEqual(["new", "new b", "new c", undefined]);
    // Stopped while the disk still got the next file's place ready.
    const deeper = files({ ...next, "deep/e.txt": "new" }, 9_000);
    const meanwhile = () => NodeFS.existsSync(NodePath.join(folder, "app/deep"));
    expect(String(await receive(folder, "app", deeper, meanwhile).catch(String))).toContain("part");
    expect(text("deep/e.txt")).toBeUndefined();
  }));

// witness: apps/server/src/zerops/computer/client.ts | state.program !== newest && state.runs.length > 0 → state.program !== newest && state.runs.length > 1
it("YC-UPDATEWAITS: A computer whose work keeps a newer connector waiting says so; breaks: a server left on there for days holds every update and nobody knows why", () => {
  const state = { computer, runs: [], made: [], inUse: false, program: "old" };
  const busy = { ...state, runs: [{ id: "1", label: "npm run dev", startedAt: 0 }] };
  expect(updateWaits(busy, "new")).toBe(true);
  expect(updateWaits(state, "new")).toBe(false);
  expect(updateWaits(busy, "old")).toBe(false);
  expect(updateWaits({ ...state, appWaits: true }, "old")).toBe(true);
});

// witness: apps/server/src/zerops/computer/host/macTools.ts | return status === 0 → return true
it("YC-TOOLSPLACED: A connector whose tools did not get in place does not say they are there; breaks: the page promises that Stop Sharing turns apps off, and the older program there starts the picture again", () => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "computer-"));
  const packed = NodeFS.readFileSync(NodePath.join(import.meta.dirname, "connector/tools.tgz"));
  expect(placeTools(root, packed.subarray(0, 4_000).toString("base64"))).toBe(false);
  expect(placeTools(root, packed.toString("base64"))).toBe(true);
});

// witness: apps/server/src/zerops/computer/host/macTools.ts | NodePath.join(toolsIn(root), "own") → NodePath.join(toolsIn(root), "own.old")
it("YC-RETIREDHELPER: The connector removes only the retired helper after a successful update; breaks: the old executable stays beside its replacement", () =>
  withFolder(async (root) => {
    const packed = await NodeFS.promises.readFile(
      NodePath.join(import.meta.dirname, "connector/tools.tgz"),
    );
    const tools = toolsIn(root);
    NodeFS.mkdirSync(tools, { recursive: true });
    const retired = NodePath.join(tools, "own");
    const other = NodePath.join(tools, "own.txt");
    NodeFS.writeFileSync(retired, "old");
    NodeFS.writeFileSync(other, "keep");
    for (const [archive, remains] of [
      [packed.subarray(0, 4_000), true],
      [packed, false],
    ] as const) {
      placeTools(root, archive.toString("base64"));
      expect(NodeFS.existsSync(retired)).toBe(remains);
      expect(NodeFS.readFileSync(other, "utf8")).toBe("keep");
    }
  }));

// witness: apps/server/src/zerops/computer/host/macApp.ts | /^(?:# )?designated → /^designated
it("YC-KNOWNAPP: What macOS knows an app by is read for a signed one and for one from before; breaks: an update takes back a permission it could keep, or leaves a dead entry in the Mac's lists", () => {
  const ours = `identifier "io.zerops.mate.connector" and certificate leaf = H"e9"`;
  expect(ruleIn(`designated => ${ours}\n`)).toBe(ours);
  expect(ruleIn(`# designated => cdhash H"3a"\n`)).toBe(`cdhash H"3a"`);
  expect(ruleIn("")).toBeUndefined();
});

// witness: apps/server/src/zerops/computer/wire.ts | !asked.headersSent && !asked.closed → !asked.headersSent && !asked.destroyed
it("YC-CUTPASSED: A copy cut on the computer is cut for whoever asked, and the link to the computer stays; breaks: Stop in the middle of a copy reads as a computer that went away", () => {
  const passed = Object.assign(new NodeStream.PassThrough(), { close: () => {} });
  let cut = 0;
  // As Node's own: closed is not destroyed yet, and answering a closed one throws.
  const asked = Object.assign(new NodeStream.PassThrough(), {
    headersSent: false,
    respond: () => {
      if (cut > 0) throw new Error("The stream has been destroyed");
    },
    close: (code: number) => {
      cut = code;
    },
  });
  Object.defineProperty(asked, "closed", { get: () => cut > 0 });
  const session = { destroyed: false, closed: false, request: () => passed };
  forward(session as never, asked as never, {});
  passed.emit("error", new Error("reset"));
  expect(() => passed.emit("close")).not.toThrow();
  expect(cut).toBe(2);
});

// witness: apps/server/src/zerops/computer/client.ts | return typeof why === "string" ? why : body → return body
it("YC-SAIDWHY: The Mate reads why the computer refused as a plain sentence; breaks: Stop answers it in quotes and escapes, like a fault", () => {
  expect(saidWhy('"Stopped. \\"Go on\\" is in Your computers."')).toBe(
    'Stopped. "Go on" is in Your computers.',
  );
  expect(saidWhy("The computer is not here now.")).toBe("The computer is not here now.");
});

// witness: apps/server/src/zerops/computer/record.ts | on.length >= SHORT_ID && id.startsWith(on) → id === on
it("YC-SAMENAME: Of two computers with one name each is named by the start of its id; breaks: a command cannot say which Mac it is for, or runs on the wrong one", () => {
  const records = ["aaaa1111", "aaaa2222"].map((id) => ({ id, computer }));
  const refused = chooseComputer(records, computer.name);
  expect("refused" in refused && refused.refused).toContain("--on aaaa1 for");
  expect(chooseComputer(records, "aaaa2")).toBe(records[1]);
  expect("refused" in chooseComputer(records, "aaaa")).toBe(true);
  expect("refused" in chooseComputer(records, "aa")).toBe(true);
});

// witness: apps/server/src/zerops/computer/record.ts | .replaceAll(/[‘’]/gu, "'") →
it("YC-APOSTROPHE: A computer macOS named with a curved apostrophe is meant by its name with a straight one; breaks: the Mate is told there is no such computer, with that very name beside it", () => {
  const record = { id: "aaaa1111", computer: { ...computer, name: "Ada’s Mac" } };
  expect(chooseComputer([record], "Ada's Mac")).toBe(record);
});

// witness: apps/server/src/zerops/computer/record.ts | elapsed < 0 ? "duration unknown" : →
it("YC-RUNTIME: A run that starts ahead of the local clock has an unknown duration; breaks: the agent reads a negative running time", () => {
  for (const [startedAt, duration] of [
    [7_000, "duration unknown"],
    [5_001, "duration unknown"],
    [5_000, "0 s"],
    [3_500, "2 s"],
  ] as const) {
    expect(renderComputerRun({ id: "1", label: "build", startedAt }, 5_000)).toBe(
      `1  build  ${duration}`,
    );
  }
});

// witness: packages/shared/src/computerNames.ts | !names.includes(start.toLowerCase()) && → true &&
it("YC-NAMEDALIKE: What the Mate is told to name a computer by means that very one, and status shows it; breaks: a computer named like the start of another's id is forgotten instead of it", () => {
  const records = [
    { id: "a81f20c4", computer },
    { id: "5d03e7b9", computer },
    { id: "77aa0011", computer: { ...computer, name: "A81F" } },
  ];
  const { text } = renderComputerStatus({
    connect,
    computers: records.map((record) => reported(record, true)),
  });
  const told = [...text.matchAll(/--on ([0-9a-f]+)\)/g)].map(([, on]) => on!);
  expect(told).toEqual(["a81f2", "5d03"]);
  expect(told.map((on) => chooseComputer(records, on))).toEqual(records.slice(0, 2));
});

// witness: apps/server/src/zerops/computer/record.ts | if (computer.stopped !== undefined) { → if (false) {
it("YC-TOLD: The Mate is told that the person stopped it on a computer; breaks: it tries again and again and calls it a fault", () => {
  const { text } = renderComputerStatus({
    connect,
    computers: [reported({ id: "mac", computer: { ...computer, stopped: 5 } }, true)],
  });
  expect(text).toContain("the person stopped you there");
});

// witness: apps/server/src/zerops/computer/record.ts | if (computer.loan?.over !== undefined) { → if (false) {
it("YC-TOLDOVER: The Mate is told that a loan is over, that nothing was ended by it and where it is lent again; breaks: it calls the computer broken, or says its work there was lost", () => {
  const over = { ...computer, loan: { kind: "work", at: 1, until: 9, over: 5 } };
  const { text } = renderComputerStatus({
    connect,
    computers: [reported({ id: "mac", computer: over }, true)],
  });
  expect(text).toContain("lent it to you for a time and that is over");
  expect(text).toContain("goes on");
  // It is this Mate's still: zcp reads the end from the member, where one that nobody knows is 0.
  for (const at of [5, 0]) {
    const ended = reported(
      { id: "mac", computer: { ...over, loan: { ...over.loan, over: at } } },
      true,
    );
    const { computers } = JSON.parse(JSON.stringify({ computers: [ended] }));
    expect([computers[0].here, computers[0].loan.over]).toEqual([true, at]);
    expect(renderComputerStatus({ connect, computers: [ended] }).exitCode).toBe(0);
  }
  expect(reported({ id: "mac", computer }, true).loan?.over).toBeUndefined();
});

// witness: apps/server/src/zerops/computer/host/beside.ts | priority <= BACKGROUND_PRIORITY !== background → priority > BACKGROUND_PRIORITY
it("YC-BESIDE: What the Mate runs moves behind the person's work and back, and nothing else does; breaks: a render slows the Mac its person works on, or their own program is held back", () => {
  const ps = " 10 10 31\n 11 10  4\n 12 12 31\n";
  expect(misplaced(ps, new Set([10]), true)).toEqual([10]);
  expect(misplaced(ps, new Set([10]), false)).toEqual([11]);
});

// witness: apps/server/src/zerops/ZeropsComputers.ts | (stops.get(computer) ?? 0) === before ? acted → true ? acted
it.effect(
  "YC-STOPFIRST: Stop waits behind no click, and a click that still waited is never made after it; breaks: Stop comes a minute late, or words are typed on a stopped computer",
  () =>
    Effect.gen(function* () {
      const done: string[] = [];
      const release = yield* Deferred.make<void>();
      const service = yield* make({
        connect: connectLines("P1", "zcp"),
        readKept: Effect.succeed({ computers: [kept], unreadable: false }),
        noteKey: () => Effect.void,
        entry: {
          shown: Effect.undefined,
          changes: Stream.empty,
          letIn: () => Effect.undefined,
          refuse: () => Effect.undefined,
        },
        watch: Effect.succeed({ next: Effect.never }),
        openLink: () => Effect.succeed(undefined),
        act: (_id, act) =>
          Effect.gen(function* () {
            done.push(act.kind === "text" ? act.text : act.kind);
            if (act.kind === "text") yield* Deferred.await(release);
            return undefined;
          }),
        picture: () => Effect.succeed({}),
        tellHands: () => Effect.succeed("away"),
      });
      const act = (one: ZeropsComputerAct) =>
        service.act({ computer: kept.id, act: one, readsAnswer: true });
      const first = yield* Effect.forkChild(act({ kind: "text", text: "a" }));
      yield* Effect.yieldNow;
      const second = yield* Effect.forkChild(act({ kind: "text", text: "b" }));
      yield* Effect.yieldNow;
      yield* act({ kind: "stop-all" });
      yield* Deferred.succeed(release, undefined);
      yield* Fiber.join(first);
      expect((yield* Fiber.join(second))?.drop).toBe(true);
      expect(done).toEqual(["a", "stop-all"]);
    }),
);

// witness: apps/server/src/zerops/computer/host/window.ts | if (rest.length < end) break; → if (rest.length < 0) break;
it("YC-NAMED: Each picture reaches the page whole, and a press knows the window it was of; breaks: half a picture stands there, or words typed on one document go into another", () => {
  const frame = (picture: string, window: number) =>
    Buffer.from(
      `${JSON.stringify({ type: "frame", size: picture.length, bounds: { x: 1, window } })}\n${picture}`,
    );
  const seen: Array<number | undefined> = [];
  const whole = makeWhole(({ bounds }) => seen.push(bounds?.window));
  const first = frame("letter", 7);
  expect(whole(first.subarray(0, first.length - 2)).length).toBe(0);
  expect(seen).toEqual([]);
  const next = frame("budget", 8);
  const both = whole(Buffer.concat([first.subarray(first.length - 2), next]));
  expect(both.equals(Buffer.concat([first, next]))).toBe(true);
  expect(seen).toEqual([7, 8]);
});

// witness: apps/server/src/zerops/computer/host/window.ts | child.on("exit", (code) → child.on("close", (code)
it("YC-UNSHARED: Stop Sharing on the Mac is heard while the picture still waits on a slow link; breaks: the Mate goes on in the person's apps after they pressed it", () =>
  withFolder(async (folder) => {
    const streamer = NodePath.join(folder, "streamer");
    // What it leaves holds the pipe open, as a write nobody reads does.
    NodeFS.writeFileSync(streamer, '#!/bin/sh\nsleep 3 &\necho $! > "$0.pid"\nexit 76\n', {
      mode: 0o755,
    });
    const link = new NodeStream.PassThrough();
    expect(await throughStreamer(streamer, "Mail", false, link, () => {})).toBe("unshared");
    // Heard before the pipe closed: what holds it is there to be ended.
    const holds = Number(NodeFS.readFileSync(`${streamer}.pid`, "utf8"));
    expect(() => process.kill(holds)).not.toThrow();
  }));

// witness: apps/server/src/zerops/computer/host/apps.ts | if (app !== press.app || window === undefined) { → if (window === undefined) {
it("YC-PRESS: A press goes into the window its picture showed or nowhere; breaks: a click on the picture of a closed window presses whatever stands there now", () => {
  const bounds = { x: 10, y: 20, width: 400, height: 300 };
  const press = { app: "Mail", bounds };
  const window = { bounds, number: 7 };
  const moved = { ...window, bounds: { ...bounds, x: 60 } };
  expect(pressRefused(press, "Mail", window, 7)).toBeUndefined();
  expect(pressRefused(press, "Mail", undefined, 7)?.includes("closed")).toBe(true);
  expect(pressRefused(press, "Notes", window, 7)?.includes("closed")).toBe(true);
  expect(pressRefused(press, undefined, window, 7)?.includes("closed")).toBe(true);
  expect(pressRefused(press, "Mail", moved, 7)?.includes("changed")).toBe(true);
  // Another window of the app in the very same place.
  expect(pressRefused(press, "Mail", { ...window, number: 8 }, 7)?.includes("changed")).toBe(true);
  // The picture is of the other one by the time words typed on the first arrive.
  const typed = { app: "Mail", bounds: { ...bounds, window: 7 } };
  expect(pressRefused(typed, "Mail", { ...window, number: 8 }, 8)?.includes("changed")).toBe(true);
  expect(pressRefused(typed, "Mail", window, 7)).toBeUndefined();
  // The first is back, but the other was pictured between: its picture may have gone out under 7.
  expect(pressRefused(typed, "Mail", window, 8)?.includes("changed")).toBe(true);
});

// witness: apps/server/src/zerops/computer/host/apps.ts | (personInIt && sinceCommand > LEFT_TO_PERSON_MS) → false
it("YC-WORKOVER: The picture of an app ends with the Mate's work in it: a minute after its last command when the person goes on there, ten when nobody does; breaks: what a person does in the app later that day is shown live in the tab", () => {
  expect(workOver(59_000, true)).toBe(false);
  expect(workOver(61_000, true)).toBe(true);
  expect(workOver(9 * 60_000, false)).toBe(false);
  expect(workOver(11 * 60_000, false)).toBe(true);

  const said = `"Calculator" ASN:0x0-0x43043: (in front) 
    bundleID="com.apple.calculator"
    bundle path="/System/Applications/Calculator.app"
    executable path="/System/Applications/Calculator.app/Contents/MacOS/Calculator"`;
  for (const app of ["Calculator", "com.apple.calculator", "/System/Applications/Calculator.app"]) {
    expect(isFront(said, app), app).toBe(true);
  }
  expect(isFront(said, "TextEdit")).toBe(false);
});

const frame: WindowMessage = {
  type: "frame",
  size: 1,
  mimeType: "image/jpeg",
  width: 10,
  height: 10,
  bounds: { x: 0, y: 0, width: 10, height: 10 },
  bytes: new Uint8Array([1]),
};

// witness: apps/server/src/zerops/ZeropsComputers.ts | app === undefined || frame === undefined ? undefined : { app, frame }; → { app: "Mail", frame };
it.effect(
  "YC-NOPICTURE: The tab keeps no picture of a closed window and presses nothing without one, and shows the window again when it is back; breaks: a click on a window that is gone presses what stands there now",
  () =>
    Effect.gen(function* () {
      const messages = yield* Queue.unbounded<WindowMessage>();
      const pressed: Array<string | undefined> = [];
      const here = { ...kept, computer: { ...computer, apps: "on" as const } };
      const service = yield* make({
        connect: connectLines("P1", "zcp"),
        readKept: Effect.succeed({ computers: [here], unreadable: false }),
        noteKey: () => Effect.void,
        entry: {
          shown: Effect.undefined,
          changes: Stream.empty,
          letIn: () => Effect.undefined,
          refuse: () => Effect.undefined,
        },
        watch: Effect.succeed({ next: Effect.never }),
        openLink: () =>
          Effect.succeed({
            states: Stream.concat(
              Stream.make({
                computer: here.computer,
                runs: [],
                made: [],
                inUse: false,
                app: "Mail",
                program: "x",
              }),
              Stream.never,
            ),
            window: Stream.fromQueue(messages),
            preview: () => Effect.succeed(undefined),
          }),
        act: (_id, _act, seen) =>
          Effect.sync(() => {
            pressed.push(seen?.app);
            return undefined;
          }),
        picture: () => Effect.succeed({}),
        tellHands: () => Effect.succeed("away"),
      });
      const seen = yield* Queue.unbounded<string>();
      yield* (yield* service.subscribe({})).pipe(
        Stream.runForEach((event) =>
          Queue.offer(
            seen,
            event.type === "state" ? `app ${event.computers[0]?.app ?? "none"}` : event.type,
          ),
        ),
        Effect.forkScoped,
      );
      const until = (wanted: string): Effect.Effect<void> =>
        Effect.flatMap(Queue.take(seen), (one) => (one === wanted ? Effect.void : until(wanted)));
      const press = service.act({ computer: here.id, act: { kind: "text", text: "a" } });
      yield* until("app Mail");
      yield* press;
      yield* Queue.offer(messages, frame);
      yield* until("frame");
      yield* press;
      yield* Queue.offer(messages, { type: "state", status: "no-window" });
      yield* until("app none");
      yield* press;
      yield* Queue.offer(messages, frame);
      yield* until("app Mail");
      yield* until("frame");
      yield* press;
      expect(pressed).toEqual([undefined, "Mail", undefined, "Mail"]);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsComputers.ts | (read) => (read === "not-answered" ? { refused: STOP_UNKNOWN } : undefined), → () => undefined,
it.live(
  "YC-UNANSWERED: A press that never reached the computer says so, also where its socket did not know this server; breaks: the page takes it for done while the run goes on, or apps stay allowed there",
  () =>
    Effect.gen(function* () {
      const folder = NodeFS.mkdtempSync("/tmp/yu-");
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => NodeFS.rmSync(folder, { recursive: true, force: true })),
      );
      const paths = computerPaths(folder);
      NodeFS.mkdirSync(paths.dir, { recursive: true });
      NodeFS.writeFileSync(paths.record(kept.id), JSON.stringify(kept));
      const acts = [
        { kind: "stop", run: "r1" },
        { kind: "apps", on: false },
      ] as const;
      let knows = true;
      const socket = NodeHttp2.createServer().on("stream", (stream) => {
        stream.respond({ ":status": knows ? 200 : NOT_OWN_WORK });
        stream.end(knows ? JSON.stringify({ held: true }) : NOT_OWN_WORK_WORDS);
      });
      yield* Effect.addFinalizer(() => Effect.sync(() => socket.close()));
      const said = yield* Effect.gen(function* () {
        const service = yield* ZeropsComputers;
        const press = (act: ZeropsComputerAct) =>
          service.act({ computer: kept.id, act, readsAnswer: true });
        const away = yield* Effect.forEach(acts, press);
        yield* Effect.promise(
          () => new Promise<void>((resolve) => socket.listen(paths.socket(kept.id), resolve)),
        );
        expect(yield* press({ kind: "go-ahead", on: true })).toBeUndefined();
        knows = false;
        const refused = yield* Effect.forEach(
          [...acts, { kind: "go-ahead", on: false } as const],
          press,
        );
        return [...away, ...refused];
      }).pipe(
        Effect.provide(
          computersLayer.pipe(
            Layer.provide(
              Layer.mock(ZeropsComputerEntry)({ shown: Effect.undefined, changes: Stream.empty }),
            ),
            Layer.provide(ServerConfig.layerTest(folder, folder)),
          ),
        ),
      );
      expect(said.map((acted) => acted?.refused?.includes("did not answer"))).toEqual(
        said.map(() => true),
      );
      expect(said).toHaveLength(5);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/computer/attach.ts | return names.includes(`${id}.json`) ? readComputerRecord(paths.record(id)) : undefined; → const one = readComputerRecord(paths.record(id)); return one === "unreadable" ? undefined : one;
it.live(
  "YC-UNREADEND: A computer whose record can't be read any more stays on the page with its yes, and its end waits for the computer; breaks: End says it is over while the Mate types on, or the computer goes from the page with the only End",
  () =>
    Effect.gen(function* () {
      const folder = NodeFS.mkdtempSync("/tmp/yr-");
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => NodeFS.rmSync(folder, { recursive: true, force: true })),
      );
      const paths = computerPaths(folder);
      NodeFS.mkdirSync(paths.dir, { recursive: true });
      NodeFS.writeFileSync(paths.record(kept.id), JSON.stringify(kept));
      let hears = true;
      const socket = NodeHttp2.createServer().on("stream", (stream, headers) => {
        const known = hears && headers[":path"] === "/hands";
        stream.respond({ ":status": known ? 200 : 503 });
        stream.end(known ? JSON.stringify({ held: true }) : "");
      });
      yield* Effect.addFinalizer(() => Effect.sync(() => socket.close()));
      yield* Effect.promise(
        () => new Promise<void>((resolve) => socket.listen(paths.socket(kept.id), resolve)),
      );
      yield* Effect.gen(function* () {
        const service = yield* ZeropsComputers;
        const press = (act: ZeropsComputerAct) =>
          service.act({ computer: kept.id, act, readsAnswer: true });
        const states = yield* Effect.map(
          service.subscribe({}),
          Stream.filter((event) => event.type === "state"),
        );
        const shown = yield* Effect.forkScoped(
          states.pipe(
            Stream.filter(({ unreadable }) => unreadable),
            Stream.runHead,
          ),
        );
        // A word given in the very moment the Mate started counts as from before it.
        yield* Effect.sleep("5 millis");
        expect(yield* press({ kind: "go-ahead", on: true })).toBeUndefined();
        // A Mac's watch starts a moment late (fileWatch.ts), so the write goes on until it is seen.
        const breaking = Effect.sync(() => NodeFS.writeFileSync(paths.record(kept.id), "{")).pipe(
          Effect.andThen(Effect.sleep("50 millis")),
          Effect.forever,
        );
        const state = Option.getOrThrow(yield* Effect.raceFirst(Fiber.join(shown), breaking));
        expect(state.computers).toMatchObject([{ id: kept.id, goAhead: {} }]);
        hears = false;
        const end = press({ kind: "go-ahead", on: false });
        expect((yield* end)?.refused).toContain("did not answer");
        expect((yield* press({ kind: "stop-all" }))?.refused).toContain("did not answer");
        hears = true;
        expect(yield* end).toBeUndefined();
        NodeFS.rmSync(paths.record(kept.id));
        expect((yield* press({ kind: "stop-all" }))?.drop).toBe(true);
      }).pipe(
        Effect.provide(
          computersLayer.pipe(
            Layer.provide(
              Layer.mock(ZeropsComputerEntry)({ shown: Effect.undefined, changes: Stream.empty }),
            ),
            Layer.provide(ServerConfig.layerTest(folder, folder)),
          ),
        ),
      );
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsComputers.ts | const owes = shown?.over === true && !over; → const owes = false;
it.effect(
  "YC-LOANPICTURES: What was made while the loan was over is asked for once more when the person lends the computer again; breaks: a finished picture stands as a bare name for good",
  () =>
    Effect.gen(function* () {
      const reads = yield* Queue.unbounded<string>();
      const states = yield* Queue.unbounded<HostState>();
      const says = (over?: number): HostState => ({
        computer: {
          ...kept.computer,
          loan: { kind: "work", by: "eva", at: 1, ...(over === undefined ? {} : { over }) },
        },
        runs: [],
        made: [{ path: "a.png", name: "a.png", kind: "picture", at: 1, size: 1 }],
        inUse: false,
        program: "x",
      });
      const service = yield* make({
        connect: connectLines("P1", "zcp"),
        readKept: Effect.succeed({ computers: [kept], unreadable: false }),
        noteKey: () => Effect.void,
        entry: {
          shown: Effect.undefined,
          changes: Stream.empty,
          letIn: () => Effect.undefined,
          refuse: () => Effect.undefined,
        },
        watch: Effect.succeed({ next: Effect.never }),
        openLink: () =>
          Effect.succeed({
            states: Stream.fromQueue(states),
            window: Stream.never,
            preview: () => Effect.as(Queue.offer(reads, "asked"), undefined),
          }),
        act: () => Effect.succeed(undefined),
        picture: () => Effect.succeed({}),
        tellHands: () => Effect.succeed("away"),
      });
      yield* (yield* service.subscribe({})).pipe(Stream.runDrain, Effect.forkScoped);
      const asked = Effect.gen(function* () {
        yield* Effect.yieldNow.pipe(Effect.repeat({ times: 200 }));
        return (yield* Queue.clear(reads)).length;
      });
      yield* Queue.offer(states, says(5));
      expect(yield* asked).toBe(1);
      yield* Queue.offer(states, says());
      expect(yield* asked).toBe(1);
      expect(yield* asked).toBe(0);
      // The end came while they were read, with nothing new made: the same once more.
      yield* Queue.offer(states, says(6));
      yield* Queue.offer(states, says());
      expect(yield* asked).toBe(1);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsComputers.ts | return answered ? undefined : "not-read"; → return undefined;
it("YC-LOANPICTURECUT: A picture cut on its way is none that was read, one that came whole and shows nothing is; breaks: a finished picture stands as a bare name for good", async () => {
  const server = NodeHttp2.createServer((asked, answer) => {
    answer.write(headLine({ to: "a.png", size: 9, at: 0, mode: 0o644 }));
    answer.write("half");
    if (asked.url?.includes("cut") === true) answer.stream.close(2);
    else answer.end(Buffer.concat([Buffer.from("whole"), headLine({ last: true })]));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  const session = NodeHttp2.connect(`http://127.0.0.1:${port}`);
  const drawn = [await drawPreview(session, "cut"), await drawPreview(session, "text")];
  session.destroy();
  server.close();
  expect(drawn).toEqual(["not-read", undefined]);
});

// witness: apps/server/src/zerops/ZeropsComputers.ts | Stream.fromEffect(looked ? look : left) → Stream.fromEffect(look)
it.effect(
  "YC-WORDSONLY: A call hears what each computer says of itself, and an app's window is read only while a page shows it; breaks: every call streams the person's screen to the Mate",
  () =>
    Effect.gen(function* () {
      const reads = yield* Queue.unbounded<string>();
      const messages = yield* Queue.unbounded<WindowMessage>();
      const here = { ...kept, computer: { ...computer, apps: "on" as const } };
      const service = yield* make({
        connect: connectLines("P1", "zcp"),
        readKept: Effect.succeed({ computers: [here], unreadable: false }),
        noteKey: () => Effect.void,
        entry: {
          shown: Effect.undefined,
          changes: Stream.empty,
          letIn: () => Effect.undefined,
          refuse: () => Effect.undefined,
        },
        watch: Effect.succeed({ next: Effect.never }),
        openLink: () =>
          Effect.succeed({
            states: Stream.concat(
              Stream.make({
                computer: here.computer,
                runs: [],
                made: [{ path: "a.png", name: "a.png", kind: "picture" as const, at: 1, size: 1 }],
                inUse: false,
                app: "Mail",
                program: "x",
              }),
              Stream.never,
            ),
            window: Stream.unwrap(
              Effect.gen(function* () {
                yield* Effect.acquireRelease(Queue.offer(reads, "window read"), () =>
                  Queue.offer(reads, "window left"),
                );
                return Stream.fromQueue(messages);
              }),
            ),
            preview: () => Effect.as(Queue.offer(reads, "picture read"), undefined),
          }),
        act: () => Effect.succeed(undefined),
        picture: () => Effect.succeed({}),
        tellHands: () => Effect.succeed("away"),
      });
      const heard = yield* Queue.unbounded<string>();
      yield* (yield* service.subscribe({ wordsOnly: true })).pipe(
        Stream.runForEach((event) =>
          Queue.offer(
            heard,
            event.type === "state" ? `app ${event.computers[0]?.app ?? "none"}` : event.type,
          ),
        ),
        Effect.forkScoped,
      );
      const until = (from: Queue.Dequeue<string>, wanted: string): Effect.Effect<void> =>
        Effect.flatMap(Queue.take(from), (one) =>
          one === wanted ? Effect.void : until(from, wanted),
        );
      yield* until(heard, "app Mail");
      yield* Effect.yieldNow.pipe(Effect.repeat({ times: 50 }));
      expect(yield* Queue.size(reads)).toBe(0);
      const page = (then: Effect.Effect<unknown>) =>
        Effect.scoped(
          Effect.gen(function* () {
            yield* Effect.forkScoped(Stream.runDrain(yield* service.subscribe({})));
            yield* until(reads, "window read");
            yield* then;
          }),
        );
      // The person closes that window while they look, and then the page.
      yield* Queue.offerAll(messages, [frame, { type: "state", status: "no-window" }]);
      yield* page(until(heard, "app none"));
      yield* until(reads, "window left");
      yield* page(Effect.void);
      yield* Effect.yieldNow.pipe(Effect.repeat({ times: 50 }));
      expect(yield* Queue.clear(heard)).toEqual([]);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/computer/host/runs.ts | $host.SetShouldExit($LASTEXITCODE) → exit $LASTEXITCODE
it("YC-PRINTS: What a run on Windows lists is printed before it ends, and its exit code stays; breaks: Get-ChildItem or Get-Location comes back empty and the Mate takes a full folder for an empty one", () => {
  // `exit` drops what PowerShell has yet to print, so the file never says it by itself.
  const file = powershellFile("Get-ChildItem");
  expect(file).toContain("\nGet-ChildItem\n");
  expect(file).not.toMatch(/\bexit \S/);
  expect(file.trimEnd().endsWith("$host.SetShouldExit($LASTEXITCODE)")).toBe(true);
});

// witness: apps/server/src/zerops/computer/wire.ts | into ? to : to.split("/").slice(1).join("/") → to
it("YC-LANDSAT: A folder that comes keeps its layout, whatever system it comes from, and no name leads out of its place; breaks: a folder from Windows arrives as one file and its conflicts", () => {
  const lands = (into: boolean, ...names: ReadonlyArray<string>) =>
    names.map((to) => landsAt("/w/plans", into, to));
  expect(lands(false, "Plans/a.dwg", "Plans/x/b.dwg", "one.dwg")).toEqual([
    "/w/plans/a.dwg",
    "/w/plans/x/b.dwg",
    "/w/plans",
  ]);
  expect(lands(true, "Plans/a.dwg", "one.dwg")).toEqual([
    "/w/plans/Plans/a.dwg",
    "/w/plans/one.dwg",
  ]);
  expect([...lands(true, "../a", "..", "."), ...lands(false, "Plans/../../a")]).toEqual([
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
});

// witness: apps/server/src/cli/computer.ts | !FOR_ANYBODY.has(command._tag) && → command._tag === "forget" &&
it("YC-OWNCALL: The computer command refuses whoever is not the Mate's own service before it asks the computer, and tells anybody that none is connected; breaks: a computer linked before the Mate's update works for a command run to help, or VS Code cannot say how to connect one", () =>
  withFolder(async (folder) => {
    const paths = computerPaths(folder);
    expect(await runReportingFailure(["runs"], folder)).toBe(NONE_EXIT);
    NodeFS.mkdirSync(paths.dir, { recursive: true });
    NodeFS.writeFileSync(paths.record(kept.id), JSON.stringify(kept));
    for (const args of [["status"], ["run", "true"], ["runs"], ["stop", "r1"], ["forget"]]) {
      expect(
        await runReportingFailure(args, folder, async () => ({ cgroup: "0::/user.slice" })),
        args[0],
      ).toBe(NOT_ALLOWED_EXIT);
    }
    expect(await runReportingFailure(["help"], folder)).toBe(0);
  }));

const unit = "0::/system.slice/zerops@mate.service";
const terminal = (openedBy: string) => async () => ({ cgroup: unit, openedBy });

// witness: apps/server/src/zerops/computer/ownWork.ts | position.ticks > child → position.ticks > ownTicks
it("YC-PARENTS: A command belongs to its nearest thread up to the agent, and a missing or newer parent cannot supply a thread", () => {
  const stat = (pid: number, parent: number, start: number) =>
    `${pid} (a ) [b] c) S ${parent} ${"0 ".repeat(17)}${start}`;
  const caller = { stat: stat(4, 3, 99), cgroup: unit };
  const read = (parent?: number) =>
    processWork(4, 2, 100, 1000, (pid) =>
      pid === 4
        ? caller
        : pid === 3 && parent !== undefined
          ? { stat: stat(3, 2, parent), cgroup: unit, thread: "chat/s/3" }
          : undefined,
    );
  expect(processWork(4, 4, 100, 1000, () => caller)).toMatchObject({ server: true });
  expect(
    processWork(4, 2, 100, 1000, () => ({ ...caller, stat: stat(4, 2, 98), thread: "agent" })),
  ).toMatchObject({ conversation: "agent", starts: [980] });
  expect(
    processWork(4, 2, 100, 1000, (pid) =>
      pid === 4
        ? { ...caller, thread: "nearest/s/2" }
        : pid === 3
          ? { stat: stat(3, 5, 95), cgroup: unit, thread: "outer" }
          : { stat: stat(5, 2, 90), cgroup: unit, thread: "outer" },
    ),
  ).toMatchObject({ conversation: "nearest", starts: [990, 950] });
  // OpenCode's helper starts in the first turn with a command and runs every later one.
  const helped = (helper: string, parent: number) =>
    processWork(4, 2, 100, 1000, (pid) =>
      pid === 4
        ? { ...caller, thread: "chat/s/3" }
        : pid === 3
          ? {
              stat: stat(3, parent, 60).replace("(a ) [b] c)", `(${helper})`),
              cgroup: unit,
              thread: "chat/s/3",
            }
          : { stat: stat(pid, pid === 5 ? 2 : 5, 50), cgroup: unit, thread: "chat/s/3" },
    )?.starts;
  expect(helped("opencode-pty", 5)).toEqual([990]);
  expect(helped("bash", 5)).toEqual([990, 600]);
  expect(helped("opencode-pty", 6)).toEqual([990, 600, 500]);
  expect(read(90)).toMatchObject({ conversation: "chat", starts: [990] });
  expect(read()?.conversation).toBeUndefined();
  expect(read(100)?.conversation).toBeUndefined();
  expect(
    processWork(4, 2, 100, 1000, () => ({ ...caller, stat: stat(4, 1, 98), thread: "alone" })),
  ).toMatchObject({ conversation: "alone", starts: [980] });
});

const proc = (pid: number, parent: number, name: string, start: number) => ({
  stat: `${pid} (${name}) S ${parent} ${"0 ".repeat(17)}${start}`,
  cgroup: unit,
});

// witness: apps/server/src/zerops/computer/ownWork.ts | opencode-pty|zcp → opencode-pty
it("YC-ZCP: Only the agent's session server leaves the command to its own turn", () => {
  const starts = (start: number, parent = 5, caller = 4) =>
    processWork(caller, 2, 100, 1000, (pid) => {
      if (pid === 4) return proc(4, 3, "command", 99);
      if (pid === 3) return proc(3, parent, "zcp", start);
      if (pid === 6) return proc(6, 5, "bash", 10);
      return { ...proc(5, 2, "agent", 5), thread: "chat" };
    })?.starts ?? [];
  const turns = [
    { run: "a", from: 500, to: 700, for: "two", why: "person" },
    { run: "b", from: 700, to: null, for: "one", why: "person" },
  ] as const;
  for (const start of [20, 60]) {
    expect(askedNow(turns, starts(start), "one", 1000).theirs).toBe(true);
    expect(askedNow(turns, starts(start), "two", 1000).theirs).toBe(false);
  }
  expect(starts(60, 6)).toEqual([990, 600, 100]);
  expect(starts(60, 5, 3)).toEqual([600]);
});

// witness: apps/server/src/zerops/computer/ownWork.ts | conversation === undefined && opener !== undefined → opener !== undefined
it("YC-OPENER: Only a terminal with no thread up to the server names its opener", () => {
  const work = (thread?: string, parentThread?: string, missing = false) =>
    processWork(4, 2, 100, 1000, (pid) =>
      pid === 4
        ? {
            ...proc(4, 3, "command", 99),
            openedBy: "one",
            ...(thread === undefined ? {} : { thread }),
          }
        : missing
          ? undefined
          : {
              ...proc(3, 2, "shell", 10),
              ...(parentThread === undefined ? {} : { thread: parentThread }),
            },
    );
  expect(work()).toEqual({ cgroup: unit, openedBy: "one" });
  expect(work(undefined, "chat")).toMatchObject({ conversation: "chat", starts: [990] });
  expect(work("chat")).toMatchObject({ conversation: "chat", starts: [990, 100] });
  expect(work(undefined, "")).toEqual({ cgroup: unit });
  expect(work(undefined, undefined, true)).toEqual({ cgroup: unit });
});

// witness: apps/server/src/cli/computer.ts | if (denied) { → if (denied && command._tag !== "forget") {
it("YC-AWAYASK: Forget leaves an absent computer and its key alone when somebody else asks", () =>
  withFolder(async (folder) => {
    const paths = computerPaths(folder);
    NodeFS.mkdirSync(paths.dir);
    const record = JSON.stringify({
      ...kept,
      person: "one",
      key: Buffer.alloc(32, 1).toString("base64"),
    });
    NodeFS.writeFileSync(paths.record(kept.id), record);
    for (const args of [["status"], ["status", "--json"], ["forget"]]) {
      expect(await runReportingFailure(args, folder, terminal("two"))).toBe(NOT_ALLOWED_EXIT);
    }
    expect(NodeFS.readdirSync(paths.dir)).toEqual([`${kept.id}.json`]);
    expect(NodeFS.readFileSync(paths.record(kept.id), "utf8")).toBe(record);
    expect(await runReportingFailure(["forget"], folder, terminal("one"))).toBe(0);
    NodeFS.writeFileSync(paths.record(kept.id), "{");
    await printed(async (_, err) => {
      expect(await runReportingFailure(["forget"], folder, terminal("one"))).toBe(NOT_ALLOWED_EXIT);
      expect(err.join()).toContain("could not be read just now");
      expect(err.join()).not.toContain("connected again");
    });
  }));

// witness: apps/server/src/zerops/computer/client.ts | const here = await askForget(paths, id); → const here = await askForget(paths, id).catch(() => false);
it("YC-FORGETASK: A socket refusal leaves the connection and the computer's key intact", () =>
  withFolder(async (folder) => {
    const paths = computerPaths(folder);
    NodeFS.mkdirSync(paths.dir);
    const record = JSON.stringify({
      ...kept,
      person: "one",
      key: Buffer.alloc(32, 1).toString("base64"),
    });
    NodeFS.writeFileSync(paths.record(kept.id), record);
    const socket = NodeHttp2.createServer().on("stream", (stream) => {
      stream.respond({ ":status": 403 });
      stream.end(JSON.stringify(NOT_OWN_WORK_WORDS));
    });
    await new Promise<void>((resolve, reject) =>
      socket.once("error", reject).listen(paths.socket(kept.id), resolve),
    );
    try {
      expect(await runReportingFailure(["forget"], folder, terminal("one"))).toBe(77);
      expect(NodeFS.readFileSync(paths.record(kept.id), "utf8")).toBe(record);
      expect(NodeFS.existsSync(paths.ended(kept.id))).toBe(false);
      expect(NodeFS.existsSync(paths.keys)).toBe(false);
    } finally {
      socket.close();
    }
  }));

// witness: apps/server/src/cli/computer.ts | if (isRefused(error)) { → if (!isRefused(error)) {
it("YC-FOLLOWASK: A refusal ends a wait even if the computer disappears with the reply", () =>
  withFolder(async (folder) => {
    const paths = computerPaths(folder);
    NodeFS.mkdirSync(paths.dir);
    NodeFS.writeFileSync(paths.record(kept.id), JSON.stringify({ ...kept, person: "one" }));
    const socket = NodeHttp2.createServer().on("stream", (stream, headers) => {
      if (headers[":path"] === "/state")
        return stream.end(JSON.stringify({ computer: { ...computer, level: "files" }, runs: [] }));
      NodeFS.rmSync(paths.record(kept.id));
      stream.respond({ ":status": 403 });
      stream.end(JSON.stringify(NOT_OWN_WORK_WORDS));
    });
    await new Promise<void>((resolve, reject) =>
      socket.once("error", reject).listen(paths.socket(kept.id), resolve),
    );
    try {
      expect(await runReportingFailure(["wait", "r1"], folder, terminal("one"))).toBe(77);
      expect(NodeFS.existsSync(paths.record(kept.id))).toBe(false);
    } finally {
      socket.close();
    }
  }));

/** What a command prints while `run` runs, by its two outputs. */
const printed = async (run: (out: string[], err: string[]) => Promise<void>) => {
  const { log, error } = console;
  const out: string[] = [];
  const err: string[] = [];
  console.log = (line: string) => void out.push(line);
  console.error = (line: string) => void err.push(line);
  try {
    await run(out, err);
  } finally {
    Object.assign(console, { log, error });
  }
};

// witness: apps/server/src/cli/computer.ts | if (allowed.length === 0) → if (allowed.length !== records.length)
it("YC-STATUS: Status lists only permitted computers and reports each refusal separately, even with JSON", () =>
  withFolder(async (folder) => {
    const paths = computerPaths(folder);
    NodeFS.mkdirSync(paths.dir);
    const other = { id: "abcdef0123456789", computer: { ...computer, name: "Laptop" } };
    for (const record of [{ ...kept, person: "one" }, other])
      NodeFS.writeFileSync(paths.record(record.id), JSON.stringify(record));
    const project = process.env.T3CODE_ZEROPS_PROJECT_ID;
    process.env.T3CODE_ZEROPS_PROJECT_ID = "P1";
    try {
      await printed(async (out, err) => {
        const status = (args: string[], who: string) => {
          out.length = err.length = 0;
          return runReportingFailure(["status", ...args], folder, terminal(who));
        };
        expect(await status([], "one")).toBe(1);
        expect(out.join()).toContain("Studio");
        expect(err.join()).toContain("whose computer Laptop is");
        expect(await status(["--json"], "one")).toBe(0);
        expect(JSON.parse(out[0]!).computers).toMatchObject([{ id: kept.id }]);
        expect(err.join()).toContain("whose computer Laptop is");
        expect(await status([], "two")).toBe(77);
        expect(out).toEqual([]);
        expect(err.join()).toContain("Studio");
        expect(err.join()).toContain("Laptop");
      });
    } finally {
      if (project === undefined) delete process.env.T3CODE_ZEROPS_PROJECT_ID;
      else process.env.T3CODE_ZEROPS_PROJECT_ID = project;
    }
  }));

// witness: apps/server/src/cli/computer.ts | denied.why, denied.active → "other", denied.active
it("YC-HELPER-CLI: Status and commands tell the owner how to stop a helper from another turn", () =>
  withFolder(async (folder) => {
    const paths = computerPaths(folder);
    NodeFS.mkdirSync(paths.dir);
    NodeFS.writeFileSync(paths.record(kept.id), JSON.stringify({ ...kept, person: "one" }));
    NodeFS.mkdirSync(`${paths.stateDir}/turns-asked`, { recursive: true });
    const who = async () => ({ cgroup: unit, conversation: "chat", starts: [2100], now: 2200 });
    await printed(async (_, err) => {
      const schedule = { run: "a", from: 1000, to: null, for: null, why: "schedule" };
      const own = { run: "b", from: 2000, to: null, for: "one", why: "person" };
      for (const [turns, words] of [
        [[schedule], "a schedule woke you"],
        [[{ ...own, for: null }], "nobody is known to have asked for it"],
        [[schedule, { ...own, for: null }], "a schedule woke you"],
        [
          [schedule, own],
          `You cannot use Studio yet: a helper from work its person did not ask for still runs in this conversation, and what you do now cannot be told from what it does. Do not try again in this turn. Go on without it, and say it in one sentence of your answer, in their language: "I can use Studio once the helper still working here from other work ends. To end it now, press Stop after I finish this answer."`,
        ],
      ] as const) {
        NodeFS.writeFileSync(`${paths.stateDir}/turns-asked/chat.json`, JSON.stringify(turns));
        for (const args of [["status"], ["forget"]]) {
          err.length = 0;
          expect(await runReportingFailure(args, folder, who)).toBe(NOT_ALLOWED_EXIT);
          expect(err.join()).toContain(words);
        }
      }
    });
  }));

// witness: apps/server/src/zerops/ZeropsComputers.ts | ...(tooOld ? { updateNeeded: true as const } : {}), → ...{},
it("YC-UPDATETOLD: The page hears which computer the Mate leaves alone until its connector updates; breaks: a person sees it connected like the others and never learns why the Mate works without it", () => {
  const lines = { mac: "m", windows: "w", linux: "l" };
  const says = computersState(
    {
      computers: [
        { ...kept, tooOld: true },
        { ...kept, id: "other" },
      ],
      unreadable: false,
    },
    new Map(),
    lines,
  );
  expect(says.computers.map(({ updateNeeded }) => updateNeeded)).toEqual([true, undefined]);
});
