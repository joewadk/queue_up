// MicroPython WebAssembly PyScript 1.28.0-6, see micropython-LICENSE.txt.
// Each Run uses a fresh worker. No Python source or output is sent to an API.
import {loadMicroPython} from "./micropython.mjs";

self.onmessage = async ({data:{code,tests,selected}}) => {
  let output = "", traces = [], results = [];
  try {
    const mp = await loadMicroPython({
      url:new URL("micropython-settrace.wasm",self.location.href).href,
      heapsize: 2 * 1024 * 1024,
      stdout: line => { if (output.length < 2048) output += line.slice(0,512) + "\n"; }
    });
    mp.runPython(code);
    mp.runPython(`import sys as _sys, json as _json
_path = []
def _track(frame, event, arg):
    if event == 'line' and len(_path) < 250:
        _path.append(frame.f_lineno)
    return _track
`);
    for (let i = 0; i < tests.length; i++) {
      const [args,expected] = tests[i];
      output = "";
      mp.globals.set("_args", JSON.stringify(args));
      mp.globals.set("_expected", JSON.stringify(expected));
      try {
        mp.runPython(`_inputs = _json.loads(_args)
_want = _json.loads(_expected)
if ${i === selected ? "True" : "False"}:
    _sys.settrace(_track)
try:
    _result = solve(*_inputs)
finally:
    _sys.settrace(None)
_passed = type(_result) == type(_want) and _result == _want
_shown = repr(_result)[:400]`);
        results.push({pass:mp.globals.get("_passed"), actual:mp.globals.get("_shown"), output});
      } catch (e) {
        results.push({pass:false, actual:String(e.message).slice(-600), output});
      }
      if (i === selected) {
        mp.runPython("_lines = _json.dumps(_path)");
        traces = JSON.parse(mp.globals.get("_lines"));
      }
    }
    self.postMessage({results,traces});
  } catch (e) {
    self.postMessage({error:String(e.message).slice(-650)});
  }
};
