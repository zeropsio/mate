import { useAtomValue } from "@effect/atom-react";
import type { ResolvedKeybindingsConfig } from "@t3tools/contracts";
import { SearchIcon } from "lucide-react";
import { useState } from "react";

import { primaryServerKeybindingsAtom } from "../../state/server";
import { Card } from "../ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { Kbd } from "../ui/kbd";
import { List } from "../ui/list";
import { Row } from "../ui/row";
import { Text } from "../ui/text";
import { hostedShortcutRows } from "./KeyboardShortcuts.logic";
import { SettingsPageContainer, SettingsSection } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";

export function HostedKeyboardShortcutsPanel() {
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  return <KeyboardShortcuts keybindings={keybindings} platform={navigator.platform} />;
}

export function KeyboardShortcuts({
  keybindings,
  platform,
}: {
  readonly keybindings: ResolvedKeybindingsConfig;
  readonly platform: string;
}) {
  const [query, setQuery] = useState("");
  const rows = hostedShortcutRows(keybindings, platform, query);

  return (
    <SettingsPageContainer>
      <SettingsSection
        {...searchableSetting("keybindings")}
        headerActionWraps
        headerAction={
          <InputGroup className="w-full sm:w-56">
            <InputGroupAddon>
              <SearchIcon aria-hidden />
            </InputGroupAddon>
            <InputGroupInput
              aria-label="Search shortcuts"
              placeholder="Search shortcuts"
              type="search"
              size="compact"
              value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
            />
          </InputGroup>
        }
      >
        <Card variant="flat">
          {rows.length === 0 ? (
            <Text className="px-3 py-6 text-center" render={<p />} variant="description">
              No shortcuts match.
            </Text>
          ) : (
            <List render={<ul />}>
              {rows.map(({ command, title, keys }) => (
                <Row
                  key={command}
                  render={<li />}
                  size="sm"
                  title={title}
                  meta={
                    <span className="flex flex-wrap justify-end gap-1">
                      {keys.map((key) => (
                        <Kbd key={key}>{key}</Kbd>
                      ))}
                    </span>
                  }
                />
              ))}
            </List>
          )}
        </Card>
      </SettingsSection>
    </SettingsPageContainer>
  );
}
