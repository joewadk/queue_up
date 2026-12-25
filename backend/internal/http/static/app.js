const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const storage = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); practiceSync.changed(key); return true; } catch { return false; } }
};
const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const state = {
  userId: practiceSync.hosted ? "" : params.get("user_id") || storage.get("queueUpUserId") || "",
  username: storage.get("queueUpUsername") || "",
};

const els = {
  signinPanel: document.querySelector("#signinPanel"),
  signinForm: document.querySelector("#signinForm"),
  usernameInput: document.querySelector("#usernameInput"),
  queuePanel: document.querySelector("#queuePanel"),
  queueDate: document.querySelector("#queueDate"),
  queueSummary: document.querySelector("#queueSummary"),
  queueList: document.querySelector("#queueList"),
  historyList: document.querySelector("#historyList"),
  historyPanel: document.querySelector("#historyPanel"),
  statusText: document.querySelector("#statusText"),
};

function setStatus(text, isError = false) {
  els.statusText.textContent = text;
  els.statusText.classList.toggle("error", isError);
}

async function requestJSON(url, options = {}) {
  const response = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body.error || `Request failed (${response.status})`);
  }
  return body;
}

function saveUser(profile) {
  state.userId = profile.user_id;
  state.username = profile.leetcode_username;
  storage.set("queueUpUserId", state.userId);
  storage.set("queueUpUsername", state.username);
  storage.set("zone:"+state.userId, profile.timezone);
  const url = new URL(location.href);
  url.searchParams.delete("user_id");
  history.replaceState({}, "", url);
}

async function bootstrapUsername(username) {
  const existing = await requestJSON(`/v1/users/by-leetcode?username=${encodeURIComponent(username)}`);
  if (existing.exists && existing.profile) {
    saveUser(existing.profile);
    return;
  }
  const created = await requestJSON("/v1/users/bootstrap", {
    method: "POST",
    body: JSON.stringify({
      leetcode_username: username,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York",
      verify_username: false,
    }),
  });
  saveUser(created.profile);
}

let refreshing = false;
async function loadQueue() {
  if (!state.userId || refreshing) return;
  const cacheKey = "last-queue:" + state.userId;
  let snapshot;
  try { snapshot = JSON.parse(storage.get(cacheKey)); } catch { /* Refresh a broken cache. */ }
  $("queue").classList.toggle("saved",!!snapshot?.queue);
  if (snapshot?.queue && snapshot.saved) {
    renderQueue(snapshot.queue);
    if (snapshot.history) renderHistory(snapshot.history);
    $("queueSync").textContent = "Saved " + new Date(snapshot.saved).toLocaleString() + " · LeetCode links need a connection.";
  }
  if (!navigator.onLine) {
    setStatus(snapshot?.queue ? "" : "Connect once to save your queue. Practice is available offline.");
    return;
  }
  refreshing = true;
  setStatus("Refreshing queue…");
  try {
    const id = encodeURIComponent(state.userId);
    await requestJSON("/v1/recommendation/today?user_id=" + id);
    const queue = await requestJSON("/v1/daily-queue?user_id=" + id);
    $("queue").classList.remove("saved");
    renderQueue(queue);
    const fresh = {queue, saved:Date.now()};
    const saved = storage.set(cacheKey,JSON.stringify(fresh));
    $("queueSync").textContent = saved ? "" : "Couldn’t save this queue for offline use.";
    setStatus("");
    try {
      fresh.history = await requestJSON("/v1/users/" + id + "/history?limit=5");
      renderHistory(fresh.history);
      storage.set(cacheKey,JSON.stringify(fresh));
    } catch {
      els.historyPanel.classList.add("hidden");
      setStatus("Couldn’t refresh recent completions.");
    }
  } catch {
    setStatus(snapshot?.queue ? "Couldn’t refresh. Showing your last saved queue." : "Connect to load your LeetCode queue.");
  } finally {
    refreshing = false;
  }
}

function renderHistory(payload) {
  els.historyPanel.classList.remove("hidden");
  els.historyList.replaceChildren(
    ...(payload.history || []).map((item) => {
      const li = document.createElement("li");
      const link = document.createElement("a");
      link.href = item.url;
      link.inert = !navigator.onLine || $("queue").classList.contains("saved");
      link.textContent = item.title;
      link.target = "_blank";
      link.rel = "noreferrer";
      const date = document.createElement("span");
      date.className = "meta";
      date.textContent = new Date(item.completed_at).toLocaleDateString();
      li.append(link, date);
      return li;
    })
  );
}

function renderQueue(payload) {
  els.queuePanel.classList.remove("hidden");
  els.queueDate.textContent = payload.date || "Today";
  els.queueSummary.textContent = `${payload.completed_count} of ${payload.count} complete`;
  if (!payload.queue?.length) {
    const li = document.createElement("li");
    li.className = "queue-card";
    li.textContent = "No assignments yet.";
    els.queueList.replaceChildren(li);
    return;
  }
  els.queueList.replaceChildren(...payload.queue.map(renderQueueItem));
}

function renderQueueItem(item) {
  const li = document.createElement("li");
  li.className = "queue-card";

  const position = document.createElement("span");
  position.className = "position";
  position.textContent = item.position;

  const content = document.createElement("div");
  const link = document.createElement("a");
  link.className = "queue-title";
  link.href = item.url;
  link.inert = !navigator.onLine || $("queue").classList.contains("saved");
  link.target = "_blank";
  link.rel = "noreferrer";
  link.textContent = item.title;
  const meta = document.createElement("div");
  meta.className = item.is_completed ? "meta done" : "meta";
  meta.textContent = item.is_completed ? "Completed" : item.is_skipped ? "Skipped" :
    $("queue").classList.contains("saved") ? "Pending" : "Open problem";
  content.append(link, meta);

  const difficulty = document.createElement("span");
  difficulty.className = `difficulty ${item.difficulty.toLowerCase()}`;
  difficulty.textContent = item.difficulty;

  li.append(position, content, difficulty);
  return li;
}

async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) {
    throw new Error("Service workers are not available in this browser.");
  }
  return navigator.serviceWorker.register("/app/service-worker.js");
}

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}


let stories = [], current, daily, dateKey, scratchKey, progressKey, progress;
const zone = () => storage.get("zone:"+state.userId) || deviceZone;
function today() {
  return new Intl.DateTimeFormat("sv-SE", {timeZone:zone(), year:"numeric", month:"2-digit", day:"2-digit"}).format(new Date());
}

const stages = ["solve","explain","stretch"];
const stageButtons = [...$("rounds").children];
const keyFor = (kind,id) => kind + ":" + (state.userId || "guest") + ":" + id;
function updateStreak(earned = false) {
  const key = keyFor("streak-v1","days");
  const day = Date.parse(today()) / 86400000;
  const days = new Set((storage.get(key) || "").split(",").filter(Boolean).map(Number));
  const note = $("streakNote");
  note.textContent = "";
  if (earned) storage.set(keyFor("solved",current.id),String(day));
  if (earned && !days.has(day)) {
    days.add(day);
    if (!storage.set(key,[...days].join(","))) {
      days.delete(day);
      note.textContent = "Storage full. Streak could not be saved.";
    }
  }
  for(const d of practiceSync.history().days||[]) days.add(d);
  const done = days.has(day);
  const last = done ? day : day - 1;
  let count = 0;
  while (days.has(last - count)) count++;
  const tiers=[[0,"Unranked"],[1,"Bronze"],[4,"Silver"],[7,"Gold"],[14,"Platinum"],[30,"Diamond"],[60,"Emerald"],[100,"Obsidian"]];
  let best=0, run=0, prev;
  for(const d of [...days].sort((a,b)=>a-b)){
    run=d===prev+1?run+1:1;
    best=Math.max(best,run);
    prev=d;
  }
  const rank=n=>tiers.filter(([threshold])=>threshold<=n).pop()[1];
  $("rankInfo").textContent=rank(count)+" · Best "+best+" days ("+rank(best)+"). "+tiers.slice(1).map(([n,name])=>name+" "+n).join(" · ");
  $("streakLabel").textContent = count ? count + "-day streak · " + (done ? "Today complete" : "Practice today to keep it") : "Start a streak";

}

function readProgress(id) {
  try {
    const saved = JSON.parse(storage.get(keyFor("practice-v1",id)));
    if (stages[saved?.stage] && stages.every((_,i) =>
      Array.isArray(saved.picks?.[i]) && typeof saved.done?.[i] === "boolean")) return saved;
  } catch { /* A damaged draft should never block practice. */ }
  return {stage:0, picks:[[],[],[]], done:[false,false,false]};
}

function rememberStory() {
  storage.set(keyFor("mode","latest"),current.tests ? "interview" : "warmup");
  storage.set(keyFor("resume","latest"),dateKey + "/" + current.id);
}
function saveProgress() {
  rememberStory();
  $("progressError").textContent = storage.set(progressKey, JSON.stringify(progress))
    ? "" : "Progress couldn’t be saved on this device.";
}

function displayStory(id) {
  dateKey = today();
  updateStreak();
  stopRun();
  daily = sessions[Date.parse(dateKey) / 86400000 % sessions.length];
  current = stories.find(story => story.id === id) || daily;
  scratchKey = keyFor("notes",current.id);
  progressKey = keyFor("practice-v1",current.id);
  progress = readProgress(current.id);
  $("storyDate").textContent = current.tests ? (current === daily ? "Today’s interview" : "Interview") + " · " + current.difficulty : "Warm-up";
  if(current.variant==="Original" && practiceSync.history().accepted?.[current.slug]) $("storyDate").textContent="LeetCode ✓ · "+current.difficulty;
  $("title").textContent = current.family || current.title;
  $("variant").hidden = !current.variant || current.variant === "Original";
  $("variant").textContent = current.variant || "";
  const companion = sessions.find(s => s !== current && s.slug === current.slug && s.variant !== "Original");
  $("companion").hidden = !current.tests || !companion;
  if (companion) {
    $("companion").textContent = "Try “" + companion.variant + "” →";
    $("companion").onclick = () => chooseStory(companion);
  }
  $("original").textContent = current.prompt;
  $("notes").value = storage.get(scratchKey) || "";
  $("saveStatus").textContent = $("progressError").textContent = "";
  $("direct").href = $("code").href = "https://leetcode.com/problems/" + current.slug + "/";
  $("code").textContent = "Original on LeetCode ↗";
  $("story").hidden = false;
  $("browse").hidden = $("practice").hidden;
  $("loading").hidden = true;
  $("interview").hidden = !current.tests;
  $("rounds").hidden = $("attempt").hidden = !!current.tests;
  $("reset").hidden = true;
  if (current.tests) startInterview();
  else renderStage();
}

function chooseStory(story) {
  const url = new URL(location.href);
  if (story === daily) url.searchParams.delete("story");
  else url.searchParams.set("story",story.id);
  history.replaceState({}, "", url);
  displayStory(story.id);
  rememberStory();
  $("title").focus({preventScroll:true});
  window.scrollTo(0,0);
}

function changeStage(index) {
  progress.stage = index;
  saveProgress();
  renderStage();
  $("prompt").focus({preventScroll:true});
  window.scrollTo(0,0);
}
stageButtons.forEach((button,i) => button.onclick = () => changeStage(i));

function element(tag,text) {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

function renderStage() {
  const {stage,picks,done} = progress;
  const round = current[stages[stage]];
  const tiles = !!round.instruction;
  stageButtons.forEach((b,i) => {
    b.textContent = (done[i] ? "✓ " : "") + ["Solve","Explain","Stretch"][i];
    if (stage === i) b.setAttribute("aria-current","step");
    else b.removeAttribute("aria-current");
  });
  $("landscape").hidden = stage !== 0;
  $("prompt").textContent = round.question || current.prompt;
  $("context").hidden = stage === 0;
  $("context").open = false;
  $("reference").hidden = tiles;
  $("reference").replaceChildren(...current.data.map(item => element("span",item)));
  // A changed scenario can replace the original data. Keep it with its prompt.
  if (round.newData) $("context").append($("reference"));
  else $("context").after($("reference"));
  $("instructions").hidden = !tiles;
  $("instruction").textContent = round.instruction || "";
  $("numeric").hidden = !round.unit;
  $("unit").textContent = round.unit || "";
  $("number").value = round.unit ? picks[stage][0] ?? "" : "";
  $("number").readOnly = done[stage];
  $("choices").className = tiles ? "tiles" : "options";
  $("choices").replaceChildren(...(tiles ? current.data : round.options || []).map((label,i) => {
    const button = element("button",label);
    button.type = "button";
    if (tiles) button.setAttribute("aria-label", label + ", position " + (i+1));
    button.disabled = done[stage];
    button.onclick = () => {
      const values = picks[stage];
      if (tiles && round.answer.length > 1) {
        picks[stage] = values.includes(i) ? values.filter(v => v !== i) : [...values,i];
      } else picks[stage] = [i];
      saveProgress();
      updateAttempt();
    };
    return button;
  }));
  updateAttempt();
}

$("number").oninput = () => {
  const value = $("number").value.trim();
  progress.picks[progress.stage] = /^\d+$/.test(value) ? [Number(value)] : [];
  saveProgress();
  updateAttempt();
};

function updateAttempt(wrong = false) {
  const {stage,done,picks} = progress;
  const round = current[stages[stage]];
  const selection = picks[stage];
  [...$("choices").children].forEach((b,i) => b.setAttribute("aria-pressed",String(selection.includes(i))));
  $("selection").textContent = round.instruction && selection.length ? selection.length + " selected" : "";
  $("feedback").hidden = !wrong && !done[stage];
  $("feedback").classList.toggle("incorrect",wrong);
  $("result").textContent = wrong ? "Try again" : done.every(Boolean) ? "All three steps complete" : "That’s right";
  $("reason").textContent = wrong ? round.retry || round.hint || current.hint
    : round.explanation || current.steps.at(-1);
  $("check").textContent = done[stage] ? done.every(Boolean) ? "Next problem" :
    ["Solve the problem","Explain your approach","Try the twist"][done.indexOf(false)] : "Check answer";
  $("check").disabled = !selection.length;
  $("reset").hidden = !done.some(Boolean);
}

$("attempt").onsubmit = event => {
  event.preventDefault();
  const {stage,picks,done} = progress;
  if (done.every(Boolean)) return chooseStory(stories[(stories.indexOf(current)+1) % stories.length]);
  if (done[stage]) return changeStage(done.indexOf(false));
  if (!picks[stage].length) return;
  const answer = [].concat(current[stages[stage]].answer);
  done[stage] = answer.length === picks[stage].length && answer.every(i => picks[stage].includes(i));
  saveProgress();
  if (done.every(Boolean)) updateStreak(true);
  $("number").blur();
  if (done[stage]) renderStage();
  else updateAttempt(true);
  $("check").scrollIntoView({block:"nearest"});
};
$("reset").onclick = () => {
  progress = {stage:0, picks:[[],[],[]], done:[false,false,false]};
  changeStage(0);
};

function openSheet(id,title) {
  $("sheetTitle").textContent = title;
  for (const panel of ["hint","notesPanel","solution","picker","tracer"]) $(panel).hidden = id !== panel;
  $("sheet").showModal();
  $("sheet").scrollTop = 0;
}
$("dismiss").onclick = () => $("sheet").close();
$("sheet").onclick = event => {
  if (event.target === $("sheet") && event.clientY < $("sheet").getBoundingClientRect().top) $("sheet").close();
};
const topics = {
  ARRAY_HASHING:"Arrays & hashing",QUEUE:"Queues",TWO_POINTERS:"Two pointers",
  SLIDING_WINDOW:"Sliding window",STACK:"Stacks",LINKED_LIST:"Linked lists",GRAPH:"Graphs",
  DSU:"Union-find",BINARY_SEARCH:"Binary search",TREE:"Trees",HEAP:"Heaps",
  BACKTRACKING:"Backtracking",TRIE:"Tries",DP_1D:"1D dynamic programming",
  DP_2D:"2D dynamic programming",GREEDY:"Greedy",INTERVALS:"Intervals",
  BIT_MANIPULATION:"Bit manipulation","MATH&GEOMETRY":"Math & geometry"
};
for (const [id,title] of Object.entries(topics)) $("topic").add(new Option(title,id));
function libraryItem(story) {
  const b = element("button","");
  const label = element("span",story.family || story.title);
  const saved = story.tests ? readSession(story.id) : null;
  const passed = saved ? saved.sourcePassed : readProgress(story.id).done.every(Boolean);
  if (story.variant) label.append(element("small",story.variant));
  const status = practiceSync.history().accepted?.[story.slug] && story.variant==="Original" ? "LeetCode ✓" : passed ? "Passed" : (saved?.idea || saved?.source) ? "Resume" : story.difficulty || "Warm-up";
  b.append(label,element("small",story === daily ? "Today · "+status : status));
  if (story === current) b.setAttribute("aria-current","true");
  b.onclick = () => { $("sheet").close(); chooseStory(story); };
  return b;
}
function showLibrary() {
  const topic = $("topic").value;
  const level = $("level").value;
  const query = $("search").value.trim().toLowerCase();
  const terms = query.split(/\s+/);
  const list = stories.filter(s => {
    if (topic && topic !== s.topic) return false;
    if (level && level !== (s.difficulty || "Warm-up")) return false;
    const search = [s.title,s.variant,s.slug,topics[s.topic]].join(" ").toLowerCase();
    return terms.every(word => search.includes(word));
  });
  function priority(s) {
    if (!s.tests) return 5;
    if (query && s.family.toLowerCase() === query) return 0;
    if (query && s.family.toLowerCase().startsWith(query)) return 1;
    if (s.slug === current.slug) return 2;
    if (s.slug === daily.slug) return 3;
    return 4;
  }
  list.sort((a,b) => priority(a)-priority(b) ||
    (a.family || a.title).localeCompare(b.family || b.title) || a.id.localeCompare(b.id));
  $("matchCount").textContent = list.length ? list.length + " results" : "No matches. Try a different search or filter.";
  let shown = 0;
  $("library").replaceChildren();
  function more() {
    const page = list.slice(shown,shown+24);
    $("library").append(...page.map(libraryItem));
    shown += page.length;
    $("more").hidden = shown >= list.length;
  }
  $("more").onclick = more;
  more();
}
$("search").oninput = $("topic").onchange = $("level").onchange = showLibrary;
$("clearFilters").onclick = () => {
  $("search").value = $("topic").value = $("level").value = "";
  showLibrary();
};
$("browse").onclick = () => {
  $("clearFilters").click();
  openSheet("picker","Problems");
};
$("getHint").onclick = () => {
  $("hint").textContent = progress.stage === 2 ? current.stretch.hint : current.hint;
  openSheet("hint","Hint");
};
$("write").onclick = () => {
  openSheet("notesPanel","My notes");
  $("notes").focus();
};
$("notes").oninput = () => {
  rememberStory();
  $("saveStatus").textContent = storage.set(scratchKey, $("notes").value)
    ? "Saved on this device" : "Couldn’t save. Copy your notes before leaving.";
};
$("reveal").onclick = () => {
  $("referenceCode").hidden = !current.tests;
  $("referenceCode").textContent = current.solution || "";
  const steps = current.tests ? [current.hint] : progress.stage ? [current[stages[progress.stage]].explanation] : current.steps;
  $("steps").replaceChildren(...steps.map(step => element("li",step)));
  $("ask").textContent = current.ask;
  $("why").textContent = current.why;
  $("follow").open = false;
  openSheet("solution","Walkthrough");
};

const worker = registerServiceWorker()
  .catch(() => navigator.serviceWorker?.getRegistration("/app/"))
  .then(registration => registration && Promise.race([
    navigator.serviceWorker.ready,
    new Promise(resolve => setTimeout(() => resolve(null), 10000))
  ])).catch(() => null);

let packCheck = 0, requestedPersistence = false;
async function checkPack() {
  const check = ++packCheck;
  if (!$("offlineStatus").textContent) $("offlineStatus").textContent = "Checking download…";
  const registration = await worker;
  let ready = false;
  if (registration?.active) {
    ready = await new Promise(resolve => {
      const channel = new MessageChannel();
      const finish = value => {
        clearTimeout(timer);
        channel.port1.close();
        resolve(value);
      };
      const timer = setTimeout(() => finish(false), 10000);
      channel.port1.onmessage = event => finish(event.data?.ready === true);
      try {
        registration.active.postMessage({type:"check-pack", repair:navigator.onLine},[channel.port2]);
      } catch { finish(false); }
    });
  }
  if (check !== packCheck) return;
  if (ready && (navigator.standalone || matchMedia("(display-mode: standalone)").matches) &&
      !requestedPersistence && navigator.storage?.persist) {
    requestedPersistence = true;
    navigator.storage.persist().catch(() => {});
  }
  $("offlineStatus").classList.toggle("ready",ready);
  $("offlineStatus").textContent = ready ? (navigator.onLine ? "Ready offline" : "Offline") : "Download incomplete";
  $("offlineInfo").textContent = ready
    ? sessions.length + " interviews, " + (stories.length-sessions.length) + " warm-ups and Python saved offline."
    : "Open Queue Up online over HTTPS and reload to save the pack for offline practice.";
}

function connectivity() {
  document.body.classList.toggle("offline",!navigator.onLine);
  $("connection").textContent = navigator.onLine || !$("practice").hidden ? "" : "Offline";
  for (const a of document.querySelectorAll("#queue a")) a.inert = !navigator.onLine || $("queue").classList.contains("saved");
  if (stories.length) checkPack();
}
function networkChanged() {
  if (!$("reminders").hidden) loadSettings();
  connectivity();
  if (!$("queue").hidden) {
    $("signinPanel").hidden = !!state.userId || !navigator.onLine;
    if (!state.userId) setStatus(navigator.onLine ? "" : "Connect to link your LeetCode queue.");
    else refresh();
  }
  if (!$("reminders").hidden) loadSettings();
  if (navigator.onLine && !stories.length) loadPack();
}
window.addEventListener("online",networkChanged);
window.addEventListener("offline",networkChanged);
navigator.serviceWorker?.addEventListener("controllerchange",checkPack);
window.addEventListener("pageshow",event => { if (event.persisted) connectivity(); });

async function loadPack() {
  try {
    const [interviews,warmups] = await Promise.all([requestJSON("/app/interviews.json"), requestJSON("/app/stories.json")]);
    sessions = interviews;
    stories = [...sessions,...warmups];
    const last = storage.get(keyFor("resume","latest"));
    const [day,id] = (last || "").split("/");
    const resume = day === today() && (sessions.some(s => s.id === id) || storage.get(keyFor("mode","latest")) === "warmup") ? id : null;
    displayStory(params.get("story") || resume);
    practiceSync.start();
    checkPack();
  } catch {
    $("loading").textContent = "Connect once and reload to download the practice pack.";
  }
}
loadPack();
const weekdays = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const dayButtons = [1,2,3,4,5,6,0].map(day => {
  const b = document.createElement("button");
  b.type = "button";
  b.value = 1 << day;
  b.textContent = weekdays[day].slice(0,2);
  b.setAttribute("aria-label",weekdays[day]);
  b.setAttribute("aria-pressed","true");
  b.onclick = () => b.setAttribute("aria-pressed",String(b.getAttribute("aria-pressed") !== "true"));
  $("days").append(b);
  return b;
});
function schedule() {
  const [hour,minute] = $("when").value.split(":").map(Number);
  const days = dayButtons.reduce((mask,b) => b.getAttribute("aria-pressed")==="true" ? mask | Number(b.value) : mask, 0);
  if (!days || !Number.isInteger(minute)) throw Error("Choose a time and at least one day.");
  return { minute:hour*60+minute, days };
}
function updateRequest() {
  $("copyStatus").textContent = "";
  try {
    const {days} = schedule();
    const repeat = days === 127 ? "day" : days === 62 ? "weekday" :
      weekdays.filter((_,i) => days & (1 << i)).join(", ");
    const link = location.protocol === "https:" && !["localhost","127.0.0.1","[::1]"].includes(location.hostname)
      ? " Include this link in each reminder: " + location.origin + "/app/" : "";
    $("request").value = "Create a recurring task every " + repeat + " at " + $("when").value +
      " (" + zone() + "). Remind me to open Queue Up and solve today’s problem. Ask me to explain one decision and test an edge case before I check the walkthrough." + link;
    $("copy").disabled = false;
  } catch (error) {
    $("request").value = "";
    $("copyStatus").textContent = error.message;
    $("copy").disabled = true;
  }
}
$("chat").ontoggle = updateRequest;
$("copy").onclick = async () => {
  updateRequest();
  if (!$("request").value) return;
  try {
    await navigator.clipboard.writeText($("request").value);
    $("copyStatus").textContent = "Copied. Paste into ChatGPT to set up your task.";
  } catch {
    $("request").focus();
    $("request").select();
    $("copyStatus").textContent = "Select and copy the request, then paste it into ChatGPT.";
  }
};
$("pushPanel").ontoggle = () => {
  if (!$("reminders").hidden) pushUI(!$("off").hidden);
};
const pad = n => String(n).padStart(2,"0");
function message(text,error=false) {
  $("msg").textContent = text;
  $("msg").classList.toggle("error",error);
}
let subscription, configured = false, busy = false, editedSchedule = false;
$("when").addEventListener("input", () => { editedSchedule = true; updateRequest(); });
$("days").addEventListener("click", () => { editedSchedule = true; updateRequest(); });
const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const needsInstall = (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1))
  && !navigator.standalone && !matchMedia("(display-mode: standalone)").matches;

const hostedPush = practiceSync.hosted;
const pushRequest = (action,data={}) => requestJSON("/push",{method:"POST",body:JSON.stringify({action,timezone:deviceZone,...data})});
let pushKey;
function keepSchedule(){
  if(!hostedPush)return;
  editedSchedule=true;
  try{
    storage.set("pendingSchedule",JSON.stringify({...schedule(),second:$("second").value,skip:$("skipSolved").checked}));
  }catch{}
}
$("schedule").addEventListener("change",keepSchedule);
$("days").addEventListener("click",keepSchedule);
function restoreSchedule(){
  if(!hostedPush)return;
  const saved=storage.get("pendingSchedule");
  if(!saved)return;
  const p=JSON.parse(saved);
  $("when").value=pad(Math.floor(p.minute/60))+":"+pad(p.minute%60);
  $("second").value=p.second;
  $("skipSolved").checked=p.skip;
  dayButtons.forEach(b=>b.setAttribute("aria-pressed",String(!!(p.days & Number(b.value)))));
  editedSchedule=true;
}
$("testPush").onclick=async()=>{
  try{
    await pushRequest("test",{endpoint:subscription.endpoint});
    message("Test accepted by the push service. Check your notifications.");
  }catch(e){message(e.message,true)}
};
function pushUI(enabled) {
  $("testPush").hidden=!hostedPush || !enabled;
  $("extraPush").hidden=!hostedPush || needsInstall || !supported;

  $("off").hidden = !enabled;
  $("notifyButton").textContent = enabled ? "Save changes" : "Turn on reminders";
  let help = "";
  if (!navigator.onLine) help = "Reconnect to check or change your push reminders.";
  else if (needsInstall) help = "In Safari, tap Share, then Add to Home Screen. Open Queue Up from that icon to enable notifications.";
  else if (!supported) help = "This browser can’t receive push here. Try ChatGPT or Calendar.";
  else if (Notification.permission === "denied") help = "Allow notifications for Queue Up in your device settings, then reopen it.";
  else if (!hostedPush && !state.userId) help = "Enter your LeetCode username below to set up push reminders.";
  else if (!configured) help = "Push isn’t available right now. Try ChatGPT or Calendar.";
  else help = enabled ? "Reminders are on for this device." : "Tap a notification to open the day’s interview.";
  $("pushHelp").textContent = help;
  $("notifyButton").hidden = (!hostedPush && !state.userId) || !configured || !supported || needsInstall || Notification.permission === "denied";
  if (!$("reminders").hidden) $("signinPanel").hidden = hostedPush || !navigator.onLine || !$("pushPanel").open || !!state.userId || !supported || needsInstall || Notification.permission === "denied";
}
async function loadSettings() {
  if (busy) return;
  restoreSchedule();
  $("zone").textContent = hostedPush ? deviceZone : zone();
  if (!navigator.onLine) {
    configured = false;
    pushUI(false);
    $("signinPanel").hidden = true;
    message("Reconnect to set up ChatGPT or push reminders. Calendar works offline.");
    return;
  }
  message("");
  if (!hostedPush && !state.userId) { pushUI(false); return; }
  busy = true;
  $("schedule").inert = true;
  message("Checking reminder settings…");
  try {
    const registration = supported ? await worker : null;
    subscription = await registration?.pushManager?.getSubscription();
    const result = hostedPush ? await pushRequest("settings",{endpoint:subscription?.endpoint}) : await requestJSON("/v1/push/settings", {
      method:"POST", body:JSON.stringify({user_id:state.userId,endpoint:subscription?.endpoint || ""})
    });
    pushKey=result.vapid_public_key;
    if(hostedPush && !editedSchedule){
      $("skipSolved").checked=result.skip;
      $("second").value=result.second==null?"":pad(Math.floor(result.second/60))+":"+pad(result.second%60);
    }
    storage.set("zone:"+state.userId,result.timezone);
    $("zone").textContent = result.timezone;
    if (!editedSchedule) {
      $("when").value = pad(Math.floor(result.minute/60))+":"+pad(result.minute%60);
      dayButtons.forEach(b => b.setAttribute("aria-pressed",String(!!(result.days & Number(b.value)))));
    }
    updateRequest();
    configured = result.configured;
    pushUI(result.enabled);
    message(editedSchedule && result.enabled ? "You have unsaved changes." : "");
  } catch {
    configured = false;
    pushUI(false);
    message("Connect and reopen Reminders to check your saved schedule.",true);
  } finally {
    $("schedule").inert = busy = false;
  }
}

async function changePush(enable) {
  if (busy) return;
  busy = true;
  $("notifyButton").disabled = $("off").disabled = true;
  try {
    if (!enable) {
      if(hostedPush) await pushRequest("remove",{endpoint:subscription.endpoint});
      else await requestJSON("/v1/push/subscriptions",{method:"DELETE",body:JSON.stringify({endpoint:subscription.endpoint})});
      await subscription.unsubscribe().catch(() => {});
      subscription = null;
      pushUI(false);
      message("Reminders turned off.");
      return;
    }
    const timing = schedule();
    if (Notification.permission !== "granted" && await Notification.requestPermission() !== "granted") {
      throw Error("Notifications weren’t allowed. Check your notification settings or use Calendar.");
    }
    const registration = await worker;
    if (!registration) throw Error("Reload Queue Up and try again.");
    if (!subscription) {
      const keys = hostedPush ? {vapid_public_key:pushKey} : await requestJSON("/v1/push/vapid-public-key");
      subscription = await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:urlBase64ToUint8Array(keys.vapid_public_key)});
    }
    if(hostedPush){
      const second=$("second").valueAsNumber/60000;
      await pushRequest("save",{subscription,...timing,second:Number.isFinite(second)?second:null,skip:$("skipSolved").checked});
    }else await requestJSON("/v1/push/subscriptions",{method:"POST",body:JSON.stringify({user_id:state.userId,subscription,...timing})});
    if(hostedPush)localStorage.removeItem("pendingSchedule");
    editedSchedule = false;
    pushUI(true);
    message("Saved for " + $("when").value + " on the selected days.");
  } catch(error) { message(error.message,true); }
  finally { busy = $("notifyButton").disabled = $("off").disabled = false; }
}
$("schedule").onsubmit = event => { event.preventDefault(); changePush(true); };
$("off").onclick = () => changePush(false);
$("calendar").onclick = () => {
  try {
    const {days,minute} = schedule();
    const now = new Date(), start = new Date(now);
    start.setHours(Math.floor(minute/60),minute%60,0,0);
    while (start <= now || !(days & (1 << start.getDay()))) start.setDate(start.getDate()+1);
    const repeat = ["SU","MO","TU","WE","TH","FR","SA"].filter((_,d) => days & (1<<d)).join(",");
    const stamp = now.toISOString().replace(/[-:]/g,"").split(".")[0]+"Z";
    const local = start.getFullYear()+pad(start.getMonth()+1)+pad(start.getDate())+"T"+pad(start.getHours())+pad(start.getMinutes())+"00";
    const url = location.origin+"/app/";
    const lines = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Queue Up//Practice//EN","BEGIN:VEVENT",
      "UID:"+Date.now()+"@queue-up","DTSTAMP:"+stamp,"DTSTART:"+local,"DURATION:PT10M",
      "RRULE:FREQ=WEEKLY;BYDAY="+repeat,"SUMMARY:Queue Up practice","URL:"+url,"DESCRIPTION:"+url,
      "BEGIN:VALARM","TRIGGER:PT0S","ACTION:DISPLAY","DESCRIPTION:Time for an interview problem","END:VALARM","END:VEVENT","END:VCALENDAR",""];
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([lines.join("\r\n")],{type:"text/calendar;charset=utf-8"}));
    link.download = "queue-up.ics";
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),60000);
    message("Open the downloaded event to add it to your calendar.");
  } catch(error) { message(error.message,true); }
};

function route() {
  const tabs = ["practice","queue","reminders"];
  const tab = tabs.includes(location.hash.slice(1)) ? location.hash.slice(1) : "practice";
  for (const id of tabs) $(id).hidden = id !== tab;
  for (const a of document.querySelectorAll("nav a")) {
    if (a.hash === "#"+tab) a.setAttribute("aria-current","page");
    else a.removeAttribute("aria-current");
  }
  $("browse").hidden = tab !== "practice" || !current;
  if ($("sheet").open) $("sheet").close();
  $("signinPanel").hidden = tab!=="queue" || !!state.userId;
  $("refreshButton").hidden = !state.userId;
  setStatus("");
  connectivity();
  if(tab==="queue" && practiceSync.hosted) practiceSync.render();
  else if (tab==="queue") {
    if (!navigator.onLine && !state.userId) {
      $("signinPanel").hidden = true;
      setStatus("Connect to link your LeetCode queue. Keep solving in Practice.");
    } else refresh();
  }
  if (tab==="reminders") { updateRequest(); loadSettings(); }
  window.scrollTo(0,0);
}
if($("submissionForm")) $("submissionForm").onsubmit=async event=>{
  event.preventDefault();
  const input=$("submissionLink"), button=event.currentTarget.querySelector("button");
  const result=$("submissionResult");
  if(!navigator.onLine){result.textContent="Reconnect to verify this link.";return;}
  button.disabled=true;
  result.textContent="Checking LeetCode…";
  try{
    const response=await fetch("/submission",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({link:input.value.trim()})});
    if(response.status===401)throw Error("Unlock Queue Up again to verify submissions.");
    const data=await response.json();
    if(!response.ok)throw Error(data.error||"Couldn’t verify the submission.");
    storage.set("lc-cache",JSON.stringify(data.profile));
    practiceSync.render(data.profile);
    updateStreak();
    const assigned=sessions[Date.parse(today())/86400000 % sessions.length];
    const item=data.problem;
    const match=assigned?.slug===item.slug;
    if(current?.slug===item.slug && current.variant==="Original") $("storyDate").textContent="LeetCode ✓ · "+current.difficulty;
    result.textContent=item.title+" · Accepted "+new Date(item.ts).toLocaleDateString()+". "+
      (!assigned?"Open Practice to load today’s assignment.":match?
        (assigned.variant==="Original"?"Matches today’s assignment.":"Matches today’s base problem. The custom variant is separate."):
        "Different from today’s assignment, "+assigned.title+".");
    input.value="";
  }catch(e){result.textContent=e.message;}
  finally{button.disabled=false;}
};
function refresh() { if(practiceSync.hosted) return practiceSync.render(); loadQueue().catch(error=>setStatus(error.message,true)); }
$("unlinkLC").onclick = () => practiceSync.link("");
$("refreshButton").onclick = () => practiceSync.hosted ? practiceSync.link(practiceSync.history().username) : refresh();
$("usernameInput").value = state.username;
$("signinForm").onsubmit = async event => {
  event.preventDefault();
  const username = $("usernameInput").value.trim();
  if (!username) return;
  if(practiceSync.hosted) return practiceSync.link(username);
  setStatus("Loading profile…");
  try {
    await bootstrapUsername(username);
    if (current) {
      for (const story of stories) {
        for (const kind of ["notes","practice-v1","interview-v1"]) {
          const target = keyFor(kind,story.id);
          const guest = storage.get(kind + ":guest:" + story.id);
          if (guest && !storage.get(target)) storage.set(target,guest);
        }
      }
      displayStory(current.id);
    }
    route();
  }
  catch(error) { setStatus(error.message,true); }
};
window.addEventListener("hashchange",route);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    connectivity();
    if (current) updateStreak();
    if (!$("queue").hidden) refresh();
    if (!$("reminders").hidden) loadSettings();
  }
  if (!document.hidden && current && dateKey!==today() && !location.search.includes("story=") && !$("sheet").open &&
      !current.tests && (!progress.picks.some(p => p.length) || progress.done.every(Boolean)) && !$("notes").value) displayStory();
});
route();
