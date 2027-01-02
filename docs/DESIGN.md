# Design

Plain black with one light on top of each page. Where a page is about one number or one set of numbers, the light comes in from the rim and an instrument stands in the dark middle. The chrome is greyscale, and white is the only colour that asks for a tap. Colour belongs to what a page or a number is about.

## Colour

- The family says what something is about: `ember` training and movement, `iris` plan, coach and habits, `orchid` body, `jade` recovery and sleep, `cobalt` strength, `silver` everything neutral.
- How far up the ramp says how much of it there is. `heat(share, family)` in `src/lib/ui/heat.ts` is the only place a data colour is made. In CSS, `data-heat="jade"` sets `--h1` (coldest) to `--h6` (hottest) for everything inside.
- Several series in one chart use `SERIES`, which stays apart for colour-blind eyes.
- Yellow (`--now`) is only the needle on a scale.
- Nothing is said by colour alone: a number or a word is always next to it.

## Type

Mona Sans, sentence case. What a page is about is set wide (125%): names at 430, numbers lighter at 340 to 370. Headings are a little wide (106 to 114%), text is at its normal width. Figures are proportional, never `tabular-nums`: those come with slashed zeros. Give the number room around its point (`-.012em`, and nothing at small sizes). An amount at the end of a line is an `Amount`. No capitals for labels, no small text above headings, no middle dots between facts: commas do.

Dots are rare on purpose. Only the clock of a rest or a timed set is written in them (`DotNum`), and only moments without numbers show the dotted athletes (`Athlete`): signing in, resting, an empty page. Icons are Phosphor, never drawn by hand.

## Parts

| Part | Use |
|---|---|
| `Page` | The field on top with the page's name. Whatever is big on the page stands in that field (`useStage`, `Stand`) |
| `Glow` | The field itself: one still picture per colour, drawn ahead of time by `scripts/build-fields.mjs`. One a page. `live` lets it move, see Motion |
| `--grain` | Film grain over every light: dark specks only, so black stays black. The first background of anything that has a light behind it |
| `Glow look` | How the light falls, from `scripts/build-looks.mjs`: `wave` is the field of heat (training, the plan), `rim` a lit edge around an instrument, `dark` and `side` the same rim seen in part, `orb` a lamp for pages that only have a name |
| `Console`, `Gauge` | A score: a dial of ticks with the number inside, and what it is made of in glass under it. Recovery, routine check, habits, one muscle. The ring alone is the rest clock |
| `Petals` | Alike things around a middle: sets for every muscle, workouts in every month. The further a petal reaches, the hotter it is |
| `Tuner` | A weight on a round scale with a fixed needle, and marks for a goal or a best. Body weight, the max of a lift |
| `Climb`, `Ledger` | One lift drawn across the field, and every day of the past months as points of light. They open Lifts and History |
| `Avatar` | Someone's own emblem: a folded heat pattern worked out from the account (`identicon.ts`), the same in the app, on the public page and in the picture for links |
| `DateMark`, `Spark` | A day at the head of a line, and where a number has been going at the end of one |
| `Cells` | A handful of places that matter about the same, two by two |
| `Fold` | One of a stack of cards that lie over each other, on the Progress page of a phone. A desktop shows `Tile`s |
| `WeekStrip` | The week as cards that glow from below. Every workout of a routine keeps its own light, rest is green |
| `Hero`, `Face` | The one name or number a page is about, bottom left, with a few light numbers down the right |
| `Bar` | The next step, always under the thumb: an action in the middle, a small one at each end. Above the tabs on a phone, in place on a desktop |
| `.words` | Switches what is on show: plain words, the chosen one in white, no pill behind it |
| `Tile`, `Instrument` | One value that leads to a page, lit from its rim by a picture from `scripts/build-tiles.mjs`, with one thin line, arc or row of ticks |
| `Meter`, `Scale` | A share of a range, an answer from 1 to 5 |
| `Item` in `.list` | Every list. Lists lie on the page, parted by hairlines, never in boxes |
| `Sheet` | Every task that returns to where you were. Cancel left, the main action right |
| `Pick`, `Switch`, `Options` | One of a few, on or off, one of many |
| `Empty`, `Notice`, `Failure` | Nothing yet and what to do, what went wrong here, the whole app stopped |

Buttons: `.solid` is the one main action, plain is the rest, `.danger` cannot be undone.

## Layout

Dense: 8 px between parts, text 28 px from the edge of a phone (`--side`). Made for 412 px first. From 900 px the tabs move to the top with the pages of a tab under them, and from 1000 px pages take two columns: what you came for left, what it leads to right. Touch targets are 44 px or more.

## Motion

Motion answers a tap or shows a change: sheets spring, a press sinks a little. What a page is about opens once as it arrives (`.opens`, `.comes`): a name spreads to its width, a needle runs to its value, the week is dealt out.

The light on top of a page is alive (`alive.ts`): its still picture is bent by slow waves, a touch sends a ring through it, and so do a logged set (`pulse`) and the end of a rest. It starts exactly as the still picture. With reduced motion everything is still and nothing is lost.

It has to stay smooth on a phone:

- Nothing draws while nobody touches the screen. The living light is the only thing that moves by itself: one canvas for the whole app, a fraction of the size of the screen, 30 pictures a second. It waits during scrolls, sheets and the opening of a page, and comes to rest 14 seconds after the last touch. No other loops.
- Only `transform` and `opacity` move. No `filter`, `backdrop-filter`, mask or large blurred shadow on anything that moves or scrolls. Draw the picture ahead of time instead.
- A page keeps its places while data loads: hold the height, show things together, never let a late answer push what is already there. Sizes of fixed bars are computed, not measured.
- Work that takes long waits until a swipe or a transition is over.

## Vibration

The phone vibrates only when something is written down, started, finished or has failed, when a rest is over, and for a notch of a wheel under the finger. Taps, tabs, cards and scrolling are silent.
