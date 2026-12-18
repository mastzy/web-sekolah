import React, { useState } from 'react';
import { useEduCore } from '../../context/EduCoreContext';
import { Button, Card, CardBody, CardHeader, Input, FileUpload } from '../../components/ui';
import { DashboardLayout } from '../../components/DashboardLayout';
import { useRoleDashboardPath } from '../../hooks/useRoleDashboardPath';
import { getErrorMessage } from '../../lib/datetime';

export function PengaturanSekolahPage() {
  const { schoolSettings, updateSchoolSettings, notify } = useEduCore();
  const [schoolName, setSchoolName] = useState(schoolSettings.school_name);
  const [schoolAddress, setSchoolAddress] = useState(schoolSettings.school_address || '');
  const [schoolPhone, setSchoolPhone] = useState(schoolSettings.school_phone || '');
  const [schoolEmail, setSchoolEmail] = useState(schoolSettings.school_email || '');
  const [headmasterName, setHeadmasterName] = useState(schoolSettings.headmaster_name || '');
  const [motto, setMotto] = useState(schoolSettings.motto || '');
  const [activeAcademicYear, setActiveAcademicYear] = useState(schoolSettings.active_academic_year || '2025/2026');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await updateSchoolSettings({
        school_name: schoolName.trim(),
        school_address: schoolAddress.trim(),
        school_phone: schoolPhone.trim(),
        school_email: schoolEmail.trim(),
        headmaster_name: headmasterName.trim(),
        motto: motto.trim(),
        active_academic_year: activeAcademicYear.trim(),
        logoFile,
      });
    } catch (err: unknown) {
      notify(getErrorMessage(err, 'Gagal memperbarui pengaturan sekolah.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout
      title="Pengaturan Profil Sekolah"
      subtitle="Kelola identitas kop surat, kepala sekolah, tahun ajaran aktif, dan logo institusi."
      backTo={useRoleDashboardPath()}
    >
      <div className="max-w-2xl mx-auto">
        <Card>
          <CardHeader title="Identitas Resmi Institusi" description="Perubahan informasi ini akan otomatis diterapkan pada seluruh Rapor, Kuitansi, dan Kop Surat resmi." />
          <CardBody>
            <form onSubmit={handleSubmit} className="space-y-4">
              <Input label="Nama Sekolah" value={schoolName} onChange={(e) => setSchoolName(e.target.value)} required />
              <Input label="Alamat Lengkap" value={schoolAddress} onChange={(e) => setSchoolAddress(e.target.value)} />
              <div className="grid grid-cols-2 gap-3">
                <Input label="Nomor Telepon" value={schoolPhone} onChange={(e) => setSchoolPhone(e.target.value)} />
                <Input label="Email Sekolah" type="email" value={schoolEmail} onChange={(e) => setSchoolEmail(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Input label="Nama Kepala Sekolah" value={headmasterName} onChange={(e) => setHeadmasterName(e.target.value)} />
                <Input label="Tahun Ajaran Aktif" value={activeAcademicYear} onChange={(e) => setActiveAcademicYear(e.target.value)} placeholder="2025/2026" />
              </div>
              <Input label="Motto / Slogan Sekolah" value={motto} onChange={(e) => setMotto(e.target.value)} />
              <FileUpload label="Unggah Logo Sekolah Baru" file={logoFile} onFileSelect={setLogoFile} />
              <div className="flex justify-end pt-2">
                <Button size="md" type="submit" loading={submitting}>
                  Simpan Pengaturan & Profil
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      </div>
    </DashboardLayout>
  );
}
