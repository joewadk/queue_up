const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}
const json=(data,status=200)=>Response.json(data,{headers,status})
const days=s=>String(s||"").split(",").map(Number).filter(n=>Number.isInteger(n)&&n>0&&n<100000)
export class Progress {
  constructor(ctx){
    this.store=ctx.storage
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
  async alarm(){
    const p=this.profile()
    if(!p.username)return
    await this.store.setAlarm(Date.now()+30*60000)
    await this.poll(p)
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
    if(active.username===p.username && active.attempt===p.attempt)this.save(p)
  }
  async fetch(req){
    const path=new URL(req.url).pathname
    const sql=(...q)=>this.sql.exec(...q)
    const auth=id=>[...sql("SELECT * FROM auth WHERE id=?",id)][0]
    if(path==="/leetcode"){
      const {username,zone}=await req.json()
      if(username===""){
        this.save({})
        await this.store.deleteAlarm()
        return json({})
      }
      if(typeof username!=="string"||!/^[a-zA-Z0-9_-]{1,32}$/.test(username))return json({},400)
      try{new Intl.DateTimeFormat("en",{timeZone:zone})}catch{return json({},400)}
      const old=this.profile()
      const p=old.username===username && old.zone===zone?old:{username,zone}
      this.save(p)
      await this.store.setAlarm(Date.now()+30*60000)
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
