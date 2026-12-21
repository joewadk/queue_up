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
