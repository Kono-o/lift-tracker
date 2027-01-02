# Design

Black, white and heat. The chrome is greyscale, and white is the only colour that asks for a tap. Colour belongs to data.

## Colour

- The family says what something is about: `ember` training and movement, `iris` plan, coach and habits, `orchid` body, `jade` recovery and sleep, `cobalt` strength, `silver` everything neutral.
- How far up the ramp says how much of it there is. `heat(share, family)` in `src/lib/ui/heat.ts` is the only place a data colour is made. In CSS, `data-heat="jade"` sets `--h1` (coldest) to `--h6` (hottest) for everything inside.
- Several series in one chart use `SERIES`, which stays apart for colour-blind eyes.
- Yellow (`--now`) is only the needle on a scale.
- Nothing is said by colour alone: a number or a word is always next to it.

## Type

Hanken Grotesk, sentence case. The one number a page is about is drawn in dots (`DotNum`). No capitals for labels, no small text above headings, no middle dots between facts: commas do.

## Parts

| Part | Use |
|---|---|
| `Hero` | The one number a page is about, on a field of its heat. At most one a page |
| `Glow` | The field itself. Its ridges follow real values where there are any. Turns off with reduced motion |
| `Well` | A tile with one value that leads to a page. Its rim is brighter the fuller it is |
| `Meter`, `Ruler`, `Scale` | A share of a range, a value you drag, an answer from 1 to 5 |
| `Item` in `.list` | Every list. Lists lie on the page, parted by hairlines, never in boxes |
| `Sheet` | Every task that returns to where you were. Cancel left, the main action right |
| `Pick`, `Switch`, `Options`, `Tabs` | One of a few, on or off, one of many, parts of one thing |
| `Empty`, `Notice`, `Failure` | Nothing yet and what to do, what went wrong here, the whole app stopped |

Buttons: `.solid` is the one main action, plain is the rest, `.danger` cannot be undone.

## Layout

Made for 412 px first. From 900 px the tabs move to the top with the pages of a tab under them, and from 1000 px pages take two columns: what you came for left, what it leads to right. Touch targets are 44 px or more.

## Motion

Motion answers a tap or shows a change: numbers change dot by dot, sheets spring, a press sinks a little and ticks. With reduced motion everything is still and nothing is lost.
