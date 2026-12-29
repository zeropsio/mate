/**
 * When an open text ends, one law: when she begins something else in the design, never because the
 * keys went somewhere. Her words losing the keys (the panel, a list, the link card, another window)
 * ends nothing; what she typed is saved then. A press in a floating layer (a list, a picker, a
 * menu) is never a beginning: the press that opened it decided.
 */
export type TextAct =
  /** A key in her words that the frame says ends them: Escape, Enter where Enter ends, Tab. */
  | { readonly kind: "key"; readonly key: string }
  /** Her words lost the keys. */
  | { readonly kind: "left" }
  /** A press, by where it lands: in the design, in a floating layer, or outside the design. */
  | { readonly kind: "press"; readonly at: "design" | "floating" | "outside" }
  /** Something else begun in the design: its own act says it (a tool, a choice, Undo pressed). */
  | {
      readonly kind: "begin";
      readonly what: "canvas" | "tool" | "choice" | "undo" | "column" | "panel" | "design";
    };

const ENDING_KEYS = new Set(["Escape", "Enter", "Tab"]);

export function textEnds(act: TextAct): boolean {
  switch (act.kind) {
    case "key":
      return ENDING_KEYS.has(act.key);
    case "left":
      return false;
    case "press":
      // In the design, its own acts say what begins (`begin`); outside it, she has left it.
      return act.at === "outside";
    case "begin":
      return true;
  }
}

/** Where a press lands, for `textEnds`: a floating layer (`data-floating-layer`), the design, or outside. */
export function pressAt(
  target: EventTarget | null,
  design: Element | null,
): "design" | "floating" | "outside" {
  if (!(target instanceof Element)) return "outside";
  if (target.closest("[data-floating-layer]") !== null) return "floating";
  return design !== null && design.contains(target) ? "design" : "outside";
}
