# Changelog

## 0.3.0

- A scenario can ask a debrief question after the run ends, such as "Where on the site does the text you added show up?", answered in character with how sure the emulated user is. For PRs about understanding, finishing isn't the point.
- A scenario can have a hidden milestone (a URL, visible text, a selector or a PHP check), so the steps it takes to find something are counted apart from the steps to do it.
- `runs.mjs preflight` shows each scenario's start screen on both sides before any run starts, and `runs.mjs wait` waits for all runs to end.
- The summary flags scenarios that can't tell the sides apart, lists runs that ran out of steps apart from those that gave up, and points at notes that sound unsure.
- Setup runs as an administrator (or `setupAs`), with `emulated_testing_set_preference()` for editor preferences.
- `key Backspace 20` is one step, `tripleclick` is new, and drags end where they were aimed. Actions that fail are logged and shown to the runner.
- Screenshots wait until the screen has stopped changing and isn't blank, even with many sites running at once. Steps take 1 to 4 seconds, down from about 7.
- Clips cut the waiting after each action and play both sides at one speed.
- The cursor in clips is now our own drawing.

## 0.2.0

- First version: blind runs on trunk and a PR, checks in the site's data, a verdict with evidence, side-by-side clips, and a comment ready to paste into GitHub.
