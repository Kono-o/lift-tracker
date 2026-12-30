# Exercise catalog

413 exercises that cover 2,943 variations with their own records, found by 2,581 names. It ships inside the app, so search is instant and works offline. Supabase stores only a person's own exercises and logs.

It has to work for someone who started yesterday and for a competing athlete. A beginner types "curl", taps one and starts. An advanced lifter picks the exact machine, grip and style, and keeps separate records for each. Both use the same data. The difference is how much is shown.

## The model

```
Family            Curl                         for browsing
└─ Exercise       Preacher curl                what you search for and pick
   └─ Variation   Machine · one side           what you log, with its own weights and records
      └─ Setup    "Hotel gym"                  optional, your own label
```

Only exercises are written by hand. A variation is an exercise plus chosen options, worked out when needed.

**Variation or separate exercise?** It is a variation only if the joints move the same way, the same muscle still comes out on top, and people would look for it under the same name. Machine and EZ-bar preacher curls are one exercise. A hammer curl is its own, because the brachialis takes over from the biceps. Left and right are never separate exercises.

**Options** come from one fixed list in `src/lib/catalog/vocab.ts`, so "grip" means the same thing everywhere. Each has a tracking rule:

- **Separate:** its own weight, progression and records, such as equipment, sides, position, style or range.
- **Note:** remembered with the exercise, but history stays shared, such as grip width, stance, attachment or height.

**Keys** look like `preacher-curl|equipment=machine|sides=one`. The first value of each option is implied and left out, so options can be added later without breaking old logs. IDs are never reused: `ids.txt` records every one, and a retired ID must point to its replacement in `redirects.txt`.

## The numbers

Everything is 0 to 10.

- **Muscles:** how much of a hard set counts for that muscle. 10 is a full set and 5 is half. Scores are written for 44 regions, such as the long head of the biceps, and roll up into 27 familiar muscles.
- **Traits:** skill, balance needed, whole-body fatigue, how hard it is when stretched, setup effort, how common it is, and grip demand. "Good for beginners" is calculated from skill and balance.
- **Joints:** stress on the neck, shoulder, elbow, wrist, lower back, hip, knee and ankle.

These are judgements based on anatomy and general training knowledge. They are not measurements. The 18 exercises where a training study shaped the scores name it in the source (`e` line). Use them to compare exercises, not as medical advice.

Each exercise also says how its weight counts (total, per hand, added to bodyweight, or assistance) and what is logged (weight, reps, time, distance or a mix).

**Assisted lifts** count backwards, because the weight is help. Less help is the record, a set reaches its target with the planned help or less, and progress takes the increment off. They have no volume or estimated max. Zero means no help at all. The database keeps its own short list of these lifts in `is_assisted`, and a test fails if it stops matching the catalog.

Scores feed the weekly sets per muscle, the muscle diagram, the filters and the swaps. Swaps compare muscles, movement and joints, respect the equipment you set in **You → Settings**, and say why: "Same muscles, easier on the elbow."

## Names, sports and search

Names are singular, in sentence case. Equipment appears in the name only when it is not the usual choice. Other names can point to an exercise or straight to a variation, so "DB RDL" opens the Romanian deadlift with dumbbells selected.

Each sport has a role: competition, staple or support. Bench press is a competition lift in powerlifting and a staple in bodybuilding.

Results are ranked by how closely the name matches, then what the person already uses, then how common the lift is.

## Changing the catalog

Edit the text files in `catalog/`, then run `npm run catalog`. It checks everything and writes `src/lib/catalog/data.json` and `how.json`. Never edit those two by hand.

| File | Holds |
|---|---|
| `push` `pull` `legs` `core` `power` `skills` `cardio` `mobility` `special` | The exercises |
| `ladders.txt` | Easier and harder steps, in order |
| `wger.txt` | Where each of the 932 entries of the old catalog went, 8 of them dropped with a reason |
| `ids.txt` | Every ID ever published, written by the build |
| `redirects.txt` | Retired IDs and their replacements |

An exercise looks like this:

```
@ family pattern kind log
Name | equipment | muscles | traits | joints | sports
 o other options and their values, first one implied
 n other names; separated; by semicolons
 v name=option=value            a name that opens a variation
 as option=value: Shown name    the name a variation is shown under
 a option=value: score+1        how an option changes the scores
 no option=value                a pair that does not exist
 c One cue.
 h Short steps. As sentences.
 ! The common mistake.
```

Equipment can carry a rough strength ratio (`dumbbell@0.42`), used once to suggest a starting weight after a swap. Sports end in `!` for competition or `-` for support. The build fails on unknown words, name clashes, a missing ID, an old entry with no outcome, and an option that changes the top muscle.

## In the database

`20261229000000_exercise_catalog.sql` adds `catalog_key` and `setup_label` to saved exercises and logs, and lets a timed set hold a weight and a distance in metres. The app hides these on a database without it.

Older exercises link to the catalog by their old catalog ID or by an exact name. Anything else keeps working by name and can be linked from **Version and details**.

The `wger_*` tables are no longer read by this version. They stay for phones that still run an older one.

## Known limits

- Distance is typed in. There is no GPS.
- There are no photos or videos, only cues, steps and the muscle diagram.
- Other names are mostly English, with some Spanish, German and Italian.
