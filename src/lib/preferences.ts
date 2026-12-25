/** Account preferences. No client imports, so the API can read them too. */
import type { BodyUnits, LoadUnits } from "./units";

/** Preference blob stored on usernames.preferences. */
export interface AppPreferences {
	theme?: "dark" | "oled";
	accent?: number;
	week_starts_on?: 0 | 1;
	haptics?: boolean;
	sounds?: boolean;
	live_workout_notification?: boolean;
	rest_notifications?: boolean;
	workout_reminders?: boolean;
	reminder_time?: string;
	reminder_days?: number[];
	reminder_slots?: import('./notifications').Reminder[];
	auto_rest_timer?: boolean;
	reduce_motion?: boolean;
	confirm_deletes?: boolean;
	compact_cards?: boolean;
	/**
	 * Display-only for body mass and height. Storage is always kg/cm.
	 */
	body_units?: BodyUnits;
	/** Display-only for lifting weights. Storage is always kg. */
	load_units?: LoadUnits;
	/** Sessions per week the streak expects. */
	weekly_goal?: number;
	/** Bar used by the plate calculator, in kg. */
	bar_kg?: number;
}

export const DEFAULT_PREFERENCES: Required<AppPreferences> = {
	theme: "dark",
	accent: 242,
	week_starts_on: 0,
	haptics: true,
	sounds: true,
	live_workout_notification: true,
	rest_notifications: true,
	workout_reminders: false,
	reminder_time: "18:00",
	reminder_slots: [],
	reminder_days: [1, 2, 3, 4, 5, 6, 0],
	auto_rest_timer: true,
	reduce_motion: false,
	confirm_deletes: true,
	compact_cards: false,
	body_units: "metric",
	load_units: "kg",
	weekly_goal: 3,
	bar_kg: 20,
};

/**
 * Stored preferences come from older app versions, imports and other devices.
 * Unknown values fall back to the default instead of leaving a control unset.
 */
export function readPreferences(stored: unknown): Required<AppPreferences> {
	const merged = { ...DEFAULT_PREFERENCES };
	if (!stored || typeof stored !== "object" || Array.isArray(stored)) return merged;
	const allowed: Partial<Record<keyof AppPreferences, readonly unknown[]>> = {
		theme: ["dark", "oled"],
		week_starts_on: [0, 1],
		body_units: ["metric", "imperial"],
		load_units: ["kg", "lb"],
		weekly_goal: [1, 2, 3, 4, 5, 6, 7],
	};
	for (const [key, value] of Object.entries(stored)) {
		if (!(key in merged) || value === null || value === undefined) continue;
		const name = key as keyof AppPreferences;
		if (allowed[name] && !allowed[name].includes(value)) continue;
		if (typeof value !== typeof merged[name] || Array.isArray(value) !== Array.isArray(merged[name])) continue;
		(merged as Record<string, unknown>)[name] = value;
	}
	return merged;
}
