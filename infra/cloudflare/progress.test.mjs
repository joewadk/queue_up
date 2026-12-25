import {DatabaseSync} from "node:sqlite"
import {test} from "node:test"
import assert from "node:assert/strict"
import worker from "./worker.mjs"
import {Progress} from "./progress.mjs"

test("independent sessions merge offline days, archive conflicts and pair read-only",async()=>{
  const db=new DatabaseSync(":memory:")
  const progress=new Progress({storage:{sql:{exec(q,...args){
    const rows=db.prepare(q).all(...args)
    rows.one=()=>rows[0]
    return rows
  }}}})
  const env={SESSION_KEY:"test-session",ACCESS_CODE:"test-code",PROGRESS:{idFromName:x=>x,get:()=>progress}}
  const origin="https://app.example"
  const call=(path,body,token)=>worker.fetch(new Request(origin+path,{
    method:body?"POST":"GET",body:body?JSON.stringify(body):undefined,
    headers:{origin,...(token?{Authorization:"Bearer "+token}:{cookie:"__Host-queue=test-session"})}
  }),env)
  const sync=async changes=>(await call("/sync",{changes})).json()
  const change=(k,v)=>({k,v,rev:0})
  const a=await sync([change("notes:guest:x","one"),change("streak-v1:guest:days","20001")])
  assert.equal(a.rows.length,2)
  const b=await sync([change("notes:guest:x","two"),change("streak-v1:guest:days","20002"),change("solved:guest:x","20002")])
  assert.equal(b.conflicts.length,1)
  assert.equal((await (await call("/copies")).json())[0].v,"two")
  const {code}=await (await call("/pair",{})).json()
  const {token}=await (await call("/claim",{},code)).json()
  assert.equal((await call("/claim",{},code)).status,403)
  assert.equal((await call("/sync",{},token)).status,401)
  assert.equal((await call("/copies",null,token)).status,401)
  assert.deepEqual(await (await call("/summary",null,token)).json(),{days:[20001,20002],x:20002})
})

test("LeetCode checks use local dates, deduplicate, retain cached history on failure and stop on disconnect",async t=>{
  const db=new DatabaseSync(":memory:")
  let alarm
  const progress=new Progress({storage:{setAlarm:n=>alarm=n,deleteAlarm:()=>alarm=null,sql:{exec(q,...args){
    return db.prepare(q).all(...args)
  }}}})
  const link=username=>progress.fetch(new Request("https://example.org/leetcode",{method:"POST",body:JSON.stringify({username,zone:"America/New_York"})}))
  const row={title:"Two Sum",titleSlug:"two-sum",timestamp:Date.parse("2025-01-02T02:00:00Z")/1000}
  let calls=0
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    calls++
    assert.equal(JSON.parse(options.body).variables.limit,20)
    return calls===1?Response.json({data:{recentAcSubmissionList:[row,row]}}):new Response(null,{status:503})
  })
  const p=await (await link("demo")).json()
  assert.ok(alarm>Date.now())
  assert.equal(p.recent.length,1)
  assert.deepEqual(p.days,[Date.parse("2025-01-01")/86400000])
  progress.save({...p,attempt:0})
  await progress.alarm()
  assert.equal(progress.profile().error,true)
  assert.deepEqual(progress.profile().recent,p.recent)
  await link("")
  assert.equal(alarm,null)
  assert.deepEqual(progress.profile(),{})
})

test("hosted push works without a username and skips completed days",async t=>{
  const db=new DatabaseSync(":memory:")
  const progress=new Progress({storage:{setAlarm(){},deleteAlarm(){},sql:{exec(q,...args){
    const rows=db.prepare(q).all(...args)
    rows.one=()=>rows[0]
    return rows
  }}}})
  const call=b=>progress.fetch(new Request("https://app.example/push",{method:"POST",body:JSON.stringify(b)}))
  const {vapid_public_key}=await (await call({action:"settings"})).json()
  assert.equal(vapid_public_key.length,87)
  const pair=await crypto.subtle.generateKey({name:"ECDH",namedCurve:"P-256"},true,["deriveBits"])
  const endpoint="https://web.push.apple.com/example"
  const subscription={endpoint,keys:{auth:Buffer.alloc(16).toString("base64url"),p256dh:Buffer.from(await crypto.subtle.exportKey("raw",pair.publicKey)).toString("base64url")}}
  const now=new Date()
  const schedule={action:"save",days:127,minute:now.getUTCHours()*60+now.getUTCMinutes(),timezone:"UTC",skip:true,subscription}
  assert.equal((await call(schedule)).status,200)
  assert.equal((await call({...schedule,subscription:{...subscription,endpoint:"https://example.org"}})).status,400)
  let calls=0
  t.mock.method(globalThis,"fetch",async(url,init)=>{
    assert.equal(url,endpoint)
    assert.ok(init.body.byteLength)
    calls++
    return new Response(null,{status:calls===1?201:410})
  })
  assert.equal((await call({action:"test",endpoint})).status,200)
  db.prepare("INSERT INTO items VALUES('streak-v1:guest:days',?,1)").run(String(Math.floor(+now/86400000)))
  await progress.alarm()
  assert.equal(calls,1)
  await call({action:"settings",endpoint,timezone:"America/New_York"})
  assert.equal(JSON.parse(db.prepare("SELECT value FROM reminders").get().value).timezone,"America/New_York")
  await call({action:"test",endpoint})
  assert.equal((await (await call({action:"settings",endpoint})).json()).enabled,false)
})

test("submission link validates profile, verdict and slug, and credits the actual day once",async t=>{
  const db=new DatabaseSync(":memory:")
  const p=new Progress({storage:{sql:{exec:(q,...args)=>db.prepare(q).all(...args)}}})
  const submit=link=>p.fetch(new Request("https://example.org/submission",{method:"POST",body:JSON.stringify({link})}))
  const link="https://leetcode.com/problems/two-sum/submissions/123/?envType=test"
  assert.equal((await submit(link)).status,409)
  p.save({username:"demo",zone:"America/New_York"})
  const item={titleSlug:"two-sum",title:"Two Sum"}
  const detail={question:item,statusCode:10,user:{username:"demo"},timestamp:Date.parse("2026-01-02T02:00:00Z")/1000}
  t.mock.method(globalThis,"fetch",async(url,opts)=>{
    assert.equal(url,"https://leetcode.com/graphql")
    const {variables}=JSON.parse(opts.body)
    return Response.json({data:variables.id?{submissionDetails:detail}:{recentAcSubmissionList:[{...item,id:"123",timestamp:detail.timestamp}]}})
  })
  assert.equal((await submit("https://example.org/submissions/detail/123")).status,400)
  assert.equal((await submit(link.replace("two-sum","three-sum"))).status,422)
  detail.user.username="other"
  assert.equal((await submit(link)).status,403)
  detail.user.username="demo"
  detail.statusCode=11
  assert.equal((await submit(link)).status,422)
  assert.equal(p.profile().days,undefined)
  detail.statusCode=10
  assert.equal((await (await submit(link)).json()).problem.slug,"two-sum")
  detail.user=null
  assert.equal((await submit("https://leetcode.com/submissions/detail/123/")).status,200)
  assert.equal((await submit("https://leetcode.com/submissions/detail/124/")).status,422)
  assert.deepEqual(p.profile().days,[Date.parse("2026-01-01")/86400000])
  assert.equal(p.profile().recent.length,1)
})
