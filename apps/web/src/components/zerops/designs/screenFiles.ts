/**
 * A screen file the design does not have yet, named after what it holds and the tab that makes it
 * (`tail`, from its seat): `rectangle--7f3k.html`, then `rectangle--7f3k-2.html` where the tab knows
 * that one already, standing or not (`newScreenFile`). A name made of words never holds `--`, so the tail is read off again wherever a
 * file is said in words (`fileWords`). The page's title stays what it says.
 */
export function freeScreenFile(
  name: string,
  tail: string,
  taken: (file: string) => boolean,
): string {
  const stem =
    name
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^a-z0-9]+/gu, "-")
      .replace(/^-+|-+$/gu, "")
      .slice(0, 40) || "pasted";
  const named = tail === "" ? stem : `${stem}--${tail}`;
  for (let index = 1; ; index++) {
    const file = `${index === 1 ? named : `${named}-${index}`}.html`;
    if (!taken(file)) return file;
  }
}

const escapeText = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** A new screen's whole file: a title, a width and what it holds. */
export function screenFile(input: {
  readonly title: string;
  readonly width: number;
  readonly height?: number | null;
  readonly body: string;
  readonly bodyClass?: string;
}): string {
  const size = `width=${Math.max(1, Math.ceil(input.width))}${
    input.height ? `, height=${Math.ceil(input.height)}` : ""
  }`;
  const inner = input.body
    .split("\n")
    .map((line) => (line === "" ? line : `  ${line}`))
    .join("\n");
  return `<!doctype html>
<title>${escapeText(input.title)}</title>
<meta name="viewport" content="${size}" />
<body${input.bodyClass ? ` class="${input.bodyClass}"` : ""}>
${inner}
</body>
`;
}
