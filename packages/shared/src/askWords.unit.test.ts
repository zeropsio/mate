import type { RequestAsk } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { askQuestion } from "./askWords.ts";

// witness: packages/shared/src/askWords.ts |       return originAskQuestion(ask.url, ask.ref); →       return ask.reason;
it("SH-ASKWORDS: What a Mate asks reads as a question of its own kind, never as the reason it asks for; breaks: Needs you says why the Mate asks and not what", () => {
  const reason = "You asked to check the address.";
  const asks: ReadonlyArray<[unknown, string | null]> = [
    [
      { kind: "origin", url: "https://gitlab.com/acme/shop.git", repo: "app", reason },
      "Keep the code of gitlab.com/acme/shop in Mate?",
    ],
    [
      { kind: "origin", url: "https://github.com/acme/shop.git", repo: "app", reason },
      "Where do you keep the code of github.com/acme/shop?",
    ],
    [{ kind: "mirror", repo: "app", reason }, "Can you connect app to GitHub?"],
    [
      { kind: "vault", key: "STRIPE_KEY", label: "Stripe key", reason },
      "Can you add Stripe key to the vault?",
    ],
    [
      { kind: "vault", key: "MAIL_USER", label: "Your Gmail address", reason },
      "Can you add your Gmail address to the vault?",
    ],
    [
      { kind: "secret", key: "STRIPE_KEY", reason, environment: { name: "Stage" } },
      "Can you add STRIPE_KEY to Stage?",
    ],
    [{ kind: "board", title: "Add a cart", brief: reason }, "Put “Add a cart” on the Board?"],
    [
      { kind: "board-plan", tasks: [{ title: "Add a cart" }, { title: "Add a total" }] },
      "Put 2 tasks on the Board?",
    ],
    [
      { kind: "approval", requestKind: "command", detail: "Bash: rm -rf dist" },
      "May I run “rm -rf dist”?",
    ],
    [
      { kind: "approval", requestKind: "file-change", detail: 'Edit: {"file_path":"src/a.ts"}' },
      "May I change src/a.ts?",
    ],
    [{ kind: "question", questions: [{ question: "Which region?" }] }, "Which region?"],
    [
      {
        kind: "question",
        questions: [
          {
            question:
              "#4's Preview failed for a reason that has nothing to do with the new file: the app's own setup has no web port. Right now it doesn't really run. How should I handle #4?",
          },
        ],
      },
      "How should I handle #4?",
    ],
    [{ kind: "start" }, null],
  ];
  for (const [ask, words] of asks) expect(askQuestion(ask as RequestAsk)).toBe(words);
});
