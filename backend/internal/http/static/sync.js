const practiceSync = (() => {
  const eligible = /^(?:(?:notes|practice-v1|interview-v1|solved):guest:[a-z0-9_-]{1,100}|streak-v1:guest:days|(?:resume|mode):guest:latest)$/i;
  let timer, busy=false, started=false;
  function changed(k){
    if(!eligible.test(k)) return;
    localStorage.setItem("dirty:"+k,"1");
    if(started) schedule();
  }
  function schedule(){
    clearTimeout(timer);
    timer=setTimeout(sync,1800);
  }
  async function sync(){
    if(busy || !started) return;
    const status=$("syncState");
    if(!navigator.onLine){status.textContent="Offline · saved here";return;}
    busy=true;
    try {
      const changes=Object.keys(localStorage).filter(k=>eligible.test(k) &&
        (storage.get("dirty:"+k)||!storage.get("rev:"+k))).slice(0,100)
        .map(k=>({k,v:storage.get(k),rev:Number(storage.get("rev:"+k))}));
      const since=Number(storage.get("syncCursor"));
      const res=await fetch("/sync",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({changes,since}),signal:AbortSignal.timeout(15000)});
      $("syncLogin").hidden=res.status!==401;
      if(!res.ok) throw Error();
      const {rows,revision,conflicts,leetcode}=await res.json();
      if(leetcode){
        storage.set("lc-cache",JSON.stringify(leetcode))
        render(leetcode)
      }
      let refresh=false, resume=false, retry=false;
      for(const {k,v,rev} of rows){
        const sent=changes.find(c=>c.k===k);
        const before=storage.get(k);
        if(storage.get("dirty:"+k) || (before!==null&&!storage.get("rev:"+k))){
          if(!sent || sent.v!==before){
            if(sent) localStorage.setItem("rev:"+k,String(rev));
            retry=true;
            continue;
          }
        }
        if(before!==v){
          localStorage.setItem(k,v);
          if(k.endsWith(":"+current.id)&&!k.startsWith("solved:")) refresh=true;
          if(k==="resume:guest:latest") resume=true;
        }
        localStorage.setItem("rev:"+k,String(rev));
        localStorage.removeItem("dirty:"+k);
      }
      localStorage.setItem("syncCursor",String(revision));
      const [date,id]=(storage.get("resume:guest:latest")||"").split("/");
      const follow=resume && !location.search.includes("story=") && date===today() &&
        !document.querySelector("textarea:focus,input:focus,dialog[open]") && !runner;
      if(refresh || follow) displayStory(follow?id:current.id);
      updateStreak();
      status.textContent="Synced · "+new Date().toLocaleTimeString([], {hour:"numeric",minute:"2-digit"});
      if(conflicts.length) localStorage.setItem("hasCopies","1");
      $("syncCopies").hidden=!storage.get("hasCopies");
      if(retry || changes.length===100) schedule();
    } catch {status.textContent="Saved locally · sync pending";}
    finally {busy=false;}
  }
  function history(){
    try{return JSON.parse(storage.get("lc-cache"))||{}}catch{return {}}
  }
  function render(p=history()){
    if(!hosted)return
    if(document.activeElement!==$("usernameInput"))$("usernameInput").value=p.username||""
    $("refreshButton").hidden=!p.username
    $("unlinkLC").hidden=!p.username
    if($("submissionForm")) $("submissionForm").hidden=!p.username
    $("queueSync").textContent=p.username?
      p.username+" · "+(p.error?"Check failed. Retrying automatically. ":"")+
      (p.checked?"Last checked "+new Date(p.checked).toLocaleString():"Waiting for LeetCode")+
      (p.checked&&!p.recent?.length?" · No recent accepts. Check your username.":""):
      "Connect a public profile to check the latest 20 accepted submissions every 30 minutes."
    $("historyPanel").classList.toggle("hidden",!p.recent?.length)
    $("historyList").replaceChildren(...(p.recent||[]).map(r=>{
      const li=document.createElement("li")
      li.textContent=r.title+" · "+new Date(r.ts).toLocaleDateString()
      return li
    }))
  }
  async function link(username){
    $("queueSync").textContent="Checking LeetCode…"
    try{
      const r=await fetch("/leetcode",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({username,zone:zone()})})
      if(!r.ok)throw Error()
      const p=await r.json()
      storage.set("lc-cache",JSON.stringify(p))
      render(p)
      updateStreak()
    }catch{$("queueSync").textContent="Couldn’t connect. Check your connection and unlock sync."}
  }
  const hosted=location.hostname.endsWith(".workers.dev")
  function start(){
    if(started || !location.hostname.endsWith(".workers.dev") || state.userId) return;
    started=true;
    addEventListener("online",sync);
    addEventListener("offline",sync);
    document.addEventListener("visibilitychange",sync);
    setInterval(()=>{if(!document.hidden) sync();},60000);
    sync();
  }
  return {changed,start,hosted,render,history,link};
})();
