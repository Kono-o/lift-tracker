/**
 * Every rule of the coach that is a matter of taste, body or life, as one list. A settings screen, the
 * API and the engines all read it from here, so a new knob needs one line. No client imports.
 */
export const GROUPS = {
	sessions: 'Start times', discipline: 'Discipline score', readiness: 'Readiness', recovery: 'Recovery', sleep: 'Sleep', strength: 'Strength estimates', plan: 'Plan and deloads', activity: 'Steps and movement', messages: 'Tips and notifications'
} as const;
export type Group = keyof typeof GROUPS;
type Base = { group: Group; label: string; help: string };
export type Knob = Base & (
	| { type: 'number'; min: number; max: number; step: number; unit: string; usual: number }
	| { type: 'time'; usual: string | null }
	| { type: 'switch'; usual: boolean }
	| { type: 'choice'; options: Record<string, string>; usual: string }
	| { type: 'list'; options: Record<string, string>; usual: string[] });
const num = (group: Group, label: string, usual: number, min: number, max: number, step: number, unit: string, help = ''): Knob & { type: 'number'; usual: number } => ({ group, label, help, type: 'number', usual, min, max, step, unit });
const on = (group: Group, label: string, usual: boolean, help = ''): Knob & { type: 'switch'; usual: boolean } => ({ group, label, help, type: 'switch', usual });
const at = (group: Group, label: string, usual: string | null, help = ''): Knob & { type: 'time'; usual: string | null } => ({ group, label, help, type: 'time', usual });
const pick = <T extends string>(group: Group, label: string, usual: NoInfer<T>, options: Record<T, string>, help = ''): Knob & { type: 'choice'; usual: T } => ({ group, label, help, type: 'choice', usual, options });
const many = <T extends string>(group: Group, label: string, usual: NoInfer<T>[], options: Record<T, string>, help = ''): Knob & { type: 'list'; usual: T[] } => ({ group, label, help, type: 'list', usual, options });

export const TAGS = { ill: 'Ill', injured: 'Injured', travel: 'Travelling', alcohol: 'Alcohol', late_meal: 'Late meal', late_caffeine: 'Late caffeine', night_shift: 'Night shift', nap: 'Nap', period: 'Period', long_day: 'Long working day' } as const;
export const KINDS = { record: 'Records', progress: 'Progress', training: 'Training', plan: 'Plan', recovery: 'Recovery', activity: 'Activity', body: 'Body', habit: 'Habits' } as const;

export const KNOBS = {
	/* ---- start times ---- */
	start_time: at('sessions', 'Usual start of a workout', null, 'The target for workouts without a time of their own. Left empty, your usual start is shown but never held against you.'),
	grace: num('sessions', 'Still on time', 10, 0, 120, 5, 'min', 'Minutes after the target that count as on time.'),
	late_limit: num('sessions', 'Fully late', 120, 15, 600, 15, 'min', 'From here a late start earns nothing for punctuality.'),
	early: num('sessions', 'Early is fine up to', 180, 0, 720, 15, 'min', 'Starting this much before the target is on time too.'),
	remind_before: num('sessions', 'Remind before the start', 45, 0, 240, 5, 'min'),
	late_after: num('sessions', 'Speak up when late by', 20, 5, 240, 5, 'min'),
	/* ---- discipline ---- */
	discipline: on('discipline', 'Keep a discipline score', true),
	w_show: num('discipline', 'Showing up counts', 45, 0, 100, 5, 'points'),
	w_time: num('discipline', 'Starting on time counts', 20, 0, 100, 5, 'points'),
	w_finish: num('discipline', 'Finishing the plan counts', 20, 0, 100, 5, 'points'),
	w_habits: num('discipline', 'Daily habits count', 15, 0, 100, 5, 'points'),
	habits: many('discipline', 'Habits that count', ['steps', 'sleep', 'bedtime'], { steps: 'Step goal', sleep: 'Enough sleep', bedtime: 'Regular bedtime', check_in: 'Daily check-in', weigh: 'Weekly weigh-in' }, 'One without any data is left out, never counted as a zero.'),
	memory: num('discipline', 'Memory', 14, 5, 60, 1, 'days', 'After this long a good or a bad day counts half.'),
	makeup_days: num('discipline', 'Catch up within', 2, 0, 7, 1, 'days'),
	makeup_credit: num('discipline', 'A session caught up earns', 80, 0, 100, 5, '%'),
	excuses: many('discipline', 'Days that never count against you', ['ill', 'injured', 'travel'], TAGS, 'From the tags of a check-in.'),
	excuse_drained: on('discipline', 'Forgive a skip on a drained day', true, 'When the check-in of that day says you were spent or in pain.'),
	/* ---- readiness ---- */
	readiness: pick('readiness', 'What readiness may do', 'advise', { off: 'Nothing', advise: 'Suggest', adapt: 'Change today’s sets by itself' }),
	push_from: num('readiness', 'Good day from', 82, 60, 98, 1, 'points'),
	ease_below: num('readiness', 'Easier day below', 60, 30, 80, 1, 'points'),
	rest_below: num('readiness', 'Rest day below', 38, 5, 60, 1, 'points'),
	r_load: num('readiness', 'Recent training counts', 15, 0, 100, 5, 'points'), r_muscles: num('readiness', 'Muscle recovery counts', 30, 0, 100, 5, 'points'),
	r_sleep: num('readiness', 'Sleep counts', 25, 0, 100, 5, 'points'), r_feeling: num('readiness', 'How you feel counts', 30, 0, 100, 5, 'points', 'How people say they feel tracks fatigue at least as well as most sensors.'),
	r_heart: num('readiness', 'Resting pulse counts', 15, 0, 100, 5, 'points'), r_variability: num('readiness', 'Heart rate variability counts', 15, 0, 100, 5, 'points'),
	learn_readiness: on('readiness', 'Learn which signals matter for you', true, 'Signals that told your strong days from your weak ones count for more, the others for less.'),
	/* ---- recovery ---- */
	recovery_speed: num('recovery', 'You recover', 1, 0.5, 2, 0.05, '× normal', 'Below 1 if soreness lasts longer than the app expects, above 1 if it is gone sooner.'),
	learn_recovery: on('recovery', 'Learn it from soreness', true, 'Adjusts the speed from check-ins that name a sore muscle.'),
	ready_from: num('recovery', 'A muscle is ready from', 75, 50, 95, 5, '%'),
	/* ---- sleep ---- */
	sleep_phone: on('sleep', 'Work out sleep from phone use', true, 'Used only for nights nothing measured and you did not type in.'),
	sleep_from: at('sleep', 'Nights start after', '20:00', 'Move both for shift work.'),
	sleep_until: at('sleep', 'Nights end before', '13:00'),
	sleep_gap: num('sleep', 'Short phone checks to ignore', 5, 0, 30, 1, 'min', 'Looking at the phone at night for less than this does not end the night.'),
	sleep_learn: on('sleep', 'Correct the guess from nights you type in', true),
	debt_nights: num('sleep', 'Sleep debt looks back', 14, 5, 30, 1, 'nights'),
	bedtime_slack: num('sleep', 'Regular bedtime within', 45, 15, 120, 5, 'min'),
	wind_down: num('sleep', 'Bedtime reminder before', 30, 0, 120, 5, 'min'),
	/* ---- strength ---- */
	max_curve: pick('strength', 'Estimated max from', 'personal', { personal: 'Your own sets, once there are enough', standard: 'The standard formula' }),
	max_reps: num('strength', 'Longest set that says something about your max', 12, 5, 20, 1, 'reps'),
	fade_after: num('strength', 'Strength holds without training for', 21, 7, 60, 1, 'days'),
	fade_rate: num('strength', 'Then it fades by', 1.5, 0, 5, 0.25, '% a week'),
	body_loads: on('strength', 'Count your body in pull-ups, dips and push-ups', true, 'Percentages and estimates then work for them too. Needs a weigh-in.'),
	live: on('strength', 'Adjust loads from set to set', true, 'After each set the next load, reps and rest follow what you just did.'),
	rir_shift: num('strength', 'Reps in reserve you misjudge by', 0, -3, 3, 0.5, 'reps', 'Most people have about one more left than they think. The app also measures this.'),
	/* ---- plan ---- */
	stall_weeks: num('plan', 'Call a lift stuck after', 3, 2, 12, 1, 'weeks'),
	deload: pick('plan', 'Suggest easy weeks', 'needed', { needed: 'When fatigue shows', timed: 'After a set number of weeks', never: 'Never' }),
	deload_weeks: num('plan', 'Hard weeks before an easy one', 6, 3, 16, 1, 'weeks', 'Lifters who plan them take one every five or six weeks.'),
	comeback: on('plan', 'Ease in after a break', true),
	/* ---- activity ---- */
	step_mode: pick('activity', 'Step goal', 'fixed', { fixed: 'The one you chose', adaptive: 'Grows with what you do' }),
	move_after: num('activity', 'Long sitting is', 90, 30, 240, 15, 'min'),
	/* ---- messages ---- */
	mute: many('messages', 'Tips you do not want', [], KINDS),
	per_day: num('messages', 'Notifications a day at most', 1, 0, 5, 1, '', 'Those you switched on for training days, late starts and bedtime come on top.'),
	tips: num('messages', 'Tips at a time', 12, 3, 30, 1, '')
} as const satisfies Record<string, Knob>;
export type KnobKey = keyof typeof KNOBS;
type ValueOf<K> = K extends { type: 'number' } ? number : K extends { type: 'switch' } ? boolean : K extends { type: 'time' } ? string | null : K extends { usual: infer U } ? U : never;
export type Tuning = { [K in KnobKey]: ValueOf<(typeof KNOBS)[K]> };

export const DEFAULTS = Object.fromEntries(Object.entries(KNOBS).map(([key, knob]) => [key, knob.usual])) as unknown as Tuning;
/** Starting points for people who do not want to visit every knob. */
export const PRESETS: Record<string, { name: string; about: string; set: Partial<Tuning> }> = {
	balanced: { name: 'Balanced', about: 'The defaults.', set: {} },
	strict: { name: 'Strict', about: 'Late is late, and yesterday counts.', set: { grace: 5, late_limit: 60, memory: 10, makeup_credit: 60, makeup_days: 1, w_time: 25, w_show: 45, w_finish: 20, w_habits: 10, excuse_drained: false, excuses: ['ill', 'injured'], late_after: 10 } },
	relaxed: { name: 'Relaxed', about: 'Showing up is what counts.', set: { grace: 30, late_limit: 240, memory: 21, makeup_credit: 100, makeup_days: 4, w_show: 60, w_time: 5, w_finish: 20, w_habits: 15, late_after: 60 } },
	shift: { name: 'Shift work', about: 'Nights at any hour, no fixed bedtime.', set: { sleep_from: '00:00', sleep_until: '23:59', habits: ['steps', 'sleep'], grace: 30, late_limit: 240 } },
	quiet: { name: 'Quiet', about: 'As few messages as possible.', set: { per_day: 0, tips: 5 } }
};

/** Settings arrive from old versions, other devices and the API. Whatever does not fit falls back to the default. */
export function readTuning(raw: unknown): Tuning {
	const given = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
	const out = Object.fromEntries(Object.entries(KNOBS).map(([key, knob]) => {
		const value = given[key];
		const fits = knob.type === 'number' ? typeof value === 'number' && Number.isFinite(value) && value >= knob.min && value <= knob.max
			: knob.type === 'switch' ? typeof value === 'boolean' : knob.type === 'choice' ? typeof value === 'string' && Object.hasOwn(knob.options, value)
			: knob.type === 'time' ? (value === null && knob.usual === null) || (typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)) : Array.isArray(value);
		return [key, !fits ? knob.usual : knob.type === 'list' ? [...new Set((value as unknown[]).filter((v): v is string => typeof v === 'string' && Object.hasOwn(knob.options, v)))] : value];
	})) as unknown as Tuning;
	// Readiness steps in order, however they were typed.
	out.ease_below = Math.min(out.ease_below, out.push_from); out.rest_below = Math.min(out.rest_below, out.ease_below);
	return out;
}
/** Only what differs from the defaults is worth saving: a better default then reaches everyone who never touched it. */
export const packTuning = (tuning: Partial<Tuning>): Partial<Tuning> => Object.fromEntries(Object.entries(tuning).filter(([key, value]) => key in KNOBS && JSON.stringify(value) !== JSON.stringify(DEFAULTS[key as KnobKey])));
/** Minutes after midnight. */
export const clockMinutes = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const clockText = (minutes: number): string => { const m = ((Math.round(minutes) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
