import { defineConfig } from '@playwright/test';

export default defineConfig({
	testDir: './tests',
	// Every page brings its own account, so tests only share the two servers.
	fullyParallel: true,
	workers: 3,
	timeout: 90_000,
	expect: { timeout: 15_000 },
	use: {
		baseURL: 'http://127.0.0.1:5198',
		launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
		actionTimeout: 15_000,
		screenshot: 'only-on-failure'
	},
	webServer: [
		{ command: 'node tests/fixture.mjs', port: 5199, reuseExistingServer: !!process.env.REUSE },
		{
			command: 'vite dev --host 127.0.0.1 --port 5198',
			env: { PUBLIC_SUPABASE_URL: 'http://127.0.0.1:5199', PUBLIC_SUPABASE_ANON_KEY: 'fixture', NO_HMR: '1' },
			url: 'http://127.0.0.1:5198',
			timeout: 120_000,
			reuseExistingServer: !!process.env.REUSE
		}
	]
});
