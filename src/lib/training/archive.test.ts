import { expect, it } from 'vitest';
import { readArchive, sections } from './archive';

it('rejects partial backups, foreign ownership and incompatible units',()=>{
	const file = { app:'lift-tracker', version:3, exported_at:new Date().toISOString(), units:'kg',
		account:{username:'alex', preferences:{}}, sections:Object.fromEntries(sections.map(key=>[key,[]])) };
	expect(readArchive(file)).toBe(file);
	for (const patch of [{preferences:[]},{username:'  '},{active_routine_id:'missing'}]) {
		expect(()=>readArchive({...file,account:{...file.account,...patch}})).toThrow();
	}
	expect(()=>readArchive({...file,units:'lb'})).toThrow();
	expect(()=>readArchive({...file,sections:{...file.sections,workout_history:undefined}})).toThrow();
	expect(()=>readArchive({...file,sections:{...file.sections,profiles:[{user_id:'x'}]}})).toThrow();
});
