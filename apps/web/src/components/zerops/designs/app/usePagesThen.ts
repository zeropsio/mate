/**
 * A reply's pages as its turn left them: read from the design's saved history where something
 * saved since changed them (`pagesThen`), else the pages as they stand. One reading per design and
 * save, however many replies ask.
 */
import type { EnvironmentId } from "@t3tools/contracts";
import type { DesignText } from "@t3tools/shared/design/model";
import { useEffect, useMemo, useState } from "react";

import { heldPast, useDesignHistory, useReadPast } from "../panel/designData";
import type { DesignSource } from "../source";
import { pagesThen, type SavedSitting } from "./pagesThen.logic";

/** A design's saved history as a flow gives it, where it is not read from the Mate (a harness). */
export interface GivenHistory {
  readonly sittings: ReadonlyArray<
    SavedSitting & { readonly names?: Readonly<Record<string, string>> }
  >;
  /** The design's files as a saved state holds them. */
  readonly past: (id: string) => ReadonlyMap<string, DesignText>;
}

export type PagesAsThen =
  /** As they stand is as the turn left them, or the turn has not ended. */
  | { readonly kind: "now" }
  /** Being read from the saved state that holds them. */
  | { readonly kind: "reading" }
  | {
      readonly kind: "then";
      readonly files: ReadonlyMap<string, DesignText>;
      readonly assets: DesignSource["assets"] | null;
    }
  /** Changed since, and no saved state holds them as they were. */
  | { readonly kind: "lost" };

const NOW: PagesAsThen = { kind: "now" };
const READING: PagesAsThen = { kind: "reading" };
const LOST: PagesAsThen = { kind: "lost" };
const NO_NAMES: ReadonlyMap<string, string> = new Map();

export function usePagesThen(input: {
  readonly environmentId: EnvironmentId;
  readonly path: string;
  /** When the turn ended; absent for one that has not, or whose end is not known. */
  readonly endedAt: string | undefined;
  /** The files the turn drew. */
  readonly files: ReadonlyArray<string>;
  /** The design's files as they stand; empty while they are read. */
  readonly stand: ReadonlyMap<string, DesignText>;
  /**
   * The design's last save, as its source says it: nothing saved since the turn changed nothing.
   * Null for one never saved; undefined until it is known.
   */
  readonly savedAt: string | null | undefined;
  readonly given: GivenHistory | undefined;
}): {
  readonly pages: PagesAsThen;
  /** What the turn's files were called as last saved, by file: a name for one that is gone. */
  readonly names: ReadonlyMap<string, string>;
} {
  const { endedAt, given, path, savedAt } = input;
  // The history is asked only for a design saved after the turn ended: else nothing can differ.
  const since =
    endedAt !== undefined && savedAt != null && Date.parse(savedAt) > Date.parse(endedAt);
  const read = useDesignHistory(
    input.environmentId,
    given === undefined && since ? path : null,
    savedAt ?? null,
  );
  const sittings = given?.sittings ?? (read.state === "known" ? read.sittings : null);
  const verdict = useMemo(
    () =>
      sittings === null || endedAt === undefined
        ? null
        : pagesThen({ endedAt, sittings, files: input.files }),
    [endedAt, input.files, sittings],
  );
  const stateId = verdict?.kind === "state" ? verdict.id : null;
  const readPast = useReadPast(input.environmentId, given === undefined ? path : null);
  const [past, setPast] = useState<{
    readonly id: string;
    readonly files: ReadonlyMap<string, DesignText> | null;
    readonly assets: DesignSource["assets"] | null;
  } | null>(null);
  useEffect(() => {
    if (stateId === null || given !== undefined) return;
    let current = true;
    readPast(stateId).then(
      (source) => {
        if (current) setPast({ id: stateId, files: source.files, assets: source.assets });
      },
      () => {
        if (current) setPast({ id: stateId, files: null, assets: null });
      },
    );
    return () => {
      current = false;
    };
  }, [given, readPast, stateId]);
  // A state read before stands from the first frame: a reply drawn again never reads it anew.
  const before =
    stateId === null || given !== undefined || (past !== null && past.id === stateId)
      ? null
      : heldPast(input.environmentId, path, stateId);
  const shownPast = useMemo(
    () =>
      before === null || stateId === null
        ? past
        : { id: stateId, files: before.files, assets: before.assets },
    [before, past, stateId],
  );
  const names = useMemo(() => {
    if (sittings === null) return NO_NAMES;
    const said = new Map<string, string>();
    // Newest first: a file's name is the one its last save gave it.
    for (const sitting of sittings)
      for (const [file, name] of Object.entries(
        ("names" in sitting ? sitting.names : undefined) ?? {},
      ))
        if (!said.has(file)) said.set(file, name);
    return said;
  }, [sittings]);
  const answer = useMemo((): PagesAsThen => {
    if (endedAt === undefined) return NOW;
    if (given === undefined && !since) return savedAt === undefined ? READING : NOW;
    if (verdict === null) return read.state === "failed" ? LOST : READING;
    if (verdict.kind === "now") return NOW;
    if (verdict.kind === "lost") return LOST;
    if (given !== undefined) return { kind: "then", files: given.past(verdict.id), assets: null };
    if (shownPast === null || shownPast.id !== verdict.id) return READING;
    return shownPast.files === null
      ? LOST
      : { kind: "then", files: shownPast.files, assets: shownPast.assets };
  }, [endedAt, given, read.state, savedAt, shownPast, since, verdict]);
  // The turn's pages as this reply first showed them once it had ended. Held while the answer is
  // "as they stand" or still being read: what a person did since stands at once, its save and the
  // read of its history seconds later (a Keep takes the other versions away before its save says
  // it did), so a reply never shows less than it did and then comes back.
  const [held, setHeld] = useState<ReadonlyMap<string, DesignText> | null>(null);
  if (held === null && endedAt !== undefined && answer.kind === "now" && input.stand.size > 0)
    setHeld(input.stand);
  const { files: drawn, stand } = input;
  const pages = useMemo((): PagesAsThen => {
    if (answer.kind === "then") {
      // What its work drew after the state of then (a subagent's page, on after its turn ended) is
      // no page that is gone: it stands as it is now.
      const later = drawn.filter((file) => !answer.files.has(file) && stand.has(file));
      if (later.length === 0) return answer;
      const files = new Map(answer.files);
      for (const file of later) files.set(file, stand.get(file)!);
      return { ...answer, files };
    }
    if (held === null || answer.kind === "lost") return answer;
    const files = new Map(stand);
    for (const file of drawn) {
      const then = held.get(file);
      if (then !== undefined) files.set(file, then);
    }
    return { kind: "then", files, assets: null };
  }, [answer, drawn, held, stand]);
  return { pages, names };
}
