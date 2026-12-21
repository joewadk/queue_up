let sessions = [], draft, runner, runTimer, steps = [], cursor = 0;
function displayValue(value) {
  if (Array.isArray(value)) return "[" + value.map(displayValue).join(", ") + "]";
  if (typeof value === "boolean") return value ? "True" : "False";
  return JSON.stringify(value);
}
const exampleInput = args => "solve(" + args.map(displayValue).join(", ") + ")";

function readSession(id) {
  try { return JSON.parse(storage.get(keyFor("interview-v1",id))) || {}; }
  catch { return {}; }
}
function saveSession() {
  rememberStory();
  $("progressError").textContent = storage.set(keyFor("interview-v1",current.id),JSON.stringify(draft))
    ? "" : "Storage full. Copy your draft before leaving.";
}

function startInterview() {
  draft = {mode:0, source:current.starter+"    ", repair:current.bug, ...readSession(current.id)};
  for (const id of ["idea","defense","answer"]) {
    $(id).value = draft[id] || "";
    $(id).oninput = () => { draft[id] = $(id).value; saveSession(); };
  }
  $("question").textContent = current.prompt;
  $("limits").textContent = current.limit;
  $("sampleIn").textContent = exampleInput(current.tests[0][0]);
  $("sampleOut").textContent = " → " + displayValue(current.tests[0][1]);
  $("sampleWhy").textContent = current.example;
  $("probeText").textContent = current.probe;
  $("followUp").hidden = !draft.probed;
  $("probe").hidden = !!draft.probed;
  $("probe").onclick = () => {
    draft.probed = true;
    saveSession();
    $("probe").hidden = true;
    $("followUp").hidden = false;
    $("followUp").scrollIntoView({block:"nearest"});
  };
  $("designChange").textContent = current.ask;
  $("rationale").textContent = current.why;
  $("reflection").open = $("reflection").querySelector("details").open = false;
  [...$("modes").children].forEach((button,i) => button.onclick = () => setMode(i));
  $("implement").onclick = () => setMode(1);
  $("advance").onclick = () => draft.mode === 1 ? setMode(2) :
    chooseStory(sessions[(sessions.indexOf(current)+1) % sessions.length]);
  $("testCase").replaceChildren(...current.tests.map((_,i) => new Option("Case " + (i+1),i)));
  $("testCase").onchange = () => {
    draft[caseKey()] = Number($("testCase").value);
    saveSession();
    showCase();
  };
  $("prediction").oninput = () => {
    draft[predictionKey()] = $("prediction").value;
    saveSession();
  };
  $("run").onclick = () => execute(false);
  $("trace").onclick = () => execute(true);
  setupEditor();
  showMode();
}

const codeKey = () => draft.mode === 2 ? "repair" : "source";
const caseKey = () => codeKey() + "Case";
const predictionKey = () => codeKey() + "Guess" + $("testCase").value;
function setMode(mode) {
  draft.mode = mode;
  saveSession();
  showMode();
  window.scrollTo(0,0);
}
function showMode() {
  const mode = draft.mode;
  [...$("modes").children].forEach((b,i) => {
    if (mode === i) b.setAttribute("aria-current","step");
    else b.removeAttribute("aria-current");
  });
  $("landscape").hidden = mode !== 0;
  $("brief").open = mode === 0;
  $("brief").querySelector("summary").hidden = mode === 0;
  $("plan").hidden = mode !== 0;
  $("editor").hidden = mode === 0;
  $("debugPrompt").hidden = mode !== 2;
  $("debugPrompt").textContent = "Repair this separate solution. " + current.debug;
  $("python").value = draft[codeKey()];
  $("testCase").value = draft[caseKey()] ?? (mode === 2 ? current.caseIndex : 0);
  $("advance").textContent = mode === 1 ? "Debug a different solution" : "Next interview";
  showCase();
}
function showCase() {
  stopRun();
  $("caseInput").textContent = exampleInput(current.tests[$("testCase").value][0]);
  $("prediction").value = draft[predictionKey()] || "";
  $("verdict").textContent = draft[codeKey()+"Passed"] ? "All local tests passed on your last run." : "";
  $("advance").hidden = !draft[codeKey()+"Passed"];
}
function stopRun() {
  clearTimeout(runTimer);
  runner?.terminate();
  runner = null;
  $("trace").disabled = $("run").disabled = false;
  $("report").hidden = $("advance").hidden = true;
  $("verdict").textContent = "";
}
function setupEditor() {
  const editor = $("python");
  editor.oninput = () => {
    stopRun();
    draft[codeKey()] = editor.value;
    draft[codeKey()+"Passed"] = false;
    saveSession();
  };
  function insert(text) {
    editor.focus();
    editor.setRangeText(text,editor.selectionStart,editor.selectionEnd,"end");
    editor.oninput();
  }
  editor.onkeydown = event => {
    if (event.key === "Tab" && !event.shiftKey) {
      event.preventDefault();
      insert("    ");
    }
  };
  editor.onbeforeinput = event => {
    if (event.inputType !== "insertLineBreak" || !event.cancelable) return;
    event.preventDefault();
    const line = editor.value.slice(0,editor.selectionStart).split("\n").pop();
    insert("\n" + line.match(/^ */)[0] + (line.trimEnd().endsWith(":") ? "    " : ""));
  };
  $("keyboard").replaceChildren(...["Indent","←","[","]","(",")",":","=","for ","in ","if ","return ","print("].map(token => {
    const b = element("button",token);
    b.onpointerdown = event => event.preventDefault();
    if (token === "←") b.setAttribute("aria-label","Delete previous indent or character");
    b.onclick = () => {
      if (token === "←") {
        const end = editor.selectionStart;
        const width = editor.value.slice(0,end).endsWith("    ") ? 4 : 1;
        if (end === editor.selectionEnd) editor.selectionStart = Math.max(0,end-width);
        insert("");
      } else insert(token === "Indent" ? "    " : token);
    };
    return b;
  }));
}
function execute(trace) {
  stopRun();
  const code = $("python").value;
  const selected = Number($("testCase").value);
  const guess = $("prediction").value.trim();
  const fail = message => {
    stopRun();
    $("verdict").textContent = message;
  };
  $("verdict").textContent = "Running on this device…";
  $("trace").disabled = $("run").disabled = true;
  try {
    runner = new Worker("/app/runner.js",{type:"module"});
    runTimer = setTimeout(() => fail("Stopped after 5 seconds. Check for a loop that never exits."),5000);
    runner.onerror = () => fail("Couldn’t load MicroPython. Reconnect and reload the app.");
    runner.onmessage = ({data}) => {
      stopRun();
      if (data.error) return fail(data.error);
      const {results,traces} = data;
      const passes = results.filter(r => r.pass).length;
      const first = results.findIndex(r => !r.pass);
      const actual = results[selected].actual;
      draft[codeKey()+"Passed"] = first === -1;
      if (first === -1 && results.length) updateStreak(true);
      saveSession();
      $("advance").hidden = first !== -1;
      $("verdict").textContent = passes + " of " + results.length + " local tests passed. " +
        (guess ? "You predicted " + guess + ". " : "") + "Case " + (selected+1) + " returned " + actual +
        (first < 0 ? "" : "\nCheck case " + (first+1) + " below.");
      $("testResults").replaceChildren(...results.map((result,i) => {
        const [args,want] = current.tests[i];
        return element("p",(result.pass ? "Passed" : "Failed") + " · Case " + (i+1) + "\n" +
          exampleInput(args) + "\nExpected " + displayValue(want) + " · Got " + result.actual +
          (result.output ? "\n" + result.output : ""));
      }));
      $("report").hidden = false;
      $("report").open = first >= 0;
      if (trace && traces.length) showTrace(code,traces,results[selected]);
      else $("verdict").scrollIntoView({block:"nearest"});
    };
    runner.postMessage({code,tests:current.tests,selected});
  } catch (e) { fail(e.message); }
}

function showTrace(code,lines,result) {
  steps = lines;
  cursor = 0;
  $("traceInput").textContent = $("caseInput").textContent;
  $("traceLines").replaceChildren(...code.split("\n").map((line,i) => element("span",String(i+1).padStart(2)+"  "+line+"\n")));
  const render = () => {
    const line = steps[cursor];
    for (const [i,row] of [...$("traceLines").children].entries()) row.classList.toggle("active",line === i+1);
    $("counter").textContent = "Step " + (cursor+1) + " of " + steps.length;
    $("prevLine").disabled = cursor === 0;
    $("nextLine").disabled = cursor === steps.length-1;
    $("watch").textContent = cursor === steps.length-1 ?
      (steps.length === 250 ? "Trace limit reached. " : "") + "Run result " + result.actual + "\n" + result.output :
      "Line " + line + " is next. Predict what changes before advancing.";
    $("traceLines").children[line-1]?.scrollIntoView({block:"nearest",inline:"nearest"});
  };
  $("nextLine").onclick = () => { cursor++; render(); };
  $("prevLine").onclick = () => { cursor--; render(); };
  openSheet("tracer","Python trace");
  render();
}
