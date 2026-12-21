import test from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.mjs";

test("static files require a valid session, including direct and query URLs", async () => {
  const origin = "https://preview.example";
  const env = {
    ACCESS_CODE:"test-code", SESSION_KEY:"test-session",
    ASSETS:{fetch: () => new Response("practice")}
  };
  const get = (path, cookie="") => worker.fetch(new Request(origin+path,{headers:{cookie}}),env);
  const unlock = code => worker.fetch(new Request(origin+"/unlock",{
    method:"POST", headers:{origin}, body:new URLSearchParams({code})
  }),env);
  assert.equal((await unlock("wrong")).status,401);
  const response = await unlock(env.ACCESS_CODE);
  assert.equal(response.status,303);
  const cookie = response.headers.get("set-cookie").split(";")[0];
  for (const path of ["/app/","/app/interviews.json?download","/app/runner.js","/app/service-worker.js"]) {
    assert.equal((await get(path)).status,401);
    assert.equal((await get(path,cookie+"wrong")).status,401);
    assert.equal((await get(path,cookie)).status,200);
  }
  assert.equal((await get("/v1/users",cookie)).status,404);
  delete env.SESSION_KEY;
  assert.equal((await get("/app/",cookie)).status,503);
});
