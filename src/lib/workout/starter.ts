import { DEFAULT_TEMPLATE_COLOR } from "../templateColor";

/** The same portable format used by the routine importer. Day 0 is Sunday. */
export function starterRoutine(start: number) {
	const name = 'Full body';
	return JSON.stringify({
		name,
		week: Object.fromEntries([0, 2, 4].map(offset => [(start + offset) % 7, name])),
		templates: [{
			name, color: DEFAULT_TEMPLATE_COLOR, icon: 1,
			exercises: [
				{ name: 'Squat', sets: 3, reps: 8, loadKg: 0, restSec: 90 },
				{ name: 'Push-up', sets: 3, reps: 8, loadKg: 0, restSec: 60 },
				{ name: 'Dumbbell row', sets: 3, reps: 10, progressKg: 1, restSec: 60 },
				{ name: 'Plank', type: 'time', sets: 2, durationSec: 30, progressSec: 5, restSec: 45 }
			]
		}]
	});
}
