import test from "node:test";
import assert from "node:assert/strict";
import worker,{normalize} from "./worker.mjs";
const sample={type:"film",language:"fr",subject:"Titre",details:"Description",sources:"",record:"/films/example/",token:"test",consent:true};
test("valid input",()=>assert.equal(normalize(sample).subject,"Titre"));
test("invalid fields fail closed",()=>{for(const bad of [{consent:false},{type:"invalid"},{subject:" "},{details:"a".repeat(8001)},{record:"https://evil.example"}])assert.throws(()=>normalize({...sample,...bad}));});
test("private queue denies anonymous access",async()=>{const r=await worker.fetch(new Request("https://contributions.filmada.org/editor/"),{});assert.equal(r.status,403);});
test("wrong origin cannot submit",async()=>{const r=await worker.fetch(new Request("https://contributions.filmada.org/submit",{method:"POST",headers:{Origin:"https://evil.example"}}),{});assert.equal(r.status,404);});
test("unconfigured service cannot accept submissions",async()=>{const r=await worker.fetch(new Request("https://contributions.filmada.org/config",{headers:{Origin:"https://filmada.org"}}),{});assert.equal(r.status,503);});

test("authenticated review handles opaque origins with session-bound CSRF, rejects forged and cross-site requests",async()=>{
  const pair=await crypto.subtle.generateKey({name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:"SHA-256"},true,["sign","verify"]);
  const jwk={...await crypto.subtle.exportKey("jwk",pair.publicKey),kid:"test-key"};
  const encode=v=>Buffer.from(JSON.stringify(v)).toString("base64url");
  const now=Math.floor(Date.now()/1000);
  const unsigned=encode({alg:"RS256",kid:"test-key"})+"."+encode({iss:"https://test.cloudflareaccess.com",aud:["test-aud"],exp:now+3600,email:"editor@example.test"});
  const token=unsigned+"."+Buffer.from(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",pair.privateKey,new TextEncoder().encode(unsigned))).toString("base64url");
  const id="1d0a3cf2-fa1f-4788-85ee-c63f276a54a5";
  let status="pending",writes=0;
  const env={ACCESS_TEAM_DOMAIN:"test.cloudflareaccess.com",ACCESS_AUD:"test-aud",EDITOR_EMAILS:"editor@example.test",DB:{prepare(sql){return {bind(...args){return {async all(){return {results:args[0]===status?[{id,subject:"Test",type:"film",language:"fr",details:"<script>",sources:"",record:"",created_at:"now"}]:[]}},async run(){assert.match(sql,/^UPDATE submissions/);if(args[5]!==id||args[6]!==status)return {meta:{changes:0}};status=args[0];writes++;return {meta:{changes:1}}}}}}}}};
  const realFetch=globalThis.fetch;
  globalThis.fetch=async url=>{assert.equal(url,"https://test.cloudflareaccess.com/cdn-cgi/access/certs");return Response.json({keys:[jwk]});};
  try{
    const host="https://contributions.filmada.org",auth={"Cf-Access-Jwt-Assertion":token};
    const page=await worker.fetch(new Request(host+"/editor/",{headers:auth}),env);
    assert.equal(page.status,200);assert.equal(page.headers.get("Referrer-Policy"),"same-origin");
    const html=await page.text();assert.ok(html.includes("&lt;script&gt;"));const csrf=html.match(/name="csrf" value="([a-f0-9]{64})"/)[1];
    const post=(origin,csrfValue,site="same-origin",row=id)=>worker.fetch(new Request(host+"/editor/review",{method:"POST",headers:{...auth,Origin:origin,"Sec-Fetch-Site":site,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({id:row,previous:"pending",status:"rejected",note:"test",csrf:csrfValue})}),env);
    assert.equal((await post("null","bad")).status,403);
    assert.equal((await post("https://evil.example",csrf)).status,403);
    assert.equal((await post("null",csrf,"cross-site")).status,403);
    assert.equal((await post("null",csrf,"same-origin","aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa")).status,403);
    assert.equal(writes,0);
    assert.equal((await post("null",csrf)).status,303);
    assert.equal(status,"rejected");assert.equal(writes,1);
    assert.equal((await post(host,csrf)).status,409);
    assert.equal(writes,1);
  }finally{globalThis.fetch=realFetch;}
});
