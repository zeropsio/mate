# Designs: places where a person can lose work, with tests

This is for the agent that works on Designs with Aleš. We went through Designs after the changes of 28 December that give each conversation its own copy of a design (`e10d2b32604..c8a49729fd0`). Below are 11 findings, sorted by what a person loses. Each has a failing test.

- **We have changed nothing in Designs and will not.** Which ones to repair, in what order and how is up to you and Aleš. If something below is meant to be that way, drop it.
- **Read and run at** `9c16a8894ff` (main, 28 December, 21:18). Line numbers are of that commit.
- **Tests, not a live Mate.** We tried none of this in a browser, on a running Mate or with a real agent. How often a person meets each one is not known.
- **Finding 1 is the urgent one.** It came with those changes and is in released Mates since v0.16.1195.

Ana and Ben are two people. Each has the design open at their own Mate, called Juno (Ana's) and Mira (Ben's).

Short paths: `server/` = `apps/server/src/zerops/design/`, `shared/` = `packages/shared/src/design/`, `web/` = `apps/web/src/components/zerops/designs/`.

## Get the tests

They are on the branch `wip/designs-findings` of `zeropsio/mate`, 22 files named `designs-finding-<number>-….unit.test.ts`. The branch only adds these files and this text. It is not meant to be merged: the checkout below stages the files on your branch, so do not commit them.

```sh
git fetch origin wip/designs-findings
git checkout origin/wip/designs-findings -- $(git diff --name-only 9c16a8894ff origin/wip/designs-findings)

(cd packages/shared && npx vp test run --config ../../vite.config.ts --dir . src/design/designs-finding src/design/io/designs-finding)
(cd apps/server && npx vp test run --config ../../vite.config.ts --dir . src/zerops/design/designs-finding)
(cd apps/web && npx vp test run --project unit --project unit-isolated designs-finding)
```

A red test shows the fault. The green ones beside it are controls: near cases that work today and should stay green. The server tests of findings 1, 5, 6 and 10 wait in real time, so that run takes several minutes.

## What a person loses for good

### 1. An agent whose message names no design overwrites what a person just typed, and nobody is told

**What happens:** Ana writes to the agent "Make the home page of the Shop design longer". The message does not hold the design's folder, so the conversation gets no copy. The agent finds the page itself and writes it with a script straight into `design/shop/`. While it worked, Ana changed the headline from "Old" to "New". Her headline is gone and her canvas says nothing. If she drew a box instead, the box goes too, but Ana is told about that one.

**Why:** `server/ProjectDesigns.ts:1778`. A write in the design's own folder counts as one from outside: `judged` is `null` and the whole text is taken as it stands. That holds for a hand in the shell. Here it is an agent that never got a copy.

**On the last commit before them** (`e10d2b32604`) both the headline and the box stayed in the same scenario.

**Test:** `server/designs-finding-01-no-copy`

**Please check too:** the guard that refuses an agent's stale write asks `pageAt` (`server/ProjectDesigns.ts:5083`), which knows only paths under `design/`. A page in a conversation's copy under `.drawing/` is therefore never guarded. Is that intended, now that the copy is judged when it is taken in?

### 2. Undoing "new page" removes the page together with a colleague's work

**What happens:** Ana makes a page and draws a box on it. Ben colours the box and this is saved. Ana presses undo until she reaches the making of the page. Her Mate tells her the page stays because somebody worked on it, yet the page disappears for everybody, also from the project. The same happens when Ben's change was a class or an attribute of the box. When he changed the words, the page rightly stays.

**A day later:** Ben changed words on Ana's page, Ana undid the making of it together with a change on another page, and the page rightly stayed. The next day anybody adds a title to that page and takes it back. The page disappears, with Ben's words.

**Why:** whether the page stands is decided from the steps still at hand, and the one that keeps it is missing. In the first case `knownFor` (`shared/ops.ts:3546`) leaves out Ben's saved step. In the second `keptAfter` (`shared/ops.ts:1974`) has shortened the log.

**Tests:** `server/designs-finding-02-undo-of-a-made-page`, `server/designs-finding-02-undo-of-a-made-page-next-day`

### 3. The last words typed on a page are lost when a colleague deletes that page

**What happens:** Ana is typing in a line and Ben deletes the whole page. The canvas says "Someone deleted this line. What you write is kept." When she finishes, nothing is offered back and the words are gone. When Ben deletes only the line, it works.

**Why:** `web/canvas/TextEditor.tsx:287` offers `theirs: both?.text ?? laid.text`. For a page that is gone, `bringsBack` (`web/designSession.ts:1812`) accepts only `theirs === ""`, so the offer is dropped without a word.

**Test:** `web/canvas/designs-finding-03-typing-on-a-deleted-page`

### 4. Two changes of one note at the same time: one is lost, or a reply lands under another note

**What happens:**
- Ana writes on in a note while Ben ticks it Done. Only the later of the two stays. The same goes for moving a note while somebody writes in it.
- Ana deletes a note while Ben replies to it. His reply appears under a different note. If the design has no other note, the reply is gone.
- Two replies with the same time, for example from two agents that write whole minutes: only one stays.

**Why:** the words, Done and the place of a note are folded as one value. For a note taken away, the rule made for a renamed group (`shared/ops.ts:4257`) moves what is left in it to another item, here to another note. A reply is known only by its time. `shared/join.ts` handles all three correctly.

**Tests:** `shared/designs-finding-04-note-words-and-done`, `…-04-reply-to-a-deleted-note`, `…-04-replies-in-one-millisecond`

## What ends up with the wrong person

### 5. After a lost connection, steps of two people go out under one name

**What happens:** Ana and Juno's agent both change a page while Juno is offline. When it is back, both steps arrive at Mira as the work of whoever was last. If that was the agent, Mira's own agent may write over Ana's words as if no person had made them. If it was Ana, a third person is told that she changed what the agent changed.

**Why:** `server/ProjectDesigns.ts:4645` takes one author for the whole file, `of.at(-1)?.by`, and the receiving side (`:4968`) gives it to every step.

**A possible way:** the author with each step. We have not checked whether HQ lets a new field in this message through.

**Test:** `server/designs-finding-05-author-after-an-outage`. The cases named "outage" show it. The other cases are not part of this finding: "live" is the same without an outage, and "one tick" imitates HQ joining two messages under the later author, so a repair of the resend alone need not turn it green.

### 6. A conversation that only read a design takes it into its own Draft

**What happens:** conversation A draws the design. Conversation B, which has a Draft with code, only reads its copy, or its Edit there fails. The design then goes into B's Draft, loses its own Merge and waits for somebody else's code. The other way round, when B really writes its copy with a script that does not name the path, the design gets no Draft at all.

**Why:** `drawingIn` (`server/ProjectDesigns.ts:5265`) counts a call that only names the design whenever the design was touched since the last pass. For an Edit, `wrote` (`server/Designs.ts:2720`) is true even when the call failed. `draftOf` (`server/ProjectDesigns.ts:3557`) then picks the Draft of the last conversation counted.

**A possible way:** count the conversation at the moment a step is taken from its copy, which now exists. That would cover the script too.

**Tests:** `server/designs-finding-06-draft-of-a-reader`, `…-06-draft-of-a-reader-when`. A failed Edit shows it every time. A plain read shows it only when it comes within about a second of the drawing.

## Less common, or can be taken back

### 7. Going back to an older step in History deletes newer notes

The preview shows the design with today's notes. After "bring back" the notes are gone, also those of others. Undo returns them. `bringStepBack` (`web/panel/DesignInTime.tsx:340`) writes the old `design.json` as it was, while the preview uses `withNotesOf` (`:214`).

**Test:** `web/panel/designs-finding-07-history-and-notes`

### 8. What is chosen moves to a neighbouring element

- Ana has elements chosen on two pages. Ben inserts a line on the second one, and her colour lands on the neighbour of the element she chose. The new state follows `selection.nodes` but not `selection.also` (`web/designSession.ts:2952`).
- Ana is renaming the second of three identical layers and Ben deletes the first. The name goes to another layer.
- Ana's Mate is away, and meanwhile the element she chose is deleted and an identical one is put there. When the Mate is back, the new one is chosen.

For the second and third we have the failing test but did not look for the cause.

**Tests:** `web/designs-finding-08-chosen-on-two-pages`, `web/layers/designs-finding-08-rename-a-layer`, `web/designs-finding-08-chosen-while-away`

### 9. Undo of a font, a theme or a renamed colour does nothing once it is saved

Affected: adding or removing a font or a theme, a dark value where there was no dark theme, and a script file replaced as a whole. When the rename of a colour is taken back, the page returns to the old name but the theme keeps the new one, so the page uses a colour that does not exist. Undo of a single value works.

These changes are written as one `whole` step. Its undo only leaves the step out (`shared/ops.ts:4512`), but the saved text it then starts from already holds the change.

**Tests:** `server/designs-finding-09-undo-of-a-whole-write`, `web/system/designs-finding-09-undo-of-a-rename`

### 10. Designs that open empty or do not arrive

- **400 or more other files in a design's folder**, such as an icon set in a format Designs ignore: the design opens empty and says nothing. The project still holds the pages. `server/designRead.ts:293` counts every file before it looks at its kind; `server/ProjectDesigns.ts:1167` counts only the kinds it knows.
- **A design that is only on main**, with no branch of its own, never reaches a Mate that is new to the project. `tipsOf` (`server/designGit.ts:657`) then runs `git log` with no commit named, and git fails with "your current branch 'main' does not have any commits yet".

**Test:** `server/designs-finding-10-server`, cases `D-ROW5a` and `D-NEW`.

### 11. The finished site and the React code differ from what Play shows

We have failing tests here but did not look for the causes.

- **A page saved as `index.html`** is missing from the public link and the downloaded folder, because the opening page of the site takes its name.
- **A button or link to a place in a page** (`cart.html#total`, `cart.html?x=1`, `my%20cart.html`) works in Play and does nothing in the downloaded folder.
- **Two checkboxes with one name:** in React both are ticked when one is, and a line shown on a condition appears when it should not. A condition in Play ignores upper and lower case, in React it does not.
- **Spaces and line breaks inside `<pre>`**, which is not about export: a change of only those is dropped without a word, both from an agent's write and from typing on the canvas.

**Tests:** `shared/io/designs-finding-11-page-called-index`, `shared/io/designs-finding-11-ways-to-a-place`, `web/io/designs-finding-11-react-conditions`, `shared/designs-finding-11-blanks`

## Small ones, one line each

- Drawn while the Mate is away, tab of the design closed and opened again in the same page: the drawing is not shown or sent until the page is reloaded. Test: `web/canvas/designs-finding-12-tab-closed-while-away`.
- Two different pictures with the same long name put in at two Mates at once: only one stays. Test: `server/designs-finding-10-server`, case `D-ROW3 long`.
- "Bring it in" can report success although the page did not arrive; a second press helps. Same file, case `D-ROW9`.
- "Shop" says "Merging" while its duplicate "Shop 2" merges. Same file, cases `D-ROW10`.

## One thing findings 2, 5 and 9 share

What a save, the shortened log or a resent message leaves out is exactly what the shared rule later needs to decide what stands and whose it is. It may be worth looking at them together before repairing each one.
