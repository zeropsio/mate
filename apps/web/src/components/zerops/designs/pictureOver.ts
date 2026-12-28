/**
 * A page so far as it stands over the page it rewrites: its own blocks first, then the page's
 * blocks it has not reached yet, so an outline's empty bands give way one by one as the call writes
 * them, never all at once, and the page never shrinks under the person's eyes.
 */
export function pictureOver(soFar: string, standing: string): string {
  const parser = new DOMParser();
  const picture = parser.parseFromString(soFar, "text/html");
  const page = parser.parseFromString(standing, "text/html");
  const reached = picture.body.children.length;
  for (const rest of Array.from(page.body.children).slice(reached))
    picture.body.append(picture.importNode(rest, true));
  const doctype = /^\s*<!doctype[^>]*>/iu.exec(soFar)?.[0] ?? "";
  return `${doctype}\n${picture.documentElement.outerHTML}`;
}
