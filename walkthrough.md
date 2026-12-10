# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 10

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Upload Linking Access Control | `src/server/app.ts` | 1924 | `POST /api/upload/link` checked the key prefix but did not enforce role permissions or record ownership for `school_logo`, `question_image`, `material_file`, or `asset_photo`. | High | Fixed | Enforced `ALLOWED_UPLOAD_ROLES_BY_PURPOSE` and verified teacher/admin ownership of the target CBT question, material, or asset before updating database keys. |
| CBT Attempt & Question Ownership | `src/server/app.ts` | 2356 | `POST /api/cbt/:attemptId/event`, `POST /api/cbt/:attemptId/submit`, `cbt/questions` mutations, and `DELETE /api/assignments/:id` allowed cross-user modifications via admin database queries without checking ownership. | High | Fixed | Verified `attempt.student_id` matches the authenticated student's record and `exam.created_by` / `assignment.created_by` matches the authenticated teacher (`403` otherwise). |
| Preview Upload Signing & MIME Verification | `src/lib/r2/client.ts`, `src/server/app.ts` | 76, 1880 | Local preview upload/download endpoints accepted unsigned URLs, trusted client `Content-Type` headers without binary inspection, stored unbounded buffers in memory, and matched placeholder R2 credentials. | High | Fixed | Added HMAC-SHA256 expiring signatures (`exp`, `sig`), magic-byte inspection (`detectBufferMimeType`), bounded FIFO/TTL preview storage (max 200 items / 2h), `nosniff` headers, and placeholder credential filtering. |
| Private Attachment Download Scope | `src/server/app.ts` | 2024 | `GET /api/upload/signed-get` issued download links for any `users/...` key without verifying owner or staff role on `invoice_proof` and `ticket_attachment`. | Medium | Fixed | Restricted `invoice_proof` and `ticket_attachment` signed GET links to the uploading owner or authorized staff (`super_admin`, `guru_bk`, `kepala_sekolah`). |
| React Hook Order Violation | `src/pages/discipline/DisiplinPages.tsx` | 99 | `useEduCore()` was invoked inside `.map()`, violating React's hook ordering rules when student filters changed. | High | Fixed | Removed the nested hook call and used the top-level `profiles` array directly. |
| Date Payload & WIB Timezone Drift | `src/lib/datetime.ts`, `src/pages/*`, `src/server/app.ts` | — | `DisiplinPages` and `PerpustakaanPages` sent ISO timestamps to `YYYY-MM-DD` Zod endpoints (failing with `400`), and business dates used UTC instead of `Asia/Jakarta` (WIB). | Medium | Fixed | Added shared WIB calendar helpers (`getTodayWIBIso`, `addDaysWIBIso`, `formatDateWIB`, `formatTimeWIB`) and sent strict `YYYY-MM-DD` strings. |
| Non-Atomic Stock, User Rollback & Ekskul Day | `src/server/app.ts`, `src/pages/extracurricular/EkskulPages.tsx` | 782, 4847 | Failed `students.insert` left orphaned `auth.users`/`profiles`; library loans lacked `due_at >= borrowed_at` and atomic stock/status guards; Ekskul `<Select>` mapped Sunday (`0`) against a `1..6` constraint. | Medium | Fixed | Added compensating rollback on user creation, atomic `.gt('available_copies', 0)` / `.neq('status', 'returned')` guards, idempotent re-join check, and 1–6 (`Senin..Sabtu`) schedule mapping. |
| AI Input Privacy & Response Resilience | `src/lib/ai/gemini.ts` | 74 | Ticket triage and CBT generator sent raw text directly to Gemini without masking email, phone, NIK, or NISN patterns. | Medium | Fixed | Added `redactPiiForAi` masking before outbound model calls and fence stripping before JSON parsing. |
| Security Headers, Rate Limits & Idempotency | `src/server/app.ts` | 495 | Express lacked hardening headers, sliding rate limits on login/AI/anonymous ticket routes, and `Idempotency-Key` replay protection. | Medium | Fixed | Added `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, sliding-window rate limits, and 5-minute TTL `Idempotency-Key` middleware. |
| Native Browser Dialogs & Blob Leaks | `src/pages/*` | — | Phase 3 modules used native `alert()`/`confirm()` calls and unrevoked CSV `URL.createObjectURL` blobs. | Low | Fixed | Replaced native dialogs with toast notifications (`notify`) and `<ConfirmDialog>`, and added `URL.revokeObjectURL` cleanup. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Environment Secrets | `src/lib/supabase/server.ts`, `src/lib/ai/gemini.ts`, `src/lib/r2/client.ts` | `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `TURNSTILE_SECRET_KEY` are read solely in server modules with no `VITE_` client exposure. |
| Database Access & Validation | `src/server/app.ts`, `supabase/migrations/*` | All requests validate input with Zod schemas, use parameterized Supabase query builders, and preserve existing RLS policies across 12 core and 19 additive tables. |
| Authentication & Role Checks | `src/server/app.ts` | Protected endpoints verify Bearer JWT or explicit Demo tokens via `resolveRequestIdentity` and enforce per-role + per-record authorization before reading or mutating records. |
| Dependency Security | `package.json`, `bun.lock` | `bun audit` completed across 331 packages with zero reported vulnerabilities. |

---

## PoC Verification

### 1. Upload Linking Privilege Escalation (`POST /api/upload/link`)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Role & Ownership Verification on Attachment Linking |
| Impact | High |
| Affected File | `src/server/app.ts:1924` |
| Test Scenario | Authenticated `siswa` submits `POST /api/upload/link` with `purpose: "school_logo"`, `entity_id: "1"`, and a self-prefixed `object_key`. |

#### How It Was Fixed
Added `ALLOWED_UPLOAD_ROLES_BY_PURPOSE` enforcement and target-record ownership checks inside `POST /api/upload/link` before updating `school_settings`, `cbt_questions`, `materials`, or `assets`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `siswa` request enters `POST /api/upload/link` in `src/server/app.ts` | Session resolves to role `siswa` |
| 2 | `UploadLinkSchema.safeParse` validates payload shape | Passes schema check |
| 3 | `ALLOWED_UPLOAD_ROLES_BY_PURPOSE['school_logo'].includes('siswa')` evaluates `false` | Returns HTTP `403` (`Role Anda tidak memiliki izin menautkan berkas jenis ini.`) |

#### Conclusion
**Fix Verified** - Live test returned HTTP `403` and confirmed `siswa` cannot overwrite `school_logo` or other staff-restricted resources.

---

### 2. Unsigned & MIME-Spoofed Preview Upload (`PUT /api/upload/local-put`, `GET /api/upload/local-get`)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unauthenticated Upload/Download & Content-Type Spoofing |
| Impact | High |
| Affected File | `src/lib/r2/client.ts:76`, `src/server/app.ts:1880` |
| Test Scenario | (a) Unsigned `PUT /api/upload/local-put?key=users/evil/school_logo/1/a.png`; (b) Signed `PUT` with `Content-Type: image/png` and body `<script>alert(1)</script>`; (c) Unsigned `GET /api/upload/local-get`. |

#### How It Was Fixed
`createPresignedPutUrl` and `createPresignedGetUrl` sign preview URLs with HMAC-SHA256 (`exp` + `sig`), and `local-put` inspects raw binary magic bytes via `detectBufferMimeType` against the declared MIME type while bounding in-memory storage.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unsigned `PUT` and `GET` hit `/api/upload/local-put` and `/api/upload/local-get` | `verifyLocalPreviewSignature` rejects with HTTP `403` |
| 2 | Signed `PUT` sends HTML/JS bytes claiming `image/png` | `detectBufferMimeType(buf)` returns `null` -> HTTP `400` (`Konten berkas tidak cocok dengan tipe MIME yang dideklarasikan.`) |
| 3 | Signed `PUT` sends valid PNG header (`89 50 4E 47 0D 0A 1A 0A`) and signed `GET` retrieves it | Stores and serves `image/png` with `X-Content-Type-Options: nosniff` (HTTP `200`) |

#### Conclusion
**Fix Verified** - Forged URLs (`403`) and spoofed binary payloads (`400`) are blocked while legitimate signed uploads succeed (`200`).

---

### 3. Cross-User Private Attachment Read (`GET /api/upload/signed-get`)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Ownership Scope on Private Attachment Download |
| Impact | Medium |
| Affected File | `src/server/app.ts:2024` |
| Test Scenario | Authenticated `siswa` (`1111...04`) requests `GET /api/upload/signed-get?key=users/1111...05/invoice_proof/inv1/proof.png` belonging to a `wali_murid` account. |

#### How It Was Fixed
`GET /api/upload/signed-get` parses the `users/<owner>/<purpose>/...` path segments and restricts `invoice_proof` and `ticket_attachment` access to the owner or authorized administrative/counseling roles.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `GET /api/upload/signed-get` arrives | `resolveRequestIdentity` returns `null` -> HTTP `401` |
| 2 | `siswa` requests `wali_murid`'s `invoice_proof` key | `ownerSegment !== sanitizedSelf` and role is not `super_admin`/`kepala_sekolah` -> HTTP `403` |

#### Conclusion
**Fix Verified** - Live requests confirmed HTTP `401` for anonymous callers and HTTP `403` for cross-account `invoice_proof` reads.

---

### 4. CBT Attempt & Question Ownership (`POST /api/cbt/:attemptId/submit`, `/api/cbt/questions/*`, `DELETE /api/assignments/:id`)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Record Ownership Check on Admin-Client Endpoints |
| Impact | High |
| Affected File | `src/server/app.ts:2356` |
| Test Scenario | Student A invokes `POST /api/cbt/:attemptId/event` or `submit` with Student B's `attemptId`, or Teacher A mutates Teacher B's question/assignment ID. |

#### How It Was Fixed
Before updating `cbt_attempts`, `cbt_questions`, or `assignments` via the admin Supabase client, the server loads the student's `students.id` or parent exam/assignment `created_by` and rejects mismatched callers with HTTP `403`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Authenticated caller reaches `POST /api/cbt/:attemptId/submit` or `PATCH/DELETE /api/cbt/questions/:id` | Role passes initial guard |
| 2 | Server fetches target `cbt_attempts.student_id` or `cbt_exams.created_by` | Compares against caller's `students.id` or `identity.userId` |
| 3 | Mismatched owner detected | Returns HTTP `403` before any database write executes |

#### Conclusion
**Fix Verified** - Cross-student CBT attempt tampering and cross-teacher question/assignment mutations are blocked at the server boundary.

---

### 5. Library Loan Validation & Idempotency (`POST /api/library/loans`, `POST /api/extracurriculars`, `POST /api/student-records`)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Date Validation Drift & Duplicate Mutation Replay |
| Impact | Medium |
| Affected File | `src/server/app.ts:524`, `src/server/app.ts:4808` |
| Test Scenario | (a) `POST /api/library/loans` with `due_at < borrowed_at`; (b) Repeated `POST /api/library/loans` with identical `Idempotency-Key`; (c) `POST /api/student-records` with `YYYY-MM-DD`; (d) `POST /api/extracurriculars` with `schedule_day: 0`. |

#### How It Was Fixed
Enforced `due_at >= borrowed_at` and atomic conditional stock/status checks in library endpoints, added `Idempotency-Key` response caching middleware, fixed `DisiplinPages`/`PerpustakaanPages` date formatting to `YYYY-MM-DD` (WIB), and fixed `EkskulPages` day selection to `1..6`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `due_at: "2026-12-01"` < `borrowed_at: "2026-12-10"` hits `POST /api/library/loans` | Rejected with HTTP `400` |
| 2 | Valid loan sent twice with same `Idempotency-Key` | First returns `201`; second returns `X-Idempotency-Replayed: true` with identical `data.id` |
| 3 | `POST /api/student-records` (`2026-12-10`) & `POST /api/extracurriculars` (`schedule_day: 0`) | Valid record returns `201`; invalid day `0` returns `400` |

#### Conclusion
**Fix Verified** - Server date/day constraints and idempotent replay protection behave deterministically across live HTTP requests.
