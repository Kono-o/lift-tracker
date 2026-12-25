/**
 * Built-in movements. They work offline and with an empty server catalog.
 * Muscle ids follow wger so the diagram and the imported catalog agree.
 * Row: name | category | equipment | primary | secondary | cue
 */
export const MUSCLES: Record<number, { name: string; latin: string; front: boolean }> = {
	1: { name: 'Biceps', latin: 'Biceps brachii', front: true },
	2: { name: 'Front delts', latin: 'Anterior deltoid', front: true },
	3: { name: 'Serratus', latin: 'Serratus anterior', front: true },
	4: { name: 'Chest', latin: 'Pectoralis major', front: true },
	5: { name: 'Triceps', latin: 'Triceps brachii', front: false },
	6: { name: 'Abs', latin: 'Rectus abdominis', front: true },
	7: { name: 'Calves', latin: 'Gastrocnemius', front: false },
	8: { name: 'Glutes', latin: 'Gluteus maximus', front: false },
	9: { name: 'Upper back', latin: 'Trapezius', front: false },
	10: { name: 'Quads', latin: 'Quadriceps femoris', front: true },
	11: { name: 'Hamstrings', latin: 'Biceps femoris', front: false },
	12: { name: 'Lats', latin: 'Latissimus dorsi', front: false },
	13: { name: 'Brachialis', latin: 'Brachialis', front: true },
	14: { name: 'Obliques', latin: 'Obliquus externus abdominis', front: true },
	15: { name: 'Soleus', latin: 'Soleus', front: false }
};
export const muscleName = (id: number) => MUSCLES[id]?.name ?? 'Other';

export const CATEGORIES: Record<number, string> = {
	8: 'Arms', 9: 'Legs', 10: 'Abs', 11: 'Chest', 12: 'Back', 13: 'Shoulders', 14: 'Calves', 15: 'Conditioning'
};
export const EQUIPMENT: Record<number, string> = {
	1: 'Barbell', 2: 'EZ bar', 3: 'Dumbbell', 5: 'Swiss ball', 6: 'Pull-up bar', 8: 'Bench', 9: 'Incline bench',
	10: 'Kettlebell', 11: 'Band', 101: 'Machine', 102: 'Cable', 103: 'Dip bars', 104: 'Ab wheel', 105: 'Box'
};

const ROWS = `
Barbell bench press|11|1,8|4|2,5|Shoulder blades back and down. Lower to mid-chest, press up and slightly back.
Dumbbell bench press|11|3,8|4|2,5|Lower until the elbows pass the bench, press without clanging the bells.
Incline bench press|11|1,9|4,2|5|Bench at 15-30 degrees. Touch just below the collarbone.
Incline dumbbell press|11|3,9|4,2|5|Keep the forearms vertical at the bottom.
Decline bench press|11|1,8|4|5,2|Lower to the bottom of the chest.
Close-grip bench press|8|1,8|5|4,2|Hands shoulder width, elbows close to the ribs.
Machine chest press|11|101|4|2,5|Set the handles level with mid-chest.
Smith bench press|11|101,8|4|2,5|Same path as a bench press, with the bar on rails.
Dumbbell fly|11|3,8|4|2|Soft elbows. Stop when the stretch is firm.
Cable fly|11|102|4|2,3|Bring the hands together in front of the chest.
Pec deck|11|101|4|2|Lead with the elbows, not the hands.
Push-up|11||4|5,2,3|Body in one line. Chest to the floor.
Decline push-up|11|8|4,2|5|Feet raised, ribs tucked.
Dip|11|103|4,5|2|Lean forward for chest, stay upright for triceps.
Machine dip|8|101|5|4|Press down until the elbows lock.
Overhead press|13|1|2|5,9|Squeeze the glutes, move the head through at the top.
Push press|13|1|2|5,10|Short dip, then drive with the legs.
Dumbbell shoulder press|13|3,8|2|5,9|Forearms vertical, no arching off the bench.
Arnold press|13|3|2|5|Rotate from palms in to palms forward.
Machine shoulder press|13|101|2|5|Seat height puts the handles at ear level.
Lateral raise|13|3|2|9|Lead with the elbows to shoulder height.
Cable lateral raise|13|102|2|9|Cable behind the body for a longer range.
Front raise|13|3|2||Raise to eye level without swinging.
Reverse fly|13|3|9|2|Hinge forward, open the arms wide.
Rear delt machine|13|101|9|2|Pull with the elbows out.
Face pull|13|102|9|2|Pull to the forehead and rotate the hands back.
Upright row|13|1|9,2|1|Wide grip, elbows to shoulder height.
Barbell shrug|12|1|9||Straight up, pause, straight down.
Dumbbell shrug|12|3|9||Straight up, pause, straight down.
Deadlift|12|1|11,8|9,12,10|Bar over mid-foot. Push the floor away.
Sumo deadlift|12|1|8,10|11,9|Wide stance, knees track over the toes.
Trap bar deadlift|9|1|10,8|11,9|Stand in the middle of the handles.
Romanian deadlift|9|1|11|8,9|Push the hips back with soft knees.
Dumbbell RDL|9|3|11|8|Bells close to the legs, flat back.
Single-leg RDL|9|3|11|8|Hips square to the floor.
Stiff-leg deadlift|9|1|11|8,9|Nearly straight legs, stop at the stretch.
Rack pull|12|1|9|8,12|Bar just below the knee.
Good morning|9|1|11|8|Hinge until the torso nears parallel.
Back extension|12|101|8|11|Round nothing. Squeeze the glutes at the top.
Barbell row|12|1|12,9|1,13|Hinge and hold. Pull to the lower ribs.
Pendlay row|12|1|12,9|1|Every rep starts from the floor.
Dumbbell row|12|3,8|12|9,1|Pull the elbow to the hip.
Chest-supported row|12|3,9|9,12|1|Chest stays on the pad.
Seated cable row|12|102|12,9|1|Chest tall, no leaning back.
T-bar row|12|1|12,9|1|Pull to the sternum.
Machine row|12|101|12,9|1|Pause with the shoulder blades together.
Inverted row|12|1|9,12|1|Body straight, chest to the bar.
Pull-up|12|6|12|1,9|Start from a dead hang, chin over the bar.
Chin-up|12|6|12,1|9|Palms facing you.
Neutral-grip pull-up|12|6|12|1,13|Palms facing each other.
Assisted pull-up|12|101|12|1,9|Use the least help that keeps full range.
Lat pulldown|12|102|12|1,9|Pull to the collarbone, elbows down.
Close-grip pulldown|12|102|12|1|Slight lean back, elbows in front.
Straight-arm pulldown|12|102|12|5|Arms long, sweep to the thighs.
Dumbbell pullover|12|3,8|12,4|5|Hips low, reach back over the bench.
Barbell curl|8|1|1|13|Elbows still, no swing.
EZ bar curl|8|2|1|13|Elbows still, no swing.
Dumbbell curl|8|3|1|13|Turn the palm up as you lift.
Hammer curl|8|3|13|1|Thumbs up the whole way.
Incline dumbbell curl|8|3,9|1|13|Arms hang behind the body.
Preacher curl|8|2|1|13|Do not bounce at the bottom.
Concentration curl|8|3|1|13|Upper arm braced on the thigh.
Cable curl|8|102|1|13|Constant tension, slow return.
Reverse curl|8|2|13|1|Palms down, wrists straight.
Triceps pushdown|8|102|5||Elbows pinned, lock out.
Rope pushdown|8|102|5||Split the rope at the bottom.
Overhead triceps ext.|8|102|5||Elbows by the ears, long stretch.
Skull crusher|8|2,8|5||Lower behind the head.
Bench dip|8|8|5|4,2|Shoulders down, elbows back.
Triceps kickback|8|3|5||Upper arm parallel to the floor.
Back squat|9|1|10,8|11|Brace, sit between the hips, drive up.
Front squat|9|1|10|8,6|Elbows high, torso tall.
Low-bar squat|9|1|10,8|11|Bar on the rear delts, more hip.
Box squat|9|1,105|10,8|11|Sit back to the box, keep tension.
Goblet squat|9|10|10|8|Hold the bell at the chest.
Bodyweight squat|9||10|8|Full depth, heels down.
Hack squat|9|101|10|8|Back flat on the pad.
Smith squat|9|101|10|8|Feet slightly forward.
Leg press|9|101|10|8,11|Do not let the hips roll off the pad.
Leg extension|9|101|10||Pause at the top.
Bulgarian split squat|9|3,8|10,8|11|Most of the weight on the front leg.
Split squat|9|3|10|8|Drop the back knee straight down.
Walking lunge|9|3|10,8|11|Long steps, tall torso.
Reverse lunge|9|3|10,8|11|Step back, drive through the front heel.
Step-up|9|3,105|10,8|11|Do not push off the back foot.
Pistol squat|9||10|8|Counterbalance with the arms.
Lying leg curl|9|101|11|7|Hips stay on the pad.
Seated leg curl|9|101|11|7|Lean slightly forward.
Nordic curl|9||11|8|Lower as slowly as you can.
Hip thrust|9|1,8|8|11|Chin tucked, ribs down, full lockout.
Glute bridge|9||8|11|Push through the heels.
Cable kickback|9|102|8|11|Small range, no arching.
Cable pull-through|9|102|8,11||Hinge, then stand tall.
Hip abduction|9|101|8||Pause with the knees wide.
Hip adduction|9|101|10||Slow return.
Standing calf raise|14|101|7|15|Full stretch, pause at the top.
Seated calf raise|14|101|15|7|Full stretch, pause at the top.
Leg press calf raise|14|101|7|15|Knees almost straight.
Single-leg calf raise|14||7|15|Hold something for balance.
Plank|10||6|14,3|Glutes tight, ribs down.
Side plank|10||14|6|Hips stacked and high.
Crunch|10||6||Ribs to hips.
Cable crunch|10|102|6|14|Round the spine, hips still.
Hanging leg raise|10|6|6|14|Curl the pelvis up, no swing.
Hanging knee raise|10|6|6|14|Curl the pelvis up, no swing.
Lying leg raise|10||6||Lower back stays down.
Sit-up|10||6|14|Controlled both ways.
Ab wheel rollout|10|104|6|3,12|Hips and ribs move together.
Russian twist|10||14|6|Turn the ribs, not just the arms.
Pallof press|10|102|14|6|Resist the turn.
Cable woodchop|10|102|14|6|Rotate through the hips.
Dead bug|10||6|14|Lower back stays on the floor.
Hollow hold|10||6|14|Lower back stays on the floor.
Bird dog|10||8|6|Reach long, hips level.
Mountain climber|15||6|10,2|Hips low, quick feet.
Kettlebell swing|15|10|8,11|9,6|Snap the hips, arms are ropes.
Kettlebell clean|15|10|8|9,1|Zip the bell up the body.
Turkish get-up|15|10|2,6|8,14|Eyes on the bell until standing.
Power clean|15|1|8,11|9,10,2|Jump and shrug, catch with high elbows.
Hang clean|15|1|8,11|9,10|Start above the knee.
Clean and jerk|15|1|8,10|2,9,5|Two lifts. Reset between them.
Snatch|15|1|8,11|9,2,10|Wide grip, one pull to overhead.
Thruster|15|1|10,2|8,5|Front squat straight into a press.
Farmer carry|15|3|9|6,14|Tall posture, short quick steps.
Suitcase carry|15|3|14|9,6|Do not lean to the loaded side.
Sled push|15|101|10,8|7|Low body, full steps.
Battle ropes|15|101|2|6,9|Waves reach the anchor.
Box jump|15|105|10,8|7|Land soft, step down.
Burpee|15||4,10|2,6|Chest to floor, then jump.
Jump rope|15||7|15|Small jumps from the wrists.
Rowing machine|15|101|12,10|11,9|Legs, body, arms. Then reverse.
Stationary bike|15|101|10|8,7|Slight knee bend at the bottom.
Treadmill run|15|101|10,11|7,8|Easy enough to talk unless it is intervals.
Stair climber|15|101|8,10|7|Hands off the rails.
Wall sit|9||10|8|Thighs parallel, back flat.
Dead hang|12|6|12|13|Shoulders active, long spine.
Band pull-apart|13|11|9|2|Straight arms, squeeze at the back.
Band lateral walk|9|11|8||Knees out, stay low.
Handstand push-up|13||2|5,9|Head to the floor in a tripod.
Pike push-up|13||2|5|Hips high, head between the hands.
Landmine press|13|1|2,4|5,3|Lean in and reach at the top.
`;

export type Movement = {
	id: number;
	name: string;
	category: number;
	equipment: number[];
	primary: number[];
	secondary: number[];
	cue: string;
	timed: boolean;
};

const TIMED = new Set([
	'Plank', 'Side plank', 'Hollow hold', 'Wall sit', 'Dead hang', 'Farmer carry', 'Suitcase carry', 'Battle ropes',
	'Jump rope', 'Rowing machine', 'Stationary bike', 'Treadmill run', 'Stair climber', 'Mountain climber', 'Sled push'
]);
const ids = (text: string) => (text ? text.split(',').map(Number) : []);

// Negative ids never collide with the server catalog and are not stored as a foreign key.
export const LIBRARY: Movement[] = ROWS.trim().split('\n').map((line, i) => {
	const [name, category, equipment, primary, secondary, cue] = line.split('|');
	return {
		id: -(i + 1), name, category: Number(category), equipment: ids(equipment),
		primary: ids(primary), secondary: ids(secondary), cue, timed: TIMED.has(name)
	};
});

const SYNONYMS: Record<string, string> = {
	db: 'dumbbell', dumbbells: 'dumbbell', bb: 'barbell', kb: 'kettlebell', ohp: 'overhead press', bw: '', rdl: 'romanian deadlift',
	pullup: 'pull up', pullups: 'pull up', chinup: 'chin up', chinups: 'chin up', pushup: 'push up', pushups: 'push up',
	situp: 'sit up', squats: 'squat', dips: 'dip', lunges: 'lunge', curls: 'curl', rows: 'row', flyes: 'fly', flys: 'fly',
	flies: 'fly', raises: 'raise', extensions: 'extension', ext: 'extension', planks: 'plank', crunches: 'crunch', presses: 'press', thrusts: 'thrust', swings: 'swing', deadlifts: 'deadlift', shrugs: 'shrug',
	tricep: 'triceps', bicep: '', biceps: '', shoulder: 'shoulder', military: 'overhead', lat: 'lat', pulldowns: 'pulldown',
	pushdowns: 'pushdown', ez: 'ez', sz: 'ez', the: '', with: '', on: '', standing: '', olympic: '', conventional: '', high: '', bar: ''
};

export function movementTokens(name: string): string[] {
	const words = name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ');
	return [...new Set(words.flatMap((word) => (SYNONYMS[word] ?? word).split(' ')).filter(Boolean))];
}

// Common names that the word score cannot settle.
const ALIASES: Record<string, string> = {
	squat: 'Back squat', 'barbell squat': 'Back squat', 'squat barbell': 'Back squat', 'full squat barbell': 'Back squat',
	bench: 'Barbell bench press', 'military press': 'Overhead press', curl: 'Dumbbell curl',
	'pull up neutral': 'Neutral-grip pull-up', 'calf raise': 'Standing calf raise', 'leg curl': 'Lying leg curl',
	row: 'Barbell row', 'bent over row barbell': 'Barbell row', 'chest press': 'Machine chest press',
	'kettlebell swing': 'Kettlebell swing', running: 'Treadmill run', cycling: 'Stationary bike', skullcrusher: 'Skull crusher'
};
const byName = new Map(LIBRARY.map((movement) => [movement.name, movement]));
const byAlias = new Map(Object.entries(ALIASES).map(([alias, name]) => [movementTokens(alias).join(' '), byName.get(name)!]));
const INDEX = LIBRARY.map((movement) => ({ movement, tokens: new Set(movementTokens(movement.name)) }));
const KIT_IDS: Record<string, number> = { barbell: 1, dumbbell: 3, kettlebell: 10, machine: 101, cable: 102 };
const DEFAULT_KIT = new Set(Object.keys(KIT_IDS));
const matches = new Map<string, Movement | null>();

/** Match a user's or another app's exercise name to a movement. Null when unsure. */
export function findMovement(name: string): Movement | null {
	const cached = matches.get(name);
	if (cached !== undefined) return cached;
	const wanted = movementTokens(name);
	let best: Movement | null = byName.get(name) ?? byAlias.get(wanted.join(' ')) ?? null;
	let bestScore = best ? Infinity : 0;
	if (!best) for (const { movement, tokens } of INDEX) {
		const shared = wanted.filter((token) => tokens.has(token));
		// Equipment alone says nothing about the movement.
		if (!shared.some((token) => !DEFAULT_KIT.has(token))) continue;
		const missing = [...tokens].filter((token) => !wanted.includes(token) && !DEFAULT_KIT.has(token)).length;
		const extra = wanted.reduce((sum, token) => sum + (tokens.has(token) || DEFAULT_KIT.has(token) ? 0 : token === 'bench' ? 0.5 : 1), 0);
		const wrongKit = wanted.some((token) => KIT_IDS[token] && !movement.equipment.includes(KIT_IDS[token])) ? 1 : 0;
		const plainKit = [...tokens].some((token) => DEFAULT_KIT.has(token) && !wanted.includes(token)) ? 0.2 : 0;
		const score = shared.length - missing * 1.5 - extra * 0.6 - wrongKit - plainKit;
		if (score > bestScore) { best = movement; bestScore = score; }
	}
	if (bestScore < 0.35) best = null;
	if (matches.size > 2000) matches.clear();
	matches.set(name, best);
	return best;
}

/** Muscles for an exercise: a named movement first, then ids saved from the catalog. */
export function musclesFor(exercise: { name: string; catalog_muscle_ids?: number[] | null }) {
	const movement = findMovement(exercise.name);
	if (movement) return { primary: movement.primary, secondary: movement.secondary };
	return { primary: (exercise.catalog_muscle_ids ?? []).filter((id) => MUSCLES[id]), secondary: [] as number[] };
}

/** Movements that train the same primary muscles, closest first. For swaps when a rack is taken. */
export function alternatives(name: string, limit = 8): Movement[] {
	const source = findMovement(name);
	if (!source) return [];
	return LIBRARY.filter((item) => item !== source && item.timed === source.timed && item.category !== 15)
		.map((item) => {
			const primary = item.primary.filter((id) => source.primary.includes(id)).length / Math.max(item.primary.length, source.primary.length);
			const support = item.secondary.filter((id) => source.secondary.includes(id)).length;
			return { item, score: primary * 4 + support * 0.5 + (item.category === source.category ? 1 : 0) };
		})
		.filter((row) => row.score >= 2)
		.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name))
		.slice(0, limit).map((row) => row.item);
}

export function searchLibrary(filters: {
	query?: string; categoryId?: number | null; equipmentId?: number | null; muscleId?: number | null; limit?: number; offset?: number;
}) {
	const words = (filters.query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
	const rows = LIBRARY.filter((item) =>
		words.every((word) => item.name.toLowerCase().includes(word)) &&
		(!filters.categoryId || item.category === filters.categoryId) &&
		(!filters.equipmentId || item.equipment.includes(filters.equipmentId)) &&
		(!filters.muscleId || item.primary.includes(filters.muscleId) || item.secondary.includes(filters.muscleId))
	).sort((a, b) => a.name.localeCompare(b.name));
	const offset = filters.offset ?? 0;
	return { rows: rows.slice(offset, offset + (filters.limit ?? 30)), total: rows.length };
}

const LOADED_KIT = new Set([1, 2, 3, 10, 101, 102]);
export const isLoaded = (movement: Movement) => !movement.timed && movement.equipment.some((id) => LOADED_KIT.has(id));

/** Sensible starting targets for a movement added to someone's own exercises. A loaded lift has no weight until they enter one. */
export function exerciseFrom(movement: Movement) {
	const { timed } = movement;
	const cardio = timed && movement.category === 15;
	return {
		name: movement.name, exercise_type: timed ? 'time' as const : 'reps' as const,
		target_sets: cardio ? 1 : 3, target_reps: timed ? null : 10,
		target_minutes: timed ? (cardio ? 10 : 0) : null, target_seconds: timed ? (cardio ? 0 : 30) : null,
		rest_minutes: cardio ? 0 : 1, rest_seconds: cardio ? 0 : 30, increment: isLoaded(movement) ? 2.5 : 0,
		current_weight: timed || isLoaded(movement) ? null : 0, catalog_muscle_ids: [...new Set([...movement.primary, ...movement.secondary])]
	};
}
