# The science behind the coach

Every rule that rests on research, what was found, and what the app does with it. The list lives in `src/lib/coach/science.ts`, and `GET /evidence` returns the same one. Reviewed December 2026.

Study results are averages over groups. The app starts from them and moves toward your own data once there is enough of it.

| Topic | What was found | What it is used for | Evidence | Source |
| --- | --- | --- | --- | --- |
| Weekly sets | Growth starts at about 4 weekly sets per muscle and keeps rising with less and less per set. Sets that only involve a muscle indirectly count about half. Strength needs far less: gains flatten after about 5 sets. | Weekly set ranges, the growth curve, half credit for indirect work, and lower volume targets for strength. | strong | [Pelland et al. 2024, 67 studies, 2,058 people](https://sportrxiv.org/index.php/server/preprint/view/460) |
| Sets in one session | Past about 11 sets for one muscle in a session, more sets add little size. For strength in a lift that point comes after about 2 hard sets. | A warning when one session holds more than 11 sets for a muscle. | moderate | [Remmert et al. 2025](https://sportrxiv.org/index.php/server/preprint/view/537) |
| Times a week | With the same weekly sets, training a muscle more often hardly changes growth. Strength in a lift does improve with practice several times a week. | Frequency weighs little for building muscle and more for strength. | strong | [Pelland et al. 2024](https://sportrxiv.org/index.php/server/preprint/view/460) |
| Closeness to failure | Muscles grow more when sets end closer to failure. Strength gains are similar over a wide range of reps left in reserve. | Reps-in-reserve targets: 0 to 3 for size, 1 to 4 for strength. | moderate | [Robinson et al. 2024](https://sportrxiv.org/index.php/server/preprint/view/295) |
| Rest between sets | Resting more than 60 seconds gives slightly more growth. Beyond 90 seconds nothing more was seen. | Rest targets of 90 seconds for smaller lifts and longer for heavy ones. | moderate | [Singer et al. 2024](https://pubmed.ncbi.nlm.nih.gov/39205815/) |
| Guidelines | Consistency matters more than any detail. Train each muscle at least twice a week, use heavy loads for strength and about 10 weekly sets for size. | Why showing up is the largest part of the discipline score, and the defaults for general fitness. | strong | [American College of Sports Medicine 2026, 137 reviews](https://acsm.org/resistance-training-guidelines-update-2026/) |
| Judging reps in reserve | People have about one more rep left than they think, and judge better close to failure. | Your own error is measured from sets taken to failure and corrected. | strong | [Halperin et al. 2022](https://pubmed.ncbi.nlm.nih.gov/34542869/) |
| Reps and loads | How many reps go with a share of the max differs by exercise and person far more than by sex, age or training: 14 at 70% on a bench press, 19 on a leg press. | Each lift gets its own curve once enough hard sets are logged. | strong | [Nuzzo et al. 2024](https://pmc.ncbi.nlm.nih.gov/articles/PMC10933212) |
| Short nights | Sleeping six hours or less lowers performance the next day by about 7.6% overall and maximal strength by about 2.9%. Mornings suffer least. | The expected change of today’s strength. | moderate | [Craven et al. 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC9584849/) |
| Regular sleep | Sleeping at the same times predicts long-term health better than sleeping long. | Regularity is part of the sleep score, next to length. | moderate | [Windred et al. 2024, 60,977 people](https://pmc.ncbi.nlm.nih.gov/articles/PMC10782501) |
| Sleep from phone use | The longest night gap in phone use matches measured sleep times closely, with a typical error of 7% in length. It overestimates sleep in people who use their phone little. | Sleep guessed from phone use, with a lower certainty when the phone is hardly touched. | moderate | [Borger et al. 2019, 79 people](https://pmc.ncbi.nlm.nih.gov/articles/PMC6662846/) |
| Training load | The popular ratio of recent to usual load does not predict injury and is partly an artefact. | Load is only compared with your own normal weeks, and never presented as an injury risk. | moderate | [Impellizzeri et al. 2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC7534938) |
| Heart rate variability | One morning says little. The seven-day average against your own normal does. | Variability is averaged over a week on a log scale before it counts. | moderate | [Australian Institute of Sport](https://www.ais.gov.au/__data/assets/pdf_file/0013/1130260/HRV-BPG_FINAL.pdf) |
| Time off | Strength holds for about three weeks and then falls. After ten weeks off, half the time was enough to get it all back. | When estimated strength starts to fade, and the comeback plan. | moderate | [Halonen et al. 2024; Bosquet et al. 2013](https://pubmed.ncbi.nlm.nih.gov/39364857/) |
| Easy weeks | Lifters take an easier week about every five to six weeks. A full week off cost some strength and gave no extra growth. | Easy weeks cut sets and load instead of stopping. | limited | [Rogerson et al. 2024; Coleman et al. 2024](https://pmc.ncbi.nlm.nih.gov/articles/PMC10809978/) |
| Recovery | Sets to failure take one to two days longer to recover from than the same work stopped short. | Sets to failure weigh more in muscle recovery. | moderate | [Morán-Navarro et al. 2017](https://pubmed.ncbi.nlm.nih.gov/28965198/) |
| Steps | Most of the health gain comes by 5,000 to 7,000 steps a day. | The first step target for people who walk little. | strong | [Ding et al. 2025, The Lancet Public Health](https://pubmed.ncbi.nlm.nih.gov/40713949/) |
| Losing weight | Losing about 0.5 to 1% of body weight a week keeps the most muscle. | The warning when weight falls faster. | moderate | [Ruiz-Castellano et al. 2021, review](https://pmc.ncbi.nlm.nih.gov/articles/PMC8471721) |
| Exercise order | Strength improves most in the exercises done at the start of a session. For growth the order makes no difference. | A lift you have a goal for should come early, and a lift done late is not judged by the same measure. | moderate | [Nunes et al. 2021, review](https://pubmed.ncbi.nlm.nih.gov/32077380/) |
| Adjusting on the day | Choosing loads by how the day goes gives similar strength gains to fixed percentages. Stopping sets with less loss of speed gives slightly more strength; going further gives more growth. | Loads follow today’s sets, and strength goals stop at less fatigue than muscle goals. | moderate | [Hickmott et al. 2022, 15 studies](https://pmc.ncbi.nlm.nih.gov/articles/PMC8762534/) |
| Unfamiliar work | The first session of unfamiliar work does the most damage. A second one within weeks does far less. | Work you are not used to counts for more in muscle recovery, but only the first time. | moderate | [Doma et al. 2023](https://pmc.ncbi.nlm.nih.gov/articles/PMC10356650) |
| Training while losing weight | Eating too little holds back muscle gain but not strength gain. A shortfall of about 500 kcal a day was enough to stop muscle gain. | Strength is expected to hold while weight falls slowly, and a drop is a sign to slow down. | moderate | [Murphy and Koehler 2022](https://www.pubmed.gov/34623696/) |
| Gaining weight | For building muscle, gaining about 0.25 to 0.5% of body weight a week is advised, and less for advanced lifters. | When a gain counts as good and when as fast. | limited | [Iraki et al. 2019, review](https://pmc.ncbi.nlm.nih.gov/articles/PMC6680710) |
| Protein | More than about 1.6 g of protein per kilogram of body weight a day added no further muscle. | The question whether you had enough protein. | strong | [Morton et al. 2018, 49 studies, 1,863 people](https://pubmed.ncbi.nlm.nih.gov/28698222/) |
| Strength norms | Percentiles of squat, bench press and deadlift by sex, age and weight class, from drug-tested meets. | Percentiles among competitive lifters, and which of the three lifts lags. | strong | [van den Hoek et al. 2024, 809,986 competition results](https://pubmed.ncbi.nlm.nih.gov/39060209/) |

## What it learns from you

| From | It works out | Needs |
| --- | --- | --- |
| Every set with reps, load and reps in reserve | How strong you are on each lift, how sure that is, and how fast it moves. A set without a rating only proves a minimum; a mistyped one is given little say | One hard set. Surer with every session |
| Sets taken close to failure | Your own rep curve for a lift, in place of the standard formula | Hard sets on five or more days, at different loads |
| Sets to failure after a guess | How far off your reps in reserve are | Six such sets |
| How many reps you usually leave | What a set without a rating probably meant | A handful of rated sets |
| The time of each set | How much you lose from set to set, and how long you need to rest | A dozen pairs of sets |
| Check-ins that name a sore muscle | How fast you recover, muscle by muscle | Six ratings |
| Nights you type in | How far off the phone's guess is | Four nights |
| Check-ins and nights next to how strong you were | Which readiness signals to believe for you | 20 training days with something noted |
| Months of sets and strength per muscle | The weekly sets that worked best for you | Six months |
| Sleep, rest days, time of day, steps, stress and daily notes such as caffeine | What goes together with your strong days | At least 14 sessions. Chance is corrected for looking at many things at once |
| Weigh-ins, waist, body fat and strength | Whether you gain muscle, gain fat or lose it | Four weigh-ins over two weeks |

## Choices of ours

No study gives these numbers. They are defaults, and almost all can be changed in the settings.

- The discipline score counts showing up 45, starting on time 20, finishing the plan 20 and daily habits 15. A day counts half after two weeks. Showing up weighs most because consistency matters most in the guidelines.
- Ten minutes after the target is still on time. Two hours late earns nothing for punctuality, but the session still counts as done.
- The weights of the readiness signals, and the scores from which it says push or rest.
- How muscle recovery falls and rises between sessions.
- The starting load for a lift you have never done. It uses typical ratios between trained lifters' maxes and stays well below them.
- When a lift is done for the day: 12% lost since the first set for strength, 18% for the rest.
- The order in which questions are asked.

## Limits

- Sleep from phone use is an estimate. It is too long for people who put the phone away early, and it cannot see sleep quality.
- Going together is not causing. Late workouts may be weaker because of a long day, not because of the hour.
- Percentiles compare you with people who compete, who are much stronger than most gym-goers.
- Pull-ups, dips and push-ups count your body weight in, so they need a weigh-in now and then.
- Nothing here is medical advice.

## Weigh-ins and interpretation

[Frija-Masson et al.](https://pubmed.ncbi.nlm.nih.gov/33929337/) found substantially larger errors for body composition than weight on the three scales studied. That study does not validate the Cult protocol. The app separates recorded weight, resistance-derived estimates and profile estimates. Standing pulse does not fill a resting heart rate gap. Impedance-based fat estimates do not drive readiness, load increases or diagnoses.

The profile fallback uses the adult [Deurenberg equation](https://pubmed.ncbi.nlm.nih.gov/2043597/) with unrounded BMI, limited to the study's BMI range and ages 18–83 in the app. A missing or unsupported coefficient withholds the sex-specific estimate. The former body-age lookup was removed because it merely rebinned fat percentage and chronological age.

The following are engineering choices, not validated physiological cutoffs.

- Each local day contributes one median. Leave missed days empty. Flag a departure exceeding the larger of 3 kg and 8% from the recent median for review. A second similar day within a week can establish a new baseline. Retain the original readings.
- A 42-day trend requires at least four accepted dates spanning 14 days with a reading within ten days. Use the median pairwise weekly slope and report robust residual scatter. Suppress comparisons between different estimate methods.
- Use smoothed mass for body-weight movements. Stop carrying mass forward after 28 days. A recent reference mass can normalize old belt loads when historical measurements are missing. This does not add observations to the weight chart.
- Learn a reminder interval after at least four distinct dates. Quiet hours, enabled reminder types, training breaks and daily limits apply. A missed entry is never converted to zero.

Product references include [Hevy's CSV transfer](https://help.hevyapp.com/hc/en-us/articles/38001424401943-How-to-Import-Strong-App-CSV-Files-and-Export-Your-Data-in-Hevy), [MacroFactor's weight trend](https://help.macrofactorapp.com/en/articles/21-weight-trend) and [Withings' handling of unknown measurements](https://support.withings.com/hc/en-us/articles/115009126147-Body-Retrieving-unknown-measurements). The app flags unusual observations for review without guessing another person's identity.
