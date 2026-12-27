# PropScope

A phone-first research app for NBA and NFL player props. Pick a player and a stat, type a line,
and see how often he cleared it.

- **Hit rates on any line**: last 5, 10 and 20 games, this season, and against tonight's opponent, over or under.
- **Bar chart** of every game against the line. Tap a bar for that game's box score.
- **Home / away splits** for every number.
- **Head to head**: his box scores from his last two seasons against the opponent.
- **Matchup ranks**: what the opponent allows per game to his position (guards, forwards, centers; QB, RB, WR, TE), ranked 1 (tough) to 30 or 32 (soft), for every stat.
- **31 prop stats**: points, rebounds, assists, threes, PRA, P+R, P+A, R+A, steals, blocks, steals+blocks, turnovers, FGM, FTM, minutes; passing, rushing and receiving yards, completions, attempts, TDs, interceptions, receptions, targets, longest plays, rush+rec and pass+rush yards, anytime TD.
- **Tonight's games** with spread, total and moneylines (with implied win %), live scores where the browser can reach ESPN.
- **Players to watch**: top recent averages among players still to play today.
- Starred and recent players, dark mode, installs to the home screen and opens offline.

It shows past results only. It doesn't predict anything or sell picks.

## How it works

`scripts/build-data.mjs` pulls ESPN's public JSON (rosters, every player's game log for this season and
last, the schedule and odds) and writes small static files to `app/data/`. Defense-vs-position ranks
are worked out from those game logs. The app in `app/` is plain HTML, CSS and JavaScript that reads
those files; there is no build step and no server.

```sh
node scripts/build-data.mjs            # ~15 s, writes app/data (about 4.5 MB)
cd app && python3 -m http.server 8000  # then open http://localhost:8000
```

Behind a proxy, run the build with `NODE_USE_ENV_PROXY=1`. Completed seasons are cached in `.cache/`.

## Keeping it fresh

`.github/workflows/deploy.yml` rebuilds the stats twice a day (about 8 AM and 4 PM US Eastern) and on
every push, then publishes the app to GitHub Pages. To refresh by hand: Actions tab, **Update stats
and deploy**, **Run workflow**.

On your phone, open the Pages link in Safari (iPhone) or Chrome (Android) and use **Add to Home Screen**.

Data comes from ESPN's public endpoints, which are unofficial and can change.
