# Threat Model — Timetable Admin Backend

## Executive summary

Risiko terbesar berasal dari API yang dapat diakses internet: pengambilalihan akun admin, broken access control lintas stasiun, event ingest palsu yang memicu dispatch petugas, kebocoran PII melalui response/log/SSE, serta denial of service pada endpoint login, ingest, dan koneksi SSE. Auth, stasiun/staff, ingest simulator, REST alert, SSE, dan worker retensi tersedia lokal beserta analytics, audit-read, dan dokumen OpenAPI (hanya di luar production). SSE, analytics, audit, dan retensi sudah diuji runtime pada database test terpisah (101+ tes, 21 November); deployment internet (TLS, proxy, multi-instance) belum dibuktikan.

## Kontrol yang dibuktikan 17 November 2026

- Trust boundary simulator: `X-Ingest-Key` development/test, digest constant-time, 60 request/menit per sumber/IP, validasi ketat dan larangan media. Aplikasi mobile memakai token Bearer per instalasi (HMAC disimpan, dapat dicabut Super Admin, sesi terikat ke instalasi); key simulator ditolak di production dan menolak sesi MOBILE. Key simulator yang bocor tetap dapat mengirim simulasi palsu sehingga API development harus tetap loopback.
- Replay/race: fingerprint HMAC terpisah sesi/event, UUID lowercase, advisory lock global ID, row lock sesi, jendela +/-5 menit, serta penolakan urutan waktu mundur. Tes paralel mencakup ID sama lintas sesi/stasiun, counter tanpa duplikasi dan satu alert per sesi.
- Authorization: list/detail/claim/resolve mengambil scope dari akun terkini, menyembunyikan resource lintas stasiun dengan 404, dan membaca ulang sesi setelah account lock. Tes barrier membuktikan revokasi/pemindahan akun sebelum klaim tidak dapat dilewati. Klaim bersamaan hanya menghasilkan satu handler; resolve memerlukan handler/Super Admin dan catatan.
- PII: AES-256-GCM dengan IV acak serta AAD per record/field; snapshot alert terpisah dari profil terkini. Ciphertext tidak dikirim ke client; nama/telepon hanya pada detail yang sah, disembunyikan setelah 7 hari. Worker retensi tersedia lokal tetapi belum dijalankan; backup/key rotation juga belum dibuktikan.
- Audit pembuatan/claim/resolve atomik dengan transaksi, tanpa snapshot nama/telepon. Event/pemulihan kamera tidak menutup alert otomatis. Sistem hanya membuat alert API; dispatch telepon/SMS atau UI real-time belum tersedia.

Bukti: `tests/integration/ingest.test.ts`, `alerts.test.ts`, `alert-race.test.ts`, `tests/security/ingest-abuse.test.ts`, `tests/unit/pii.test.ts`, serta workflow `npm run postman:camera`.

## Scope and assumptions

**In scope:** backend Express/TypeScript yang direncanakan, PostgreSQL/Prisma, sesi admin, REST API, SSE, simulator development, cleanup worker, Postman/Newman, dan deployment internet demo. Evidence desain berada pada 'docs/architecture.md', 'docs/api-specification.md', 'docs/database-design.md', dan 'docs/security-checklist.md'.

**Out of scope:** repository aplikasi Timetable milik dosen, implementasi mobile, web dashboard, model deteksi objek, jaringan dan proses internal stasiun nyata, serta pengiriman WhatsApp/SMS.

**Asumsi:**

- Sistem capstone berskala kecil dan menjalankan satu instance API.
- API production/demo dapat dijangkau dari internet melalui HTTPS.
- Hanya Super Admin dan Petugas Stasiun yang mempunyai akun dashboard.
- Data pengguna berisi PII minimum: external ID, nama, dan telepon.
- Simulator dan seed hanya tersedia pada development.
- Kontrol tanpa tautan bukti kode/test tetap merupakan target implementasi. Bukti lokal tidak otomatis membuktikan konfigurasi deployment production.

**Open questions yang dapat mengubah ranking:** penyedia hosting/reverse proxy, mekanisme token integrasi mobile production, jumlah pengguna/petugas sebenarnya, serta kebutuhan compliance organisasi.

## System model

### Primary components

- Express API: entry point, autentikasi, RBAC, validasi, business rules, dan SSE.
- PostgreSQL melalui Prisma: penyimpanan state dan transaksi.
- Admin client masa depan: login, REST, dan SSE.
- Simulator/future mobile client: pengirim event ingest.
- Cleanup worker: anonimisasi dan penghapusan berdasarkan retensi.
- CI/Postman/Newman: build dan acceptance test.

### Data flows and trust boundaries

- Internet → API: username/password, cookie sesi, CSRF token, query/filter, serta mutasi alert melalui HTTPS; wajib autentikasi, rate limit, origin checks, dan schema validation.
- Ingest client → API: external user, stasiun, sesi, event, dan timestamp melalui HTTPS; wajib autentikasi ingest, idempotency, replay protection, rate limit, dan validation.
- API → PostgreSQL: PII terenkripsi, session hash, event, alert, audit, dan aggregate melalui koneksi database berprivilege minimum dan Prisma.
- API → Admin client: JSON serta SSE; payload wajib difilter berdasarkan role/stasiun dan tidak memuat PII yang tidak diperlukan.
- Cleanup worker → PostgreSQL: delete/anonymize terjadwal; akun/stasiun tidak boleh ikut terhapus.
- Developer/CI → build/deployment: source, dependency, environment, dan migration; secret tidak boleh masuk repository atau log CI.

#### Diagram

~~~mermaid
flowchart LR
    Internet["Internet clients"] -->|HTTPS| API["Express API"]
    Ingest["Simulator or mobile"] -->|HTTPS events| API
    API -->|Prisma| DB["PostgreSQL"]
    API -->|REST and SSE| Internet
    Worker["Cleanup worker"] -->|Retention| DB
    CI["CI and Newman"] -->|Build and tests| API
~~~

## Assets and security objectives

| Asset | Why it matters | Security objective (C/I/A) |
|---|---|---|
| Admin credentials and sessions | Pengambilalihan memberi akses operasional | C, I |
| PII pengguna | Kebocoran nama/telepon merugikan privasi | C |
| Station assignment and RBAC | Menentukan batas akses petugas | I |
| Camera sessions and events | Menjadi dasar statistik dan alert | I, A |
| Alert lifecycle | Dispatch serta bukti penanganan | I, A |
| Audit logs | Investigasi tindakan admin/petugas | I, A |
| Database encryption key and secrets | Kebocoran membuka PII/sesi/infrastruktur | C, I |
| API/SSE availability | Dibutuhkan agar alert dapat diterima | A |
| Build and deployment artifacts | Supply-chain compromise dapat mengambil alih server | C, I, A |

## Attacker model

### Capabilities

- Penyerang internet dapat mengirim request ke endpoint publik dan mencoba credential stuffing, fuzzing, replay, serta DoS tingkat aplikasi.
- Pengguna terautentikasi sebagai petugas dapat memodifikasi ID/query untuk mencoba mengakses stasiun lain.
- Penyerang dapat memperoleh payload/ID yang pernah terlihat pada perangkat atau log yang bocor.
- Dependency berbahaya atau rentan dapat masuk melalui supply chain bila tidak ditinjau.

### Non-capabilities

- Tidak diasumsikan memiliki akses shell, database, secret production, atau akun cloud.
- Tidak diasumsikan dapat mengubah repository mobile milik dosen.
- Tidak diasumsikan mempunyai akses fisik atau jaringan internal stasiun.
- Serangan terhadap model deteksi gambar berada di luar scope karena media/model tidak diproses backend ini.

## Entry points and attack surfaces

| Surface | How reached | Trust boundary | Notes | Evidence |
|---|---|---|---|---|
| Login/session API | Internet HTTPS | Internet → API | Brute force, fixation, cookie theft | 'docs/api-specification.md' Authentication |
| Staff/station API | Authenticated REST | Admin → API | Privilege escalation, mass assignment | 'docs/api-specification.md' Stations dan staff |
| Ingest API | Internet HTTPS | Ingest client → API | Forgery, replay, event flood | 'docs/api-specification.md' Ingest sesi dan event |
| Alert API | Authenticated REST | Admin → API | BOLA, invalid transitions, race | 'docs/api-specification.md' Alerts |
| SSE | Authenticated connection | API → Admin | Cross-station leakage, connection exhaustion | 'docs/architecture.md' SSE |
| Analytics/audit | Authenticated REST | Admin → API | PII leakage, expensive queries | 'docs/api-specification.md' Analytics dan audit |
| PostgreSQL | Internal network | API/worker → DB | Injection, overprivilege, data theft | 'docs/database-design.md' |
| Cleanup worker | Scheduled process | Worker → DB | Accidental over-deletion | 'docs/architecture.md' Components |
| CI/dependencies | Developer/CI | Supply chain → runtime | Malicious/outdated package, secret leak | 'docs/security-checklist.md' Dependency dan release |

## Top abuse paths

1. Penyerang melakukan credential stuffing pada login → memperoleh sesi petugas/Super Admin → membaca PII atau mengubah alert.
2. Petugas mengubah station ID atau resource UUID → backend gagal menerapkan station scope → data stasiun lain terbuka atau berubah.
3. Penyerang memalsukan/replay event kegagalan → alert palsu terbentuk → petugas terdistraksi dan statistik rusak.
4. Situs jahat mengirim request dengan cookie admin → endpoint mutasi tanpa CSRF/origin check → akun atau alert diubah.
5. Petugas membuka SSE dengan parameter stasiun lain → filter hanya dilakukan client-side → menerima alert/PII lintas stasiun.
6. Dua petugas acknowledge bersamaan → update non-atomik → kepemilikan alert ambigu dan audit tidak konsisten.
7. Penyerang mengirim payload besar/rentang analytics luas/membuka banyak SSE → resource server/database habis → alert terlambat.
8. Error/log mencatat cookie, token, atau nomor telepon → operator/log service yang tidak semestinya memperoleh data sensitif.
9. Dependency runtime rentan atau kompromi supply chain → eksekusi kode atau pencurian secret saat build/runtime.

## Threat model table

| Threat ID | Threat source | Prerequisites | Threat action | Impact | Impacted assets | Existing controls (evidence) | Gaps | Recommended mitigations | Detection ideas | Likelihood | Impact severity | Priority |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| TM-001 | Remote attacker | Login internet exposed dan password lemah/berulang | Credential stuffing atau brute force | Account takeover | Credentials, PII, alerts | Argon2id, opaque session, rate limit dan generic errors; tests/integration/auth.test.ts, tests/security/auth-abuse.test.ts, tests/security/auth-races.test.ts | MemoryStore per proses; counter reset saat restart; deployment belum diuji | Shared limiter untuk multi-instance, monitoring brute force, pertahankan session revocation dan sandi sementara wajib diganti | Failed-login counters, lockout/rate-limit metrics | High | High | high |
| TM-002 | Malicious/compromised station staff | Memiliki sesi petugas valid | Mengganti resource ID atau station filter | Cross-station read/write | PII, RBAC, alerts | require-session, require-role, station-scope, REST alerts, SSE subscription difilter dari sesi server; BOLA test REST dan SSE (`alerts.test.ts`, `station-bola.test.ts`, `alert-stream.test.ts`); read/ack/resolve alert lintas stasiun mengembalikan 404 identik dengan alert tidak ada dan dicatat sebagai `ALERT_ACCESS_DENIED` (`audit.test.ts`) | Penolakan pada endpoint non-alert (stasiun/staff) hanya berupa 403 tanpa audit khusus | Pertahankan scope akun terkini; tinjau lonjakan `ALERT_ACCESS_DENIED` per akun | Audit `ALERT_ACCESS_DENIED` dibaca Super Admin lewat `/audit-logs?action=` | Medium | High | high |
| TM-003 | Remote attacker or forged client | Ingest auth/replay protection lemah | Mengirim/replay event palsu hingga alert dibuat | False dispatch, data integrity loss, DoS | Events, alerts, availability | Ingest key (digest constant-time), jendela timestamp +/-5 menit, ID unik, fingerprint payload HMAC, rate limit 60/menit, atribusi sumber; tests/security/ingest-abuse.test.ts, tests/integration/ingest.test.ts, tests/integration/installations.test.ts | Pendaftaran instalasi terbuka tanpa app attestation: klien palsu dapat mendaftar dan mengirim alert palsu ke stasiun aktif mana pun; tabel instalasi belum dipangkas retensi | Tambahkan Play Integrity / App Attest, pangkas instalasi tanpa sesi, tinjau lonjakan sesi per instalasi (`GET /installations`) dan cabut yang mencurigakan; trusted token strategy, timestamp window, unique IDs, payload fingerprint, rate limits, source attribution | Duplicate/replay counters, alert-volume anomaly | High | High | high |
| TM-004 | Malicious website | Admin browser memiliki cookie aktif | Memicu mutasi tanpa consent | Staff/alert state changed | Accounts, alerts | CSRF per sesi, CORS allowlist, JSON login, cookie SameSite=Strict; tests/security/auth-abuse.test.ts | Integrasi browser frontend belum diuji | Pertahankan guard CSRF pada semua mutasi cookie dan uji saat frontend dibuat | CSRF rejection logs | Medium | High | high |
| TM-005 | Authenticated staff | SSE accepts client station parameter or broad subscription | Subscribe ke event stasiun lain | Real-time PII/alert leakage | PII, alerts | SSE derives station from session, emits minimal metadata, revalidates session/role/station every 30 seconds; isolasi stasiun, batas 3 koneksi/akun, dan penolakan tanpa sesi teruji di `tests/integration/alert-stream.test.ts` | Pub/sub in-memory satu proses; tanpa replay saat reconnect | Pertahankan server-side filtering; broker bersama bila multi-instance | SSE authorization checks | Medium | High | high |
| TM-006 | Concurrent legitimate clients | Alert NEW dilihat beberapa petugas | Race acknowledge menghasilkan dua owner | Operational confusion, inconsistent audit | Alerts, audit | Transaksi dengan kunci baris alert (FOR UPDATE) dan pemeriksaan status; tests/integration/alert-race.test.ts | Tidak ada metrik konflik acknowledge | Atomic conditional update/transaction, unique invariant, return 409 | Metric for acknowledge conflicts | Medium | Medium | medium |
| TM-007 | Remote attacker | Input reaches query/log/output unsafely | Injection, stored XSS payload, atau log forging | Data compromise or operator deception | DB, audit, admin client | Zod strict schema, Prisma dan tagged parameterized lock queries, safe errors; tes auth/staff/BOLA/HTTP | Rendering frontend belum ada (backend API saja); XSS di sisi client belum teruji | Terapkan validasi ketat, query terparameterisasi, dan rendering aman pada fitur berikutnya | Validation-error and suspicious-input metrics | Medium | High | high |
| TM-008 | Attacker or accidental operator | Sensitive data appears in response/error/log/backups | Exfiltrate PII/session/secret | Privacy and account compromise | PII, sessions, secrets | Encryption/redaction implemented; retensi 7/30 hari berjalan otomatis sebagai service Compose `retention` (tests/integration/retention.test.ts) | Key management dan backup controls belum ada | Least privilege, encrypted backups, rotasi kunci | Secret scanning, canary tests, access-log review | Medium | High | high |
| TM-009 | Remote attacker | Public endpoints lack resource limits | Flood login, ingest, analytics, or SSE | API unavailable, delayed alerts | Availability | Rate/body limits, SSE max 3 connections per account/500 per process and 5-minute lifetime | Hosting capacity/proxy config unknown; SSE cap is per process | Shared connection quotas for multi-instance deployment, reverse proxy limits, capacity monitoring | Latency, saturation, open-SSE metrics | High | Medium | medium |
| TM-010 | Supply-chain attacker | Vulnerable/malicious dependency enters build | Execute code or steal secrets | Full service compromise | Runtime, secrets, DB | Lockfile, `npm ci`, dan CI GitHub Actions (typecheck, tes, Newman, `npm audit --omit=dev --omit=optional --audit-level=high`); docs/dependency-audit.md | Tidak ada SBOM/provenance | Minimal dependencies, maintained versions, lockfile, review advisories, CI SCA, no automatic unreviewed major upgrade | Dependency alerts, build provenance review | Medium | High | high |
| TM-011 | Cleanup bug/operator mistake | Retention query too broad | Delete accounts/stations or needed evidence | Data loss | Accounts, stations, audit | Filter tabel eksplisit, satu transaksi, advisory lock anti-jalan-ganda, `--dry-run` yang sama persis dengan run nyata, audit `RETENTION_RUN` berisi jumlah; tests/integration/retention.test.ts | Belum ada bukti backup/restore | Explicit table filters, dry-run count, transaction, backup, retention integration test | Deletion-count alerts and audit record | Low | High | medium |

## Criticality calibration

**Critical:** pre-auth remote code execution; authentication bypass to Super Admin; theft of database/encryption secrets enabling broad PII compromise.

**High:** cross-station PII exposure; forged ingest causing systematic false dispatch; persistent account takeover; supply-chain compromise with runtime access.

**Medium:** bounded DoS; double assignment of individual alerts; cleanup failure recoverable from backup; limited audit-log manipulation.

**Low:** low-sensitivity metadata disclosure; noisy invalid requests with no operational impact; UI-only issue without authorization impact.

## Focus paths for security review

| Path | Why it matters | Related Threat IDs |
|---|---|---|
| 'src/features/auth/', 'src/shared/presentation/' (require-csrf, require-role, guards) | Session validation, CSRF, dan role enforcement | TM-001, TM-004 |
| 'src/shared/domain/station-scope.ts', 'src/features/*/application/' | Central station scoping di use case | TM-002, TM-005 |
| 'src/features/ingest/', 'src/features/installations/' | Internet-facing untrusted event boundary dan pendaftaran instalasi | TM-003, TM-007, TM-009 |
| 'src/features/alerts/application/' | Threshold, deduplication, state transitions, race | TM-003, TM-006 |
| 'src/features/alerts/infrastructure/in-memory-alert-stream.ts' | SSE authentication, filtering, connection limits | TM-005, TM-009 |
| 'src/features/analytics/' | Query range dan station scope | TM-002, TM-009 |
| 'src/workers/', 'src/features/retention/' | Destructive cleanup and anonymization | TM-008, TM-011 |
| 'src/config/*' | Secrets, proxy, cookie, CORS, dan production flags | TM-001, TM-004, TM-008, TM-009 |
| 'prisma/schema.prisma' | Constraints supporting authorization and integrity | TM-002, TM-006, TM-011 |
| 'postman/' and 'tests/security/' | Evidence bahwa negative security cases enforced | TM-001 through TM-011 |
| 'package.json' and lockfile | Runtime dependency and scripts | TM-010 |
| Deployment configuration | HTTPS, proxy trust, Swagger/simulator exposure | TM-004, TM-008, TM-009 |

## Quality check

- [x] Login, staff/station, ingest, alert, analytics, audit, SSE, database, cleanup, dan CI entry points covered.
- [x] Every trust boundary appears in at least one abuse path/threat.
- [x] Runtime, development simulator, test tooling, dan CI are separated.
- [x] User clarification for local plus internet deployment is reflected.
- [x] Unresolved production mobile authentication and hosting details are explicit.
- [x] Planned controls are not misrepresented as implemented controls.

## Notes on use

Threat model ini harus diperbarui setelah route, middleware, schema, dan deployment configuration benar-benar ada. Priority dapat berubah berdasarkan hosting, jumlah pengguna, serta mekanisme autentikasi integrasi mobile.

