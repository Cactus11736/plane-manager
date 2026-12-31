# Changelog

- **6.13** (2026-12-31): Target is now the biggest plane, the 525-seat Cloudliner (`a380`, Heavy rating, game build 266),
  not the Condor. The game's own tip says the Condor earns about the same as the Albatross, so it isn't bought any more
  and the bank keeps growing. The Cloudliner is bought automatically once its specs (price, speed, cargo, range,
  runway) are added to `PLANES`/`PERF` (`CFG.finalPlane`: 'condor' for the old target, '' to stop at the Albatross).
- **6.12** (2026-12-23): Jobs the game won't fly (builds 257 to 264: hills, poles, short runways, full groups) show
  `Can’t fly` / `Tap for details` or `UBBB · Hills block takeoff` where the Fly button was. The script used to wait on
  that button and re-pick the same job; now it skips that destination for an hour and flies the next best job. If four
  jobs in a row are refused at one airport it alerts "stranded" and holds 10 min (`CFG.skipUnflyable`, false to turn off).
- **6.11** (2026-12-19): Final plane: once flying the Albatross, saves up for the Condor ($28M, the biggest) and
  buys it, even though it scores only ~15% better (`CFG.finalPlane`, '' to stop at the Albatross). Bought the
  Albatross at OS63 on 2026-12-19.
- **6.10** (2026-12-19): Records which version the game tab is actually running (`ppManager:running`), so the
  weekly check can tell an installed update from one the game tab hasn't loaded yet.
- **6.9** (2026-12-16): Hosted on GitHub with `@updateURL`/`@downloadURL`, so Tampermonkey updates it by itself.
  Records its running version in `localStorage['ppManager:version']` for the weekly check. Tests and the weekly
  check tool added to the repo.
- **6.8** (2026-12-16): Buying works with the Dec 2026 shop: the second tap reads `Buy for you · $14M` when in a
  company (`Confirm · $14M` otherwise). Find a plane: the menu of 40+ planes scrolls; rows are read on its 44 px
  grid from `Close`; a plane page opened by mistake (`$14M · buy at OPRS`) is used as the answer.
- **6.7**: Checkrides take two taps (`Take the checkride · −$750,000`, then `Tap again to pay $750,000`). Waits
  for a clearly better plane if one is within 24 h of recent earnings.
- **6.6**: Taps Update on the game's "New version" card when on the ground (the game only updates itself after
  10 minutes without input, which never happens while the script plays).
- **6.5**: Unsticks the landing card, photo card and barn-find card; reloads the game as a last resort (at most
  3 times an hour).
- **6.4**: Jobs fly themselves since the game's Nov 17 update (photos, survey, fire drops removed). Gannet added.
  Background catch-up for late frames. Alerts retry when offline. World events.
- **6.3**: Countries and airports from the game's own data; Licences strategy steers toward new countries;
  explorer bonus in job ranking.
- **6.2**: "Find a plane" label tolerates trailing spaces.
- **6.1**: Multi-leg routes.
