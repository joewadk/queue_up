// Run with node --test backend/tests/offline.test.cjs and Playwright Chromium.
const assert = require("node:assert/strict");
const test = require("node:test");
const http = require("node:http");
const {readFileSync, readdirSync} = require("node:fs");
const {join} = require("node:path");
const {chromium} = require("playwright");

const root = join(__dirname, "../internal/http/static");
const files = new Map(readdirSync(root).map(name => ["/app/" + name, readFileSync(join(root, name))]));
const types = {
  wasm: "application/wasm", mjs: "text/javascript", js: "text/javascript", html: "text/html", css: "text/css", webmanifest: "application/manifest+json",
  json: "application/json", svg: "image/svg+xml", webp: "image/webp"
};

test("a fresh tab can resume practice and use the whole pack with the network blocked", async t => {
  const server = http.createServer((req, res) => {
    const path = new URL(req.url, "http://localhost").pathname;
    const key = path === "/app/" ? "/app/index.html" : path;
    if (!files.has(key)) return res.writeHead(404).end();
    res.setHeader("Content-Type", types[key.split(".").at(-1)] || "application/octet-stream");
    res.end(files.get(key));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port + "/app/";
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
  t.after(() => browser.close());
  const context = await browser.newContext({viewport:{width:375,height:812}, isMobile:true, hasTouch:true});
  context.setDefaultTimeout(5000);
  const first = await context.newPage();
  await first.goto(url + "?story=platform");
  await first.waitForSelector("#offlineStatus.ready");
  await first.locator("#choices button").nth(2).click();
  await first.click("#write");
  await first.fill("#notes", "Keep C");
  const streak = await first.evaluate(() => {
    const realToday = today;
    const labels = [];
    for (const [date, earned] of [["2026-12-31",true],["2026-12-31",true],["2027-01-01",true],["2027-01-02",false],["2027-01-03",false]]) {
      today = () => date;
      updateStreak(earned);
      labels.push(document.querySelector("#streakLabel").textContent.split(" ")[0]);
    }
    today = realToday;
    return labels;
  });
  assert.deepEqual(streak,["1-day","1-day","2-day","2-day","Start"]);
  await first.close();
  await context.setOffline(true);

  const page = await context.newPage();
  await page.goto(url);
  await page.waitForSelector("#offlineStatus.ready");
  await assert.rejects(page.evaluate(() => fetch("/uncached")), /Failed to fetch/);
  assert.equal(await page.inputValue("#notes"), "Keep C");
  assert.equal(await page.locator("#choices [aria-pressed=true]").innerText(), "C");
  await page.click("#check");
  await page.waitForSelector("#feedback.incorrect");
  await page.locator("#choices button").nth(2).click();

  const pack = JSON.parse(files.get("/app/stories.json"));
  for (const story of pack) {
    await page.goto(url + "?story=" + story.id);
    await page.waitForSelector("#title");
    assert.equal(await page.innerText("#title"), story.title);
    for (const step of [story.solve, story.explain, story.stretch]) {
      if (step.unit) await page.fill("#number", String(step.answer));
      else for (const index of [].concat(step.answer)) await page.locator("#choices button").nth(index).click();
      await page.click("#check");
      await page.waitForSelector("#feedback:not(.incorrect)");
      if (step !== story.stretch) await page.click("#check");
    }
    assert.equal(await page.innerText("#result"), "All three steps complete");
  }

  const sessions = JSON.parse(files.get("/app/interviews.json"));
  await page.click("#browse");
  await page.fill("#search","Two Sum");
  await page.selectOption("#topic","ARRAY_HASHING");
  assert.equal(await page.locator("#library button").count(),2);
  await page.selectOption("#level","Hard");
  assert.equal(await page.locator("#library button").count(),0);
  await page.click("#clearFilters");
  await page.click("#more");
  assert.equal(await page.locator("#library button").count(),48);
  await page.fill("#search","Pair multiplicity");
  await page.click("#library button");
  assert.equal(await page.innerText("#variant"),"Pair multiplicity");
  await page.fill("#idea","Keep counts of earlier prices.");
  await page.click("#browse");
  await page.fill("#search","Disjoint pairs");
  await page.click("#library button");
  assert.equal(await page.inputValue("#idea"),"");
  await page.goto(url+"?story=nc-3-a");
  await page.waitForSelector("#idea");
  assert.equal(await page.inputValue("#idea"),"Keep counts of earlier prices.");

  await page.click("#companion");
  assert.equal(await page.innerText("#variant"),"Disjoint pairs");
  assert.equal(await page.inputValue("#idea"),"");

  // Run the actual offline worker against every solution and every faulty variant.
  const failures = await page.evaluate(async sessions => {
    const errors = [];
    async function run(item,code) {
      const worker = new Worker("/app/runner.js",{type:"module"});
      return new Promise(resolve => {
        const finish = data => {
          clearTimeout(timer);
          worker.terminate();
          resolve(data);
        };
        const timer = setTimeout(() => finish({error:"timeout"}),5000);
        worker.onerror = e => finish({error:e.message});
        worker.onmessage = e => finish(e.data);
        worker.postMessage({code,tests:item.tests,selected:item.caseIndex});
      });
    }
    async function validate() {
      while (sessions.length) {
        const item = sessions.shift();
        for (const field of ["solution","bug"]) {
          const data = await run(item,item[field]);
          const failed = data.results?.find(r => !r.pass);
          if (data.error || !data.traces?.length ||
              (field==="solution" ? failed : data.results[item.caseIndex].pass)) {
            errors.push([item.id,field,data.error || failed?.actual || "check selected case and trace"]);
          }
        }
      }
    }
    await Promise.all([validate(),validate(),validate()]);
    return errors;
  },sessions);
  assert.deepEqual(failures,[]);
  for (const item of sessions.filter(item => item.variant === "Original" || ["nc-3-a","nc-3-b"].includes(item.id))) {
    await page.goto(url + "?story=" + item.id);
    await page.waitForSelector("#modes");
    await page.fill("#idea","Test invariant");
    await page.click("#probe");
    await page.fill("#defense","Always check the previous state.");
    await page.click("#implement");
    await page.fill("#python",item.solution);
    await page.reload();
    await page.waitForSelector("#python");
    assert.equal(await page.inputValue("#python"), item.solution);
    assert.equal(await page.inputValue("#idea"), "Test invariant");
    await page.click("#run");
    await page.waitForSelector("#run:enabled",{timeout:7000});
    assert.ok((await page.innerText("#verdict")).startsWith(item.tests.length+" of "+item.tests.length), item.id + ": " + await page.innerText("#verdict") + await page.textContent("#testResults"));
    await page.click("#advance");
    await page.click("#trace");
    await page.waitForSelector("#traceLines .active");
    assert.match(await page.innerText("#counter"), /Step 1 of/);
    await page.click("#nextLine");
    await page.click("#prevLine");
    await page.click("#dismiss");
    assert.ok(!(await page.innerText("#verdict")).startsWith(item.tests.length+" of "+item.tests.length));
    await page.fill("#python",item.solution);
    await page.click("#run");
    await page.waitForSelector("#advance");
    await page.click("#modes button:nth-child(2)");
    assert.equal(await page.inputValue("#python"),item.solution);
  }
  await page.fill("#python","def solve(*args):\n    while True: pass");
  await page.click("#run");
  await page.getByText(/Stopped after/).waitFor({timeout:7500});

  // Simulate partial cache eviction, then notify the page that connectivity returned.
  await page.evaluate(async () => {
    const key = (await caches.keys()).find(name => name.startsWith("queue-up-pwa-"));
    await (await caches.open(key)).delete("/app/icon.svg");
  });
  await page.reload();
  await page.getByText("Download incomplete").waitFor();
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.waitForSelector("#offlineStatus.ready");
});
