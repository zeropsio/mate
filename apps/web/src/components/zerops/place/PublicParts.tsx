/**
 * Which parts get a public address, in the *Put live* dialog before anything runs: the row's own
 * line names them, and opened, each part a visitor may reach has its switch, as a service's
 * settings have theirs (`ProductionServices`).
 */
import { listWords, oneOrMany } from "@t3tools/shared/listWords";

import { publicNames, type PublicPart } from "~/zerops/publicParts.logic";

import { Row } from "../../ui/row";
import { Switch } from "../../ui/switch";
import { Text } from "../../ui/text";
import { WhatRow } from "./WhatRow";

/** The row as the sheet holds it: its parts, or its room while HQ reads their setup. */
export interface PublicRow {
  /** `undefined` while HQ's review of the first release is read. */
  readonly parts: ReadonlyArray<PublicPart> | undefined;
  readonly onSwitch: (hostname: string, open: boolean) => void;
  /** Stands open as the dialog opens: a design state. */
  readonly opened?: boolean;
}

const lineOf = ({ visitors, public: open }: PublicPart): string =>
  !open
    ? "Only the app's other parts can reach it."
    : visitors === "yes"
      ? "Anyone with the address can open it."
      : "Mate can't tell if it answers visitors. If it does, anyone with its address can open it.";

export function PublicPartsRow({
  parts,
  onSwitch,
  opened = false,
  disabled,
}: PublicRow & { readonly disabled: boolean }) {
  const inside = (parts ?? []).filter(({ visitors }) => visitors === "no");
  return (
    <WhatRow
      defaultOpen={opened}
      held={parts === undefined}
      meta={parts === undefined ? "" : publicNames(parts)}
      title="Public address"
    >
      <div className="grid gap-1 pb-3">
        {(parts ?? []).map((part) =>
          part.visitors === "no" ? null : (
            <Row
              control={
                <Switch
                  aria-label={`Public address: ${part.hostname}`}
                  checked={part.public}
                  disabled={disabled}
                  onCheckedChange={(open) => onSwitch(part.hostname, open)}
                />
              }
              controlStays
              key={part.hostname}
              line={lineOf(part)}
              lineWraps
              size="sm"
              title={part.hostname}
            />
          ),
        )}
        {inside.length === 0 ? null : (
          <Text className="px-3" render={<p />} variant="note">
            {listWords(inside.map(({ hostname }) => hostname))}{" "}
            {oneOrMany(inside.length, "takes", "take")} no visitors, so{" "}
            {oneOrMany(inside.length, "it gets", "they get")} no address.
          </Text>
        )}
      </div>
    </WhatRow>
  );
}
