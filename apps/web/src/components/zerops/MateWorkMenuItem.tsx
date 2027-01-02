/**
 * A Mate's open work in its row's menu: each Draft and change in review by its number and name, one
 * that waits on the reader wearing their mark, and its press opening its sheet over the view on
 * screen. It stands where the row counts work, with the row's count.
 */
import { MATE_BAR_WORDS, type MateBarRow } from "@t3tools/client-runtime/zerops/mateBar";
import { ListTodoIcon, SquareKanbanIcon } from "lucide-react";

import { useMateOpenRows } from "~/components/chat/appBar/projectTaskReads";
import { useOpenMateTasks } from "~/zerops/mateTasksAsk";
import { useOpenReview } from "~/zerops/review";

import { Loading } from "../ui/loading";
import { MenuItem, MenuItemLabel, MenuSub, MenuSubPopup, MenuSubTrigger } from "../ui/menu";
import { WaitsOnYou } from "../ui/stops";
import { Text } from "../ui/text";
import { MenuCount } from "./MenuCount";

interface MateWorkProps {
  readonly groupId: string;
  readonly mateProjectId: string;
  readonly name: string;
  readonly onLeave: () => void;
}

export function MateWorkMenuItem({ count, ...mate }: MateWorkProps & { readonly count: number }) {
  const words = MATE_BAR_WORDS.work(mate.name);
  return (
    <MenuSub>
      <MenuSubTrigger>
        <ListTodoIcon />
        {words}
        <MenuCount count={count} />
      </MenuSubTrigger>
      <MenuSubPopup aria-label={words} keepMounted width="fit">
        <Rows {...mate} />
      </MenuSubPopup>
    </MenuSub>
  );
}

function Rows({ groupId, mateProjectId, name, onLeave }: MateWorkProps) {
  const rows = useMateOpenRows(groupId, mateProjectId);
  const openReview = useOpenReview();
  const openTasks = useOpenMateTasks();
  if (rows === null)
    return (
      <div className="px-2">
        <Loading className="flex h-7 items-center" label="Reading" quiet shape="line" />
      </div>
    );
  const open = (row: MateBarRow) => {
    onLeave();
    if (row.open.kind === "change")
      openReview({ kind: "change", groupId, number: row.open.number });
    else if (row.open.kind === "task")
      openReview({ kind: "task", groupId, taskId: row.open.taskId });
    // A crew's own run is read in its Mate's conversation.
    else openTasks(mateProjectId);
  };
  // What the row counts beside these is a crew's, which only the Mate's conversation holds.
  if (rows.length === 0)
    return (
      <MenuItem
        onClick={() => {
          onLeave();
          openTasks(mateProjectId);
        }}
      >
        <SquareKanbanIcon />
        {MATE_BAR_WORDS.work(name)}
      </MenuItem>
    );
  return rows.map((row) => {
    const mark = (
      <Text className="min-w-6 tabular-nums" render={<span />} variant="meta">
        {row.number === undefined ? (
          <SquareKanbanIcon aria-hidden="true" className="size-4" />
        ) : (
          `#${String(row.number)}`
        )}
      </Text>
    );
    return (
      <MenuItem key={row.key} onClick={() => open(row)}>
        {row.waits ? <WaitsOnYou>{mark}</WaitsOnYou> : mark}
        <MenuItemLabel>{row.title}</MenuItemLabel>
      </MenuItem>
    );
  });
}
