import type { MessagesTimelineRow } from "./timelineRows/row";

export function keyExtractor(item: MessagesTimelineRow) {
  return item.id;
}
