/**
 * Prototype: one press gives a Mate a clean new server and keeps its conversations and unfinished
 * work. The dialog says what goes, then how HQ's operation stands step by step, then what is left
 * for the person. HQ runs it, so closing the dialog changes nothing and opening it shows the run.
 */
import { useEffect, useState } from "react";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import type { HqCleanServer } from "@t3tools/client-runtime/zerops/hq";
import { elapsedWords } from "@t3tools/shared/timeWords";

import { randomUUID } from "~/lib/utils";
import { useOfficialHq } from "~/zerops/accountHq";
import { Alert, AlertDescription } from "../../ui/alert";
import { Button } from "../../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../../ui/dialog";
import { PipelineStepList, type PipelineStepRow } from "../operation/PipelineStepList";

const STEPS = [
  ["accepted", "Save conversations and unfinished work"],
  ["stop_requested", "Stop the old server"],
  ["key_requested", "Replace the Mate's key"],
  ["import_requested", "Make a new server"],
  ["services_requested", "Put conversations and work back"],
  ["cleanup_done", "Connect"],
] as const;

function stepsOf(run: HqCleanServer, now: number): ReadonlyArray<PipelineStepRow> {
  const at = run.receipt?.at ?? {};
  const running = STEPS.findIndex(([phase]) => phase === run.phase);
  const ended = run.endedAt !== null;
  return STEPS.map(([phase, sentence], index) => {
    // HQ writes when a step ended.
    const before = STEPS[index - 1];
    const began = Date.parse((before === undefined ? run.acceptedAt : at[before[0]]) ?? "");
    const end = Date.parse(at[phase] ?? run.endedAt ?? "") || now;
    const state =
      index < running || (ended && run.failure === null)
        ? "finished"
        : index > running
          ? "waiting"
          : run.failure !== null
            ? "failed"
            : "running";
    return {
      id: phase,
      sentence,
      state,
      ...(Number.isNaN(began) ? {} : { durationMs: Math.max(0, end - began) }),
    };
  });
}

function Left({ run }: { readonly run: HqCleanServer }) {
  const { branches = [], wakes = [], stopped = 0 } = run.receipt?.newServer ?? {};
  // The sign-in's own variables and the pool's lease are written again by themselves.
  const removed = (run.receipt?.removed ?? []).filter((name) => !/OAUTH|_LEASE_TOKEN$/.test(name));
  return (
    <div className="mt-4 space-y-1">
      <p className="font-medium text-body">What is left for you</p>
      <ul className="list-disc space-y-1 pl-4 text-body text-muted-foreground">
        <li>Connect your AI subscription again.</li>
        <li>If it worked on your computer, connect that again too. It stays closed until then.</li>
        {run.keyWaits === true ? (
          <li>
            Ask an Owner to delete the old server's key. Mate refuses it already, but Zerops lets it
            change this project until then.
          </li>
        ) : null}
        {branches.map(({ repo, branch, files }) => (
          <li key={branch}>
            Unfinished work from {repo} ({files.length} files) is on the branch{" "}
            <code className="break-all">{branch}</code>. Look at it before the Mate goes on with it.
          </li>
        ))}
        {stopped > 0 ? <li>The turn that was running was stopped. Ask for it again.</li> : null}
        {wakes.length > 0 ? (
          <li>
            Planned wake-ups were not carried over ({wakes.length}). Ask the Mate to plan them
            again.
          </li>
        ) : null}
        {removed.length > 0 ? (
          <li>
            Variables removed with the old server: <code>{removed.join(", ")}</code>. Add again
            those you know.
          </li>
        ) : null}
      </ul>
    </div>
  );
}

export function CleanServerDialog({
  name,
  projectId,
  onClose,
}: {
  readonly name: string;
  readonly projectId: string;
  readonly onClose: () => void;
}) {
  const api = useOfficialHq()?.api;
  const [run, setRun] = useState<HqCleanServer | null | undefined>(undefined);
  const [pressed, setPressed] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (api === undefined) return;
    let gone = false;
    const read = () => {
      setNow(Date.now());
      api.cleanServer(projectId).then(
        (last) => {
          if (!gone) setRun(last);
        },
        () => {},
      );
    };
    read();
    const timer = setInterval(read, 1000);
    return () => {
      gone = true;
      clearInterval(timer);
    };
  }, [api, projectId]);

  // What a run left for the person stays to be read here for an hour after it ended.
  const running = run != null && run.endedAt === null;
  const recent = run?.endedAt != null && now - Date.parse(run.endedAt) < 3_600_000;
  useEffect(() => {
    if (run != null && (running || recent)) setPressed((held) => held ?? run.id);
  }, [running, recent, run]);
  const shown = run != null && run.id === pressed ? run : null;
  const pending = pressed !== null && (shown === null || running) && error === null;

  const press = () => {
    if (api === undefined) return;
    const id = randomUUID();
    setPressed(id);
    setError(null);
    api.startCleanServer(projectId, { id }).catch((cause: unknown) => {
      setPressed(null);
      setError(zeropsErrorMessage(cause));
    });
  };
  const whole =
    shown?.endedAt == null
      ? null
      : elapsedWords(Date.parse(shown.endedAt) - Date.parse(shown.acceptedAt), {
          style: "compact",
        });

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {whole !== null && shown?.failure === null
              ? `${name} has a clean server`
              : `Clean server for ${name}`}
          </DialogTitle>
          <DialogDescription>
            {whole !== null && shown?.failure === null
              ? `It took ${whole}. The old server is gone${shown.keyWaits === true ? ", its key still waits for an Owner." : " and its key no longer works."}`
              : shown !== null || pending
                ? `${name} can't be reached for about three minutes. You can close this.`
                : `Use this when somebody was on ${name}'s server. It gets a new one in about three minutes.`}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          {shown === null && !pending ? (
            <ul className="list-disc space-y-1 pl-4 text-body text-muted-foreground">
              <li>Conversations, memory, the crew and unfinished work stay.</li>
              <li>
                Everything else on the server goes, with its variables, planned wake-ups and the
                sign-in of its AI. A running turn stops.
              </li>
              <li>What was said and written while somebody was in stays as it was. Read it.</li>
            </ul>
          ) : (
            <PipelineStepList
              aria-label="Clean server"
              steps={
                shown === null
                  ? STEPS.map(([id, sentence]) => ({ id, sentence, state: "waiting" }))
                  : stepsOf(shown, now)
              }
            />
          )}
          {shown?.endedAt != null && shown.failure === null ? <Left run={shown} /> : null}
          {error === null && shown?.failure == null ? null : (
            <Alert className="mt-3" surface="tint" variant="error">
              <AlertDescription>
                {error ?? `It ended at this step (${shown?.failure?.code ?? "unknown"}).`}
              </AlertDescription>
            </Alert>
          )}
        </DialogPanel>
        <DialogFooter>
          <Button onClick={onClose} variant="ghost">
            {shown === null && !pending ? "Cancel" : "Close"}
          </Button>
          {shown?.endedAt != null ? (
            <Button onClick={press} variant="outline">
              {shown.failure === null ? "Clean it again" : "Try again"}
            </Button>
          ) : null}
          {shown === null && !pending ? (
            <Button disabled={run === undefined} onClick={press} variant="destructive">
              Give it a clean server
            </Button>
          ) : null}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
