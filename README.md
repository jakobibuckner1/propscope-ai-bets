# PropScope

A phone-first sports app: live scores and lines for every major sport, plus player-prop research for the
NFL, NBA, NHL, MLB and WNBA. Pick a player and a stat, type a line, and see how often they cleared it.

## Top 15 picks of the day

The front page ranks the best over/under spots for the next day's games (NFL, NBA, NHL, and MLB and
WNBA in season). ESPN publishes no sportsbook prop lines, so each pick uses a fair line: the .5 mark
where the player's season splits closest to 50/50. Only regular-rotation players count, and lopsided
lines are skipped. The score (out of 100) weighs:

- the last 10 games (33%) and last 5 games (20%) against that line, minus any head start the line gives one side,
- the matchup: what the opponent allows to the player's position, ranked (20%),
- head to head over the last two seasons (11%) and home/road splits (11%),
- how far the recent average sits past the line (5%).

Each pick needs at least 7 of the last 10 and 3 of the last 5, and no tough matchup. At most 3 picks come
from one game. Each card lists the reasons and a "watch out" when one signal disagrees. Tapping a pick
opens the player with that stat, side and line filled in. Picks refresh with the stats every 3 hours,
and games that have started move down to the results.

## How the picks did

Under the picks, the front page keeps score: hit or miss for every pick, the record for the last 7 days
and all time, and by league. A pick goes on the record once it has been shown in the top 15 before its
game, even if a later update drops it, so misses can't quietly disappear. Each one is graded from the
game's ESPN box score; a player who didn't play is no action and doesn't count. While a game is on, the
app shows the player's number so far and grades the pick as soon as the game ends.

The record is kept in `history.json` on the `pick-history` branch, which the workflow updates on every run.

## Scores and lines

- **Live now first**: games in progress at the top, then later today, then finals. Scores refresh every
  30 seconds while a game is live, straight from ESPN on your phone.
- **Day picker** for daily sports (yesterday through the next five days); the NFL and college football show the week.
- Spread, total and moneylines with implied win %; soccer shows the draw price too.
- Sports: NFL, NBA, NHL, MLB, college football, men's and women's college basketball, WNBA, soccer
  (Premier League, Champions League, La Liga, Bundesliga, Serie A, Ligue 1, MLS, Liga MX, Europa League,
  Championship), UFC fight cards, tennis (ATP, WTA) and golf (PGA Tour, LPGA leaderboards).
  ESPN doesn't publish lines for UFC, tennis or golf, so those show records, scores and results.

## Player research (NFL, NBA, NHL, MLB, WNBA)

- **Hit rates on any line**: last 5, 10 and 20 games, this season, and against the next opponent, over or under.
- **Bar chart** of every game against the line. Tap a bar for that game's box score.
- **Home / away splits** for every number.
- **Head to head**: box scores from the last two seasons against the opponent.
- **Matchup ranks**: what each opponent allows per game to a position group (guards, forwards, centers;
  QB, RB, WR, TE; forwards, defensemen, goalies; hitters, pitchers), ranked 1 (tough) to last (soft).
- **Prop stats**: basketball points, rebounds, assists, threes, PRA and combos, steals, blocks, turnovers;
  football passing, rushing and receiving yards, completions, attempts, TDs, receptions, targets, longest
  plays, anytime TD; hockey points, goals, assists, shots on goal, power play points, PIM, time on ice,
  goalie saves and goals against; baseball hits, total bases, H+R+RBI, home runs, runs, RBIs, singles,
  walks, stolen bases, pitcher strikeouts, outs, hits, earned runs, walks and pitches.
- **Players to watch**: top recent averages among players with a game coming up.
- Search every league at once, starred and recent players, dark mode, installs to the home screen.

The picks are a reading of past results, not a promise, and PropScope never sells picks.

## How it works

`scripts/build-data.mjs` pulls ESPN's public JSON (rosters, every player's game log for this season and
last, the schedule and odds) and writes small static files to `app/data/`. Defense-vs-position ranks
are worked out from those game logs. The app in `app/` is plain HTML, CSS and JavaScript that reads
those files and asks ESPN's scoreboard for live scores; there is no build step and no server.

```sh
node scripts/build-data.mjs            # about a minute, writes app/data (about 20 MB)
cd app && python3 -m http.server 8000  # then open http://localhost:8000
```

Behind a proxy, run the build with `NODE_USE_ENV_PROXY=1`. Completed seasons are cached in `.cache/`.
`LEAGUES=nba,nhl` builds only some leagues.

## Keeping it fresh

`.github/workflows/deploy.yml` rebuilds the player stats every 3 hours and on every push, then publishes
the app to GitHub Pages. To refresh by hand: Actions tab, **Update stats and deploy**, **Run workflow**.

On your phone, open the Pages link in Safari (iPhone) or Chrome (Android) and use **Add to Home Screen**.

Data comes from ESPN's public endpoints, which are unofficial and can change.
