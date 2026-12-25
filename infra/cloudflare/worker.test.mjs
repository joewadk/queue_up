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
  assert.equal((await get("/v1/users",cookie)).status,410);
  delete env.SESSION_KEY;
  assert.equal((await get("/app/",cookie)).status,503);
});

test("widget links survive login and external redirects are refused", async () => {
  const origin="https://preview.example";
  const env={ACCESS_CODE:"test-code",SESSION_KEY:"test-session"};
  for (const path of ["/app/update","/app/widget","/app/?story=nc-143-a","//other.example"]) {
    const page=await worker.fetch(new Request(origin+path,{headers:{Accept:"text/html"}}),env);
    assert.equal(page.status,401);
    const action=(await page.text()).match(/action="([^"]+)"/)[1];
    if (!path.startsWith("//")) assert.equal(new URL(action,origin).searchParams.get("next"),path);
    const result=await worker.fetch(new Request(origin+"/unlock?next="+encodeURIComponent(path),{
      method:"POST",headers:{origin},body:new URLSearchParams({code:env.ACCESS_CODE})
    }),env);
    assert.equal(result.headers.get("location"),path.startsWith("//")?"/app/":path);
  }
});

test("widget selects the app's daily interview offline", async () => {
  const {readFileSync}=await import("node:fs");
  const html=readFileSync(new URL("./widget.html",import.meta.url),"utf8");
  const pack=JSON.parse(readFileSync(new URL("../../backend/internal/http/static/interviews.json",import.meta.url))).map(p=>[p.id,p.title,p.difficulty]);
  const fn=html.slice(html.indexOf("async function dailyWidget"),html.indexOf("async function setup"));
  const {runInNewContext}=await import("node:vm");
  class Widget {
    setPadding(){}
    addText(){return {}}
    addStack(){return this}
    addSpacer(){}
    layoutVertically(){}
    centerAlignContent(){}
  }
  for (let i=0;i<pack.length;i++){
    const day=21000+i;
    const date=new Date(day*86400000);
    let actual;
    await runInNewContext("("+fn+")(base,pack)",{
      base:"/app/",pack,Size:class{},args:{queryParameters:{}},Keychain:{contains:()=>false},ListWidget:Widget,Color:class{static dynamic(light){return light}},config:{widgetFamily:i%2?"small":"medium"},
      Date:class extends Date{constructor(...args){super(...(args.length?args:[date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate(),12]))}},
      Font:new Proxy({},{get:()=>()=>0}),Script:{setWidget(w){actual=w.url},complete(){}}
    });
    assert.equal(actual,"/app/?story="+pack[day%pack.length][0])
  }
});
