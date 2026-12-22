import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { evaluateSyntheticAdmission, validateRepositoryRegistry, REGISTRY_PATH, sha256 } from "./complementary-admission.mjs";
const empty = () => ({schemaVersion:1,kind:"itqan-complementary-admission",realIntakeEnabled:false,sources:[],reviewers:[],reviews:[]});
function fixture(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"itqan-complementary-test-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const write=(rel,value)=>{
    const dest=path.join(root,rel);fs.mkdirSync(path.dirname(dest),{recursive:true});
    const bytes=typeof value==="string"?value:JSON.stringify(value);
    fs.writeFileSync(dest,bytes);return sha256(bytes);
  };
  write(REGISTRY_PATH,empty());
  const sourceId="TEST-SOURCE", prefix="source-materials/complementary/"+sourceId;
  const sourceSha256=write(prefix+"/source.pdf","TEST SOURCE BYTES (not a PDF)");
  const identity={sourceId,sourceSha256,pageCount:2,bibliographicReference:"TEST publication"};
  const rightsSha256=write(prefix+"/rights.json",{...identity,decision:"allow_synthetic_fixture"});
  const admissionSha256=write(prefix+"/admission.json",{...identity,rightsSha256,decision:"admit_synthetic_fixture"});
  const source={id:sourceId,sha256:sourceSha256,pageCount:2,bibliographicReference:identity.bibliographicReference,
    rightsStatus:"approved_for_synthetic_test",admissionStatus:"approved_for_synthetic_test",rightsSha256,admissionSha256};
  const reviewerId="TEST-REVIEWER";
  const qualificationSha256=write("source-materials/complementary/reviewers/"+reviewerId+".json",{reviewerId,qualified:true,scope:"synthetic-test"});
  const reviewer={id:reviewerId,qualified:true,qualificationSha256};
  const ep="public/content/evidence/complementary/"+sourceId+"/page-1";
  const pagePath=ep+"/full.png",cropPath=ep+"/position-1.png";
  const evidence={pagePath,pageSha256:write(pagePath,"TEST PAGE BYTES"),cropPath,cropSha256:write(cropPath,"TEST CROP BYTES"),
    pageSize:[100,100],cropRect:[10,10,40,40],derivation:"synthetic_fixture_only"};
  const arabicExact="TEST_e\u0301";
  const item={id:"TEST-ITEM",sourceId,sourceSha256,page:1,position:1,arabicExact,utf8Sha256:sha256(arabicExact),
    normalizationApplied:false,active:false,eligibleForActiveLesson:false,featureAnnotation:null,evidence};
  const reviews=[];
  for(const pass of [1,2]){
    const record={candidateId:item.id,pass,reviewerId,sourceId,sourceSha256,page:1,position:1,utf8Sha256:item.utf8Sha256,
      pageSha256:evidence.pageSha256,cropSha256:evidence.cropSha256,pageSize:evidence.pageSize,cropRect:evidence.cropRect,derivation:evidence.derivation,
      decision:"conforme",ambiguous:false,origin:"synthetic-test"};
    const rel=prefix+"/reviews/"+item.id+"-pass"+pass+".json";
    reviews.push({candidateId:item.id,pass,reviewerId,sha256:write(rel,record)});
  }
  const registry={mode:"synthetic-test",sources:[source],reviewers:[reviewer],reviews};
  const run=(items=[item],known=[])=>evaluateSyntheticAdmission({root,registry,items,known});
  return {root,write,source,reviewer,item,registry,run,prefix};
}
test("repository registry is empty and explicitly disabled",t=>{
  const f=fixture(t);assert.equal(validateRepositoryRegistry(f.root).status,"real_intake_disabled");
});
for(const [name,mutate] of [
  ["enable real intake",r=>r.realIntakeEnabled=true],
  ["register real source",r=>r.sources.push({id:"unapproved"})],
  ["register reviewer",r=>r.reviewers.push({})],
  ["register review",r=>r.reviews.push({})],
  ["unknown field",r=>r.active=true],
  ["wrong schema",r=>r.schemaVersion=2],
]) test("repository rejects "+name,t=>{
  const f=fixture(t),r=empty();mutate(r);f.write(REGISTRY_PATH,r);assert.throws(()=>validateRepositoryRegistry(f.root));
});
test("synthetic positive path stays inactive and does not rewrite files",t=>{
  const f=fixture(t), before=JSON.stringify(f.item),result=f.run();
  assert.equal(result.status,"simulation_only");assert.equal(result.rows[0].status,"synthetic_candidate_ready");
  assert.equal(result.rows[0].active,false);assert.equal(result.rows[0].eligibleForActiveLesson,false);
  assert.equal(result.rows[0].featureAnnotation,null);assert.equal(JSON.stringify(f.item),before);
});
test("exact duplicate is reference only",t=>{
  const f=fixture(t),r=f.run([f.item],[{id:"TEST-EXISTING",text:f.item.arabicExact}]).rows[0];
  assert.equal(r.status,"reference_only");assert.equal(r.matches[0].comparison,"exact");
});
test("NFC comparison only, original bytes retained",t=>{
  const f=fixture(t),r=f.run([f.item],[{id:"TEST-EXISTING",text:f.item.arabicExact.normalize("NFC")}]).rows[0];
  assert.equal(r.status,"reference_only");assert.equal(r.matches[0].comparison,"NFC");
  assert.equal(r.utf8Sha256,sha256(f.item.arabicExact));
});
for(const [name,mutate,reason] of [
  ["rights unknown",f=>f.source.rightsStatus="unknown",/rights unknown/],
  ["admission pending",f=>f.source.admissionStatus="pending",/not admitted/],
  ["canonical ID",f=>{f.source.id="ISCSM-TAJWID-V3.8-2013";f.item.sourceId=f.source.id;},/synthetic ID/],
  ["canonical digest",f=>{f.source.sha256="cfcfc69f02970dcb0d6517af2cca3cf7b73abff52a039b940ffaa39082e8e4e1";f.item.sourceSha256=f.source.sha256;},/canonical identity/],
  ["source hash substitution",f=>f.item.sourceSha256="0".repeat(64),/source hash/],
  ["source bytes changed",f=>f.write(f.prefix+"/source.pdf","changed"),/hash mismatch/],
  ["rights document tampered",f=>f.write(f.prefix+"/rights.json",{}),/hash mismatch/],
  ["admission document missing",f=>fs.unlinkSync(path.join(f.root,f.prefix,"admission.json")),/ENOENT/],
  ["source page out of range",f=>f.item.page=3,/out of range/],
  ["position zero",f=>f.item.position=0,/out of range/],
  ["path traversal",f=>f.item.evidence.cropPath="../bad.png",/path mismatch/],
  ["missing evidence",f=>fs.unlinkSync(path.join(f.root,f.item.evidence.cropPath)),/ENOENT/],
  ["tampered crop",f=>f.write(f.item.evidence.cropPath,"changed"),/hash mismatch/],
  ["tampered full page",f=>f.write(f.item.evidence.pagePath,"changed"),/hash mismatch/],
  ["malformed hash",f=>f.item.evidence.cropSha256="bad",/invalid SHA/],
  ["crop out of bounds",f=>f.item.evidence.cropRect=[80,80,40,40],/outside page/],
  ["unknown crop derivation",f=>f.item.evidence.derivation="unverified",/derivation/],
  ["changed bytes with same NFC",f=>f.item.arabicExact=f.item.arabicExact.normalize("NFC"),/exact UTF-8/],
  ["changed bytes and recalculated hash",f=>{f.item.arabicExact="TEST_CHANGED";f.item.utf8Sha256=sha256(f.item.arabicExact);},/record binding mismatch/],
  ["normalization flag",f=>f.item.normalizationApplied=true,/exact UTF-8/],
  ["control character",f=>f.item.arabicExact="TEST_A\u200f",/synthetic isolated/],
  ["real Arabic text",f=>f.item.arabicExact="\u0627",/synthetic isolated/],
  ["missing pass",f=>f.registry.reviews.pop(),/two distinct/],
  ["unknown reviewer",f=>f.registry.reviews[0].reviewerId="TEST-OTHER",/not registered/],
  ["unqualified reviewer",f=>f.reviewer.qualified=false,/unqualified/],
  ["ambiguous review even with fresh hash",f=>{const r=f.registry.reviews[0],p=f.prefix+"/reviews/"+f.item.id+"-pass1.json";const j=JSON.parse(fs.readFileSync(path.join(f.root,p),"utf8"));j.ambiguous=true;r.sha256=f.write(p,j);},/record binding mismatch/],
  ["chat record even with fresh hash",f=>{const r=f.registry.reviews[0],p=f.prefix+"/reviews/"+f.item.id+"-pass1.json";const j=JSON.parse(fs.readFileSync(path.join(f.root,p),"utf8"));j.origin="chat";r.sha256=f.write(p,j);},/record binding mismatch/],
  ["crop changed and rehashed",f=>f.item.evidence.cropSha256=f.write(f.item.evidence.cropPath,"different"),/record binding mismatch/],
  ["active flag",f=>f.item.active=true,/activation forbidden/],
  ["eligibility flag",f=>f.item.eligibleForActiveLesson=true,/activation forbidden/],
  ["official metadata prefilled",f=>f.item.featureAnnotation={mark:"test"},/annotation/],
  ["extra field",f=>f.item.promoted=true,/unknown or missing/],
  ["symlink crop",f=>{const p=path.join(f.root,f.item.evidence.cropPath);const target=p+".original";fs.renameSync(p,target);fs.symlinkSync(target,p);},/symlink forbidden/],
]) test("blocks "+name,t=>{
  const f=fixture(t);mutate(f);const r=f.run().rows[0];assert.equal(r.status,"blocked");assert.match(r.reason,reason);
  assert.equal(r.active,false);assert.equal(r.eligibleForActiveLesson,false);
});
test("rejects duplicated position",t=>{
  const f=fixture(t);assert.throws(()=>f.run([f.item,{...f.item,id:"TEST-ITEM2"}]),/source position: duplicate/);
});
test("rejects duplicated item ID",t=>{
  const f=fixture(t);assert.throws(()=>f.run([f.item,{...f.item,position:2}]),/candidate ID: duplicate/);
});
test("blocks both duplicate NFC strings at distinct positions",t=>{
  const f=fixture(t),second={...f.item,id:"TEST-ITEM2",position:2,arabicExact:f.item.arabicExact.normalize("NFC")};
  const r=f.run([f.item,second]);assert.equal(r.rows.length,2);
  for(const row of r.rows){assert.equal(row.status,"blocked");assert.match(row.reason,/duplicate candidate text/);}
});
test("rejects duplicate review pass",t=>{
  const f=fixture(t);f.registry.reviews[1].pass=1;assert.throws(()=>f.run(),/review pass: duplicate/);
});
test("rejects non-synthetic mode",t=>{
  const f=fixture(t);f.registry.mode="real";assert.throws(()=>f.run(),/real intake disabled/);
});
