# Tata Kelola Kepatuhan & Privasi Data — NexusCampus SIM

Dokumen ini menjelaskan kebijakan retensi data, pemenuhan hak subjek data (*GDPR-lite / UU PDP*), dan prosedur audit di lingkungan **NexusCampus SIM**.

## 1. Kebijakan Retensi Data Otomatis

Eksekusi kebijakan retensi dikelola melalui tabel `retention_policies` dan dijalankan oleh Super Admin melalui menu **Compliance & Data Governance → Retention Manager** atau melalui endpoint cron terjadwal `POST /api/admin/compliance/retention/run` dengan header `x-cron-secret`.

| Tabel Target | Masa Simpan Default | Tindakan | Tujuan Tata Kelola |
| --- | --- | --- | --- |
| `audit_logs` | 365 hari | `delete` | Menjaga riwayat jejak audit operasional 1 tahun ajaran penuh tanpa menimbun log kedaluwarsa. |
| `copilot_messages` | 90 hari | `delete` | Menghapus riwayat percakapan asisten AI secara berkala untuk meminimalkan penyimpanan konteks. |
| `notifications_read` | 90 hari | `delete` | Membersihkan penanda notifikasi lama yang sudah dibaca pengguna. |
| `live_quiz_answers` | 365 hari | `delete` | Menghapus detail jawaban kuis interaktif lama setelah rekap nilai selesai. |
| `comments` | 730 hari | `anonymize` | Menganonimkan identitas penulis komentar setelah 2 tahun sambil mempertahankan konteks diskusi akademik. |

## 2. Hak Subjek Data (Data Subject Rights)

Siswa, Wali Murid, Guru, Guru BK, dan Staf dapat mengajukan permintaan data melalui endpoint `POST /api/admin/compliance/data-requests` (atau melalui Super Admin di dasbor kepatuhan):

1. **Akses Data (`access`) & Portabilitas (`portability`)**:
   - Subjek data atau wali murid yang sah berhak meminta salinan data terstruktur yang tersimpan pada sistem.
   - Saat dipenuhi oleh Super Admin, sistem mengekspor bundel `.json` (`educore.compliance.subject_export.v1`) berisi data profil, akademik, presensi, tagihan SPP, sertifikasi, dan log audit terkait ke penyimpanan terenkripsi R2 / local preview store dengan tautan unduhan bertanda tangan (`signed-get`).
2. **Perbaikan Data (`rectify`)**:
   - Permohonan pembaruan identitas atau catatan yang kurang akurat; diverifikasi oleh Tata Usaha sebelum status ditandai `fulfilled`.
3. **Penghapusan / Anonimisasi (`delete`)**:
   - Untuk menjaga integritas relasi historis rapor, presensi, dan pembukuan keuangan sekolah, pemenuhan permintaan `delete` melakukan anonimisasi PII (`full_name`, `email`, `phone`) pada profil subjek.

## 3. Alur Penanganan Permintaan Data

1. **Pengajuan (`pending`)**: Permintaan dicatat dengan `subject_type`, `subject_id`, `requested_by`, dan alasan permohonan.
2. **Verifikasi (`processing`)**: Super Admin memverifikasi keabsahan identitas pemohon (untuk wali murid, sistem memvalidasi keterikatan `guardian_id`).
3. **Penyelesaian (`fulfilled` / `rejected`)**:
   - Jika disetujui: sistem mengeksekusi ekspor JSON atau anonimisasi PII secara otomatis dan mencatat `handled_by` serta `fulfilled_at`.
   - Jika ditolak: alasan penolakan (`rejection_reason`) wajib dicatat secara transparan.
4. **Jejak Audit**: Seluruh perubahan kebijakan retensi, eksekusi pembersihan, pengajuan, dan pemrosesan permintaan terekam di `audit_logs` dan dapat diekspor ke CSV untuk keperluan pemeriksaan kepatuhan.

## 4. Persetujuan Eksplisit (`user_consents`), Kebijakan Hukum & DPO

1. **Persetujuan Wellbeing Tracker (`wellbeing_tracker`)**:
   - Siswa wajib menyetujui kebijakan privasi Wellbeing Tracker melalui `POST /api/consents` sebelum mengirim check-in harian di `/dashboard/siswa/wellbeing`, dan berhak mencabut persetujuan kapan saja.
   - Setiap check-in tetap berstatus privat (`is_private = true`) secara default dan tidak pernah masuk ke peringatan risiko maupun dasbor BK tanpa opt-in eksplisit.
2. **Halaman Hukum Publik & SLA**:
   - Kebijakan Privasi tersedia di `/privasi` dan Syarat & Ketentuan di `/syarat` (versi aktif `2026-12-10`).
   - Setiap unduhan bundel portabilitas data (`compliance_export`) melalui `/api/upload/signed-get` divalidasi hanya untuk pemohon, subjek data, atau wali murid terverifikasi, serta dicatat sebagai `DOWNLOAD_COMPLIANCE_EXPORT` di `audit_logs`.
   - SLA penyelesaian hak subjek data: maksimal **14 hari kerja** melalui kontak Petugas Perlindungan Data (DPO) `dpo@sekolah.toikzakiyudin.my.id`.
