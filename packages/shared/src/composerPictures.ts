/**
 * Pictures in a person's message: the limits a picture is fitted to, and the
 * words that stand for it in the message's text.
 *
 * The composer writes each picture into the text where it sits, as its label
 * on a line of its own, followed by its notes numbered as its marks are:
 *
 *     The header on the home page feels off:
 *     [Picture 1]
 *     Notes on picture 1:
 *     1. The logo is too small next to the menu.
 *     2. Too much space above the product grid.
 *     Can you fix both?
 *
 * The message's n-th image attachment is picture n. The Claude adapter puts
 * each image right after its label, and the conversation draws each picture
 * where its label stands with its notes under it. A reader that knows none of
 * this sees the labels in the text and the images first, and the labels still
 * tie them together.
 *
 * A file that is not a picture sits in the text the same way, as `[File 1]` on
 * a line of its own: the message's n-th such file is file n. The server keeps
 * each in the Mate's uploads folder under its own name and tells the agent
 * where.
 */

/** Claude reads at most 2000 px a side once a request holds more than 20 images. */
export const PICTURE_MAX_EDGE = 2000;

/**
 * Claude takes at most 5 MB of base64 per image: the raw bytes that encode to
 * exactly that, 3,932,160.
 */
export const PICTURE_MAX_BYTES = Math.floor((5 * 1024 * 1024) / 4) * 3;

/** What a mark the person left without words says. */
export const PICTURE_EMPTY_NOTE = "Marked, no note.";

const LABEL_PATTERN = /^\[Picture (\d+)\]$/u;
const FILE_LABEL_PATTERN = /^\[File (\d+)\]$/u;
const HEADING_PATTERN = /^Notes on picture \d+:$/u;
const NOTE_PATTERN = /^(\d+)\. (.*)$/u;

/** A picture's label in a message's text: the line the picture stands for. */
export function pictureLabel(n: number): string {
  return `[Picture ${n}]`;
}

export function fileLabel(n: number): string {
  return `[File ${n}]`;
}

function notesHeading(n: number): string {
  return `Notes on picture ${n}:`;
}

/** A note as one line: its words, whitespace folded, or what an empty mark says. */
function pictureNoteText(note: string): string {
  const words = note.replace(/\s+/gu, " ").trim();
  return words.length > 0 ? words : PICTURE_EMPTY_NOTE;
}

/** The text a picture stands for: its label, then its notes numbered as its marks. */
export function pictureBlockText(n: number, notes: ReadonlyArray<string>): string {
  if (notes.length === 0) return pictureLabel(n);
  return [
    pictureLabel(n),
    notesHeading(n),
    ...notes.map((note, index) => `${index + 1}. ${pictureNoteText(note)}`),
  ].join("\n");
}

/**
 * The person's own words as they go around pictures and files: a line of
 * theirs that would read as a label or a notes heading ends in a space, so
 * only the composer's own lines are ever read as pictures or files.
 */
export function escapePictureWords(words: string): string {
  return words
    .split("\n")
    .map((line) =>
      LABEL_PATTERN.test(line) || HEADING_PATTERN.test(line) || FILE_LABEL_PATTERN.test(line)
        ? `${line} `
        : line,
    )
    .join("\n");
}

/**
 * Whether words written right after a picture's notes would be read as more
 * of them: their first line numbered as the next note would be. A blank line
 * between the two keeps them apart.
 */
export function readsAsPictureNote(words: string): boolean {
  return NOTE_PATTERN.test(words.split("\n", 1)[0] ?? "");
}

export type PictureTextSegment =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "picture"; readonly n: number; readonly notes: ReadonlyArray<string> };

/**
 * A message's text as words and pictures in the order they were written. Only
 * a label on a line of its own is a picture, only the next one in order, and
 * only while the message has an image for it: anything else stays words. A
 * picture's notes are the numbered lines under its heading, while the numbers
 * run on.
 */
/** The text without the line breaks it begins and ends with, by one scan from each end. */
function trimNewlines(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && text[start] === "\n") start += 1;
  while (end > start && text[end - 1] === "\n") end -= 1;
  return text.slice(start, end);
}

export function splitPictureText(text: string, pictureCount: number): PictureTextSegment[] {
  const segments: PictureTextSegment[] = [];
  const lines = text.split("\n");
  let words: string[] = [];
  let next = 1;
  const flush = () => {
    const joined = trimNewlines(words.join("\n"));
    if (joined.trim().length > 0) segments.push({ kind: "text", text: joined });
    words = [];
  };
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;
    const label = LABEL_PATTERN.exec(line);
    if (label === null || Number(label[1]) !== next || next > pictureCount) {
      words.push(line);
      continue;
    }
    flush();
    const notes: string[] = [];
    if (lines[index + 1] === notesHeading(next)) {
      let cursor = index + 2;
      for (;;) {
        const note = NOTE_PATTERN.exec(lines[cursor] ?? "");
        if (note === null || Number(note[1]) !== notes.length + 1) break;
        notes.push(note[2]!);
        cursor += 1;
      }
      if (notes.length > 0) index = cursor - 1;
    }
    segments.push({ kind: "picture", n: next, notes });
    next += 1;
  }
  flush();
  return segments;
}

/**
 * What the person wrote in a message with pictures and files: the words, and
 * each picture's notes in its place. A label is not something they wrote, nor
 * is the line an empty mark stands for. A file's label goes while the message
 * has that file; one with no file behind it is words, as a picture's is.
 */
export function pictureWords(text: string, pictureCount: number, fileCount = 0): string {
  return splitPictureText(text, pictureCount)
    .flatMap((segment) =>
      segment.kind === "text"
        ? [withoutFileLabels(segment.text, fileCount)]
        : segment.notes.filter((note) => note !== PICTURE_EMPTY_NOTE),
    )
    .filter((words) => words.trim().length > 0)
    .join("\n");
}

/** A text without the lines a composer writes for pictures and files, whatever their numbers are. */
export function withoutAttachmentLabels(text: string): string {
  return text
    .split("\n")
    .filter(
      (line) =>
        !LABEL_PATTERN.test(line) && !HEADING_PATTERN.test(line) && !FILE_LABEL_PATTERN.test(line),
    )
    .join("\n");
}

function withoutFileLabels(text: string, fileCount: number): string {
  if (fileCount === 0) return text;
  return text
    .split("\n")
    .filter((line) => {
      const label = FILE_LABEL_PATTERN.exec(line);
      return label === null || Number(label[1]) > fileCount;
    })
    .join("\n")
    .replace(/^\n+|\n+$/gu, "");
}

/**
 * A request as its work is quoted while it has no name: what the person wrote
 * (`pictureWords`) and its pictures apart, each image in order, then one for
 * each label the message holds no image for (`null`): still a picture, which a
 * reader counts and cannot show, never words. Only the composer writes a
 * label's line (`escapePictureWords`), so none of the person's words goes.
 */
export function quotedRequest<
  A extends {
    readonly type: string;
    readonly mimeType: string;
    readonly source?: { readonly _tag: string } | undefined;
  },
>(
  text: string,
  attachments: ReadonlyArray<A>,
): {
  readonly words: string;
  readonly pictures: ReadonlyArray<Extract<A, { readonly type: "image" }> | null>;
} {
  const images = attachments.filter(
    (attachment): attachment is Extract<A, { readonly type: "image" }> =>
      attachment.type === "image",
  );
  const lines = pictureWords(text, images.length, messageFiles(text, attachments).length).split(
    "\n",
  );
  const lost = lines.filter((line) => LABEL_PATTERN.test(line)).length;
  return {
    words: lines.filter((line) => !LABEL_PATTERN.test(line)).join("\n"),
    pictures: [...images, ...Array.from({ length: lost }, () => null)],
  };
}

export interface MessagePicture<A> {
  readonly n: number;
  readonly image: A;
  /** The untouched file the person kept beside the picture, for the Mate to use. */
  readonly original: A | null;
}

/**
 * A message's pictures: its n-th image is picture n while its text holds the
 * label, and an image-typed file right after a picture's image is that
 * picture's kept original (the composer sends it there).
 */
export function messagePictures<A extends { readonly type: string; readonly mimeType?: string }>(
  text: string,
  attachments: ReadonlyArray<A>,
): MessagePicture<A>[] {
  const imageCount = attachments.filter((attachment) => attachment.type === "image").length;
  const labelled = splitPictureText(text, imageCount).filter(
    (segment) => segment.kind === "picture",
  ).length;
  const pictures: MessagePicture<A>[] = [];
  attachments.forEach((attachment, index) => {
    if (attachment.type !== "image" || pictures.length >= labelled) return;
    const next = attachments[index + 1];
    const original =
      next && next.type === "file" && next.mimeType?.startsWith("image/") ? next : null;
    pictures.push({ n: pictures.length + 1, image: attachment, original });
  });
  return pictures;
}

export interface MessageFile<A> {
  readonly n: number;
  readonly file: A;
  /** Whether the text holds its label on a line of its own, for a reader to draw it there. */
  readonly placed: boolean;
}

/**
 * A message's files: every file attachment but a picture's kept original and
 * folded clipboard text, numbered in order. A client that writes no labels
 * (the phone) leaves its files unplaced, and a reader shows them by the words.
 */
export function messageFiles<
  A extends {
    readonly type: string;
    readonly mimeType?: string;
    readonly source?: { readonly _tag: string } | undefined;
  },
>(text: string, attachments: ReadonlyArray<A>): MessageFile<A>[] {
  const originals = new Set<A>(
    messagePictures(text, attachments).flatMap((picture) =>
      picture.original === null ? [] : [picture.original],
    ),
  );
  const labels = new Set(
    text.split("\n").flatMap((line) => {
      const label = FILE_LABEL_PATTERN.exec(line);
      return label === null ? [] : [Number(label[1])];
    }),
  );
  return attachments
    .filter(
      (attachment) =>
        attachment.type === "file" &&
        !originals.has(attachment) &&
        attachment.source?._tag !== "pasted-text",
    )
    .map((file, index) => ({ n: index + 1, file, placed: labels.has(index + 1) }));
}

/**
 * Several messages said in one turn: each message's text with its pictures and files numbered after
 * those of the messages before it, and the attachments in that order, so every label still names
 * what its message was sent with. Beside another message's pictures, an image its own message placed
 * nowhere gets its label in front of that message's words, where it goes alone too. One message is
 * left as it is.
 */
export function joinedMessages<
  A extends {
    readonly type: string;
    readonly mimeType?: string;
    readonly source?: { readonly _tag: string } | undefined;
  },
>(
  messages: ReadonlyArray<{ readonly text: string; readonly attachments: ReadonlyArray<A> }>,
): { readonly texts: ReadonlyArray<string>; readonly attachments: ReadonlyArray<A> } {
  const all = messages.flatMap(({ attachments }) => attachments);
  if (messages.length < 2 || all.length === 0)
    return { texts: messages.map(({ text }) => text), attachments: all };
  const pictures: A[] = [];
  // The pictures of one message alone keep the place they have in it.
  const several =
    messages.filter(({ attachments }) => attachments.some(({ type }) => type === "image")).length >
    1;
  let pictureCount = 0;
  let fileCount = 0;
  const texts = messages.map(({ text, attachments }) => {
    const placed = messagePictures(text, attachments);
    const images = attachments.filter(({ type }) => type === "image");
    const loose = images.slice(placed.length);
    const unplaced = several ? loose : [];
    const files = messageFiles(text, attachments).length;
    const before = pictureCount + unplaced.length;
    let next = 1;
    let heading: string | null = null;
    const lines = text.split("\n").map((line) => {
      const underLabel = heading;
      heading = null;
      if (line === pictureLabel(next) && next <= images.length) {
        heading = notesHeading(next);
        next += 1;
        return pictureLabel(before + next - 1);
      }
      if (line === underLabel) return notesHeading(before + next - 1);
      const file = Number(FILE_LABEL_PATTERN.exec(line)?.[1] ?? 0);
      return file >= 1 && file <= files ? fileLabel(fileCount + file) : escapePictureWords(line);
    });
    const labels = unplaced.map((_, index) => pictureLabel(pictureCount + index + 1));
    pictures.push(
      ...unplaced,
      ...placed.flatMap(({ image, original }) => (original === null ? [image] : [image, original])),
      ...(several ? [] : loose),
    );
    pictureCount += images.length;
    fileCount += files;
    return [...labels, ...(text.trim() === "" ? [] : lines)].join("\n");
  });
  // Files go first: one right after an image would read as that picture's original.
  const placedPictures = new Set(pictures);
  return { texts, attachments: [...all.filter((one) => !placedPictures.has(one)), ...pictures] };
}

export type PictureContentPart =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "image"; readonly index: number };

/**
 * The message as the Mate reads it: each image right after its label, and the
 * words between them as text, exactly as written. An image the text holds no
 * label for goes first, as images always did. Null when the text places no
 * image, so a caller keeps its own order.
 */
export function interleavePictures(text: string, imageCount: number): PictureContentPart[] | null {
  const parts: PictureContentPart[] = [];
  let cursor = 0;
  let next = 1;
  for (const match of text.matchAll(/^\[Picture (\d+)\]$/gmu)) {
    if (Number(match[1]) !== next || next > imageCount) continue;
    const end = (match.index ?? 0) + match[0].length;
    parts.push({ kind: "text", text: text.slice(cursor, end) });
    parts.push({ kind: "image", index: next - 1 });
    cursor = text[end] === "\n" ? end + 1 : end;
    next += 1;
  }
  if (next === 1) return null;
  const rest = text.slice(cursor);
  if (rest.trim().length > 0) parts.push({ kind: "text", text: rest });
  const unplaced: PictureContentPart[] = [];
  for (let index = next - 1; index < imageCount; index += 1) {
    unplaced.push({ kind: "image", index });
  }
  return [...unplaced, ...parts];
}
