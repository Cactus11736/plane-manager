# Plane Manager

A Tampermonkey userscript that plays [Pocket Pilots](https://pilots.nimblebit.com/) on its own in a background
tab: picks jobs by pay per hour, takes checkrides, buys and sells planes toward the big passenger jets, does the
daily check-in, and sends phone alerts through the free ntfy app.

## Install or switch to the self-updating copy

1. Chrome with the Tampermonkey extension.
2. Open this link: <https://raw.githubusercontent.com/Cactus11736/plane-manager/main/pocket-pilots-manager.user.js>
3. Tampermonkey shows its install page. Press **Install** (or **Update** / **Reinstall** if an older copy is there).
   Settings, logs and reports live in the game site's storage, so they carry over.

From then on Tampermonkey checks this repo about once a day and installs any newer version by itself.

## Weekly upkeep

Every Wednesday night a scheduled Claude session follows [MAINTAINING.md](MAINTAINING.md): it reads the game's
changelog and code through Chrome (read only, in a separate tab that doesn't start the game), checks every button
and label the script depends on with [tools/weekly-check.js](tools/weekly-check.js), reads the script's own log for
repeated problems, fixes what broke, runs `node tests/run-all.js`, bumps the version and pushes. Each check gets a
line in [CHECKS.md](CHECKS.md). The laptop and Chrome need to be on at that time; if they're off, that week is
skipped.

## Never

The script never taps real-money purchases (store, jump packs, liveries, Pilots Club), never spends the company
treasury, and never types credentials.
