/** What a Mate's computer is asked to do once the person confirms it. */
export type MateComputerVerb = "restart" | "stop";

export const MATE_VERB_LABELS: Readonly<
  Record<MateComputerVerb, { readonly press: string; readonly pending: string }>
> = {
  restart: { press: "Restart", pending: "Restarting…" },
  stop: { press: "Stop", pending: "Stopping…" },
};

/** What a restart does to a Mate with nothing running: the dialog's title already asks. */
export function idleRestartWords(name: string): string {
  return `${name}'s container stops and starts again, which takes a minute or two. Its conversations stay.`;
}

/** What a stop does to a Mate with nothing running: everything in its project, until Start. */
function idleStopWords(name: string): string {
  return `Everything in ${name}'s project stops, its preview included, until you start it again. Its code, files and conversations stay.`;
}

/** The warning names the running conversations this press would interrupt. */
export function mateVerbWords(
  verb: MateComputerVerb,
  name: string,
  chats: ReadonlyArray<{ readonly title: string | undefined }>,
): string {
  const idle = verb === "stop" ? idleStopWords(name) : idleRestartWords(name);
  if (chats.length === 0) return idle;
  const titles = chats.map(({ title }) => title ?? "a conversation");
  const list =
    titles.length === 1 ? titles[0] : `${titles.slice(0, -1).join(", ")} and ${titles.at(-1)}`;
  const turns = titles.length === 1 ? "that turn" : "those turns";
  return verb === "stop"
    ? `${name} is working on ${list}; stopping ends ${turns}. ${idle}`
    : `${name} is working on ${list}; restarting interrupts ${turns}.`;
}
