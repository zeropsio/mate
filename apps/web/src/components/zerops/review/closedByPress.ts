/**
 * What the press under way closed. A press beside a side window closes it and then acts on what it
 * lands on; on that window's own door it would open it again at once, so nobody could close it
 * there. The door asks here first: what this same press closed stays closed.
 */
let closed: string | null = null;

const forget = () => {
  closed = null;
  window.removeEventListener("click", forget);
  window.removeEventListener("pointerdown", forget, true);
  window.removeEventListener("keydown", forget, true);
};

/** The press under way closed `key`: remembered until its click has acted, or the next press. */
export function closedByPress(key: string): void {
  forget();
  closed = key;
  // The click's last stop, once every door has heard it.
  window.addEventListener("click", forget);
  // A press that ends in no click: what follows is a press of its own.
  window.addEventListener("pointerdown", forget, true);
  window.addEventListener("keydown", forget, true);
}

/** Whether the press under way closed `key`: its door then leaves it closed. */
export function pressClosed(key: string): boolean {
  return closed === key;
}
