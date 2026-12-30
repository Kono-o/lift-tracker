type Row = Record<string, unknown>;

/** Newest first. Preserve Postgres fractional seconds in the filter. Offsets
 * would move when a device uploads or deletes a reading during pagination. */
export async function readingPages(
	fetchPage: (size: number, before: string | null) => Promise<Row[]>,
	limit?: number | null
): Promise<Row[]> {
	const rows: Row[] = [];
	const max = limit == null ? Infinity : Math.floor(limit);
	let before: string | null = null;
	while (rows.length < max) {
		const size = Math.min(1000, max - rows.length);
		const page = await fetchPage(size, before);
		rows.push(...page);
		if (page.length < size || rows.length >= max) break;
		const { measured_at, id } = page[page.length - 1];
		if (typeof measured_at !== 'string' || !/^[0-9T+:Z. -]+$/.test(measured_at) ||
			typeof id !== 'string' || !/^[a-f0-9-]{36}$/i.test(id)) throw new Error('Invalid reading page boundary');
		const next = `measured_at.lt.${measured_at},and(measured_at.eq.${measured_at},id.lt.${id})`;
		if (before === next) throw new Error('Reading history did not advance');
		before = next;
	}
	return rows;
}
