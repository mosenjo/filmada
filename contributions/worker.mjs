const ORIGINS = new Set(["https://filmada.org","https://www.filmada.org"]);
const TYPES = new Set(["person","film","organisation","opportunity","history","other"]);
const HOST = "https://contributions.filmada.org";
const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const headers = {"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
function json(data,status=200,origin) { return new Response(JSON.stringify(data),{status,headers:{...headers,"Content-Type":"application/json; charset=utf-8",...(ORIGINS.has(origin)?{"Access-Control-Allow-Origin":origin,"Vary":"Origin"}:{})}}); }
export function normalize(value) {
  if (!value || typeof value!=="object" || !TYPES.has(value.type) || !["fr","en"].includes(value.language) || value.consent!==true) throw Error("invalid");
  const field=(name,max,required=false)=>{const s=value[name];if(typeof s!=="string" || s.length>max || (required&&!s.trim()))throw Error("invalid");return s.trim();};
  const record=field("record",300);
  if(record && !/^\/(?:en\/)?(people|films)\/[a-z0-9-]+\/$/.test(record))throw Error("invalid");
  return {type:value.type,language:value.language,subject:field("subject",200,true),details:field("details",8000,true),sources:field("sources",4000),record,token:field("token",2048,true)};
}
function bytes(s){return Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));}
async function editor(request,env){
  try {
    if(!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(env.ACCESS_TEAM_DOMAIN||"") || !env.ACCESS_AUD)return null;
    const token=request.headers.get("Cf-Access-Jwt-Assertion")||"";
    const parts=token.split(".");if(parts.length!==3||token.length>16000)return null;
    const head=JSON.parse(new TextDecoder().decode(bytes(parts[0]))), payload=JSON.parse(new TextDecoder().decode(bytes(parts[1])));
    const issuer="https://"+env.ACCESS_TEAM_DOMAIN, now=Math.floor(Date.now()/1000);
    if(head.alg!=="RS256"||typeof head.kid!=="string"||payload.iss!==issuer||!Array.isArray(payload.aud)||!payload.aud.includes(env.ACCESS_AUD)||!Number.isFinite(payload.exp)||payload.exp<=now||(payload.nbf!==undefined&&(!Number.isFinite(payload.nbf)||payload.nbf>now))||typeof payload.email!=="string")return null;
    const res=await fetch(issuer+"/cdn-cgi/access/certs");if(!res.ok)return null;
    const jwk=(await res.json()).keys.find(k=>k.kid===head.kid&&k.kty==="RSA");if(!jwk)return null;
    const key=await crypto.subtle.importKey("jwk",jwk,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
    if(!await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,bytes(parts[2]),new TextEncoder().encode(parts[0]+"."+parts[1])))return null;
    const allowed=(env.EDITOR_EMAILS||"").split(",").map(e=>e.trim().toLowerCase());
    return allowed.includes(payload.email.toLowerCase())?payload.email:null;
  }catch{return null;}
}
// Bind each review form to the verified Access session and the row's current state.
const reviewBytes = (id,state) => new TextEncoder().encode(JSON.stringify(["filmada-review-v1",id,state]));
async function reviewKey(request) {
  return crypto.subtle.importKey("raw",new TextEncoder().encode(request.headers.get("Cf-Access-Jwt-Assertion")),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
}
async function reviewToken(key,id,state) {
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC",key,reviewBytes(id,state))),b=>b.toString(16).padStart(2,"0")).join("");
}
async function validReviewToken(key,id,state,token) {
  if(!/^[a-f0-9]{64}$/.test(token||""))return false;
  return crypto.subtle.verify("HMAC",key,Uint8Array.from(token.match(/../g),v=>parseInt(v,16)),reviewBytes(id,state));
}
function page(body,status=200){return new Response('<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Filmada — Modération</title><style>body{background:#fff;color:#171717;font:16px/1.5 system-ui;max-width:850px;margin:2rem auto;padding:0 1rem}article{border-top:1px solid #ddd;padding:1.5rem 0}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}textarea{display:block;width:100%;box-sizing:border-box}button{padding:.6rem;margin:.5rem 0}a{color:inherit}</style><main>'+body+'</main></html>',{status,headers:{...headers,"Referrer-Policy":"same-origin","Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});}
async function handle(request,env){
  const url=new URL(request.url),origin=request.headers.get("Origin");
  if(url.origin!==HOST)return json({error:"not_found"},404);
  if(url.pathname==="/config"&&request.method==="GET"&&ORIGINS.has(origin))return env.TURNSTILE_SITE_KEY&&env.TURNSTILE_SECRET&&env.DB?json({sitekey:env.TURNSTILE_SITE_KEY},200,origin):json({error:"unavailable"},503,origin);
  if(url.pathname==="/submit"&&ORIGINS.has(origin)){
    if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{...headers,"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST","Access-Control-Allow-Headers":"Content-Type","Vary":"Origin"}});
    if(request.method!=="POST"||!request.headers.get("Content-Type")?.startsWith("application/json"))return json({error:"invalid"},400,origin);
    if(!env.TURNSTILE_SECRET||!env.DB)return json({error:"unavailable"},503,origin);
    const reader=request.body?.getReader();if(!reader)return json({error:"invalid"},400,origin);
    let length=0,chunks=[];while(true){const {value,done}=await reader.read();if(done)break;length+=value.length;if(length>64000){await reader.cancel();return json({error:"too_large"},413,origin);}chunks.push(value);}
    let v;try{const all=new Uint8Array(length);let offset=0;for(const c of chunks){all.set(c,offset);offset+=c.length;}v=normalize(JSON.parse(new TextDecoder().decode(all)));}catch{return json({error:"invalid"},400,origin);}
    const verification=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:v.token})});
    const result=await verification.json();if(!verification.ok||!result.success||result.action!=="contribute"||result.hostname!==new URL(origin).hostname)return json({error:"verification"},403,origin);
    const id=crypto.randomUUID();
    await env.DB.prepare("INSERT INTO submissions(id,type,language,subject,details,sources,record) VALUES(?,?,?,?,?,?,?)").bind(id,v.type,v.language,v.subject,v.details,v.sources,v.record).run();
    return json({id},201,origin);
  }
  if(url.pathname.startsWith("/editor/")){
    const email=await editor(request,env);if(!email||!env.DB)return page("<h1>Accès refusé</h1>",403);
    if(url.pathname==="/editor/"&&request.method==="GET"){
      const state=["pending","approved","rejected","published"].includes(url.searchParams.get("state"))?url.searchParams.get("state"):"pending";
      const after=url.searchParams.get("after")||"";
      const rows=(await env.DB.prepare("SELECT * FROM submissions WHERE status=? AND id>? ORDER BY id LIMIT 26").bind(state,after).all()).results;
      const key=await reviewKey(request);
      const list=(await Promise.all(rows.slice(0,25).map(async r=>'<article><h2>'+esc(r.subject)+'</h2><p>'+esc(r.type)+' · '+esc(r.language)+' · '+esc(r.created_at)+' · '+esc(r.id)+'</p><pre>'+esc(r.details)+'</pre><h3>Sources / fiche</h3><pre>'+esc(r.sources)+'\n'+esc(r.record)+'</pre><p>'+esc(r.review_note)+'</p>'+(state==="pending"||state==="approved"?'<form method="post" action="/editor/review"><input type="hidden" name="csrf" value="'+await reviewToken(key,r.id,state)+'"><input type="hidden" name="id" value="'+esc(r.id)+'"><input type="hidden" name="previous" value="'+state+'"><label>Note éditoriale (sans coordonnées privées)<textarea name="note" maxlength="4000">'+esc(r.review_note)+'</textarea></label>'+(state==="pending"?'<button name="status" value="approved">Approuver</button> <button name="status" value="rejected">Refuser</button>':'<label>Référence de publication (commit GitHub)<input name="publication" maxlength="40" pattern="[a-f0-9]{40}" required></label><button name="status" value="published">Marquer publié</button>')+'</form>':'')+'</article>'))).join("");
      return page('<h1>Filmada — Modération</h1><p>'+esc(email)+'</p><nav>'+["pending","approved","rejected","published"].map(s=>'<a href="/editor/?state='+s+'"'+(s===state?' aria-current="page"':'')+'>'+({"pending":"En attente","approved":"Approuvées","rejected":"Refusées","published":"Publiées"}[s])+'</a>').join(" · ")+'</nav>'+ (list||'<p>Aucune contribution.</p>')+(rows.length>25?'<a href="/editor/?state='+state+'&amp;after='+esc(rows[24].id)+'">Suivant</a>':''));
    }
    if(url.pathname==="/editor/review"&&request.method==="POST"){
      if((origin!==null&&origin!=="null"&&origin!==HOST)||request.headers.get("Sec-Fetch-Site")==="cross-site"||!request.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded"))return page("<h1>Requête refusée</h1>",403);
      const raw=await request.text();if(raw.length>24000)return page("<h1>Requête trop longue</h1>",413);
      const f=new URLSearchParams(raw),id=f.get("id")||"",previous=f.get("previous"),status=f.get("status"),note=f.get("note")||"",publication=f.get("publication")||"";
      if(!/^[a-f0-9-]{36}$/.test(id)||note.length>4000||!((previous==="pending"&&["approved","rejected"].includes(status))||(previous==="approved"&&status==="published"&&/^[a-f0-9]{40}$/.test(publication))))return page("<h1>Requête invalide</h1>",400);
      if(!await validReviewToken(await reviewKey(request),id,previous,f.get("csrf")))return page('<h1>Requête refusée</h1><p>Rechargez la <a href="/editor/">file de modération</a> avant de réessayer.</p>',403);
      const updated=await env.DB.prepare("UPDATE submissions SET status=?,review_note=?,reviewed_by=?,reviewed_at=datetime('now'),publication_ref=? WHERE id=? AND status=?").bind(status,note,email,publication,id,previous).run();
      if(updated.meta.changes!==1)return page("<h1>Contribution déjà modifiée</h1>",409);
      return new Response(null,{status:303,headers:{...headers,Location:"/editor/?state="+status}});
    }
  }
  return json({error:"not_found"},404,origin);
}
export default {async fetch(request,env){try{return await handle(request,env);}catch{return json({error:"unavailable"},503,request.headers.get("Origin"));}},async scheduled(event,env,ctx){ctx.waitUntil(env.DB.prepare("DELETE FROM submissions WHERE status IN ('rejected','published') AND reviewed_at < datetime('now','-90 days')").run());}};
