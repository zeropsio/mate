/**
 * What a design's card in the list does to the design itself: rename it (its design.json name, the
 * folder stays), duplicate it (a new folder of all its files, named as a copy of a page is: "Night
 * train 2"), delete it (every
 * file it holds, after the person says yes in words that say so). Each reads the design as it
 * stands, writes once, and says why where it could not; the dialog stays to try again.
 */
import { readManifest, writeManifest } from "@t3tools/shared/design/format";
import { copyName } from "@t3tools/shared/design/naming";
import { failureWords } from "@t3tools/shared/failureWords";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";

import type { DesignEdit, DesignWriteAnswer } from "../source";
import { useCopyDesignFiles, useDesignFilesOf } from "./designData";
import { designName, newDesignPath } from "./designStart";

type DesignFileAct = "rename" | "duplicate" | "delete";
/** What a design's menu does to it; `copy` and `download` take one out of its project (`DesignOut`). */
export type DesignAct = DesignFileAct | "copy" | "download";

const NO_ASSETS: ReadonlyMap<string, { readonly revision: string }> = new Map();

/** Assets a copy takes in one call, as the Mate's server bounds it. */
const COPY_AT_ONCE = 32;
/** How often a rename is set again on a design.json somebody changed meanwhile. */
const RENAME_TRIES = 3;

export function DesignActDialog(props: {
  readonly environmentId: Parameters<typeof useCopyDesignFiles>[0];
  readonly act: DesignFileAct;
  readonly path: string;
  readonly name: string;
  /** Where new designs go, and the folders taken: a duplicate's place. */
  readonly home: string;
  readonly taken: ReadonlyArray<string>;
  /** The names the Mate's designs have. */
  readonly names: ReadonlyArray<string>;
  readonly write: (path: string, edits: ReadonlyArray<DesignEdit>) => Promise<DesignWriteAnswer>;
  readonly onClose: () => void;
  /** A duplicate made: its folder and name. */
  readonly onMade: (path: string, name: string) => void;
}) {
  const read = useDesignFilesOf(props.environmentId, props.path);
  const copy = useCopyDesignFiles(props.environmentId);
  // A copy is named as a copy of a page is: "Night train 2", the next name no design has.
  const [name, setName] = useState(
    props.act === "duplicate" ? copyName(props.name, new Set(props.names)) : props.name,
  );
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const files = read?.files;
  const ready = files !== undefined && files.size > 0;

  const said = (answer: DesignWriteAnswer): string | null =>
    answer.kind === "written"
      ? null
      : answer.kind === "conflict"
        ? "Someone changed it meanwhile: try again."
        : answer.message;

  // A name another design has becomes the next free one, so no two read alike.
  const unique = (wanted: string) => {
    const others = new Set(
      props.names.filter((each) => each !== props.name || props.act !== "rename"),
    );
    const called = designName(wanted);
    return others.has(called) ? copyName(called, others) : called;
  };
  const go = async () => {
    if (!ready || files === undefined) return;
    setBusy(true);
    setRefusal(null);
    try {
      if (props.act === "rename") {
        // The name alone is hers: where somebody changed design.json meanwhile (a page added, a
        // row moved), it is set again on design.json as it stands now, a few times at most.
        let manifest = files.get("design.json");
        let answer: DesignWriteAnswer | undefined;
        for (let tries = 0; tries < RENAME_TRIES; tries += 1) {
          const text = manifest?.text ?? "{}\n";
          const next = writeManifest(text, { ...readManifest(text), name: unique(name) });
          answer = await props.write(props.path, [
            { file: "design.json", base: manifest?.revision ?? null, text: next },
          ]);
          if (answer.kind !== "conflict") break;
          manifest = answer.files.find(({ file }) => file === "design.json");
        }
        const problem = answer === undefined ? null : said(answer);
        if (problem !== null) return setRefusal(problem);
      } else if (props.act === "delete") {
        const problem = said(
          await props.write(
            props.path,
            [
              ...[...files.values()].map((each) => ({ file: each.file, revision: each.revision })),
              ...[...(read?.assets ?? NO_ASSETS)].map(([file, asset]) => ({
                file,
                revision: asset.revision,
              })),
            ].map((each) => ({ file: each.file, base: each.revision, text: null })),
          ),
        );
        if (problem !== null) return setRefusal(problem);
      } else {
        const called = unique(name);
        const to = newDesignPath(props.home, called, props.taken);
        const texts = [...files.values()].map((each) =>
          each.file === "design.json"
            ? {
                file: each.file,
                base: null,
                text: writeManifest(each.text, { ...readManifest(each.text), name: called }),
              }
            : { file: each.file, base: null, text: each.text },
        );
        const problem = said(await props.write(to, texts));
        if (problem !== null) return setRefusal(problem);
        const pictures = [...(read?.assets.keys() ?? [])];
        for (let at = 0; at < pictures.length; at += COPY_AT_ONCE)
          await copy(to, props.path, pictures.slice(at, at + COPY_AT_ONCE));
        props.onMade(to, called);
      }
      props.onClose();
    } catch (error) {
      setRefusal(failureWords(error, "It could not be done."));
    } finally {
      setBusy(false);
    }
  };

  const words = {
    rename: { title: "Rename the design", press: "Rename" },
    duplicate: { title: "Duplicate the design", press: "Duplicate" },
    delete: { title: `Delete ${props.name}?`, press: "Delete" },
  }[props.act];
  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open && !busy) props.onClose();
      }}
      open
    >
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>{words.title}</DialogTitle>
          {props.act === "delete" ? (
            <DialogDescription>
              Every page, picture and note of it goes, for everyone in the project. This can't be
              undone here.
            </DialogDescription>
          ) : null}
        </DialogHeader>
        <DialogPanel>
          <form
            className="flex flex-col gap-4"
            id="design-act"
            onSubmit={(event) => {
              event.preventDefault();
              void go();
            }}
          >
            {props.act === "delete" ? null : (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="design-act-name">Name</Label>
                <Input
                  autoFocus
                  id="design-act-name"
                  onChange={(event) => setName(event.target.value)}
                  onFocus={(event) => event.currentTarget.select()}
                  value={name}
                />
              </div>
            )}
            {refusal === null ? null : (
              <Text render={<p />} role="alert" variant="error">
                {refusal}
              </Text>
            )}
          </form>
        </DialogPanel>
        <DialogFooter variant="bare">
          <Button disabled={busy} onClick={props.onClose} type="button" variant="secondary">
            Cancel
          </Button>
          <Button
            aria-busy={busy || undefined}
            disabled={busy || !ready || (props.act !== "delete" && name.trim() === "")}
            form="design-act"
            type="submit"
            {...(props.act === "delete" ? { variant: "destructive" as const } : {})}
          >
            {busy || !ready ? <Spinner /> : null}
            {words.press}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
