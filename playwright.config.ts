import { defineConfig } from '@playwright/test';

export default defineConfig({
	testDir: './tests',
	workers: 1,
	timeout: 150_000,
	expect: { timeout: 30_000 },
	use: {
		baseURL: 'http://127.0.0.1:5198',
		launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
		screenshot: 'only-on-failure'
	},
	webServer: [
		{ command: 'node tests/fixture.mjs', port: 5199 },
		{
			command: 'vite dev --host 127.0.0.1 --port 5198',
			env: { PUBLIC_SUPABASE_URL: 'http://127.0.0.1:5199', PUBLIC_SUPABASE_ANON_KEY: 'fixture', NO_HMR: '1' },
			url: 'http://127.0.0.1:5198',
			timeout: 120_000
		}
	]
});
