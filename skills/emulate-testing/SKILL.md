---
name: emulate-testing
description: Run Emulated testing on a Gutenberg branch or PR against trunk, with simulated users who see only screenshots. Reads the issue the PR closes, takes scenarios and personas from it and from the person, invents the rest, runs each on fresh realistic WordPress sites without knowing which side is which, and reports a verdict, evidence and whether real people are needed, with side-by-side clips and a comment ready to paste into GitHub. Use when someone asks to test, sanity-check or emulate-test a PR, branch or flow, asks whether a change actually helps users, or wants usability evidence for a small change. Not a replacement for user testing.
---

# Emulated testing

Emulated testing fills the space between no testing at all and a real user test. Simulated users try the job a PR sets out to improve, on trunk and on the PR, and you report what happened. It's quick enough to run on small PRs, which is where it's most useful: today those ship on a designer's instinct alone.

**Say this every time, first, before anything else, in one line:** "Emulated test: simulated users, not real people. It helps us be data-informed; it doesn't replace user testing." Then get on with it.

**Paths.** The engine is two folders above this skill's directory, in `engine`. This skill may be reached through a symlink, so resolve the real path before using it: `realpath "<this skill's directory>/../../engine"`. Call the result `ENGINE` below. If `ENGINE/node_modules` is missing, run `npm install` there first (Playwright and WordPress Playground; Playwright's Chromium must be installed too: `npm exec --no -- playwright install chromium` in `ENGINE`).

**Speed is the point.** A typical test is three scenarios, two runs each per side: twelve runs, in parallel, about ten minutes. Don't add ceremony: one quick confirmation of the scenarios, then run.

## 1. Find what's being tested

Default: the current branch in the current Gutenberg checkout, against trunk. The person may instead name a PR number (check it out, or use its Playground link if they say so), or a public prototype URL (Spacefast and similar) to compare against the same flow on trunk; for a URL, `runs` can point a side at it by setting `"url"` in place of `"gutenberg"` (see step 4).

Read, in parallel:

- the PR (`gh pr view <n> --repo WordPress/gutenberg`) or, with no PR yet, the branch's commits and diff against the merge-base;
- the issue it closes (`gh issue view <n> --repo WordPress/gutenberg --comments`);
- anything the person has said in this conversation about users or this flow.

Then check whether the change involves motion. Runners see still screenshots, so motion is never tested, and the report must say so:

```bash
git -C <checkout> diff "$(git -C <checkout> merge-base origin/trunk HEAD)" -- '*.js' '*.ts' '*.tsx' '*.css' '*.scss' | grep -E '^\+.*(transition|animation|@keyframes|framer-motion|useReducedMotion|prefers-reduced-motion|startViewTransition|view-transition)'
```

Any match means the report's verdict line carries **Motion: not evaluated** (see [references/report.md](references/report.md)).

## 2. Job, scenarios, personas

Follow [references/scenarios.md](references/scenarios.md). In short: the person's hints first, then the issue's scenarios and personas, then your own, up to three (main job, variation, guardrail), each with a persona, a task worded so it doesn't give the answer away, and a success check where the outcome shows in the site's data. At least one scenario must be able to tell the sides apart. Add a **debrief** question when the PR is about understanding (what changed, where, whether it's saved or public), and a **milestone** when reaching the right place is the part the PR changes.

Show the person the plan in a compact list (job; each scenario with its source tag `person`, `issue` or `invented`; the persona in a few words) and ask once: "Run these?" If they've said to just run it, don't ask.

## 3. Prepare both sides

Run these in parallel, in the background where they're slow:

- **The base site:** `node ENGINE/site.mjs base` (seconds; cached).
- **Trunk:** `node ENGINE/site.mjs baseline --repo <checkout>` prints the path of Gutenberg built at the merge-base with `origin/trunk`, building it first if needed. The first build of a merge-base takes several minutes; later tests reuse it. Run it in the background and carry on.
- **The PR side:** the checkout itself, which must be built and current. If `npm start` isn't running, check whether `build/` is older than the branch's last source change, and run `npm run build` if it is. Never test a stale build: say so and build.

If the PR changes something behind a Gutenberg experiment, list the experiment's option key under the side's `experiments`.

## 4. Run blind

Make a test folder in the checkout: `.emulated-testing/<YYYY-MM-DD>-<short-slug>/`, and make sure `.emulated-testing/` is in `.git/info/exclude` (add it if not; never in `.gitignore`). Write `plan.json` there; its shape is at the top of `ENGINE/runs.mjs`. Label the sides "Trunk" and "This PR".

```bash
node ENGINE/runs.mjs new       --root <test> --plan <test>/plan.json
node ENGINE/runs.mjs up        --root <test>
node ENGINE/runs.mjs preflight --root <test>
```

**Look at every image in `<test>/preflight/` before starting any runner.** Each shows one scenario's start screen on both sides. Confirm the sides start from the same state, apart from what the PR changes, and that the task can be done from there. If a screen is wrong (a setup that didn't take, a missing panel, a page still loading), fix the plan and start over with a fresh test folder; never run on a broken start.

Then start **every run as its own subagent, all in one message**, with the prompt in [references/runner.md](references/runner.md), filling in only the run folder and the path to `act.mjs`. Never tell a runner about the PR, the issue, the side, or other runs. If more than about twelve runs are planned, start them in batches of twelve.

Then wait for them all, in the background, and carry on once it prints:

```bash
node ENGINE/runs.mjs wait    --root <test>
node ENGINE/runs.mjs down    --root <test>
node ENGINE/runs.mjs summary --root <test>
node ENGINE/runs.mjs clips   --root <test>
```

`down` checks each run's site and stops it. A run whose runner crashed or never ended: `down --force --runs rNN`, and leave it out of the counts.

## 5. Read the results

`summary.json` has, per scenario and side: runs done (by the check where there is one), median steps, steps to the milestone and after it, debrief answers and confidence, runs that gave up or ran out of steps, backtracks, false successes (said success, check failed), actions that didn't go through, and every think-aloud note with its screen. The printed table ends with flags: scenarios that can't tell the sides apart, and a count of notes that sound unsure (a pointer to which notes to read first, not a measure).

Debrief answers scored `judge` are listed with the run id only, not the side. Judge each against the scenario's note before you look at which side it was, write them to `<test>/judged.json` as `{ "r03": true, "r07": false }`, and run `summary` again.

Read the notes and the runners' three-line replies, and look at the last screenshots of failed runs (`runs/rNN/shots/`) to see where they stopped. Watch for problems with the test itself rather than the PR (a crash, a missing page, a task worded so it gave the answer away, an action that didn't go through because of the tool) and say so if you find one.

Then decide the verdict with [references/verdict.md](references/verdict.md): **Verdict**, **Evidence**, **Humans**. Humans is "not needed" in most cases; a poor result means rethink or close, not more testing.

## 6. Report

Follow [references/report.md](references/report.md): send the clips as files, then end your reply with the GitHub comment in one copyable `markdown` block, with a `[test-video: <file>]` placeholder wherever a clip goes. Open the clips folder in Finder so the person can drag the videos in. Don't post anything to GitHub yourself.

## Honesty rules

- The opening line, every time. The report's header and details carry the same message.
- Never present emulated user results as user research, and never round them up: "3 of 4 runs", not "75% of users".
- Report what the runs show, including a result the person won't like, and say when the test itself is the problem.
- When a check and a runner disagree, the check wins.
