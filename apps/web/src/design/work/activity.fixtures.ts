import { workActivity } from "~/components/zerops/work/ActivityLine";

export const checking = workActivity(
  { busy: [{ kind: "checking", step: 2, of: 3, since: "2026-01-19T11:50:00Z" }], failed: [] },
  Date.parse("2026-01-19T11:51:20Z"),
);

export const bubbleActivity = {
  checking: workActivity({ busy: ["preview"], failed: [] }),
  failed: workActivity({ busy: [], failed: ["preview"] }),
  staging: workActivity({ busy: ["stage"], failed: [] }),
  releasing: workActivity({ busy: ["release"], failed: [] }),
};
