/** Persisted icon IDs for templates and stats. Keep these bounds stable for existing accounts. */
export const ITEM_ICON_MAX = 31;
export const ITEM_ICON_COUNT = ITEM_ICON_MAX + 1;
/** Default for stats (legacy Dna). */
export const DEFAULT_ITEM_ICON = 0;
/** Default for new templates (Weight). */
export const DEFAULT_TEMPLATE_ICON = 1;

export function clampItemIcon(n: number): number {
	if (!Number.isFinite(n)) return DEFAULT_ITEM_ICON;
	return Math.max(0, Math.min(ITEM_ICON_MAX, Math.floor(n)));
}
