# Test log

Manual and scripted checks run in Google Chrome 157 (headless, 1280x800) on 28 November 2026, before submission. The script drives the real page with Playwright and reads the app state back out of `localStorage` after each step.

| # | Check | Expected | Result |
|---|-------|----------|--------|
| 1 | App loads from `index.html` with no build step | page renders, no console errors | pass - 0 console errors, 0 page errors |
| 2 | English sample then *Build study kit* | concepts + cards generated | pass - 14 concepts, 28 cards, top concept "Photosynthesis" |
| 3 | Study view opens with a due card | counter `1 / 28` | pass |
| 4 | Rating buttons hidden before reveal | hidden | pass |
| 5 | Click the card | answer + rating row appear | pass - back shows "Photosynthesis", rating row visible |
| 6 | Rate Good, Good, Again, Easy | queue advances, intervals change | pass - counter `5 / 28` |
| 7 | Progress view after studying | mastery, due count, streak update | pass - 3% mastery, 24 due, streak 1 |
| 8 | Set exam date 2026-12-20 then *Rebuild plan* | plan spreads across the days left | pass - 8 rows became 23 rows |
| 9 | Quiz tab | multiple-choice item from own notes | pass - 4 options, correct answer highlighted on click |
| 10 | Reload the page | notebooks and progress persist | pass - 1 notebook restored from `localStorage` |
| 11 | Arabic sample then *Build study kit* | Arabic concepts, RTL card text | pass - 14 concepts ("الإعلام", "التغذية الراجعة", "الرأي العام"...), card direction `rtl` |
| 12 | Export data | downloads a JSON backup | pass - `zaker-backup.json` |
| 13 | Keyboard: `space` reveals, `1`-`4` rate | works in Study view | pass (manual) |

## Known limits (honest list)

- Concept extraction is statistical, not semantic: in a long, messy chapter it will sometimes surface a verb or an adjective as a concept. Regenerating, or trimming the notes down to the chapter you are actually revising, gives a better kit.
- English plurals and the Arabic definite article are folded for grouping; other Arabic morphology (broken plurals, attached pronouns) is not stemmed yet.
- The optional model explanation needs an OpenAI-compatible endpoint and key, and is off by default. Without it, "Explain simply" gives an extractive explanation from your own notes.
- Tested in Chrome only. It uses no exotic APIs and should run in Firefox and Safari, but that was not verified.

## How to reproduce

```bash
python3 -m http.server 8000    # in the repo folder
# open http://localhost:8000, then "Load English sample" -> "Build study kit"
```
