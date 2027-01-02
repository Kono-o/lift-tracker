# Design

Plain black with one field of heat on top of each page. The chrome is greyscale, and white is the only colour that asks for a tap. Colour belongs to what a page or a number is about.

## Colour

- The family says what something is about: `ember` training and movement, `iris` plan, coach and habits, `orchid` body, `jade` recovery and sleep, `cobalt` strength, `silver` everything neutral.
- How far up the ramp says how much of it there is. `heat(share, family)` in `src/lib/ui/heat.ts` is the only place a data colour is made. In CSS, `data-heat="jade"` sets `--h1` (coldest) to `--h6` (hottest) for everything inside.
- Several series in one chart use `SERIES`, which stays apart for colour-blind eyes.
- Yellow (`--now`) is only the needle on a scale.
- Nothing is said by colour alone: a number or a word is always next to it.

## Type

Inter Tight, sentence case. Names are big and heavy (560), numbers are big and light (350), everything else stays small. No capitals for labels, no small text above headings, no middle dots between facts: commas do.

Dots are rare on purpose. Only the clock of a rest or a timed set is written in them (`DotNum`), and only moments without numbers show the dotted athletes (`Athlete`): signing in, resting, an empty page. Icons are Phosphor, never drawn by hand.

## Parts

| Part | Use |
|---|---|
| `Page` | The field on top with the page's name. Whatever is big on the page stands in that field (`useStage`, `Stand`) |
| `Glow` | The field itself: one smooth shader, still with reduced motion, a gradient without WebGL. One a page |
| `Hero`, `Face` | The one name or number a page is about, bottom left, with a few light numbers down the right |
| `Bar` | The next step, always under the thumb: an action in the middle, a small one at each end. Above the tabs on a phone, in place on a desktop |
| `.words` | Switches what is on show: plain words, the chosen one in white, no pill behind it |
| `Tile`, `Instrument` | One value that leads to a page, lit from its rim, with one thin line, arc or row of ticks |
| `Meter`, `Scale` | A share of a range, an answer from 1 to 5 |
| `Item` in `.list` | Every list. Lists lie on the page, parted by hairlines, never in boxes |
| `Sheet` | Every task that returns to where you were. Cancel left, the main action right |
| `Pick`, `Switch`, `Options` | One of a few, on or off, one of many |
| `Empty`, `Notice`, `Failure` | Nothing yet and what to do, what went wrong here, the whole app stopped |

Buttons: `.solid` is the one main action, plain is the rest, `.danger` cannot be undone.

## Layout

Dense: 8 px between parts, text 28 px from the edge of a phone (`--side`). Made for 412 px first. From 900 px the tabs move to the top with the pages of a tab under them, and from 1000 px pages take two columns: what you came for left, what it leads to right. Touch targets are 44 px or more.

## Motion

Motion answers a tap or shows a change: sheets spring, a press sinks a little and ticks. With reduced motion everything is still and nothing is lost.
