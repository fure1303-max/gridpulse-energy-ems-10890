#!/usr/bin/env node
/**
 * verify_ems.mjs — Automated 28/28 Rubric Verifier & Visual Evidence Collector for GridPulse EMS (#10890).
 * Serves 03_reference/dist over an ephemeral local HTTP server and drives headless Chromium via Playwright.
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(REPO_ROOT, '03_reference', 'dist');
const EVIDENCE_DIR = path.join(REPO_ROOT, 'evidence');
const TELEMETRY_PATH = path.join(REPO_ROOT, '02_inputs', 'telemetry_4320.json');

fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

function loadPlaywright() {
  const candidates = [
    path.join(REPO_ROOT, '04_rubric', 'package.json'),
    path.join(REPO_ROOT, '03_reference', 'package.json'),
    path.join(REPO_ROOT, 'package.json'),
  ];
  if (process.env.PLAYWRIGHT_MODULE_PATH) {
    const custom = path.resolve(process.env.PLAYWRIGHT_MODULE_PATH);
    candidates.push(path.join(custom, 'package.json'));
  }
  for (const pkg of candidates) {
    if (fs.existsSync(pkg)) {
      try {
        const req = createRequire(pkg);
        return req('playwright');
      } catch {
        // continue
      }
    }
  }
  const req = createRequire(import.meta.url);
  return req('playwright');
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
};

function startStaticServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
      let filePath = path.join(rootDir, safePath === '/' || safePath === '\\' ? 'index.html' : safePath);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(rootDir, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

function parseRgb(str) {
  const m = (str || '').match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (!m) return [0, 0, 0];
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function relLuminance([r, g, b]) {
  const s = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2];
}

function contrastRatio(rgb1, rgb2) {
  const l1 = relLuminance(rgb1);
  const l2 = relLuminance(rgb2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const results = [];
function record(id, passed, detail) {
  results.push({ id, passed: Boolean(passed), detail });
  console.log(`[${passed ? 'PASS' : 'FAIL'}] ${id}: ${detail}`);
}

async function setRangeValue(page, selector, val) {
  await page.locator(selector).evaluate((el, v) => {
    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    nativeSetter.call(el, String(v));
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }, val);
}

async function main() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    console.error(`Build artifact not found at ${DIST_DIR}. Run "npm --prefix 03_reference run build" first.`);
    process.exit(1);
  }

  const dataset = JSON.parse(fs.readFileSync(TELEMETRY_PATH, 'utf-8'));
  const gt = dataset.ground_truth_summary;

  const { chromium } = loadPlaywright();
  const { server, url } = await startStaticServer(DIST_DIR);
  const browser = await chromium.launch({ headless: true });

  const consoleErrors = [];
  const pageErrors = [];
  const httpErrors = [];
  const externalRequests = [];

  try {
    // 1. Desktop 1440x900
    const desktopCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
    });
    const page = await desktopCtx.newPage();
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    page.on('response', (res) => {
      if (res.status() >= 400) httpErrors.push(`${res.status()} ${res.url()}`);
    });
    page.on('request', (req) => {
      const u = req.url();
      if (!u.startsWith('http://127.0.0.1') && !u.startsWith('blob:') && !u.startsWith('data:')) {
        externalRequests.push(u);
      }
    });

    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="ems-dashboard"]');

    // Q-01: 4,320 records
    const matchedInit = Number(await page.getAttribute('[data-testid="slice-counter"]', 'data-matched-count'));
    record('Q-01', matchedInit === 4320, `matchedCount=${matchedInit}`);

    // Q-02 & Q-03: Ground truth accuracy & 0-cent error
    const rawLoad = Number(await page.getAttribute('[data-testid="kpi-total-load"]', 'data-raw-kwh'));
    const rawSelfRate = Number(await page.getAttribute('[data-testid="kpi-pv-gen"]', 'data-raw-self-rate'));
    const rawCarbon = Number(await page.getAttribute('[data-testid="kpi-carbon"]', 'data-raw-kg'));
    const rawCostCents = Number(await page.getAttribute('[data-testid="kpi-tou-cost"]', 'data-raw-cents'));

    const errLoad = Math.abs(rawLoad - gt.total_load_kwh);
    const errRate = Math.abs(rawSelfRate - gt.pv_self_consumption_rate_pct);
    const errCarbon = Math.abs(rawCarbon - gt.total_carbon_kg);
    record(
      'Q-02',
      errLoad <= 0.01 && errRate <= 0.01 && errCarbon <= 0.01,
      `errLoad=${errLoad.toFixed(4)}, errSelfRate=${errRate.toFixed(4)}, errCarbon=${errCarbon.toFixed(4)}`,
    );
    record(
      'Q-03',
      rawCostCents === gt.total_cost_cents,
      `uiCents=${rawCostCents}, gtCents=${gt.total_cost_cents} (diff=${rawCostCents - gt.total_cost_cents})`,
    );

    // Q-04: Energy conservation in Sankey
    const sankeyDiff = Number(await page.getAttribute('[data-testid="sankey-conservation-badge"]', 'data-diff'));
    const sankeyIn = Number(await page.getAttribute('[data-testid="sankey-conservation-badge"]', 'data-inflow'));
    const sankeyOut = Number(await page.getAttribute('[data-testid="sankey-conservation-badge"]', 'data-outflow'));
    record('Q-04', sankeyDiff <= 0.01 && sankeyIn > 0, `inflow=${sankeyIn}, outflow=${sankeyOut}, diff=${sankeyDiff}`);

    // V-01 & V-03: Dark theme & WCAG contrast >= 4.5:1
    const styleCheck = await page.evaluate(() => {
      const bodyCs = getComputedStyle(document.body);
      const panel = document.querySelector('.panel');
      const panelCs = getComputedStyle(panel);
      const btn = document.querySelector('.btn-export');
      const btnCs = getComputedStyle(btn);
      return {
        bodyBg: bodyCs.backgroundColor,
        bodyFg: bodyCs.color,
        panelBg: panelCs.backgroundColor,
        panelBorder: panelCs.borderTopColor,
        btnBg: btnCs.backgroundColor,
        btnFg: btnCs.color,
      };
    });
    const bgLum = relLuminance(parseRgb(styleCheck.bodyBg));
    const bodyContrast = contrastRatio(parseRgb(styleCheck.bodyFg), parseRgb(styleCheck.bodyBg));
    const btnContrast = contrastRatio(parseRgb(styleCheck.btnFg), parseRgb(styleCheck.btnBg));
    record('V-01', bgLum < 0.08 && styleCheck.panelBg !== styleCheck.bodyBg, `bodyBg=${styleCheck.bodyBg} (lum=${bgLum.toFixed(4)}), panelBg=${styleCheck.panelBg}`);
    record('V-03', bodyContrast >= 4.5 && btnContrast >= 4.5, `bodyContrast=${bodyContrast.toFixed(2)}:1, exportBtnContrast=${btnContrast.toFixed(2)}:1`);

    // V-04: 5 KPI cards + 4 visualizations + simulator visible with non-zero box
    const moduleBoxes = await page.evaluate(() => {
      const ids = [
        'kpi-total-load', 'kpi-pv-gen', 'kpi-grid-import', 'kpi-tou-cost', 'kpi-carbon',
        'trend-panel', 'sankey-panel', 'heatmap-panel', 'anomaly-panel', 'storage-simulator',
      ];
      return ids.map((id) => {
        const el = document.querySelector(`[data-testid="${id}"]`);
        const r = el ? el.getBoundingClientRect() : { width: 0, height: 0 };
        return { id, w: Math.round(r.width), h: Math.round(r.height) };
      });
    });
    const allModulesOk = moduleBoxes.every((b) => b.w > 80 && b.h > 40);
    record('V-04', allModulesOk, `checked=${moduleBoxes.length}, minW=${Math.min(...moduleBoxes.map((b) => b.w))}, minH=${Math.min(...moduleBoxes.map((b) => b.h))}`);

    // V-05: SVG text nodes inside their parent SVG bounding boxes
    const svgTextClip = await page.evaluate(() => {
      const clipped = [];
      for (const id of ['trend-svg', 'sankey-svg']) {
        const svg = document.querySelector(`[data-testid="${id}"]`);
        const sr = svg.getBoundingClientRect();
        for (const t of svg.querySelectorAll('text')) {
          const tr = t.getBoundingClientRect();
          if (tr.width === 0 && tr.height === 0) continue;
          if (tr.left < sr.left - 2 || tr.right > sr.right + 2 || tr.top < sr.top - 2 || tr.bottom > sr.bottom + 2) {
            clipped.push({ id, text: t.textContent?.trim(), tr: { l: Math.round(tr.left), r: Math.round(tr.right) }, sr: { l: Math.round(sr.left), r: Math.round(sr.right) } });
          }
        }
      }
      return clipped;
    });
    record('V-05', svgTextClip.length === 0, `clippedSvgTexts=${svgTextClip.length}${svgTextClip.length ? ' ' + JSON.stringify(svgTextClip.slice(0, 3)) : ''}`);

    // V-06: 144 heatmap cells + legend
    const hmCellCount = await page.locator('[data-testid^="heatmap-cell-"]').count();
    const hmLegendVis = await page.locator('[data-testid="heatmap-legend"]').isVisible();
    record('V-06', hmCellCount === 144 && hmLegendVis, `heatmapCells=${hmCellCount}, legendVisible=${hmLegendVis}`);

    // V-07: Sankey 3 sources, 8 sinks, ribbons > 0
    const sankeyCounts = await page.evaluate(() => {
      const svg = document.querySelector('[data-testid="sankey-svg"]');
      const src = svg.querySelectorAll('[data-testid^="sankey-node-src_"]').length;
      const sink = svg.querySelectorAll('[data-testid^="sankey-node-sink_"]').length;
      const paths = svg.querySelectorAll('path').length;
      return { src, sink, paths };
    });
    record('V-07', sankeyCounts.src === 3 && sankeyCounts.sink === 8 && sankeyCounts.paths >= 12, `sources=${sankeyCounts.src}, sinks=${sankeyCounts.sink}, ribbons=${sankeyCounts.paths}`);

    // V-08: Severity badges visually distinct
    const badgeColors = await page.evaluate(() => {
      const crit = document.querySelector('.badge-critical');
      const warn = document.querySelector('.badge-warning');
      return {
        critColor: crit ? getComputedStyle(crit).color : '',
        warnColor: warn ? getComputedStyle(warn).color : '',
      };
    });
    record('V-08', Boolean(badgeColors.critColor && badgeColors.warnColor && badgeColors.critColor !== badgeColors.warnColor), `critical=${badgeColors.critColor}, warning=${badgeColors.warnColor}`);

    // Desktop overflow & KPI column count (part of V-02, V-09)
    const desktopGeom = await page.evaluate(() => {
      const kpis = Array.from(document.querySelectorAll('.kpi-card')).map((el) => el.getBoundingClientRect());
      const top0 = kpis[0]?.top ?? 0;
      const kpiCols = kpis.filter((r) => Math.abs(r.top - top0) < 6).length;
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        kpiCols,
      };
    });

    // Screenshot 1: Full Desktop Overview (fullPage so all 4 rows + Round 2 simulator are crisp and visible!)
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '01_desktop_overview.png'), fullPage: true });

    // Q-05 & F-01: Time range 7d / 14d / 30d + latency < 120ms
    const tStart = await page.evaluate(() => performance.now());
    await page.click('[data-testid="range-7d"]');
    await page.waitForFunction(() => document.querySelector('[data-testid="slice-counter"]')?.getAttribute('data-matched-count') === '1008');
    const latency7d = (await page.evaluate(() => performance.now())) - tStart;
    const load7d = Number(await page.getAttribute('[data-testid="kpi-total-load"]', 'data-raw-kwh'));

    await page.click('[data-testid="range-14d"]');
    await page.waitForFunction(() => document.querySelector('[data-testid="slice-counter"]')?.getAttribute('data-matched-count') === '2016');
    const load14d = Number(await page.getAttribute('[data-testid="kpi-total-load"]', 'data-raw-kwh'));

    await page.click('[data-testid="range-30d"]');
    await page.waitForFunction(() => document.querySelector('[data-testid="slice-counter"]')?.getAttribute('data-matched-count') === '4320');
    record('F-01', load7d > 0 && load14d > load7d && rawLoad > load14d, `load7d=${load7d}, load14d=${load14d}, load30d=${rawLoad}`);
    record('Q-05', latency7d < 120, `crossFilterLatencyMs=${latency7d.toFixed(2)}ms (<120ms)`);

    // F-02: Building select + Heatmap row & cell click
    await page.selectOption('[data-testid="building-select"]', 'B2');
    const b2Count = Number(await page.getAttribute('[data-testid="slice-counter"]', 'data-matched-count'));
    await page.click('[data-testid="heatmap-row-B1"]');
    const b1Count = Number(await page.getAttribute('[data-testid="slice-counter"]', 'data-matched-count'));
    await page.click('[data-testid="heatmap-cell-B1-10"]');
    const b1h10Count = Number(await page.getAttribute('[data-testid="slice-counter"]', 'data-matched-count'));
    record('F-02', b2Count === 720 && b1Count === 720 && b1h10Count === 30, `B2=${b2Count}, rowB1=${b1Count}, cellB1-10=${b1h10Count}`);

    // F-04: Reset filters
    await page.click('[data-testid="reset-filters-btn"]');
    const afterReset = Number(await page.getAttribute('[data-testid="slice-counter"]', 'data-matched-count'));
    record('F-04', afterReset === 4320, `afterResetCount=${afterReset}`);

    // F-03: Tariff period filter (peak = 1260, valley = 1440)
    await page.click('[data-testid="tariff-peak"]');
    const peakCount = Number(await page.getAttribute('[data-testid="slice-counter"]', 'data-matched-count'));
    const peakCost = Number(await page.getAttribute('[data-testid="kpi-tou-cost"]', 'data-raw-cents'));
    await page.click('[data-testid="tariff-valley"]');
    const valleyCount = Number(await page.getAttribute('[data-testid="slice-counter"]', 'data-matched-count'));
    const valleyCost = Number(await page.getAttribute('[data-testid="kpi-tou-cost"]', 'data-raw-cents'));
    await page.click('[data-testid="reset-filters-btn"]');
    record('F-03', peakCount === 1260 && valleyCount === 1440 && peakCost > valleyCost, `peak=${peakCount} (${peakCost}c), valley=${valleyCount} (${valleyCost}c)`);

    // F-05: Trend daily/hourly toggle & hover tooltip
    await page.click('[data-testid="granularity-hourly"]');
    const hourlyPts = await page.locator('[data-testid^="trend-point-H"]').count();
    await page.hover('[data-testid="trend-point-H10"]');
    const tooltipText = (await page.textContent('[data-testid="trend-tooltip"]')) || '';
    await page.click('[data-testid="granularity-daily"]');
    record('F-05', hourlyPts === 24 && tooltipText.includes('10:00'), `hourlyPts=${hourlyPts}, tooltip="${tooltipText.slice(0, 60)}"`);

    // F-06: Sankey node click cross-filter
    await page.click('[data-testid="sankey-node-sink_B4"]');
    const sankeyB4Count = Number(await page.getAttribute('[data-testid="slice-counter"]', 'data-matched-count'));
    await page.click('[data-testid="sankey-node-src_pv"]');
    const sankeyPvCount = Number(await page.getAttribute('[data-testid="slice-counter"]', 'data-matched-count'));
    await page.click('[data-testid="reset-filters-btn"]');
    record('F-06', sankeyB4Count === 720 && sankeyPvCount > 0 && sankeyPvCount < 720, `sinkB4=${sankeyB4Count}, sinkB4+srcPV=${sankeyPvCount}`);

    // F-07 & F-08: Anomaly severity filter, drill-down locate, ack persistence
    await page.click('[data-testid="severity-critical"]');
    const critListCount = await page.locator('[data-testid^="anomaly-item-"]').count();
    const firstAnomalyId = await page.locator('[data-testid^="anomaly-item-"]').first().getAttribute('data-testid');
    const targetId = firstAnomalyId.replace('anomaly-item-', '');
    await page.click(`[data-testid="anomaly-ack-${targetId}"]`);
    const ackedBefore = await page.getAttribute(`[data-testid="anomaly-item-${targetId}"]`, 'data-acked');
    await page.click(`[data-testid="anomaly-locate-${targetId}"]`);
    await page.waitForTimeout(120);
    const locatedSlice = Number(await page.getAttribute('[data-testid="slice-counter"]', 'data-matched-count'));
    const detailText = (await page.textContent('[data-testid="anomaly-detail-card"]')) || '';

    // Screenshot 2: Cross-filtered + Anomaly drilldown & acknowledged state
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '02_crossfilter_anomaly.png'), fullPage: false });

    record(
      'F-07',
      critListCount === gt.critical_anomaly_count && locatedSlice === 24 && detailText.includes('归因分析'),
      `criticalCount=${critListCount}, locatedDayBuildingSlice=${locatedSlice}, detailVisible=true`,
    );

    // Reload to verify F-08 localStorage persistence
    await page.reload({ waitUntil: 'networkidle' });
    const ackedAfterReload = await page.getAttribute(`[data-testid="anomaly-item-${targetId}"]`, 'data-acked');
    record('F-08', ackedBefore === 'true' && ackedAfterReload === 'true', `target=${targetId}, beforeReload=${ackedBefore}, afterReload=${ackedAfterReload}`);

    // F-09 & Q-06: Round 2 Storage Simulator monotonicity & live recalculation
    await page.locator('[data-testid="storage-simulator"]').scrollIntoViewIfNeeded();
    await setRangeValue(page, '[data-testid="slider-power"]', 300);
    await setRangeValue(page, '[data-testid="slider-efficiency"]', 90);

    await setRangeValue(page, '[data-testid="slider-capacity"]', 200);
    const sav200 = Number(await page.getAttribute('[data-testid="sim-30d-savings"]', 'data-raw-cents'));
    await setRangeValue(page, '[data-testid="slider-capacity"]', 600);
    const sav600 = Number(await page.getAttribute('[data-testid="sim-30d-savings"]', 'data-raw-cents'));
    await setRangeValue(page, '[data-testid="slider-capacity"]', 1200);
    const sav1200 = Number(await page.getAttribute('[data-testid="sim-30d-savings"]', 'data-raw-cents'));
    const before1200 = Number(await page.getAttribute('[data-testid="sim-before-cost"]', 'data-raw-cents'));
    const after1200 = Number(await page.getAttribute('[data-testid="sim-after-cost"]', 'data-raw-cents'));
    const payback1200 = (await page.textContent('[data-testid="sim-payback-years"]')) || '';

    // Screenshot 3: Round 2 Storage Simulator tuned to 1200 kWh / 300 kW / 90%
    await page.screenshot({ path: path.join(EVIDENCE_DIR, '03_storage_simulator.png'), fullPage: false });

    record('F-09', sav1200 > sav600 && sav600 > sav200 && payback1200.includes('年'), `sav200=${sav200}c -> sav600=${sav600}c -> sav1200=${sav1200}c, payback=${payback1200}`);
    record(
      'Q-06',
      sav200 <= sav600 && sav600 <= sav1200 && before1200 - sav1200 === after1200,
      `monotonic=true (${sav200}<=${sav600}<=${sav1200}), exactFormula=${before1200}-${sav1200}===${after1200}`,
    );

    // F-10 & Q-09: Round 2 CSV Export (both filtered 7d+B1=168 rows and full 4320 rows)
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.click('[data-testid="range-7d"]');
    await page.selectOption('[data-testid="building-select"]', 'B1');
    const previewFiltered = Number(await page.getAttribute('[data-testid="export-csv-btn"]', 'data-export-rows'));
    const [dlFiltered] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-testid="export-csv-btn"]'),
    ]);
    const filteredCsvPath = await dlFiltered.path();
    const filteredCsvRaw = fs.readFileSync(filteredCsvPath, 'utf-8');
    const filteredDataRows = filteredCsvRaw.replace(/^\uFEFF/, '').trim().split(/\r?\n/).length - 1;
    const hasBom = filteredCsvRaw.startsWith('\uFEFF');

    await page.click('[data-testid="reset-filters-btn"]');
    const [dlFull] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-testid="export-csv-btn"]'),
    ]);
    const fullCsvPath = await dlFull.path();
    const fullCsvRaw = fs.readFileSync(fullCsvPath, 'utf-8');
    const fullDataRows = fullCsvRaw.replace(/^\uFEFF/, '').trim().split(/\r?\n/).length - 1;

    record('F-10', hasBom && dlFiltered.suggestedFilename().endsWith('.csv') && filteredDataRows > 0, `file=${dlFiltered.suggestedFilename()}, bom=${hasBom}, rows=${filteredDataRows}`);
    record('Q-09', previewFiltered === 168 && filteredDataRows === 168 && fullDataRows === 4320, `filtered=${filteredDataRows}/168, full=${fullDataRows}/4320`);

    // Q-08: Zero broken images & zero external network requests
    const brokenImgs = await page.evaluate(() =>
      Array.from(document.querySelectorAll('img')).filter((im) => !im.complete || im.naturalWidth === 0).length,
    );
    const svgCount = await page.locator('svg').count();
    record('Q-08', brokenImgs === 0 && svgCount >= 4 && externalRequests.length === 0, `brokenImgs=${brokenImgs}, svgs=${svgCount}, externalReqs=${externalRequests.length}`);

    await desktopCtx.close();

    // 2. Mobile 390x844
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mPage = await mobileCtx.newPage();
    mPage.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(`[mobile] ${m.text()}`);
    });
    mPage.on('pageerror', (e) => pageErrors.push(`[mobile] ${String(e)}`));
    mPage.on('response', (res) => {
      if (res.status() >= 400) httpErrors.push(`[mobile] ${res.status()} ${res.url()}`);
    });

    await mPage.goto(url, { waitUntil: 'networkidle' });
    await mPage.waitForSelector('[data-testid="ems-dashboard"]');

    const mobileGeom = await mPage.evaluate(() => {
      const kpis = Array.from(document.querySelectorAll('.kpi-card')).map((el) => el.getBoundingClientRect());
      const top0 = kpis[0]?.top ?? 0;
      const kpiCols = kpis.filter((r) => Math.abs(r.top - top0) < 6).length;
      let overlaps = 0;
      for (let i = 0; i < kpis.length; i++) {
        for (let j = i + 1; j < kpis.length; j++) {
          const a = kpis[i], b = kpis[j];
          const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
          const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
          if (x > 1 && y > 1) overlaps++;
        }
      }
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        kpiCols,
        overlaps,
      };
    });

    // V-02 & V-09
    record(
      'V-02',
      desktopGeom.scrollWidth <= desktopGeom.innerWidth && mobileGeom.scrollWidth <= mobileGeom.innerWidth,
      `desktop=${desktopGeom.scrollWidth}/${desktopGeom.innerWidth}, mobile=${mobileGeom.scrollWidth}/${mobileGeom.innerWidth}`,
    );
    record(
      'V-09',
      desktopGeom.kpiCols === 5 && mobileGeom.kpiCols === 2 && mobileGeom.overlaps === 0,
      `desktopKpiCols=${desktopGeom.kpiCols}, mobileKpiCols=${mobileGeom.kpiCols}, mobileOverlaps=${mobileGeom.overlaps}`,
    );

    // Screenshot 4: Mobile Dashboard (fullPage or top-to-bottom clear capture; use fullPage=false first or fullPage=true — let's use fullPage=false for clean 390x844 mobile viewport or fullPage=true? 390x844 viewport screenshot clearly shows mobile layout; wait: let's check height!)
    await mPage.screenshot({ path: path.join(EVIDENCE_DIR, '04_mobile_dashboard.png'), fullPage: false });
    await mobileCtx.close();

    // Q-07: Zero runtime & HTTP errors
    record(
      'Q-07',
      consoleErrors.length === 0 && pageErrors.length === 0 && httpErrors.length === 0,
      `consoleErrors=${consoleErrors.length}, pageErrors=${pageErrors.length}, httpErrors=${httpErrors.length}`,
    );

    // Sort results canonically V -> F -> Q
    const orderRank = (id) => ({ V: 0, F: 1, Q: 2 }[id[0]] * 100 + Number(id.slice(2)));
    results.sort((a, b) => orderRank(a.id) - orderRank(b.id));

    const summary = {
      timestamp: new Date().toISOString(),
      order_id: 10890,
      order_code: '#02096',
      checked_count: results.length,
      passed_count: results.filter((r) => r.passed).length,
      failed_count: results.filter((r) => !r.passed).length,
      console_errors: consoleErrors,
      page_errors: pageErrors,
      http_errors: httpErrors,
      external_requests: externalRequests,
      results,
    };
    fs.writeFileSync(
      path.join(EVIDENCE_DIR, 'playwright_rubric_report.json'),
      JSON.stringify(summary, null, 2) + '\n',
      'utf-8',
    );
    console.log(`\nPlaywright Rubric Summary: ${summary.passed_count}/${summary.checked_count} PASSED`);
    if (summary.failed_count > 0) process.exitCode = 1;
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
