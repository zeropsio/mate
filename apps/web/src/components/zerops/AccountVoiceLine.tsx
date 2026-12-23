import { useAccountVoice } from "~/zerops/useAccountVoice";

import { SidebarAccountLine } from "./SidebarHqStatus";

/** The account's one line (`useAccountVoice`) where it is placed: the menu's foot. */
export function AccountVoiceLine() {
  const voice = useAccountVoice();
  return (
    <div className={voice === null ? "h-2 shrink-0" : "min-h-10 shrink-0"}>
      {voice === null ? null : (
        <SidebarAccountLine
          actions={[voice.action]}
          sentence={voice.sentence}
          title={voice.title}
        />
      )}
    </div>
  );
}
