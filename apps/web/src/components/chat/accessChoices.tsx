/**
 * What a Mate may do without asking: the choices and their words, for the composer and for the Mate's
 * settings. Apart from the composer's own control, so a page that sets the access loads no
 * composer, and the settings load this only where they show it (`LazyMateAccessSelect`).
 */
import { LockIcon, LockOpenIcon, PenLineIcon, SparklesIcon, type LucideIcon } from "lucide-react";

import { Text } from "~/components/ui/text";
import type { MateAccess } from "~/zerops/useMateRunsAs";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";

type Access = NonNullable<MateAccess["mode"]>;

const COMPOSER_ACCESS: Record<
  Access,
  { readonly label: string; readonly description: string; readonly icon: LucideIcon }
> = {
  "approval-required": {
    label: "Supervised",
    description: "Ask before commands and file changes.",
    icon: LockIcon,
  },
  "auto-accept-edits": {
    label: "Auto-accept edits",
    description: "Auto-approve edits, ask before other actions.",
    icon: PenLineIcon,
  },
  auto: {
    label: "Auto",
    description: "Supported providers approve routine actions; others still ask.",
    icon: SparklesIcon,
  },
  "full-access": {
    label: "Full access",
    description: "Allow commands and edits without prompts.",
    icon: LockOpenIcon,
  },
};

const ACCESS_MODES = Object.keys(COMPOSER_ACCESS) as Access[];

/** One access by its name. */
export function AccessWord({ mode }: { readonly mode: Access }) {
  return COMPOSER_ACCESS[mode].label;
}

/** One access by its picture. */
export function AccessMark({ mode }: { readonly mode: Access }) {
  const Mark = COMPOSER_ACCESS[mode].icon;
  return <Mark aria-hidden="true" />;
}

/** What each access allows, as every control of it lists them. */
export function AccessPopup() {
  return (
    <SelectPopup alignItemWithTrigger={false}>
      {ACCESS_MODES.map((mode) => {
        const option = COMPOSER_ACCESS[mode];
        const OptionIcon = option.icon;
        return (
          <SelectItem key={mode} value={mode} hideIndicator className="min-w-64">
            <div className="flex min-w-0 items-start gap-2">
              <span className="flex h-5 shrink-0 items-center">
                <OptionIcon className="size-3.5 text-muted-foreground" />
              </span>
              <div className="grid min-w-0 flex-1 gap-0.5">
                <span className="font-medium text-foreground">{option.label}</span>
                <Text variant="note">{option.description}</Text>
              </div>
            </div>
          </SelectItem>
        );
      })}
    </SelectPopup>
  );
}

/** A Mate's access as its settings' row has it (`MateHowItWorks`): the composer's choices and words. */
export function MateAccessSelect({
  access,
  name,
}: {
  readonly access: MateAccess;
  readonly name: string;
}) {
  return (
    <Select
      onValueChange={(mode) => {
        if (mode !== null) access.pick(mode);
      }}
      value={access.mode}
    >
      <SelectTrigger aria-label={name} className="w-auto" size="sm">
        <SelectValue>
          {access.mode === null ? "Mixed" : COMPOSER_ACCESS[access.mode].label}
        </SelectValue>
      </SelectTrigger>
      <AccessPopup />
    </Select>
  );
}
