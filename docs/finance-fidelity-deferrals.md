# Finance fidelity deferrals

No open layout deferrals remain from the finance-states review round.

The two recorded gaps were closed in the QA round:

- **M3 — tablet budget rows** now label every stacked figure (`Planned`,
  `Actual`, `Left`, `Progress`) below `lg`; the 1024+ grid keeps its column
  header. There is no unlabeled band between the phone cards and the table.
- **M6 — workspace menu and invite surface** now follow the frames: the
  workspace chip opens the anchored desktop popover above `lg` (the bottom
  sheet stays the phone door), and the invite row sits inside the Members card.
  Pending _sent_ invites stay unlisted because the API returns only the
  caller's incoming invites; no rows or invitation states are fabricated.
