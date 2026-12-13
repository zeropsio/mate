/**
 * What a paste that carries files brings into the composer: the files it attaches, and whether
 * its text pastes as text.
 *
 * Rich text sources (Word, Excel, Pages) put a picture of the copied text beside the text: their
 * text is the paste, the picture is left. Files with no text attach, as do files whose text is
 * only their names (a Finder copy), and a browser's Copy Image, whose HTML holds only the `<img>`
 * (its URL may stand as text). A chat message copied with its pictures holds both its text and
 * an `<img>` in its HTML: its text pastes and its pictures attach beside it.
 */
export function composerPaste<F extends Pick<File, "name" | "type">>(input: {
  readonly files: ReadonlyArray<F>;
  readonly plainText: string;
  readonly html: string;
}): { readonly attach: ReadonlyArray<F>; readonly pasteText: boolean } {
  const lines = input.plainText.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length === 0) return { attach: input.files, pasteText: false };
  const names = new Set(input.files.map((file) => file.name));
  if (lines.every((line) => names.has(line))) return { attach: input.files, pasteText: false };
  const pictures = input.files.filter((file) => file.type.startsWith("image/"));
  if (pictures.length === 0) return { attach: [], pasteText: true };
  switch (htmlImageContent(input.html)) {
    case "only-image":
      return { attach: input.files, pasteText: false };
    case "image-and-text":
      return { attach: pictures, pasteText: true };
    case "none":
      return { attach: [], pasteText: true };
  }
}

function htmlImageContent(html: string): "only-image" | "image-and-text" | "none" {
  if (html.length === 0) return "none";
  const body = new DOMParser().parseFromString(html, "text/html").body;
  if (body.querySelector("img") === null) return "none";
  return (body.textContent ?? "").trim().length === 0 ? "only-image" : "image-and-text";
}
