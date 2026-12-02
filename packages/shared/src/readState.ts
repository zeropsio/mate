/** Whether a reader has completed its first read. */
export type ReadState = "pending" | "answered" | "failed";

/** A failed refresh keeps a previously observed answer. */
export function nextReadState(state: ReadState, event: Exclude<ReadState, "pending">): ReadState {
  return state === "answered" ? state : event;
}
