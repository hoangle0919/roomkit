# ROOMKIT — Private Image Storage

## Principles

Room photos are the most sensitive asset in the product (see
`docs/THREAT_MODEL.md`). The storage design guarantees:

- **No permanent public URLs.** Objects live in private storage; every read
  goes through `/api/images/{id}/{variant}?exp=…&sig=…` with an HMAC
  signature over `imageId|variant|expiry` (`src/lib/storage/signed-url.ts`),
  minted server-side only after an ownership or admin check. Default TTL
  is `SIGNED_URL_TTL_SECONDS` (300 s).
- **IDOR-proof.** Image IDs are UUIDs, but guessing one is useless: reads
  need a valid signature, and mutation routes resolve the image through a
  `project.ownerId` join (adversarial test 2, e2e-verified).
- **Nothing uploaded is trusted.** Magic-byte sniffing (JPEG/PNG/WebP
  whitelist), declared-MIME whitelist, 10 MB size cap, 200–8000 px bounds,
  and a full decode + re-encode via sharp that strips EXIF/GPS metadata and
  neutralizes container-riding payloads (`src/lib/images/processing.ts`).
  Extension is never consulted (adversarial tests 3–4).
- **Originals preserved, privacy first.** The full-resolution re-encoded
  image is stored as the original (pixels preserved; metadata deliberately
  stripped — the "where practical" tradeoff documented by the PRD). A
  480 px WebP thumbnail is generated for lists.
- **Auditability.** Uploads and deletions write `AuditLog` rows; deletions
  remove storage objects immediately and soft-delete the DB row.

## Providers

`STORAGE_PROVIDER` selects the backend behind `src/lib/storage/`:

- **`local`** (default): files under `STORAGE_LOCAL_ROOT` (`./storage`,
  gitignored, outside `public/`). Keys are strictly validated
  (`assertValidKey`) and resolved paths are confined to the root —
  traversal is impossible by construction.
- **`supabase`**: private bucket `room-images` via the service-role key
  (server-only). Create the bucket **private** in the dashboard; no RLS
  policies for public access are ever added. The app's signed-URL scheme is
  provider-independent, so switching providers changes no URLs.

## Object layout

```
projects/{projectId}/images/{imageId}/original.{jpg|png|webp}
projects/{projectId}/images/{imageId}/thumb.webp
```

## Limits

Max 5 photos per project (server-enforced), 10 MB per file, 200–8000 px
per side. Uploads are one-file-per-request so the client can show real
progress and retry failures independently.
