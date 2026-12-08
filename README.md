# Emulated testing

Quick emulated tests for Gutenberg PRs. Simulated users who see only screenshots try the job a PR sets out to improve, on trunk and on the PR, without knowing which is which. You get a verdict, the evidence behind it, whether real people are needed, side-by-side clips, and a comment ready to paste into the PR.

**It is not user testing and doesn't replace it.** It fills the space between no testing at all and a real user test, so that small PRs get some evidence beyond a designer's instinct. It says so every time it runs.

## Use

In a Claude Code chat inside a Gutenberg checkout, on the branch you built, run `/emulate-testing`, or ask in your own words:

> Emulate-test this. We often hear people can't find how to set their homepage.

Claude reads the PR and the issue it closes, proposes three scenarios (taking any from the issue and from what you said), asks once, then runs them. A typical test is twelve runs in parallel and takes about ten minutes; the first test on a new trunk merge-base also builds trunk, which takes longer. The result arrives in the chat: clips, a verdict, and the PR comment in a box you can copy, with a `[test-video: …]` placeholder where each video goes.

## Install

In Claude Code:

```
/plugin marketplace add Automattic/emulated-testing
/plugin install emulated-testing@emulated-testing
```

You also need Node 20 or later, ffmpeg, and the GitHub CLI signed in (`gh auth login`). The first test installs the engine's packages and Playwright's Chromium, and builds trunk, which takes several minutes; later tests start straight away.

## Develop

Clone the repository and link the skill into your personal skills instead of installing the plugin, so every new chat picks up your changes:

```bash
git clone https://github.com/Automattic/emulated-testing.git
ln -s "$PWD/emulated-testing/skills/emulate-testing" ~/.claude/skills/emulate-testing
cd emulated-testing/engine && npm install && npm exec --no -- playwright install chromium
```

Don't have both the link and the installed plugin, or the skill is listed twice.

## What it does

1. **Scenarios:** your hints first, then the issue's scenarios and personas, then its own: a main job, a variation and a guardrail.
2. **Sites:** a fresh WordPress Playground site per run, all cloned from one base: WordPress 7.2, the Ipsum theme and its images, and realistic content for a small furniture studio. No lorem ipsum: rough edges show up with real content. Trunk is Gutenberg built at the merge-base; the PR side is your checkout.
3. **Preflight:** each scenario's start screen on both sides, side by side, checked before any runner starts.
4. **Blind runs:** one subagent per run, which sees the page only as 1280×800 screenshots, taken once the screen stops changing, and acts through `engine/act.mjs`. Every run is recorded.
5. **Checks:** success is checked in the site's data where possible, not taken from the emulated user's word. A scenario can also have a hidden milestone (the moment a run reaches the right place, so finding it is counted apart from doing the task) and a debrief question asked after the run, for PRs where finishing isn't the point: did they know what they changed?
6. **Report:** verdict (likely improves, no clear difference, likely regresses, or no verdict), evidence (low, medium, high, with counts), and humans (rarely needed: only when a promising change can't be settled by emulated users). Clips cut the waiting out, paint a cursor, and put trunk and the PR side by side.

## Engine

| Script | Does |
| --- | --- |
| `site.mjs` | Builds the base site, builds trunk at the merge-base, starts and stops run sites, reads their state. |
| `runs.mjs` | Plans shuffled, numbered runs, starts their sites, shows their start screens, waits for them, checks and stops them, sums up, and cuts clips. |
| `act.mjs` + `browser.mjs` | The screenshot-only browser a runner uses. |
| `clips.mjs` | One run, or two side by side, as a small MP4 for GitHub. |

Requires Node 20+, ffmpeg, the GitHub CLI (`gh`, signed in, to read PRs and issues), and `npm install` in `engine/` (Playwright and WordPress Playground CLI). Base sites and trunk builds are cached in `~/.cache/emulated-testing/`. Tests are written to `.emulated-testing/` in the checkout, which is excluded from git locally.

## Known limits

- Desktop only (1280×800) for now.
- Native dropdown lists are drawn in the page, since headless screenshots don't show them; they look a little different from the system's.
- Links that open a new tab open in the same tab, so each run is one video.
- Emulated users see still screenshots, so motion (transitions, animations) isn't tested; the report says so when a PR touches it.
- Emulated users read every label, never get tired, and have no habits. They can't tell you how a change feels, or how it lands with people who've used WordPress for years.

## Licence

Copyright (C) 2026 Automattic. Emulated testing is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 2 of the License or (at your option) any later version. It is distributed in the hope that it will be useful, but without any warranty; without even the implied warranty of merchantability or fitness for a particular purpose. See [LICENSE](LICENSE) for the full text.

The tools it installs or uses (WordPress Playground, Playwright and Chromium, ffmpeg) are not part of this repository and keep their own licences.
