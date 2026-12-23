/**
 * Open fonts a person takes into a design by name, without having the file. Three sources, one
 * reason each:
 *
 * - The list of families is Fontsource's (`api.fontsource.org`, documented, no key): one answer
 *   holds every family with its kind, weights and licence. GitHub's own listing is limited to 60
 *   calls an hour per address, and a region's projects go out through one shared IPv4 address.
 * - The files are Google Fonts' repository's (`google/fonts`, from GitHub's file host): one file
 *   holds every script and, for most families, every weight. Fontsource cuts its files by script,
 *   so the letters of Czech or Polish would be a second file of each weight.
 *
 * - A family's sample, the letters of its name in its own face, is Google Fonts' own cut of a
 *   face to given letters (`css2?…&text=`, documented): a few kilobytes, where a whole file of
 *   either source is tens of them.
 *
 * The list is kept for the run of the server: 600 KB once, never a call per letter typed. A
 * sample is kept once read too.
 */
import type { DesignOpenFont } from "@t3tools/contracts";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";

/** A family of the list, with what finding its files needs. */
export interface OpenFont extends DesignOpenFont {
  /** The folder of Google's repository its files stand in: `ofl/cormorantgaramond`. */
  readonly folder: string;
}

/** What a family brings into a design: its font files and the licence that travels with them. */
export interface OpenFontFiles {
  readonly files: ReadonlyArray<{ readonly name: string; readonly bytes: Uint8Array }>;
  readonly licence: { readonly name: string; readonly bytes: Uint8Array } | null;
}

/** The sources could not be reached, or answered something else than a list or a font. */
export class OpenFontsAway {
  readonly _tag = "OpenFontsAway";
}

export interface OpenFontSource {
  /** Every open family; read once, then kept. */
  readonly list: Effect.Effect<ReadonlyArray<OpenFont>, OpenFontsAway>;
  readonly files: (font: OpenFont) => Effect.Effect<OpenFontFiles, OpenFontsAway>;
  /** Its name's letters in its face, as a `data:` address, waited for a short while. */
  readonly sample: (font: OpenFont) => Effect.Effect<string, OpenFontsAway>;
}

const LIST_URL = "https://api.fontsource.org/v1/fonts";
const FILES_URL = "https://raw.githubusercontent.com/google/fonts/main";
const SAMPLE_URL = "https://fonts.googleapis.com/css2";

/** How long a sample is waited for: a search answers without the ones that are late. */
const SAMPLE_WAIT = Duration.seconds(3);

/** How long one answer of a source is waited for. */
const ANSWER_WAIT = Duration.seconds(20);

/** How many families a search answers at most: what a list shows without scrolling. */
export const OPEN_FONTS_MOST = 8;

/** A font file larger than this is left out: every page that shows the design loads its fonts. */
export const OPEN_FONT_BYTES_MOST = 2 * 1024 * 1024;

const LICENCE_FOLDERS: ReadonlyArray<readonly [RegExp, string, string]> = [
  [/^ofl/iu, "ofl", "OFL.txt"],
  [/^apache/iu, "apache", "LICENSE.txt"],
  [/^ufl/iu, "ufl", "UFL.txt"],
];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/**
 * Fontsource's list as the families a design can take: those that come from Google's repository
 * under a licence whose folder is known, each with the folder its files stand in.
 */
export function readOpenFontList(answer: unknown): ReadonlyArray<OpenFont> {
  if (!Array.isArray(answer)) return [];
  return answer.flatMap((row): OpenFont[] => {
    if (!isRecord(row) || row.type !== "google") return [];
    const { id, family, category, weights, styles, license } = row;
    if (typeof id !== "string" || typeof family !== "string" || typeof license !== "string") {
      return [];
    }
    const licence = LICENCE_FOLDERS.find(([named]) => named.test(license));
    if (licence === undefined || !/^[a-z0-9-]+$/u.test(id) || family.trim() === "") return [];
    return [
      {
        id,
        family: family.trim(),
        category: typeof category === "string" ? category : "",
        weights: Array.isArray(weights)
          ? weights.filter((weight): weight is number => Number.isInteger(weight) && weight > 0)
          : [],
        italic: Array.isArray(styles) && styles.includes("italic"),
        folder: `${licence[1]}/${id.replaceAll("-", "")}`,
      },
    ];
  });
}

const plain = (words: string) =>
  words
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "");

/**
 * The families a person means by what they typed: those whose name begins with it, then those
 * that hold it, spaces and capitals aside, `most` at the most.
 */
export function findOpenFonts(
  list: ReadonlyArray<OpenFont>,
  query: string,
  most: number = OPEN_FONTS_MOST,
): ReadonlyArray<OpenFont> {
  const typed = plain(query);
  if (typed === "") return [];
  const begins = list.filter((font) => plain(font.family).startsWith(typed));
  const holds = list.filter(
    (font) => !plain(font.family).startsWith(typed) && plain(font.family).includes(typed),
  );
  return [...begins, ...holds].slice(0, most);
}

/** The font files a family's `METADATA.pb` names, in its order. */
export function readMetadataFiles(metadata: string): ReadonlyArray<string> {
  return [...metadata.matchAll(/^\s*filename:\s*"([^"\\/]+\.(?:ttf|otf))"\s*$/gimu)].map(
    (match) => match[1]!,
  );
}

/** The sources over the network: each answer waited for a bounded time, the list read once. */
export const makeOpenFontSource = Effect.gen(function* () {
  const client = yield* HttpClient.HttpClient;
  const get = (url: string) =>
    client.get(url).pipe(
      Effect.flatMap(HttpClientResponse.filterStatusOk),
      Effect.timeout(ANSWER_WAIT),
      Effect.mapError(() => new OpenFontsAway()),
    );
  const bytesOf = (url: string) =>
    get(url).pipe(
      Effect.flatMap((response) => response.arrayBuffer),
      Effect.map((buffer) => new Uint8Array(buffer)),
      Effect.timeout(ANSWER_WAIT),
      Effect.mapError(() => new OpenFontsAway()),
    );
  // Kept once it has been read; a read that failed is tried again by the next search.
  let kept: ReadonlyArray<OpenFont> | null = null;
  const list = Effect.suspend(() =>
    kept !== null
      ? Effect.succeed(kept)
      : get(LIST_URL).pipe(
          Effect.flatMap((response) => response.json),
          Effect.timeout(ANSWER_WAIT),
          Effect.mapError(() => new OpenFontsAway()),
          Effect.map(readOpenFontList),
          Effect.flatMap((read) =>
            read.length === 0 ? Effect.fail(new OpenFontsAway()) : Effect.succeed(read),
          ),
          Effect.tap((read) =>
            Effect.sync(() => {
              kept = read;
            }),
          ),
        ),
  );
  const fileUrl = (font: OpenFont, name: string) =>
    `${FILES_URL}/${font.folder}/${encodeURIComponent(name)}`;
  const files = (font: OpenFont) =>
    Effect.gen(function* () {
      const metadata = new TextDecoder().decode(yield* bytesOf(fileUrl(font, "METADATA.pb")));
      const names = readMetadataFiles(metadata);
      if (names.length === 0) return yield* Effect.fail(new OpenFontsAway());
      const fetched = yield* Effect.forEach(
        names,
        (name) => bytesOf(fileUrl(font, name)).pipe(Effect.map((bytes) => ({ name, bytes }))),
        { concurrency: 4 },
      );
      const licenceName = LICENCE_FOLDERS.find(([, folder]) =>
        font.folder.startsWith(`${folder}/`),
      )?.[2];
      // The licence travels with the font; a family whose licence text cannot be read is not taken.
      const licence =
        licenceName === undefined
          ? null
          : { name: licenceName, bytes: yield* bytesOf(fileUrl(font, licenceName)) };
      return { files: fetched, licence } satisfies OpenFontFiles;
    });
  const samples = new Map<string, string>();
  const sample = (font: OpenFont) =>
    Effect.suspend(() => {
      const held = samples.get(font.id);
      if (held !== undefined) return Effect.succeed(held);
      const weight = font.weights.includes(400) ? 400 : (font.weights[0] ?? 400);
      const letters = [...new Set(font.family)].join("");
      const url = `${SAMPLE_URL}?family=${encodeURIComponent(font.family).replaceAll("%20", "+")}:wght@${weight}&text=${encodeURIComponent(letters)}`;
      return get(url).pipe(
        Effect.flatMap((response) => response.text),
        Effect.flatMap((css) => {
          const face = /src:\s*url\(([^)]+)\)\s*format\(['"]?([\w-]+)/u.exec(css);
          if (face === null) return Effect.fail(new OpenFontsAway());
          const mime =
            face[2] === "woff2" ? "font/woff2" : face[2] === "woff" ? "font/woff" : "font/ttf";
          return bytesOf(face[1]!.replace(/^['"]|['"]$/gu, "")).pipe(
            Effect.map((bytes) => `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`),
          );
        }),
        Effect.tap((address) => Effect.sync(() => samples.set(font.id, address))),
        Effect.timeout(SAMPLE_WAIT),
        Effect.mapError(() => new OpenFontsAway()),
      );
    });
  return { list, files, sample } satisfies OpenFontSource;
});
