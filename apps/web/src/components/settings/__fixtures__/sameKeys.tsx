/** Settings' keyboard shortcuts where two commands hold the same keys. */
import { compileResolvedKeybindingsConfig, DEFAULT_KEYBINDINGS } from "@t3tools/shared/keybindings";

import { type ShortcutActions, ShortcutLine } from "../KeybindingsSettings";
import { buildKeybindingRows, commandLabel } from "../KeybindingsSettings.logic";

const ROWS = buildKeybindingRows(
  compileResolvedKeybindingsConfig([
    ...DEFAULT_KEYBINDINGS.filter((rule) => rule.command !== "chat.new"),
    { command: "chat.new", key: "mod+k" },
  ]),
  "",
  "MacIntel",
);
const SHOWN = ROWS.filter((row) => ["chat.new", "commandPalette.toggle"].includes(row.command));
const ignore = () => {};
const ACTIONS: ShortcutActions = {
  saving: null,
  refusal: null,
  save: ignore,
  reset: ignore,
  remove: ignore,
};

export const SameKeys = () => (
  <div>
    {SHOWN.map((row) => (
      <ShortcutLine
        actions={ACTIONS}
        allRows={ROWS}
        key={row.id}
        name={commandLabel(row.command)}
        row={row}
      />
    ))}
  </div>
);
