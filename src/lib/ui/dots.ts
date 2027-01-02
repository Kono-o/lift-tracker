/** A 5 by 7 dot face, drawn for weights, times and counts. Punctuation is narrower. `#` is a lit dot. */
const ROWS: Record<string, string> = {
	'0': ' ### |#   #|#   #|#   #|#   #|#   #| ### ', '1': '  #  | ##  |  #  |  #  |  #  |  #  | ### ', '2': ' ### |#   #|    #|  ## | #   |#    |#####', '3': ' ### |#   #|    #|  ## |    #|#   #| ### ',
	'4': '   # |  ## | # # |#  # |#####|   # |   # ', '5': '#####|#    |#### |    #|    #|#   #| ### ', '6': ' ### |#    |#    |#### |#   #|#   #| ### ', '7': '#####|    #|   # |   # |  #  |  #  |  #  ',
	'8': ' ### |#   #|#   #| ### |#   #|#   #| ### ', '9': ' ### |#   #|#   #| ####|    #|    #| ### ', '.': ' | | | | | |#', ',': '  |  |  |  |  | #|# ', ':': ' | |#| |#| | ', ' ': '  |  |  |  |  |  |  ',
	'-': '   |   |   |###|   |   |   ', '+': '     |     |  #  | ### |  #  |     |     ', '/': '   #|   #|  # |  # | #  | #  |#   ', '%': '##  #|##  #|   # |  #  | #   |#  ##|#  ##', '×': '     |     | # # |  #  | # # |     |     ', '°': '## |## |   |   |   |   |   ',
	k: '#   |#   |#  #|# # |##  |# # |#  #', g: '    |    | ###|#  #| ###|   #|### ', t: ' # | # |###| # | # | # | ##', h: '#   |#   |### |#  #|#  #|#  #|#  #', m: '     |     |## # |# # #|# # #|# # #|# # #', s: '    |    | ###|#   | ## |   #|### ', d: '   #|   #| ###|#  #|#  #|#  #| ###', x: '    |    |#  #|#  #| ## |#  #|#  #',
	// Icons of the main pages, on the same grid idea but seven wide.
	'@today': '   #   |  ##   |  ###  | ## ## |##   ##|##   ##| ##### ', '@plan': ' #   # |#######|       |# # # #|       |# # # #|# #    ', '@progress': '      #|      #|   #  #|   #  #|#  #  #|#  #  #|#  #  #', '@you': '  ###  |  ###  |  ###  |       | ##### |#######|#######',
	'@plus': '   #   |   #   |   #   |#######|   #   |   #   |   #   ', '@bar': '       | #   # |##   ##|#######|##   ##| #   # |       ', '@check': '       |      #|     # |#   #  | # #   |  #    |       ', '@lift': '       |##   ##|##   ##|#######|##   ##|##   ##|       '
};
export type Cell = { x: number; y: number; on: boolean };
const cache = new Map<string, { w: number; cells: Cell[] }>();
/** The dots of one character, lit or not. Unknown characters are blank. */
export function glyphOf(char: string) {
	let hit = cache.get(char);
	if (!hit) {
		const rows = (ROWS[char] ?? ROWS[char.toLowerCase()] ?? ROWS[' ']).split('|'), w = Math.max(...rows.map((row) => row.length));
		hit = { w, cells: rows.flatMap((row, y) => Array.from({ length: w }, (_, x) => ({ x, y, on: row[x] === '#' }))) };
		cache.set(char, hit);
	}
	return hit;
}
/** Where each character starts, and how wide the whole line is, in dots. */
export function layout(text: string) {
	let x = 0;
	const chars = [...text].map((char) => { const glyph = glyphOf(char), at = x; x += glyph.w + 1; return { char, at, ...glyph }; });
	return { width: Math.max(1, x - 1), chars };
}
