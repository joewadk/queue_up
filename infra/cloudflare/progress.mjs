import {keys,validEndpoint,due,deliver} from "./push.mjs"
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}
const json=(data,status=200)=>Response.json(data,{headers,status})
const days=s=>String(s||"").split(",").map(Number).filter(n=>Number.isInteger(n)&&n>0&&n<100000)
export class Progress {
  constructor(ctx){
    this.store=ctx.storage
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS reminders(endpoint TEXT PRIMARY KEY,value TEXT)")
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS signing(id INTEGER PRIMARY KEY,value TEXT)")
    this.sql=ctx.storage.sql
    this.sql.exec("CREATE TABLE IF NOT EXISTS lc (id INTEGER PRIMARY KEY, value TEXT)")

    this.sql.exec("CREATE TABLE IF NOT EXISTS items (k TEXT PRIMARY KEY,v TEXT,rev INTEGER)")
    this.sql.exec("CREATE TABLE IF NOT EXISTS copies (k TEXT,v TEXT,stamp INTEGER)")
    this.sql.exec("CREATE TABLE IF NOT EXISTS auth (id TEXT PRIMARY KEY,token TEXT,expires INTEGER)")
  }
  profile(){
    return JSON.parse([...this.sql.exec("SELECT value FROM lc WHERE id=1")][0]?.value||"{}")
  }
  save(profile){
    this.sql.exec("INSERT OR REPLACE INTO lc VALUES(1,?)",JSON.stringify(profile))
  }
  async reschedule(){
    if([...this.sql.exec("SELECT 1 FROM reminders LIMIT 1")].length)
      return this.store.setAlarm((Math.floor(Date.now()/60000)+1)*60000)
    if(this.profile().username)return this.store.setAlarm(Date.now()+1800000)
    return this.store.deleteAlarm()
  }
  async alarm(){
    const now=Date.now()
    await this.reschedule()
    const pending=[]
    for(const row of this.sql.exec("SELECT value FROM reminders")){
      const r=JSON.parse(row.value)
      const slot=due(r,now)
      if(slot) pending.push({r,slot,value:row.value})
    }
    const p=this.profile()
    if(p.username && (pending.length || now-p.attempt>=1800000 || !p.attempt))await this.poll(p)
    const activity=new Set([...days([...this.sql.exec("SELECT v FROM items WHERE k='streak-v1:guest:days'")][0]?.v),...(this.profile().days||[])])
    for(const {r,slot,value} of pending){
      const endpoint=r.subscription.endpoint
      if(![...this.sql.exec("SELECT 1 FROM reminders WHERE endpoint=? AND value=?",endpoint,value)].length)continue
      r.last=slot.id
      this.sql.exec("UPDATE reminders SET value=? WHERE endpoint=?",JSON.stringify(r),endpoint)
      if(r.skip && activity.has(slot.day))continue
      const resume=[...this.sql.exec("SELECT v FROM items WHERE k='resume:guest:latest'")][0]?.v
      let streak=0
      while(activity.has(slot.day-1-streak))streak++
      const body=resume?.startsWith(new Date(slot.day*86400000).toISOString().slice(0,10)+"/") ?
        "Pick up where you left off in today’s practice." :
        streak ? "Keep your "+streak+"-day streak going. Today’s interview is ready." : "Ready for today’s interview?"
      try{await deliver(this.sql,r,body)}catch{console.warn("Push delivery failed")}
    }
  }
  async push(req){
    const b=await req.json()
    const {publicKey}=await keys(this.sql,new URL(req.url).origin)
    const endpoint=b.subscription?.endpoint||b.endpoint||""
    const saved=JSON.parse([...this.sql.exec("SELECT value FROM reminders WHERE endpoint=?",endpoint)][0]?.value||"null")
    if(b.action==="settings" && saved && b.timezone && b.timezone!==saved.timezone){
      try{new Intl.DateTimeFormat("en",{timeZone:b.timezone})}catch{return json({},400)}
      saved.timezone=b.timezone
      this.sql.exec("UPDATE reminders SET value=? WHERE endpoint=?",JSON.stringify(saved),endpoint)
    }
    if(b.action==="settings")return json({configured:true,enabled:!!saved,vapid_public_key:publicKey,
      minute:saved?.minute??540,second:saved?.second,skip:saved?.skip??true,days:saved?.days??62,timezone:b.timezone})
    if(b.action==="remove"){
      this.sql.exec("DELETE FROM reminders WHERE endpoint=?",endpoint)
      await this.reschedule()
      return json({})
    }
    if(b.action==="test" && saved){
      try{if(await deliver(this.sql,saved,"Reminders are working on this device."))return json({})}catch{}
      return json({error:"Test failed. Turn reminders off and enable them again."},502)
    }
    const valid=n=>Number.isInteger(n)&&n>=0&&n<1440
    if(b.action!=="save"||!validEndpoint(endpoint)||!b.subscription?.keys?.auth||!b.subscription.keys.p256dh||
      !valid(b.minute)||(b.second!=null&&!valid(b.second))||!Number.isInteger(b.days)||b.days<1||b.days>127)
      return json({error:"Invalid subscription or schedule."},400)
    try{new Intl.DateTimeFormat("en",{timeZone:b.timezone})}catch{return json({error:"Invalid time zone."},400)}
    this.sql.exec("INSERT OR REPLACE INTO reminders VALUES(?,?)",endpoint,JSON.stringify({...b,last:saved?.last}))
    await this.reschedule()
    return json({})
  }
  async poll(p){
    if(p.attempt && Date.now()-p.attempt<60000)return
    p.attempt=Date.now()
    this.save(p)
    try{
      const res=await fetch("https://leetcode.com/graphql",{
        method:"POST",headers:{"Content-Type":"application/json"},signal:AbortSignal.timeout(10000),
        body:JSON.stringify({query:"query RecentAcSubmissions($username: String!, $limit: Int!) { recentAcSubmissionList(username:$username,limit:$limit){title titleSlug timestamp} }",
          variables:{username:p.username,limit:20}})
      })
      if(!res.ok)throw Error()
      const body=await res.json()
      const rows=body.data?.recentAcSubmissionList
      if(body.errors?.length||!Array.isArray(rows))throw Error()
      const fmt=new Intl.DateTimeFormat("sv-SE",{timeZone:p.zone,year:"numeric",month:"2-digit",day:"2-digit"})
      const days=new Set(p.days||[])
      const accepted=p.accepted||{}
      const recent=[]
      const seen=new Set()
      for(const row of rows){
        const slug=row.titleSlug, ts=Number(row.timestamp)*1000
        if(typeof slug!=="string"||!/^[a-z0-9-]+$/.test(slug)||!Number.isFinite(ts)||ts<=0||ts>Date.now()+60000)continue
        const day=Date.parse(fmt.format(new Date(ts)))/86400000
        days.add(day)
        accepted[slug]=Math.max(day,accepted[slug]||0)
        if(!seen.has(slug))recent.push({slug,title:row.title,ts})
        seen.add(slug)
      }
      Object.assign(p,{days:[...days],accepted,recent,checked:Date.now(),error:false})
    }catch{p.error=true}
    const active=this.profile()
    if(active.username===p.username && active.attempt===p.attempt){
      p.days=[...new Set([...(active.days||[]),...(p.days||[])])]
      p.accepted ||= {}
      for(const [slug,day] of Object.entries(active.accepted||{}))p.accepted[slug]=Math.max(day,p.accepted[slug]||0)
      this.save(p)
    }
  }
  async submission(req){
    const {link}=await req.json().catch(()=>({}))||{}
    const profile=this.profile()
    if(!profile.username)return json({error:"Connect your LeetCode username in Queue first."},409)
    let url
    try{url=new URL(link)}catch{}
    const match=url?.pathname.match(/^\/(?:problems\/([a-z0-9-]+)\/submissions|submissions(?:\/detail)?)\/(\d{1,10})\/?$/)
    if(!match||!["https://leetcode.com","https://www.leetcode.com"].includes(url.origin)||url.username||url.password||+match[2]<1||+match[2]>2147483647)
      return json({error:"Paste a LeetCode submission link with its numeric ID."},400)
    const id=Number(match[2])
    const query=async(query,variables)=>{
      const response=await fetch("https://leetcode.com/graphql",{
        method:"POST",headers:{"Content-Type":"application/json"},signal:AbortSignal.timeout(8000),
        body:JSON.stringify({query,variables})
      })
      if(!response.ok)throw Error()
      return (await response.json()).data
    }
    let row
    try{
      const detail=(await query("query Submission($id:Int!){submissionDetails(submissionId:$id){statusCode timestamp user{username} question{title titleSlug}}}",{id}))?.submissionDetails
      if(detail?.user?.username && detail.user.username.toLowerCase()!==profile.username.toLowerCase())
        return json({error:"This submission belongs to a different LeetCode account."},403)
      if(detail?.statusCode!=null && Number(detail.statusCode)!==10)
        return json({error:"Only accepted submissions count. Check the verdict on LeetCode."},422)
      if(detail?.user?.username && Number(detail.statusCode)===10 && detail.question?.titleSlug)
        row={...detail.question,timestamp:detail.timestamp}
      else{
        const data=await query("query Recent($name:String!){recentAcSubmissionList(username:$name,limit:20){id title titleSlug timestamp}}",{name:profile.username})
        row=data?.recentAcSubmissionList?.find(item=>String(item.id)===String(id))
      }
    }catch{return json({error:"LeetCode is unavailable. Please retry shortly."},502)}
    const ts=Number(row?.timestamp)*1000
    const slug=row?.titleSlug
    if(!slug||!/^[a-z0-9-]+$/.test(slug)||!row.title||!Number.isFinite(ts)||ts<=0||ts>Date.now()+60000)
      return json({error:"Couldn’t verify this submission. Try a recent public accepted link."},422)
    if(match[1] && match[1]!==slug)return json({error:"The problem in this link differs from LeetCode’s record."},422)
    const p=this.profile()
    if(p.username!==profile.username)return json({error:"The linked account changed. Retry."},409)
    const day=Date.parse(new Intl.DateTimeFormat("sv-SE",{timeZone:p.zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(ts))/86400000
    p.days=[...new Set([...(p.days||[]),day])]
    p.accepted ||= {}
    p.accepted[slug]=Math.max(p.accepted[slug]||0,day)
    const problem={slug,title:row.title,ts}
    p.recent=[...(p.recent||[]),problem].sort((a,b)=>b.ts-a.ts).filter((v,i,a)=>a.findIndex(x=>x.slug===v.slug)===i).slice(0,20)
    this.save(p)
    return json({problem,profile:p})
  }
  async fetch(req){
    const path=new URL(req.url).pathname
    const sql=(...q)=>this.sql.exec(...q)
    const auth=id=>[...sql("SELECT * FROM auth WHERE id=?",id)][0]
    if(path==="/submission")return this.submission(req)
    if(path==="/push")return this.push(req)
    if(path==="/leetcode"){
      const {username,zone}=await req.json()
      if(username===""){
        this.save({})
        await this.reschedule()
        return json({})
      }
      if(typeof username!=="string"||!/^[a-zA-Z0-9_-]{1,32}$/.test(username))return json({},400)
      try{new Intl.DateTimeFormat("en",{timeZone:zone})}catch{return json({},400)}
      const old=this.profile()
      const p=old.username===username && old.zone===zone?old:{username,zone}
      this.save(p)
      await this.reschedule()
      await this.poll(p)
      return json(this.profile())
    }
    if(path==="/pair"){
      const code=crypto.randomUUID().replaceAll("-","").slice(0,12)
      sql("INSERT OR REPLACE INTO auth VALUES('pair',?,?)",code,Date.now()+600000)
      return json({code})
    }
    if(path==="/claim"){
      const pair=auth("pair")
      if(!pair || pair.expires<Date.now() || req.headers.get("Authorization")!=="Bearer "+pair.token)return json({},403)
      const token=crypto.randomUUID()
      sql("DELETE FROM auth WHERE id='pair'")
      sql("INSERT OR REPLACE INTO auth VALUES('widget',?,0)",token)
      return json({token})
    }
    if(path==="/summary"){
      const key=auth("widget")
      if(!key||req.headers.get("Authorization")!=="Bearer "+key.token)return json({},403)
      const profile=this.profile()
      const data=profile.username?{leetcodeDays:profile.days||[],accepted:profile.accepted||{}}:{}
      for(const {k,v} of sql("SELECT k,v FROM items WHERE k='streak-v1:guest:days' OR k LIKE 'solved:guest:%'")) {
        if(k.startsWith("solved:"))data[k.slice(13)]=Number(v)
        else data.days=days(v)
      }
      return json(data)
    }
    if(path==="/copies")return json([...sql("SELECT * FROM copies ORDER BY stamp DESC")])
    const {changes=[],since=0}=await req.json()
    if(!Array.isArray(changes)||changes.length>500||!Number.isSafeInteger(since))return json({},400)
    for(const row of changes){
      if(!row || !/^(?:(?:notes|practice-v1|interview-v1|solved):guest:[a-z0-9_-]{1,100}|streak-v1:guest:days|(?:resume|mode):guest:latest)$/i.test(row.k)
        ||typeof row.v!=="string"||row.v.length>120000||!Number.isSafeInteger(row.rev))return json({},400)
    }
    let revision=sql("SELECT COALESCE(MAX(rev),0) AS n FROM items").one().n
    const conflicts=[]
    for(const {k,v,rev} of changes){
      const prev=[...sql("SELECT * FROM items WHERE k=?",k)][0]
      let value=v
      if(k==="streak-v1:guest:days")value=[...new Set([...days(prev?.v),...days(v)])].sort().join(",")
      else if(k.startsWith("solved:"))value=String(Math.max(Number(prev?.v)||0,Number(v)||0))
      else if(prev && prev.rev!==rev && prev.v!==v){
        if(/^(notes|practice|interview)/.test(k)){
          sql("INSERT INTO copies VALUES(?,?,?)",k,v,Date.now())
          conflicts.push(k)
        }
        continue
      }
      if(prev?.v!==value)sql("INSERT OR REPLACE INTO items VALUES(?,?,?)",k,value,++revision)
    }
    const rows=[...sql("SELECT * FROM items WHERE rev>?",since)]
    for(const {k} of changes)if(!rows.some(r=>r.k===k))rows.push(sql("SELECT * FROM items WHERE k=?",k).one())
    return json({rows,revision,conflicts,leetcode:this.profile()})
  }
}
