// Run after npm run build. Serve only local build output, with a mock delivery endpoint.
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

const types = { '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml',
  '.webmanifest':'application/manifest+json', '.woff2':'font/woff2', '.html':'text/html' };
const received = [];
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (path === '/mock-upload' && req.method === 'POST') {
    let body = '';
    for await (const part of req) body += part;
    received.push(body);
    res.writeHead(body === 'retry' ? 500 : 200,{'content-type':'application/json'}).end('true');
    return;
  }
  const file = path === '/' ? '/prerendered/pages/index.html' : '/client' + path;
  try {
    const data = await readFile('.svelte-kit/output' + file);
    res.writeHead(200,{'content-type':types[extname(file)] ?? 'application/octet-stream'}).end(data);
  } catch { res.writeHead(404).end(); }
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
let context;
try {
  // Playwright's headless shell disables Background Sync. Use a temporary full Chrome profile.
  context = await chromium.launchPersistentContext('', {
    baseURL: origin, channel: 'chrome', executablePath: process.env.CHROME_PATH || undefined
  });

  const page = context.pages()[0] ?? await context.newPage();
  page.setDefaultTimeout(15000);
  await page.goto('/');
  await page.locator('.auth-mode-switch').first().waitFor();
  await page.evaluate(async () => {
    await Promise.race([navigator.serviceWorker.ready, new Promise((_,reject) =>
      setTimeout(() => reject(new Error('Service worker did not activate')),15000))]);
  });
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  const response = await page.reload();
  assert.ok(response.fromServiceWorker());
  await page.locator('.auth-mode-switch').first().waitFor();
  await page.evaluate(async () => {
    const sw = await navigator.serviceWorker.ready;
    await new Promise((resolve,reject) => {
      const req = indexedDB.open('lift-offline-v1',1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('snapshots');
        req.result.createObjectStore('uploads');
      };
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const tx = req.result.transaction('uploads','readwrite');
        tx.objectStore('uploads').put({id:'z',key:'fixture',url:location.origin+'/mock-upload',body:'retry',created:0},'z');
        tx.objectStore('uploads').put({id:'test',key:'fixture',url:location.origin+'/mock-upload',body:'{}',created:1},'test');
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      };
    });
    await sw.sync.register('lift-deliver-v1');
  });
  await page.close();
  assert.equal(context.pages().length,0);
  assert.deepEqual(received,[]);
  await context.setOffline(false);
  for (let i=0; i<100 && received.length < 2; i++) await delay(200);
  assert.deepEqual(received,['retry','{}']);
  console.log('Production shell reloaded offline and the worker delivered after the last tab closed.');
} finally {
  await context?.close();
  server.close();
}
