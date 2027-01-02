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

Dots are rare on purpose. Only the clock of a rest or a timed set is written in them (`DotNum`), and moments without numbers show an athlete as heat (`person`): signing in, setting up, a rest day, an empty page. `Athlete` is the plain version for where no light can be drawn. Icons are Phosphor, never drawn by hand.

## Parts

| Part | Use |
|---|---|
| `Page` | The field on top with the page's name. Whatever is big on the page stands in that field (`useStage`, `Stand`) |
| `Glow` | The field itself: one still picture per colour, drawn ahead of time by `scripts/build-fields.mjs`. One a page. `live` lets it move, see Motion |
| `--grain` | Film grain over every light: dark specks only, so black stays black. The first background of anything that has a light behind it |
| `Glow look` | How the light falls: `wave` is the field of heat (training, the plan), `rim` a lit edge around an instrument, `dark` and `side` the same rim seen in part, `orb` a lamp for pages that only have a name. The last ones are from `scripts/build-looks.mjs` |
| `Glow figure` | Heat with a shape that lies in the field: an athlete (`person`), or the sets of a workout (`ringOf`) |
| `Burn` | Data as heat, see below. Everything that shows values draws with it |
| `Poster`, `Ring` | The front of a workout: its name in full size, every set as a bar on a ring, its figures along the foot |
| `Console`, `Gauge` | A score: a wreath of bars that burns up to the value with the number inside, and what it is made of in glass under it. Recovery, routine check, habits, one muscle. The wreath alone is the rest clock |
| `Petals` | Alike things around a middle: sets for every muscle, workouts in every month. The further a petal reaches, the hotter it is |
| `Tuner` | A weight on a round scale with a fixed needle, and marks for a goal or a best. Body weight, the max of a lift |
| `Climb`, `Ledger` | One lift drawn across the field, and every day of the past months as an ember. They open Lifts and History |
| `Avatar` | Someone's own weight plate, cut and lit from the account alone (`identicon.ts`), the same in the app, on the public page and in the picture for links |
| `DateMark`, `Spark` | A day at the head of a line, and where a number has been going at the end of one |
| `Cells`, `.lamp` | A handful of places that matter about the same, two by two, each lit from a corner through a screen of dots |
| `Fold` | One of a stack of cards that lie over each other, on the Progress page of a phone. A desktop shows `Tile`s |
| `WeekStrip` | The week as cards that glow from below. Every workout of a routine keeps its own light, rest is green |
| `Hero`, `Face` | The one name or number a page is about, bottom left, with a few light numbers down the right |
| `Bar` | The next step, always under the thumb: an action in the middle, a small one at each end. Above the tabs on a phone, in place on a desktop |
| `.words` | Switches what is on show: plain words, the chosen one in white, no pill behind it |
| `Tile`, `Instrument` | One value that leads to a page, with what it has been doing burning along the foot. Without a value the ground lies low and waits. `ChartCard` is the same for a whole chart |
| `Meter` | A share of a range as a strip of dots. The range that pays off is the brighter part |
| `Scale`, `Slide` | An answer by feel, and an amount. The ground rises under the finger and a word or number says what it means |
| `BodyMap` | A body under a thermal camera. With `onpick` a muscle can be tapped: sore ones, and ones that should get more work |
| `Month` | A month as embers that melt together. Its name opens the year |
| `Item` in `.list` | Every list. Lists lie on the page, parted by hairlines, never in boxes |
| `Sheet` | Every task that returns to where you were. Cancel left, the main action right |
| `Pick`, `Switch`, `Options` | One of a few, on or off, one of many. The chosen line of `Options` glows out of its end |
| `Empty`, `Notice`, `Failure` | Nothing yet and what to do, what went wrong here, the whole app stopped |

Buttons: `.solid` is the one main action, plain is the rest, `.danger` cannot be undone.

## Data as heat

`Burn` takes a `Plot` (`plot.ts`) and fills whatever it stands in. There are five shapes: a `ridge` for lines, `bars`, `petals` around a middle, `cells` for days, and a `body`. All of them are hottest where there is most, cool through the colours of the page and break up into dots.

- The edge is the value and never moves. Only the heat inside flows.
- Names and numbers are ordinary text around it. `Burn` itself is hidden from screen readers.
- One WebGL canvas draws all plots and hands each its picture. Only what is in view is drawn, 30 times a second, and not under a sheet.
- New values flow into place. A plot rises once when it comes into view.
- A device that cannot keep up gets a coarser picture, and one without a graphics card gets a still one.
- Never switch `display` on something animated from inside a container query: each time it is measured its entrance starts again.

Questions come one at a time and in a sentence. Each can be skipped, and what is already there can be saved at any point.

## Layout

Dense: 8 px between parts, text 28 px from the edge of a phone (`--side`). Made for 412 px first. From 900 px the tabs move to the top with the pages of a tab under them, and from 1000 px pages take two columns: what you came for left, what it leads to right. Touch targets are 44 px or more.

## Motion

Motion answers a tap or shows a change: sheets spring, a press sinks a little. What a page is about opens once as it arrives (`.opens`, `.comes`): a name spreads to its width, a needle runs to its value, the week is dealt out.

The light on top of a page is alive (`alive.ts`): its still picture is bent by slow waves, a touch sends a ring through it, and so do a logged set (`pulse`) and the end of a rest. It starts exactly as the still picture. With reduced motion everything is still and nothing is lost.

It has to stay smooth on a phone:

- Nothing draws while nobody touches the screen. Two things move by themselves: the living light and the plots. Each has one drawing surface for the whole app and makes 30 pictures a second. They wait during scrolls and under sheets, and come to rest 14 seconds after the last touch. No other loops.
- Only `transform` and `opacity` move. No `filter`, `backdrop-filter`, mask or large blurred shadow on anything that moves or scrolls. Draw the picture ahead of time instead.
- A page keeps its places while data loads: hold the height, show things together, never let a late answer push what is already there. Sizes of fixed bars are computed, not measured.
- Work that takes long waits until a swipe or a transition is over.

## Vibration

The phone vibrates only when something is written down, started, finished or has failed, when a rest is over, and for a notch of a wheel under the finger. Taps, tabs, cards and scrolling are silent.
