# The verdict

Three parts, always in this order. No single number: a handful of simulated runs can't support decimals, and a score invites people to treat it as more than it is.

## 1. Verdict

One of:

- **Likely improves:** on the main job, the PR side finished more often, or as often in clearly fewer steps or with clearly less hesitation, and the guardrail didn't get worse.
- **No clear difference:** the sides behave much the same. Often the right answer for a small PR, and fine: it means the change didn't make the job harder.
- **Likely regresses:** the PR side did worse on the main job or the guardrail.
- **No verdict:** the emulated users couldn't give one. Say why: they were blocked by something unrelated, the job couldn't be tested, or the runs disagree too much.

Judge the main job first, then let the guardrail veto: a PR that helps the main job and hurts the guardrail is "No clear difference" at best, and the report says what it traded.

### Weighing the measures

- **Finishing and understanding are separate.** When a scenario has a debrief, a run that finished but answered wrongly didn't succeed at what the PR is about. If the PR is about understanding, the debrief decides the scenario and finishing is the guardrail: "both sides finished, but 2/2 on this PR knew it changed every page, against 0/2 on trunk" is a real difference. Confidence is supporting evidence: right and sure beats right and guessing. With two runs per side, one answer either way is thin; say so.
- **A scenario that can't tell the sides apart is uninformative**, not "no difference". When the summary flags one (both sides at 100% or at 0%), leave it out of the verdict unless its debrief, milestone or steps differ, and say in the report that it couldn't tell the sides apart.
- **Running out of steps is inconclusive** unless the extra steps came from what the PR changes. Before counting it as a failure, look at where the budget went: steps spent after the milestone on the same fiddly editing on both sides say nothing about the PR. List it in the report as "ran out of steps", never folded into "gave up".
- **The milestone splits finding from doing.** If the PR changes how people find something, compare steps to the milestone and how many runs reached it; steps after it are mostly the task itself.
- **Unsure notes are a pointer, not a measure.** Read the notes the summary counts as unsure on each side; quote them if they show something, but never report the count as a result.
- **Motion isn't evaluated.** Runners see still screenshots. If the change involves motion (a transition, an animation, a view transition), the verdict covers only what still screens show, and the verdict line says "Motion: not evaluated". If motion is the PR's main point, that's usually a reason for "No verdict" or for Humans.

## 2. Evidence

**Low, Medium or High**, from how much the runs agree and how big the difference is, with the counts beside it so anyone can judge:

- **High:** every run on each side behaved alike, and the difference is large (for example 4/4 done vs 1/4, or half the steps).
- **Medium:** most runs agree, or the difference is clear but modest.
- **Low:** the runs are split, the difference is a step or two, or a check couldn't be run.

An emulated user that said "success" when the check failed counts as a failure, and is worth a line in the report: it usually means the interface told them something misleading.

## 3. Humans

This is not a default, and not a barrier for small PRs. Most results end with **Humans: not needed**. Speed is the point of the tool.

Flag **⚑ Needs humans** only when both are true:

- **The PR might be on to something:** the verdict is "Likely improves", or it's split in a way that suggests promise.
- **And emulated users can't settle it,** because:
  - it moves the cheese: an experimental change to something people have used for years, where habit, trust or surprise matter and emulated users have no habits;
  - the outcome depends on how it feels or looks (clutter, confidence, delight), not on whether the job gets done;
  - the emulated users were confused by meaning (what a word or icon is for) rather than by finding things, and real people may read it differently;
  - novice and experienced personas reach opposite results;
  - it needs a screen reader or keyboard-only pass that goes beyond what an automated check sees.

Say which reason, in one line, and what a human session should look at (the scenarios to use come with the report).

**A low result does not go to humans.** If the PR side does worse or no better, the useful conclusion is about the PR, not about more testing: suggest what to change, or a different direction, or that closing the PR is reasonable. Say which, plainly, in one or two lines, pointing at the clip where it shows.
