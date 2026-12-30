# Coach and activity

Goals, routine checks, training blocks, readiness, forecasts, notifications and everyday activity. Everything is fixed rules and arithmetic on a person's own data. The same input always gives the same answer, and every answer says why.

The code is in `src/lib/coach/` and has no server or client dependencies, except for `store.svelte.ts`, `data.ts` and `phone.ts`. The app and the API both build a `Coach` from the same rows, so they always agree.

| File | Answers |
| --- | --- |
| `athlete.ts` | Who trains and what for: goal, level, focus, joints to protect, targets, notification choices. Holds the rules per goal and the useful weekly sets per muscle |
| `routine.ts`, `analyze.ts` | Is this routine any good for that goal, what is wrong, and what would fix it |
| `block.ts` | What each week of a block asks for |
| `recovery.ts` | Training load, how recovered each muscle is, readiness today |
| `estimate.ts` | How strong someone is on a lift now, how sure that is, and how fast it moves. Counts the body in pull-ups, dips and push-ups |
| `strength.ts`, `forecast.ts` | Loads for reps and effort, warm-ups, attempts, DOTS, where a lift is going, why it is stuck |
| `agenda.ts` | Which sessions a day should have, when, and what came of each |
| `discipline.ts` | The discipline score, what lowered it and what today can bring |
| `sleep.ts` | Nights, sleep debt, regularity, bedtime |
| `learn.ts` | What your own data says: rep curve, judging of reps in reserve, sets that work, strength lost from set to set, which signals to trust, what goes with strong days |
| `starting.ts`, `design.ts` | A first load for a new lift, and a first routine |
| `session.ts`, `live.ts` | The briefing before a workout, the next set during it, the debrief after it |
| `guide.ts` | The one next step, and the few questions worth asking |
| `marks.ts`, `body.ts` | Small daily numbers such as caffeine, and body measurements read together with weight and strength |
| `stats.ts`, `standing.ts` | Lift profiles, habits, comparisons, a year in review, percentiles |
| `gaps.ts` | What is missing or going wrong in your data |
| `tuning.ts` | Every setting, with range, default and presets |
| `science.ts` | The studies, and the curves taken from them |
| `activity.ts` | Steps, active minutes, streaks, a reachable next step goal |
| `insights.ts`, `nudges.ts`, `charts.ts` | What stands out, what to notify, data ready to draw |
| `coach.ts` | One object that ties these together. Nothing is computed until it is asked for |
| `store.svelte.ts` | The coach inside the app. It keeps nothing on the device |

## Goals

`profiles.training` holds one JSON object, read by `readAthlete`. A missing or odd value falls back to a default, so old and new clients can share it. Without a chosen level, it is judged from the log: 60 workouts over 6 months is intermediate, 350 over 3 years is advanced. Elite has to be chosen.

## Sessions and start times

`planned_sessions` holds what is not in the routine: a start time for the routine's own workout (`main`), extra sessions, and changes to single dates. The most specific entry wins. `Agenda` lines them up with what was logged and with walks, runs and rides the phone noticed, whatever each app calls them.

- **Late** is counted from the target start. Within the slack of 10 minutes it is on time.
- Without a target, the usual start is shown and never held against anyone.
- A missed session caught up within two days counts as moved and keeps 80%.
- Lateness is stored with the workout (`planned_minute`, `started_minute`), so a later change of plan does not rewrite the past.

## Discipline score

Four parts, each from 0 to 100: showing up (45), starting on time (20), finishing the plan (20) and daily habits (15). A day counts half after 14 days. A part without data is left out and the others share its weight. There is no score before three planned sessions. Pauses and days tagged ill, injured or travel cost nothing.

It says what cost the most lately, and how many points today's session is worth. It judges behaviour, never strength.

## Sleep

Three sources, best first: typed in, measured by an app through Health Connect, worked out from phone use. The last one takes the longest stretch without the phone between 20:00 and 13:00. The phone needs evidence of use on both sides of the quiet period. A recorded shutdown or restart during that period rules it out. A short look can be part of the night if the surrounding quiet periods justify it. Time spent using the phone is subtracted. Recorded sleep uses the main sleep block, excluding separate naps. Duration follows elapsed time across clock changes. It is marked as a guess, has its own certainty, and weighs less in readiness. After four typed nights it is corrected by how far off it was.

From the nights come length against need, debt over 14 nights, regularity, weekend shift, and a bedtime counted back from the next alarm or the usual wake-up time.

## Settings

`KNOBS` in `tuning.ts` lists every rule that is a matter of taste, body or life. The API and **You → Coach** both read that list. Only what differs from a default is stored, so better defaults reach everyone.

## How strong you are

A single best set is noisy: people stop early, have bad days and mistype. So each lift has a level that moves a little every week (a Kalman filter on the logarithm of the estimated max), with a range around it.

- Sets close to failure move it most. A set nobody rated only proves a minimum.
- A value far off is set aside until a second session confirms it. Several weak sessions in a row are believed.
- Lifts done late in a workout, after other work for the same muscles, are allowed to look weaker.
- After three weeks without the lift the level sinks slowly, and the range widens.
- Pull-ups, dips and push-ups count the share of the body they move, from the smoothed body weight of that day. Loads that come back out are what goes on the belt or the machine. Without a weigh-in the app does not guess.

In a simulation of known strength with noisy sets, the average error fell from 4.2% to 0.7% for a steady lifter, and from 38.6% to 2.4% after a sudden loss, against the best of the last weeks as used before. For someone gaining 2% a week it was slightly worse, 1.7% against 1.3%.

## At your side

- **Before**: `brief` has the loads for today, warm-ups, last time, bests within reach, muscles to go easy on and how long it will really take you. A lift that hurt comes with a gentler one for the same muscles.
- **Between sets**: `liveSet` starts from the known level, corrects it with every set of the day and says the next load, the rest and when to stop. It never jumps more than a tenth. The exercise sheet shows it in its advice line.
- **After**: `debrief` compares each lift with what was expected that day and gives the next load.
- **Next step**: `nextStep` always has one answer: set a goal, take a first plan, start, wait, review, sleep or rest.
- **Questions**: `asks` ranks what is unknown by how much an engine would gain from it, and shows three at most. Nothing known is asked again.
- **A first routine**: `designRoutine` starts from a sound skeleton for the days available, picks lifts that fit the gym, the level and sore joints, then lets the routine check improve it. No fix may push a day more than a tenth past the time there is, and the big lifts always come first.

## What is recorded

| By itself | One tap or number, all optional |
| --- | --- |
| Time of every set, so rest between sets | Reps in reserve |
| Start of each workout and how late it was | How hard and how enjoyable a workout was |
| Steps, distance, floors, active minutes, walks and runs | What hurt during a lift, and which joint |
| Nights, wake-ups, screen time, next alarm | Sleep quality, energy, stress, soreness per muscle |
| Pulse and heart rate variability from other apps | Weight, waist, body fat and other measurements |
| | Daily marks: motivation, mood, caffeine, alcohol, protein, hours since a meal, water, creatine, naps, hours on your feet, mobility |

A new daily mark is one line in `marks.ts`. It then has a question, a chart, a place in the API and is compared with strong and weak days.

## Routine check

Eight parts are scored and weighted by goal: weekly volume, balance, frequency, loads and reps, recovery between days, exercise choice, progression, and time. A muscle has four numbers: the least that works, the useful range, and the most that still pays. They scale with goal, level, focus and sport. They come from published dose-response reviews, listed in [SCIENCE.md](SCIENCE.md), and are starting points, not limits.

A finding has a title, a reason, a fix and usually a ready change. `improve` applies changes one at a time and keeps only those that raise the score. `adaptTo` rewrites a routine for other equipment or a sore joint.

## Training blocks

The routine says which lifts on which days. A block bends them week by week and never edits the routine.

| Model | Suits |
| --- | --- |
| Ramp | Building muscle. Your own reps, with volume and effort rising to a deload |
| Linear | Early strength. Reps fall, loads climb |
| Undulating | Strength. A heavy and a volume session of the same lift in a week |
| Block | A meet or a test day. Volume, then heavy work, then a peak and a taper |
| Steady | Keeping strength while something else comes first |

- Loads come from the current estimated max, so a good or bad month moves the plan with it.
- A block can repeat a week, deload now or skip a deload. The date of an event stays fixed.
- When a workout starts, that day's targets are copied into the session (`SessionDetail.plan`). They survive a restart and another device, and do not move during the workout.
- Lifts whose load the block sets are sent with `hold`, so a light deload never becomes the new working weight.

## Readiness

Load, muscle recovery, sleep, how you feel, resting pulse and heart rate variability, each compared with your own normal. A signal without data is left out, never guessed, and `certain` is false when too little is known. Muscle recovery counts in hours up to the planned start, includes runs and other activity, gives work you are not used to more time, and follows how fast you recovered before. After 20 training days with something noted, signals that never told your good days from bad ones lose weight. One very bad signal limits the score. It suggests; it never changes a workout by itself.

## Activity on Android

Counting has two sources, and the larger count for a day wins:

1. **Health Connect** (Android 14 and later, no Google Play services). On recent system updates Android counts steps itself. Steps, distance, floors, sleep, pulse, heart rate variability and workouts from other apps come from here too, if allowed.
2. **The phone's step sensor**, a counter in hardware that runs since the last restart.

`ActivityTracker` is a scheduled system job, not a running service. Android starts it about every 30 minutes, also after a restart, and it stops after a second or two. There is no permanent notification. It adds to a ledger on the phone (`StepLedger`), shows a step or movement notification if one is due, and sends changed days to the account. Days the account has leave the phone after about a week. Unsent ones wait up to 60 days.

Sleep from phone use needs **usage access**, a switch in Android's settings under Apps → Special app access. `PhoneUse` then reads when the screen was on and unlocked, and `Nights` finds the night. Which apps were open is never looked at. For an app that was not installed from a store, recent Android versions may first ask to allow restricted settings on the app's info page.

What to expect:

- Access has to be allowed once in the app. After that the app need not be opened.
- Reading Health Connect with the app closed is a separate permission. Without it, days are filled in the next time the app opens, up to 30 days back.
- Android delays jobs while the phone sleeps or saves battery. Counts are not lost, they arrive later.
- After **Force stop** in Android settings nothing runs until the app is opened once.
- Android does not promise that the step sensor counts while no app listens. Phones do it in practice. Health Connect is the first choice for that reason.
- Steps taken between the last job and a restart are lost to the sensor, not to Health Connect.

### What leaves the phone

Daily totals, nights, screen minutes, walks and workouts, once activity is connected and someone is signed in. The phone gets its own token (`add_activity_device`), of which the database keeps only a hash. The token can add activity to one account and do nothing else. Remove it with `DELETE /activity/phones/{id}`. A phone removed that way stays off until someone connects it again on that phone. Signing out removes the token.

Finished workouts can be written to Health Connect for other apps, if that is allowed. They are written under a fixed id, so sending one twice does not duplicate it.

## Notifications

`planNudges` plans two weeks ahead and Android delivers with the app closed. The plan is replaced whenever something it depends on changes, so logging a workout cancels its reminder. At most one of these a day by default, within the hours someone chose. It never asks for permission by itself. The kinds are in `NUDGES`. Workout-day, check-in and sitting reminders are off until chosen.

Step goal and movement notifications come on top of that, from the phone's own job, because they depend on counts the app has not seen. Movement stays quiet during a workout.

## Database

`20261230000000_training_intelligence.sql` adds `profiles.training`, `activity_days`, `activity_sessions`, `activity_devices`, `check_ins` and `training_blocks`. On a database without it the app keeps the coach off and the API answers `not_ready` where it needs these tables.

`20261231000000_sessions_and_discipline.sql` adds `planned_sessions`, `user_state` for drafts and small choices, a session number and start times on workouts, and nights and phone use on `activity_days`.

`20270101000000_smart_coach.sql` adds daily marks, enjoyment, set times and pain, and cuts what is stored and sent. See [RELIABILITY.md](RELIABILITY.md#staying-within-the-free-plan).
