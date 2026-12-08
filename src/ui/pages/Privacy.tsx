export function Privacy() {
  return (
    <main className="max-w-3xl px-4 pb-20 pt-2 sm:px-10">
      <h1 className="word text-7xl">Privasi.</h1>
      <p className="mt-4 text-sm text-ink-2">Diperbarui 8 Desember 2026</p>

      <section className="mt-10 border-t border-rule pt-8">
        <h2 className="text-xl font-semibold">Yang tetap di perangkatmu</h2>
        <p className="mt-3 text-[15px] leading-relaxed">
          Video kamera diproses langsung di browser dan tidak pernah diunggah. Setelan, kalibrasi, dan riwayat harian
          (total tegak, bungkuk, tidak di depan layar, kedip, pengingat 20-20-20, plus pita menit) disimpan di
          localStorage browser, 30 hari terakhir.
        </p>
      </section>

      <section className="mt-8 border-t border-rule pt-8">
        <h2 className="text-xl font-semibold">Kalau kamu masuk (opsional)</h2>
        <p className="mt-3 text-[15px] leading-relaxed">
          Hanya total harian yang dikirim: detik tegak, detik bungkuk atau miring, detik tidak ada di depan layar,
          jumlah kedip, durasi kedip valid, dan jumlah pengingat 20-20-20, bersama tanggal dan ID acak perangkat.
        </p>
        <p className="mt-3 text-[15px] leading-relaxed">
          Tidak ada video, foto, landmark wajah, atau pita menit yang dikirim. Tanpa masuk, tidak ada yang dikirim ke
          mana pun.
        </p>
      </section>

      <section className="mt-8 border-t border-rule pt-8">
        <h2 className="text-xl font-semibold">Di mana disimpan</h2>
        <p className="mt-3 text-[15px] leading-relaxed">
          Data sinkronisasi disimpan di Supabase (database Postgres), server di Singapura. Tiap pengguna hanya bisa
          membaca dan mengubah barisnya sendiri. Email atau profil Google dipakai untuk akun saja.
        </p>
      </section>

      <section className="mt-8 border-t border-rule pt-8">
        <h2 className="text-xl font-semibold">Menghapus data</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] leading-relaxed">
          <li>
            <b>Hapus data cloud</b> di Setelan, bagian Akun, menghapus semua baris sinkronisasimu di cloud. Data di
            browser ini tetap ada.
          </li>
          <li>
            <b>Hapus semua data</b> di Setelan menghapus data di browser ini dan mengeluarkanmu dari akun. Data di
            cloud tetap ada sampai kamu hapus sendiri.
          </li>
          <li>Keluar dari akun tidak menghapus data lokal perangkat ini.</li>
          <li>Untuk menghapus akunnya sekalian, hubungi lewat kontak di bawah.</li>
        </ul>
      </section>

      <section className="mt-8 border-t border-rule pt-8">
        <h2 className="text-xl font-semibold">Pihak ketiga</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] leading-relaxed">
          <li><b>Google</b>: masuk dengan Google.</li>
          <li><b>Supabase</b>: akun dan penyimpanan data sinkronisasi.</li>
          <li><b>Resend</b>: pengiriman email tautan masuk.</li>
          <li>
            <b>ElevenLabs</b>: klip suara pengingat sudah direkam sebelumnya dan dilayani dari aplikasi ini. Tidak ada
            data kamu yang dikirim ke ElevenLabs.
          </li>
        </ul>
        <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
          Tidak ada iklan, tidak ada pelacak analitik.
        </p>
      </section>

      <section className="mt-8 border-t border-rule pt-8">
        <h2 className="text-xl font-semibold">Kontak</h2>
        <p className="mt-3 text-[15px] leading-relaxed">
          Untuk pertanyaan atau permintaan hapus akun, buka laporan di{' '}
          <a className="link" href="https://github.com/idanfath/jejeg/issues" target="_blank" rel="noopener noreferrer">
            GitHub Issues Jejeg
          </a>.
        </p>
      </section>
    </main>
  );
}
