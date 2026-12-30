# PropScope

A phone-first sports app: live scores and lines for every major sport, plus player-prop research for the
NFL, NBA, NHL, MLB and WNBA. Pick a player and a stat, type a line, and see how often they cleared it.

## Top 15 picks of the day

The front page ranks the best over/under spots for the next day's games (NFL, NBA, NHL, and MLB and
WNBA in season), each with the player's photo and team logo. Fliff and other books don't publish their
player-prop lines, and ESPN only carries game lines, so each pick uses an estimate of the book's line:
the .5 mark where the player's results split closest to 50/50, with each game back counting 8% less, the
way books lean on recent form. If your book's line is different, tap the pick and change the line on the
player page; the hit rates update. Only regular-rotation players count, lopsided lines are skipped, and
NHL 0.5-point props are left out because books price them with heavy juice.

Because the line already reflects recent form, the score (out of 100) leans on what it doesn't:

- the matchup: what the opponent allows to the player's position, ranked (27%),
- head to head over the last two seasons (17%) and home/road splits (16%),
- the last 10 games (22%) and last 5 games (13%) against the line, minus any head start the line gives one side,
- how far the recent average sits past the line (5%).

Then the score is adjusted for the latest news, pulled from ESPN on every run:

- **Injury report.** Players ruled out are skipped. Questionable players get a warning, and overs lose
  points. The notes sum up what beat reporters, team sites and coaches said, with credit, and show on the
  pick and on the player page.
- **Teammates out.** When a regular who has been playing is out, the pick checks how the player did in this
  season's games without him (for example "Without him, he went over 22.5 in 4 of 5 games"). A starting
  NFL quarterback being out counts against his receivers.
- **Opponents out.** A missing regular at the same position helps overs, rebounds most.
- **Vegas game lines** (DraftKings, from ESPN). A high or low game total leans scoring props over or under;
  a big NBA spread warns that starters could sit in a blowout; NFL underdogs lean pass-heavy.
- **Rest.** The second night of a back-to-back counts against overs; a tired opponent helps them.
- **Back from a layoff.** Overs lose points when a player has missed the team's last 3 or more games.
- **Team news.** Recent ESPN stories that tag the player show on the card.

Up to 3 picks a day are marked **Best bet**: every signal agrees (7 of the last 10, 4 of the last 5, a
friendly matchup, no bad head to head or home/road split), the news doesn't cut against it, and there's no
"watch out". Some days none qualify. The results keep a separate record for best bets and a record by score,
so you can see whether higher-scored picks really hit more often.

Each pick also has a **full breakdown** of its game: the line and total, both teams' records, last 5
results and streak, rest, who's out or questionable, and recent team headlines (coaching, front office and
roster news first).

Each pick needs at least 6 of the last 10 and 3 of the last 5, and at least two of: a good head to head,
a good home/road split, a friendly matchup, or 7 of the last 10. Picks with a clear warning sign (a bad
home/road split or head to head) are skipped. At most 2 picks come from one game. Each card lists the
reasons and a "watch out" when one signal disagrees. Tapping a pick opens the player with that stat,
side and line filled in. Picks refresh with the stats every 3 hours, and games that have started move
down to the results.

## How the picks did

Under the picks, the front page keeps score: hit or miss for every pick with the score it was given, the record for the last 7 days
and all time, and by league. A pick goes on the record once it has been shown in the top 15 before its
game, even if a later update drops it, so misses can't quietly disappear. (On Dec 29, 2026 the method changed to the one above; the 15
old-style picks for that night were replaced before any of their games started, so they don't count.) Each one is graded from the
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
