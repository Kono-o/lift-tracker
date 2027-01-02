import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { face, facePng, faceUrl, familyOf } from './identicon';

describe('the picture of an account', () => {
	it('is the same every time and differs between accounts and seeds', () => {
		expect(face('kono', null, 24)).toEqual(face('kono', null, 24));
		expect(face('kono', null, 24)).not.toEqual(face('kona', null, 24));
		expect(face('kono', null, 24)).not.toEqual(face('kono', 'again', 24));
		expect(familyOf('kono')).toBe(familyOf('kono'));
	});
	it('is a PNG that unpacks to the same pixels, also when it needs more than one block', () => {
		for (const size of [16, 160]) {
			const file = Buffer.from(facePng('maya', null, size)), at = file.indexOf('IDAT'), raw = inflateSync(file.subarray(at + 4, at + 4 + file.readUInt32BE(at - 4)));
			expect(file.subarray(1, 4).toString()).toBe('PNG');
			expect(raw.length).toBe(size * (size * 3 + 1));
			expect([...raw.subarray(1, size * 3 + 1)]).toEqual([...face('maya', null, size).subarray(0, size * 3)]);
		}
		expect(faceUrl('maya')).toMatch(/^data:image\/png;base64,iVBOR/);
	});
	it('has light and dark in every picture', () => {
		for (const id of ['a', 'bo', '8f3b1c2e', 'lifter_22', 'zed', 'nina']) { const px = face(id, null, 40), sums = Array.from({ length: 1600 }, (_, i) => px[i * 3] + px[i * 3 + 1] + px[i * 3 + 2]); expect(Math.max(...sums)).toBeGreaterThan(400); expect(Math.min(...sums)).toBeLessThan(120); }
	});
});
