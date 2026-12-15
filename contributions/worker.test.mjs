import test from "node:test";
import assert from "node:assert/strict";
import worker,{normalize} from "./worker.mjs";
const sample={type:"film",language:"fr",subject:"Titre",details:"Description",sources:"",record:"/films/example/",token:"test",consent:true};
test("valid input",()=>assert.equal(normalize(sample).subject,"Titre"));
test("invalid fields fail closed",()=>{for(const bad of [{consent:false},{type:"invalid"},{subject:" "},{details:"a".repeat(8001)},{record:"https://evil.example"}])assert.throws(()=>normalize({...sample,...bad}));});
test("private queue denies anonymous access",async()=>{const r=await worker.fetch(new Request("https://contributions.filmada.org/editor/"),{});assert.equal(r.status,403);});
test("wrong origin cannot submit",async()=>{const r=await worker.fetch(new Request("https://contributions.filmada.org/submit",{method:"POST",headers:{Origin:"https://evil.example"}}),{});assert.equal(r.status,404);});
test("unconfigured service cannot accept submissions",async()=>{const r=await worker.fetch(new Request("https://contributions.filmada.org/config",{headers:{Origin:"https://filmada.org"}}),{});assert.equal(r.status,503);});
