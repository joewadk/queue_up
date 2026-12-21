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
    if (unlock && request.headers.get("Origin") === url.origin &&
        request.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded")) {
      const form = await request.formData();
      if (form.get("code") === env.ACCESS_CODE) {
        return new Response(null,{status:303,headers:{...headers,Location:"/app/",
          "Set-Cookie":cookie+"; Secure; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000"}});
      }
    }
    const authorized = request.headers.get("Cookie")?.split(/;\s*/).includes(cookie);
    if (!authorized || unlock) {
      const page = request.headers.get("Accept")?.includes("text/html");
      return new Response(page ? login + (unlock ? "<p>Invalid code.</p>" : "") : null, {
        status:401,headers:{...headers,"Content-Type":"text/html; charset=utf-8"}
      });
    }
    if (url.pathname === "/" || url.pathname === "/app") return Response.redirect(url.origin+"/app/",302);
    if (!url.pathname.startsWith("/app/") || !["GET","HEAD"].includes(request.method)) {
      return Response.json({error:"Only offline practice is hosted."},{status:404,headers});
    }
    const asset = await env.ASSETS.fetch(request);
    const response = new Response(asset.body,asset);
    for (const [key,value] of Object.entries(headers)) response.headers.set(key,value);
    return response;
  }
};
