# Complementary source intake — disabled foundation

This is a separate, read-only foundation, not a content import, canonical promotion gate, or activation mechanism.

- The repository registry at source-materials/complementary/admission-registry.json must remain empty with realIntakeEnabled=false. The CLI has no enable flag. No real source, reviewer, review, Arabic word, PDF or image is registered by this change.
- The synthetic evaluator exercises source identity and rights/admission bindings, evidence paths and SHA-256, page/position bounds, crop geometry, exact UTF-8, two registered review records, reviewer qualification binding, unknown fields, NFC-only comparison, duplicates, and inactive results. Its identifiers and text are restricted to synthetic fixtures. It does not write or promote anything.
- Synthetic rights/qualification/review documents are fabricated test fixtures, not real attestations. Hashes demonstrate byte binding, not human identity, legal permission, visual conformity or authenticity.
- Synthetic file bytes are deliberately not actual PDF/PNG images. Real page count, rendering, crop pixel derivation, review authenticity and independently authorized source admission must be implemented and verified before opening real intake. The current CLI rejects any nonempty registry.
- A match in a known inventory is a reference-only result, never a new entry; comparisons may use NFC, stored candidate text is never normalized. Actual inventory wiring and complete repository duplicate checks must precede real admission.
- Any future real flow must retain source-specific identities, exact evidence, separate qualified-human feature annotations, controlled-manifest review and session policy rebuild. It must not import complementary words as canonical or bypass existing gates.

Local/CI checks (Node 22):
  node scripts/validate-complementary-admission.mjs
  node --test scripts/test-complementary-admission.mjs

The test suite uses temporary directories only. No learner runtime, manifests, activation policy, deployment workflow or canonical validator is changed.
