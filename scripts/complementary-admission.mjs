// Complementary intake foundation. No real intake or promotion is enabled.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

const CANONICAL_ID = "ISCSM-TAJWID-V3.8-2013";
const CANONICAL_SHA = "cfcfc69f02970dcb0d6517af2cca3cf7b73abff52a039b940ffaa39082e8e4e1";
export const REGISTRY_PATH = "source-materials/complementary/admission-registry.json";
const syntheticId = /^TEST-[A-Z0-9-]{1,60}$/u;
const syntheticText = /^TEST_[A-Za-z0-9_\u00C0-\u024F\u0300-\u036F]+$/u;
const shaPattern = /^[a-f0-9]{64}$/u;
export const sha256 = value => createHash("sha256").update(value).digest("hex");
function requireThat(condition, message) {
  if (!condition) throw new Error(message);
}
function exactKeys(value, keys, label) {
  requireThat(value !== null && typeof value === "object" && !Array.isArray(value), label + ": object required");
  requireThat(Object.keys(value).sort().join("|") === [...keys].sort().join("|"), label + ": unknown or missing fields");
}
function checkHash(value, label) {
  requireThat(typeof value === "string" && shaPattern.test(value), label + ": invalid SHA-256");
}
function checkId(value, label) {
  requireThat(typeof value === "string" && syntheticId.test(value), label + ": synthetic ID required");
}
function checkArray(value, label) {
  requireThat(Array.isArray(value), label + ": array required");
}
function safeInteger(n) { return Number.isSafeInteger(n) && n > 0; }
function jsonEqual(a,b) { return JSON.stringify(a) === JSON.stringify(b); }
function uniqueBy(items, key, label) {
  const values = new Set();
  for (const item of items) {
    const k = key(item);
    requireThat(!values.has(k), label + ": duplicate");
    values.add(k);
  }
}

// All paths are derived from validated identifiers or fixed constants.
// Reject symlinks, non-regular files and escapes, including symlinked ancestors.
function readInside(root, rel) {
  requireThat(typeof rel === "string" && !path.isAbsolute(rel) && !rel.includes("\\") &&
    rel.split("/").every(p => p && p !== "." && p !== ".."), "unsafe path");
  let current = fs.realpathSync(root);
  for (const part of rel.split("/")) {
    current = path.join(current, part);
    const stat = fs.lstatSync(current);
    requireThat(!stat.isSymbolicLink(), "symlink forbidden: " + rel);
  }
  requireThat(fs.statSync(current).isFile(), "regular file required: " + rel);
  return fs.readFileSync(current);
}
function readHashed(root, rel, hash) {
  checkHash(hash, rel);
  const bytes = readInside(root, rel);
  requireThat(sha256(bytes) === hash, "hash mismatch: " + rel);
  return bytes;
}
function readJson(bytes) { return JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(bytes)); }
function requireRecord(root, rel, digest, expected) {
  const actual = readJson(readHashed(root, rel, digest));
  exactKeys(actual, Object.keys(expected), rel);
  for (const key of Object.keys(expected)) {
    requireThat(jsonEqual(actual[key], expected[key]), "record binding mismatch: " + rel + " / " + key);
  }
}

// Production-facing check is intentionally fail-closed. No CLI switch to open it.
export function validateRepositoryRegistry(root) {
  const registry = readJson(readInside(root, REGISTRY_PATH));
  exactKeys(registry, ["schemaVersion","kind","realIntakeEnabled","sources","reviewers","reviews"], "repository registry");
  requireThat(registry.schemaVersion === 1 && registry.kind === "itqan-complementary-admission", "registry identity");
  requireThat(registry.realIntakeEnabled === false, "real intake forbidden");
  for (const key of ["sources","reviewers","reviews"]) {
    checkArray(registry[key], key);
    requireThat(registry[key].length === 0, "real admission registry must remain empty: " + key);
  }
  return {status:"real_intake_disabled", sources:0, active:false, eligibleForActiveLesson:false};
}

function sourceRoot(id) { return "source-materials/complementary/" + id; }
function verifySource(root, source) {
  exactKeys(source, ["id","sha256","pageCount","bibliographicReference","rightsStatus","admissionStatus","rightsSha256","admissionSha256"], "source");
  requireThat(source.id !== CANONICAL_ID && source.sha256 !== CANONICAL_SHA, "canonical identity forbidden");
  checkId(source.id, "source");
  checkHash(source.sha256, "source");
  requireThat(safeInteger(source.pageCount), "invalid page count");
  requireThat(typeof source.bibliographicReference === "string" && source.bibliographicReference.startsWith("TEST ") && source.bibliographicReference.trim().length > 5, "synthetic bibliography required");
  requireThat(source.rightsStatus === "approved_for_synthetic_test" && source.admissionStatus === "approved_for_synthetic_test", "source not admitted / rights unknown");
  const prefix = sourceRoot(source.id);
  readHashed(root, prefix + "/source.pdf", source.sha256);
  const identity = {sourceId:source.id, sourceSha256:source.sha256, pageCount:source.pageCount, bibliographicReference:source.bibliographicReference};
  requireRecord(root, prefix + "/rights.json", source.rightsSha256, {...identity, decision:"allow_synthetic_fixture"});
  requireRecord(root, prefix + "/admission.json", source.admissionSha256, {...identity, rightsSha256:source.rightsSha256, decision:"admit_synthetic_fixture"});
}
function verifyReviewer(root, reviewer) {
  exactKeys(reviewer, ["id","qualified","qualificationSha256"], "reviewer");
  checkId(reviewer.id, "reviewer");
  requireThat(reviewer.qualified === true, "unqualified reviewer");
  requireRecord(root, "source-materials/complementary/reviewers/" + reviewer.id + ".json", reviewer.qualificationSha256,
    {reviewerId:reviewer.id, qualified:true, scope:"synthetic-test"});
}
function verifyEvidence(root, item) {
  const e = item.evidence;
  exactKeys(e, ["pagePath","pageSha256","cropPath","cropSha256","pageSize","cropRect","derivation"], "evidence");
  const prefix = "public/content/evidence/complementary/" + item.sourceId + "/page-" + item.page;
  requireThat(e.pagePath === prefix + "/full.png" && e.cropPath === prefix + "/position-" + item.position + ".png", "evidence path mismatch");
  requireThat(Array.isArray(e.pageSize) && e.pageSize.length === 2 && e.pageSize.every(safeInteger), "invalid page geometry");
  requireThat(Array.isArray(e.cropRect) && e.cropRect.length === 4 && e.cropRect.every(Number.isSafeInteger), "invalid crop geometry");
  const [x,y,w,h] = e.cropRect;
  requireThat(x >= 0 && y >= 0 && w > 0 && h > 0 && x+w <= e.pageSize[0] && y+h <= e.pageSize[1], "crop outside page");
  requireThat(e.derivation === "synthetic_fixture_only", "crop derivation missing or unknown");
  readHashed(root, e.pagePath, e.pageSha256);
  readHashed(root, e.cropPath, e.cropSha256);
}
function verifyItem(root, item, registry, known) {
  exactKeys(item, ["id","sourceId","sourceSha256","page","position","arabicExact","utf8Sha256","normalizationApplied","active","eligibleForActiveLesson","featureAnnotation","evidence"], "candidate");
  checkId(item.id, "candidate");
  checkId(item.sourceId, "source");
  const source = registry.sources.find(s => s.id === item.sourceId);
  requireThat(source && source.sha256 === item.sourceSha256, "unregistered source or source hash mismatch");
  verifySource(root, source);
  requireThat(safeInteger(item.page) && item.page <= source.pageCount && safeInteger(item.position), "source position out of range");
  requireThat(typeof item.arabicExact === "string" && syntheticText.test(item.arabicExact) &&
    !/[\p{Cc}\p{Cf}\p{Cs}]/u.test(item.arabicExact), "synthetic isolated text required");
  checkHash(item.utf8Sha256, "candidate");
  requireThat(sha256(item.arabicExact) === item.utf8Sha256 && item.normalizationApplied === false, "exact UTF-8 bytes required");
  requireThat(item.active === false && item.eligibleForActiveLesson === false, "activation forbidden");
  requireThat(item.featureAnnotation === null, "official annotation must remain blank");
  verifyEvidence(root, item);
  const reviews = registry.reviews.filter(r => r.candidateId === item.id);
  requireThat(reviews.length === 2 && reviews.some(r => r.pass === 1) && reviews.some(r => r.pass === 2), "two distinct registered passes required");
  for (const review of reviews) {
    exactKeys(review, ["candidateId","pass","reviewerId","sha256"], "review reference");
    const reviewer = registry.reviewers.find(r => r.id === review.reviewerId);
    requireThat(reviewer, "reviewer not registered");
    verifyReviewer(root, reviewer);
    const e = item.evidence;
    requireRecord(root, sourceRoot(item.sourceId) + "/reviews/" + item.id + "-pass" + review.pass + ".json", review.sha256,
      {candidateId:item.id, pass:review.pass, reviewerId:review.reviewerId, sourceId:item.sourceId, sourceSha256:item.sourceSha256,
        page:item.page, position:item.position, utf8Sha256:item.utf8Sha256, pageSha256:e.pageSha256, cropSha256:e.cropSha256,
        pageSize:e.pageSize, cropRect:e.cropRect, derivation:e.derivation, decision:"conforme", ambiguous:false, origin:"synthetic-test"});
  }
  const matches = known.filter(k => k.text.normalize("NFC") === item.arabicExact.normalize("NFC"));
  return {id:item.id, status:matches.length ? "reference_only" : "synthetic_candidate_ready",
    matches:matches.map(k => ({id:k.id, comparison:k.text === item.arabicExact ? "exact" : "NFC"})),
    utf8Sha256:item.utf8Sha256, active:false, eligibleForActiveLesson:false, featureAnnotation:null};
}

// Simulation only: inputs are explicitly synthetic and never written anywhere.
export function evaluateSyntheticAdmission({root,registry,items,known=[]}) {
  exactKeys(registry, ["mode","sources","reviewers","reviews"], "synthetic registry");
  requireThat(registry.mode === "synthetic-test", "real intake disabled");
  for (const key of ["sources","reviewers","reviews"]) checkArray(registry[key],key);
  checkArray(items,"items");
  checkArray(known,"known");
  for (const k of known) {
    exactKeys(k,["id","text"],"known item"); checkId(k.id,"known item");
    requireThat(typeof k.text === "string" && syntheticText.test(k.text), "synthetic inventory required");
  }
  uniqueBy(registry.sources,x=>x.id,"source ID");
  uniqueBy(registry.sources,x=>x.sha256,"source hash");
  uniqueBy(registry.reviewers,x=>x.id,"reviewer ID");
  uniqueBy(registry.reviews,x=>JSON.stringify([x.candidateId,x.pass]),"review pass");
  uniqueBy(known,x=>x.id,"known item ID");
  uniqueBy(items,x=>x.id,"candidate ID");
  uniqueBy(items,x=>JSON.stringify([x.sourceId,x.page,x.position]),"source position");
  const counts = new Map();
  for (const item of items) {
    if (typeof item.arabicExact !== "string") continue;
    const k=item.arabicExact.normalize("NFC");
    counts.set(k,(counts.get(k)??0)+1);
  }
  const rows = items.map(item => {
    try {
      requireThat(typeof item.arabicExact === "string" && counts.get(item.arabicExact.normalize("NFC")) === 1, "duplicate candidate text");
      return verifyItem(root,item,registry,known);
    } catch (error) {
      return {id:typeof item.id==="string"?item.id:null,status:"blocked",reason:error.message,active:false,eligibleForActiveLesson:false};
    }
  });
  return {status:"simulation_only",active:false,eligibleForActiveLesson:false,rows};
}
