import adapterVercel from '@sveltejs/adapter-vercel';
import adapterStatic from '@sveltejs/adapter-static';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';
import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import pkg from './package.json' with { type: 'json' };

/** First private IPv4 (e.g. 192.168.x.x) for HMR when opening the app from a phone. */
function lanIpv4(): string | undefined {
	let interfaces: ReturnType<typeof networkInterfaces>;
	try {
		interfaces = networkInterfaces();
	} catch {
		// Some restricted/container runtimes cannot enumerate interfaces. The LAN
		// HMR hint is optional, so keep config loading and builds usable there.
		return undefined;
	}
	for (const nets of Object.values(interfaces)) {
		if (!nets) continue;
		for (const net of nets) {
			if (net.family !== 'IPv4' || net.internal) continue;
			const { address } = net;
			if (
				address.startsWith('192.168.') ||
				address.startsWith('10.') ||
				address.startsWith('172.')
			) {
				return address;
			}
		}
	}
	return undefined;
}

const lanHost = lanIpv4();

export default defineConfig({
	envPrefix: ['VITE_', 'PUBLIC_'],
	plugins: [tailwindcss(), sveltekit({
		// Registered in +layout.svelte, where development and the Android app can be left out.
		serviceWorker: { register: false },
		adapter: process.env.CAPACITOR === '1'
			? adapterStatic({ fallback: 'index.html', strict: false })
			: adapterVercel({ runtime: 'nodejs24.x' })
	})],
	resolve: { alias: { '$lib': fileURLToPath(new URL('./src/lib', import.meta.url)) } },
	define: {
		__APP_VERSION__: JSON.stringify(pkg.version),
	},
	server: {
		host: '0.0.0.0',
		port: 5173,
		strictPort: true,
		allowedHosts: true,
		// Browser tests run beside a dev server, so they must not reach for its socket.
		...(process.env.NO_HMR ? { hmr: false } : lanHost
			? {
					hmr: {
						host: lanHost,
						port: 5173,
						clientPort: 5173,
					},
				}
			: {}),
	},
	preview: {
		host: '0.0.0.0',
		port: 5173,
		strictPort: true,
		allowedHosts: true,
	},
});
