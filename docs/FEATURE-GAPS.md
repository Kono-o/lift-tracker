# Workout product comparison

Reviewed December 2026. Priorities follow the cost of losing a workout, taps between sets and the effort of building a plan.

## Covered now

| Capability | Where others stand | In Lift Tracker |
| --- | --- | --- |
| Set types and effort | [Hevy](https://www.hevyapp.com/features/workout-set-types/), [Strong](https://help.strongapp.io/article/166-set-tags) | Load, type and reps in reserve per set. A warm-up never triggers a load increase. |
| Rep ranges | [Hevy](https://www.hevyapp.com/features/how-to-write-sets-and-reps/) | The load goes up once every set reaches the top of the range. |
| Changing a workout midway | [Hevy](https://www.hevyapp.com/features/workout-log/) | Swaps, additions and shortening apply to today. The plan stays as it was. |
| Editing and moving history | [Strong](https://help.strongapp.io/article/167-adjust-workout-date), [Hevy](https://help.hevyapp.com/hc/en-us/articles/38001424401943-How-to-Import-Strong-App-CSV-Files-and-Export-Your-Data-in-Hevy) | Edits rebuild records and undo load increases they caused. Imports show a preview, keep several workouts of a day apart and skip what is already there. |
| Record types | [Hevy](https://help.hevyapp.com/hc/en-us/articles/35649367857175-Personal-Records-PRs-and-Set-Records-Explained-How-They-Work-in-the-Hevy-App) | Weight, estimated max, reps at a load and session volume, each with its own label. |
| API | [Hevy](https://docs.serval.com/sections/integrations/hevy) offers its API to Pro subscribers only | Free, read and write, with links for spreadsheets and calendars, webhooks and an assistant endpoint. |
| Limited time | [Fitbod](https://help.fitbod.me/hc/en-us/articles/34336407191191-My-Plan) | Fit a session into 20, 30, 45 or 60 minutes. Accessory sets go first. |
| Phases, deloads and planned loads | [Boostcamp](https://www.boostcamp.app/features/program-builder), [Liftosaur](https://www.liftosaur.com/doc/liftoscript) | Five models, picked by goal and level. Every session of a block can be previewed, and each load says why. Loads follow your current max. |
| Routine analysis | Usually a chart of sets per muscle | A score against your goal in eight parts, with a reason and a ready fix for each finding. |
| Steps without a watch | Usually needs the app open or Google Fit | Android's own counter and the step sensor, read by a system job with the app closed. |
| Several sessions a day | Often one list without a plan behind it | Up to nine, planned or not, each with a target start. Runs and walks are matched by themselves. |
| Being on time | Usually only a streak | A discipline score with four parts, what lowered it, and fair rules for illness and travel. |
| Sleep without a watch | Needs a wearable, or the phone on the mattress | Health Connect if something measured it, otherwise from when the phone was last and first used. |
| Learning from your own data | Usually fixed formulas | Your own rep curve, your error in reps in reserve, sets per muscle that worked, and what goes with strong days. |
| Advice between sets | A fixed plan, or a new weight next time | Every set of the day corrects the next load and rest, starting from your known strength. It says when more sets stop paying. |
| Body-weight lifts | Usually only the added weight | Pull-ups, dips and push-ups count the body, with a real max and planned loads. |
| Knowing what to do next | A calendar | One next step at any time, and at most three questions, chosen by what the coach would gain. |
| Settings | A few switches | Every rule of the coach, with presets, and the studies behind them. |

All of it can be reached in the app and through the API.

## Still open

| Priority | Gap | Acceptance test |
| --- | --- | --- |
| 1 | A finished look | The black and white skeleton covers every feature. Colour, type and motion come next, without moving things around. |
| 2 | Equipment profiles for home and gym | Swaps and the plate calculator only offer what the chosen place has. |
| 3 | A watch app | A set can be logged without the phone and syncs once. |
| 4 | Steps on iPhone | HealthKit fills the same ledger. There is no iOS app yet. |
