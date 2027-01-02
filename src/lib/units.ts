/**
 * Display-only unit conversion for body measurements.
 *
 * Everything is stored in kg / cm. The `body_units` preference changes nothing but
 * how those numbers are rendered and parsed at the edge of a text input, so
 * switching units cannot corrupt history. `load_units` does the same for lifting
 * weights.
 */

import { numberText } from "./intl";

export type BodyUnits = "metric" | "imperial";

const KG_PER_LB = 0.45359237;
const CM_PER_IN = 2.54;

export const kgToLb = (kg: number): number => kg / KG_PER_LB;
export const lbToKg = (lb: number): number => lb * KG_PER_LB;
export const cmToIn = (cm: number): number => cm / CM_PER_IN;
export const inToCm = (inches: number): number => inches * CM_PER_IN;

export const massUnit = (units: BodyUnits): string => (units === "imperial" ? "lb" : "kg");

/** kg → display value for the chosen system. */
export const toDisplayMass = (kg: number, units: BodyUnits): number =>
	units === "imperial" ? kgToLb(kg) : kg;

/** Display value typed by the user → canonical kg. */
export const fromDisplayMass = (value: number, units: BodyUnits): number =>
	units === "imperial" ? lbToKg(value) : value;

function trim(value: number, digits: number): string {
	return value.toFixed(digits).replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");
}

export function formatBodyMass(
	kg: number | null | undefined,
	units: BodyUnits,
	options: { digits?: number; withUnit?: boolean } = {},
): string {
	if (kg == null || !Number.isFinite(kg)) return "—";
	const digits = options.digits ?? 1;
	const text = trim(toDisplayMass(kg, units), digits);
	return options.withUnit === false ? text : `${text} ${massUnit(units)}`;
}

/** Signed delta, e.g. "-1.4 kg". Zero stays neutral rather than reading "+0.0". */
export function formatBodyMassDelta(kgDelta: number | null | undefined, units: BodyUnits): string {
	if (kgDelta == null || !Number.isFinite(kgDelta) || Math.abs(kgDelta) < 0.05) {
		return `0 ${massUnit(units)}`;
	}
	const sign = kgDelta > 0 ? "+" : "−";
	return `${sign}${formatBodyMass(Math.abs(kgDelta), units, { withUnit: false })} ${massUnit(units)}`;
}

export function formatHeight(cm: number | null | undefined, units: BodyUnits): string {
	if (cm == null || !Number.isFinite(cm)) return "—";
	if (units !== "imperial") return `${trim(cm, 1)} cm`;
	const totalIn = cmToIn(cm);
	const feet = Math.floor(totalIn / 12);
	const inches = totalIn - feet * 12;
	return `${feet}′${trim(inches, 1)}″`;
}

/** The unit a height input is expecting, for the label next to the field. */
export const heightUnit = (units: BodyUnits): string => (units === "imperial" ? "in" : "cm");

export const toDisplayHeight = (cm: number, units: BodyUnits): number =>
	units === "imperial" ? cmToIn(cm) : cm;

export const fromDisplayHeight = (value: number, units: BodyUnits): number =>
	units === "imperial" ? inToCm(value) : value;

/** Plausible typing range in display units, used to reject transposed input. */
export function massRange(units: BodyUnits): { min: number; max: number } {
	return units === "imperial" ? { min: 20, max: 1100 } : { min: 20, max: 500 };
}

/* ---- Lifting loads: stored in kg, shown in kg or lb ---- */

export type LoadUnits = "kg" | "lb";

/** kg to the number shown. Pounds snap to 0.5, which undoes the 0.1 kg storage step. */
export const toDisplayLoad = (kg: number, units: LoadUnits): number =>
	units === "lb" ? Math.round(kgToLb(kg) * 2) / 2 : Math.round(kg * 100) / 100;

/** Typed load to stored kg, one decimal as the database fields keep it. */
export const fromDisplayLoad = (value: number, units: LoadUnits): number =>
	Math.round((units === "lb" ? lbToKg(value) : value) * 10) / 10;

export const formatLoad = (kg: number | null | undefined, units: LoadUnits, withUnit = true): string =>
	kg == null || !Number.isFinite(kg) ? "—" : `${trim(toDisplayLoad(kg, units), 2)}${withUnit ? ` ${units}` : ""}`;

/** Totals such as weekly volume: no decimals, grouped digits. */
export const formatVolume = (kg: number, units: LoadUnits): string =>
	`${numberText(Math.round(units === "lb" ? kgToLb(kg) : kg), "en-US")} ${units}`;

/* ---- Distance: stored in metres. Cardio reads in km or miles, carries in metres or yards. ---- */

const METRES: Record<string, number> = { km: 1000, mi: 1609.344, m: 1, yd: 0.9144 };
export const distanceUnit = (units: LoadUnits, long: boolean): string => units === "lb" ? (long ? "mi" : "yd") : long ? "km" : "m";
export const toDisplayDistance = (metres: number, units: LoadUnits, long: boolean): number => {
	const value = metres / METRES[distanceUnit(units, long)];
	return long ? Math.round(value * 100) / 100 : Math.round(value * 10) / 10;
};
export const fromDisplayDistance = (value: number, units: LoadUnits, long: boolean): number =>
	Math.round(value * METRES[distanceUnit(units, long)] * 100) / 100;
/** Picks the longer unit from 1 km up unless told otherwise. */
export const formatDistance = (metres: number, units: LoadUnits, long = metres >= 1000): string =>
	`${numberText(toDisplayDistance(metres, units, long), "en-US")} ${distanceUnit(units, long)}`;
