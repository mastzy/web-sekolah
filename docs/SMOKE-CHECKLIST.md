# SIMSEK — Smoke Checklist Pasca-Deploy

Jalankan setelah Vercel deploy hijau. Cek di incognito.

## Health Check
- [ ] `curl -s https://sekolah.toikzakiyudin.my.id/api/health | jq .supabaseConfigured`
      → `true`
- [ ] `curl -s https://sekolah.toikzakiyudin.my.id/api/health | jq .env.supabaseDiagnostics.url.resolved`
      → `true`
- [ ] `curl -sI https://sekolah.toikzakiyudin.my.id/assets/<NEW-HASH>.js`
      → `200`, `Content-Type: application/javascript`, `Cache-Control: immutable`
- [ ] `curl -sI https://sekolah.toikzakiyudin.my.id/assets/<OLD-HASH>.js`
      → `404` (bukan `200 OK` + `text/html`)
- [ ] `curl -sI https://sekolah.toikzakiyudin.my.id/index.html | grep Cache-Control`
      → `max-age=0, must-revalidate`

## Browser (incognito)
- [ ] `/` → landing SIMSEK tampil bersih, tidak ada broken image
- [ ] `/login` → badge hijau (Supabase connected), login live berhasil
- [ ] Login admin → `/dashboard/admin` → KPI terisi
- [ ] `/dashboard/admin/kalender` → grid + BackButton + tooltip event
- [ ] `/dashboard/admin/risk` → KPI + chart terisi (live/demo)
- [ ] F5 di 3 halaman sub-modul → tetap di halaman (bukan `/login`)
- [ ] Navigasi via sidebar antar role (logout + login ulang)

## Chunk Error Resilience
- [ ] Buka tab lama (deploy sebelumnya) → setelah deploy baru, navigasi ke `/dashboard/admin`
- [ ] Amati: 1x auto-reload jika chunk lama 404
- [ ] Setelah reload: halaman render bersih
- [ ] Console: `sessionStorage.getItem('simsek:chunk-reload-attempted') === '1'`

## Mobile
- [ ] 375px: tidak horizontal scroll di `/`, `/login`, `/dashboard/admin`
- [ ] 375px: sidebar jadi drawer (hamburger)
- [ ] 375px: table di `/dashboard/admin/risk` scroll horizontal ATAU stacked card

## Performance
- [ ] Lighthouse di `/` → Performance ≥ 85, Accessibility ≥ 95
- [ ] Lighthouse di `/login` → sama
