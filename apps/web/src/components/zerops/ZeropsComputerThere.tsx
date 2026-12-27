/**
 * What stands on the person's computer itself, which the page only promises: the question the
 * connecting line asks before it opens anything, and the sign with Stop. Drawings for the design
 * page: the program that would show them is not built.
 */
import { MonitorIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Text } from "../ui/text";

/** What the terminal shows after the pasted line did its part. */
export interface TerminalShown {
  readonly kind: "terminal";
  readonly title: string;
  readonly lines: ReadonlyArray<string>;
}

export interface SignMate {
  readonly name: string;
  /** What it has running there. */
  readonly doing?: string;
  readonly stopped?: string;
}

export interface SignShown {
  readonly kind: "sign";
  readonly system: "mac" | "windows";
  readonly mates: ReadonlyArray<SignMate>;
}

function TerminalWindow({ title, lines }: TerminalShown) {
  return (
    <Card variant="float" className="w-full max-w-190">
      <div className="border-b border-border px-4 py-2 text-center">
        <Text variant="note">{title}</Text>
      </div>
      <div className="flex flex-col gap-1 px-4 py-4 font-mono text-body">
        {lines.map((line, index) => (
          <p className="min-h-5 whitespace-pre-wrap" key={`${String(index)}${line}`}>
            {line}
          </p>
        ))}
      </div>
    </Card>
  );
}

function Bar({ children }: { readonly children: ReactNode }) {
  return (
    <div className="flex h-8 items-center justify-end gap-4 border border-border bg-card px-4">
      {children}
    </div>
  );
}

function Sign({ system, mates }: SignShown) {
  const bar = (
    <Bar>
      <MonitorIcon aria-label="The Zerops Mate Connector's sign" className="size-4" />
      <Text variant="note">14:32</Text>
    </Bar>
  );
  return (
    <div className="flex w-full max-w-120 flex-col gap-1.5">
      {system === "mac" ? bar : null}
      <Card className="self-end sm:w-100" size="md" variant="float">
        {mates.map((mate) => (
          <div className="flex flex-col gap-2" key={mate.name}>
            <Text render={<p />} variant="heading">
              {mate.stopped === undefined
                ? `${mate.name} can use this ${system === "mac" ? "Mac" : "PC"}`
                : `Stopped at ${mate.stopped}`}
            </Text>
            <Text render={<p />} variant="remark">
              {mate.stopped === undefined
                ? (mate.doing ?? "Nothing running.")
                : `Nothing ${mate.name} started here is running. What it changed or sent stays.`}
            </Text>
            <div className="flex flex-wrap gap-2">
              {mate.doing === undefined ? null : (
                <Button size="sm" variant="secondary">
                  Stop this
                </Button>
              )}
              <Button size="sm" variant="secondary">
                {mate.stopped === undefined ? `Stop ${mate.name} here` : `Let ${mate.name} go on`}
              </Button>
            </div>
          </div>
        ))}
        <div className="border-t border-border pt-3">
          <Button size="sm" variant="ghost">
            Open Your computers in Mate
          </Button>
        </div>
      </Card>
      {system === "windows" ? bar : null}
    </div>
  );
}

export function ComputerThere(shown: TerminalShown | SignShown) {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      {shown.kind === "terminal" ? <TerminalWindow {...shown} /> : <Sign {...shown} />}
    </main>
  );
}
