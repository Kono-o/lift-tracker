/** Dates and numbers as the device writes them. Making a formatter takes far longer than using one, and a single page asks for hundreds, so each kind is made once. */
const dates = new Map<string, Intl.DateTimeFormat>(), numbers = new Map<string, Intl.NumberFormat>();
export function dateText(at: Date, how: Intl.DateTimeFormatOptions, locale?: string): string {
	// A formatter keeps the time zone it was made in, and people travel with the app open.
	const key = `${locale}${at.getTimezoneOffset()}${JSON.stringify(how)}`;
	let made = dates.get(key);
	if (!made) dates.set(key, made = new Intl.DateTimeFormat(locale, how));
	return made.format(at);
}
export function numberText(n: number, locale?: string): string {
	let made = numbers.get(`${locale}`);
	if (!made) numbers.set(`${locale}`, made = new Intl.NumberFormat(locale));
	return made.format(n);
}
