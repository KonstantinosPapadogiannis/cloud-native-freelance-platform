# Policy files

One file per version: `docs/policies/<slug>/<version>.md` (`<version>` is the integer in the front matter).

```markdown
---
slug: reviews
title: Reviews
version: 1
status: draft            # draft | published
effective_from: 2026-12-01
audiences: [PUBLIC]      # PUBLIC | SIGNED_IN | CLIENT | FREELANCER | ADMIN
legal_review: pending    # pending | reviewed
change_summary: First version.
---

### REV-1.1 Clause title
<!-- tag: enforced; enforced-by: src/main/java/.../ReviewService.java#createReview -->
Clause text. Tags: `enforced` | `obligation` | `commitment`.
```

- **Clause ID**: `### <PREFIX>-<n>[.<n>...] <title>`, uppercase prefix per document. An ID removed in a version is never reused later.
- **enforced**: `enforced-by` is required, a repo-relative path plus `#` and a method name that appears in that file. The path is checked to exist.
- **draft** versions are never loaded or served and skip the lock.
- **published** versions are immutable. After publishing, add the SHA-256 of the file to `policies.lock` as `{"<slug>/<version>": "<hex>"}` (`sha256sum <file>`). Any later edit fails the check; add a new version instead.
- Placeholders (`{{OPERATOR_LEGAL_NAME}}`, `{{OPERATOR_ADDRESS}}`, `{{OPERATOR_TAX_ID}}`) in a published file fail only when `ERGOHUB_PUBLIC_DEPLOY` is set.
- `{{CONTACT_EMAIL}}` is filled from configuration (`CONTACT_EMAIL`) when a text is served or indexed; it does not block a public deploy.
- Check: `check_corpus(root, public_deploy)` in `knowledge/corpus/policies.py`; it returns a list of errors, empty when ok.
