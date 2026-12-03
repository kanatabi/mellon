# Finance fidelity deferrals

Known gaps left on `feat/portal-fidelity-finance-states` after the review round.
They are recorded here so they are not mistaken for completed frames.

## M3 — 768–1023 budget rows stack unlabeled figures

`budgetNarrow` switches at `max-width: 767px`. Between 768 and 1023 the desktop
table branch renders at its `lg:` layout breakpoint boundary, so its numeric
cells wrap into a stack without the column labels that only appear at `lg`.
The phone cards and the 1024+ table are correct; the tablet band is a deferred
layout gap, not a silent pass.

## M6 — invite frame stays the inline Settings card

The `Invite someone` frame is implemented as the inline Settings card, not as a
standalone surface. The honest data omissions remain: the API returns only the
caller's incoming invites, so pending sent invites cannot be listed, and no
extra rows or invitation states are fabricated. The workspace menu also remains
the existing sheet rather than the desktop anchored popover.
