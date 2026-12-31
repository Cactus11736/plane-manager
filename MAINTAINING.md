# Weekly maintenance (for the Claude session that runs every Wednesday night)

The owner asked for this to run hands-off: he doesn't want to come back to it. Fix what you can, test it, push it,
and send him one short line about what happened. Ask him nothing unless something below says to stop.

Tampermonkey in his Chrome installs a new copy of `pocket-pilots-manager.user.js` from this repo's `main`
branch on its own, within about a day, **only when `@version` goes up**. So a fix that doesn't bump the version
never reaches him.

## Hard rules

- **Never open the game itself** (`https://pilots.nimblebit.com/` or any page that starts the game) in a new tab:
  a second copy fights the one he has running and can overwrite his save. Use a tab on
  `https://pilots.nimblebit.com/flash-update.js` (a plain file on the same site: same localStorage, no game).
- Never tap, click or type anything in his game tab. Read only.
- Never add code that taps real-money things (the store, Stripe, jump packs, liveries, Pilots Club), anything that
  spends the company treasury (buttons like `For SPAM`, `Buy for SPAM`, `For <TAG>`), or that types credentials.
  The shop's second tap must stay limited to `Buy for you` / `Confirm`.
- Don't remove or reshape his strategies or change his settings' meaning. New features go in alongside them
  (see step 5b), with a `CFG` switch, and every one is named in the message.
- Never write the owner's name (or any personal detail) into the repo: it's public. Say "the owner" in files and
  commit messages. His name goes only in the final message to him.
- Don't run `__ppCommit()` until the week's findings are handled (fixed and pushed, or nothing to fix).

## Steps

1. **Repo.** Attach `Cactus11736/plane-manager` (push access) and clone it with `--depth 1`. Run
   `node tests/run-all.js`: it must pass before you change anything (if it doesn't, fix that first).
   - If the attach says pushes will be refused (Claude's GitHub app isn't allowed on this repo, which was the case
     at setup), you still clone and work locally as normal, but publish in step 6 through the GitHub website in
     Chrome, where he is signed in as Cactus11736: `https://github.com/Cactus11736/plane-manager/upload/main` for
     top-level files (`/upload/main/tests`, `/upload/main/tools` for those folders). Find the page's file input
     (`find` "file input"), use the file upload tool with the changed files from your clone, type a commit message,
     keep "Commit directly to the main branch", and press Commit changes. Mention once in your message that
     giving Claude's GitHub app access to the repo would let it push without the browser.
   - If GitHub in Chrome asks for a sign-in, ask him once with the Chrome sign-in card ("Can you help me sign in to
     GitHub so I can publish this week's Plane Manager fix?"). If he doesn't sign in, send him the new `.user.js`
     with SendUserFile, tell him to install it the same way as before, and push next week.
   - If GitHub can't be reached at all, a copy of the repo as it was on 2026-12-19 is in his Google Drive folder
     "Plane Manager" (`plane-manager-repo.zip`).
2. **Browser.** Load the Claude in Chrome tools, `list_connected_browsers`. Use the browser named in the task
   prompt, or the only one connected. If none is connected, skip to step 7 and tell him his laptop or Chrome was
   off, so this week was skipped.
3. **Check.** New tab → `https://pilots.nimblebit.com/flash-update.js`. Paste all of `tools/weekly-check.js` into
   the JavaScript tool. It returns one summary line. Read `window.__ppReport` in slices of 900 characters
   (`__ppReport.slice(0, 900)`, `.slice(900, 1800)`, ...). Output that looks like cookies or query strings gets
   blocked by the tool: strip `=`, `&` and `?` before returning if that happens.
4. **Decide what needs fixing.** In order of importance:
   - `WARN label gone: "..."`: a button or text the script relies on changed. Find its new wording in the
     `STRINGS` diff (`+` lines) or by searching the bundle in the tab (fetch the `index-*.js` the page loads,
     unescape `\uXXXX`, and print 60 characters around likely words). Update the regex in the script.
   - `WARN file ...`: a game data file the script reads moved or broke. Find the new path in the bundle.
   - `STRINGS` diff: removed or reworded strings that the script matches (search the script for each `-` line's
     words). New strings are only interesting if they belong to screens the script drives (job board, landing
     card, shop, find a plane, checkride, update card, fatigue, sign-in, barn find, world event).
   - Log problems (`x<count> <message>`): the same problem 5+ times in a week, while the script was running, is a
     bug to fix. Use the `DEBUG` dump (what was on screen) to see why. Problems on days with no flights usually
     mean the laptop was asleep: not a bug.
   - `SCRIPT v... installed` is what Tampermonkey has (the check tab runs it too); `game tab runs v...` is what his
     game is actually running. Installed older than this repo's `@version` for more than a day: Tampermonkey isn't
     updating, so tell him to open the raw link in the README once and press Update. Game tab older than installed
     for more than 2 days: tell him to reload the game tab (the game's own updates normally reload it).
   - `SAVE` line: if the bank is far above the next plane's price and no `BOUGHT` line appears all week, the
     buying path is broken: investigate.
5. **Fix and test.** For each fix: add or extend a case in `tests/` that reproduces the new game behaviour
   (`tests/harness.js` mocks the canvas: a view is a list of `[text, x, y, onTap]` labels, see the existing tests),
   check it fails on the old script, then fix the script until `node tests/run-all.js` passes. Keep changes small
   and in the script's existing style.
5b. **Add new features (the owner asked for this on 2026-12-19).** After the fixes, look at what the game added this
   week (the changelog lines and the `+` strings) and build support for whatever helps the script's job: more
   money per hour, getting to and flying the biggest planes, licences, and running unattended without getting
   stuck. Examples: a new plane or licence on the jet path goes into `PLANES`/`PERF`/the licence ladder (read its
   speed, seats, cargo, price and licence from the bundle; the plane's `score` decides if it's worth buying);
   a new job type, bonus, event or daily reward that pays goes into job ranking or the daily check-in; a new
   card, popup or button that can block the screen gets handled so it never gets stuck there; a new report the
   game shows can go in the Report. Also fix anything you notice the script doing badly in the log.
   Rules for features:
   - Every feature gets a `CFG` switch (on by default), a comment saying what it does, a test in `tests/` and a
     line in `CHANGELOG.md`. One or two features a week at most: small and reliable beats big.
   - In-game money only, never real money, never the company treasury, never credentials (the hard rules win).
   - Never spend in-game money on cosmetics (liveries, paint, credits) or on anything that doesn't earn it back.
   - If something big would change how the game is played (a new strategy, flying for the company), build it
     switched **off** and say in the message how to turn it on.
   - If nothing new is worth adding, say so. Don't invent work.
6. **Ship.** Bump the version in both places (the `// @version` header and the `VERSION` fallback near the top;
   the test checks they match): 6.9 → 6.10 → 6.11 ... Tampermonkey compares each number, so 6.10 is newer
   than 6.9. Add a line to `CHANGELOG.md`. Commit and push to `main`. Then, in the tab, `await __ppCommit()`,
   and close the tab.
7. **Record.** Always append one line to `CHECKS.md` (date, game build, labels found, his installed version,
   what you did) and push it, even when nothing changed.
8. **Tell him.** End with a few plain sentences: what the game changed, what you fixed, what you added (and how to
   turn it off), the new version, or "nothing needed this week". Mention the bank and the plane he's flying in a few words.
   No questions unless you were blocked.

## Where things are in the script

- `CFG` at the top: all settings.
- `FLY_RX`, the board reader (`readBoard`, `bestRow`), `stepFly`, route legs (`stepRouteLeg`).
- Landing card: `onResult` (checkride two-tap: arm on `Take the checkride · −$`, pay on `Tap again to pay $`).
- Shop: the step named `shop` (k=2 `Buy · $`, k=3 `Buy for you · $` or `Confirm · $`) and `stepFetchPlane()`
  (Find a plane menu, scrolling, 44 px rows from `Close`). Upgrade choice: `upgradeTarget()`.
- Game update card: `updateCard()` / `gameUpdate()`. Stuck recovery: `unstick()`, `safeReload()`.
- Plane table `PLANES` / `PERF`; licences and countries in the `AIR` module.
- Game state is `window.__flashHot.state` (screen, panel, job, sellArm, scroll, info); the save is
  `localStorage['flash.save.main'].data`.
