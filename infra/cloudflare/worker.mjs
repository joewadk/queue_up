export {Progress} from "./progress.mjs";
const login = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Unlock Queue Up</title>
<style>
body{background:#f8f9f6;color:#162922;font:17px system-ui;margin:12vh auto;padding:24px;max-width:360px}
input,button{display:block;width:100%;box-sizing:border-box;font:inherit;padding:14px;border:1px solid #cad6ce;border-radius:14px;margin:12px 0}
button{background:#11634f;color:white;font-weight:600}
</style>
<h1>Queue Up</h1><form action="/unlock" method="post">
<label>Private access code<input name="code" type="password" autocomplete="current-password" required></label>
<button>Unlock practice</button></form></html>`;

const headers = {"Cache-Control":"private, no-store","Referrer-Policy":"same-origin","X-Frame-Options":"DENY"};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!env.ACCESS_CODE || !env.SESSION_KEY) return new Response(null,{status:503,headers});
    if (url.protocol !== "https:" && url.hostname !== "127.0.0.1") {
      url.protocol = "https:";
      return Response.redirect(url.href, 308);
    }
    const cookie = "__Host-queue=" + env.SESSION_KEY;
    const unlock = request.method === "POST" && url.pathname === "/unlock";
    const next = unlock ? url.searchParams.get("next") : null;
    const story = url.searchParams.get("story");
    const target = next && /^\/app\/(widget|update|\?story=[a-z0-9-]{1,64})$/.test(next) ? next :
      url.pathname === "/app/update" ? "/app/update" :
      url.pathname === "/app/widget" ? "/app/widget" :
      url.pathname === "/app/" && story && /^[a-z0-9-]{1,64}$/i.test(story) ? "/app/?story=" + story : "/app/";
    if (unlock && request.headers.get("Origin") === url.origin &&
        request.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded")) {
      const form = await request.formData();
      if (form.get("code") === env.ACCESS_CODE) {
        return new Response(null,{status:303,headers:{...headers,Location:target,
          "Set-Cookie":cookie+"; Secure; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000"}});
      }
    }
    const authorized = request.headers.get("Cookie")?.split(/;\s*/).includes(cookie);
    if(env.PROGRESS && ["/summary","/claim","/pair","/sync","/copies","/leetcode","/push","/submission"].includes(url.pathname)){
      const read = ["/copies","/summary"].includes(url.pathname);
      if(request.method !== (read?"GET":"POST"))return new Response(null,{status:405,headers});
      if(!["/summary","/claim"].includes(url.pathname) && (!authorized ||
        (!read && request.headers.get("Origin")!==url.origin)))return new Response(null,{status:401,headers});
      return env.PROGRESS.get(env.PROGRESS.idFromName("private")).fetch(request);
    }
    if (!authorized || unlock) {
      const page = request.headers.get("Accept")?.includes("text/html");
      return new Response(page ? login.replace('action="/unlock"', 'action="/unlock?next=' + encodeURIComponent(target) + '"') + (unlock ? "<p>Invalid code.</p>" : "") : null, {
        status:401,headers:{...headers,"Content-Type":"text/html; charset=utf-8"}
      });
    }
    if(url.pathname==="/app/update"){
      return new Response(updatePage,{headers:{...headers,"Content-Type":"text/html; charset=utf-8"}});
    }
    if(url.pathname.startsWith("/v1/")){
      return Response.json({error:"This version needs an update. Close Queue Up and reopen it online, then tap Queue."},{status:410,headers});
    }
    if (url.pathname === "/" || url.pathname === "/app") return Response.redirect(url.origin+"/app/",302);
    if (!url.pathname.startsWith("/app/") || !["GET","HEAD"].includes(request.method)) {
      return Response.json({error:"Unknown Queue Up route. Open /app/ to continue."},{status:404,headers});
    }
    const asset = await env.ASSETS.fetch(request);
    const response = new Response(asset.body,asset);
    for (const [key,value] of Object.entries(headers)) response.headers.set(key,value);
    return response;
  }
};

const updatePage = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Update Queue Up</title>
<style>body{background:#f8f9f6;color:#162922;font:18px system-ui;max-width:420px;margin:16vh auto;padding:24px}a{color:#11634f}</style>
<h1>Queue Up</h1><p id="message">Updating offline practice…</p>
<a hidden href="/app/update">Try again</a>
<script>
(async()=>{
  const sw=navigator.serviceWorker;
  const registration=await sw.register("/app/service-worker.js",{updateViaCache:"none"});
  await registration.update();
  for(let i=0;i<60;i++){
    const ready=await new Promise(resolve=>{
      const port=new MessageChannel();
      port.port1.onmessage=e=>resolve(Number(String(e.data).split("-v").pop())>=18);
      sw.controller?.postMessage({type:"queue-version"},[port.port2]);
      setTimeout(()=>resolve(false),500);
    });
    if(ready)return location.replace("/app/#queue");
  }
  throw Error();
})().catch(()=>{
  document.querySelector("#message").textContent="Update paused. Check your connection and retry. Your saved practice is still on this device.";
  document.querySelector("a").hidden=false;
});
</script></html>`;
