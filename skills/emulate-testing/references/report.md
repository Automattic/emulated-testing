# The report

Everything goes in the chat. Don't write a report file.

## Order of the reply

1. **The clips**, sent as files (`SendUserFile`, display `render`), one call per clip, each with a one-line caption saying what to watch for ("Trunk on the left: watch it circle through Settings → General"). Send them before the text, so they're above it.
2. **The verdict in three lines**, a sentence or two on what happened, and anything the person should know about the test itself (a crashed run, a scenario that couldn't be checked).
3. **The GitHub comment**, last, in a single fenced block tagged `markdown`, so the chat shows it as one box with a copy button. Introduce it with one line: "Ready to paste into the PR. Drag each video in where its placeholder is; the clips folder is open in Finder."

Open the clips folder in Finder (`mcp__ccd_host__reveal_path`) before you reply.

## Why placeholders

GitHub's API doesn't take video uploads, so the person drags each MP4 into the comment box, where GitHub uploads it and shows it inline. Each place for a video is a line of its own, `[test-video: 01-homepage.mp4]`, naming the file, so they know which to drop where and can select the line and drop the file on it. Every clip is under 10 MB, GitHub's limit for videos on free plans; `clips.mjs` warns if one isn't.

## The comment

Fill it in; keep it short. Plain words, sentence case, no hype. Keep each paragraph on one line, and never put a fenced code block inside it (it would break the box it's shown in).

```markdown
### Emulated test: simulated users, not real people

> This is a quick emulated test: AI agents that see only screenshots tried each task on trunk and on this PR, without knowing which was which. It helps us be data-informed between no testing and a real user test. It is not user testing and doesn't replace it.

**Verdict:** Likely improves · **Evidence:** Medium · **Humans:** not needed< · **Motion:** not evaluated, when the diff touches motion>

**Job:** <the job in one sentence> (from #<issue>)

| Scenario | Persona | Trunk | This PR |
| --- | --- | --- | --- |
| <Main job> | <short persona> | 2/2 done · knew where it shows: 0/2 | 2/2 done · knew where it shows: 2/2 |
| <Variation> | <short persona> | 1/2 done · found it in 9 steps · 1 ran out of steps | 2/2 done · found it in 3 steps |
| <Guardrail> | <short persona> | 2/2 done · 5 steps | 2/2 done · 5 steps |

<Below the table, one line for each scenario that couldn't tell the sides apart ("Both sides finished every run of <scenario>, so it can't tell them apart on finishing.") and one for runs that ran out of steps, saying where the budget went.>

**What happened**

- <One line per finding, most important first. Quote an emulated user where it helps: "I expected this under Settings.">

**<Main job>**, trunk on the left, this PR on the right:

[test-video: 01-<scenario>.mp4]

**<The most telling other scenario>**:

[test-video: 02-<scenario>.mp4]

<If Humans is flagged: one line on why, and what a session should look at. If the result is poor: one or two lines on what to change, or whether to rethink or close.>

<details>
<summary>How this was tested</summary>

- Trunk at <short sha> (merge-base) vs this PR at <short sha>, WordPress <version>, Ipsum theme, realistic demo content, a fresh site per run.
- <n> runs per scenario per side, <total> in all. The emulated users saw 1280×800 screenshots only, never the page's code, and didn't know the PR, the issue, or which side they were on.
- Scenarios came from <the issue / the PR author / Emulated testing>. Success was checked in the site's data where possible (<which>), otherwise taken from the emulated user.
- Emulated users read every label, never get tired, and have no habits, so they can't tell us how a change feels or how it lands with people who've used WordPress for years. They see still screenshots, so transitions and animations aren't tested.
- <If there was a debrief: "After each run, the emulated user was asked <question>, without seeing the expected answer.">

</details>
```

Mention any run that failed for reasons unrelated to the PR (a crash, a timeout) in the details, and leave it out of the counts.

Fill the table cells from the summary in plain words: "2/2 done", "found it in 3 steps" (the milestone), "knew where it shows: 2/2" (the debrief, in words that fit the question), "1 ran out of steps". Leave out what doesn't help the reader.
