const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { Builder, By, Key, until } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');
const edge = require('selenium-webdriver/edge');

const ROOT_DIR = path.resolve(__dirname, '..');
const { startServer } = require(path.join(ROOT_DIR, 'server'));
const { pool } = require(path.join(ROOT_DIR, 'config', 'db'));

const ARTIFACT_DIR = process.env.SELENIUM_ARTIFACT_DIR
  ? path.resolve(process.env.SELENIUM_ARTIFACT_DIR)
  : path.join(ROOT_DIR, 'tests', 'artifacts');

const SCREENSHOT_DIR = path.join(ARTIFACT_DIR, 'screenshots');

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

async function createDriver() {
  const chromeOpts = new chrome.Options();
  chromeOpts.addArguments(
    '--headless=new',
    '--window-size=1366,900',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage'
  );

  try {
    const driver = await new Builder()
      .forBrowser('chrome')
      .setChromeOptions(chromeOpts)
      .build();
    return { driver, browserName: 'Google Chrome (Headless)' };
  } catch (chromeErr) {
    const edgeOpts = new edge.Options();
    edgeOpts.addArguments('--headless=new', '--window-size=1366,900', '--disable-gpu');
    const driver = await new Builder()
      .forBrowser('MicrosoftEdge')
      .setEdgeOptions(edgeOpts)
      .build();
    return { driver, browserName: 'Microsoft Edge (Headless)' };
  }
}

async function saveScreenshot(driver, filename) {
  const data = await driver.takeScreenshot();
  const outPath = path.join(SCREENSHOT_DIR, filename);
  fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  return outPath;
}

async function scrollAndClick(driver, selectorOrEl) {
  const el =
    typeof selectorOrEl === 'string'
      ? await driver.findElement(By.css(selectorOrEl))
      : selectorOrEl;
  await driver.executeScript(
    'arguments[0].scrollIntoView({ behavior: "instant", block: "center" });',
    el
  );
  await driver.sleep(100);
  await el.click();
}

async function clearAndType(driver, selector, text) {
  const el = await driver.findElement(By.css(selector));
  await driver.executeScript(
    'arguments[0].scrollIntoView({ behavior: "instant", block: "center" });',
    el
  );
  await el.click();
  await el.sendKeys(Key.chord(Key.CONTROL, 'a'), Key.BACK_SPACE, text);
}

async function createSamplePng(filePath) {
  // Valid 120x80 uncompressed PNG generated directly with Node zlib so upload previews look realistic
  const zlib = require('zlib');
  const width = 120;
  const height = 80;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < width; x++) {
      const px = rowStart + 1 + x * 4;
      const isBand = y > 28 && y < 52;
      raw[px] = isBand ? 14 : 12;     // R
      raw[px + 1] = isBand ? 165 : 74; // G
      raw[px + 2] = isBand ? 233 : 110; // B
      raw[px + 3] = 255;               // A
    }
  }
  const idat = zlib.deflateSync(raw);

  function crc32(buf) {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      crc ^= buf[i];
      for (let j = 0; j < 8; j++) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(filePath, png);
}

(async () => {
  ensureDir(SCREENSHOT_DIR);

  const server = await startServer(0);
  const activePort = server.address().port;
  const baseUrl = `http://localhost:${activePort}`;
  const samplePngPath = path.join(ARTIFACT_DIR, 'sample-leak-evidence.png');
  await createSamplePng(samplePngPath);

  const testEmail = `selenium_${Date.now()}@aquaalert.org`;
  let createdUserId = null;
  const results = [];
  let driver = null;
  let browserName = 'Unknown';

  async function runTest(id, name, category, fn) {
    const started = Date.now();
    try {
      const detail = await fn();
      const durationMs = Date.now() - started;
      results.push({ id, name, category, status: 'PASS', durationMs, detail: detail || 'Verified' });
      console.log(`[PASS] ${id} - ${name} (${durationMs} ms)`);
    } catch (err) {
      const durationMs = Date.now() - started;
      results.push({ id, name, category, status: 'FAIL', durationMs, detail: err.message });
      console.error(`[FAIL] ${id} - ${name}: ${err.message}`);
      throw err;
    }
  }

  try {
    const drv = await createDriver();
    driver = drv.driver;
    browserName = drv.browserName;
    await driver.manage().setTimeouts({ implicit: 4000, pageLoad: 20000 });

    await runTest('ST-01', 'Home Page, Live Community Feed & Incident Map Load', 'UI / Functional', async () => {
      const t0 = Date.now();
      await driver.get(`${baseUrl}/`);
      await driver.wait(until.elementLocated(By.css('.hero-title')), 8000);
      const titleText = await driver.findElement(By.css('.hero-title')).getText();
      assert(titleText.includes('Locate Water Problems'), 'Hero title mismatch');

      await driver.wait(async () => {
        const totalTxt = await driver.findElement(By.id('publicTotal')).getText();
        return Number(totalTxt) >= 4;
      }, 8000);

      const categoryChips = await driver.findElements(By.css('.category-chip'));
      assert.strictEqual(categoryChips.length, 6, 'Expected 6 water issue category chips');

      const mapVisible = await driver.findElement(By.id('publicCommunityMap')).isDisplayed();
      assert(mapVisible, 'Community map not visible');
      const loadMs = Date.now() - t0;
      await saveScreenshot(driver, '01-home.png');
      return `Loaded hero, 6 category chips, Leaflet map, and live overview in ${loadMs} ms`;
    });

    await runTest('ST-02', 'Registration Password Boundary Validation (< 6 chars)', 'BVA / Validation', async () => {
      await driver.get(`${baseUrl}/register`);
      await driver.wait(until.elementLocated(By.id('registerForm')), 8000);

      await clearAndType(driver, '#name', 'Selenium Citizen');
      await clearAndType(driver, '#email', testEmail);
      await clearAndType(driver, '#password', '12345');
      await clearAndType(driver, '#confirmPassword', '12345');
      await scrollAndClick(driver, '#registerSubmitBtn');

      const alertEl = await driver.wait(until.elementLocated(By.css('.alert.alert-error')), 5000);
      const msg = await alertEl.getText();
      assert(msg.includes('at least 6 characters'), `Unexpected alert: ${msg}`);
      return `Rejected 5-char password with inline error: "${msg}"`;
    });

    await runTest('ST-03', 'Valid Citizen Registration & Redirect to Login', 'Functional', async () => {
      await clearAndType(driver, '#password', 'pass1234');
      await clearAndType(driver, '#confirmPassword', 'pass1234');
      await scrollAndClick(driver, '#registerSubmitBtn');

      await driver.wait(until.urlContains('/login'), 8000);
      const successAlert = await driver.wait(until.elementLocated(By.css('.alert.alert-success')), 5000);
      const msg = await successAlert.getText();
      assert(msg.toLowerCase().includes('account created'), `Unexpected success banner: ${msg}`);

      const [uRows] = await pool.query('SELECT user_id FROM users WHERE email = ? LIMIT 1', [testEmail]);
      createdUserId = uRows[0]?.user_id || null;
      assert(createdUserId, 'User record not persisted in database');
      return `Registered user_id=${createdUserId} and redirected to /login?registered=1`;
    });

    await runTest('ST-04', 'Login Rejection on Wrong Password', 'Equivalence Partitioning', async () => {
      await clearAndType(driver, '#email', testEmail);
      await clearAndType(driver, '#password', 'wrongpass');
      await scrollAndClick(driver, '#loginSubmitBtn');

      const errEl = await driver.wait(until.elementLocated(By.css('.alert.alert-error')), 5000);
      const msg = await errEl.getText();
      assert(msg.includes('Invalid email or password'), `Unexpected login error: ${msg}`);
      await saveScreenshot(driver, '02-login.png');
      return `Denied wrong credentials cleanly with alert: "${msg}"`;
    });

    await runTest('ST-05', 'Valid Citizen Login & Protected Dashboard Access', 'Functional', async () => {
      await clearAndType(driver, '#password', 'pass1234');
      await scrollAndClick(driver, '#loginSubmitBtn');

      await driver.wait(until.urlContains('/dashboard'), 8000);
      await driver.wait(until.elementLocated(By.id('welcomeUserName')), 5000);
      const welcomeName = await driver.findElement(By.id('welcomeUserName')).getText();
      assert.strictEqual(welcomeName, 'Selenium Citizen');

      const totalVal = await driver.findElement(By.id('statTotal')).getText();
      assert.strictEqual(totalVal, '0');
      return 'Authenticated session established; dashboard loaded for Selenium Citizen';
    });

    await runTest('ST-06', 'Report Form Location Boundary Validation (< 3 chars)', 'BVA / Validation', async () => {
      await driver.get(`${baseUrl}/report`);
      await driver.wait(until.elementLocated(By.id('reportForm')), 8000);

      await driver.findElement(By.css('#issue_type option[value="Pipeline Leakage"]')).click();
      await clearAndType(driver, '#location', 'AB');
      await clearAndType(driver, '#description', 'Water leak near intersection.');
      await scrollAndClick(driver, '#reportSubmitBtn');

      const errEl = await driver.wait(until.elementLocated(By.css('.alert.alert-error')), 5000);
      const msg = await errEl.getText();
      assert(msg.includes('at least 3 characters'), `Unexpected alert: ${msg}`);
      return `Rejected 2-char location with validation alert: "${msg}"`;
    });

    await runTest('ST-07', 'Locate Issue on Map, Upload Photo & Submit Complaint', 'Functional / Upload', async () => {
      await clearAndType(driver, '#location', 'Maple Avenue & 8th Cross, Ward 3');

      const highLabel = await driver.findElement(By.css('input[name="severity"][value="High"]')).findElement(By.xpath('..'));
      await scrollAndClick(driver, highLabel);

      // Scroll map into view and click inside Leaflet container to drop a pin
      const mapEl = await driver.findElement(By.id('reportMap'));
      await driver.executeScript('arguments[0].scrollIntoView({ behavior: "instant", block: "center" });', mapEl);
      await driver.wait(until.elementLocated(By.css('#reportMap.leaflet-container')), 5000, 'Leaflet container missing');
      await driver.sleep(250);
      await mapEl.click();

      await driver.wait(async () => {
        const coordsTxt = await driver.findElement(By.id('coordsDisplay')).getText();
        return coordsTxt.includes('Pinned Coordinates:');
      }, 5000, 'Pinned Coordinates text did not update after map click');

      await clearAndType(driver, '#description', 'Pressurized clean water pipe leaking continuously along curb.');

      await driver.findElement(By.id('photo')).sendKeys(samplePngPath);
      await driver.wait(until.elementLocated(By.id('photoPreviewImg')), 5000, 'Photo preview image did not appear');
      await saveScreenshot(driver, '03-report.png');

      await scrollAndClick(driver, '#reportSubmitBtn');
      await driver.wait(until.urlContains('/complaints'), 8000);
      return 'Submitted geo-pinned complaint with High severity and PNG photo; redirected to /complaints';
    });

    await runTest('ST-08', 'Search, Filter & View Toggle on Complaint Tracker', 'UI / Functional', async () => {
      await driver.wait(until.elementLocated(By.css('.complaint-card')), 8000);
      const countText = await driver.findElement(By.id('resultsCountLabel')).getText();
      assert.strictEqual(countText.toLowerCase(), '1 complaint');
      await saveScreenshot(driver, '04-complaints.png');

      await scrollAndClick(driver, '#viewTableBtn');
      await driver.wait(until.elementLocated(By.css('.data-table')), 4000);
      await scrollAndClick(driver, '#viewCardsBtn');
      await driver.wait(until.elementLocated(By.css('.complaint-card')), 4000);

      await driver.findElement(By.id('searchInput')).sendKeys('Maple');
      await driver.sleep(400);
      const filteredCards = await driver.findElements(By.css('.complaint-card'));
      assert.strictEqual(filteredCards.length, 1);
      return 'Verified Card/Table view toggle and search filtering for "Maple"';
    });

    await runTest('ST-09', '3-Stage Status Tracking & Resolution Note Updates', 'Functional / State Transition', async () => {
      await scrollAndClick(driver, '.complaint-card-footer a');
      await driver.wait(until.urlContains('/details/'), 8000);
      await driver.wait(until.elementLocated(By.id('statusUpdateForm')), 8000);

      // Pending -> In Progress
      await driver.findElement(By.css('#statusSelect option[value="In Progress"]')).click();
      await driver.findElement(By.id('resolutionNoteInput')).sendKeys('Crew dispatched to inspect valve.');
      await scrollAndClick(driver, '#updateStatusBtn');

      await driver.wait(async () => {
        const badgeText = await driver.findElement(By.id('detailStatusBadge')).getText();
        return badgeText.includes('In Progress');
      }, 6000);

      // In Progress -> Resolved
      await clearAndType(driver, '#resolutionNoteInput', 'Damaged pipe coupling replaced; normal water flow restored.');
      await driver.findElement(By.css('#statusSelect option[value="Resolved"]')).click();
      await scrollAndClick(driver, '#updateStatusBtn');

      await driver.wait(async () => {
        const badgeText = await driver.findElement(By.id('detailStatusBadge')).getText();
        return badgeText.includes('Resolved');
      }, 6000);

      const completedSteps = await driver.findElements(By.css('.step-node.completed'));
      assert.strictEqual(completedSteps.length, 3, 'All 3 stepper stages should be completed');
      await saveScreenshot(driver, '05-details-resolved.png');

      // Also visit dashboard to verify counts updated and capture dashboard screenshot
      await driver.get(`${baseUrl}/dashboard`);
      await driver.wait(async () => {
        const resolvedNum = await driver.findElement(By.id('statResolved')).getText();
        return resolvedNum === '1';
      }, 6000);
      await saveScreenshot(driver, '06-dashboard.png');
      return 'Transitioned Pending -> In Progress -> Resolved; verified 3 completed stepper stages and dashboard stats (Total=1, Resolved=1)';
    });

    await runTest('ST-10', 'Delete Complaint & Logout Session Guard', 'Functional / Security', async () => {
      await driver.get(`${baseUrl}/complaints`);
      await driver.wait(until.elementLocated(By.css('.complaint-card-footer a')), 6000);
      await scrollAndClick(driver, '.complaint-card-footer a');
      await driver.wait(until.elementLocated(By.id('deleteComplaintBtn')), 6000);

      await scrollAndClick(driver, '#deleteComplaintBtn');
      await driver.wait(until.elementLocated(By.css('.alert-info')), 4000);
      await scrollAndClick(driver, '#deleteComplaintBtn');
      await driver.wait(until.urlContains('/complaints'), 8000);

      await scrollAndClick(driver, '#logoutBtn');
      await driver.wait(until.urlContains('/login'), 8000);

      // Verify protected route redirects unauthenticated visitor back to /login
      await driver.get(`${baseUrl}/dashboard`);
      await driver.wait(until.urlContains('/login'), 6000);
      return 'Deleted test complaint cleanly, logged out, and verified protected route redirects to /login';
    });

    const summary = {
      executedAt: new Date().toISOString(),
      browser: browserName,
      baseUrl,
      totalTests: results.length,
      passed: results.filter((r) => r.status === 'PASS').length,
      failed: results.filter((r) => r.status === 'FAIL').length,
      totalDurationMs: results.reduce((sum, r) => sum + r.durationMs, 0),
      results,
      screenshots: fs.readdirSync(SCREENSHOT_DIR).map((f) => path.join(SCREENSHOT_DIR, f)),
    };

    fs.writeFileSync(
      path.join(ARTIFACT_DIR, 'selenium_results.json'),
      JSON.stringify(summary, null, 2)
    );
    console.log(`\nSELENIUM_SUITE_COMPLETE: ${summary.passed}/${summary.totalTests} PASSED in ${summary.totalDurationMs} ms`);
  } finally {
    if (driver) {
      await driver.quit().catch(() => {});
    }
    if (createdUserId) {
      await pool.query('DELETE FROM users WHERE user_id = ?', [createdUserId]).catch(() => {});
    }
    try {
      if (fs.existsSync(samplePngPath)) fs.unlinkSync(samplePngPath);
    } catch {}
    server.close();
  }
})();
