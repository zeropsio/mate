# Project page looks

- Open `/design-project-home.html?state=overview-wizzard` in light at 1440 × 1000 and 390 × 1000.
  The pill stands above the page with Wizzard lit and carries the Board with its count of one;
  its press stays on this Overview, and Amos's part opens Amos's chat in one press. Overview
  leads back to the list. The project head has no Board press and no actions menu. All six tabs
  use plain labels; under the row the open tab's line says what it holds, and hovering another
  tab says what that one holds. Open #3 opens that change's Board sheet. Where it runs lists Dev (“1 Mate · 1
  Draft open”) and Production with the Live phase mark, v0.1.0 and its date, and under it its one
  working address, weather.example.test, opening the site. No place names a cost. Four doors
  follow: Mates with Amos's face and “1”, People “17 with access”, Code naming weather and Cost
  “$2.76 last 30 days”; Mates opens the Mates tab, People Access, Code Code and Cost Places. At
  1440 px the doors stand two by two; at 390 px they stand in one column and the step action sits
  below its text.
- `state=overview-harbor` prioritizes “Production is down” and “Ask Juno to fix it”. Where it runs
  lists Dev, then each Stage, then Production, each opening its place in Places. Dev leads with
  the In progress mark and says “7 Mates · 5 Drafts open”. The Stage and Production rows lead
  with the Merged or Live phase mark. Production says “Down · the last deploy failed” and shows
  no address, since none works; Stage EU names the deploying branch and commit. The Code door
  names the repository that needs attention first and Cost says “$196.60 last 30 days”.
- `state=overview-fresh` lists Dev alone with “No Mates yet”; its doors say “No Mates yet”, “No
  repository yet” and “Nothing spent yet”, with no Mate card or Add a Mate slot.
  `state=overview-reader` keeps Where it runs and the four doors. Both settle without a next step.
- `state=overview-setup` keeps the step, then Wizzard's own failed Stage setup in one card, its
  cause and Dismiss, then Where it runs and the four doors, at 1440 and 390 px.
- `state=overview-unavailable` shows “Places are unavailable”, “Mates are unavailable” and
  “Repositories are unavailable” after the project read settles.
- On `/design-project-load.html?state=slow`, the place and door skeletons hold while
  Work still loads. The step “#3 is ready to try” and the first real rows appear together.
- `places-wizzard`, `mates-wizzard`, `access-wizzard`, `code-wizzard` and `general-wizzard` show
  the same pill and header. General shows Wizzard's name with Rename… and, at its foot,
  Delete project…, which opens the delete page. `mate-harbor` is Finch's settings: the pill names Finch, where Overview's names Juno.
  Mates lists Amos. Access lists the project's 17 people above Merging.
- For a signed-in local look, set `VITE_HQ_ORIGIN` to the project's Mate HQ before starting
  `vp run dev`. Open `/group/<groupId>/settings` and follow the step's verb, a place
  and the four doors. Choose Access and reload. The
  address keeps Access selected. Check the people and Merging at phone width.
- Open a matching GitHub return at `/group/<groupId>/settings?mirror=<groupId>&repo=<name>`.
  Code opens its repository picker and the address becomes `?tab=code`. Reload keeps Code open.
