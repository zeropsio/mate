/**
 * Which services an operation was to make or made: what clears a setup or an import that failed.
 */
import type { ZeropsOperation } from "./types.ts";

/** The names in an operation's subject: "db, cache" is two, "the services" none. */
export function servicesNamed(subject: string): string[] {
  return subject.split(/,\s*/u).filter((name) => name.length > 0 && name !== "the services");
}

/** Whether later imports and setups made each service a failed one was to make. */
export function madeLater(failed: ZeropsOperation, later: ReadonlyArray<ZeropsOperation>): boolean {
  const setup = failed.kind === "bootstrap";
  const wanted = setup
    ? failed.target === undefined
      ? []
      : servicesNamed(failed.subject)
    : failed.steps.flatMap((step) => (step.state === "failed" ? [step.id] : []));
  if (wanted.length === 0)
    return later.some((each) => each.kind === failed.kind && each.phase === "done");
  const made = new Set(
    later.flatMap((each) => {
      const finished = each.phase === "done" ? servicesNamed(each.subject) : [];
      if (each.kind === "bootstrap") return setup ? finished : [...finished, ...(each.made ?? [])];
      return each.kind === "import" && !setup ? finished : [];
    }),
  );
  return wanted.every((hostname) => made.has(hostname));
}
