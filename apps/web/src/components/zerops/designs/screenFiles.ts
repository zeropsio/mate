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
