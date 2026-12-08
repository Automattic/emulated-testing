# Jobs, scenarios and personas

## Where they come from, in order

1. **The person, in this conversation.** Anything they say about users comes first and is never dropped: "we hear a lot that people can't find how to set their homepage", "test it as someone coming from Squarespace", "make sure the keyboard path works". Turn each into a scenario, a persona, or a trait of a persona, whichever fits. Tag it `person`.
2. **The issue the PR closes, and the PR description.** If either describes scenarios, steps to reproduce, user stories or personas, use them, close to their own words, and defer to them over your own ideas. Steps to reproduce describe a job someone tried to do: rephrase them as the goal, not the steps. Tag these `issue`.
3. **Your own.** Fill the gaps up to three scenarios. Tag these `invented`.

Read the issue with `gh issue view <n> --repo WordPress/gutenberg --comments`, and find it from the PR body's `Closes #n`/`Fixes #n`, or from the branch name or commit messages when there's no PR yet. If nothing links an issue, work from the PR description and the diff, and say so in the report.

## The job

Write the job in one sentence, as an outcome a user wants, not as the PR's change: "Make the cover image smaller on phones only", not "Add a mobile width control to the Cover block". If the issue is about how something feels, or describes no job anyone could finish, say so: that is the "needs humans" case or a no-verdict, not something to paper over with an invented task.

Show the person the job and the scenarios in a few lines and ask one quick question to confirm, so a wrong reading of the issue costs ten seconds, not ten minutes. If they've already said "just run it", don't ask.

## Three scenarios, by default

- **Main job:** what the PR sets out to improve, in its most common form.
- **Variation:** the same job worded differently, starting somewhere else, or by a different persona. Catches a fix that works only along the path its author had in mind.
- **Guardrail:** a nearby job the PR should not affect, which shares the screens it changes. Catches a fix to one detail that makes the surrounding flow worse. When a PR removes or hides something, its own description usually lists what; a job that needs one of those things is the guardrail to pick.

Fewer is fine for a tiny PR (main job and guardrail). More than four makes the test slow without making it much wiser; pick.

## Scenarios that tell the sides apart

A scenario both sides always finish, or never finish, can't show a difference, and a table full of them reads like "no difference" when the test simply couldn't tell. The summary flags these. Before running, check that at least one scenario is one where the PR's change would show:

- **Where the obvious move is the wrong one.** Every PR has an easy path and a place it could go wrong. Put the persona where the mistake is tempting: an edit that looks local but is shared, a setting that looks saved but isn't, a button that looks like the one they want.
- **Where the difference is in understanding, not finishing.** If both sides will finish, add a debrief (below): did they know what they changed?
- **Where reaching the place is the hard part.** If the work after arriving is the same on both sides, add a milestone (below), so the steps that differ aren't buried under the steps that don't.

Examples from different kinds of PR:

- *A label change:* a task where the old label invites the wrong choice ("make the page visible only to people with the link", when one option says "Private").
- *A new settings panel:* a persona who'd look somewhere else first, and a debrief about whether the change applies to one block or all of them.
- *A layout change:* a task on content where the layout bites (a long title, a very wide image, many items).
- *A flow in the media library or the admin:* the second time through, not the first, or an item that's already in use somewhere.
- *A save or publish change:* a debrief on whether it's live, saved as a draft, or visible to others.

## Milestone

Optional, and never shown to the runner: the "got to the right place" moment, such as a settings screen, a modal, a panel or a mode. The engine checks it after every step, and the summary splits steps into "to reach the milestone" and "after it", and records which runs reached it at all. Any of these, all of which must hold:

- `url`: a regular expression, matched against the page's path and query, decoded (`"options-reading"`, `"isolated=wp_template_part"`).
- `text` and/or `selector`: visible on the page or in any of its frames.
- `check`: PHP like a scenario check, returning `array( 'pass' => bool )`. It's slower, so prefer the others.

Use one when the PR changes how people find something, so the steps spent finding it are counted apart from the steps of doing the task once there. Check it against the preflight screens: a milestone that already holds on the start screen measures nothing.

## Debrief

Optional: one question, asked only after the run ends, answered in character from what the runner believes, with how sure they are from 1 to 5. Use it whenever the PR is about understanding (labels, scope, state, consequences): finishing doesn't tell us whether the person knew their change was saved, published, visible to others, or applied everywhere.

```json
"debrief": { "question": "Where on the site will your new line show up?", "match": "judge", "note": "on every page (the shared footer), not only this page" }
```

- **The question** is neutral and open: "Where will this show up?", not "Did you know this changes every page?". Never name the answer or the new design's words in it.
- **`match`:** `contains` (default: any of `answers` appears in the answer, ignoring case and punctuation), `exact`, or `judge`, when a right answer can be worded many ways. For `judge`, `note` says what a right answer says; you judge each answer after the runs, before looking at which side it came from.
- The runner never sees `answers` or `note`.

## Setup helpers

Setup runs as an administrator, or as the login in `setupAs`. The site's plugin offers helpers, so a plan doesn't need to know how WordPress stores things:

- `emulated_testing_set_preference( $scope, $name, $value, $who = 'administrator' )`: sets an editor preference for a login, a user ID, or every user with a role. For example, `emulated_testing_set_preference( 'core', 'renderingModes', array( get_stylesheet() => array( 'page' => 'template-locked' ) ) )` opens pages with their template shown.
- `emulated_testing_users( $who = 'administrator' )`: the users matching a login, ID or role.

If an app takes a while to load after the network goes quiet, set `readyWhen` on the plan or scenario (`{ "selector": "…" }` or `{ "text": "…" }`): after every page load the engine waits for it, up to 15 seconds, before the runner sees the screen.

## Personas

One persona per scenario; vary them across scenarios. Write each as two sentences about a person, not a skill level: who they are, how long they've used WordPress, what they do with it, and what they're used to. Good defaults to vary between:

- Someone who set up their own site a couple of years ago and mostly writes posts; rarely changes settings.
- Someone new to WordPress, coming from another site builder (Squarespace, Wix, Shopify).
- Someone who has run WordPress sites for years in the classic admin, and has rarely opened the site editor.
- A content editor at a small organisation who didn't set the site up and is careful not to break it.

Emulated users have no muscle memory, so don't write a persona that depends on habit ("always uses the old menu screen"). Say instead what they expect: "expects menus to be under Appearance".

## Wording the task

The task is what the persona wants, in their words. It must not give away the answer:

- Never use the new design's labels, panel names or locations. "Make the image smaller on phones", not "use the new Mobile width setting in the Dimensions panel".
- Don't name the screen to start from unless the persona would know it; set `start` in the plan instead.
- Name the content they'd name: "the About page", "the post about the staircase". The test site's content is below.
- Point at things by their words, not by position: "right below the paragraph that starts 'The showroom is at…'", not "below the first paragraph" (is a caption a paragraph?). In calibration, an emulated user had to guess at exactly this.

## Scenario content

When a scenario needs content the base site doesn't have (a block hidden on desktop, a long page, a draft with notes), give it a `setup`: PHP that runs on each of its run sites before the run, as the admin, and may return `array( 'start' => '/wp-admin/…' )` to start the run on a screen it made. Keep the same realistic voice as the rest of the site.

`runs.mjs preflight` shows you each scenario's start screen on both sides before any runner starts: confirm the setup made what you meant, and note anything about the screen that will shape the result, such as a block the editor doesn't show. If a setup needs trial and error, try it on a throwaway plan with one run first.

## Checking success

Give each scenario a `check` when the outcome is visible in the site's state: a short PHP snippet that returns `array( 'pass' => bool, 'detail' => … )`, run on that run's site after it ends. A check catches emulated users that believe they succeeded and didn't, which happens. Leave it out when the outcome is only visual (a layout on the front end); the emulated user's own word and the clip are the evidence then, and the report says so.

Set `shortestScreens` when you know how many distinct screens the shortest path visits; the summary then reports lostness.

## The test site

Every run gets a fresh copy of the same site: WordPress 7.2 with the Ipsum theme, its images, and realistic content for **Halden & Moss**, a four-person furniture and interiors studio on the harbour in Stavern, Norway. The admin is **Maren Halden**, the founder; **Jonas Brekke** is an editor.

- **Pages:** About the studio, Work, Services and prices (with a child page, "Commissions: questions we are often asked"), Visit the showroom, Contact, and a draft, "Spring open studio".
- **Posts:** eight published, in News, Studio notes, Projects and Materials, most with featured images, one with a very long title, plus a draft ("Winter opening hours").
- **Also:** a header menu (Work, Services, About, Visit the showroom, Contact), three comments with one awaiting moderation, a site logo and icon, and the latest posts on the front page.

If a scenario needs something else (a WooCommerce shop, a second language, a long page), say so in the report; extra content goes in the plan as an experiment or a setup step, and keeps the same realistic voice. Never lorem ipsum.
