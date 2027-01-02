---
name: verify-site
description: How to prove that jowch.github.io (Jonathan Chen's Astro personal site with the generative line-art home) still works and still follows his design rules. Use after any change to the site, and before reporting that a page, the line art, drawing, navigation or the phone layout works.
---

# Verify jowch.github.io

The site is static Astro, deployed to GitHub Pages from `main` by `.github/workflows/pages.yml`.
Every page is one screen (`src/layouts/Shell.astro`): generative line art (`public/lineart.js`) fills
the window, the frame sits in the four corners, and everything except home opens on a glass card at its
own URL. The card widens to read one project or post. On small screens there is no card: the text sits straight on the background. Projects are `src/content/projects/*.md`, posts are
`src/content/posts/*.md`, and Writing joins the menu once there is a post. The 404 page uses the same
shell. Only the hidden CV page still uses the older layout (`src/layouts/Base.astro`).

## Set up

- Node 22.12 or newer, then `npm ci` and `npm run build`. The build writes `dist/` and needs no network.
- Do not run `npm run pubs` to verify. It rewrites `pubs.yml`, which is committed data, and it needs
  `api.crossref.org`, which sandboxes often block.
- Playwright with Chromium must be importable (`require('playwright')`). `ffmpeg` is needed only for the motion recording.

## Run the checks

```
npm run build
node .claude/skills/verify-site/scripts/check-site.cjs            # 2 to 3 minutes, exits 1 on any failure
node .claude/skills/verify-site/scripts/check-site.cjs --only drawing,timing   # one group while you fix it
```

It serves `dist/` the way GitHub Pages does and drives Chromium with a faked page clock, so every
timing below is exact art time. Groups: `content`, `notFound`, `navigation`, `frame`, `alive`, `timing`,
`placement`, `small`, `drawing`, `touch`, `reducedMotion`, `reacts`, `reach`, `renderer`, `fold`, `airy`, `theme`, `projects`, `type`. Every check runs with the device set to dark except `renderer`, `fold`, `airy` and `theme`, which cover both looks. The file and link checks always run.
Screenshots go to `/tmp/site-check/` (`--out` to change). Use `--dist <dir>` to check another build.

Then open the screenshots (see "Look at it"). A passing script does not prove the site looks right.

## What each check proves, and what it compares against

Each rule below is something Jonathan asked for. The script tests the rule, not the current code.

| Feature | Correct result | Reference the code didn't produce |
|---|---|---|
| Pages and links | Home, `/research/`, `/publications/`, `/projects/` and one page per `src/content/projects/*.md`, plus `404.html`. Every internal `href`/`src` and `#anchor` resolves in `dist/`. No `/cv/` page or link until the CV is updated (issue #3). | The file list in `src/content/projects/`. Links to `/<Name>.jl/` and `/Endeavor/` are other repos' sites on the same domain and are skipped. |
| Content | Publications lists every entry in `pubs.yml` that has a title and authors, newest first, with Jonathan's name highlighted in each author list. Research shows every area in `src/data/research.yml`, and every DOI it cites is in `pubs.yml`. | `pubs.yml` itself. To check an entry's metadata, open `https://doi.org/<doi>`. |
| Not found | An unknown address returns HTTP 404 with the site's shell: the frame, the art, and a "Not found" card. No script errors. | GitHub Pages serves `404.html` for unknown paths. The script's server does the same. |
| Navigation | A menu item opens the card at its own URL with the right title, and marks itself with `aria-current="page"`. Clicking the open item again, ×, or Esc closes it and returns to `/`. Closing a card opened from home steps back to that home history entry, so Back never reopens a closed card (Forward does). Switching from one card to the other replaces the history entry. After loading `/research/` directly and closing, Back reopens it. No script errors. | His choice of the "Corners" layout (2027-01-01). |
| Fixed frame | Name (top left), menu (top right), links (bottom left) and clock (bottom right, desktop only) have identical boxes on home, Research, Publications, Projects and one open project, on desktop (1280×800) and phone (iPhone 13). On an upright phone the links show on home only, by his choice of 11:07 UTC. | His rule: "page and social links should stay put between views". |
| Card text and × | On Research and Publications, desktop and phone, the card's scrolling text area starts below the ×, so text never scrolls under it. | His report on 2027-01-01 that text scrolled under the close button. |
| Small screens | No card. At the three page sizes of his folding phone, the text gets at least 440 px of height on the outer display (382×580), 500 on the inner (864×583) and 340 on the outer turned sideways (595×368), and runs over nothing. On an upright phone the art scrolls away with the text and glides back when the page closes. On wide, short screens the menu sits above the links, bottom left, with no clock. Folding, turning or opening a project from the list puts the art where a fresh load would, even when the browser reports the new layout late or sends no resize event. The browser scrolls the art itself, so it never trails the text. Frosted bars behind the name and the menu blur what scrolls under them, and the words on them keep a contrast of 4.5:1. At the screen edges both bars end in exactly the page's colour. Nothing shows through the bars while pages change or close. A page's text fades in only once the art is out of its way. The top and bottom margins are even, with or without a home bar. The page being left holds still while it fades. | His report on 2027-01-01 at 10:52 UTC that the card was cramped (it showed 242, 325 and 30 px), and his pick of "No card, art scrolls away" at 11:07 UTC. At 11:48 UTC he found the scrolling art jittery and asked for frosted bars, and at 11:51 UTC he noticed the uneven margins. At 12:16 UTC he asked for the bars to blend into Safari's areas, and reported the art left on the text after rotating a scrolled page from landscape to portrait. At 12:46 UTC he saw text flash through the bottom bar when changing pages. |
| Art placement | Opening a card moves the art into the free space beside it, and closing brings it back to the centre. This holds with reduced motion too, where the art jumps instead of gliding. | His rule: keep the creature roomy, never cramped by the card. |
| Art is alive | The canvas shows lines that stand out from the background (1% to 50% of pixels) and changes from second to second. It starts breathing as soon as the page loads, and its outline has grown by over 1% at 2.5 s. | His note of 2027-01-01, 09:02 UTC, that the first breath came too slowly. For the rest, none. Look at the screenshots. |
| Renderer | The art is drawn with WebGL 2, all lines in one draw call. The 2D canvas fallback (no WebGL, Lockdown Mode, an emulated chip, shaders that fail to build) gives the same picture in both looks, and the art comes back after the graphics context is lost. | His phone dropped to 40 fps on 2027-01-01 at 09:25 UTC, when the art took hundreds of 2D strokes a frame. Frame rate itself needs a real phone: open `/?fps`. |
| Fold and unfold | Crossing the 720 px width with the page open switches the art between 80 lines (desktop layout) and 36 (phone layout) without a reload. The shape keeps its outline and the total light stays steady at the switch. | His asks for fewer lines on phones (2027-01-01, 06:21 UTC) and for motion that never snaps or pops. His phone has two displays. |
| Art is airy | Four shapes that used to fill in to a solid core stay open, in both looks, on desktop and in the small art beside an open card on a phone. Their densest places keep a soft glow (dark) or full colour (light), but don't clip to one flat patch. The check averages the fullest 2% of 5 px patches against a limit for each view. | His rule: lines are fine and airy, never a solid mass. He asked for the fix on 2027-01-01 at 07:50 UTC, and at 08:59 UTC for a halfway version that keeps some brightness. |
| Shape timing | The first shape holds for 9 s, then a new one starts. No 50 ms step is more than 2× the steps around it. | His rule: transitions are seamless, with no skips or snaps. |
| Drawing | A drag on the art becomes the next shape 3 s after the last stroke ends. Each new stroke restarts the 3 s wait, and all strokes drawn before the change are used together (the test draws a smiley: two eyes and a mouth). Leaving a drawing 9 s later fades smoothly, with no pop in brightness. A drag that starts on the card or a link does not draw. | His rules of 02:32, 03:00 and 03:21 UTC on 2027-01-01. A drawn circle should come back as a ring, and the smiley as two eyes and a mouth. |
| Touch | On a phone the art follows a finger that lands on it: it leans toward the finger, swirls gently under it, stays while the finger is down, and drifts home when it lifts. A finger never draws, and the page does not scroll. With a page open on an upright phone, a finger on the small art scrolls the page instead. Holding a finger on the art brings up no text selection, and page text stays selectable. The price is that a pinch on the home art doesn't zoom, while one on a page still does. Touches within 24 px of the sides are left to the browser for its back swipe. With a page open beside the art, a touch on the art isn't blocked, so that a second finger can scroll the text. Only a real iPhone can show that scroll, because Chromium never does it. Pen input is treated like touch. | His report on 2027-01-01 at 23:39 UTC of iOS's selection magnifier on the art. His ask at 23:37 UTC: "bring back the following finger in mobile. Just leave out the drawing part". At 23:54 UTC he noticed that holding the art kept the text from scrolling. He turned drawing by touch off at 05:00 UTC ("It's a bit weird"). |
| Reactions | A click or tap sends one soft push through the lines, outward from where it landed, softer where the lines are close to text, so that quick repeated taps don't drive them into it; a drag, a scroll or a long hold does not. Opening or closing a page brings the next shape at once, rippling in from the side that was clicked. A change under way finishes first, and a drawing keeps its own timing. The art reaches toward a link the mouse or keyboard rests on, and stops short of it, of all the corner text and of the open page. It loses interest after about 3.5 s. Beside an open page it peeks at the text once, and scrolling the text rolls it; changing page does not. Left alone, it glances at a link, the clock or an open side of the page 7 to 14 s after the last thing it noticed. With reduced motion it does none of this. | His asks on 2027-01-02: "make the art react when a user clicks between the pages or interacts" (00:48 UTC), and "the magic is in making it feel alive and curious", balanced with subtlety (00:49 UTC). |
| Reduced motion | With `prefers-reduced-motion: reduce`, the art is drawn once and holds still. A drawing still replaces the shape, in one step, 3 s after the last stroke, and then holds. | The OS setting. |
| Light and dark | A device set to light gets the light look: porcelain background (#e2e7eb), cobalt links, and coloured lines (cobalt into magenta, orange, green or red). Switching the device setting while the page is open switches the look with no reload, and the lines glide to the new colours. `?theme=light` or `?theme=dark` overrides the device. | His choices on 2027-01-01: "Prism" at 07:41 UTC and "Follow device" at 07:42 UTC. |
| Projects | Each page loads with a heading and no script errors. Opening a project from the list widens the card, adds a history entry and has its own URL. "All projects" and Back return to where you were, and closing lands on the home entry. Text holds still while the card changes width: no line moves or rewraps, and what was open fades out before what opens fades in. `/projects/endeavor-mcp/` leads to Endeavor. | His pick of the widening card (2027-01-01 08:09 UTC); he found titles that drive the art "too loud". Closing felt "a bit chunky" when the list rewrapped (08:55 UTC). |
| Type | The corners use 13.5 and 15 px. The open panel is the focus, so it is one step up: 17 px text, 24 px titles, 13.5 px notes. Articles use the panel's sizes, never their own. All in Geist, except code. | His notes: the panel was "incongruous with the main design", and larger is fine if "deliberate" (2027-01-01 08:10 and 08:15 UTC). |

The script reads the engine's state only through the caption under the art (`#rule`). It reads
"your drawing (N strokes) …" when a drawing is the current shape, and ends in "seed <n>" otherwise.
The engine object is private to the page's script. If the caption's wording changes, update the
regular expressions in `check-site.cjs`. Do not weaken them.

## Judge the look yourself

The look is part of the proof, and judging it is your job and the reviewer's, not Jonathan's. Open every image below and judge it against his rules in this section, which he stated while designing the site. Write down what you saw for each one, including anything that fails a rule. "Looks fine" is not a verdict. Name what you checked.

His taste rules:
- Dark, abstract, minimal and spacious. The light look (device set to light) keeps the same spacing and fine lines on porcelain, with no cream paper and no black ink. Lines are fine and airy, never a solid mass.
- The art ("the creature") always has room. A card or panel must not cramp it.
- Motion is seamless. Lines bend from one shape into the next, with no snap, skip, cross-fade or pop in brightness.
- The frame stays put: name top left, menu top right, links bottom left, clock bottom right.
- A drawing reads as what was drawn, as the same many-lined loop as the random shapes. Separate strokes stay separate marks, with no visible connecting lines. No epicycle arms or tracing circles ever show.
- Simple beats clever. Flag anything new that adds visual noise.

What to open, from `/tmp/site-check/` (all of them are also in `proof-sheet.png`):

- `desktop-home.png`, `phone-home.png`: dark background, fine airy lines centred, the four corners readable and never covered.
- `desktop-research.png`, `desktop-publications.png`, and the `phone-` versions: the card sits inside the corner text and does not cover it. The art moves into the free space and still has room.
- `small-outer-*.png`, `small-inner-*.png`, `small-sideways-*.png`: no card, text clear of the name, the menu and the ×, and the art with room around it.
- `desktop-drawing-circle.png` shows a ring. `desktop-drawing-smiley.png` shows two eyes and a mouth as separate marks.
- `reduced-motion-drawing.png`: the drawn circle as a ring, drawn in one step.
- `light-home.png`, `light-research.png`: the light look. Porcelain background, coloured lines that stay fine and airy, and cobalt for the current menu item.
- `airy-dark.png`, `airy-light.png`: one of the densest shapes. Single lines are visible all the way to the middle, and it is never a flat white or flat coloured patch.
- `desktop-mid-change.png`: a shape part-way through a change. Lines should be bent between shapes, not cross-faded.

For motion, record it in real time and read the contact sheet frame by frame. Watch the mp4 if your tools can play video.

```
node .claude/skills/verify-site/scripts/record-motion.cjs     # serves dist/ itself; writes /tmp/site-motion/motion.mp4 and contact-sheet.png
node .claude/skills/verify-site/scripts/record-motion.cjs --scheme light --out /tmp/site-motion-light   # the light look (the default records a device set to dark)
```

A reviewer repeats this judgement independently, on their own run, and says in the review what they saw.

## Report with the evidence

The proof is for Jonathan to see, and he sees it in the project thread. Attach it to your message there (copy the files to `/mnt/project-files/site-checks/<date>-<topic>/` first). Don't publish it to the PR: he decided on 2027-01-01 that PR artifacts weren't helpful. Prove **your own change**, not the whole site:

- **Before and after** of exactly what changed, at the same viewport, as screenshots. Build the base branch into another folder, then capture the same view from each build:

  ```
  git worktree add /tmp/base origin/main && (cd /tmp/base && npm ci && npm run build)
  S=.claude/skills/verify-site/scripts/capture.cjs
  node $S --dist /tmp/base/dist --path /research/ --size phone --out /tmp/proof/before.png
  node $S --dist dist           --path /research/ --size phone --out /tmp/proof/after.png
  ```

  `--crop X,Y,W,H` keeps only the part that changed. `--wait MS` runs the page clock first, and the clock is faked, so both builds are caught at the same moment of the art.
- **A short video when motion matters:** the art, a transition, the card opening. Record only the changed moment: `--video 5 --wait 7500` records 5 s starting 7.5 s after load (the first shape change is at 9 s). It writes a sharp mp4 at 30 fps and 2x pixel density, built from screenshots on the faked clock, which plays on his iPhone. Full screen costs about 30 s and 4 MB per second of clip, so crop to the art when you can. For a long look at the art, `record-motion.cjs` records about 35 s plus a contact sheet.
- **A frame strip** (`--frames 8 --every 500`) when you want to look at motion frame by frame yourself. The clock is faked, so the times are exact.
- **If nothing visible changed,** say so in one line and say how you know (for example, the checks pass and the before and after images match).
- **Your look verdict,** rule by rule, for the views the change touches (see "Judge the look yourself").
- **The check result** in one line: how many passed, and the name of any that failed. A pass count alone is not proof.
- **What nothing here covers:** a real phone and Safari. Say so plainly.

On a pull request, the PR body says in words what you checked, on which commit, and the result. CI (`.github/workflows/site-checks.yml`) runs the checks on every PR as a pass or a fail, and keeps the screenshots of a failed run as a workflow artifact. The reviewer judges the look from their own run, not from your images.

## Things that give a wrong answer that looks right

- Headless Chromium draws `backdrop-filter: blur()` wrong near the bottom and right edges, also on a plain test page: sharp text shows through faintly there. Judge the frosted bars on a real phone.
- The art's time is not wall time. Each frame adds at most 40 ms, so a slow headless browser runs the art slower than the clock, and a real-time recording shows the 9 s change late. Check timing with the faked clock (`page.clock`), as the script does, not with `waitForTimeout`.
- The seed comes from `Date.now()`, so shapes differ from run to run. Never compare screenshots pixel by pixel.
- The art pauses when the tab is hidden (`visibilitychange`) and freezes under reduced motion. A frozen canvas in a background tab is not a bug.
- The card's slide-in is a CSS transition on the real clock. Wait about 700 ms before measuring it.
- Browsers and GitHub's servers keep a file for 10 minutes, so a page could run with the old script, as probably happened on Jonathan's phone on 2027-01-02 (00:52 UTC). Pages therefore load `lineart.<hash>.js`, a copy of `public/lineart.js` made by the build. The plain `/lineart.js` is only a fallback. To break a build by hand, edit the copy with the hash.
- `public/lineart.js` is copied into `dist/` unchanged. After editing it, rebuild before running the checks, or you test the old file.
- Touch is tested with emulated input through the Chrome DevTools Protocol. A real phone is still unchecked. Say so when you report.
- The Pages workflow builds pull requests, but no Actions run has appeared on some PRs. Don't treat a missing red X as a passing build. Build locally.

## Prove the checks can still fail

After changing a check, break a copy of the build and confirm that the check fails. For example:

```
cp -r dist /tmp/broken
sed -i 's/this.props.change ?? 9/this.props.change ?? 5/' /tmp/broken/lineart.*.js   # timing must fail, and so does the links check, because the copies differ
node .claude/skills/verify-site/scripts/check-site.cjs --dist /tmp/broken --only timing
```

Breakages that each check caught when this skill was written: the art left under the card with reduced motion, the card's text area starting under the ×, closing the card by pushing a new home entry instead of stepping back, the shape interval at 5 s, the drawing wait at 1 s,
positions snapping 1 s into a change, brightness switching instantly, the menu moved on Research,
Jonathan's highlight removed from one paper, reduced motion ignored, and drags on the card counted as drawing.

## When the site changes

If a check fails, find out whether the site or the check is wrong. Each row above is one of
Jonathan's rules. If he changes a rule, update the row and the check together, and say which of his messages changed it.
If the site broke a rule, report it and leave the rule alone. Add a row and a check when a new page or behaviour appears.
