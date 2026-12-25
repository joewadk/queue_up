import {buildPushPayload} from "@block65/webcrypto-web-push"

export function validEndpoint(endpoint){
  try{
    const url=new URL(endpoint)
    return url.protocol==="https:" && !url.port && !url.username && !url.password &&
      /^(web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$/.test(url.hostname)
  }catch{return false}
}

export async function keys(sql,origin){
  const read=()=>[...sql.exec("SELECT value FROM signing WHERE id=1")][0]?.value
  if(!read()){
    const pair=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"])
    const raw=await crypto.subtle.exportKey("raw",pair.publicKey)
    const publicKey=btoa(String.fromCharCode(...new Uint8Array(raw))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"")
    const {d:privateKey}=await crypto.subtle.exportKey("jwk",pair.privateKey)
    sql.exec("INSERT OR IGNORE INTO signing VALUES(1,?)",JSON.stringify({publicKey,privateKey,subject:origin}))
  }
  return JSON.parse(read())
}

export function due(p,now){
  const fields=new Intl.DateTimeFormat("en-GB",{timeZone:p.timezone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(now)
  const {year,month,day,hour,minute}=Object.fromEntries(fields.map(x=>[x.type,x.value]))
  const date=Date.UTC(+year,+month-1,+day)
  if(!(p.days & (1<<new Date(date).getUTCDay())))return
  const slot=[p.minute,p.second].find(n=>Number.isInteger(n)&&+hour*60 + +minute===n)
  if(slot!==undefined && p.last!==date+"/"+slot)return {day:date/86400000,id:date+"/"+slot}
}

export async function deliver(sql,record,body){
  const {subscription}=record
  const vapid=JSON.parse(sql.exec("SELECT value FROM signing WHERE id=1").one().value)
  const init=await buildPushPayload({data:JSON.stringify({title:"Queue Up",body,url:"/app/"}),options:{ttl:1800}},subscription,vapid)
  const response=await fetch(subscription.endpoint,{...init,redirect:"error",signal:AbortSignal.timeout(10000)})
  if([404,410].includes(response.status))sql.exec("DELETE FROM reminders WHERE endpoint=?",subscription.endpoint)
  return response.ok
}
