# Kur Arşivi: main screen

**Idea.** The question is about a day, so the screen is built from tear-off calendar leaves on a painted wall. One leaf is the day the user asks about, the other is the newest day in the archive, and the answer stands between them.

## Tokens (`css/tokens.css`)
| Token | Value | Use |
|---|---|---|
| `--wall` | `#b7d5c7` | page ground |
| `--paper` | `#ffffff` | leaves, and every value the user can change |
| `--paper-old` | `#dfe9e3` | a leaf without a rate |
| `--ink` / `--ink-soft` | `#12312a` / `#33524a` | text, 8.9:1 and 5.5:1 on the wall |
| `--red` | `#b5182b` | the day behind the answer: leaf, chart mark, moved-date notice, invalid amount |
| `--wall-line` | `#94b9a8` | hairlines, grid |

- Type: Sofia Sans for text (16, 18, 22, 28 px; the question 26 to 48 px). Sofia Sans Extra Condensed 800 for leaf numbers and the answer: narrow digits let 51.604.000.000 TL stay on one line at 375 px.
- Spacing: 4, 8, 16, 24, 40, 64 px. Radius 4 px on controls, 2 px on leaves. Tap height at least 44 px.
- Breakpoints: 60rem (answer above two leaves), 40rem (phone sizes).

## Components (one React component each)
| Component | States |
|---|---|
| `QuestionForm` | normal, focus, invalid amount. Native selects under styled text, so phones open their own picker |
| `CalendarLeaf` | chosen (red), latest (ink), no rate, failed, blank while loading, with the requested day behind it |
| `Answer` | loading, ready, date moved, before archive, after archive, API error, old value dimmed while reloading |
| `RateHistory` | loading, ready, day selected, no points, error. Mouse, touch and arrow keys all work |
| `YearlyTable` | closed, open; hidden without data. It is also the text version of the chart |

Preview: `?state=loading`, `error`, `weekend`, `before`, `future`, `large`, `empty`. A question can be linked: `?amount=1000&from=USD&date=2020-01-02&range=since`.

## Reasons
- **The question is the form.** Users fill in a sentence they would say aloud; white paper marks what can be changed. There is no button because every change recalculates.
- **No green for up, red for down.** A rising dollar is good for some people and bad for others, so change is written in words.
- **A moved date is shown twice**, as a second leaf and as a sentence, because it changes which rate was used.
- **Linear chart from zero** over long ranges. The part before the chosen day is paler, so the dark part is the period in the answer. Ranges with little change use a closer scale.
- **Motion:** only the old leaf tears off when the day changes (280 ms). With reduced motion it fades.

## After the design

The React version in `web/` follows this page. It adds pounds sterling and a message for amounts above 1 trillion. `js/api.js` here is a stand-in for the real API, with sample data for dollars and euros.
