# Workout product comparison

Reviewed December 2026. Priorities follow the cost of losing a workout, taps between sets and the effort of building a plan.

## Covered now

| Capability | Where others stand | In Lift Tracker |
| --- | --- | --- |
| Set types and effort | [Hevy](https://www.hevyapp.com/features/workout-set-types/), [Strong](https://help.strongapp.io/article/166-set-tags) | Load, type and reps in reserve per set. A warm-up never triggers a load increase. |
| Rep ranges | [Hevy](https://www.hevyapp.com/features/how-to-write-sets-and-reps/) | The load goes up once every set reaches the top of the range. |
| Changing a workout midway | [Hevy](https://www.hevyapp.com/features/workout-log/) | Swaps, additions and shortening apply to today. The plan stays as it was. |
| Editing and moving history | [Strong](https://help.strongapp.io/article/167-adjust-workout-date), [Hevy](https://help.hevyapp.com/hc/en-us/articles/38001424401943-How-to-Import-Strong-App-CSV-Files-and-Export-Your-Data-in-Hevy) | Edits rebuild records and undo load increases they caused. Imports show a preview and skip days that already have a workout. |
| Record types | [Hevy](https://help.hevyapp.com/hc/en-us/articles/35649367857175-Personal-Records-PRs-and-Set-Records-Explained-How-They-Work-in-the-Hevy-App) | Weight, estimated max, reps at a load and session volume, each with its own label. |
| API | [Hevy](https://docs.serval.com/sections/integrations/hevy) offers its API to Pro subscribers only | Free, read and write, with links for spreadsheets and calendars, webhooks and an assistant endpoint. |
| Limited time | [Fitbod](https://help.fitbod.me/hc/en-us/articles/34336407191191-My-Plan) | Fit a session into 20, 30, 45 or 60 minutes. Accessory sets go first. |

## Still open

| Priority | Gap | Acceptance test |
| --- | --- | --- |
| 1 | One workout per day | Sessions get their own ids. Two workouts on one date keep separate records, and the API accepts both without `on_conflict`. |
| 2 | Named phases, deloads and percentage targets, as in [Boostcamp](https://www.boostcamp.app/features/program-builder) and [Liftosaur](https://www.liftosaur.com/doc/liftoscript) | The next four weeks can be previewed, and each load change says why it happens. |
| 3 | Equipment profiles for home and gym | Swaps and the plate calculator only offer what the chosen place has. |
| 4 | Writing workouts to Health Connect | A workout read back through two paths appears once. |
| 5 | A watch app | A set can be logged without the phone and syncs once. |
