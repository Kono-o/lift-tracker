/** The two drawings of a body, front and back, read once and kept. */
let drawings: Promise<[string, string]> | null = null, drawn: Promise<Atlas> | null = null;
export const drawing = () => drawings ??= Promise.all(['front', 'back'].map((side) => fetch(`/svg/${side}.svg`).then((res) => { if (!res.ok) throw new Error(`No ${side} drawing`); return res.text(); }))).catch((cause) => { drawings = null; throw cause; }) as Promise<[string, string]>;
/** Both next to each other, as a picture that says which muscle is where, and a way to ask it. */
export type Atlas = { map: HTMLCanvasElement; muscle: (x: number, y: number) => number };
export const ASPECT = 464 / 369;
const H = 738, W = Math.round(H * ASPECT), SIDE = H * 200 / 369;
export const atlas = () => drawn ??= drawing().then(async (sides) => {
	const map = Object.assign(document.createElement('canvas'), { width: W, height: H }), pen = map.getContext('2d', { willReadFrequently: true })!; pen.imageSmoothingEnabled = false;
	await Promise.all(sides.map(async (svg, i) => {
		const text = svg.replace('<svg ', `<svg width="${SIDE}" height="${H}" shape-rendering="crispEdges" `).replace('class="body-silhouette"', 'style="fill:#0f0;stroke:#0f0;stroke-width:1"').replace(/<g id="muscle-(\d+)" class="muscle-overlay"/g, (_, m) => `<g style="fill:rgb(${Number(m) * 8},255,0)"`);
		const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' })), pic = new Image(); pic.src = url; try { await pic.decode(); pen.drawImage(pic, i * (W - SIDE), 0); } finally { URL.revokeObjectURL(url); }
	}));
	const pixels = pen.getImageData(0, 0, W, H).data;
	/** The muscle at a place given as shares, or the nearest one within a fingertip. 0 is none. */
	const muscle = (x: number, y: number) => { for (let r = 0; r <= 34; r += 3) for (let k = 0; k < (r ? 12 : 1); k++) { const u = Math.round(x * W + Math.cos(k / 6 * Math.PI) * r), v = Math.round(y * H + Math.sin(k / 6 * Math.PI) * r); if (u < 0 || v < 0 || u >= W || v >= H) continue; const id = Math.round(pixels[(v * W + u) * 4] / 8); if (id) return id; } return 0; };
	return { map, muscle };
}).catch((cause) => { drawn = null; throw cause; });
