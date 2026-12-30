/**
 * Shapes in a compact notation: "type? - description". A trailing ? means the value can be null.
 * The OpenAPI file, the docs page and the tests all read these, so they cannot drift apart.
 */
export type Node = string | { [key: string]: Node } | [Node];
type Json = Record<string, any>;

const units = 'string - Unit of every weight in this response: kg or lb';

export const SCHEMAS = {
	Set: {
		number: 'integer - Position in the exercise, from 1', type: 'string - working, warmup, drop or failure', weight: 'number? - Load. Null for timed sets without one',
		reps: 'integer?', seconds: 'integer? - Length of a timed set', distance: 'number? - Metres covered in a timed set', rir: 'integer? - Reps left in reserve', estimated_1rm: 'number? - Epley estimate, up to 12 reps',
		records: ['string - weight, reps, e1rm, time or distance'], at: 'integer? - Seconds into the workout', rest_seconds: 'integer? - Rest before it, when the times are known'
	},
	LoggedExercise: {
		id: 'string', name: 'string', catalog_key: 'string? - The built-in variation, as in /movements', setup: 'string? - Your own label, such as a gym', kind: 'string - reps or time', assisted: 'boolean', note: 'string?', muscles: ['string - Main muscles'],
		target_sets: 'integer?', target_reps: 'integer?', target_reps_max: 'integer? - Top of the rep range', target_seconds: 'integer?',
		volume: 'number - Weight times reps over working sets', top_weight: 'number?', top_reps: 'integer?', estimated_1rm: 'number?', sets: ['#Set'], pain: { level: 'integer - 1 to 5', joint: 'string?' }
	},
	Workout: {
		id: 'string - Names it in /workouts/{date}: the day, and from the second workout of a day on day and number, such as 2026-12-29.2', date: 'date - Local calendar day', session: 'integer - Which workout of the day, from 1', name: 'string', status: 'string - completed, in_progress, skipped or rest',
		workout_id: 'string? - The routine workout it came from', duration_seconds: 'integer?', notes: 'string?', sets: 'integer - Working sets', volume: 'number',
		records: 'integer - Exercises with a new record', hit_all_targets: 'boolean', exercises: ['#LoggedExercise'], target_start: 'string? - HH:MM, when it should have started', start_time: 'string? - HH:MM, when it did', late_minutes: 'integer? - Below zero is early', effort: 'number? - The whole session, 1 to 10', enjoyment: 'integer? - 1 to 5', started_at: 'datetime?', created_at: 'datetime', updated_at: 'datetime'
	},
	SetRow: {
		date: 'date', workout: 'string', exercise_id: 'string', exercise: 'string', set: 'integer', type: 'string', weight: 'number?', reps: 'integer?', seconds: 'integer?', distance: 'number?',
		rir: 'integer?', volume: 'number', estimated_1rm: 'number?', records: 'string - Space-separated', exercise_note: 'string?', workout_note: 'string?', session: 'integer', at: 'integer? - Seconds into the workout'
	},
	Exercise: {
		id: 'string', name: 'string', catalog_key: 'string? - The built-in variation, as in /movements', setup: 'string? - Your own label, such as a gym', kind: 'string - reps or time', assisted: 'boolean - The weight is help from a machine or band, so less is better. No volume or max', weight: 'number? - Load for the next session', sets: 'integer', reps: 'integer?', reps_max: 'integer?',
		seconds: 'integer?', increment: 'number - Added once every set reaches its target. Taken off when assisted', rest_seconds: 'integer', note: 'string?', muscles: ['string'], supporting_muscles: ['string']
	},
	PlannedExercise: {
		id: 'string', name: 'string', catalog_key: 'string?', setup: 'string?', kind: 'string', assisted: 'boolean', sets: 'integer', reps: 'integer?', reps_max: 'integer?', seconds: 'integer?', weight: 'number?', rest_seconds: 'integer',
		note: 'string?', superset_with_next: 'boolean', target_rir: 'integer? - Reps to leave in reserve. Set while a training block runs', why: 'string? - What the block is after'
	},
	PlannedWorkout: { id: 'string', name: 'string', estimated_minutes: 'integer', exercises: ['#PlannedExercise'] },
	ExerciseSession: {
		date: 'date', sets: ['#Set'], volume: 'number', top_weight: 'number?', top_reps: 'integer?', estimated_1rm: 'number?', best_seconds: 'integer?', best_distance: 'number? - Metres', note: 'string?'
	},
	ExerciseDetail: {
		exercise: '#Exercise', last_session: '#ExerciseSession?', records: '#Records?',
		suggestion: { weight: 'number? - Set when the advice is a specific load', title: 'string', why: 'string' }
	},
	Records: {
		exercise_id: 'string', exercise: 'string', assisted: 'boolean', top_weight: 'number? - Heaviest, or the least help when assisted', top_reps: 'integer? - Reps at the top weight', estimated_1rm: 'number?', best_volume: 'number - Best single session',
		best_seconds: 'integer?', best_distance: 'number? - Metres', rep_maxes: [{ reps: 'integer', weight: 'number', date: 'date' }], sessions: 'integer', last_date: 'date'
	},
	Today: {
		date: 'date', status: 'string - planned, rest, in_progress, completed or skipped', phase: 'string? - Where you are in your training block', planned: '#PlannedWorkout? - The next one still to do', log: '#Workout? - The running or last one', sessions: ['#AgendaItem'],
		next: { date: 'date', name: 'string' }
	},
	Summary: {
		date: 'date', username: 'string?', today: { status: 'string', name: 'string?' },
		week: { start: 'date', sessions: 'integer', goal: 'integer', sets: 'integer', volume: 'number', duration_seconds: 'integer' },
		streak_weeks: 'integer - Weeks in a row that met the goal', total_sessions: 'integer',
		last_workout: { date: 'date', name: 'string', days_ago: 'integer', sets: 'integer', volume: 'number' },
		next_workout: { date: 'date', name: 'string' }, body_weight: { weight: 'number', measured_at: 'datetime' }
	},
	Stat: {
		period: 'string? - First day of the period, when grouped by time', exercise: 'string?', muscle: 'string?', sessions: 'integer', sets: 'number - Working sets. Each muscle gets its share of the set',
		reps: 'integer?', volume: 'number?', duration_seconds: 'integer?', estimated_1rm: 'number?'
	},
	Routine: {
		id: 'string', name: 'string', active: 'boolean', owned: 'boolean - False for a routine you follow', mode: 'string - weekly or cycle',
		cycle_length: 'integer?', cycle_start: 'date?', days: [{ day: 'string - Weekday, or day number in a cycle', workout: 'string?' }], workouts: ['#PlannedWorkout']
	},
	Day: { date: 'date', weekday: 'string', start: 'string? - Target start, HH:MM', also: ['string - Other sessions of the day, with their time'], workout_id: 'string?', workout: 'string? - Null on a rest day', status: 'string? - Set once something is logged' },
	WeightReport: {
		from: 'date', to: 'date', status: 'string - ready, sparse, stale or missing', days_observed: 'integer', days_missing: 'integer',
		span_days: 'integer', days_since: 'integer?', readings: 'integer', review_dates: ['date'], scale_readings: 'integer',
		with_pulse: 'integer', with_resistance: 'integer', trend_kg: 'number?', kg_per_week: 'number?', scatter_kg: 'number?',
		measurement_id: 'string?', bmi: 'number?', estimated_body_fat_pct: 'number?', estimate_method: 'string? - bia or estimate'
	},
	ScaleCapture: { frames: 'integer', ended: 'string', raw: 'number?' },
	BodyReading: { id: 'string', measured_at: 'datetime', weight: 'number', heart_rate: 'integer?', impedance_ohms: 'number?', impedance_source: 'string?', captured_version: 'integer?', capture: '#ScaleCapture?', source: 'string - scale or manual', device: 'string?' },
	Metric: { id: 'string', name: 'string', unit: 'string', target: 'number?', lower_is_better: 'boolean - Whether the target is a ceiling', latest: { date: 'date', value: 'number' } },
	MetricEntry: { date: 'date', value: 'number', metric: 'string', metric_id: 'string', unit: 'string' },
	Movement: {
		key: 'string - Send it as catalog_key', name: 'string', muscles: ['string'], supporting_muscles: ['string'], equipment: ['string - Every kind it can be done with'], needs: ['string - Bench, rack and the like'],
		kind: 'string', weight_counts: 'string - total, per_hand, added_to_bodyweight, assistance or not_counted', tip: 'string?', sports: ['string'], also_called: ['string'], scores: 'object - 0 to 10. muscles is each muscle’s share of a set', options: 'object - Add to the key as |name=value. The first value is implied'
	},
	Event: { id: 'integer - Cursor for the after parameter', type: 'string', created_at: 'datetime', message: 'string - Ready to show to a person', data: 'object' },
	Webhook: { id: 'string', url: 'string', events: ['string'], active: 'boolean', last_status: 'integer?', last_error: 'string?', last_delivered_at: 'datetime?', created_at: 'datetime' },
	Account: {
		username: 'string?', created_at: 'datetime?', units: 'string - Preferred lifting unit in the app', weekly_goal: 'integer', week_starts_on: 'string', equipment: ['string - What your gym has. Empty means everything'], time_zone: 'string', today: 'date',
		profile: { height_cm: 'number?', sex: 'string?', date_of_birth: 'date?', activity: 'string?' },
		key: { name: 'string', can_write: 'boolean', expires_at: 'datetime?', remaining: 'integer - Calls left this minute' }
	},
	Goals: {
		goal: 'string', about: 'string', sport: 'string?', level: 'string - beginner, intermediate, advanced or elite', level_chosen: 'boolean - False when judged from your log', days_per_week: 'integer?', minutes: 'integer?', focus: ['string'], protect: ['string'], step_goal: 'integer', sleep_goal: 'number - Hours',
		targets: [{ exercise: 'string', weight: 'number', reps: 'integer', by: 'date?' }], weight_target: { weight: 'number', by: 'date?' }, event: { name: 'string', date: 'date' }, pauses: [{ from: 'date', to: 'date', why: 'string?' }], set_ranges: [{ muscle: 'string', low: 'number', high: 'number', most: 'number' }], notifications: { on: 'boolean', from: 'string', to: 'string', kinds: 'object' }
	},
	Prescription: {
		exercise: 'string', catalog_key: 'string?', sets: 'integer', reps: 'integer?', reps_max: 'integer?', seconds: 'integer?', weight: 'number?', rest_seconds: 'integer', superset_with_next: 'boolean', target_rir: 'integer? - Reps to leave in reserve', percent_of_max: 'integer?', why: 'string?'
	},
	RoutineAnalysis: {
		routine: 'string', score: 'number - 0 to 100', grade: 'string - excellent, good, fair or needs_work', goal: 'string', level: 'string', scores: 'object - Each area from 0 to 100', strengths: ['string'],
		findings: [{ id: 'string', area: 'string', severity: 'string - fix, improve or note', title: 'string', why: 'string', fix: 'string?', workout: 'string?', exercise: 'string?', cost: 'number - Points it takes off the score', automatic: 'boolean - improve can do it for you' }],
		muscles: [{ muscle: 'string', sets: 'number - Weekly, with a share for helping muscles', direct_sets: 'number', days: 'number - Times a week', useful_low: 'number', useful_high: 'number', most: 'number - More than this is hard to recover from', state: 'string - none, low, good, high or too_high' }],
		regions: [{ region: 'string', muscle: 'string', sets: 'number' }], patterns: [{ pattern: 'string', sets: 'number' }], workouts: [{ workout: 'string', minutes: 'integer', sets: 'integer', fatigue: 'number', times_per_week: 'number' }],
		joints: [{ joint: 'string', stress: 'number', limit: 'number' }], reps: { heavy: 'number', middle: 'number', high: 'number' }, weekly: { sessions: 'number', sets: 'number', minutes: 'integer' }
	},
	RoutineImprovement: { routine: 'string', before: 'number', after: 'number', applied: 'boolean', steps: [{ title: 'string', fix: 'string', gain: 'number' }], workouts: [{ workout: 'string', days: ['string'], exercises: ['#Prescription'] }] },
	RoutineAdaptation: { routine: 'string', saved_as: 'string?', swapped: [{ workout: 'string', from: 'string', to: 'string', why: 'string' }], left_out: [{ workout: 'string', exercise: 'string' }], workouts: [{ workout: 'string', days: ['string'], exercises: ['#Prescription'] }] },
	Block: {
		id: 'string? - Null in a preview', name: 'string', status: 'string - active, done or stopped', goal: 'string', model: 'string', about: 'string', routine: 'string?', starts_on: 'date', ends_on: 'date', event: { name: 'string', date: 'date' }, current_week: 'integer?',
		weeks: [{ week: 'integer', starts_on: 'date', phase: 'string - base, build, peak, deload, taper or hold', why: 'string', main_lifts: [{ focus: 'string - heavy, volume, speed or own', reps: 'integer? - Null keeps the routine’s reps', rir: 'integer', sets_factor: 'number - Times the routine’s sets' }], other_lifts: { rir: 'integer', sets_factor: 'number' } }]
	},
	BlockDay: { date: 'date', weekday: 'string', week: 'integer', phase: 'string', workout: 'string', exercises: ['#Prescription'] },
	Readiness: {
		date: 'date', score: 'integer - 0 to 100', state: 'string - push, normal, ease or rest', certain: 'boolean', title: 'string', advice: 'string', signals: [{ signal: 'string - load, muscles, sleep, feeling, heart or variability', score: 'integer', why: 'string' }],
		sets_factor: 'number - Times today’s sets', extra_rir: 'integer', avoid: ['string - Muscles in today’s plan that need another day'], expect: { change_percent: 'number - Strength to expect today against normal', why: 'string' }, muscles: [{ muscle: 'string', fresh: 'integer - 100 is fully recovered', ready_in_days: 'integer', ready_in_hours: 'integer', last_trained: 'date?', sets_7d: 'number' }]
	},
	Insight: { id: 'string - Stays the same while it is true', kind: 'string', tone: 'string - good, info or warn', title: 'string', body: 'string', exercise: 'string?', muscle: 'string?' },
	Review: {
		start: 'date', end: 'date', sessions: 'integer', goal: 'integer', sets: 'integer', volume: 'number', minutes: 'integer', change: 'number? - Volume against the week before. 0.1 is 10% more', records: [{ exercise: 'string', weight: 'number?', reps: 'integer?' }], steps: 'integer? - A day', sleep_hours: 'number?', planned: 'integer - Sessions planned', kept: 'integer', started_on_time: 'integer', late: 'integer', discipline: 'integer? - Score at the end of the week', best: 'string', next: 'string'
	},
	Chart: {
		name: 'string', title: 'string', kind: 'string - line, bar, stacked or heatmap', unit: 'string', x: 'string - date or category', series: [{ key: 'string', label: 'string', unit: 'string', points: [{ x: 'string', y: 'number' }], band: [{ x: 'string', low: 'number', high: 'number' }] }],
		ranges: [{ x: 'string? - One category, or null for the whole chart', low: 'number', high: 'number', label: 'string' }], marks: [{ x: 'string', label: 'string' }]
	},
	Forecast: {
		exercise: 'string', enough_data: 'boolean - Needs four sessions over two weeks', estimated_max: 'number?', body_weight_included: 'number? - The part of your body the lift moves. It is inside every max here', per_week: 'number?', sessions: 'integer', outlook: [{ weeks: 'integer', low: 'number', likely: 'number', high: 'number' }],
		target: { weight: 'number', reps: 'integer', date: 'date? - Null when it is not in sight', by: 'date?', on_time: 'boolean?' }, stuck: { weeks: 'integer', causes: [{ cause: 'string', fix: 'string' }] }
	},
	Total: { squat: 'number', bench: 'number', deadlift: 'number', total: 'number', dots: 'number?' },
	Nudge: { kind: 'string', at: 'string - Local time', title: 'string', body: 'string' },
	ActivityDay: {
		date: 'date', steps: 'integer?', distance_m: 'integer?', floors: 'integer?', active_minutes: 'integer? - Brisk', vigorous_minutes: 'integer?', sleep_minutes: 'integer?', resting_hr: 'integer?', hrv_ms: 'number?', night: { bed: 'string', wake: 'string', awake_minutes: 'integer?', wakings: 'integer?', source: 'string - typed, measured or guess' }, phone: { screen_minutes: 'integer?', pickups: 'integer?', late_minutes: 'integer? - On screen in the hour before bed' }, steps_by_hour: ['integer'], sources: ['string']
	},
	ActivitySession: { id: 'string', kind: 'string', started_at: 'datetime', ended_at: 'datetime', minutes: 'integer', steps: 'integer?', distance_m: 'integer?', source: 'string' },
	ActivitySummary: {
		date: 'date', steps: 'integer', goal: 'integer', left: 'integer', pace: 'string? - reached, ahead, on_track or behind, for this time of day', average_7d: 'integer?', average_before: 'integer? - The four weeks before', change: 'number?', streak_days: 'integer', best: { date: 'date', steps: 'integer' }, suggested_goal: 'integer?',
		active_minutes_7d: 'integer - Vigorous minutes count twice', active_goal: 'integer', sleep: { average_minutes: 'integer', last_night_minutes: 'integer?', spread_minutes: 'integer' }, busiest_hour: 'integer?', weekdays: [{ weekday: 'string', steps: 'integer' }], days_since_last_count: 'integer?'
	},
	Phone: { id: 'string', name: 'string', created_at: 'datetime', last_seen_at: 'datetime?' },
	CheckIn: { date: 'date', sleep_hours: 'number?', sleep_quality: 'integer?', energy: 'integer?', stress: 'integer?', soreness: 'integer?', sore: 'object', pain: 'object', bed: 'string?', wake: 'string?', tags: ['string'], marks: 'object - As in /marks', note: 'string?' },
	AgendaItem: {
		date: 'date', state: 'string - due, late, active, done, skipped, missed, moved, excused, ahead or extra', name: 'string', kind: 'string - workout or activity', activity: 'string?', workout_id: 'string?', plan_id: 'string? - In /plans', main: 'boolean - The routine’s own workout of the day',
		target: 'string? - Start to aim for, HH:MM', target_kind: 'string? - set by you, or usual: what you tend to do, never held against you', started: 'string?', late_minutes: 'integer? - Below zero is early. For a session still open today, how late it is by now', punctual: 'string? - early, on_time or late', says: 'string? - In words',
		minutes_planned: 'integer?', distance_planned_m: 'integer?', minutes: 'integer?', distance_m: 'integer?', share_done: 'number? - Of the planned work, 0 to 1', workout: 'string? - Its id in /workouts', moved_to: 'date? - The day it was caught up', paused: 'string? - Why the day does not count', note: 'string?'
	},
	PlannedSession: {
		id: 'string', name: 'string?', main: 'boolean', workout: 'string?', workout_id: 'string?', activity: 'string?', days: ['string'], cycle_days: ['integer'], date: 'date?', time: 'string? - Target start, HH:MM', minutes: 'integer?', distance_m: 'integer?', grace_minutes: 'integer?',
		routine: 'string?', off: 'boolean', changes: 'string? - Id of the session this changes on one date', note: 'string?', from: 'date?', until: 'date?'
	},
	Discipline: {
		date: 'date', score: 'integer? - 0 to 100. Null until three sessions are due', level: 'string?', change: 'integer? - Against four weeks ago', needs_sessions: 'integer', parts: [{ part: 'string - show, time, finish or habits', name: 'string', score: 'integer?', weight: 'number', count: 'integer' }],
		streak: 'integer - Sessions kept in a row', best_streak: 'integer', on_time_streak: 'integer', last_28_days: { planned: 'integer', done: 'integer', on_time: 'integer', late: 'integer', average_late_minutes: 'integer?', missed: 'integer', caught_up: 'integer', excused: 'integer' },
		costs: [{ date: 'date', what: 'string', why: 'string', points: 'number' }], next: { text: 'string', points: 'number' }, today: { score: 'integer?', sessions: ['#AgendaItem'] }
	},
	Night: { date: 'date - The day you woke up', minutes: 'integer', bed: 'string?', wake: 'string?', awake_minutes: 'integer', wakings: 'integer', source: 'string - typed, measured or guess', certainty: 'number - 0 to 1', quality: 'integer?', late_screen_minutes: 'integer?' },
	Sleep: {
		need_minutes: 'integer', last: '#Night?', average_minutes: 'integer? - Last week', average_before_minutes: 'integer?', nights_counted: 'integer', nights_guessed: 'integer', debt_minutes: 'integer', regularity: 'integer? - 100 is the same every night', usual_bed: 'string?', usual_wake: 'string?', bed_spread_minutes: 'integer?',
		weekend_shift_minutes: 'integer?', efficiency: 'integer? - Percent of the time in bed asleep', late_screen_minutes: 'integer?', score: 'integer?', streak: 'integer - Nights in a row with enough', tonight: { bed: 'string', minutes: 'integer', why: 'string' }, nights: ['#Night']
	},
	Audit: { coverage: 'integer - 0 to 100, how much of what the coach can use is there', sources: [{ source: 'string', name: 'string', share: 'number', unlocks: 'string' }], gaps: [{ id: 'string', area: 'string', severity: 'string - fix, improve or note', title: 'string', why: 'string', fix: 'string', based_on: 'integer', exercise: 'string?', muscle: 'string?' }] },
	Driver: { key: 'string', name: 'string', better: 'string - The side you are stronger on', effect_percent: 'number', sessions: 'integer', chance: 'number - How often chance alone does this', sure: 'boolean' },
	ExerciseProfile: {
		exercise: 'string', catalog_key: 'string?', first: 'date', last: 'date', sessions: 'integer', sets: 'integer', reps: 'integer', volume: 'number', sessions_per_week: 'number', estimated_max: { now: 'number', low: 'number - Likely range', high: 'number', best: 'number', best_on: 'date?', per_week: 'number?', body_weight_included: 'number? - The part of your body the lift moves' }, records: [{ reps: 'integer', weight: 'number', date: 'date', expected: 'number? - What your current max says' }],
		rep_curve: { k: 'number - Epley uses 30', personal: 'boolean', sessions: 'integer', reps_at_80_percent: 'number' }, average_rest_days: 'number?', best_rest_days: 'string?', top_set_percent: 'integer? - Of your max', average_rir: 'number?', time_of_day: [{ part: 'string', sessions: 'integer', form_percent: 'number?' }], muscles: [{ muscle: 'string', share: 'number' }], notes: [{ date: 'date', note: 'string' }]
	},
	MuscleResponse: { muscle: 'string', months: [{ sets_per_week: 'number', gain_percent: 'number' }], best: { low: 'number', high: 'number' }, enough_data: 'boolean - Needs six months with clear differences', sets_now: 'number', average_growth_percent: 'number - Over a training block, across studies, at this many sets', one_more_set_adds: 'number', most_per_session: 'integer' },
	Period: {
		from: 'date', to: 'date', days: 'integer', sessions: 'integer', sessions_per_week: 'number', minutes: 'integer', sets: 'integer', reps: 'integer', volume: 'number', records: 'integer', average_rir: 'number?', muscles: [{ muscle: 'string', sets_per_week: 'number' }],
		steps: 'integer?', sleep_hours: 'number?', body_weight: 'number?', discipline: 'integer?', on_time_percent: 'integer?', cardio_minutes: 'integer', distance_m: 'integer'
	},
	Comparison: { now: '#Period', before: '#Period', changes: [{ key: 'string', name: 'string', now: 'number', before: 'number', change: 'number? - 0.1 is 10% more' }], lifts: [{ exercise: 'string', now: 'number - Best estimated max', before: 'number', change: 'number' }] },
	YearReview: {
		year: 'integer', period: '#Period', best_month: { month: 'string', sessions: 'integer' }, months: [{ month: 'string', sessions: 'integer', sets: 'integer', volume: 'number' }], top_lifts: [{ exercise: 'string', sessions: 'integer', gain_percent: 'number?' }],
		heaviest: { exercise: 'string', weight: 'number', reps: 'integer', date: 'date' }, longest_run: 'integer - Training days without more than two days off between them', early_sessions: 'integer - Before eight', highlights: ['string']
	},
	Habits: {
		sessions: 'integer', sessions_per_week: 'number', week_streak: 'integer', best_week_streak: 'integer', longest_gap_days: 'integer', usual_start: 'string?', start_spread_minutes: 'integer?', usual_minutes: 'integer?', weekdays: [{ weekday: 'string', sessions: 'integer', planned: 'integer', kept_percent: 'integer?' }],
		hours: [{ hour: 'integer', sessions: 'integer' }], days_with_two: 'integer', sets_per_hour: 'number?'
	},
	Standing: { lift: 'string', weight: 'number', body_weights: 'number', percentile: 'integer - 1 to 99, among people who compete', typical: 'number', next: { percentile: 'integer', weight: 'number' } },
	Evidence: { id: 'string', topic: 'string', finding: 'string', used_for: 'string', strength: 'string - strong, moderate or limited', source: 'string', url: 'string' },
	Setting: { key: 'string', group: 'string', name: 'string', help: 'string?', type: 'string - number, switch, time, choice or list', value: 'any?', default: 'any?', changed: 'boolean', min: 'number?', max: 'number?', step: 'number?', unit: 'string?', options: [{ option: 'string', name: 'string' }] },
	Preset: { key: 'string', name: 'string', about: 'string', settings: 'object' },
	CoachToday: { date: 'date', level: 'string', sessions: ['#AgendaItem'], discipline: '#Discipline?', readiness: '#Readiness', sleep_debt_minutes: 'integer?', coming_back: { week: 'integer', weeks: 'integer', load_percent: 'integer', why: 'string' }, insights: ['#Insight'], activity: '#ActivitySummary', block: '#Block?', routine_score: 'number?' },
	NextStep: { step: 'string - goal, routine, training, start, later, review, sleep or rest', title: 'string', why: 'string', points: ['string'], at: 'string? - HH:MM', workout_id: 'string?', then: 'string? - What comes after' },
	Question: { id: 'string', question: 'string', why: 'string - What the answer is good for', type: 'string - scale, number, yes or choice', min: 'number?', max: 'number?', unit: 'string?', worth: 'integer - 0 to 100, how much it would help', date: 'string - The day or the workout it is about', field: 'string', answer_with: 'string' },
	Advice: { kind: 'string', weight: 'number? - Set when the advice is another load', title: 'string', why: 'string', instead: { name: 'string', catalog_key: 'string' } },
	Briefing: {
		date: 'date', workout: 'string', workout_id: 'string', title: 'string', points: ['string'], minutes: 'integer', minutes_from_your_log: 'boolean', start: 'string?', avoid: ['string - Muscles that are not back yet'],
		exercises: [{
			exercise: 'string', catalog_key: 'string?', sets: 'integer', reps: 'integer?', reps_max: 'integer?', seconds: 'integer?', weight: 'number?', rest_seconds: 'integer', target_rir: 'integer?', superset_with_next: 'boolean', warm_up: ['#WarmupSet'],
			last: { date: 'date', sets: [{ weight: 'number?', reps: 'integer?', seconds: 'integer?', rir: 'integer?' }], note: 'string?' }, advice: '#Advice', best_in_reach: { weight: 'number', reps: 'integer' }, trend_percent: 'number? - Estimated max against four weeks ago'
		}]
	},
	Debrief: {
		date: 'date', title: 'string', points: ['string'], sets: 'integer', minutes: 'integer?', average_rir: 'number?', still_open: ['string - What you could still say about it: effort, enjoyment or reserve'], muscles: [{ muscle: 'string', sets: 'number', ready_in_hours: 'integer' }],
		exercises: [{ exercise: 'string', verdict: 'string? - best, above, as_expected, below or first', estimated_max: 'number?', expected_max: 'number?', median_rest_seconds: 'integer?', strength_lost_percent: 'number? - From the first set to the last', pain: 'integer?', next: { weight: 'number?', reps: 'integer', why: 'string' } }]
	},
	LiveSet: {
		exercise: 'string', set: 'integer - The one coming up', of: 'integer', weight: 'number?', reps: 'integer?', target_rir: 'integer?', rest_seconds: 'integer', change: 'string - up, down or same', stop: 'boolean - Enough of this lift today', one_more_pays: 'boolean', title: 'string', why: 'string', today_percent: 'number? - Today against your normal strength', record: { weight: 'number', reps: 'integer' }
	},
	StartingLoad: { exercise: 'string', catalog_key: 'string?', known: 'boolean - False when nothing you have done is close enough', weight: 'number?', reps: 'integer?', from: ['string - The lifts it was worked out from'], confidence: 'string? - fair or rough', why: 'string' },
	RoutineDesign: { name: 'string', saved_as: 'string?', following: 'boolean', about: 'string', score: 'number - 0 to 100, from the routine check', steps: [{ title: 'string', fix: 'string', gain: 'number' }], workouts: [{ workout: 'string', days: ['string'], exercises: ['#Prescription'] }] },
	BodyChange: { verdict: 'string? - recomposition, lean_gain, fast_gain, fat_loss, fast_loss or steady', title: 'string', advice: 'string', weight_per_week: 'number?', percent_per_week: 'number? - Of body weight', waist_cm_per_month: 'number?', fat_points_per_month: 'number?', strength_percent_per_month: 'number?', based_on: ['string'] },
	Mark: { key: 'string', name: 'string', question: 'string', help: 'string?', type: 'string - scale, number or yes', unit: 'string?', min: 'number', max: 'number', counts_for: 'string - the same day or the day after' },
	WarmupSet: { weight: 'number', reps: 'integer' },
	LoadAnswer: { exercise: 'string?', max: 'number', body_weight_included: 'number?', weight: 'number', percent: 'integer', reps: 'integer', rir: 'integer', rpe: 'number' },
	Attempts: { exercise: 'string?', max: 'number', opener: 'number', second: 'number', third: 'number', safe_third: 'number - If the second was hard' },
	NextSet: { weight: 'number', change: 'string - up, down or same', why: 'string' },
	Deleted: { deleted: 'boolean' },
	Error: { error: { code: 'string - Stable, safe to branch on', message: 'string', hint: 'string?', param: 'string?' } }
} satisfies Record<string, Node>;
export type SchemaName = keyof typeof SCHEMAS;
export const UNITS_NOTE = units;

/** These whole objects can be missing. Every other nested object is always there. */
const NULLABLE = new Set(['Today.next', 'Summary.last_workout', 'Summary.next_workout', 'Summary.body_weight', 'Metric.latest', 'Account.profile', 'Account.key',
	'Goals.weight_target', 'Goals.event', 'Block.event', 'Forecast.target', 'Forecast.stuck', 'ActivitySummary.best', 'ActivitySummary.sleep',
	'Readiness.expect', 'ActivityDay.night', 'ActivityDay.phone', 'CoachToday.coming_back', 'Discipline.next', 'Sleep.tonight', 'ExerciseProfile.estimated_max', 'ExerciseProfile.rep_curve', 'MuscleResponse.best', 'YearReview.best_month', 'YearReview.heaviest', 'Standing.next', 'LoggedExercise.pain', 'Advice.instead', 'Briefing.exercises[].last', 'Briefing.exercises[].best_in_reach', 'Debrief.exercises[].next', 'LiveSet.record']);

const TYPES: Record<string, Json> = {
	string: { type: 'string' }, integer: { type: 'integer' }, number: { type: 'number' }, boolean: { type: 'boolean' }, object: { type: 'object' },
	date: { type: 'string', format: 'date' }, datetime: { type: 'string', format: 'date-time' }
};

export function toJsonSchema(node: Node, path = '', ref = (name: string) => '#/components/schemas/' + name): Json {
	if (Array.isArray(node)) return { type: 'array', items: toJsonSchema(node[0], path + '[]', ref) };
	if (typeof node === 'object') {
		const out: Json = {
			type: NULLABLE.has(path) ? ['object', 'null'] : 'object',
			properties: Object.fromEntries(Object.entries(node).map(([key, value]) => [key, toJsonSchema(value, path ? path + '.' + key : key, ref)])),
			required: Object.keys(node)
		};
		return out;
	}
	const [, kind, optional, description] = /^(#?\w+)(\?)?(?: - (.*))?$/.exec(node)!;
	const about = description ? { description } : {};
	if (kind.startsWith('#')) {
		const target = { $ref: ref(kind.slice(1)) };
		return optional ? { oneOf: [target, { type: 'null' }], ...about } : target;
	}
	if (kind === 'any') return about;
	const base = TYPES[kind];
	return { ...base, ...(optional ? { type: [base.type, 'null'] } : {}), ...about };
}

/** Where a value differs from its schema. Used by the tests against real responses. */
export function mismatches(value: unknown, node: Node, at = '', path = ''): string[] {
	if (Array.isArray(node)) return Array.isArray(value) ? value.flatMap((item, i) => mismatches(item, node[0], `${at}[${i}]`, path + '[]')) : [`${at}: expected a list`];
	if (typeof node === 'object') {
		if (value === null && NULLABLE.has(path)) return [];
		if (!value || typeof value !== 'object') return [`${at}: expected an object`];
		const extra = Object.keys(value).filter((key) => !(key in node)).map((key) => `${at}.${key}: not documented`);
		return [...extra, ...Object.entries(node).flatMap(([key, child]) => key in value
			? mismatches((value as Json)[key], child, `${at}.${key}`, path ? path + '.' + key : key) : [`${at}.${key}: missing`])];
	}
	const [, kind, optional] = /^(#?\w+)(\?)?/.exec(node)!;
	if (value === null) return optional ? [] : [`${at}: null`];
	if (kind.startsWith('#')) return mismatches(value, SCHEMAS[kind.slice(1) as SchemaName], at, kind.slice(1));
	if (kind === 'any') return [];
	const ok = kind === 'integer' ? Number.isInteger(value) : kind === 'date' ? /^\d{4}-\d{2}-\d{2}$/.test(String(value))
		: kind === 'datetime' ? typeof value === 'string' && !Number.isNaN(Date.parse(value)) : typeof value === kind;
	return ok ? [] : [`${at}: ${JSON.stringify(value)} is not ${kind}`];
}
