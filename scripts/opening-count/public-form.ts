// @effect-diagnostics nodeBuiltinImport:off globalDate:off -- Host tooling for the openings count.
/**
 * The public form of what production answered while the recorder watched. This repository is public,
 * so a recording names no organisation, project, person, host or id. An id becomes a made-up id of
 * its form, the same one everywhere it stood, so the answers of HQ, Zerops and a Mate still speak of
 * one organisation. A text stays only where this repository's own source already writes it (a status,
 * a kind, a type); every other word becomes a made-up word of its length, so a page still draws as
 * many paragraphs, rows and links as it did.
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const uuid = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/u;
/** Zerops writes an id as 22 base64url characters; a word of that length without a digit or capital is no id. */
const short = /(?<![\w-])(?=[\w-]*\d)(?=[\w-]*[A-Z])[\w-]{22}(?![\w-])/u;
const ids = new RegExp(`${uuid.source}|${short.source}`, "gu");
const moment = /^\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d)$/u;
const version = /^v?\d+\.\d+\.\d+$/u;
/** The wire words of the parts that write no literal here: an address, a Mate's RPC, Zerops's search. */
const wireWords =
  "http https www com github localhost _tag Request Chunk Exit Success Ack Ping Pong requestId values exit value public rest";
/**
 * The words of an address every part shares, and a Mate's own: the page makes its address of the
 * service's name and port before Zerops answers it, and the two are one address.
 */
const hostWords = new Set("http https www zerops app io com github prg1 zcp 8080".split(" "));
const zones = new Set(Intl.supportedValuesOf("timeZone"));
/** What a person wrote: its words are made up, unless the whole of it is a word of this source. */
const writtenKeys =
  /^(?:.*name|title|email|login|owner|repo|repository|body|text|description|label|subject|message|reason|summary|note|city|street|street\d|country|phone|vat.*|company.*|author|face|word|words|content|token|ticket|secret|password)$/iu;

/** Every text and every name the source of the parts that read these answers writes itself. */
export function sourceWords(root: string) {
  const texts = new Set<string>();
  const names = new Set<string>();
  /** The words of its literals that hold no space: paths, keys, kinds. */
  const parts = new Set<string>(wireWords.split(" "));
  const read = (directory: string) => {
    for (const entry of NodeFS.readdirSync(directory, { withFileTypes: true })) {
      const path = NodePath.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!/^(?:node_modules|dist|__fixtures__|fixtures)$/u.test(entry.name)) read(path);
      } else if (/\.tsx?$/u.test(entry.name) && !/test\.tsx?$/u.test(entry.name)) {
        const source = NodeFS.readFileSync(path, "utf8");
        for (const [, text] of source.matchAll(/"([^"\\\n]{1,60})"/gu)) texts.add(text!);
        for (const [literal] of source.matchAll(/(["`])[^\s"`]{1,120}\1/gu))
          for (const [part] of literal.matchAll(/[\p{L}\p{N}_]+/gu)) parts.add(part);
        for (const [name] of source.matchAll(/[A-Za-z_$][\w$]*/gu)) names.add(name);
      }
    }
  };
  for (const part of [
    "packages/contracts/src",
    "packages/shared/src",
    "packages/client-runtime/src",
  ])
    read(NodePath.join(root, part));
  for (const name of wireWords.split(" ")) names.add(name);
  return { texts, names, parts };
}

/** What a service runs, in the words of Zerops's own catalogue; HQ names a commit `base` too. */
const inCatalogue = (key: string, value: unknown) =>
  key === "base"
    ? typeof value === "string" && /^[a-z][\w/:.-]*@[\d.]+$/u.test(value)
    : typeof value === "string" && (key === "os" || key === "serviceStackTypeName");

export interface PublicForm {
  /** The ids in it belong to the whole organisation: a copy of its projects keeps them. */
  readonly keep: (value: unknown) => void;
  readonly of: (value: unknown) => unknown;
  readonly text: (value: string) => string;
  /**
   * What a person wrote that `of` met: it is replaced under any other key from then on, so what is
   * published is formed twice, and none of it may stand there.
   */
  readonly written: ReadonlySet<string>;
}

export function publicForm(words: ReturnType<typeof sourceWords>): PublicForm {
  const known = new Map<string, string>();
  const whole = new Set<string>();
  const made = new Map<string, string>();
  const numbers = new Map<number, number>();
  const id = (real: string) => {
    let stand = known.get(real);
    if (stand === undefined) {
      const copy = whole.has(real);
      const count = known.size + 1;
      stand = uuid.test(real)
        ? `00000000-0000-4000-8000-${copy ? "ff" : "00"}${String(count).padStart(10, "0")}`
        : `Openings${copy ? "ff" : "00"}${String(count).padStart(12, "0")}`;
      known.set(real, stand);
    }
    return stand;
  };
  const written = new Set<string>();
  const word = (real: string) => {
    let stand = made.get(real);
    if (stand === undefined) {
      let count = made.size + 1;
      let letters = "";
      while (count > 0) {
        letters = String.fromCharCode(97 + (count % 26)) + letters;
        count = Math.floor(count / 26);
      }
      stand = /^\d+$/u.test(real)
        ? String(made.size + 1).padStart(real.length, "1")
        : /^(?=.*\d)[0-9a-f]{7,}$/u.test(real)
          ? (made.size + 1).toString(16).padStart(real.length, "a")
          : letters.padEnd(real.length, "o");
      made.set(real, stand);
    }
    return stand;
  };
  const text = (value: string, byPerson = false): string => {
    const personal = byPerson || written.has(value);
    if (words.texts.has(value) && (!personal || /^[a-z][A-Za-z-]*$/u.test(value))) return value;
    // A moment stays, so what is recent stays recent; an older one tells its month alone.
    if (moment.test(value))
      return Date.now() - Date.parse(value) > 60 * 86_400_000
        ? `${value.slice(0, 7)}-01T00:00:00Z`
        : value;
    if (version.test(value)) return value;
    if (zones.has(value) || /^[A-Z]+(?:_[A-Z]+)+$/u.test(value)) return value;
    if (/^\s*[[{]/u.test(value)) {
      try {
        return JSON.stringify(of(JSON.parse(value)));
      } catch {
        // No JSON after all: its words are replaced below.
      }
    }
    // A short number stays in a path or a key ("changes/3", "limit=100"): elsewhere it may be a host's.
    const counted = /^(?:\/|[a-z]{3,}[a-z-]*:(?!\/\/))/u.test(value);
    const spaced = /\s/u.test(value.trim());
    const prose = personal || spaced;
    const stand = (real: string) =>
      (!prose && words.parts.has(real)) ||
      (!prose && counted && /^\d{1,4}$/u.test(real)) ||
      (!spaced && hostWords.has(real))
        ? real
        : word(real);
    let end = 0;
    let out = "";
    for (const match of value.matchAll(ids)) {
      out += value.slice(end, match.index).replace(/[\p{L}\p{N}_]+/gu, stand) + id(match[0]);
      end = match.index + match[0].length;
    }
    out += value.slice(end).replace(/[\p{L}\p{N}_]+/gu, stand);
    if (byPerson && value.length > 3 && out !== value && !offered.has(value)) written.add(value);
    return out;
  };
  const number = (value: number) => {
    // A small number is a count or a setting, a moment in milliseconds a date; the rest may name a
    // thing, and a fraction is an amount of money or of use.
    if (!Number.isInteger(value)) return Number(value.toPrecision(1));
    if (Math.abs(value) < 100_000) return value;
    if (value > 1.6e12 && value < 2.2e12) return value;
    const stand = numbers.get(value) ?? 100_000 + numbers.size;
    numbers.set(value, stand);
    return stand;
  };
  const offered = new Set<unknown>();
  const kept = (value: unknown) => {
    offered.add(value);
    if (typeof value === "string") written.delete(value);
    return value;
  };
  const of = (value: unknown, byPerson = false): unknown => {
    if (typeof value === "string") return text(value, byPerson);
    if (typeof value === "number") return number(value);
    if (Array.isArray(value)) return value.map((inner) => of(inner, byPerson));
    if (typeof value !== "object" || value === null) return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [
        words.names.has(key) && !written.has(key) ? key : text(key),
        inCatalogue(key, inner) ? kept(inner) : of(inner, writtenKeys.test(key)),
      ]),
    );
  };
  return {
    keep: (value) => {
      for (const [real] of (JSON.stringify(value) ?? "").matchAll(ids)) whole.add(real);
    },
    of: (value) => of(value),
    text: (value) => text(value),
    written,
  };
}
