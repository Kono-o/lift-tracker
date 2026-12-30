/** Full-fidelity account transfer. Unlike API reports, backup weights are always in kg. */
export const sections = ['profiles','exercises','routines','templates','routine_schedules','schedule','tracked_stats',
	'stat_logs','body_readings','planned_sessions','training_blocks','workout_history','activity_days',
	'activity_sessions','check_ins'] as const;

export type Archive = {
	app: 'lift-tracker'; version: 3; units: 'kg'; exported_at: string;
	account: { username: string; preferences: object; active_routine_id?: string | null };
	sections: Record<typeof sections[number], Record<string, unknown>[]>;
};
export const ARCHIVE_LIMIT = 16 * 1024 * 1024;

export function readArchive(data: unknown): Archive {
	const file = data as Archive;
	if (file?.app !== 'lift-tracker' || file.version !== 3 || file.units !== 'kg' ||
		typeof file.account?.username !== 'string' || !file.account.username.trim() ||
		!file.account.preferences || typeof file.account.preferences !== 'object' || Array.isArray(file.account.preferences) ||
		typeof file.exported_at !== 'string' ||
		!Number.isFinite(Date.parse(file.exported_at)) || !file.sections ||
		Object.keys(file.sections).length !== sections.length ||
		!sections.every(key => Array.isArray(file.sections[key]) && file.sections[key].every(row =>
			row && typeof row === 'object' && !Array.isArray(row) && !('user_id' in row))) ||
		(file.account.active_routine_id != null && !file.sections.routines.some(r => r.id === file.account.active_routine_id))) {
		throw new Error('Choose a complete Lift Tracker v3 backup. Routine files and API reports use different formats.');
	}
	return file;
}
