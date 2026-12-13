# Hockey

One-player-vs-computer 5v5 hockey (5 skaters + goalie a side), toy-soldier bodies from football_game on a light background. Camera is always vertical (goals top and bottom, you attack up). Left stick skates, d-pad passes (or switches player), right stick flicks a shot. Flicks near the goal are aim-assisted. Keyboard: WASD, arrows pass, space shoots.

## Run
```
npm install && npm run build   # writes dist/hockey.html, one self-contained page
```

## Test
```
npm test
```

## Deployed
- Live: `live/Hockey.html` (homepage tile)
- Day snapshot: `2026-12-12 - Hockey` (frozen; never edited)
- Living version: `live/Hockey.html` (updated by every later change)

## Ship a sprint day
Set `project` in `sprint.config.json`, then freeze the day's page:
```
node scripts/snapshot.mjs <page.html>            # private
node scripts/snapshot.mjs <page.html> --public   # opts in to the public sprint site
```
Commit `snapshots/` and merge the PR to `main` the same day, before midnight ET: the index's nightly refresh reads only `main`, so a snapshot left in an open PR is a lost day. Then prove it landed from an index_engine checkout: `python tools/check_day.py OWNER/REPO --project "Project" --public` must say `OK`. Public pages still have to pass the refresh's UAT and secret scan.

After the day, changes refresh the living version instead (never a new snapshot):
```
node scripts/snapshot.mjs <page.html> --live    # live/<Project>.html; the homepage tile opens it
```
