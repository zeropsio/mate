# Project page looks

- Open `/design-project-home.html?state=overview-wizzard` in light at 1440 × 1000 and 390 × 1000.
  The pill stands above the page with Wizzard lit and carries the Board with its count of one;
  its press stays on this Overview, and Amos's part opens Amos's chat in one press. Overview
  leads back to the list. The project head has no Board press and no actions menu. All six tabs
  use plain labels. Open #3 opens that change's Board sheet. Production starts with the Live phase
  mark and shows its version and date. The whole Amos card goes to Mate settings. Access shows
  faces, Code names its repositories and Spend shows the last 30 days. The two desktop doors share
  the Mate columns. At 390 px the step action sits below its text and all three doors share one
  card.
- `state=overview-harbor` prioritizes “Production is down” and “Ask Juno to fix it”. Places lists
  Dev, then each Stage, then Production. Dev leads with the In progress mark, names its Mates
  and open Drafts, says its cost for the last 30 days and opens Places. The Stage and Production
  rows lead with the Merged or Live phase mark, each with its cost at the head of its totals
  line. Production says “Down · the last deploy
  failed” and Stage EU names the deploying branch and commit. Look for one standing on each Mate
  card and one Code door with the repository that needs attention first.
- `state=overview-fresh` has “Not live yet” on the Production row and one dashed “Add a Mate” slot.
  `state=overview-reader` keeps the Places, Mate and Access doors. Both settle without a next step.
- `state=overview-unavailable` shows “Places are unavailable”, “Mates are unavailable” and
  “Repositories are unavailable” after the project read settles.
- On `/design-project-load.html?state=slow`, the Places, Mate and door skeletons hold while
  Work still loads. The step “v0.2.0 is ready to go live” and the first real rows appear together.
- `places-wizzard`, `mates-wizzard`, `access-wizzard`, `code-wizzard` and `general-wizzard` show
  the same pill and header. General shows Wizzard's name with Rename… and, at its foot,
  Delete project…, which opens the delete page. `mate-harbor` is Finch's settings: the pill names Finch, where Overview's names Juno.
  Mates lists Amos. Access lists the project's 17 people above Merging.
- For a signed-in local look, set `VITE_HQ_ORIGIN` to the project's Mate HQ before starting
  `vp run dev`. Open `/group/<groupId>/settings` and follow the step's verb, a place, a Mate card
  and the three doors. Choose Access and reload. The
  address keeps Access selected. Check the people and Merging at phone width.
- Open a matching GitHub return at `/group/<groupId>/settings?mirror=<groupId>&repo=<name>`.
  Code opens its repository picker and the address becomes `?tab=code`. Reload keeps Code open.
