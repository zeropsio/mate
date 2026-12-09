import { RocketIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { StepCard } from "~/components/ui/step-card";

import { definePlayground, jsxElement } from "../kitPlayground";

export default definePlayground({
  section: "step-card",
  name: "Step card",
  imports: 'import { StepCard } from "~/components/ui/step-card";',
  controls: {
    failing: { kind: "boolean", note: "something is broken: a failed card and its fix" },
    why: { kind: "boolean", note: "a line under the title" },
  },
  initial: { failing: false, why: true },
  render: ({ failing, why }) => (
    <StepCard
      action={<Button size="sm">{failing ? "Ask Gael to fix it" : "Release v0.1.5"}</Button>}
      failing={failing}
      icon={RocketIcon}
      title={failing ? "Production’s deploy failed" : "Release v0.1.5: it is ready to go live"}
      why={why ? "Production couldn't deploy v1.0.7, so v1.0.6 still runs." : undefined}
    />
  ),
  jsx: ({ failing, why }) =>
    jsxElement("StepCard", {
      failing,
      icon: "RocketIcon",
      title: failing ? "Production’s deploy failed" : "Release v0.1.5: it is ready to go live",
      why: why ? "…" : undefined,
      action: '<Button size="sm">…</Button>',
    }),
  usage: {
    do: ["Put the page's one next step above everything, its press repeating the title's verb."],
    dont: [
      "Draw a second primary button on the page.",
      "Offer a step to a reader who may not press it.",
    ],
  },
});
