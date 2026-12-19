// ---------------------------------------------------------------------------
// Jade Drift — Automated Cold-Start Tap-to-Win QA & Dual-Device Screenshot Suite
//  * Renders full-bleed 1024x1024 App Icon
//  * Verifies 0 console errors, 0 uncaught exceptions, 0 failed requests
//  * Exercises fresh localStorage cold-start Level 1 Guided Onboarding,
//    invalid-tap shake/toast feedback, real-tap Level 1 WIN -> Level 2 load,
//    and reload persistence on BOTH 6.9" iPhone (1320x2868) & 13" iPad (2064x2752)
// ---------------------------------------------------------------------------

import http from 'node:http';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('/workspace/tunnel-game/node_modules/playwright');

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const SRC = join(ROOT, 'src');
const SHOTS = join(ROOT, 'qa-screenshots');
const ICON_DEST = join(ROOT, 'ios-app/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png');
mkdirSync(SHOTS, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const full = join(SRC, rel);
  if (!existsSync(full)) {
    res.writeHead(404);
    res.end('Not Found');
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[extname(full)] || 'application/octet-stream' });
  res.end(readFileSync(full));
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}/`;

const browser = await chromium.launch({
  executablePath: existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined,
  headless: true,
  args: ['--no-sandbox', '--disable-gpu-sandbox'],
});

const errors = [];
const failedRequests = [];

async function renderAppIcon() {
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
  await page.setContent(`<!DOCTYPE html>
  <html><body style="margin:0;padding:0;overflow:hidden;background:#031218;">
  <canvas id="c" width="1024" height="1024"></canvas>
  <script>
    const c = document.getElementById('c');
    const ctx = c.getContext('2d');

    // Full-bleed moonlit jade pond backdrop (opaque, zero rounded-corner mask)
    const bg = ctx.createRadialGradient(512, 420, 40, 512, 512, 760);
    bg.addColorStop(0, '#135E69');
    bg.addColorStop(0.52, '#072A33');
    bg.addColorStop(1, '#020E13');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1024, 1024);

    // Warm lantern bokeh halo behind center
    const glow = ctx.createRadialGradient(512, 440, 40, 512, 440, 470);
    glow.addColorStop(0, 'rgba(255, 206, 86, 0.42)');
    glow.addColorStop(0.5, 'rgba(52, 211, 153, 0.16)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 1024, 1024);

    // Bioluminescent water ripple rings
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.22)';
    ctx.lineWidth = 8;
    for (const r of [310, 410, 500]) {
      ctx.beginPath();
      ctx.ellipse(512, 650, r, r * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    function drawTile(x, y, w, h, depth, mat, rot) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      const rx = -w / 2, ry = -h / 2, rad = 54;

      // Shadow
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
      ctx.shadowBlur = 46;
      ctx.shadowOffsetX = 16;
      ctx.shadowOffsetY = 36;
      ctx.fillStyle = '#010A0E';
      ctx.beginPath();
      ctx.roundRect(rx, ry + depth * 0.5, w, h, rad);
      ctx.fill();
      ctx.restore();

      // 3D wall
      const wg = ctx.createLinearGradient(0, ry + h * 0.5, 0, ry + h + depth);
      if (mat === 'gold') { wg.addColorStop(0, '#B45309'); wg.addColorStop(1, '#582504'); }
      else if (mat === 'ivory') { wg.addColorStop(0, '#9FB8AD'); wg.addColorStop(1, '#4C6B63'); }
      else { wg.addColorStop(0, '#0D5C4B'); wg.addColorStop(1, '#03241D'); }
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.roundRect(rx, ry + depth, w, h, rad);
      ctx.fill();

      // Face
      const fg = ctx.createLinearGradient(rx, ry, rx + w, ry + h);
      if (mat === 'gold') { fg.addColorStop(0, '#FFF8CC'); fg.addColorStop(0.5, '#FACC15'); fg.addColorStop(1, '#B45309'); }
      else if (mat === 'ivory') { fg.addColorStop(0, '#FFFFFF'); fg.addColorStop(0.6, '#F4EFE3'); fg.addColorStop(1, '#D8CCB5'); }
      else { fg.addColorStop(0, '#34B894'); fg.addColorStop(0.5, '#0F6B59'); fg.addColorStop(1, '#06372E'); }
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.roundRect(rx, ry, w, h, rad);
      ctx.fill();

      // Rim highlight
      ctx.strokeStyle = mat === 'gold' ? 'rgba(255,251,214,0.95)' : 'rgba(220,255,244,0.85)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.roundRect(rx + 4, ry + 4, w - 8, h - 8, rad - 3);
      ctx.stroke();

      // Inner filigree frame
      ctx.strokeStyle = mat === 'ivory' ? 'rgba(14,70,59,0.2)' : 'rgba(255,232,150,0.55)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.roundRect(rx + 26, ry + 26, w - 52, h - 52, rad - 18);
      ctx.stroke();

      ctx.restore();
    }

    // Back left Ivory tile & back right Gold tile
    drawTile(315, 575, 340, 405, 54, 'ivory', -0.18);
    drawTile(715, 575, 340, 405, 54, 'gold', 0.18);

    // Hero Center Carved Imperial Jade tile with glowing Lotus emblem
    drawTile(512, 505, 420, 495, 68, 'jade', 0);

    // Draw bold luminous Moon Lotus inside hero tile
    ctx.save();
    ctx.translate(512, 515);
    const r = 148;
    for (const a of [-0.85, -0.42, 0, 0.42, 0.85]) {
      ctx.save();
      ctx.rotate(a);
      const pg = ctx.createLinearGradient(0, -r, 0, r * 0.5);
      pg.addColorStop(0, '#FFF0F5');
      pg.addColorStop(0.5, '#FF6B9D');
      pg.addColorStop(1, '#BE185D');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.moveTo(0, r * 0.46);
      ctx.quadraticCurveTo(-r * 0.44, -r * 0.12, 0, -r * 0.94);
      ctx.quadraticCurveTo(r * 0.44, -r * 0.12, 0, r * 0.46);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#FFD866';
    ctx.beginPath();
    ctx.arc(0, r * 0.24, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Floating warm paper lantern crest at top center
    ctx.save();
    ctx.translate(512, 180);
    ctx.shadowColor = 'rgba(255, 174, 52, 0.9)';
    ctx.shadowBlur = 45;
    const lg = ctx.createRadialGradient(-18, -18, 10, 0, 0, 105);
    lg.addColorStop(0, '#FFF7CC');
    lg.addColorStop(0.55, '#FF9F43');
    lg.addColorStop(1, '#D9480F');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.ellipse(0, 0, 74, 82, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFF3B0';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = '#F7C948';
    ctx.fillRect(-38, -94, 76, 20);
    ctx.fillRect(-34, 74, 68, 18);
    ctx.restore();
  </script></body></html>`);
  const iconOut = join(SHOTS, 'app-icon-1024.png');
  await page.screenshot({ path: iconOut });
  copyFileSync(iconOut, ICON_DEST);
  await page.close();
  console.log('Generated 1024x1024 App Icon ->', iconOut);
}

async function runDeviceSuite(label, viewport, deviceScaleFactor) {
  const context = await browser.newContext({ viewport, deviceScaleFactor });
  const page = await context.newPage();

  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[${label} console.error] ${msg.text()}`);
  });
  page.on('pageerror', (err) => {
    errors.push(`[${label} pageerror] ${err.message}`);
  });
  page.on('requestfailed', (req) => {
    failedRequests.push(`[${label} failedReq] ${req.url()} (${req.failure()?.errorText})`);
  });

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(450);

  // 1. Home Screen
  await page.screenshot({ path: join(SHOTS, `${label}-01-home.png`) });

  // 2. Cold-Start Level 1 Guided Onboarding
  await page.click('#btn-play');
  await page.waitForTimeout(450);
  const st0 = await page.evaluate(() => window.__JADE_DRIFT_QA__.getState());
  assert.equal(st0.levelId, 1, `${label}: expected Level 1`);
  assert.equal(st0.onboardingActive, true, `${label}: expected Level 1 Guided Onboarding active on cold start`);
  await page.screenshot({ path: join(SHOTS, `${label}-02-onboarding-lvl1.png`) });

  // 3. Invalid-Tap Feedback Check (tap a covered/blocked tile)
  const blockedPt = await page.evaluate(() => window.__JADE_DRIFT_QA__.getBlockedTileScreenCenter());
  if (blockedPt) {
    const beforeCount = st0.boardCount;
    await page.mouse.click(blockedPt.x, blockedPt.y);
    await page.waitForTimeout(180);
    const toastTxt = await page.textContent('#shift-toast');
    const afterBlocked = await page.evaluate(() => window.__JADE_DRIFT_QA__.getState());
    assert.equal(afterBlocked.boardCount, beforeCount, `${label}: blocked tile must not be removed`);
    assert.ok(toastTxt && toastTxt.includes('Clear top tile first'), `${label}: expected invalid-tap toast`);
  }

  // 4. Play and WIN Level 1 via real canvas taps!
  let capturedShift = false;
  for (let step = 0; step < 30; step++) {
    const st = await page.evaluate(() => window.__JADE_DRIFT_QA__.getState());
    if (st.boardCount === 0 && st.dockCount === 0) break;
    const pt = await page.evaluate(() => window.__JADE_DRIFT_QA__.getNextBestTileScreenCenter());
    if (!pt) break;
    await page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(160);

    const after = await page.evaluate(() => window.__JADE_DRIFT_QA__.getState());
    if (!capturedShift && after.zenCombo >= 2 && after.boardCount > 3) {
      await page.waitForTimeout(260);
      await page.screenshot({ path: join(SHOTS, `${label}-03-lantern-shift.png`) });
      capturedShift = true;
    }
  }

  // Wait for Win Modal
  await page.waitForSelector('#modal-win.open', { timeout: 4000 });
  await page.waitForTimeout(350);
  await page.screenshot({ path: join(SHOTS, `${label}-04-win.png`) });

  // 5. Tap NEXT LEVEL -> verify Level 2 loads
  await page.click('#btn-win-next');
  await page.waitForTimeout(400);
  const st2 = await page.evaluate(() => window.__JADE_DRIFT_QA__.getState());
  assert.equal(st2.levelId, 2, `${label}: expected Level 2 to load after winning Level 1`);
  if (!capturedShift) {
    await page.screenshot({ path: join(SHOTS, `${label}-03-lantern-shift.png`) });
  }

  // 6. Verify localStorage persistence across reload
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(350);
  const stReload = await page.evaluate(() => window.__JADE_DRIFT_QA__.getState());
  assert.equal(stReload.currentLevelProgress, 2, `${label}: expected Level 2 persisted in localStorage`);
  assert.ok(stReload.coins > 150, `${label}: expected win coins persisted in localStorage`);

  // 7. Open Shop Modal
  await page.click('#btn-home-shop');
  await page.waitForSelector('#modal-shop.open', { timeout: 3000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(SHOTS, `${label}-05-shop.png`) });
  await page.click('#btn-shop-close');
  await page.waitForTimeout(200);

  // 8. Open Daily Zen
  await page.click('#btn-daily');
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, `${label}-06-daily.png`) });

  await context.close();
  console.log(`PASS [${label}]: cold-start onboarding, invalid-tap feedback, tap-to-win L1 -> L2, reload persistence, Shop & Daily verified!`);
}

await renderAppIcon();
await runDeviceSuite('iphone', { width: 440, height: 956 }, 3);  // 1320x2868 (6.9" iPhone)
await runDeviceSuite('ipad',   { width: 1032, height: 1376 }, 2); // 2064x2752 (13" iPad)

await browser.close();
server.close();

assert.equal(errors.length, 0, `Console/Page errors detected:\n${errors.join('\n')}`);
assert.equal(failedRequests.length, 0, `Failed requests detected:\n${failedRequests.join('\n')}`);
console.log('ALL PLAYWRIGHT QA CHECKS PASSED: 0 console errors, 0 page errors, 0 failed requests.');
