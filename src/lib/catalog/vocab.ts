/** The fixed words the exercise catalog is written in. See docs/EXERCISE-DB.md. */

/** Familiar muscles. Ids 1-15 match older saved exercises; `diagram` is the drawing's region, when it has one. */
export const MUSCLES: Record<number, { name: string; area: Area; diagram: number | null }> = {
	4: { name: 'Chest', area: 'Chest', diagram: 4 },
	2: { name: 'Front delts', area: 'Shoulders', diagram: 2 },
	16: { name: 'Side delts', area: 'Shoulders', diagram: 2 },
	17: { name: 'Rear delts', area: 'Shoulders', diagram: 2 },
	18: { name: 'Rotator cuff', area: 'Shoulders', diagram: null },
	12: { name: 'Lats', area: 'Back', diagram: 12 },
	9: { name: 'Upper back', area: 'Back', diagram: 9 },
	26: { name: 'Traps', area: 'Back', diagram: 9 },
	21: { name: 'Lower back', area: 'Back', diagram: null },
	1: { name: 'Biceps', area: 'Arms', diagram: 1 },
	13: { name: 'Brachialis', area: 'Arms', diagram: 13 },
	5: { name: 'Triceps', area: 'Arms', diagram: 5 },
	19: { name: 'Forearms', area: 'Arms', diagram: null },
	10: { name: 'Quads', area: 'Legs', diagram: 10 },
	11: { name: 'Hamstrings', area: 'Legs', diagram: 11 },
	8: { name: 'Glutes', area: 'Legs', diagram: 8 },
	23: { name: 'Side glutes', area: 'Legs', diagram: 8 },
	20: { name: 'Adductors', area: 'Legs', diagram: null },
	22: { name: 'Hip flexors', area: 'Legs', diagram: null },
	7: { name: 'Calves', area: 'Legs', diagram: 7 },
	15: { name: 'Soleus', area: 'Legs', diagram: 15 },
	24: { name: 'Shins', area: 'Legs', diagram: null },
	6: { name: 'Abs', area: 'Core', diagram: 6 },
	14: { name: 'Obliques', area: 'Core', diagram: 14 },
	25: { name: 'Deep core', area: 'Core', diagram: null },
	3: { name: 'Serratus', area: 'Chest', diagram: 3 },
	27: { name: 'Neck', area: 'Neck', diagram: null }
};
export const AREAS = ['Chest', 'Back', 'Shoulders', 'Arms', 'Legs', 'Core', 'Neck'] as const;
export type Area = (typeof AREAS)[number];

/** Detailed regions: code to [name, familiar muscle]. */
export const REGIONS: Record<string, [string, number]> = {
	ucp: ['Upper chest', 4], mcp: ['Mid chest', 4], lcp: ['Lower chest', 4],
	fd: ['Front delts', 2], sd: ['Side delts', 16], rd: ['Rear delts', 17],
	ext: ['External rotators', 18], int: ['Internal rotators', 18],
	tlg: ['Triceps, long head', 5], tlt: ['Triceps, side and medial heads', 5],
	blg: ['Biceps, long head', 1], bsh: ['Biceps, short head', 1], brc: ['Brachialis', 13],
	brr: ['Brachioradialis', 19], wfl: ['Wrist flexors', 19], wex: ['Wrist extensors', 19], grp: ['Finger flexors', 19],
	lat: ['Upper lats', 12], llt: ['Lower lats', 12], ter: ['Teres major', 12],
	utr: ['Upper traps', 26], mtr: ['Middle traps', 9], ltr: ['Lower traps', 9], rho: ['Rhomboids', 9],
	ues: ['Upper spinal erectors', 21], les: ['Lower spinal erectors', 21], ser: ['Serratus', 3],
	uab: ['Upper abs', 6], lab: ['Lower abs', 6], obl: ['Obliques', 14], dpc: ['Deep core', 25], hfl: ['Hip flexors', 22],
	gmx: ['Glute max', 8], gmd: ['Glute med and min', 23], rfe: ['Rectus femoris', 10], vas: ['Vasti', 10],
	hml: ['Hamstrings, hip end', 11], hms: ['Hamstrings, short head', 11], add: ['Adductors', 20],
	gas: ['Gastrocnemius', 7], sol: ['Soleus', 15], tib: ['Tibialis anterior', 24], nfl: ['Neck flexors', 27], nex: ['Neck extensors', 27]
};

/** Order matters: catalog rows list the traits this way. Every score is 0-10. */
export const TRAITS = ['skill', 'stability', 'fatigue', 'stretch', 'setup', 'common', 'grip'] as const;
export type Trait = (typeof TRAITS)[number];
export const TRAIT_NAMES: Record<Trait, string> = {
	skill: 'Skill', stability: 'Balance needed', fatigue: 'Whole-body fatigue', stretch: 'Hardest when stretched', setup: 'Setup effort', common: 'How common', grip: 'Grip demand'
};
export const JOINTS: Record<string, string> = {
	nck: 'Neck', sho: 'Shoulder', elb: 'Elbow', wri: 'Wrist', low: 'Lower back', hip: 'Hip', kne: 'Knee', ank: 'Ankle'
};

export const EQUIPMENT: Record<string, string> = {
	barbell: 'Barbell', ezbar: 'EZ bar', trapbar: 'Trap bar', ssb: 'Safety bar', log: 'Log', axle: 'Axle', dumbbell: 'Dumbbell', kettlebell: 'Kettlebell',
	cable: 'Cable', machine: 'Machine', smith: 'Smith machine', landmine: 'Landmine', band: 'Band', straps: 'Rings or straps', bodyweight: 'Bodyweight',
	plate: 'Weight plate', medball: 'Medicine ball', sandbag: 'Sandbag', stone: 'Stone', keg: 'Keg', yoke: 'Yoke', sled: 'Sled', tire: 'Tire', rope: 'Rope',
	ball: 'Exercise ball', wheel: 'Ab wheel', slider: 'Sliders', roller: 'Foam roller', hangboard: 'Hangboard', gripper: 'Hand gripper', harness: 'Harness',
	treadmill: 'Treadmill', bike: 'Bike', rower: 'Rower', skierg: 'Ski machine', stairs: 'Stair machine', elliptical: 'Elliptical', pool: 'Pool', bag: 'Punching bag', stick: 'Stick'
};
/** Things an exercise needs besides what you load or hold. */
export const FIXTURES: Record<string, string> = {
	bench: 'Bench', incline: 'Incline bench', decline: 'Decline bench', rack: 'Rack', pullupbar: 'Pull-up bar', dipbars: 'Dip bars', preacher: 'Preacher bench',
	box: 'Box or step', ghd: 'GHD', wall: 'Wall', parallettes: 'Parallettes', pad: 'Chest pad'
};

/**
 * `track: separate` gives a value its own weights, progression and records.
 * `note` is remembered with the exercise but shares its history.
 */
export const OPTIONS: Record<string, { name: string; track: 'separate' | 'note'; values: Record<string, string> }> = {
	equipment: { name: 'Equipment', track: 'separate', values: EQUIPMENT },
	style: { name: 'Style', track: 'separate', values: { normal: 'Normal', paused: 'Paused', deadstop: 'Dead stop', slow: 'Slow lowering', explosive: 'Explosive', hold: 'Hold' } },
	range: { name: 'Range', track: 'separate', values: { full: 'Full', partial: 'Stretched partial', deficit: 'Deficit', raised: 'Raised start' } },
	sides: { name: 'Sides', track: 'separate', values: { both: 'Both', alternating: 'Alternating', one: 'One side' } },
	position: { name: 'Position', track: 'separate', values: { standing: 'Standing', seated: 'Seated', kneeling: 'Kneeling', halfkneeling: 'Half-kneeling', lying: 'Lying' } },
	angle: { name: 'Bench angle', track: 'separate', values: { a15: '15°', a30: '30°', a45: '45°', a60: '60°' } },
	support: { name: 'Support', track: 'separate', values: { none: 'None', flat: 'Flat bench', incline: 'Incline bench', preacher: 'Preacher bench', pad: 'Chest pad', wall: 'Wall' } },
	shape: { name: 'Body shape', track: 'separate', values: { tuck: 'Tuck', advtuck: 'Advanced tuck', oneleg: 'One leg', straddle: 'Straddle', full: 'Full', knees: 'Knees', toes: 'Toes' } },
	bar: { name: 'Bar position', track: 'separate', values: { high: 'High bar', low: 'Low bar' } },
	grip: { name: 'Grip', track: 'separate', values: { overhand: 'Overhand', underhand: 'Underhand', neutral: 'Neutral', mixed: 'Mixed', hook: 'Hook' } },
	width: { name: 'Grip width', track: 'note', values: { medium: 'Medium', narrow: 'Narrow', wide: 'Wide' } },
	stance: { name: 'Stance', track: 'note', values: { medium: 'Medium', narrow: 'Narrow', wide: 'Wide', high: 'Feet high', low: 'Feet low' } },
	attachment: { name: 'Attachment', track: 'note', values: { bar: 'Straight bar', rope: 'Rope', vhandle: 'V-handle', handle: 'Single handle', cuff: 'Cuff' } },
	height: { name: 'Pulley height', track: 'note', values: { mid: 'Middle', high: 'High', low: 'Low' } }
};
/** Order of the words in a variation's name. */
export const NAME_ORDER = ['style', 'range', 'sides', 'position', 'angle', 'support', 'shape', 'bar', 'grip', 'width', 'stance', 'height', 'attachment', 'equipment'];
/** Offered on every strength lift without being listed on each one. */
export const EVERYDAY: Record<string, string[]> = { style: ['normal', 'paused', 'deadstop', 'slow', 'explosive', 'hold'], range: ['full', 'partial'] };

/** What a value usually changes. An exercise can replace any of these. Codes are regions, traits or joints. */
export const USUAL: Record<string, string> = {
	'equipment=machine': 'stability-3 skill-2 setup-1 low-1', 'equipment=smith': 'stability-3 skill-1', 'equipment=dumbbell': 'stability+1',
	'equipment=kettlebell': 'stability+1 skill+1', 'equipment=cable': 'stability+1', 'equipment=band': 'stretch-3 setup-1 fatigue-1', 'equipment=straps': 'stability+3 skill+1',
	'equipment=ssb': 'sho-2', 'equipment=landmine': 'stability-1', 'sides=one': 'stability+1 fatigue-1', 'style=paused': 'skill+1', 'style=explosive': 'skill+1 fatigue+1',
	'style=slow': 'fatigue+1', 'range=partial': 'stretch+2', 'range=deficit': 'stretch+1 skill+1', 'range=raised': 'stretch-2', 'position=seated': 'stability-1', 'support=pad': 'stability-1 low-2'
};
/** One arm or leg cannot work with these, and some grips cannot be held on them. */
export const TWO_HANDED = new Set(['barbell', 'ezbar', 'trapbar', 'ssb', 'log', 'axle', 'yoke', 'keg', 'stone', 'tire', 'sandbag']);

export const KINDS: Record<string, string> = {
	strength: 'Strength', power: 'Power', skill: 'Skill', cardio: 'Cardio', mobility: 'Mobility', rehab: 'Rehab', breathing: 'Breathing'
};
export const PATTERNS: Record<string, string> = {
	hpush: 'Horizontal push', vpush: 'Vertical push', hpull: 'Horizontal pull', vpull: 'Vertical pull', squat: 'Squat', hinge: 'Hinge', lunge: 'Lunge',
	arm: 'Arm isolation', shoulder: 'Shoulder isolation', chest: 'Chest isolation', leg: 'Leg isolation', hip: 'Hip isolation', calf: 'Lower leg', neck: 'Neck',
	brace: 'Brace', flex: 'Trunk flexion', rotate: 'Rotate', carry: 'Carry', olympic: 'Olympic lift', jump: 'Jump', throw: 'Throw', move: 'Locomotion', stretch: 'Stretch', breathe: 'Breathe'
};
const LOWER = new Set(['squat', 'hinge', 'lunge', 'leg', 'hip', 'calf', 'jump']);
export const isLower = (pattern: string) => LOWER.has(pattern);

export const SPORTS: Record<string, string> = {
	bb: 'Bodybuilding', pl: 'Powerlifting', wl: 'Olympic weightlifting', sm: 'Strongman', gs: 'General strength', ca: 'Calisthenics', gy: 'Gymnastics', ff: 'Functional fitness',
	ks: 'Kettlebell sport', ru: 'Running', cy: 'Cycling', sw: 'Swimming', cl: 'Climbing', cb: 'Combat sports', fs: 'Field and court sports', yo: 'Yoga and mobility', re: 'Rehab'
};
export type Role = 'competition' | 'staple' | 'support';
/** What is logged: weight, reps, time, distance. */
export type LogKind = 'wr' | 'r' | 't' | 'wt' | 'dt' | 'wdt';
/** How the weight you enter counts. */
export type Counts = 'total' | 'hand' | 'added' | 'assist' | 'none';
export const COUNTS: Record<Counts, string> = {
	total: 'Enter the total weight.', hand: 'Enter the weight in each hand.', added: 'Enter only the weight you add. Zero is bodyweight.', assist: 'Enter the help you get. Less is harder.', none: ''
};
