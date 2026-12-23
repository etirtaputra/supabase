/**
 * The update log — what changed in ICAPROC, and when.
 *
 * HOUSE RULE (owner's call, 2026-07-30): every update shipped to main adds an
 * entry HERE in the same commit, newest first. `at` is the moment the change
 * was pushed (ISO, UTC) — the page renders it through the settings-driven
 * formatters in the viewer's own timezone, so "when" always reads local.
 *
 * Keep entries in the user's language: what someone will SEE changed, not the
 * code that changed it. One entry per shipped update; details are optional
 * bullets for the parts worth knowing.
 */

export interface ChangelogEntry {
  /** When the update went live — ISO timestamp, UTC. */
  at: string;
  title: string;
  details?: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    at: "2026-12-23T00:06:00Z",
    title: "Dasbor: kartu Perjalanan barang kini menampilkan yang sudah diterima",
    details: [
      "Hitungan baru \"Delivered\": PO yang diterima 30 hari terakhir, lewat tanggal kirim atau penerimaan PO.",
      "Daftar pengiriman yang sudah diterima di bawah yang masih di jalan, terbaru dulu, dengan tanggal dan barangnya.",
      "Tahap \"Arrived\" kini bernama \"At port\" (Di pelabuhan): barang di pelabuhan, menunggu bea cukai. Juga di On the way.",
      "Garis waktu kini mengisi seluruh lebar baris di layar lebar.",
    ],
  },
  {
    at: "2026-12-22T23:47:45Z",
    title: "MIRA: cek ICABOX sebelum bilang dokumen tidak ada",
    details: [
      "Untuk pesanan Purchasing Import ICL, MIRA membuka tautan ICABOX di to-do Basecamp, lalu membandingkannya dengan Drive dan ICAPROC.",
      "Dokumen yang belum ada di Drive disalin ke folder pesanan. Aturan mencatat pembayaran tidak berubah.",
    ],
  },
  {
    at: "2026-12-16T08:35:12Z",
    title: "Cari yang mirip: satu kotak cari model",
    details: [
      "Di tab Cari yang mirip, kotak cari dan pilihan Semua/Kami/Pesaing di atas halaman disembunyikan. Tinggal satu kotak cari untuk model acuan: ketik, lalu ketuk modelnya.",
      "Setelah model dipilih, kartu model acuan punya tombol Ganti model. Pilihan Tampilkan (Semua/Kami/Pesaing) dan spek yang dihitung ada di bawah kartu itu.",
    ],
  },
  {
    at: "2026-12-16T08:33:13Z",
    title: "Tech Specs: tanda nilai terbaik lebih hati-hati",
    details: [
      "Selisih sampai 2% (misalnya berat 1,20 kg dan 1,18 kg) dianggap sama, jadi tidak diberi ✓. Persen, power factor dan IP tetap dibandingkan persis.",
      "Cari yang mirip: ▲/▼ tidak dipasang pada spek ukuran (VA, W, Ah, Wh, arus nominal), karena model yang lebih besar bukan berarti lebih baik.",
    ],
  },
  {
    at: "2026-12-16T08:30:33Z",
    title: "Tech Specs: nilai terbaik ditandai di Bandingkan",
    details: [
      "Tiap spek punya arah: makin tinggi makin baik (↑, misalnya efisiensi, kapasitas, garansi) atau makin rendah makin baik (↓, misalnya berat, THD, waktu transfer). Spek lain (tegangan, ukuran, tipe) tidak dinilai.",
      "Nilai terbaik di tiap baris diberi warna hijau dan ✓. Di bawah kartu kolom ada jumlah baris dengan nilai terbaik.",
      "Harga termurah di antara kolom ditandai \"termurah\".",
      "Cari yang mirip: chip spek diberi ▲ jika lebih baik, ▼ jika lebih buruk dari model acuan.",
    ],
  },
  {
    at: "2026-12-16T08:20:02Z",
    title: "Tech Specs: tampilan Bandingkan dan Cari yang mirip lebih jelas",
    details: [
      "Bandingkan: kolom pertama jadi acuan. Tiap kolom punya kartu: nama, harga, % mirip, selisih harga.",
      "Nilai yang beda dari acuan berwarna kuning, selisih angka dalam % (biru), batang untuk angka. Baris kosong disembunyikan.",
      "Cari yang mirip: kartu model acuan dengan spek yang dihitung. Tiap hasil: % besar dan chip per spek (hijau sama, kuning dekat, merah jauh).",
      "Centang sampai 3 hasil lalu bandingkan sekaligus dengan model acuan.",
    ],
  },
  {
    at: "2026-12-16T07:32:48Z",
    title: "Cari yang mirip: lebih tepat untuk barang solar",
    details: [
      "Panel surya, inverter on-grid, inverter hybrid/off-grid, dan solar charge controller dibandingkan dengan lebih banyak spesifikasi.",
      "Fasa (1 atau 3) dibaca dari teks datasheet, misalnya \"400 3L+N\" atau \"230 L-N\". Fasa beda = tidak mirip.",
      "Panel: ditambah ukuran, Voc, Isc, tegangan sistem, koefisien suhu. Inverter on-grid: arus per MPPT, rentang MPPT, IP.",
    ],
  },
  {
    at: "2026-12-16T05:52:14Z",
    title: "Tech Specs: Model kompetitor, harga pasar, dan Cari yang mirip",
    details: [
      "Model UPS dan baterai kompetitor bisa dimasukkan di Tech Specs dengan field spesifikasi yang sama seperti barang kita, lalu dibandingkan berdampingan.",
      "Tombol + Model kompetitor: isi merek, model, seri, link, spesifikasi, dan harga yang dilihat (Tokopedia, Shopee, dan lain-lain).",
      "Isi dengan MIRA: tempel link Tokopedia/Shopee atau teks halamannya, MIRA mengisi formulir. Periksa dulu, lalu simpan.",
      "Model yang sudah ada ditolak (merek + model sama), jadi harga baru ditambahkan ke model yang sudah ada.",
      "Tab Cari yang mirip: pilih satu model, semua barang di kategori itu diurutkan berdasarkan kemiripan spesifikasi (%), dengan selisih harga.",
      "UPS sekarang punya 42 field spesifikasi, mengikuti datasheet ICA.",
    ],
  },
  {
    at: "2026-12-16T00:14:00Z",
    title: "Kalkulator BOM: Label kembali huruf kapital",
    details: [
      "Semua label, judul kolom, dan judul kartu memakai huruf kapital, termasuk judul kartu seperti MODUL PV.",
      "Satuan tetap ditulis seperti biasanya agar terbaca benar: kW, kWp, Voc, mm², m, Ω/km, Rp/Wp.",
    ],
  },
  {
    at: "2026-12-15T23:41:47Z",
    title: "Kalkulator BOM: Tata letak lebih rapi dan harga diberi label",
    details: [
      "Warna merah/kuning hanya di baris yang bermasalah, bukan seluruh kartu.",
      "Pemilih inverter sekarang di depan, seperti pemilih modul PV.",
      "Angka di formulir rata kiri seperti labelnya. Tabel tetap rata kanan.",
      "Label dan judul kolom memakai huruf biasa, jadi satuan terbaca benar (kW, Voc, mm²).",
      "Kotak angka selebar isinya, jadi formulir lebih hemat tempat.",
      "Tombol ↔ (tautkan ke hasil hitungan) tidak lagi bertumpuk.",
      "Pencari barang menunjukkan jenis harga (Std Cost, TUC, penawaran terbaru, terakhir dipakai, lama) dan di proposal EPC atau kalkulasi mana deskripsi lama dipakai.",
    ],
  },
  {
    at: "2026-12-15T00:31:06Z",
    title: "Kalkulator BOM: Cari barang seperti di EPC Proposal",
    details: [
      "Deskripsi baris BOM: ketik untuk cari katalog, Description Library, proposal lama dan kalkulasi lama.",
      "Katalog: merek, kategori, harga hari ini.",
      "Panah atas/bawah, Enter pilih, Tab pilih lalu lanjut, Esc tutup.",
      "Daftar tidak lagi terpotong oleh tabel.",
    ],
  },
  {
    at: "2026-12-15T00:21:35Z",
    title: "Kalkulator BOM: Warna kartu ikut angka terbaru",
    details: [
      "Masalah selesai: warna kartu hilang.",
      "Angka berubah: warna ikut berubah (merah/kuning).",
      "Merah dan kuning dalam satu kartu: merah.",
    ],
  },
  {
    at: "2026-12-15T00:11:31Z",
    title: "Kalkulator BOM: Kartu bermasalah diberi warna",
    details: [
      "Kartu atau kotak yang berisi isian Perlu diperbaiki: latar merah muda.",
      "Isian Perlu dicek: latar kuning muda.",
      "Garis merah/kuning di isian tetap ada.",
    ],
  },
  {
    at: "2026-12-14T23:49:50Z",
    title: "Kalkulator BOM: Teks tidak bertabrakan",
    details: [
      "Tabel \"Apa tertaut ke apa\": nama tab sumber turun baris, tidak menimpa kolom Aturan.",
      "Judul kolom Bill of Material turun baris bila sempit.",
    ],
  },
  {
    at: "2026-12-14T11:37:15Z",
    title: "Kalkulator BOM: Perbaikan istilah Bahasa",
    details: [
      "Menu langkah tanpa masalah: \"Semua aman\" (sebelumnya \"Kosongkan\").",
      "\"Siap dibuat penawaran?\", \"Array modul\", \"Kapasitas sistem (kWp)\".",
    ],
  },
  {
    at: "2026-12-14T11:29:07Z",
    title: "Kalkulator BOM: Pas di layar laptop",
    details: [
      "Lebar kolom ikut lebar layar, angka tetap rata kanan dan sama di semua tabel.",
      "Skenario harga: kolom label tetap di kiri saat digeser, tombol tidak terpotong.",
      "Menu langkah: nama panjang turun baris, lencana Perlu diperbaiki tetap di dalam kotak.",
      "Baris ringkasan atas: di bawah 1536 px hanya angka cek, Total dan Rp/Wp tetap terlihat.",
    ],
  },
  {
    at: "2026-12-14T07:00:11Z",
    title: "Kalkulator BOM: Grid yang sama di semua tabel",
    details: [
      "Tabel Mounting, Sipil (area, O&M), Pekerjaan (item, tenaga kerja, cek biaya), Parameter, PVsyst dan Tautan: lebar kolom angka sama, rata kanan.",
    ],
  },
  {
    at: "2026-12-14T00:27:49Z",
    title: "Kalkulator BOM: Satu grid untuk semua tabel, ringkasan atas satu baris",
    details: [
      "Tabel kabel (atap, kabel PV), tray (kabel, ukuran) dan BOM: lebar kolom angka sama, rata kanan, seperti Skenario harga.",
      "Ringkasan atas jadi satu baris tipis: kWp, modul, inverter, total, Rp/Wp, cek. Tabel tampil lebih banyak.",
    ],
  },
  {
    at: "2026-12-14T00:14:07Z",
    title: "Kalkulator BOM: Skenario harga lebih rapi",
    details: [
      "Kolom skenario lebih ringkas, lebar sama.",
      "Isian margin, kWh, judul dan total rata kanan, satu garis.",
    ],
  },
  {
    at: "2026-12-14T00:02:05Z",
    title: "Kalkulator BOM: Skenario harga di Review & Proposal",
    details: [
      "Kartu baru Skenario harga: isi margin per kategori/baris (seperti BOM Hon Chuan) dan energi kWh (P50, P90, garansi).",
      "Tiap skenario tampil: total, Rp/Wp, margin kotor, Rp/kWh tahun 1 dan selama umur proyek. Skenario termurah ditandai.",
      "Tombol Pakai untuk proposal: margin skenario terpilih masuk ke BOM.",
      "Untuk negosiasi tender: lihat harga terendah yang masih bisa diterima.",
    ],
  },
  {
    at: "2026-12-13T23:50:52Z",
    title: "Kalkulator BOM: contoh terisi diperbarui ke Hon Chuan R2 terbaru",
    details: [
      "Kabel feeder AC combiner ke interkoneksi sekarang 6 × NYY 1C×240 mm² per fasa (dulu 4 × NYY 300, kurang). Kapasitas 2.735 A, kebutuhan 2.680 A: lolos.",
      "Arde feeder 3 × NYA 1×240 mm². Tray AC ACDP → PBI → trafo pakai ukuran 800 × 100.",
      "Aksesoris kabel AC (skun 240/185/95) Rp 48,5 jt. Aksesoris tray: 5 % di tray DC, 50 % di tray AC.",
      "Total tanpa PPN Rp 22,197 M; Excel R2 Rp 22,309 M. Selisih karena kalkulator tidak menghitung dua kali kabel DC Factory Timur 2 dan konektor 4 mm.",
      "Kalkulasi yang sudah disimpan dari contoh lama tidak berubah. Klik Contoh terisi untuk versi baru.",
    ],
  },
  {
    at: "2026-12-12T13:26:43Z",
    title: "Kalkulator BOM: baris arde PV dan panel MV terhubung ke hitungan, spesifikasi kabel PV dilengkapi",
    details: [
      "Kalkulasi baru: kabel arde PV NYA 1×6 mm² = jumlah baris modul × 4 m + 250 m (aturan workbook EPC 'Total ARRay × 4 + 250'). Jumlah baris modul diambil dari tab Mounting.",
      "Kalkulasi baru: Panel MVMDP 20 kV dan trafo step-up = 1 bila ada segmen AC tegangan menengah (≥ 1 kV) dengan sirkuit, 0 bila hanya TR.",
      "Kalkulasi yang sudah tersimpan tidak berubah. Engineer tetap bisa mengganti baris ke angka ketik, atau menghubungkan baris lama lewat pilihan link.",
      "Tetap diketik: NYA 1×35 mm², kabel RS485, panel AC combiner, panel breaker, terminasi, zero export. Workbook hanya berisi angka ketik untuk baris ini.",
      "Katalog: 12 kabel PV (JJLAPP, Slocable, Suntree, Sunkean 4/6/10 mm²) kini punya rating 60 °C (EN 50618 Tabel A.3). Kabel PV siap: 19 dari 23.",
    ],
  },
  {
    at: "2026-12-12T12:30:00Z",
    title: "Kalkulator BOM: tombol Fix untuk inverter, string dan PVsyst",
    details: [
      "String terlalu panjang (tegangan dingin di atas batas): Fix ke jumlah modul/string terpanjang yang lolos, plus opsi tambah string agar kWp tetap.",
      "String per inverter melebihi input MPPT: Fix isi penuh tiap inverter dan tambah jumlah inverter, atau ganti ke inverter katalog yang muat.",
      "Arus per MPPT melebihi batas: Fix kurangi string per inverter dan tambah inverter, atau inverter katalog dengan batas arus lebih tinggi.",
      "PVsyst beda (daya AC, string, modul, inverter): tombol Match PVsyst mengikuti jumlah inverter, string dan panjang string di laporan.",
      "Pembagian string per atap ikut menyesuaikan. Setiap Fix menampilkan pratinjau sebelum diterapkan.",
    ],
  },
  {
    at: "2026-12-12T12:10:00Z",
    title: "Kalkulator BOM: ringkasan terkunci di atas, pilihan katalog di kiri",
    details: [
      "Ringkasan (kapasitas, modul · string, inverter, total, Rp/Wp, cek) tetap di atas saat halaman digulir, seperti freeze pane.",
      "Satu baris tipis di semua layar; di HP baris ini bisa digeser ke samping.",
      "Pilihan katalog sekarang di kiri, dekat judul: modul PV, inverter, kabel AC, kabel arde, set mounting perusahaan.",
      "Kabel AC: pilihan katalog sekarang di atas tipe dan ukuran kabel, karena pilihan ini yang mengisi keduanya.",
    ],
  },
  {
    at: "2026-12-12T11:51:00Z",
    title: "Kalkulator BOM: tombol Duplikat (⧉) di setiap baris",
    details: [
      "Klik ⧉ di samping tombol hapus untuk menyalin baris. Salinan muncul tepat di bawahnya dengan semua isian yang sama. Tidak perlu ketik ulang.",
      "Berlaku untuk grup inverter, atap, segmen kabel AC, baris BOM, susunan dan set mounting, jalur tray beserta kabelnya, ukuran tray, area sipil, item O&M, item pekerjaan dan tim kerja.",
      "Baris BOM yang disalin tetap memakai link jumlah yang sama, barang katalog, merek, catatan, margin dan harga pasang. Tanda sudah dicek gambar tidak ikut disalin.",
      "Item O&M dan pekerjaan yang disalin ikut membawa baris BOM-nya.",
    ],
  },
  {
    at: "2026-12-12T11:26:00Z",
    title: "Kalkulator BOM: halaman memakai lebar layar penuh dan tidak bergeser",
    details: [
      "Menu langkah kini tetap di kiri layar. Kalkulator mengisi bagian tengah.",
      "Saat daftar Perlu diperbaiki dibuka, halaman tidak lagi bergeser ke kanan. Daftar tampil di kanan, kalkulator menyempit dari kanan saja.",
    ],
  },
  {
    at: "2026-12-12T11:22:00Z",
    title: "Kalkulator BOM: klik isian bermasalah langsung menandai masalahnya di daftar",
    details: [
      "Klik isian yang bergaris merah atau kuning: daftar Perlu diperbaiki terbuka di samping dan masalahnya langsung ditandai. Tidak perlu klik Lihat di daftar lagi.",
      "Keterangan di bagian bawah layar dihapus. Garis merah atau kuning pada isian tetap ada.",
      "Di layar sempit, pakai tombol Perlu diperbaiki untuk membuka daftar.",
    ],
  },
  {
    at: "2026-12-12T11:10:00Z",
    title: "Kalkulator BOM: keterangan masalah tidak lagi menutupi isian",
    details: [
      "Saat klik isian yang punya masalah, keterangannya kini tampil di bagian bawah layar. Isian dan kolom di sebelahnya tetap terlihat.",
      "Teks masalah tampil lengkap, tidak terpotong. Klik untuk membukanya di daftar Perlu diperbaiki.",
      "Jika isian ada di bagian bawah layar, keterangan tampil di bagian atas.",
    ],
  },
  {
    at: "2026-12-12T11:01:00Z",
    title: "Kalkulator BOM: pilihan katalog bisa dicari, barang yang siap tampil paling atas",
    details: [
      "Pilihan modul, inverter, kabel PV dan kabel AC kini bisa diketik. Ketik sebagian nama model, misalnya \"330\" atau \"NYY 4x95\". Huruf besar kecil, spasi dan tanda × tidak berpengaruh.",
      "Barang yang datanya lengkap tampil dulu di bagian Siap. Barang yang datanya masih kurang tampil di bawah, di bagian Ada yang kurang, dengan keterangan data apa yang kosong.",
      "Pakai panah atas dan bawah untuk memilih, Enter untuk mengambil, Esc untuk menutup tanpa mengubah pilihan.",
    ],
  },
  {
    at: "2026-12-12T00:56:00Z",
    title: "Kalkulator BOM: menu bagian di kiri dan tautan dua arah ke Perlu diperbaiki",
    details: [
      "Di bawah langkah yang terbuka kini ada daftar bagiannya. Klik untuk langsung ke bagian itu, misalnya Kabel DC, Kabel AC atau Cable tray.",
      "Bagian yang sedang terlihat ditandai. Bagian yang punya masalah diberi titik merah atau kuning.",
      "Klik Buka di daftar Perlu diperbaiki: di layar lebar daftar tetap terbuka di samping, dan masalah yang dipilih ditandai.",
      "Isian yang punya masalah diberi garis merah atau kuning. Klik isian itu untuk melihat masalahnya dan membukanya di daftar.",
    ],
  },
  {
    at: "2026-12-11T04:00:00Z",
    title: "Kalkulator BOM: single line dan tabel BOM lebih rapi",
    details: [
      "Single line memakai grid tetap: kotak sama lebar dan tinggi, panah di tengah, chip atap juga dalam grid.",
      "Tabel BOM muat tanpa geser ke samping di layar biasa. Deskripsi lebih lebar.",
      "Qty dan biaya dari perhitungan tampil dalam kotak setinggi isian. Sumber dan How? dalam satu baris.",
      "Tombol ↔ pindah ke kiri angka. Judul kolom pendek dan sejajar. Rp/Wp tampil di bawah Total.",
    ],
  },
  {
    at: "2026-12-11T02:15:00Z",
    title: "Kalkulator BOM: kolom dan tabel rata",
    details: [
      "Semua kolom isian dalam satu baris kini sejajar, walaupun judul kolomnya dua baris.",
      "Tabel isian rata: judul kolom di bawah, isian dan teks hasil di atas. Tombol, chip dan catatan di samping isian ikut sejajar.",
      "Tabel walkway, lifeline dan pembersihan air: nama area lebih lebar, hasil tampil per baris pendek.",
      "Kolom nama atap yang tetap terlihat kini mengikuti warna tema.",
    ],
  },
  {
    at: "2026-12-11T02:00:00Z",
    title: "Kalkulator BOM: tampilan lebih ringkas",
    details: [
      "Panel Perlu diperbaiki menjadi laci di kanan. Tombol di bawah langkah menunjukkan jumlah masalah, peringatan, baris tanpa harga dan ide ubah ukuran. Area kerja memakai lebar penuh.",
      "Ide ubah ukuran tampil sebagai chip di baris kabel atau tray-nya sendiri, misalnya ↑ 10 mm². Klik chip untuk melihat dampaknya, lalu Terapkan.",
      "Single line ada di atas tabel kabel string per atap. Klik kotak untuk ke barisnya. Kolom nama atap tetap terlihat saat tabel digeser.",
      "Klik Buka pada masalah atau peringatan: langkahnya terbuka dan kolom yang perlu dicek diberi tanda dan langsung siap diketik.",
    ],
  },
  {
    at: "2026-12-11T01:23:00Z",
    title: "Proposal EPC: tanda BOM dan catatan baris yang berubah",
    details: [
      "Daftar proposal: tanda BOM pada proposal yang dibuat dari kalkulasi BOM, dan filter Dari BOM / Bukan dari BOM.",
      "Halaman proposal: strip di atas menyebut kalkulasi BOM asalnya dan jumlah baris yang berubah, tidak ada di BOM, atau dihapus.",
      "Baris yang diubah dari BOM diberi tanda ≠ BOM. Arahkan kursor untuk melihat nilai BOM dan nilai sekarang.",
    ],
  },
  {
    at: "2026-12-11T01:16:00Z",
    title: "Kalkulator BOM: saran dari isian sebelumnya",
    details: [
      "Kolom teks (pelanggan, lokasi, model, nama grup/atap/segmen/tray/mounting/sipil/pekerjaan, satuan, catatan) menyarankan isian yang pernah diketik.",
      "Deskripsi BOM: grup Pernah dipakai di bawah hasil katalog.",
      "Sumber: kalkulasi sebelumnya, pelanggan CRM, proposal lama dan EPC Description Library. Tidak ada data pemasok.",
    ],
  },
  {
    at: "2026-12-11T00:48:00Z",
    title: "Kalkulator BOM: enam langkah, panel masalah dan diagram satu garis",
    details: [
      "Dua belas tab menjadi enam langkah sesuai urutan desain.",
      "Panel masalah di samping pekerjaan, dengan tombol Buka dan Perbaiki. Usulan ganti ukuran kabel dan tray dicek lewat perhitungan dan bisa dilihat dulu sebelum Terapkan.",
      "Diagram satu garis bisa diklik.",
      "Tabel BOM: tanda hitung/ketik, konfirmasi, catatan, tanda item terbuka, filter dan rumus =.",
      "Langkah Tinjau: kesiapan, tanda tangan engineer kedua, dan pilihan membuat, memperbarui atau menautkan EPC Proposal.",
      "Undo/redo. Cara hitung tidak berubah.",
    ],
  },
  {
    at: "2026-12-11T00:21:00Z",
    title: "Cegah data ganda: Kotak Masuk, MIRA dan input manual",
    details: [
      "Penawaran, PO dan pembayaran yang sudah ada di ICAPROC ditolak saat dimasukkan lagi, dari jalur mana pun: Kotak Masuk, Tanya MIRA, MIRA lewat Telegram atau input manual.",
      "Pesannya menyebut data yang sudah ada, kapan dimasukkan dan oleh siapa, mis. \"sudah dimasukkan 3 Des 2026 oleh Aisyah\".",
      "Dicek: penawaran dengan pemasok, tanggal atau nomor dan total yang sama (selisih ≤ 0,5%); PO dengan nomor yang sama; pembayaran DP/pelunasan dengan PO, jumlah dan tanggal yang sama.",
      "Kalau memang bukan data ganda, ketik alasannya lalu Simpan saja. MIRA tidak bisa melewati cek ini.",
      "Halaman periksa: tiap baris diberi tanda \"Baru dari pemasok ini\", \"Harga sama sudah ditawarkan\" atau harga lama. Dokumen PO untuk penawaran yang sudah ada bisa langsung dibuat PO dari penawaran itu.",
      "File perbandingan harga dengan beberapa pemasok dipecah menjadi satu kartu per pemasok (Bagian 1 dari n).",
    ],
  },
  {
    at: "2026-12-10T23:42:00Z",
    title: "Kalkulator BOM: pilih model, parameter terisi dari spesifikasi",
    details: [
      "Pilih modul PV, inverter atau kabel: semua parameter terisi dari spesifikasi item.",
      "Nilai yang diubah engineer diberi warna kuning, nilai katalog tetap tampil di sampingnya, dengan tombol kembali ke katalog.",
      "Kabel: ampacity, diameter luar, resistansi 20 °C dan berat dibaca dari katalog. Nilai IEC 60228 hanya dipakai kalau data katalog kosong. Sumber nilai ditampilkan.",
      "Strings per MPPT bisa berupa daftar, mis. 4/5/5/4/5/5. Huawei SUN2000-330KTL-H1 kini 28 string, dicek per MPPT.",
      "Item yang belum siap menyebut spesifikasi yang kurang, dengan link ke itemnya.",
      "Impor file PVsyst .PAN (modul) dan .OND (inverter): cek nilai lama vs baru sebelum simpan. File asli disimpan bersama item. File biner atau terenkripsi ditolak.",
    ],
  },
  {
    at: "2026-12-10T23:41:00Z",
    title: "Kotak Masuk: satu kotak unggah, pembayaran, dan obrolan Tanya MIRA",
    details: [
      "Satu kotak unggah: Tambah dokumen. Taruh PI, penawaran, PO, bukti bayar, BL atau AWB — PDF, foto, Excel atau CSV. ICAPROC mengenali jenisnya sendiri. Kirim ke MIRA dan Tempel teks dihapus.",
      "Satu halaman periksa untuk semua jenis, di samping file asli. Jenisnya bisa diganti: Penawaran / PI, PO atau Pembayaran.",
      "Bukti bayar menjadi draf pembayaran yang dicocokkan ke PO-nya. Simpan mencatat pembayaran: jumlah per PO, biaya bank dan rekening.",
      "Baru: Tanya MIRA. Ngobrol dengan MIRA langsung di ICAPROC, tanpa bolak-balik ke Telegram. Tempel gambar, taruh atau lampirkan file (sampai 10 file, masing-masing 20 MB).",
      "Kalau MIRA mengisi data, isiannya kembali sebagai draf di Kotak Masuk. Tidak ada yang tersimpan sampai Anda memeriksa dan menekan Simpan.",
      "Hanya owner dan buy_admin. Sales tidak bisa membukanya. Setiap obrolan dan setiap draf dicatat.",
    ],
  },
  {
    at: "2026-12-10T22:48:00Z",
    title: "Kotak Masuk: kirim penawaran atau PO ke MIRA, periksa drafnya, lalu simpan",
    details: [
      "Baru di Kotak Masuk: Kirim ke MIRA. Pilih Penawaran atau PO, lalu unggah PDF, foto, Excel atau CSV, atau tempel teksnya.",
      "MIRA hanya membaca. Drafnya terbuka di samping file asli: pemasok, perusahaan dan item dicocokkan ke data ICAPROC, kolom yang ragu atau belum cocok diberi tanda.",
      "Total baris, subtotal dan total dicek. Selisih diberi tanda kuning; kolom merah harus diperbaiki sebelum Simpan.",
      "Tidak ada yang tersimpan sampai Anda menekan Simpan. Penawaran disimpan Open; PO disimpan Draft di bawah penawaran Accepted.",
      "Hanya owner dan buy_admin. Setiap impor dicatat: siapa, kapan, file, jawaban MIRA dan apa yang diubah sebelum Simpan.",
    ],
  },
  {
    at: "2026-12-10T00:02:00Z",
    title: "Kalkulator BOM: contoh Hon Chuan R2 sesuai yang dikirim, saran perbaikan di setiap error",
    details: [
      "Contoh Hon Chuan R2 kini memakai harga dan item R2 yang dikirim: kabel SSB → trafo, panel DC combiner, CCTV, asuransi pekerja, izin.",
      "Error kabel AC kini menyebut perbaikannya: berapa run per fasa yang dibutuhkan pada ukuran ini.",
      "Error susut tegangan DC kini menyebut ukuran kabel yang lolos, atau panjang loop terjauh yang masih lolos.",
      "Lifeline: jumlah angkur ujung, angkur tengah-ujung dan angkur antara bisa diketik dari layout. Kosong = dihitung dari panjang.",
    ],
  },
  {
    at: "2026-12-09T23:45:00Z",
    title: "Dasbor: kartu Perjalanan barang",
    details: [
      "Kartu baru di dasbor: setiap pengiriman yang masih di jalan, satu baris per kapal / BL / kontainer.",
      "Tiap baris: nomor PO, supplier, ETA, tanda terlambat atau segera tiba, barang utama dan jumlahnya, kapan terakhir diperbarui.",
      "Hitungan per tahap di atas: Booked, Loaded, In transit, Arrived, Released. Yang sudah diterima hilang dari kartu.",
      "Terlihat untuk peran pembelian (owner, buy_admin, data_entry, finance, viewer). Tautan ke daftar lengkap On the way.",
    ],
  },
  {
    at: "2026-12-08T10:45:00Z",
    title: "Perbaikan: jumlah barang di On the way tidak lagi terpotong",
    details: [
      "Jumlah yang panjang (mis. \"10.800 ×\") kini tetap satu baris; nama barang selalu mulai di garis yang sama.",
      "Garis biru di kiri kini muncul di setiap pengiriman yang dibuka, bukan hanya yang pertama.",
    ],
  },
  {
    at: "2026-12-08T10:30:00Z",
    title: "On the way: tampilan baris yang dibuka lebih rapi",
    details: [
      "Baris yang dibuka kini satu panel utuh dengan garis biru di kiri — tidak ada lagi sorotan terang yang hanya menutupi separuh baris saat kursor lewat.",
      "Kotak PO tanpa garis tepi tebal; nomor PO dan tombol di atas, garis tipis, lalu daftar barang. Jarak antar bagian dirapikan.",
      "Pengiriman dengan satu PO menaruh tombol langkah berikut (mis. \"Dimuat hari ini\") di kotak PO itu, di samping Ubah dan Riwayat.",
    ],
  },
  {
    at: "2026-12-08T10:00:00Z",
    title: "On the way: tombol lebih kecil di HP, layar desktop terisi",
    details: [
      "Di HP, tombol Ubah dan Riwayat lebih kecil dan kini sebaris dengan nomor PO.",
      "Di desktop, PO dalam satu pengiriman ditampilkan berdampingan (dua kolom), barangnya tetap ditulis ke bawah; garis waktu dibuat lebih lebar.",
    ],
  },
  {
    at: "2026-12-08T09:40:00Z",
    title: "On the way: barang di tiap PO ditulis ke bawah",
    details: [
      "Barang dalam satu PO kini satu kolom, dari atas ke bawah — tidak lagi dibagi dua kolom.",
      "Garis waktu (Dimuat · ETD · ETA · Rilis) diletakkan dekat nomor PO dan lebih ringkas, sehingga satu pengiriman muat rapi dalam satu screenshot.",
    ],
  },
  {
    at: "2026-12-08T09:20:00Z",
    title: "On the way: nomor PO jadi judul, siap di-screenshot",
    details: [
      "Setiap baris kini dibuka dengan nomor PO/PI yang ikut di dalamnya (mis. \"PIO-2026016 + PIO-2026019\"), besar dan tebal; kapan tiba ditulis lebih kecil di bawahnya.",
      "Garis waktu memakai istilah forwarder: Dimuat · ETD · ETA · Rilis (menjadi Berangkat / Tiba setelah terjadi).",
      "Nilai PO (Dipesan / Lunas / Sisa) tidak ditampilkan lagi di On the way.",
      "Tombol langkah berikut (mis. \"Berangkat hari ini · 2 PO\") pindah ke pojok kanan bawah, setelah daftar barang.",
    ],
  },
  {
    at: "2026-12-08T08:50:00Z",
    title: "On the way: buka baris untuk melihat barang di tiap PO",
    details: [
      "Saat baris pengiriman dibuka, setiap PO menampilkan daftar barangnya (jumlah × nama), dikelompokkan per PO.",
      "Peringatan dan tombol langkah berikut yang sama untuk semua PO di satu kapal/BL kini ditampilkan sekali saja (mis. \"Berangkat hari ini · 2 PO\" mencatat semuanya sekaligus).",
      "Klik nomor PO (di baris atau di dalamnya) membuka deal tersebut di tab baru, jadi daftar On the way tidak hilang.",
    ],
  },
  {
    at: "2026-12-08T08:20:00Z",
    title: "On the way lebih mudah dibaca: kapan tiba dulu, lalu posisinya",
    details: [
      "Nama supplier ditulis sekali sebagai judul, dengan pengiriman-pengirimannya di bawahnya.",
      "Setiap baris dimulai dengan kapan barang tiba (\"Tiba 16 Dec · 8 hari lagi\"; merah bila terlambat), lalu posisinya sekarang (berangkat kapan, atau seharusnya sudah berangkat).",
      "Tiga kolom tanggal dan label tahap diganti satu garis waktu kecil: Dimuat · Berangkat · Tiba · Rilis — titik penuh = sudah terjadi, titik kosong = rencana.",
      "Kapal, BL dan nomor PO yang ikut di dalamnya ada di satu baris. Urutan dalam tiap supplier: yang paling cepat tiba dulu (bisa diganti ke Keberangkatan atau Dimuat).",
    ],
  },
  {
    at: "2026-12-08T07:50:00Z",
    title: "Perbaikan: Deal Lookup tidak bisa dibuka (Application error)",
    details: [
      "Filter \"Menunggu …\" yang baru salah membaca PO yang semua langkahnya sudah selesai, sehingga halaman Deal Lookup gagal dimuat. Sudah diperbaiki dan diuji dengan data asli.",
    ],
  },
  {
    at: "2026-12-08T07:40:00Z",
    title: "On the way: satu baris per kapal, dengan PO yang ikut di dalamnya",
    details: [
      "Tombol 🚢 On the way kini menampilkan tabel: satu baris per kiriman bersama — BL sama, kontainer sama, atau kapal + voyage sama — dengan semua PO yang ikut di dalamnya.",
      "Kolom: Supplier · Kapal · BL · PO · Dimuat · ETD · ETA · Tahap. Urutan awal: supplier, lalu tanggal dimuat, ETD, ETA; klik judul kolom untuk mengurutkan menurut tanggal itu.",
      "PO yang belum punya kapal/BL tetapi dimuat di hari yang sama dari supplier yang sama digabung dengan tanda \"belum pasti\".",
      "Tanggal miring = rencana; tanda * = tanggal antar-PO berbeda (yang paling awal ditampilkan). Klik baris untuk membuka tracker tiap PO; klik nomor PO untuk membuka deal-nya.",
    ],
  },
  {
    at: "2026-12-08T07:10:00Z",
    title: "Tab Progress dipensiunkan — semuanya kini di Deal Lookup",
    details: [
      "Filter baru \"Menunggu …\" di Deal Lookup: pilih langkah (DP, pelunasan, dokumen, PIB, …) untuk melihat deal yang sedang menunggu langkah itu, dengan jumlahnya — pengganti kolom-kolom papan Progress.",
      "\"Needs action\" punya butir baru: PIB & OPS belum dicatat — barang sudah masuk dan lunas, tetapi bea masuk belum dicatat, jadi landed cost terlalu rendah. Kini untuk SEMUA impor, bukan hanya yang dulu ada di papan.",
      "Di garis milestone deal ada tombol langkah berikutnya (Catat DP / Catat pelunasan / Catat PIB / OPS) yang membuka Payments dengan PO itu sudah terpilih.",
      "Tautan lama ke tab Progress membuka Deal Lookup. Centang \"Dipantau MIRA\" (dulu \"On Progress board\") tetap ada di deal.",
    ],
  },
  {
    at: "2026-12-08T06:20:00Z",
    title: "Tracker kiriman lebih ringkas",
    details: [
      "Di desktop satu kiriman kini satu baris: status dan rute di kiri, milestone di tengah, tombol langkah berikutnya di kanan. Daftar \"On the way\" jauh lebih pendek.",
      "Di HP bagiannya tersusun rapat, tanggal dan nama milestone tetap terbaca utuh.",
      "Detail (BL, kapal, rute, kontainer, free time) ada di satu baris kecil di bawah status; peringatan tetap tampil di bawahnya.",
    ],
  },
  {
    at: "2026-12-08T04:40:00Z",
    title: "Tombol salin di iPhone kini benar-benar menyalin",
    details: [
      "Di iPhone (Safari, Brave, Chrome — semuanya memakai mesin Apple) tombol salin bisa tampak bekerja tetapi tidak ada yang bisa di-paste. Sekarang penyalinan dijalankan dua cara sekaligus saat tombol diketuk, jadi salah satunya selalu masuk.",
      "Jika browser tetap menolak, nomornya muncul di kotak kecil — tekan lama lalu Salin.",
      "Berlaku untuk semua tombol salin: Deal Lookup, Products, Item Editor, dan salin penawaran WhatsApp.",
    ],
  },
  {
    at: "2026-12-08T03:10:00Z",
    title: "Deal Lookup: tombol salin di kartu deal berfungsi lagi",
    details: [
      "Tombol salin nomor PO / PI di baris atas kartu deal (tampilan Card, juga di HP) kini benar-benar menyalin. Sebelumnya di Safari (iPhone/Mac) dan Firefox ketukan diteruskan ke kartu, jadi kartu terbuka/tertutup dan tidak ada yang tersalin.",
      "Tombol × pada peringatan Mismatch dan \"+ Create PO\" di baris yang sama ikut diperbaiki.",
    ],
  },
  {
    at: "2026-12-08T02:25:00Z",
    title: "Kiriman: milestone baru \"Dimuat\" — barang sudah di kontainer, belum berlayar",
    details: [
      "Di form kiriman ada tanggal baru \"Dimuat (di kontainer)\", antara ETD dan ATD. Isi saat supplier atau forwarder mengabarkan kontainer sudah dimuat — biasanya beberapa hari sebelum BL ada.",
      "Tracker menulis \"Dimuat di kontainer 5 Des — menunggu berlayar\" dan ETD-nya (atau \"Belum ada ETD\"). Jika ETD sudah lewat dan belum ada keberangkatan, muncul peringatan untuk menanyakan tanggal baru ke forwarder.",
      "Garis milestone di Deal Lookup kini punya langkah \"Dimuat\" setelah DP. Hanya untuk kiriman laut dan udara; kurir dan darat tidak.",
      "Di HP milestone tersusun dalam baris yang rata, paling banyak lima per baris (mis. 4 + 4 + 3).",
    ],
  },
  {
    at: "2026-12-08T01:45:00Z",
    title: "Deal Lookup: perjalanan setiap order dalam satu garis milestone",
    details: [
      "Buka sebuah deal: di paling atas ada satu garis milestone dari PI diterima, PO dikirim, DP, pelunasan, dokumen (CI · PL · BL), hard copy, berangkat, tiba, PIB & OPS, sampai barang diterima — seperti milestone di Sales Order.",
      "Setiap kartu deal kini menunjukkan pratinjaunya: satu segmen per milestone, segmen pelunasan terisi sesuai pembayaran, dan nama milestone terjauh yang sudah tercapai.",
      "CI dan PL dicentang langsung di deal (\"CI diterima\", \"PL diterima\"); BL terisi sendiri dari data kiriman. \"Dokumen dicek\" dan \"Hard copy diterima\" juga bisa dicentang di sini — sama dengan papan Progress.",
      "Di HP milestone tersusun dua baris berisi lima, jadi semuanya terlihat tanpa menggeser.",
    ],
  },
  {
    at: "2026-12-07T07:35:00Z",
    title: "ETA otomatis dari VesselFinder dimatikan (belum berlangganan)",
    details: [
      "ICAPROC tidak memakai kunci API VesselFinder berbayar, jadi ETA kiriman laut tetap diisi dari dokumen atau dari forwarder, seperti sebelumnya.",
      "Baris 📡 dan tombol \"Cek sekarang\" tidak muncul di pelacak kiriman. Nomor IMO tidak wajib — isi saja bila tertera di BL.",
      "Fiturnya disimpan: begitu kunci API dipasang, ETA kembali diperbarui otomatis setiap pagi.",
    ],
  },
  {
    at: "2026-12-07T07:30:00Z",
    title: "ETA kiriman laut kini diperbarui otomatis dari kapalnya (VesselFinder)",
    details: [
      "Setiap pagi ICAPROC menanyakan posisi setiap kapal yang masih berlayar ke VesselFinder (berdasarkan nomor IMO). Bila kapal menuju pelabuhan bongkar kiriman kita, ETA yang disiarkan kapal langsung dipakai — riwayatnya tercatat sebagai \"VesselFinder (automatic)\".",
      "Bila kapal menuju pelabuhan lain (mis. transshipment di Singapura), ETA tidak diubah dan pelacak memberi tahu alasannya.",
      "Di pelacak kiriman: baris 📡 menunjukkan apa kata kapal dan kapan terakhir dicek, tombol \"Cek sekarang\", dan \"Isi ETA manual\" untuk kiriman yang ETA-nya lebih tepat dari forwarder.",
      "Isi nomor IMO kapal (ada di BL) agar ETA bisa diperbarui sendiri.",
      "Fitur ini aktif setelah kunci API VesselFinder dipasang.",
    ],
  },
  {
    at: "2026-12-07T06:30:00Z",
    title: "Pelacakan impor kini ada di Deal Lookup",
    details: [
      "Tab Pelacakan Impor digabung ke Deal Lookup — tidak perlu pindah tab lagi untuk tahu di mana barangnya.",
      "Setiap deal yang barangnya masih dalam perjalanan menampilkan satu baris 🚢 (mis. \"Tiba 10 Des 26\" + tahapnya).",
      "Buka deal-nya: bagian Pengiriman berisi pelacak lengkap — garis tahap, peringatan, langkah berikutnya satu ketuk, ubah, dan riwayat. Dari sana juga \"+ Lacak pengiriman\".",
      "Tombol 🚢 Dalam perjalanan menampilkan semua impor yang masih berjalan, masing-masing dengan pelacaknya.",
      "Tautan lama, \"Buka pelacakan\" di Progress dan di Inbox kini membuka deal-nya langsung.",
    ],
  },
  {
    at: "2026-12-05T08:20:00Z",
    title: "MIRA kini bisa mencatat BL dan ETA kiriman impor",
    details: [
      "MIRA mencatat sendiri isi BL/AWB (nomor, kapal, kontainer, pelabuhan, ETD/ETA) ke Pelacakan Impor — dari BL yang dikirim kepadanya, yang ada di Drive, atau yang menunggu di Inbox.",
      "Tanggal yang sudah terjadi (BL asli diterima, kapal tiba, PIB, SPPB, barang sampai gudang) hanya dicatat bila seseorang memberitahunya atau dokumennya menyebutkan tanggal itu. Mengganti tanggal yang sudah tercatat hanya setelah seseorang bilang tanggal lama salah.",
      "Setiap catatan MIRA menyebutkan sumbernya di riwayat kiriman (mis. \"Telegram, Enrica, 5 Des\").",
      "Kartu Basecamp: langkah \"Dikirim\" kini mengikuti ETA di ICAPROC, termasuk bila ETA mundur.",
    ],
  },
  {
    at: "2026-12-05T02:00:00Z",
    title: "Pelacakan impor: setiap kiriman terlihat seperti lacak kurir",
    details: [
      "Tab baru Purchasing › Pelacakan Impor: satu kartu per kiriman dengan status besar (\"Tiba 10 Des 26 — 5 hari lagi\"), garis tahap Booked → Berangkat → Tiba → Keluar (SPPB) → Terkirim yang terisi selama kapal berlayar, rute, kontainer, dan jalur pabean.",
      "Catat kapan BL diterima (original, telex release atau seaway), nomor BL/AWB, kapal + IMO, voyage, kontainer, ETD/ETA, DO dari pelayaran, PIB, jalur hijau/kuning/merah, SPPB, batas free time, dan tanggal terkirim. Tahap berikutnya cukup satu tombol \"… hari ini\".",
      "Tautan \"Lacak di VesselFinder\" langsung ke kapalnya (dengan nomor IMO). ETA masih diketik atau dibaca dari BL; umpan otomatis menyusul.",
      "Peringatan: BL belum di tangan menjelang kapal tiba, free time hampir habis (demurrage), ETA lewat tanpa kedatangan, jalur merah, PIB belum diajukan, dan ETA yang mundur dari perkiraan pertama.",
      "Riwayat lengkap per kiriman — setiap perubahan tanggal tercatat otomatis, plus catatan bebas (\"kata forwarder…\").",
      "ETA kiriman otomatis menjadi Est. Delivery di PO, jadi Dashboard, Products \"Incoming\" dan Deal Lookup ikut. Kartu di Progress menampilkan posisi kirimannya.",
      "Inbox kini membaca BL dan AWB: nomor, kapal, kontainer, pelabuhan dan ETA diisi dari dokumen dan dicocokkan ke PO-nya; \"Lacak kiriman →\" membuka formulir yang sudah terisi.",
    ],
  },
  {
    at: "2026-12-03T06:32:00Z",
    title: "Kalkulator BOM → proposal EPC: buat dan perbarui dengan satu tombol",
    details: [
      "Tombol baru \"Buat proposal\" di setiap kalkulasi BOM: menulis draf proposal EPC dengan bagian dan baris dari BOM — biaya dan harga jual per baris, instalasi satu baris per kategori di Services › Installation. Totalnya sama persis dengan kalkulasi.",
      "Setelah itu, kalkulasi dan proposal tidak saling mengubah. Tombol \"Perbarui proposal\" menunjukkan dulu setiap baris yang akan ditambah, diubah, atau dihapus (termasuk kWp, kW AC dan PPN) — baru ditulis setelah Anda setuju.",
      "Baris yang diketik manual di proposal tidak pernah disentuh, dan baris yang dipindah ke bagian lain tetap di tempatnya.",
      "Proposal yang sudah Sent, Won atau Lost tetap terkunci: pembaruan masuk ke revisi baru (-REV, -REV2 …) berupa draf, dan kalkulasi ikut ke revisi itu.",
      "Proposal menampilkan tautan ke kalkulasi asalnya, dan daftar kalkulasi menampilkan nomor proposalnya.",
    ],
  },
  {
    at: "2026-12-03T02:53:00Z",
    title: "Kalkulator BOM: dudukan panel (mounting) untuk proyek C&I",
    details: [
      "Tab baru \"Dudukan panel\": buat paket per jenis atap (komponen penyangga seperti L-feet atau Kliplok, rel per baris modul, jarak gording, panjang rel yang tersedia, ukuran klem), lalu susun array per atap: jumlah baris × modul per baris.",
      "Kalkulator menghitung potongan rel per jalur (potongan paling sedikit, lalu paling pendek — atau ketik sendiri dari layout), sambungan, penyangga, klem ujung/tengah, klip & lug grounding, dan klip kabel, plus cadangan dari tab Parameter.",
      "Pemeriksaan: jumlah modul di dudukan harus sama dengan string (total dan per atap DC), ukuran modul harus diisi, jarak gording wajib, klem harus cocok dengan tebal frame modul, dan rel yang diketik terlalu pendek atau jauh lebih panjang dari susunan terbaik ditandai.",
      "Paket perusahaan diatur di Pengaturan › BOM Calculator; kalkulasi baru langsung membawanya. Satu klik menambah baris BOM untuk tiap komponen; bila dudukan juga dijual sebagai kit per Wp, kalkulator memperingatkan harga ganda.",
      "Ukuran modul (P × L × frame) kini ikut terisi saat modul dipilih dari katalog.",
    ],
  },
  {
    at: "2026-12-03T00:51:00Z",
    title: "Kalkulator BOM: cek silang dengan laporan PVsyst",
    details: [
      "Tab baru \"PVsyst\" di setiap kalkulasi: unggah PDF laporan simulasi PVsyst, sistem dibaca otomatis (modul, inverter, string, rugi kabel DC, jalur AC, kabel MV, trafo, hasil P50/P90) dan dibandingkan dengan kalkulasi setiap ada perubahan. Ketidaksesuaian juga muncul di tab Pemeriksaan.",
      "Jumlah yang berbeda (modul, inverter, string, modul per string, Wp) adalah error; asumsi yang berbeda dari yang dibeli (rugi kabel, panjang dan ukuran kabel AC/MV, ukuran trafo) adalah peringatan.",
      "Contoh Hon Chuan R2 kini membawa laporan PVsyst R1-nya: jumlahnya cocok, tetapi PVsyst memodelkan 3 m kabel 150 mm² dari inverter ke trafo, sedangkan BOM membeli NYY 185 mm² dan feeder 159 m (susut 2,4 % pada daya penuh); rugi DC PVsyst 1,5 % vs 2,1 % dari kabel yang dirancang; kabel MV 25 mm²/20 m vs 50 mm²/26 m.",
    ],
  },
  {
    at: "2026-12-03T00:26:00Z",
    title: "Kalkulator BOM: angka standar perusahaan dan tab Parameter",
    details: [
      "Pengaturan › BOM Calculator (khusus owner): angka standar perusahaan untuk setiap kalkulasi BOM baru — batas susut tegangan DC/AC, faktor arus PUIL, isi tray, conduit/gland/label per string, faktor sisa, grounding pit, tahun dan kenaikan O&M, durasi proyek. Kalkulasi baru langsung memakai angka ini.",
      "Tab baru \"Parameter\" di setiap kalkulasi: semua pengaturan di satu halaman, angka perusahaan di sampingnya, yang berbeda ditandai kuning dengan tombol \"pakai itu\", dan apa yang dipengaruhi setiap angka saat ini (mis. \"Memeriksa 8 atap — 1 melebihi batas (Atap Oil Grinder 3,89 %)\").",
      "Harga tidak termasuk — harga tetap dari katalog dan engineer.",
    ],
  },
  {
    at: "2026-12-02T23:55:00Z",
    title: "Kalkulator BOM: contoh terisi Hon Chuan R2",
    details: [
      "Tombol baru \"Contoh terisi\" di Kalkulator BOM membuat kalkulasi yang sudah lengkap dari workbook Hon Chuan R2: string dan inverter, kabel DC dan AC, cable tray per atap, walkway, lifeline, air pembersih, O&M 3 tahun, pekerjaan proyek, dan semua baris BOM dengan harga Desember 2026. Setiap angka menyebut sel asalnya di workbook.",
      "Pemeriksaan langsung menunjukkan yang perlu diperbaiki di R2: feeder 4 tarikan NYY 300 kurang kapasitas (2.137 A dari 2.680 A), Atap Oil Grinder melebihi batas susut tegangan 3,5 % dengan data modul yang benar, tangga akses berharga tanpa jumlah, CAR dan gudang sementara belum berharga.",
      "Pemeriksaan baru: baris yang sudah berharga tetapi jumlahnya kosong kini diberi peringatan (sebelumnya hanya untuk jumlah yang tertaut).",
    ],
  },
  {
    at: "2026-11-30T06:10:00Z",
    title: "MIRA kini bisa mencatat penerimaan barang PO — dengan biaya landed yang sama seperti layar Terima",
    details: [
      "Bila Anda memberi tahu MIRA bahwa barang sebuah PO sudah tiba (gudang, tanggal, semua atau jumlahnya), ia mencatat penerimaannya sendiri: GRN, stok masuk, dan status PO. Sebelumnya ia harus berhenti dan bertanya.",
      "Biaya stok dihitung ICAPROC dengan rumus layar Stok › Terima — MIRA tidak pernah menghitung atau mengetik biaya. Layar Terima sendiri tidak berubah; angkanya sama (dicek pada PO-038 dan PO-067).",
      "MIRA ditolak bila pembayaran yang tercatat kurang dari 90% nilai PO (biaya stok akan terlalu rendah), bila jumlahnya melebihi sisa pesanan, atau bila PO masih Draft / Diganti / Dibatalkan.",
    ],
  },
  {
    at: "2026-11-28T08:00:00Z",
    title: "Kurs perusahaan USD 18.400; kini mengikuti KlikBCA setiap selisih 100",
    details: [
      "Kurs perusahaan USD diset ke 18.400 (KlikBCA e-Rate jual 18.399 pagi ini, dibulatkan ke atas). Hanya untuk PO baru; PO yang sudah tersimpan tetap dengan kursnya.",
      "Pemeriksaan pagi kini memperbarui kurs perusahaan setiap kali e-Rate (dibulatkan ke atas ke ratusan) berselisih 100 atau lebih, naik maupun turun — sebelumnya baru bila lebih dari 1,5%.",
    ],
  },
  {
    at: "2026-11-27T04:00:00Z",
    title: "Proposal EPC: ganti jenis proyek ke arah mana pun kini membuang kapasitas yang tidak dipakai",
    details: [
      "Setiap jenis hanya menyimpan kapasitas yang kotaknya tampil: On-Grid (PV, inverter), Hybrid (PV, inverter, PCS, BESS), Off-Grid (PV, inverter, BESS), EV Charging (daya charger, fase). Berlaku saat jenis diganti dan saat diduplikasi, ke arah mana pun.",
      "Asumsi ekonomi energi (tarif, umur, dll.) tetap disimpan. Jenis Custom tidak mengubah apa pun. Proposal yang sudah tersimpan tidak diubah.",
    ],
  },
  {
    at: "2026-11-27T03:00:00Z",
    title: "Proposal EPC: proposal On-Grid tidak lagi menyimpan kapasitas BESS/PCS",
    details: [
      "Saat jenis proyek diganti menjadi PV On-Grid, atau proposal On-Grid diduplikasi, isian BESS (kWh) dan PCS (kW) kini dibuang — sistem On-Grid tidak punya baterai. Sebelumnya angka itu tersimpan diam-diam dan muncul lagi bila jenisnya dikembalikan ke Hybrid.",
      "Proposal yang sudah tersimpan tidak diubah; pembersihannya menunggu persetujuan.",
    ],
  },
  {
    at: "2026-11-26T01:30:00Z",
    title: "Editor Proposal EPC: harga per Wp di bagian atas",
    details: [
      "Kotak baru \"Harga / Wp\" (belum PPN) di samping PV Modules dan Inverters, langsung mengikuti harga yang Anda isi. Harga per Wp di bagian ringkasan, kepala tiap bagian, dan bilah bawah tetap ada.",
      "Proposal tanpa baris panel surya yang bisa dihitung kini memakai kWp yang diisi di PV Modules (ditandai \"dari kWp yang diisi di atas\") — di editor dan di daftar Proposal.",
    ],
  },
  {
    at: "2026-11-26T01:00:00Z",
    title: "HP: harga per Wp di daftar Proposal EPC (tampilan Compact)",
    details: [
      "Di HP, harga per Wp kini tampil kecil di bawah total setiap proposal. Tanda versi lama di baris Compact cukup ikon dan angkanya (mis. \"11\") agar total tidak terpotong di tepi layar.",
    ],
  },
  {
    at: "2026-11-26T00:30:00Z",
    title: "Daftar Proposal EPC: harga per Wp tampil lagi, juga di tampilan Compact",
    details: [
      "Harga per Wp (Rp…/Wp) hilang dari proposal-proposal terbaru: daftar hanya membaca 1.000 bagian proposal pertama, padahal kini ada lebih dari 1.300, sehingga baris panel surya proposal baru tidak dikenali. Kini semua dibaca.",
      "Tampilan Compact kini punya kolom harga per Wp sendiri di sebelah kiri total; kolom nomor proposal sedikit lebih sempit di layar sedang (nomor lengkap muncul saat kursor diarahkan) agar total setiap baris tetap sejajar.",
    ],
  },
  {
    at: "2026-11-25T07:30:00Z",
    title: "Proposal EPC: kolom TUC/Biaya dan Jual/Unit yang kosong kini hanya menampilkan \"0\"",
    details: [
      "Contoh rumus (=800000+180000, =3800000*2) tidak lagi tampil di kolom kosong; tetap muncul saat kursor diarahkan ke kolom, dan rumus tetap bisa diketik seperti biasa.",
    ],
  },
  {
    at: "2026-11-25T07:00:00Z",
    title: "HP: tombol \"siapa yang online\" sejajar dengan logo",
    details: [
      "Di HP, tombol titik hijau dan jumlah orang yang online kini berada di baris logo ICAPROC, rata kanan bersama jam — sebelumnya turun setengah baris dan menempel di sebelah ikon cari.",
    ],
  },
  {
    at: "2026-11-24T09:00:00Z",
    title: "Huruf dan warna PROC kembali seperti semula; kontrol satu ukuran; Rumah tinggal: daftar pelanggan dan daya PLN asli",
    details: [
      "Tema Corporate: huruf kembali ke IBM Plex Sans dan tulisan PROC kembali abu-abu, sesuai permintaan. Kolom isian putih dan bayangan tipis tetap.",
      "Tombol dan kontrol yang berdampingan kini satu tinggi, satu sudut, satu garis tepi: tombol atas Proposals (Directory, Library, Set password, Rumah tinggal, Proposal C&I baru), baris filter Penjualan, tombol Compact/Card, dan tombol aksi di tiap baris katalog barang.",
      "Rumah tinggal: nama pelanggan kini bisa dicari dari daftar — pelanggan CRM (tautan ke profilnya, tanda CRM ✓) dan pelanggan proposal sebelumnya; lokasi terisi otomatis bila masih kosong. Nama yang mirip dengan yang sudah ada diberi peringatan \"Sudah ada yang mirip\".",
      "Daya PLN kini daftar daya resmi PLN (900 VA sampai 197.000 VA) dengan fase dan MCB-nya, mis. \"5.500 VA · 1 fase · MCB 25 A\" atau \"6.600 VA · 3 fase · MCB 3 × 10 A\". Fase tidak lagi dipilih manual — mengikuti daya di tagihan, begitu juga golongan tarif (R-1/R-2/R-3).",
    ],
  },
  {
    at: "2026-11-24T03:00:00Z",
    title: "Tampilan lebih segar, dan \"Penawaran Cepat\" kini \"Rumah tinggal\"",
    details: [
      "Tema Corporate (bawaan perusahaan): huruf Inter yang lebih bersih, logo ICAPROC dua nada biru, kolom isian dan kontrol filter putih dengan bayangan tipis (bukan abu-abu), tombol utama biru navy dengan sedikit kedalaman, sudut kartu sedikit lebih lembut. Tema lain dan PDF tidak berubah.",
      "Penawaran Cepat berganti nama menjadi \"Rumah tinggal\" (Proposal Rumah Tinggal); tombol di Proposals kini \"Rumah tinggal\" dan \"Proposal C&I baru\". Tautan lama tetap berfungsi.",
    ],
  },
  {
    at: "2026-11-23T08:30:00Z",
    title: "Penawaran Cepat: tata letak mounting dengan gambar",
    details: [
      "Langkah baru \"Tata letak mounting\" untuk atap metal dan genteng: jumlah baris, potret atau lanskap, sistem mounting (MIBET MD bawaan) dan panjang rail. Gambar berskala menunjukkan panel, rail dan dudukan atap, beserta ukuran larik (mis. 6,9 m × 4,9 m).",
      "Baris mounting di proposal kini rincian sebenarnya dari mesin mounting: rail, sambungan, end/mid clamp, L-feet, grounding — dari katalog dengan biayanya, bukan lagi satu baris per Wp.",
      "Atap genteng: katalog belum punya tile hook, jadi dudukannya ditandai \"menunggu harga\".",
    ],
  },
  {
    at: "2026-11-23T04:00:00Z",
    title: "Penawaran Cepat rumah tinggal: survei di lokasi, proposal langsung jadi",
    details: [
      "Tombol baru \"⚡ Penawaran cepat\" di Proposals (juga di ponsel). Engineer mengisi survei singkat: pelanggan, daya PLN dan tagihan bulanan, on-grid atau hybrid (beban dan jam cadangan), jenis atap, jumlah lantai, dan dua jalur kabel.",
      "Ukuran sistem dihitung dari tagihan PLN: porsi pemakaian yang ditutup (60% on-grid, 80% dengan baterai), satu inverter saja, panel dibulatkan ke bawah, tidak melebihi daya PLN. Baterai dihitung dari beban dan jam cadangan.",
      "Seluruh proposal langsung terisi dari templat rumah tinggal (kabel, proteksi, jasa, instalasi, logistik, NIDI + SLO menurut ukuran), dengan biaya yang sama seperti di editor proposal, lalu dibuka sebagai draf untuk dicek dan dikirim.",
      "Atap beton atau datar, lokasi di luar Jabodetabek, dan item tanpa biaya masuk tanpa harga dan ditandai \"menunggu harga\" untuk engineer.",
      "Angka-angkanya (porsi, margin, rentang NIDI + SLO, biaya tiap baris) bisa diubah di Pengaturan › Quick quote.",
    ],
  },
  {
    at: "2026-11-23T02:00:00Z",
    title: "Cadangan database setiap malam ke Google Drive",
    details: [
      "Setiap malam pukul 02.30 WIB, seluruh database ICAPROC dicadangkan, dienkripsi, dan disimpan di shared drive ICAPROC BACKUPS. Hanya pemilik yang memegang kata sandinya; file cadangan tidak bisa dihapus oleh sistem.",
    ],
  },
  {
    at: "2026-11-23T01:30:00Z",
    title: "New Deal: \"Unggah Penawaran/PI\" kini lewat Kotak Masuk",
    details: [
      "Tombol unggah di New Deal tetap mengisi formulir seketika, tetapi kini juga menerima foto, menyimpan file-nya di Kotak Masuk, mengecek dokumen ganda (peringatannya tampil di atas formulir), menautkannya ke deal saat disimpan, lalu MIRA menyimpannya ke Drive.",
      "Satu pembaca dokumen untuk semua jalan masuk; pembaca lama dihapus.",
    ],
  },
  {
    at: "2026-11-22T23:55:00Z",
    title: "Kotak Masuk: cek dokumen ganda, foto diperkecil, file disimpan MIRA ke Drive",
    details: [
      "Dokumen ganda dicek setiap kali Kotak Masuk dibuka: nomor PI/PO yang sama dengan deal di ICAPROC (ejaan nomor tidak berpengaruh), nomor sama tetapi total berbeda (PI revisi — ubah deal-nya di Deal Lookup), dokumen yang sama dua kali di Kotak Masuk (mis. PDF dan fotonya), dan — kalau nomor tidak terbaca — pemasok, mata uang dan total yang sama.",
      "Foto dari ponsel diperkecil sebelum diunggah (sekitar 0,3 MB, bukan 3 MB) dan tetap terbaca.",
      "Setelah deal disimpan, MIRA menyimpan dokumennya di folder Drive deal tersebut. Salinan di ICAPROC dihapus 30 hari kemudian; dokumen yang diabaikan juga dihapus setelah 30 hari.",
      "MIRA kini mengirim PI pemasok yang ia terima ke Kotak Masuk; ia hanya membuat deal sendiri bila diminta, dan selalu mengecek dulu apakah dokumen itu sudah ada.",
    ],
  },
  {
    at: "2026-11-22T09:00:00Z",
    title: "Kotak Masuk: PI pemasok masuk, deal keluar — tanpa mengetik",
    details: [
      "Halaman baru Kotak Masuk (tombol \"Dari dokumen\" di Deal Lookup, atau cari \"Kotak Masuk\"): tambahkan PI, penawaran atau PO pemasok — PDF, atau foto langsung dari kamera ponsel. ICAPROC membacanya dan mengusulkan deal-nya: pemasok, nomor dan tanggal dokumen, mata uang, total, dan setiap baris dicocokkan ke item katalog.",
      "Yang perlu dicek ditandai: pemasok baru, baris yang belum cocok dengan katalog, total yang tidak sama dengan jumlah barisnya, dan PI yang sudah pernah dimasukkan (dengan tautan ke deal-nya).",
      "\"Buat deal\" membuka New Deal yang sudah terisi (penawaran + PO untuk PI, penawaran saja untuk quote). Periksa, isi nomor PO, simpan — dokumennya otomatis Selesai di Kotak Masuk dan tertaut ke deal-nya.",
      "File aslinya tersimpan (tombol \"Lihat dokumen\"). File yang sama dua kali tidak tersimpan dua kali.",
    ],
  },
  {
    at: "2026-11-18T14:00:00Z",
    title: "Unduh PDF: tanda ↳ pada baris komponen kini tampil benar",
    details: [
      "Di PDF yang diunduh, tanda panah sebelum baris komponen (mis. \"↳ AC MCB 1P 6A — SCHNEIDER\") sempat tampil sebagai kotak kosong dan menindih huruf pertama. Kini panahnya digambar langsung, jadi sama persis di komputer dan ponsel.",
      "Simbol lain yang diketik di proposal (mis. ✓, ≥) juga kini punya huruf cadangan di PDF.",
    ],
  },
  {
    at: "2026-11-18T12:00:00Z",
    title: "PDF proposal EPC kini sama persis di ponsel dan komputer",
    details: [
      "Tombol baru \"Unduh PDF\" di halaman cetak: PDF dibuat di server dengan mesin yang sama seperti Chrome di komputer, jadi hasilnya identik di perangkat apa pun — ukuran, margin, jumlah halaman. Sebelumnya iPhone mencetak sekitar 15% lebih besar (4 halaman, bukan 3).",
      "Nama file sama dengan yang disimpan Chrome di komputer (mis. Q-20261116-R9B-PVBESS_SBO-PV-CUAC-AL_AYANA-…pdf), tidak lagi \"Brave.pdf\" di iPhone. Di iPhone/iPad, setelah PDF siap tekan \"Simpan PDF\" untuk membuka menu bagikan (Simpan ke File, WhatsApp, …).",
      "Tombol \"Print\" tetap ada untuk mencetak ke kertas.",
    ],
  },
  {
    at: "2026-11-17T09:00:00Z",
    title: "Proposal EPC: Arsipkan juga dari dalam proposal",
    details: [
      "Tombol Arsipkan / Pulihkan kini juga ada di deretan tombol proposal (di samping Columns, Costs, PDF) — termasuk di ponsel. Proposal yang diarsipkan menampilkan \"Diarsipkan oleh …\" di samping statusnya.",
      "Jika yang dibuka adalah versi lama, tombol tetap mengarsipkan proposal itu menurut versi terbarunya (sama seperti di daftar) — keterangan tombol menyebut nomornya.",
    ],
  },
  {
    at: "2026-11-17T08:00:00Z",
    title: "Proposal EPC: tombol Arsipkan",
    details: [
      "Proposal kini bisa diarsipkan sendiri — ikon kotak arsip di baris proposal (muncul saat kursor di atas baris). Cocok untuk penawaran yang sudah tidak ditindaklanjuti tanpa jawaban jelas. Statusnya tetap (mis. Sent), hanya pindah ke Arsip, dan tidak lagi muncul di pengingat dashboard.",
      "Di Arsip, tombol yang sama menjadi \"Kembalikan ke Aktif\". Setelah mengarsipkan atau mengembalikan, muncul baris konfirmasi dengan tombol Urungkan.",
      "Arsip tetap dikelompokkan per pelanggan, dan tiap proposal menyebut alasannya: \"Diarsipkan oleh …\" atau \"Diam 61 hari\" (terkirim dan tidak disentuh lebih dari 60 hari). Revisi baru dari proposal yang diarsipkan otomatis aktif lagi.",
      "Bisa dipakai oleh semua yang boleh mengedit draft proposal — juga untuk proposal yang sudah Sent / Won / Lost, tanpa membuka kuncinya.",
    ],
  },
  {
    at: "2026-11-17T01:45:00Z",
    title: "Proposal EPC, tampilan Kartu: nomor penawaran kini di baris paling atas",
    details: [
      "Sama dengan tampilan Ringkas: No. penawaran dan tanggal di depan, lalu status; nama lokasi di baris berikutnya. Baris bawah kini hanya \"sent\" (kuning, seperti status Sent) dan siapa yang terakhir mengubah.",
    ],
  },
  {
    at: "2026-11-17T01:00:00Z",
    title: "Daftar Proposal EPC: nomor penawaran di depan, warna per status",
    details: [
      "Tampilan Ringkas kini dimulai dengan No. penawaran dan tanggal (sejajar seperti kolom), lalu status, lalu lokasi dan deskripsi, dan nilai di kanan — jadi penawaran yang sedang dikerjakan langsung terlihat.",
      "Status kini berbeda warna: Draft abu-abu, Sent kuning (menunggu jawaban pelanggan), Won hijau, Rejected merah. Dulu Sent dan Draft sama-sama abu-abu. Hitungan di judul tiap pelanggan memakai warna yang sama.",
    ],
  },
  {
    at: "2026-11-16T13:30:00Z",
    title: "Kredit kelebihan bayar kini dihitung sama di semua layar",
    details: [
      "Baris \"Overpayment credit\" (uang yang kembali dari supplier untuk PO itu, nilainya negatif) kini mengurangi jumlah yang sudah dibayar di semua layar. Dulu Deal Lookup dan perbandingan kurs mengabaikannya, sedangkan Hutang (AP) dan Dashboard menghitungnya — jadi angka untuk PO yang sama bisa berbeda.",
      "PIO-013-ISL-10-2025_R1: dulu tertulis kelebihan bayar USD 2.652,52 dan kurs bayar 20.587; kini USD 62,98 (selisih kurs) dan kurs 16.677.",
      "PIO-016-ISL-09-2026: Rp 672.848 itu sisa kasbon ops yang dikembalikan, bukan kredit dari supplier — kini dicatat sebagai Local delivery (mengurangi biaya ops), jadi Hutang tidak lagi menulis kita berutang Rp 672.848 pada PO yang sudah lunas.",
    ],
  },
  {
    at: "2026-11-16T05:00:00Z",
    title: "Perbaikan angka: Harga di halaman Item, dan \"sudah dibayar\" di Pembayaran",
    details: [
      "Item › Pricing: TUC kini dihitung dengan mesin yang sama dengan Item Editor — pembayaran dalam USD dikonversi ke rupiah (dulu dijumlahkan apa adanya).",
      "Item › Pricing: kurs USD kini benar-benar kurs USD — dari pembayaran USD terakhir (atau PO USD terakhir). Dulu dipakai kurs PO terakhir barang itu, apa pun mata uangnya: untuk barang yang terakhir dibeli dalam CNY semua angka \"USD\" sekitar 7× terlalu tinggi, dan untuk barang yang dibeli dalam IDR panel Pricing Tiers tidak muncul sama sekali. Kartunya kini bernama \"USD Rate Used\" dan menyebut sumbernya.",
      "Pembayaran › satu PO: jumlah \"sudah dibayar\" kini memakai kurs masing-masing pembayaran, sama dengan daftar PO dan riwayat pembayaran.",
      "Di balik layar: sekitar 60 nama di kode diganti agar sesuai artinya — tidak ada yang berubah di layar selain dua perbaikan di atas.",
    ],
  },
  {
    at: "2026-11-14T09:00:00Z",
    title: "Deal Lookup: tombol \"Mark as fully paid\" tidak muncul lagi di PO yang sudah lunas",
    details: [
      "Dulu PO yang sudah ✓ Lunas masih menawarkan \"Mark as fully paid — closes IDR 0 gap\" karena selisih pecahan rupiah. Kini tombol hanya muncul selama masih ada sisa yang benar-benar harus ditutup.",
    ],
  },
  {
    at: "2026-11-14T08:30:00Z",
    title: "Deal Lookup: uang di kotak Purchase Order kini cukup dua baris",
    details: [
      "Baris pertama: nilai PO (dan kurs-nya untuk mata uang asing), lalu di kanan \"To transfer\" — sisa yang harus ditransfer dalam mata uang supplier, atau ✓ Lunas.",
      "Baris kedua: bilah pembayaran, jumlah yang sudah dibayar dan persentasenya, biaya bank/landed, selisih kurs (FX gain/loss), dan kurs bayar dibanding kurs perusahaan.",
      "Angka \"Committed\" yang mengulang nilai PO dihapus, dan kotak \"FX variance\" terpisah dilebur ke baris kedua — informasinya tetap sama, hanya tidak diulang.",
    ],
  },
  {
    at: "2026-11-14T06:30:00Z",
    title: "Deal Lookup: isi transaksi yang dibuka kini lebih rapi",
    details: [
      "Supplier, perusahaan pembeli, dan mata uang kini tampil sekali saja — di kotak Purchase Order (tetap bisa diubah di sana). Kotak Quote cukup menampilkan No. PI, tanggal, dan total.",
      "Tabel item kini selebar panel dan punya kolom Total baris (jumlah × harga), jadi nilai tiap barang terbaca tanpa menghitung.",
      "Tombol Hapus transaksi pindah ke bagian paling bawah, tidak lagi di atas semua informasi.",
      "Di ponsel dan tablet: tombol ubah / hapus / tambah per baris item kini selalu terlihat (dulu hanya muncul saat kursor mouse di atasnya, jadi tidak pernah muncul di layar sentuh). Baris \"Akan ditransfer\" tidak lagi membuat halaman melebar ke samping.",
    ],
  },
  {
    at: "2026-11-14T03:30:00Z",
    title: "Deal Lookup: tampilan baru yang lebih ringkas dan jelas",
    details: [
      "Setiap transaksi kini dua baris, bukan tiga, dan langsung menyebut isinya — barang terbesar dulu, mis. \"TRINA 725Wp ×594 +2 lainnya\" — tanpa perlu dibuka.",
      "Satu label tahap berwarna (PO Aktif, Diterima, Selesai…) menggantikan teks \"Q · Accepted PO · Confirmed\"; warnanya sama dengan titik pada tombol tahap di atas. Baris legenda warna dihapus.",
      "Pembayaran: bilah kecil + \"Lunas\" atau \"CNY 333.798 belum dibayar ≈ IDR …\". Perbaikan: PO mata uang asing yang sudah lunas dulu tampil oranye meski tertulis 100% — kini hijau.",
      "Tampilan Ringkas: kolom tiap vendor kini sejajar (dulu bergeser di setiap grup), dan isi transaksi tampil di bawah nomornya.",
      "Di ponsel: filter dua baris, tombol tahap bisa digeser ke samping — transaksi pertama terlihat jauh lebih cepat.",
    ],
  },
  {
    at: "2026-11-13T02:30:00Z",
    title: "Proposal EPC: peringatan bila kabel AC tidak punya kabel grounding",
    details: [
      "Editor proposal kini memeriksa isinya: bila ada kabel daya AC (NYY, NA2XY, NYM…) tetapi tidak ada kabel grounding (NYA kuning-hijau, BC) atau sistem grounding, muncul peringatan merah di atas, dan saat status diubah ke Dikirim ICAPROC bertanya dulu.",
      "Berawal dari laporan Abel: versi aluminium penawaran Bungasari BESS (R8B, R8C — dan R6 bulan Juli) terkirim tanpa kabel grounding, padahal versi tembaganya (R8A) punya NYA 50 mm² dan NYA 240 mm².",
      "Daftar proposal menandai proposal yang sudah terlanjur terkirim dengan kekurangan ini: R6, R8B, R8C, dan Z8IB.",
      "Agen (MANDA) menerima aturan yang sama saat onboarding.",
    ],
  },
  {
    at: "2026-11-11T10:21:00Z",
    title: "PO yang sudah Diganti tidak lagi dihitung; \"PO Aktif\" kini berarti barang masih ditunggu; catatan simpan proposal berwarna benar",
    details: [
      "Dasbor: \"PO Aktif\" kini menghitung PO yang sudah dipesan dan belum diterima penuh — sama dengan bagian \"PO Aktif\" di Deal Lookup. Sebelumnya angka itu menghitung semua PO yang tidak dibatalkan, termasuk 148 konsep lama dan PO yang sudah selesai (256 → 24).",
      "Ringkasan Belanja: PO berstatus Diganti tidak lagi ikut dihitung (dulu barisnya terhitung dua kali, bersama PO penggantinya), dan \"Open POs\" hanya menghitung PO yang barangnya masih ditunggu.",
      "Peringatan \"PO terlambat\" tidak lagi muncul untuk PO yang sudah Diganti — peringatan itu tidak akan pernah bisa hilang (9 → 7 peringatan). MIRA menerima daftar yang sama.",
      "Editor proposal EPC: catatan di samping tombol Simpan kini hijau untuk kabar baik (\"Saved · merged …\", biaya diperbarui, proposal menang) dan merah hanya untuk kegagalan. Dulu semuanya merah kecuali tulisan \"Saved\".",
      "Impor data: mengubah pemetaan kolom setelah berkas diperiksa kini mewajibkan pemeriksaan ulang. Dulu tombol Impor tetap memakai pemetaan lama.",
    ],
  },
  {
    at: "2026-11-11T09:00:00Z",
    title: "Status \"lunas\" dan \"terkirim\" kini dihitung dengan satu aturan di semua layar",
    details: [
      "Lunas / sebagian / belum dibayar pada pesanan dan invoice sekarang diputuskan di satu tempat. Sebelumnya aturan yang sama ditulis ulang di sebelas tempat (daftar Sales, editor, cetak, Invoice, Pelanggan, panel Fulfillment) — hasilnya sama, tetapi satu salinan yang berubah bisa membuat dua layar berbeda pendapat soal apakah pelanggan masih berutang.",
      "Tidak ada angka atau tampilan yang berubah.",
      "Agen (MIRA, MANDA, MAX) kini menerima aturan lunas dan terkirim langsung dari ICAPROC, beserta enam siklus status lain yang sebelumnya tidak tertulis: barang katalog (aktif/arsip), pelanggan (aktif/nonaktif), biaya surat dukungan, dan catatan proposal.",
    ],
  },
  {
    at: "2026-11-10T23:32:00Z",
    title: "Antrean penyesuaian biaya landed kini tercatat sebagai siklus status; Deal Lookup tidak lagi mencampur nomor PI dan PO",
    details: [
      "Antrean penyesuaian biaya landed (Menunggu diposting, Ditahan, Gagal) kini dideklarasikan seperti status dokumen lain, dan database menolak nilai di luar ketiganya.",
      "Di Deal Lookup, membuka edit nomor PI kini menutup edit nomor PO, dan sebaliknya. Dulu keduanya bisa terbuka bersamaan dan memakai kotak isian yang sama, sehingga menyimpan satu bisa menulis nomor dokumen yang lain.",
    ],
  },
  {
    at: "2026-11-10T12:00:00Z",
    title: "Register serial: tombol Diretur, Kembali ke rak, dan Afkir",
    details: [
      "Buka satu unit di Register serial: unit yang sudah keluar kini bisa ditandai \"Diretur pelanggan\" (alasan wajib diisi). Unit retur bisa dikembalikan ke rak untuk dijual lagi, diafkir, atau returnya dibatalkan.",
      "Unit di rak juga bisa diafkir (alasan wajib). Afkir yang salah bisa dibatalkan.",
      "Setiap perubahan tercatat bertanggal di catatan unit, beserta siapa yang mengubah — termasuk dari pesanan mana unit retur itu berasal.",
      "Catatan: jumlah stok barang tidak ikut berubah otomatis; register serial hanya mencatat di mana unit itu berada.",
    ],
  },
  {
    at: "2026-11-10T07:43:00Z",
    title: "Menu status PO dan penawaran pemasok kini menampilkan langkah berikutnya lebih dulu",
    details: [
      "Di Deal Lookup, menu status PO dan penawaran pemasok kini dibagi dua: \"Langkah berikutnya\" (perpindahan yang memang dijalankan aplikasi dari status sekarang) lalu \"Koreksi\" (status lain — tetap bisa dipilih untuk membetulkan kesalahan). Nama status di menu kini berbahasa Indonesia.",
      "Layar pembelian dan penjualan kini menghitung dengan kelompok status yang sama (mis. \"barang sudah masuk\", \"bukan pesanan\", \"pesanan nyata\"). Dulu belasan layar menulis daftarnya sendiri; angka di layar tidak berubah.",
      "Agen (MIRA, MANDA, MAX) kini juga menerima kelompok status itu saat onboarding, agar menghitung PO dan pesanan dengan aturan yang sama dengan layar.",
    ],
  },
  {
    at: "2026-11-10T10:00:00Z",
    title: "Proposal EPC yang menang atau kalah kini terkunci seperti yang sudah dikirim",
    details: [
      "Proposal berstatus Diterima (menang) atau Ditolak (kalah) kini hanya bisa diubah oleh Owner — sama seperti proposal Dikirim. Isinya tidak bisa lagi berubah diam-diam setelah hasilnya tercatat.",
      "Project Engineer tetap bisa mengembalikannya ke Konsep, lalu mengeditnya seperti biasa. Hanya Owner yang bisa menghapusnya.",
      "Engineer tetap bisa menandai proposal Konsep sebagai Diterima atau Ditolak.",
    ],
  },
  {
    at: "2026-11-10T08:00:00Z",
    title: "Status dokumen kini dijaga satu aturan yang sama di seluruh aplikasi",
    details: [
      "Status proposal EPC kini tampil dalam Bahasa Indonesia (Konsep, Dikirim, Diterima, Ditolak) di daftar dan di editor — sebelumnya masih kata Inggris mentah.",
      "Penawaran/pesanan Sales: tombol \"Revert\" dari \"Disiapkan\" kini kembali ke \"Ditagih\" hanya jika memang ada invoice; tanpa invoice kembali ke \"Dipesan\". Dulu bisa berakhir \"Ditagih\" tanpa invoice.",
      "Database kini menolak nilai status yang tidak dikenal untuk proposal EPC, penawaran/pesanan Sales, dan surat jalan (DO) — salah ketik dari layar, skrip, atau agen tidak bisa lagi tersimpan diam-diam.",
      "Agen (MIRA, MANDA, MAX) kini menerima daftar status, artinya, dan perpindahan yang sah langsung dari ICAPROC saat onboarding.",
    ],
  },
  {
    at: "2026-11-05T01:30:00Z",
    title: "Pustaka deskripsi EPC dan Sales: layar pustaka, pelengkapan otomatis, dan komponen utama masuk Editor Barang (tahap 2)",
    details: [
      "Layar Pustaka Deskripsi (EPC dan Sales, terpisah): cari, ubah, gabungkan ejaan ganda, setujui usulan tim, arsipkan — dengan tab \"Perlu ditinjau\", \"Mirip\" (kemungkinan duplikat), dan Riwayat yang bisa dibatalkan. Klik jumlah pemakaian untuk melihat proposal/penawaran yang memakainya.",
      "Pelengkapan otomatis yang sama di editor proposal EPC dan penawaran Sales: kata boleh diketik dalam urutan apa pun, ejaan lama yang sudah digabung tetap ketemu, dan yang paling sering dipakai tampil lebih dulu dengan harga terakhirnya.",
      "Saat mengetik kata baru yang hampir sama dengan entri yang ada (mis. \"accommodation\" vs \"accomodation\"), muncul \"Maksud Anda…?\". Saat yang diketik terlihat seperti panel, inverter, atau baterai yang belum ada di Editor Barang, muncul pengingat agar harganya terpantau.",
      "Tujuh komponen utama yang selama ini hanya teks bebas kini menjadi barang di Editor Barang (JINKO 650Wp, LONGI 655Wp, SUNGROW SG125CX-P2, HUAWEI SUN2000-100KTL dan -150KTL, SUNGROW ST255C2 Powerstack, SUNGROW EMS300CP). Baris proposalnya, dan baris yang kata-katanya memang barang katalog (mis. \"ICA Solar SNV-GF1021\" ×29), kini tersambung ke barangnya — kata-kata di proposal yang sudah dikirim tidak berubah.",
      "Ganti nama dari editor proposal kini hanya untuk pemilik, tercatat, dan hanya mengubah draf — dulu mengubah teks di semua proposal, termasuk yang sudah dikirim.",
    ],
  },
  {
    at: "2026-11-04T23:42:00Z",
    title: "Pustaka deskripsi EPC dan Sales: fondasi baru (tahap 1)",
    details: [
      "Pustaka EPC kini berisi 520 entri dari kata-kata yang sudah dipakai di proposal (ejaan ganda seperti \"Equipment transport\" / \"Equipment Transport\" digabung), dan setiap baris teks bebas tersambung ke entrinya. Pustaka Sales terpisah dan berisi 9 entri.",
      "Kata baru yang diketik engineer atau sales otomatis menjadi entri \"usulan\" untuk disetujui pemilik. Setiap perubahan pustaka tercatat (siapa, kapan, sebelum dan sesudah) dan bisa dibatalkan.",
      "Menggabung atau mengganti nama entri tidak pernah mengubah proposal/penawaran yang sudah dikirim — hanya draf yang ikut berubah.",
      "Layar pustaka dan pelengkapan otomatis yang baru menyusul di tahap berikutnya.",
    ],
  },
  {
    at: "2026-11-02T11:04:00Z",
    title: "Sales admin tidak lagi melihat biaya",
    details: [
      "Peran Sales Admin (Ade, dan agen MAX) kini hanya membuat penawaran dengan harga tier: harga terisi otomatis sesuai tier pelanggan, dan semua harga tier tetap bisa dipilih di setiap baris.",
      "Halaman Harga Jual (biaya, margin per tier, batas margin) dan tautan \"Tiers & floors\" tidak lagi tampil untuk Sales Admin, begitu juga peringatan \"dijual di bawah biaya\" yang menyebut harga pokok.",
      "Pemilik dan tim pembelian tetap melihat semuanya seperti biasa.",
    ],
  },
  {
    at: "2026-11-02T09:40:00Z",
    title: "Proposal EPC: engineer kini melihat Std Cost barang baru (bukan lagi \"belum ada data harga\")",
    details: [
      "Sejak data pemasok dikunci (September), engineer hanya melihat biaya untuk barang yang pernah dipakai di proposal sebelumnya — 444 dari 521 barang berharga tampil \"no price data\". Contoh: kabel PV aluminium SUNKEAN yang baru dikutip Trisindo.",
      "Sekarang engineer melihat Std Cost yang sama dengan pemilik (harga PO atau penawaran pemasok terbaru + buffer 5%), tanggalnya, dan apakah dari PO atau penawaran — di editor proposal, daftar proposal, dan BOM Calculator.",
      "Nama pemasok, harga asli pemasok, nomor PO/PI, dan kurs tetap tidak terlihat oleh engineer.",
    ],
  },
  {
    at: "2026-10-30T05:50:00Z",
    title: "Tim sales mulai bisa masuk ke ICAPROC",
    details: [
      "Delapan tenaga penjual mendapat akses dengan peran Sales: melihat produk dan harga jual, mengelola pelanggan, dan membuat penawaran. Harga pokok dan margin tidak terlihat.",
      "Masuk lewat halaman login ICAPROC dengan email masing-masing: pilih tautan login, lalu klik tautan atau ketik kode 6 angka dari email. Kata sandi bisa dibuat sesudahnya dari dalam aplikasi.",
    ],
  },
  {
    at: "2026-10-28T05:40:00Z",
    title: "Catatan internal: perintah untuk agen AI selalu dalam blok kode",
    details: [
      "Saat pesan diteruskan lewat ponsel ke Telegram, dua tanda hubung (--) bisa berubah menjadi tanda pisah panjang (—) dan perintahnya ditolak. Mulai sekarang setiap perintah untuk MIRA/MANDA ditulis dalam blok kode.",
    ],
  },
  {
    at: "2026-10-28T00:01:00Z",
    title: "Alat survei Dolibarr versi 3 kini juga ada di drive bersama",
    details: [
      "Versi lama (v2) di folder 20-RUNBOOKS bisa berputar tanpa henti saat membaca mutasi bank; sudah diganti dengan versi 3 yang sama persis dengan yang dipakai ICAPROC, dan versi lama dibuang ke tempat sampah.",
    ],
  },
  {
    at: "2026-10-27T12:10:00Z",
    title: "Pindah dari Dolibarr, tahap 0: survei selesai dan laporan pencocokan",
    details: [
      "Kunci API Dolibarr yang baru berfungsi. Survei membaca seluruh isi Dolibarr (hanya membaca): barang, pelanggan, pemasok, kontak, penawaran, pesanan, faktur, pengiriman, dokumen pembelian, stok, bank, dan pengguna beserta hak aksesnya.",
      "Laporan pencocokan: setiap pelanggan, pemasok, barang, dan pengguna Dolibarr diberi satu jawaban — sudah ada di ICAPROC, mungkin sama (perlu dikonfirmasi pemilik), atau baru. \"Sudah ada\" hanya diberikan bila namanya sama persis dengan tepat satu data ICAPROC, supaya riwayat seorang pelanggan tidak pernah tertempel ke pelanggan lain.",
      "Data yang tercatat dua kali (di Dolibarr maupun di ICAPROC) ikut ditandai, agar diputuskan dulu mana yang dipakai.",
      "Belum ada data yang dipindah: ICAPROC dan Dolibarr tidak berubah sama sekali.",
    ],
  },
  {
    at: "2026-10-27T10:58:00Z",
    title: "Pindah dari Dolibarr: catatan serah terima untuk langkah berikutnya",
    details: [
      "Catatan internal diperbarui: sesi berikutnya langsung mengecek kunci API Dolibarr yang baru dan menjalankan survei (hanya membaca). Belum ada data yang dipindah.",
    ],
  },
  {
    at: "2026-10-27T10:48:00Z",
    title: "Biaya impor dipelajari dari PO dengan syarat pengiriman yang sama (FOB vs CIF)",
    details: [
      "PO FOB/EXW (ongkir laut kita bayar sendiri) kini belajar persentase biaya impor dari pengiriman FOB/EXW sebelumnya, dan PO CIF/DDP dari pengiriman CIF/DDP. Sebelumnya PO FOB bisa memakai persentase dari pengiriman CIF, sehingga ongkir laut tidak terhitung.",
      "Contoh: EPEVER TCP 306 — harga USD 25,70 tidak berubah, tetapi PO PIO-017 berstatus FOB Shenzhen. Biaya impor kini diambil dari pengiriman FOB terakhirnya (PIO-2025019, +12,2%): pesanan berikutnya ≈ Rp 522 rb, GP harga Rp 600 rb turun dari 20,2% menjadi 12,9%.",
      "Bila hanya ada riwayat dengan syarat yang berbeda, persentase itu tetap dipakai tetapi ▲ memberi tahu bahwa ongkir mungkin belum termasuk.",
    ],
  },
  {
    at: "2026-10-27T09:54:00Z",
    title: "Biaya impor dari tagihan PO, dan barang ber-QUOTE tidak lagi tampil ▲ palsu",
    details: [
      "Persentase biaya impor kini dibaca langsung dari tagihan PO yang sudah lunas dan diterima: (ongkir + bea + pengiriman lokal + kurir + biaya bank) ÷ pembayaran barang. PPN, PPh dan denda tidak termasuk. Kurs tidak ikut dihitung, jadi selisih kurs tidak lagi terbaca sebagai biaya impor.",
      "Hasilnya lebih masuk akal: KSTAR ±0,4% (CIF, bea hampir nol), Ningbo Latitude 1,5%, EPSIVO 4–4,5% (FOB), pemasok lokal ±0%. EPEVER LR51100A: biaya impor PIO-008 hanya 0,75%, sehingga pesanan berikutnya ≈ Rp 9,84 jt (+3,8%), bukan +9,7% seperti sebelumnya.",
      "Barang yang belum pernah dibeli (dasar biaya = penawaran pemasok, label QUOTE) kini sudah termasuk perkiraan biaya impor pemasoknya. ▲ hanya muncul bila ada dokumen yang benar-benar lebih mahal — sebelumnya ▲ muncul untuk penawaran yang sama (contoh: EPEVER LR25205A).",
    ],
  },
  {
    at: "2026-10-27T09:08:00Z",
    title: "Biaya pesanan berikutnya: kurs benchmark sampai kurs final diketahui",
    details: [
      "Untuk PO yang belum lunas, bagian yang sudah dibayar dihitung dengan kurs bank yang sebenarnya, dan sisanya dengan kurs benchmark perusahaan hari ini (diperbarui setiap pagi dari KlikBCA e-Rate). PO yang belum dibayar sama sekali memakai benchmark sepenuhnya; PO yang sudah lunas memakai kurs yang dibayar.",
      "Contoh: PO PIO-017 (EPEVER LR51100A) — 29% sudah dibayar di 17.912, sisanya di 18.200 → kurs 18.116. Perkiraan biaya landed ≈ Rp 10,40 jt (+9,7%); GP harga net Rp 11 jt menjadi 5,5%.",
      "Persentase biaya impor dari pengiriman sebelumnya juga dihitung dengan kurs yang benar-benar dibayar, sehingga selisih kurs tidak terhitung dua kali.",
      "Arahkan kursor ke ▲ untuk melihat kurs mana yang dipakai.",
    ],
  },
  {
    at: "2026-10-27T08:51:00Z",
    title: "Biaya pesanan berikutnya: biaya impor dipelajari dari pemasok yang sama",
    details: [
      "Perkiraan biaya landed pesanan berikutnya kini menambahkan persentase biaya impor (ongkir, bea, biaya) dari pengiriman sebelumnya dari PEMASOK YANG SAMA: pertama dari barang itu sendiri dari pemasok tersebut, lalu dari pengiriman terakhir pemasok itu secara keseluruhan, baru dari pemasok lain.",
      "Barang yang belum pernah dikirim pemasok itu kini juga mendapat perkiraan yang wajar: 204 dari 296 barang yang sedang dipesan atau ditawarkan memakai persentase pemasoknya.",
      "Kiriman impor yang tercatat tepat di harga USD (biaya impornya belum dibukukan) tidak dipakai sebagai acuan, karena 0% akan membuat perkiraan terlalu rendah.",
      "Arahkan kursor ke ▲ untuk melihat dari pengiriman mana persentase itu diambil.",
    ],
  },
  {
    at: "2026-10-27T08:47:00Z",
    title: "Harga Jual › Harga dan audit batas minimum: memakai biaya pesanan berikutnya bila lebih mahal",
    details: [
      "Tab Harga kini menunjukkan ▲ yang sama seperti Edit massal: biaya terakhir dicoret, dan di bawahnya perkiraan biaya pesanan berikutnya (PO terbuka atau penawaran pemasok yang lebih baru) bila lebih mahal. Margin setiap tier dan saran harga dihitung dari biaya itu.",
      "Filter baru di tab Harga: \"Pesanan berikutnya lebih mahal\".",
      "Audit batas minimum (filter \"Di bawah batas\", tombol Naikkan ke batas, dan uang yang dipertaruhkan) juga memakai biaya pesanan berikutnya bila lebih mahal, sehingga harga yang aman untuk stok lama tetapi rugi untuk kiriman berikutnya ikut tertangkap.",
    ],
  },
  {
    at: "2026-10-27T08:32:00Z",
    title: "Atur Harga Jual: peringatan bila harga beli berikutnya lebih mahal",
    details: [
      "Bila sebuah barang punya PO yang masih berjalan (Sent, Confirmed, Partially Received) atau penawaran pemasok yang lebih baru dari penerimaan terakhir, biayanya dibandingkan dengan dasar biaya sekarang. Jika lebih mahal, muncul ▲ di bawah dasar biaya: perkiraan biaya landed barang berikutnya dan berapa persen lebih mahal.",
      "Perkiraan memakai biaya impor barang itu sendiri dari pengiriman terakhirnya (ongkir, bea, biaya). Arahkan kursor ke ▲ untuk melihat PO atau penawarannya dan hitungannya.",
      "Pada baris itu, laba kotor setiap tier, kolom GP, batas minimum dan saran harga dihitung dari biaya baru yang lebih tinggi, bukan dari stok lama yang lebih murah. Contoh: EPEVER LR51100A — landed Rp 9,48 jt, PO PIO-017 ≈ Rp 10,28 jt (+8,4%); GP harga net Rp 11 jt turun dari 13,8% menjadi 6,6%.",
      "Tombol filter baru \"▲ Biaya naik\" menampilkan hanya barang-barang ini.",
    ],
  },
  {
    at: "2026-10-27T07:44:00Z",
    title: "Survei Dolibarr: versi 2, tahan koneksi terputus",
    details: [
      "Server Dolibarr memutus jawaban yang panjang di tengah jalan. Alat survei kini membaca per halaman kecil, mencoba lagi bila koneksi terputus, dan menyimpan hasil setiap bagian, sehingga tidak ada yang hilang bila berhenti di tengah.",
      "Tetap hanya membaca: tidak ada yang ditulis ke Dolibarr maupun ke data ICAPROC.",
    ],
  },
  {
    at: "2026-10-27T05:56:00Z",
    title: "Pindah dari Dolibarr ke ICAPROC: survei dan rencana (belum ada data yang dipindah)",
    details: [
      "Persiapan pindah dari Dolibarr dimulai. Tahap ini hanya membaca dan menghitung: tidak ada data di ICAPROC yang berubah, dan Dolibarr tidak pernah ditulis.",
      "Rencananya bertahap: data induk (barang, pelanggan, pemasok, pengguna) → pekerjaan yang masih berjalan → riwayat per bulan → pindah per tim. Setiap tahap dicoba dulu, diperiksa, baru dimasukkan, lalu jumlah dan totalnya dicocokkan dengan Dolibarr.",
      "Pelanggan dan barang yang sudah ada di ICAPROC akan dicocokkan, tidak dibuat dua kali.",
    ],
  },
  {
    at: "2026-10-24T00:50:32Z",
    title: "Deal Lookup: dikelompokkan per pemasok",
    details: [
      "Daftar Deal Lookup kini dibagi per pemasok, seperti bagian di proposal EPC: nama pemasok, jumlah deal, ringkasan tahap, total dipesan, dan sisa yang harus ditransfer.",
      "Di dalam setiap pemasok, PO dan penawaran diurutkan menurut tanggal, terbaru di atas. Pemasok dengan deal terbaru tampil paling atas.",
      "Setiap bagian bisa dilipat; ada tombol Tutup semua / Buka semua. Filter tahap (Active, Quotes, dll.) tetap berlaku di dalam setiap pemasok.",
    ],
  },
  {
    at: "2026-10-24T00:32:04Z",
    title: "Dashboard: panel Kurs harian",
    details: [
      "Panel baru \"Kurs\" di Dashboard: KlikBCA e-Rate hari ini (jual dan beli, dengan perubahan dari kemarin), angka yang dibulatkan ke atas, dan kurs perusahaan yang berlaku untuk USD dan CNY.",
      "Di sebelahnya: perubahan kurs perusahaan terakhir, siapa yang mengubah (Anda atau KlikBCA otomatis), dan berapa persen.",
    ],
  },
  {
    at: "2026-10-24T00:23:39Z",
    title: "Ikon tab browser kini logo ICA",
    details: ["Ikon di tab browser, bookmark, dan layar utama ponsel kini logo ICA putih di atas biru logo."],
  },
  {
    at: "2026-10-24T00:12:57Z",
    title: "Logo: PROC lebih rapat dan sedikit lebih kecil",
    details: ["PROC kini 80% dari tinggi ICA, berada di tengah secara vertikal, dengan jarak huruf lebih rapat."],
  },
  {
    at: "2026-10-24T00:01:52Z",
    title: "Logo ICAPROC baru: logo ICA asli + PROC",
    details: [
      "Logo di menu dan di halaman masuk kini memakai bentuk logo ICA yang asli, diikuti PROC dengan huruf lebih ringan dan berjarak.",
      "Tema terang: ICA biru logo dan PROC abu-abu. Tema gelap: ICA putih dan PROC abu-abu kehijauan.",
      "Ukurannya sama di semua halaman: 22 px di desktop, 19 px di ponsel.",
    ],
  },
  {
    at: "2026-10-23T23:26:13Z",
    title: "Kurs: dicek otomatis tiap pagi dari KlikBCA e-Rate, dan riwayat bisa diubah",
    details: [
      "Setiap pagi sistem membaca KlikBCA e-Rate (jual) untuk USD dan CNH (CNY), membulatkannya ke atas ke ratusan terdekat (18.128 → 18.200; 2.745 → 2.800), dan memperbarui kurs perusahaan sendiri bila selisihnya lebih dari 1,5%.",
      "Bila kurs diperbarui otomatis, Dashboard menampilkan pemberitahuan selama 3 hari. Di Pengaturan › Kurs tampil bacaan KlikBCA hari ini di bawah setiap kurs.",
      "Riwayat kurs kini bisa diubah (kurs dan catatan) oleh pemilik. Setiap perubahan tercatat: siapa dan kapan.",
    ],
  },
  {
    at: "2026-10-23T11:13:02Z",
    title: "Kurs perusahaan untuk USD dan CNY (Pengaturan › Kurs)",
    details: [
      "Atur kurs perusahaan untuk USD dan CNY di Pengaturan › Kurs. Setiap perubahan tercatat: kapan, oleh siapa, kurs sebelumnya, dan catatan.",
      "Penawaran pemasok dan PO baru memakai kurs ini. PO menyimpan kurs saat dibuat, jadi kurs baru hanya berlaku untuk PO baru. MIRA juga menerima kurs ini lebih dulu.",
      "Pembayaran: kolom kurs kini \"Kurs bank (dari slip)\" dan tidak lagi otomatis diisi kurs PO. Isi sesuai slip bank.",
      "Setiap PO yang lunas dibandingkan dengan kurs perusahaan pada tanggal PO-nya: di Deal Lookup (\"Kurs dibayar … vs perusahaan …\") dan di Pengaturan › Kurs per bulan, per pemasok, atau per bank.",
    ],
  },
  {
    at: "2026-10-23T10:32:52Z",
    title: "Tampilan: warna teks Corporate lebih nyaman dan mudah dibaca",
    details: [
      "Corporate Dark: teks petunjuk dan keterangan kecil kini jelas terbaca (sebelumnya terlalu redup), teks yang dinonaktifkan tetap terlihat, dan judul serta teks utama sedikit dilembutkan agar tidak silau.",
      "Corporate Light: teks petunjuk sedikit lebih gelap, teks yang dinonaktifkan lebih terlihat.",
      "Hanya warna teks yang berubah: garis, kartu, dan tombol tetap sama.",
    ],
  },
  {
    at: "2026-10-23T08:26:18Z",
    title: "Dashboard: Spend & Cash kini ada di Dashboard",
    details: [
      "Ringkasan belanja dan Rincian biaya tampil sebagai panel di Dashboard, di bawah Lead time pemasok.",
      "Peta posisi tersedia juga, tapi mati secara bawaan: nyalakan lewat Sesuaikan.",
      "Setiap panel punya tautan \"Layar penuh\". Menu Spend & Cash dihapus; layarnya tetap bisa dicari.",
    ],
  },
  {
    at: "2026-10-23T08:06:40Z",
    title: "Penjualan: menu jadi empat, Sales Orders menampilkan yang perlu ditindaklanjuti",
    details: [
      "Menu Penjualan kini empat: Sales Orders (paling atas), Products, Customers, dan Support Letters. Invoices, Delivery, Serial Numbers, dan After Sales jadi tab di bagian atas Sales Orders.",
      "Gudang, layanan purna jual, dan keuangan tetap melihat layar kerjanya sendiri di menu.",
      "Sales Orders punya strip \"Perlu tindakan\": penawaran yang menunggu jawaban (seminggu lebih, atau kedaluwarsa), pesanan belum dikirim (dengan barang yang kurang), sudah terkirim tapi belum ditagih, dan faktur belum dibayar (yang lewat jatuh tempo di atas). Setiap baris langsung membuka dokumennya.",
      "Menu kini hanya menampilkan layar yang memang boleh dibuka oleh peran tersebut.",
    ],
  },
  {
    at: "2026-10-23T00:30:48Z",
    title: "Pembelian: menu jadi empat, Deal Lookup menampilkan yang perlu ditindaklanjuti",
    details: [
      "Menu Pembelian kini empat: Deal Lookup, Item Editor, Suppliers, dan Stock. New Deal, Progress, dan Payments tetap ada di baris tab halaman Pembelian; Lead Times jadi tab di Suppliers; Receive Goods dan Landed Cost jadi tombol di Stock.",
      "Deal Lookup punya strip \"Perlu tindakan\": barang tiba tapi belum masuk stok, PO terlambat dibanding waktu kirim biasa, barang kurang untuk pesanan penjualan, dan pelunasan yang belum dibayar. Ketuk untuk melihat daftarnya, lalu \"Buka deal\".",
      "Tombol \"+ Deal baru\" di samping pencarian Deal Lookup.",
      "Harga Jual › Harga: kolom Item, Biaya terakhir, Margin, dan Waktu kirim bisa diurutkan.",
    ],
  },
  {
    at: "2026-10-23T00:14:45Z",
    title: "Proposal: versi sebelumnya kini tombol biru di baris proposal",
    details: [
      "Tombol \"3 versi sebelumnya\" kini ada di baris proposal terbaru, di samping statusnya, sehingga tidak terlewat.",
      "Saat dibuka, versi sebelumnya tampil di bawahnya dengan garis biru dan judul lebih redup, terbaru di atas.",
    ],
  },
  {
    at: "2026-10-23T00:05:37Z",
    title: "Harga Jual lebih ringkas: tiga tab, pengaturan tier pindah ke Pengaturan",
    details: [
      "Harga Jual kini hanya tiga tab: Harga, Ubah massal (dulu Set Pricing), dan Riwayat harga.",
      "Audit batas pindah ke filter \"Di bawah batas\" pada tab Harga, lengkap dengan tombol \"Naikkan semua ke batas\". Di detail barang, tiap tier yang di bawah batas punya tombol naikkan, dan tier yang dipatok punya tombol lepas patokan.",
      "Pengaturan tier dan profil margin pindah ke Pengaturan › Pricing.",
      "Menu lebih ringkas: Profitability, Item Hub, dan Market Intel tidak lagi di menu, tetap bisa dicari lewat kotak pencarian.",
    ],
  },
  {
    at: "2026-10-22T23:43:53Z",
    title: "Harga Jual: tab Harga, biaya, margin, dan waktu kirim dalam satu baris",
    details: [
      "Tab baru Harga (terbuka pertama): biaya terakhir dengan tanggal dan tanda naik/turun, harga net, margin pada biaya terakhir beserta margin T2 dan T3, serta waktu kirim biasa.",
      "Ketuk atau klik barang untuk detail: semua tier dengan marginnya, perbandingan dengan barang serupa, riwayat biaya per unit, riwayat penjualan, dan perubahan harga.",
      "Jika pesanan terakhir lebih mahal dari stok, muncul peringatan dengan tombol harga yang menjaga margin tetap sama.",
      "Biaya yang jauh berbeda dari pembelian lain ditandai \"periksa\" dan tidak dihitung dalam tren.",
      "Di ponsel, daftar tampil sebagai kartu dan detail terbuka layar penuh.",
    ],
  },
  {
    at: "2026-10-22T10:05:50Z",
    title: "Proposal: tanda baris yang menunggu kini memakai ikon bendera",
    details: [
      "Ikon jam pasir diganti ikon bendera di baris, strip, pop-up PDF, daftar Proposal, dan Dasbor.",
    ],
  },
  {
    at: "2026-10-22T09:21:58Z",
    title: "Proposal: tandai baris yang menunggu harga atau jawaban teknis",
    details: [
      "Tombol bendera di setiap baris: pilih Harga atau Teknis, pilih siapa yang menangani (Owner atau Project Engineer), tambahkan catatan.",
      "Baris yang menunggu berwarna biru, dan di atas daftar bagian ada strip \"N baris menunggu\" dengan tombol ‹ › untuk berpindah antar baris.",
      "Saat menekan PDF dan masih ada baris yang menunggu, muncul daftar barisnya dengan tombol \"Ke baris\". \"Tetap simpan PDF\" tetap bisa, dan tercatat di Riwayat.",
      "Tanda dihapus secara manual. Riwayat mencatat siapa yang menandai dan siapa yang menghapus, beserta waktunya.",
      "Dasbor menampilkan \"baris menunggu Anda\" bagi orang yang ditandai, dan daftar Proposal menampilkan lencana bendera.",
    ],
  },
  {
    at: "2026-10-22T07:49:41Z",
    title: "Proposal: SBO bisa dibatalkan, simulasi energi tidak lagi otomatis",
    details: [
      "Klik SBO lagi untuk membatalkannya: biaya dan harga jual sebelumnya kembali dengan sendirinya, baik untuk satu baris maupun satu bagian.",
      "Simulasi energi kini tidak dicentang secara bawaan, baik di kartu proposal maupun di pratinjau PDF. Centang bila ingin menyertakannya.",
    ],
  },
  {
    at: "2026-10-22T07:31:48Z",
    title: "Proposal: tombol SBO untuk barang yang disediakan pemilik",
    details: [
      "Setiap bagian dan setiap baris kini punya tombol SBO. Sekali klik, biaya dan harga jual menjadi 0 dan tidak lagi ditandai \"harga belum diisi\".",
      "Bagian SBO berbingkai kuning, baris SBO berwarna kuning muda, sehingga langsung terlihat mana yang bukan pasokan kita.",
      "Di PDF untuk pelanggan, kolom jumlah tertulis \"By owner\".",
      "Tiga bagian \"- SBO\" di proposal AYANA R4 sudah otomatis dinyalakan.",
    ],
  },
  {
    at: "2026-10-22T06:43:54Z",
    title: "Proposal: versi lama kini terlipat di bawah versi terbaru",
    details: [
      "Proposal untuk pelanggan, lokasi, dan jenis proyek yang sama kini menjadi satu kartu, walaupun nomornya berbeda pola (mis. Q-20260724-R4-PV+BESS_SBO kini menjadi versi terbaru Atap BOH & Atap Ballroom AYANA BALI).",
      "Versi lama tampil menjorok di bawahnya, diurutkan dari tanggal terbaru ke terlama. Ketuk \"N versi lain\" untuk membuka atau menutupnya.",
    ],
  },
  {
    at: "2026-10-22T06:39:56Z",
    title: "Proposal: tombol \"Tampilkan lagi\" kini ikon panah",
    details: [
      "Di daftar proposal EPC, kartu pelanggan dengan banyak proposal kini dibuka dan ditutup dengan ikon panah ke bawah (berputar ke atas saat terbuka), bukan tulisan \"Tampilkan N lagi\". Jumlahnya tetap terlihat saat kursor diarahkan ke panah.",
    ],
  },
  {
    at: "2026-10-22T06:32:15Z",
    title: "Tampilan kini hanya dua: Corporate Light dan Corporate Dark (warna Ocean)",
    details: [
      "Corporate Dark kini memakai warna Ocean: gelap biru-hijau yang lebih terang dari Corporate Dark lama, nyaman di monitor kantor.",
      "Corporate Teal, Corporate Mist, dan Corporate Ocean dihapus. Siapa pun yang memakainya otomatis pindah: Teal dan Ocean ke Corporate Dark, Mist ke Corporate Light. Yang masih memakai Terminal juga pindah ke Corporate.",
      "Corporate Light tidak berubah dan tetap menjadi tampilan bawaan perusahaan.",
    ],
  },
  {
    at: "2026-10-22T06:32:00Z",
    title: "PO yang ditandai Diterima kini wajib masuk stok",
    details: [
      "Di Telusur Transaksi, memilih \"Fully Received\" lalu tanggalnya kini menawarkan \"Terima ke stok →\" (membuka Terima Barang dengan PO dan tanggal sudah terisi, lalu stok, biaya landed, dan status tercatat sekaligus). \"Ubah status saja\" tetap ada untuk barang yang langsung dikirim ke proyek.",
      "PO yang berstatus diterima tetapi barangnya belum pernah dibukukan ke gudang kini menampilkan peringatan kuning yang tidak bisa ditutup, dengan tombol \"Terima barang →\". Halaman Stok menampilkan jumlahnya di tombol \"Receive against PO\".",
      "PIO-2026012 (PI RP2026081002) sudah diterima ke Gudang No. 63: ICA100-36M × 1.200 dan ICA200-72M 1265×770 × 1.000, dengan biaya landed Rp 388.702 dan Rp 635.608 per unit.",
    ],
  },
  {
    at: "2026-10-22T00:29:02Z",
    title: "Dua tampilan baru untuk dicoba: Corporate Mist dan Corporate Ocean",
    details: [
      "Corporate Mist: seperti Corporate, tetapi tanpa silau — latar abu-abu sejuk dan kartu putih lembut, bukan putih bersih.",
      "Corporate Ocean: gelap biru-hijau, di antara Corporate Teal dan Corporate Dark — paling dekat dengan warna navy perusahaan.",
      "Coba di Pengaturan › Appearance — hanya berlaku di perangkat Anda. Tombol terang/gelap di menu ICAPROC berpindah antara Mist dan Ocean. Tampilan lain tidak berubah; tampilan bawaan perusahaan tetap Corporate.",
    ],
  },
  {
    at: "2026-10-21T12:37:19Z",
    title: "Tampilan Terminal disembunyikan",
    details: [
      "Pengaturan › Appearance kini hanya menawarkan Corporate, Corporate Dark, dan Corporate Teal. Terminal dan Terminal Light tidak lagi ditawarkan.",
      "Siapa pun yang masih memakai Terminal tetap melihatnya sampai mengetuk tombol terang/gelap di menu ICAPROC, lalu pindah ke Corporate.",
    ],
  },
  {
    at: "2026-10-21T08:45:20Z",
    title: "Tampilan baru untuk dicoba: Corporate Teal",
    details: [
      "Ada pilihan tampilan gelap baru, Corporate Teal: hijau-biru tua yang lebih terang dari Corporate Dark, lebih nyaman di monitor kantor. Tombol tetap biru navy dan semua teks tetap mudah dibaca.",
      "Coba di Pengaturan › Appearance › Corporate Teal — hanya berlaku di perangkat Anda sendiri. Corporate Dark dan Corporate tidak berubah, dan tampilan bawaan perusahaan tetap Corporate.",
    ],
  },
  {
    at: "2026-10-20T22:58:28Z",
    title: "Penawaran Proyek: kapasitas PCS dan BESS kini terbaca otomatis dari item",
    details: [
      "Kolom PCS (kW) dan BESS (kWh) kini dihitung dari item penawaran, sama seperti PV Modules dan Inverters. Contoh: 3 × \"SUNGROW Powerstack Battery 255 kWh / 125 kW\" = BESS 765 kWh dan PCS 375 kW.",
      "BESS dijumlahkan dari baris baterai (kWh di katalog, atau tertulis di deskripsi: kWh, MWh, atau V × Ah). PCS diambil dari baris yang menyebut dirinya PCS, atau dari kabinet baterai yang menuliskan kW-nya. Inverter hybrid tetap dihitung sebagai kW AC, bukan PCS.",
      "Bila kolom kosong, angka dari item ditawarkan dan otomatis terisi saat disimpan. Bila angka yang diketik berbeda dari item, muncul peringatan kuning dengan angka item; angka yang diketik tidak pernah ditimpa.",
    ],
  },
  {
    at: "2026-10-20T22:30:42Z",
    title: "Tema terang: tombol Simpan yang nonaktif kini terbaca",
    details: [
      "Saat tombol Simpan sedang tidak bisa ditekan (\"Menyimpan…\" atau belum ada perubahan), di tema terang tombolnya kini abu-abu muda dengan tulisan abu-abu tua, bukan biru pucat dengan tulisan hampir putih yang sulit dibaca. Berlaku untuk semua tombol utama di tema terang. Tema gelap tidak berubah.",
      "Petunjuk \"⌘S\" di dalam tombol Simpan yang aktif kini putih samar, bukan biru tua di atas biru yang tidak terbaca.",
    ],
  },
  {
    at: "2026-10-20T07:41:01Z",
    title: "Lead Time Pemasok: kini juga per barang",
    details: [
      "Halaman Lead Time punya tombol baru \"Per barang\". Setiap barang menampilkan berapa lama PO-nya biasanya sampai (median PO → diterima penuh dan penawaran → diterima penuh), dipisah per laut / udara / lokal, dan dari pemasok mana saja beserta waktu masing-masing.",
      "Ketuk satu barang untuk melihat semua PO yang memuat barang itu, lengkap dengan nama pemasok, tanggal bayar, tanggal diterima, dan janji lead time di penawarannya. Filter periode dan pengiriman berlaku juga di sini.",
      "Di Halaman Barang (tab Beli), angka lead time kini memakai perhitungan yang sama (median) dan bisa diketuk untuk membuka daftar PO-nya.",
    ],
  },
  {
    at: "2026-10-20T04:17:48Z",
    title: "Telusur Transaksi: tombol salin No. PI / PO kini berfungsi di browser HP",
    details: [
      "Tombol salin di samping No. PI dan No. PO (dan nama barang yang bisa diketuk untuk disalin) sebelumnya tidak melakukan apa-apa di browser HP, terutama bila tautan dibuka dari WhatsApp atau Telegram. Kini memakai cara salin yang sama dengan halaman lain, yang tetap jalan di sana.",
      "Tombolnya lebih besar di HP agar mudah diketuk. Centang hijau berarti sudah tersalin; ikon kuning berarti browser menolak, salin teksnya secara manual.",
    ],
  },
  {
    at: "2026-10-18T08:47:23Z",
    title: "Desain Mounting: rel utuh atau dipotong kini dipilih dari total biaya",
    details: [
      "Kalkulator membandingkan total biaya (rel + sambungan + dudukan, dengan harga pelanggan) untuk rel utuh dan setiap pilihan potongan, lalu memilih yang paling murah. Bila biayanya sama, rel utuh dipilih.",
      "Desain Mounting menampilkan keputusannya, mis. \"dipotong, hemat Rp 474.000\". Bila satu harga belum ada di katalog, keputusan memakai jumlah rel dan ada peringatan yang menyebut harga yang kurang.",
      "Saat ini sambungan rel MD T-slot belum punya harga jual, jadi desain MIBET MD T-slot masih memakai jumlah rel sampai harganya diisi.",
    ],
  },
  {
    at: "2026-10-18T08:25:15Z",
    title: "Desain Mounting: rel 4850 mm kini boleh dipotong jadi 2400 / 1200 mm",
    details: [
      "Kalkulator memotong rel 4850 mm menjadi potongan 2400 atau 1200 mm (paling banyak dua potongan per jalur rel) bila itu mengurangi jumlah rel yang dibeli. Contoh: 12 panel dalam 2 baris kini butuh 6 rel, bukan 8.",
      "Bila memotong tidak menghemat rel, kalkulator tetap memakai rel utuh — sambungan dan dudukan lebih sedikit dengan biaya yang sama.",
      "Baris rel di daftar barang mencantumkan daftar potongan (mis. \"2 dipotong jadi 2 × 2400 mm\"), dan Desain Mounting menampilkannya. Berlaku juga untuk struktur di Desain Sistem dan untuk agen.",
    ],
  },
  {
    at: "2026-10-18T03:01:04Z",
    title: "Tampilan Grid Spec dihapus",
    details: [
      "Tampilan Grid Spec dan Grid Spec Night dihapus dari Pengaturan → Tampilan. Siapa pun yang sempat memilihnya kembali ke tampilan bawaan perusahaan. Tampilan lain tidak berubah.",
    ],
  },
  {
    at: "2026-10-18T02:06:59Z",
    title: "Brosur perusahaan dan datasheet produk dengan gaya situs ica.id",
    details: [
      "Brosur perusahaan 12 halaman dan datasheet TP Series 2 halaman, dalam sistem Grid Spec yang sama dengan situs ica.id. Semua teks, angka dan spesifikasi diambil dari ica.id dan katalog ICA.",
      "Tersedia PDF layar (untuk email dan WhatsApp) dan PDF cetak (CMYK, bleed 3 mm, tanda potong). Ini bukan bagian dari tampilan aplikasi.",
    ],
  },
  {
    at: "2026-10-17T04:34:15Z",
    title: "Dashboard: modul baru Lead Time Pemasok",
    details: [
      "Di Dashboard: lead time PO → diterima lengkap per cara kirim (Laut, Udara, Lokal, belum diisi), berapa PO tepat waktu dibanding penawaran, dan berapa PO berjalan yang kini terlambat.",
      "Daftar sampai 5 pemasok yang perlu dicek dulu — yang punya PO terlambat lebih dulu. Klik pemasok untuk langsung membuka barisnya di halaman Lead Time Pemasok.",
      "Tampil untuk peran pembelian (owner, admin pembelian, data entry, keuangan); bisa disembunyikan atau dipindah lewat Sesuaikan.",
    ],
  },
  {
    at: "2026-10-16T23:49:05Z",
    title: "Lead Time Pemasok: dipisah menurut pengiriman — Laut, Udara, Lokal",
    details: [
      "Ringkasan PO → diterima lengkap per cara kirim (Laut, Udara, Lokal, dan yang belum diisi); klik salah satunya untuk menampilkan hanya PO itu. Filter impor/lokal diganti filter pengiriman.",
      "Setiap pemasok menampilkan lead time-nya per cara kirim, dan setiap PO menampilkan cara kirimnya.",
      "PO berjalan dinilai terlambat menurut riwayat pemasok untuk cara kirim yang SAMA — pesanan udara tidak lagi dinilai dengan median laut.",
    ],
  },
  {
    at: "2026-10-16T23:20:34Z",
    title: "Baru: Lead Time Pemasok — berapa lama setiap pemasok, dari penawaran sampai barang diterima lengkap",
    details: [
      "Menu Pembelian → Lead Time Pemasok. Satu baris per pemasok: waktu biasa penawaran → diterima lengkap (batang berwarna menunjukkan berapa lama di tahap penawaran → PO, PO → pembayaran pertama, dan pembayaran → diterima), median PO → diterima, DP → pelunasan, catatan tepat waktu dibanding lead time di penawaran, dan PO berjalan yang kini terlambat.",
      "Klik pemasok untuk melihat setiap PO di balik angkanya — tanggal penawaran, PO, pembayaran pertama dan terakhir, diterima, jatuh tempo menurut penawaran — dengan tautan ke Deal Lookup.",
      "Filter periode (semua, 12 atau 6 bulan) dan impor/lokal. Profil pemasok di halaman Pemasok kini juga menampilkan lead time-nya.",
      "Tanggal yang terbalik (mis. penawaran setelah PO) dan PO diterima tanpa tanggal ditandai dan tidak ikut dihitung.",
    ],
  },
  {
    at: "2026-10-16T22:33:13Z",
    title: "Kalkulator BOM: tab baru “Pekerjaan proyek & tenaga kerja” — biaya proyek terhubung ke BOM, dan biaya tim sebagai pemeriksa instalasi",
    details: [
      "Pekerjaan proyek (survei, kantor dan gudang sementara, scaffolding, manajemen lokasi, asuransi CAR, desain, commissioning …): setiap item dihargai borongan, per bulan × lama proyek, per Wp × kapasitas, atau persen dari baris lain. Baris BOM “Pekerjaan proyek” membaca biayanya; item baru langsung membawa barisnya.",
      "Asuransi CAR dihitung sebagai persen dari semua baris LAIN — tidak pernah dari dirinya sendiri, jadi tidak berputar — dan bila tarifnya kosong muncul sebagai “belum ada harga”, bukan nol diam-diam.",
      "Tenaga kerja: peran × orang × hari × upah harian (hari kosong = seluruh proyek). Tidak menambah harga — dibandingkan dengan instalasi yang dijual di BOM, total dan per kategori. Bila instalasi dijual di bawah biaya tim, muncul sebagai masalah.",
    ],
  },
  {
    at: "2026-10-15T21:55:48Z",
    title: "Tech Specs: tombol “Salin prompt AI” dan form untuk Inverter On-Grid",
    details: [
      "Di Katalog → Tech Specs, pilih item lalu klik “Salin prompt AI”: prompt untuk ChatGPT atau Claude tersalin — berisi field kategori itu, satuannya, contoh format, dan nilai yang sudah ada (tidak akan terhapus). Tempelkan bersama PDF datasheet, lalu tempel jawabannya di JSON dan simpan.",
      "Inverter On-Grid kini punya daftar field resmi (38 field: output AC, input PV termasuk MPPT dan string per MPPT, efisiensi, proteksi, fisik, lingkungan) — muncul sebagai form di Tech Specs, bisa dibandingkan, dan menjadi filter di toko.",
      "Daftar sertifikasi yang dipisah titik koma kini juga dibaca sebagai daftar.",
    ],
  },
  {
    at: "2026-10-15T00:16:16Z",
    title: "Kalkulator BOM: tab baru “Sipil & O&M” — walkway, lifeline, air pembersih, bak grounding, stasiun inverter, dan O&M per tahun",
    details: [
      "Meter walkway, lifeline, dan pipa air per area (bisa langsung satu area per atap) — faktor susut 1,01, panel walkway 2,4 m dan penyangganya, angkur lifeline ujung setiap 30 m dan antara setiap 6 m. Harga komponen menjadi satu biaya per meter yang dibaca baris BOM, atas meter yang sama dengan yang dibeli.",
      "Pompa dan tangki otomatis masuk bila ada pipa air; bak grounding dan stasiun inverter dihitung dari jumlah inverter.",
      "O&M: setiap item dihargai per kunjungan (Rp/Wp × Wp × kunjungan per tahun) atau per tahun, dengan eskalasi tahunan. Tahun yang termasuk harga masuk ke BOM; kontrak O&M jangka panjang terpisah dihitung mulai tahun berikutnya, jadi tidak ada tahun yang dijual dua kali. Item O&M baru langsung membawa baris BOM-nya.",
      "Baris BOM kini bisa mengambil BIAYA dari kalkulasi, bukan hanya jumlahnya — biaya tray per meter, walkway, lifeline, dan O&M ikut berubah bila desain berubah. Tombol “Bagaimana?” juga menjelaskan asal biayanya.",
    ],
  },
  {
    at: "2026-10-13T08:19:11Z",
    title: "Asisten AI kini bisa membaca papan Progres pembelian",
    details: [
      "MIRA dapat membaca tahap setiap PO di papan Pembelian → Progres, dihitung dengan aturan yang sama seperti di layar. Ia memakainya untuk mencocokkan papan PROGRESS IMPOR di Basecamp dengan ICAPROC, lalu mengusulkan perbaikan kepada Anda sebelum mengubah apa pun.",
      "Hanya untuk dibaca, dan hanya untuk peran sisi pembelian.",
    ],
  },
  {
    at: "2026-10-12T08:05:39Z",
    title: "Kalkulator BOM: kalkulasi kini bisa dihapus",
    details: [
      "Tombol “Hapus” di setiap baris daftar Kalkulator BOM dan di bagian atas layar kalkulasi. Dua langkah: “Hapus …?” lalu “Ya” — tanpa jendela pop-up browser.",
      "Hanya kalkulasi itu yang terhapus; Proposal EPC tidak tersentuh. Bila penghapusan ditolak (tanpa izin), layar mengatakannya, bukan diam-diam.",
    ],
  },
  {
    at: "2026-10-12T00:08:10Z",
    title: "Kalkulator BOM: tab baru “Jalur kabel” — cable tray, konduit, gland, label, cable tie, dan klip dihitung otomatis",
    details: [
      "Cable tray per jalur: isi kabel yang dibawanya, ukuran tray dipilih otomatis dengan batas isi 40 % (Σ kabel × π × (OD ÷ 2)² ÷ lebar × tinggi). Jumlah kabel bisa diambil langsung dari atap (2 per string) atau segmen AC, jadi isi tray ikut berubah bila desain berubah.",
      "Dari panjang jalur: batang tray (3 m), tutup, klem, sambungan, dan baut. Tabel ukuran dengan harga per batang menghasilkan satu biaya gabungan per meter, yang bisa langsung dipakai di baris tray Bill of Material dengan satu klik.",
      "Konduit fleksibel, gland, label, cable tie, dan klip dihitung dari jumlah string, inverter, modul, dan sirkuit AC — faktornya bisa diubah. Baris-baris ini di Bill of Material kini tertaut ke hasil hitungan.",
      "Pemeriksaan baru: tray yang terlalu penuh, tidak ada ukuran yang cukup, diameter kabel belum diisi, ukuran tray tanpa harga, dan hasil tray/konduit/label yang belum diambil baris BOM mana pun.",
    ],
  },
  {
    at: "2026-10-11T23:14:21Z",
    title: "Kalkulator BOM: setiap tautan kini terlihat — dari mana angka datang dan bagaimana dihitung",
    details: [
      "Baris BOM yang tertaut menampilkan sumbernya (“← Kabel PV 6 mm²”, klik untuk ke tab itu) dan tombol “Bagaimana?”: aturan perhitungan, bagian per atap atau per segmen, lalu × faktor + tambahan = jumlah.",
      "Tab String, Kabel DC, dan Kabel AC menampilkan arah sebaliknya: setiap hasil diikuti baris BOM yang memakainya, atau peringatan “belum ada di Bill of Material”.",
      "Tab baru “Tautan”: peta lengkap — hasil, tab sumber, aturan, nilai, dan baris BOM yang memakainya — serta daftar baris yang jumlahnya diketik manual untuk dicek dengan gambar kerja.",
      "Pemeriksaan baru: kabel atau konektor yang dihitung tetapi tidak diambil baris BOM mana pun (terhitung tetapi tidak ada harganya).",
      "Teks kalkulator kini netral: formatnya disebut “format standar”, tanpa nama pelanggan.",
    ],
  },
  {
    at: "2026-10-11T08:33:58Z",
    title: "Kalkulator BOM (beta): string, kabel, dan Bill of Material berharga dari satu set input",
    details: [
      "Menu baru di Proyek → Kalkulator BOM, untuk owner dan engineer. Terpisah dari Proposal EPC — tidak ada proposal yang berubah.",
      "Isi modul dan inverter (bisa langsung dari katalog), atap dengan jarak dan panjang string, serta segmen kabel AC. Jumlah kabel PV, konektor, kabel AC, kabel pembumian, dan skun dihitung otomatis dan dibawa ke baris BOM — tanpa tautan manual antar-sheet.",
      "Pemeriksaan otomatis: tegangan string saat dingin, rentang MPPT, arus per MPPT, drop tegangan DC per atap (ukuran kabel bisa dipilih otomatis), kemampuan arus dan drop tegangan kabel AC, baris yang belum ada harganya, instalasi tanpa harga material, dan baris yang menyebut kabel tembaga padahal desainnya aluminium.",
      "Harga jual = biaya ÷ (1 − margin) di setiap baris, total selalu mencakup semua baris, dan biaya bisa diambil dari katalog dengan aturan yang sama seperti Proposal EPC.",
      "Ekspor Excel dalam format standar, tanpa kolom biaya dan margin.",
    ],
  },
  {
    at: "2026-10-09T22:14:03Z",
    title: "Barang dari Dongguan Epsivo otomatis beralasan “Stok”",
    details: [
      "Setiap baris dari Dongguan Epsivo Electric kini terisi “Stok / isi ulang stok” di Transaksi Baru, ditandai “Otomatis”. Tetap bisa diganti per baris.",
      "31 baris penawaran dan 19 baris PO lama dari Epsivo sudah ditandai “Stok”.",
    ],
  },
  {
    at: "2026-10-09T10:27:20Z",
    title: "Riwayat harga lebih rapi: sumber dan alasan kini satu baris kecil",
    details: [
      "Penawaran lewat chat tidak lagi menampilkan catatan panjang yang terpotong (“WA Joe Trisindo 20…”) — kolom PI # kini menulis “WhatsApp · Joe”. Nomor dokumen supplier yang asli tetap tampil apa adanya.",
      "Sumber, jam dan alasan menjadi satu baris kecil berwarna lembut di bawah setiap baris, tanpa kotak. Jam saja jika tanggalnya sama dengan baris itu.",
      "Catatan panjang tampil sebagai 📝 — arahkan kursor untuk membacanya. Alasan baris PO kini juga tampil.",
      "Harga rupiah tanpa “.00”, sehingga setiap harga muat dalam satu baris. Berlaku di popup harga terakhir, daftar Biaya di Editor Barang, Telusur Transaksi, dan Pusat Barang.",
    ],
  },
  {
    at: "2026-10-09T02:16:53Z",
    title: "Barang dari supplier proyek otomatis beralasan “Untuk proyek”",
    details: [
      "Setiap baris dari PT Anugrah Megateratai, PT Energi Surya Anugerah, PT JJLAPP, PT Lapp Kabel, PT Persada Permata Mandiri dan PT Supreme Power — serta setiap kabel merek Jembo dari supplier mana pun — kini terisi “Untuk proyek” di Transaksi Baru, ditandai “Otomatis”.",
      "Alasannya tetap bisa diganti per baris; pilihan manual tidak akan ditimpa. Proyeknya tetap dipilih sendiri.",
      "149 baris penawaran dan 58 baris PO lama dari supplier dan merek ini sudah ditandai “Untuk proyek”.",
    ],
  },
  {
    at: "2026-10-09T01:14:12Z",
    title: "Transaksi Baru: dari mana penawaran datang, dan alasan setiap barang diminta atau dipesan",
    details: [
      "Kolom baru di kepala penawaran/PO: Sumber (WhatsApp, WeChat, Email, Telepon, Rapat/kunjungan, Daftar harga/PDF, Situs supplier, Lainnya), Tanggal & jam diterima (otomatis sekarang), Kontak supplier, dan Kontak kami.",
      "“No. dokumen” kini hanya untuk nomor PI/penawaran dari supplier. Jika dikosongkan (penawaran lewat chat atau telepon), ICAPROC menulis referensinya sendiri, mis. “WhatsApp · Joe · 2026-10-09 09:15”.",
      "Setiap baris barang punya “Alasan”: Stok, Untuk proyek (pilih EPC Proposal-nya), Untuk pesanan pelanggan (pilih pesanannya), Menggantikan model lama (pilih barang lamanya — bisa sekaligus ditandai sebagai pengganti di katalog), Garansi/purnajual, Produk baru/uji coba, Hanya cek harga, atau Lainnya — plus catatan singkat. “Alasan — semua baris” mengisi semua baris sekaligus.",
      "Saat PO dibuat dari penawaran, alasan setiap baris ikut terbawa. “Hanya cek harga” tidak berlaku untuk PO.",
      "Sumber dan alasan tampil di Telusur Transaksi (bisa diubah di kartu penawaran lewat “Ubah sumber”), di riwayat harga Editor Barang, dan di tab Pembelian Pusat Barang — pengingat tempat, waktu, dan konteks untuk negosiasi berikutnya.",
      "52 penawaran lama yang referensinya ditulis sebagai catatan chat/email (mis. “WA Wendy to Eric 2026-10-07 16:55”) sudah diisi otomatis ke kolom baru. Teks aslinya tetap ada.",
    ],
  },
  {
    at: "2026-10-08T09:34:05Z",
    title: "Pencarian barang di EPC Proposal lebih pintar, dan harga penawaran supplier terbaru tidak lagi hilang",
    details: [
      "Saran barang di baris EPC Proposal kini mencocokkan setiap kata dalam urutan apa pun — “deye 100k” langsung menemukan DEYE SUN-100K-G03. Barang yang paling mirip dan yang paling baru ditawar supplier tampil paling atas.",
      "Daftar saran kini menampilkan hingga 12 barang (sebelumnya 6, menurut abjad) dan memberi tahu berapa barang lain yang juga cocok, supaya tidak ada yang tersembunyi diam-diam.",
      "Perbaikan penting: server hanya mengirim 1.000 baris per permintaan. Sejak baris penawaran supplier melewati 1.000, 15 baris terbaru tidak terbaca — termasuk 12 inverter hybrid Deye (11 Sep) — sehingga harganya tidak muncul di Proposal, Deal Lookup, Editor Barang, dan pencarian. Sekarang semua dibaca bertahap sampai habis.",
      "Hal yang sama diperbaiki di pemilih barang Penawaran Penjualan baru, Surat Dukungan, Nomor Seri, Biaya Landed, Harga Jual, Produk, dan pencarian Ctrl+K — sekitar 50 barang katalog sebelumnya tidak muncul di sana.",
    ],
  },
  {
    at: "2026-10-05T23:28:03Z",
    title: "Simulasi Energi: keterangan tarif PLN diperbarui untuk Oktober",
    details: [
      "Pemerintah belum menetapkan tarif PLN Triwulan IV (Oktober–Desember 2026), jadi tarif Triwulan III masih berlaku. Keterangan di atas pilihan tarif kini menyebutkan hal itu. Angka tarifnya tidak berubah.",
    ],
  },
  {
    at: "2026-10-05T09:38:32Z",
    title: "Simulasi Energi: biaya O&M tahunan kini terlihat dan ikut dihitung di LCOE",
    details: [
      "Biaya O&M sebenarnya sudah mengurangi arus kas, NPV, IRR dan payback, tetapi tidak pernah tampil sebagai baris tersendiri, dan LCOE belum memasukkannya. Sekarang keduanya beres.",
      "Di bawah kolom “Annual O&M” kini tertulis totalnya per tahun untuk sistem ini (kolom diisi per MWp — mis. Rp 50.816.745/MWp × 3,5235 MWp = Rp 179.052.801 per tahun), supaya salah isi langsung terlihat.",
      "Tabel arus kas per tahun (di editor dan di PDF) kini punya kolom O&M dan arus kas bersih. Daftar asumsi di PDF menampilkan O&M per tahun.",
      "LCOE = (investasi + O&M selama umur sistem) ÷ energi yang dihasilkan. Kotak “Penghematan” menjadi “Penghematan bersih” setelah dikurangi O&M. Proposal tanpa O&M tidak berubah angkanya.",
    ],
  },
  {
    at: "2026-10-05T06:22:56Z",
    title: "Menautkan barang kini sekaligus banyak, langsung setelah barang baru dibuat",
    details: [
      "Setelah menambah barang baru di Editor Barang, langsung muncul langkah “Tautkan ke barang yang mirip?” — berisi SEMUA barang di kategori yang sama (tidak lagi hanya 30 pertama). Bisa dilewati.",
      "Ada tombol “Pilih semua yang tampil” dan “Batalkan semua pilihan”. Ketik di kotak saring untuk mempersempit daftar (mis. “mppt 40a”), lalu pilih semua yang tersisa. Barang yang paling mirip ditandai “Disarankan” dan ada di atas, tapi tidak pernah dicentang otomatis.",
      "Alasan tautan kini diisi di depan, dengan pilihan sekali ketuk (mis. “Fungsi sama, merek berbeda”). Untuk tautan Pengganti, alasan wajib diisi.",
      "Semua tautan yang dipilih disimpan sekaligus, bukan satu per satu.",
      "Barang di kategori yang sama TIDAK ditautkan otomatis (kabel saja bisa menjadi puluhan ribu tautan yang tidak berarti). Sebagai gantinya, halaman barang di Pusat Barang kini menampilkan “Barang lain di kategori ini”: kapasitas, harga jual, harga per Wp/W/A, dan biaya landed — termurah per satuan di atas, dengan barang ini disorot.",
      "Jenis tautan “Category Reference” tidak ditawarkan lagi — kategorinya sendiri sudah menjawab itu.",
    ],
  },
  {
    at: "2026-10-05T05:09:10Z",
    title: "Proposal menang dirayakan, dan Dasbor kini mengingatkan proposal yang perlu ditindaklanjuti",
    details: [
      "Saat sebuah Proposal EPC ditandai menang (status “accepted”), muncul konfeti dan pesan “Menang! Kerja bagus, tim.” — juga di layar rekan yang sedang membuka proposal itu.",
      "Semua yang bisa membuka Proposal akan melihat sekali pita “🎉 Menang!” di Dasbor dan di daftar Proposal: nama pelanggan, lokasi, nilai, siapa yang membuat dan siapa yang menandai menang. Tekan “Mantap!” untuk menutupnya.",
      "Panel “Perlu tindakan hari ini” di Dasbor kini juga berisi Proposal EPC: pelanggan yang menunggu jawaban (dihitung per pelanggan), proposal yang sudah lebih dari 30 hari tanpa hasil (tandai menang atau ditolak), konsep yang tidak disentuh seminggu, dan catatan tindak lanjut yang masih terbuka.",
      "Setiap baris itu langsung membuka daftar Proposal yang sudah tersaring ke proposal yang dimaksud.",
    ],
  },
  {
    at: "2026-10-02T10:00:32Z",
    title: "Proposal EPC: tampilan seragam dengan halaman lain, tombol navy, dan penanda baris rekan kerja",
    details: [
      "Daftar Proposal EPC kini memakai bentuk yang sama dengan Penjualan, Bank dan daftar lainnya: latar putih, satu panel per pelanggan, dan nama pelanggan di strip berwarna di atas panelnya.",
      "Tombol utama di area Proposal (Proposal baru, Simpan, dll.) kini berwarna navy perusahaan pada tampilan Corporate, sama seperti tombol utama di halaman lain.",
      "Di dalam proposal, baris yang sedang dikerjakan rekan kerja kini diberi garis warna dan nama mereka (mis. “Abel”). Tanda ✎ berarti mereka punya perubahan yang belum disimpan. Penanda hilang begitu mereka pindah baris atau keluar — tidak ada yang tersimpan.",
    ],
  },
  {
    at: "2026-10-02T09:09:44Z",
    title: "Proposal EPC: judul pelanggan diberi warna latar",
    details: [
      "Setiap judul pelanggan di daftar Proposal EPC kini berupa pita berwarna, sehingga batas antar pelanggan langsung terlihat.",
      "Pelanggan dengan satu proposal kini tertulis “1 proposal” (sebelumnya “1 proposals” pada tampilan bahasa Inggris).",
    ],
  },
  {
    at: "2026-10-02T08:48:57Z",
    title: "Daftar Proposal EPC kini dikelompokkan per pelanggan",
    details: [
      "Proposal tidak lagi ditumpuk per status (Konsep / Dikirim). Setiap pelanggan punya judul sendiri, dengan jumlah proposalnya: total, Konsep, Dikirim, Diterima (menang) dan Ditolak — dihitung dari semua proposal pelanggan itu.",
      "Tiap baris kini diawali lokasi/site proyek (mis. “Imigrasi Jayapura”), bukan nama pelanggan yang berulang. Pelanggan dengan banyak proposal menampilkan 3 terbaru; klik “Tampilkan … lagi” untuk sisanya.",
      "Revisi (-REV, -REV2, …) dilipat di bawah versi terbarunya: klik “… versi lain” untuk melihatnya.",
      "Tab Aktif dan Arsip: Aktif berisi konsep, proposal yang dikirim dalam 60 hari terakhir, dan yang masih punya catatan terbuka. Sisanya (lebih lama, diterima atau ditolak) ada di Arsip. Pencarian selalu mencari di keduanya.",
      "Filter baru “Dibuat oleh” untuk melihat proposal satu orang saja. Kotak cari dan filter kini seukuran semua kontrol lain di aplikasi.",
    ],
  },
  {
    at: "2026-10-02T07:54:26Z",
    title: "Ask ICAPROC kembali menjawab soal pembelian dengan data lengkap",
    details: [
      "Ask ICAPROC ternyata selama ini membaca beberapa sumber data yang sudah tidak ada, sehingga pertanyaan seperti “berapa harga beli EPEVER XTRA4210N?” sering dijawab “data tidak tersedia”. Sekarang Ask membaca langsung dari PO, baris PO dan biaya PO.",
      "Jawaban harga kini memakai True Unit Cost yang sama dengan layar lain (termasuk ongkos kirim, bea masuk dan biaya bank; tanpa PPN/PPh), per PO dan rata-ratanya. PO Draft dan PO yang sudah diganti tidak dihitung sebagai pembelian.",
      "Kinerja supplier (jumlah order, total belanja, keterlambatan dari tanggal janji) dihitung ulang dari PO. Bila ada sumber data yang gagal dibaca, Ask kini mengatakannya — bukan menjawab “tidak ada data”.",
      "Ask ICAPROC hanya untuk peran pembelian (buy side), sama seperti di menu. Peran lain tidak bisa lagi membaca harga beli lewat Ask.",
      "Nama customer “P TDelta Marlin Sandang Tekstile” dan “Ibu Diana”, serta 2 nama barang (SOLARMAN LDW-1, ICAL IP1272), dirapikan dari spasi berlebih.",
    ],
  },
  {
    at: "2026-10-02T07:30:00Z",
    title: "Proposal EPC tidak lagi macet (“Page Unresponsive”) saat diedit",
    details: [
      "Sejak 28 September, halaman Proposal bisa macet total saat mulai diedit bila nama customer berakhir dengan spasi atau berisi spasi ganda — misalnya “P TDelta Marlin Sandang Tekstile ”. Mengetik nama dua kata juga memicunya, tepat setelah menekan spasi. Sudah diperbaiki: proposal bisa dibuka dan diedit seperti biasa.",
      "Penyebabnya judul tab browser: aplikasi terus-menerus menulis ulang judul tab yang dirapikan browser, tanpa henti. Perbaikan ini berlaku di semua halaman, bukan hanya Proposal.",
      "Tidak ada data yang hilang atau berubah. Bila halaman masih macet, tutup tab lama lalu buka lagi supaya versi baru termuat.",
    ],
  },
  {
    at: "2026-10-01T03:00:00Z",
    title: "Pengaturan › Perusahaan: alamat, kontak, NPWP dan rekening tiap perusahaan",
    details: [
      "Di Pengaturan › Perusahaan kini ada daftar perusahaan grup (PT Indodaya Surya Lestari, PT Mandala Bersama Sejahtera, dst.). Tiap perusahaan bisa diisi nama resmi, alamat, telepon, email dan NPWP langsung di aplikasi — tidak perlu lagi diubah lewat Supabase. Tombol “+ Tambah perusahaan” untuk menambah yang baru.",
      "Tiap perusahaan juga memilih rekening penerima pembayaran (kolom “Account printed on quotes & invoices”). Rekening itu yang tercetak di Penawaran/Faktur dan Proposal EPC sebagai “Pembayaran ditransfer ke”. Selama belum dipilih, tidak ada rekening yang dicetak — aplikasi tidak menebak rekening.",
      "Penawaran/Faktur, Surat Jalan, Proposal EPC dan Surat Dukungan kini mencetak kop (nama, alamat, telepon, email, NPWP) dari perusahaan penerbit dokumen tersebut. Isian kop di bagian bawah halaman yang sama kini hanya cadangan, dipakai bila data perusahaan masih kosong.",
    ],
  },
  {
    at: "2026-09-30T01:42:15Z",
    title: "Surat Dukungan: jarak baris lebih lega, pernyataan bernomor, merek tidak dobel",
    details: [
      "Baris Nama, Jabatan, Perusahaan, Alamat, Telp. dan Email — baik untuk perusahaan kita maupun perusahaan yang didukung — kini diberi jarak, tidak lagi rapat. Alamat yang panjang tetap terbaca sebagai satu baris isian.",
      "Pernyataan “Melalui surat dukungan ini kami menyatakan bahwa:” kini bernomor 1, 2, 3. Nomornya sebenarnya sudah ada, tapi tersembunyi oleh gaya tampilan aplikasi.",
      "Kolom Tipe tidak lagi menulis merek dua kali (“EPEVER EPEVER XTRA3210N…” menjadi “EPEVER XTRA3210N…”) — berlaku juga untuk surat yang sudah tersimpan.",
    ],
  },
  {
    at: "2026-09-29T22:48:39Z",
    title: "Surat Dukungan memakai alamat, telepon dan email perusahaan penerbitnya",
    details: [
      "Surat Dukungan kini mengambil Alamat, Telp. dan Email dari perusahaan yang menerbitkannya — sebelumnya dari satu pengaturan umum yang kosong, sehingga tertulis “—”.",
      "PT Indodaya Surya Lestari: Ruko Komplek Glodok Plaza Blok A No.11, Jl. Pinangsia Raya, 01, Mangga Besar, Taman Sari, Kota Adm. Jakarta Barat, DKI Jakarta, 11180 · 021-54345799 · salessupport2@icasolar.com.",
      "Baris Email baru muncul di bawah Telp. bila perusahaan punya email. Perusahaan lain yang belum diisi tetap memakai data di Pengaturan › Perusahaan.",
    ],
  },
  {
    at: "2026-09-28T13:18:49Z",
    title: "Harga Jual: laba kotor tiap tier tampil di bawah harganya",
    details: [
      "Di tab Set Pricing, setiap tier (Tier-1 · Net, Tier-2, Tier-3) kini menampilkan persentase laba kotornya tepat di bawah harga, dihitung dari dasar biaya di baris yang sama. Angkanya ikut berubah saat harga diketik.",
      "Abu-abu = aman. Merah dengan ⚠ = tier itu di bawah minimum marginnya sendiri (saat ini Tier-1 13%, Tier-2 14%, Tier-3 15%). Arahkan kursor untuk melihat minimumnya.",
      "Kolom GP kini hanya menjawab satu hal: apakah harga net masuk target profil margin (kuning = di bawah, hijau = di atas, abu-abu = di dalam target). Sebelumnya kolom ini juga merah bila tier mana pun di bawah minimum, dan itu mudah disalahartikan.",
    ],
  },
  {
    at: "2026-09-28T07:14:35Z",
    title: "Dokumen cetak: “Rp” kini di judul kolom",
    details: [
      "Di Penawaran Harga / Faktur, kolom kini berjudul “Harga (Rp)” dan “Jumlah (Rp)”, dan setiap baris cukup angkanya. Di Proposal EPC, kolom “Amount (Rp)”.",
      "Blok total di bawah tabel (Subtotal, PPN, Grand Total, Terbayar, Sisa Tagihan) tetap menulis “Rp”, karena angkanya berdiri sendiri, bukan di dalam kolom.",
      "Surat Jalan dan Surat Dukungan tidak memuat harga, jadi tidak berubah.",
    ],
  },
  {
    at: "2026-09-28T07:02:51Z",
    title: "Corporate kini tampilan bawaan untuk semua orang",
    details: [
      "Semua orang kini memakai tampilan Corporate. Pilihan terang atau gelap masing-masing tetap: yang tadinya memakai Terminal (gelap) kini Corporate Dark, yang tadinya Terminal Light kini Corporate (terang).",
      "Pindahnya hanya sekali. Tombol matahari/bulan di menu ICAPROC tetap bisa mengganti terang/gelap kapan saja, dan Terminal masih tersedia di Pengaturan › Tampilan bagi yang ingin kembali.",
    ],
  },
  {
    at: "2026-09-28T06:31:36Z",
    title: "“Rp” cukup sekali di judul kolom; dokumen cetak memakai huruf IBM Plex",
    details: [
      "Di tabel, mata uang kini ditulis sekali di judul kolom — “Harga (Rp)” — dan setiap baris cukup angkanya saja, rata kanan. Berlaku di Harga Jual, Profitabilitas, Stok, Pusat Barang, Pemasok, Keuangan, Pesanan Penjualan, editor Proposal dan lainnya.",
      "Di HP, tempat judul kolom tidak terlihat, “Rp” tetap tampil di depan angka.",
      "Tabel yang barisnya berbeda mata uang (misalnya Deal Lookup: CNY, USD, IDR) tetap menulis mata uang di setiap baris, karena tidak ada satu satuan untuk dipindah ke judul.",
      "Dokumen cetak (Penawaran Harga, Faktur, Surat Jalan, Proposal EPC, Surat Dukungan) kini memakai huruf IBM Plex Sans, sama dengan tampilan Corporate. Diukur dulu: hurufnya 3–5% lebih ramping dan jarak barisnya dikunci sama, jadi dokumen tidak bertambah halaman.",
    ],
  },
  {
    at: "2026-09-28T06:09:32Z",
    title: "Tampilan Corporate: tulisan kecil lebih besar, warna status lebih tenang",
    details: [
      "Hanya di tampilan Corporate dan Corporate Dark — Terminal tidak berubah.",
      "Tulisan kecil diperbesar: 10px menjadi 11px, dan label huruf kapital 9px menjadi 10,5px. Diukur lebih dulu: lebarnya hanya bertambah sekitar 6%, jadi tetap muat di kotaknya.",
      "Nomor dokumen dan angka kini memakai huruf yang sama dengan teks (IBM Plex Sans, angka rata kolom). Nomor seri tetap memakai huruf mesin tik, karena dibaca per karakter dari label.",
      "Warna status kini punya arti: abu-abu = sekadar tahap (Tervalidasi, Terkirim, Dipesan), kuning = menunggu atau sebagian, hijau = selesai, merah = masalah. Sebelumnya ada sekitar tujuh warna berbeda.",
    ],
  },
  {
    at: "2026-09-28T02:50:17Z",
    title: "Nama halaman dan tulisan tombol kini seragam di semua layar",
    details: [
      "Sekitar 370 tombol di 65 layar masih berbahasa Inggris di tampilan Bahasa Indonesia (misalnya “Cancel” di 9 layar, padahal di 10 layar lain sudah “Batal”). Semuanya kini berbahasa Indonesia.",
      "Satu tindakan, satu kata, di mana pun: Simpan, Batal, Hapus, Tambah, Ubah, Kembali, Tutup, Cetak. “Kosongkan” (mengosongkan isian/filter) kini dibedakan dari “Hapus” (menghapus data) — sebelumnya keduanya sama-sama “Hapus”.",
      "Nama setiap halaman kini sama dengan namanya di menu — di menu, di judul atas layar HP, dan di tab browser. Contoh: halaman bank kini “Keuangan” di mana-mana, bukan “Banks” di tab dan “Keuangan” di menu. Judul tab browser juga ikut bahasa yang dipilih.",
      "Huruf besar-kecil tombol diseragamkan (“Catat pembayaran”, bukan campuran “Record Payment” / “Record payment” di layar yang sama).",
    ],
  },
  {
    at: "2026-09-28T00:57:50Z",
    title: "Pilih tampilan: satu klik langsung berlaku di semua halaman",
    details: [
      "Di Pengaturan › Tampilan, klik sebuah tampilan (misalnya Corporate) sekarang langsung dipakai di perangkat ini, di semua halaman, tanpa perlu Save. Sebelumnya klik itu hanya pratinjau di layar Pengaturan dan hilang begitu pindah halaman.",
      "Untuk menjadikannya tampilan bawaan semua orang, klik **Make company default** di bawah kartunya. Langsung tersimpan, tanpa tombol Save.",
      "Diperbaiki: di tampilan Corporate, tombol Save yang seharusnya abu-abu (tidak ada yang perlu disimpan) tampil biru seperti tombol aktif. Sekarang abu-abu lagi.",
    ],
  },
  {
    at: "2026-09-27T23:35:48Z",
    title: "Tampilan baru: Corporate — biru navy perusahaan, huruf IBM Plex",
    details: [
      "Ada dua tampilan baru, **Corporate** (terang) dan **Corporate Dark** (gelap). Tampilan yang sudah ada — Terminal dan Terminal Light — tidak berubah sama sekali dan tetap jadi bawaan.",
      "Warnanya diambil dari yang sudah dilihat pelanggan: biru navy yang sama dengan Shop dan dokumen cetak kita. Tombol utama jadi navy; hijau tetap berarti lunas / selesai, jadi arti warnanya tidak berubah.",
      "Huruf IBM Plex Sans, angka rata dalam kolom, label kecil huruf besar lebih rapat, sudut kartu sedikit lebih tegas. Semua teks memenuhi standar keterbacaan (kontras minimal 4,5:1).",
      "Cara mencoba: Pengaturan › Tampilan → pilih Corporate → **Use on this device**. Tombol matahari/bulan di menu ICAPROC berpindah antara Corporate dan Corporate Dark. Untuk menjadikannya bawaan semua orang, klik kartunya lalu Save.",
    ],
  },
  {
    at: "2026-09-27T14:36:42Z",
    title: "Penjualan dari Dolibarr kini bisa mengurangi stok ICAPROC",
    details: [
      "Pesanan yang dibuat di Dolibarr sudah tercatat di ICAPROC sejak 17 September, tapi stoknya tidak pernah berkurang — buku stok hanya punya lima transaksi keluar sepanjang umurnya. Akibatnya stok di tangan, nilai stok, dan laba kotor per barang semuanya terlalu tinggi.",
      "Sekarang ada jalur resminya: begitu barang sebuah pesanan Dolibarr **sudah dikirim**, stoknya dikurangi — dari gudang tempat barang itu benar-benar berada, dihargai dengan biaya rata-rata (landed cost), dan tidak mungkin terpotong dua kali.",
      "Stok keluar saat barang DIKIRIM, bukan saat dipesan — aturan yang sama dengan Surat Jalan di ICAPROC. Karena ICAPROC tidak bisa melihat pengiriman di Dolibarr, MIRA yang memeriksa dan memprosesnya.",
      "Kalau stok di ICAPROC kurang dari yang terjual, prosesnya berhenti dan melaporkannya, bukan membuat saldo minus diam-diam.",
    ],
  },
  {
    at: "2026-09-27T14:12:55Z",
    title: "Screen Usage: pencarian (⌘I) kini tercatat dengan benar",
    details: [
      "Setiap buka halaman lewat pencarian sempat tercatat sebagai “ketik alamat sendiri”, karena hasil pencarian membuka tab baru (desktop) atau memuat ulang halaman (HP). Jadi saran “halaman ini sering dicari, tambahkan ke menu” tidak pernah bisa muncul. Sudah diperbaiki; data sebelum perbaikan tidak bisa dikoreksi, jadi baca laporannya mulai sekitar 4 Oktober.",
    ],
  },
  {
    at: "2026-09-27T11:36:08Z",
    title: "PO berstatus Draft tidak lagi dihitung sebagai utang",
    details: [
      "148 PO Draft dari 2023–2025 — tidak satu pun pernah dibayar — ikut dihitung sebagai utang ke supplier, total Rp 4,87 miliar yang sebenarnya tidak terutang ke siapa pun. Sekarang tidak lagi. PO-nya tetap ada; hanya tidak dihitung sebagai tagihan.",
      "Utang yang benar per 27 September: CNY 4.793.274 dan USD 67.065. Tidak ada utang rupiah yang belum dibayar.",
      "Angka “Paid” di baris Ordered / Paid / Outstanding tidak berubah sama sekali.",
    ],
  },
  {
    at: "2026-09-22T00:41:34Z",
    title: "Deal Lookup: sisa yang harus ditransfer, dalam mata uang supplier",
    details: [
      "Kolom Outstanding kini bernama **To transfer** dan menampilkan sisa tagihan dalam mata uang yang memang harus dibayar — misalnya CNY 81.060 — dengan perkiraan rupiahnya pada kurs hari ini di bawahnya. Tidak perlu menghitung manual lagi.",
      "Pembayaran yang dicatat dalam rupiah untuk PO dolar kini ikut dihitung (sebelumnya membuat sisa dalam dolar tidak terlihat sama sekali).",
      "Kelebihan bayar ditampilkan, dan PO dengan kurs yang tidak masuk akal diberi tanda ⚠.",
    ],
  },
  {
    at: "2026-09-22T00:11:50Z",
    title: "Modul baru: Screen Usage — layar mana yang benar-benar dipakai",
    details: [
      "Mencatat setiap layar yang dibuka, oleh siapa, lewat menu atau pencarian, dan berapa klik dalamnya — untuk memutuskan menu mana yang perlu dipangkas. Hanya Owner yang bisa membacanya; buka lewat ⌘I → “usage”.",
      "Tidak menyarankan menghapus apa pun sebelum ada data minimal 7 hari dan 100 kunjungan.",
    ],
  },
  {
    at: "2026-09-21T03:36:19Z",
    title: "Item Editor di HP: deskripsi internal ditampilkan dan bisa disalin",
    details: [
      "Di HP, daftar Item Editor dulu hanya menampilkan model dari supplier. Sekarang deskripsi internal kita tampil di atasnya, dan keduanya punya tombol salin — juga berfungsi di browser dalam aplikasi seperti WhatsApp.",
    ],
  },
  {
    at: "2026-09-21T02:55:27Z",
    title: "Project Engineer bisa mengembalikan proposal SENT ke draft",
    details: [
      "Engineer kini bisa mengubah status proposal EPC yang sudah SENT kembali ke Draft, lalu mengeditnya seperti biasa. Hanya perubahan status itu yang diizinkan — isi proposal yang SENT tetap terkunci, dan menghapusnya tetap hanya untuk Owner.",
    ],
  },
  {
    at: "2026-09-17T01:27:43Z",
    title: "Pesanan dari Dolibarr bisa dicatat di ICAPROC",
    details: [
      "Pesanan yang masih dibuat di Dolibarr kini bisa dicatat ke ICAPROC lewat MIRA, dengan total dihitung oleh fungsi yang sama dengan editor penjualan. Pelanggan tidak pernah dibuat otomatis, dan pesanan yang sama tidak bisa tercatat dua kali.",
    ],
  },
  {
    at: "2026-09-16T22:53:07Z",
    title: "True-up landed cost kini berjalan di server",
    details: [
      "Pembayaran yang melunasi PO dicatat oleh database dan diproses otomatis — tidak lagi bergantung pada seseorang membuka halaman tertentu.",
    ],
  },
  {
    at: "2026-09-16T13:50:40Z",
    title: "Data sisi beli kini hanya terbaca oleh peran yang berhak",
    details: [
      "Identitas supplier dan harga beli dulu terbaca oleh semua akun. Sekarang hanya peran sisi beli (dan Viewer untuk Deal Lookup) yang bisa membacanya; sisi jual tetap mendapat yang dibutuhkannya tanpa melihat harga beli.",
    ],
  },
  {
    at: "2026-09-14T07:20:50Z",
    title: "Celah keamanan ditutup: satu jalur API lama dihapus",
    details: [
      "Sebuah jalur API lama bisa menulis ke data supplier, barang dan penawaran tanpa login sama sekali. Sudah tidak dipakai berbulan-bulan, jadi dihapus.",
    ],
  },
  {
    at: "2026-09-13T09:52:53Z",
    title: "Daftar Products terbuka pada barang yang benar-benar bisa dijual",
    details: [
      "Secara default kini menampilkan barang yang ada stok atau sedang dalam perjalanan, dan sudah punya harga.",
    ],
  },
  {
    at: "2026-09-13T01:01:32Z",
    title: "PO yang sudah lunas otomatis memperbarui landed cost",
    details: [
      "Begitu semua pembayaran PO tercatat, biaya stoknya diperbarui sendiri. Hanya yang janggal (selisih besar, tanpa stok, atau kredit) yang ditahan untuk diperiksa.",
    ],
  },
  {
    at: '2026-09-11T12:00:00Z',
    title: 'Harga Tier-2 dan Tier-3 kini bisa dibaca agen AI lewat API',
    details: [
      'Agen AI melaporkan delapan barang DEYE \u201chanya punya T1, T2/T3 kosong di ICAPROC\u201d. Dia **benar soal databasenya dan salah soal bisnisnya**: kedelapan barang itu punya harga Tier-2 dan Tier-3, terpampang di layar, dipakai menawar setiap hari \u2014 tapi memang tidak tersimpan di tabel mana pun.',
      'Yang tersimpan cuma dua: **harga net (Tier-1)** di `3.0_components.selling_price_idr`, dan **harga yang dipatok manual** di `21.1_item_tier_prices`. Sisanya dihitung dari harga net oleh rantai markup, di browser, saat halamannya dibuka. Jadi `21.1` yang kosong artinya TIDAK ADA HARGA KHUSUS \u2014 bukan tidak ada harga.',
      'Endpoint baru **`GET /api/agent/prices`** menjalankan fungsi yang SAMA dengan yang dipakai layar Selling Prices, di server, lalu mengembalikan seluruh tangga tier per barang \u2014 lengkap dengan penanda `net`, `override`, atau `chain`, supaya harga hasil negosiasi bisa dibedakan dari harga hasil hitungan.',
      'Sengaja TIDAK dibuat view SQL yang menghitung ulang rantainya. Itu berarti satu aturan punya dua implementasi, dan keduanya pasti berbeda begitu ada yang mengubah persentase step atau pembulatan \u2014 diam-diam, di angka yang dikutip ke pelanggan.',
      'Pack skema untuk agen naik ke v6 dengan bagian \u00a73.1 khusus soal ini, dan aturannya juga ikut di setiap panggilan onboarding \u2014 karena pack dibaca sekali di awal sesi, sedangkan aturan ikut di tiap panggilan.',
    ],
  },
  {
    at: '2026-09-11T10:00:00Z',
    title: 'Tombol salin di samping deskripsi barang (Selling Prices)',
    details: [
      'Di daftar Selling Prices, tiap deskripsi barang sekarang punya tombol salin kecil di sebelahnya. Sekali klik, deskripsinya masuk clipboard \u2014 siap ditempel ke WhatsApp atau dokumen.',
      'Konfirmasinya muncul di tombolnya sendiri (berubah jadi centang sebentar), bukan lewat notifikasi melayang. Kalau menyalin sepuluh baris berturut-turut, sepuluh notifikasi cuma jadi tumpukan yang isinya sama; centang di tombol yang baru ditekan justru ada tepat di tempat mata sedang melihat.',
      'Yang disalin adalah DESKRIPSI INTERNAL kita. Model dari supplier yang ada di bawahnya sengaja tidak diberi tombol \u2014 ini layar sisi jual, dan tulisan supplier bukan yang dikirim ke pelanggan.',
      'Di layar besar tombolnya baru muncul saat baris di-hover supaya daftar tetap bersih; di layar sentuh tombolnya selalu terlihat, karena di sana tidak ada hover dan kontrol yang tidak terlihat sama saja dengan tidak ada.',
    ],
  },
  {
    at: '2026-09-11T08:00:00Z',
    title: 'Saran harga sekarang terlihat seperti tombol \u2014 karena memang tombol',
    details: [
      'Angka saran harga sudah bisa diklik sejak dulu, tapi tampilannya cuma teks kuning bergaris putus-putus \u2014 padahal di aplikasi ini garis putus-putus artinya \u201cada keterangan kalau di-hover\u201d, bukan \u201ctekan saya\u201d. Jadi satu-satunya tanda yang berarti \u201cbisa diklik\u201d sudah dipakai untuk hal lain. Sekarang bentuknya pil berbingkai.',
      'Labelnya juga menyebut aksinya: **Set net**. Dan keterangan hover-nya menjelaskan bagian yang paling penting: **Tier-2 dan Tier-3 tidak perlu diketik sama sekali.** Harga net menggerakkan rantai markup, jadi begitu net-nya diisi, Tier-2 dan Tier-3 langsung ikut terhitung. Satu klik mengisi seluruh baris; tinggal Simpan.',
      'Tombol \u201cpinned \u00b7 chain says\u201d di Tier-2/Tier-3 dapat perlakuan sama \u2014 dua angka yang bisa diklik dalam satu baris tidak boleh punya dua bentuk berbeda.',
    ],
  },
  {
    at: '2026-09-11T06:00:00Z',
    title: 'Saran harga kini muncul di barang yang belum berharga; label PO jadi TUC',
    details: [
      'Saran harga (\u2192 sekian \u2013 sekian, sekali klik) dulu hanya muncul kalau barangnya sudah punya harga DAN harga itu di luar band. Padahal untuk di luar band, harus ada harganya dulu \u2014 jadi justru baris yang paling butuh saran, yang belum ada harganya sama sekali, adalah baris yang tidak dapat apa-apa.',
      '`suggestRange` sebenarnya cuma butuh biaya dan margin profile, dua-duanya sudah ada di baris itu. Sekarang saran muncul juga untuk barang yang belum berharga. Barang yang harganya sudah PAS di dalam band tetap tidak diberi saran \u2014 itu bukan celah, itu baris yang sudah benar, dan mengusiknya cuma jadi gangguan.',
      'Label biaya dari PO yang sudah lunas diganti dari **PO** jadi **TUC** \u2014 nama yang dipakai aplikasi ini sejak Product Cost Lookup: Total Unit Cost. Satu angka dengan dua nama bikin pembacanya mulai menebak apakah itu dua angka berbeda.',
    ],
  },
  {
    at: '2026-09-11T04:00:00Z',
    title: 'Selling Prices: kalau belum ada Landed Cost, pakai harga penawaran supplier',
    details: [
      'Urutannya: **Landed Cost dulu** (rata-rata bergerak dari buku stok), lalu biaya dari PO yang sudah selesai, lalu **penawaran supplier** yang dikonversi ke Rupiah. Begitu Landed Cost ada, itu yang dipakai \u2014 selalu, bahkan kalau ada penawaran yang lebih baru dan lebih murah.',
      'Alasannya soal cakupan: dari 1.022 barang aktif, hanya **164** punya landed cost. Kolom margin, audit batas bawah, dan penilaian band kosong untuk 858 sisanya \u2014 di layar yang justru tugasnya menentukan harga jual. Sekarang **483** barang bisa dinilai.',
      '**Harga penawaran BUKAN landed cost yang hati-hati \u2014 itu landed cost yang terlalu optimis.** Penawaran supplier itu EXW/FOB: belum ada ongkos kirim, bea masuk, PIB, biaya bank. Jadi margin yang dihitung atasnya selalu terlihat LEBIH BAIK daripada kenyataannya, dan batas bawah yang \u201clolos\u201d atas dasar itu bisa jebol begitu barang mendarat.',
      'Karena itu setiap baris yang memakai penawaran ditandai **QUOTE** berwarna kuning, tepat di sebelah angkanya \u2014 bukan cuma di keterangan atas, karena orang yang sedang membaca baris sudah berhenti membaca judul. Chip filter sekarang tiga: **Landed cost · Quoted cost · No cost**, jadi \u201cmana saja yang saya nilai pakai penawaran\u201d cukup satu klik.',
      'Judul kolom berubah dari \u201cLanded cost\u201d jadi \u201cCost basis\u201d. Judul yang menyebut salah satu dari dua dasar akan salah di setiap baris penawaran \u2014 dan salahnya ke arah yang menyenangkan, yang justru jenis kesalahan yang paling gampang dipercaya.',
      'Tidak ada mesin biaya baru: `getComponentCost` sudah menangani PO \u2192 penawaran lengkap dengan kurs sejak Project Quote dibangun. Yang ditambahkan cuma buku stok di depannya.',
    ],
  },
  {
    at: '2026-09-10T14:00:00Z',
    title: 'Daftar Produk: ukuran huruf ditata untuk layar ponsel',
    details: [
      'Kotak pencarian jadi 16px di ponsel. Ini bukan soal selera: di bawah 16px, Safari iOS otomatis memperbesar seluruh halaman begitu kolom disentuh, dan tidak mengembalikannya \u2014 jadi setiap kali orang mencari di HP, tampilannya melompat dan harus dicubit balik.',
      'Dropdown \u201cSemua kategori\u201d dan \u201cTerakhir diperbarui\u201d tadinya terpotong jadi \u201cSemua kateg\u2026\u201d karena angka hasil (\u201c117 dari 1012\u201d) memakan lebar barisnya. Di ponsel angka itu sekarang pindah ke ujung baris chip di bawahnya. Label yang terpotong di tengah kata lebih buruk daripada angka yang turun satu baris.',
      'Nama barang di kartu ponsel sekarang boleh dua baris, tidak dipotong. Kolom tabel memang harus memotong \u2014 semua baris berbagi lebar yang sama \u2014 tapi kartu tidak: tingginya mengikuti isinya, dan nama barang justru satu-satunya teks yang benar-benar perlu dibaca.',
      'Ukuran huruf chip, harga tier, dan keterangan stok naik sedikit di ponsel, lalu kembali ke ukuran desktop di layar lebar.',
    ],
  },
  {
    at: '2026-09-10T13:00:00Z',
    title: 'Daftar Produk: menu urutan, mode penawaran teks, dan judul kolom kini berbahasa Indonesia',
    details: [
      'Menu Sort sekarang berbahasa Indonesia \u2014 Terakhir diperbarui, Paling laku (periode), Harga net (Tier-1), Stok tersedia, Nama, Merek, Kategori, Kapasitas, Garansi, Punya datasheet \u2014 lengkap dengan arah \u2191\u2193.',
      'Judul kolom tabel ikut diterjemahkan, karena itu kosakata yang sama. Menu yang menawarkan \u201cNama \u2191\u201d di atas kolom yang tetap tertulis NAME memaksa pembacanya mencocokkan sendiri.',
      'Panah \u2191\u2193 TIDAK diterjemahkan dan tidak boleh: arah itu bukan kata.',
      '\u201cText quote mode\u201d jadi \u201cMode penawaran teks\u201d \u2014 bukan \u201cPenawaran\u201d saja, supaya bedanya dengan dokumen Penawaran Penjualan tetap terjaga.',
      'Baris keterangan di bawah bar filter dulu setengah diterjemahkan (\u201cStock reads Tersedia/Fisik \u2014 e.g. 100/150 means\u2026\u201d). Sekarang satu kalimat, satu bahasa.',
    ],
  },
  {
    at: '2026-09-10T12:00:00Z',
    title: 'Satu ukuran kontrol di semua bar filter',
    details: [
      'Semua kontrol di baris filter \u2014 kotak pencarian, dropdown, tombol menu, tombol mode, chip filter, rentang tanggal \u2014 sekarang setinggi dan seberbingkai sama. Di Daftar Produk maupun Selling Prices.',
      'Aturannya sebenarnya sudah dipatuhi \u2014 dua kali, dengan angka berbeda. Toolbar Produk 36px karena filenya sendiri bilang begitu; chip Selling Prices 26px karena filenya bilang begitu. Masing-masing konsisten di layarnya sendiri, keduanya tidak sama, dan begitu chip dari satu layar dipakai di layar lain, satu baris jadi memuat dua tinggi sekaligus.',
      'Sekarang satu tempat: `constants/controls.ts`. Ada tes yang menolak build kalau ada layar menulis ulang tingginya sendiri \u2014 supaya layar baru tidak mengulang hal yang sama.',
    ],
  },
  {
    at: '2026-09-10T11:00:00Z',
    title: '\u201cNew\u201d di Daftar Produk sekarang menaikkan, bukan menyaring',
    details: [
      'Centang **\u2191 Yang baru di atas** menaikkan produk baru ke bagian atas daftar dan TIDAK menyembunyikan apa pun. Hilangkan centangnya, daftar kembali ke urutan yang dipilih di Sort.',
      'Sebelumnya dia menyaring \u2014 membuang seribu barang untuk menampilkan dua belas. Jadi siapa pun yang sedang menelusuri harus centang, lihat, lalu hapus centang lagi supaya daftarnya balik. Padahal \u201clihat ini duluan\u201d itu permintaan yang berbeda dari \u201ctampilkan ini saja\u201d.',
      'Chip-nya dipisahkan dengan garis dan diberi tanda \u2191, supaya tidak terbaca sebagai filter ketiga. Dua chip yang bentuknya sama tapi efeknya berlawanan terhadap jumlah baris adalah kesalahan yang sama seperti satu warna yang punya dua arti.',
      'Kaitannya juga ikut: panel New arrivals di Dashboard sekarang membuka daftar ini dengan produk baru di atas, katalognya tetap ada di bawahnya.',
    ],
  },
  {
    at: '2026-09-10T09:00:00Z',
    title: 'Daftar Produk: hanya deskripsi kita, filter dua baris, panel baris dirampingkan',
    details: [
      '**Daftar harga di panel baris dihapus.** Tier-1/2/3 sudah tampil di tabel; menampilkannya lagi saat baris dibuka cuma salinan kedua. Panelnya sekarang hanya berisi yang tidak muat di baris: garansi, datasheet, spesifikasi teknis, pesanan pelanggan terakhir, dan pengiriman terakhir. Angka \u201cdipesan pada order\u201d dan tautan Pusat Barang tetap ada \u2014 keduanya cuma ada di sana.',
      '**Hanya deskripsi internal kita.** Baris mono abu-abu di bawah nama barang dulu menampilkan model dari supplier. Itu pola yang benar di layar pembelian dan salah di layar yang dipakai menawarkan ke pelanggan. Kalau deskripsi kita kosong, sekarang ditulis kosong \u2014 bukan diam-diam dipinjamkan tulisan supplier.',
      '**Filter merek dihapus** \u2014 dropdown-nya membeberkan seluruh daftar merek supplier yang kita bawa ke siapa pun yang membukanya. Kolom dan pengurutan merek tetap ada dan tetap terkunci pada peran yang boleh melihatnya. Ketemu sekalian: di tampilan ponsel merek tadinya selalu ditampilkan, padahal di tabel laptop disembunyikan untuk peran yang sama. Sekarang satu aturan untuk keduanya.',
      '**Bar filter jadi dua baris** (pola Selling Prices). Baris pertama cara mencari: pencarian, kategori, urutan, tampilan. Baris kedua isi daftarnya: mode kutipan teks, rentang tanggal, dan tiga centang.',
      '**Priced / In stock / New jadi centang, bukan dropdown.** Di dalam dropdown, setelan bawaan \u201cPriced\u201d tidak kelihatan \u2014 dan setelan bawaan yang tidak kelihatan bikin daftar tersaring terbaca seperti seluruh katalog.',
      '**\u201cNew\u201d = produk baru, bukan stok baru.** Dulu yang dipakai tanggal penerimaan TERAKHIR \u2014 itu restock. Sekarang yang dipakai penerimaan PERTAMA barang itu. Label biru \u201cNew stock\u201d dihapus: dia cuma mengulang angka di kolom sebelahnya, dan label yang mengulang bikin orang belajar mengabaikan dua-duanya. Stok baru sudah terlihat di angka Tersedia.',
      '**Tulisan \u201cnet\u201d dan \u201c+5%\u201d di bawah judul kolom tier dihapus.** Itu aturan yang DISETEL, bukan janji atas baris yang sedang dibaca: harga khusus per barang menggantikan harga tier itu langsung, dan tier di atasnya menghitung dari harga khusus tersebut. Benar untuk kebanyakan baris dan diam-diam salah untuk baris yang sengaja diatur ulang.',
      'Ponsel: satu chip per tier di kedua kerapatan (mode compact dulu hanya menampilkan harga net \u2014 jadi justru tampilan paling ringkas yang tidak bisa menjawab \u201cTier-2 bayar berapa?\u201d, padahal di ponsel itulah pertanyaannya), target sentuh chip 32px, kontrol filter 44px.',
    ],
  },
  {
    at: '2026-09-10T06:00:00Z',
    title: 'Daftar Produk: tiga harga tier tampil langsung, garansi & datasheet pindah ke dalam baris',
    details: [
      'Kolomnya sekarang: Deskripsi | Stok | Incoming | Tier-1 | Tier-2 | Tier-3 | Kategori | Diperbarui.',
      'Dulu ada satu kolom \u201cSell Price\u201d yang menampilkan harga net lalu menulis \u201c3 tiers \u25be\u201d \u2014 artinya jawaban atas \u201cpelanggan Tier-2 bayar berapa?\u201d selalu berjarak satu klik. Sekarang ketiganya kelihatan sekaligus, dan tiap harga tetap bisa diklik untuk disalin atau dimasukkan ke penawaran teks.',
      'Tidak ada yang hilang dalam pertukaran ini: harga net ITU Tier-1 (`lib/tierPricing.ts`), jadi kolom pertama persis angka yang dulu ada di kolom Sell Price. Kolom Tier-2 dan Tier-3 menyebutkan langkah markup-nya (+5%) di bawah judulnya.',
      '**Garansi dan Sheet keluar dari tabel, bukan dari barisnya.** Keduanya ada di panel yang terbuka saat baris diklik \u2014 di sana malah bisa diedit \u2014 dan keduanya masih bisa dipakai mengurutkan lewat menu Sort. Tidak satu pun dari keduanya menjawab pertanyaan yang sedang ditanyakan orang saat menelusuri daftar harga.',
      'Kalau semua tier dinonaktifkan, tabel tetap menampilkan satu kolom \u201cSell price\u201d berisi net. Daftar harga tanpa harga adalah hasil yang lebih buruk daripada susunan tier mana pun.',
      'Yang sudah pernah menyembunyikan \u201cSell Price\u201d di Settings \u203a Lists tetap tersembunyi \u2014 kuncinya dipetakan ke kolom tier yang baru, bukan dibuang. Kunci yang dibuang berarti harga menyala lagi diam-diam buat semua orang di hari rilis.',
      'Ekspor CSV ikut membawa harga tier atas (ditandai `_calc`, karena yang bisa ditulis balik lewat impor hanya harga net).',
    ],
  },
  {
    at: '2026-09-10T04:00:00Z',
    title: 'Panah harga: naik hijau, turun merah',
    details: [
      'Warnanya dikembalikan: harga NAIK sekarang hijau, TURUN merah \u2014 di Product Cost Lookup, Item Cost Forensics, dan ticker tren kategori di Spend Overview.',
      'Sempat dibalik (naik = merah) dengan alasan yang benar: harga material naik itu kabar buruk. Tapi hasilnya justru bikin berhenti sejenak \u2014 pembaca harus menebak dulu warnanya bicara soal APA: arah angkanya, atau penilaian kita atas angka itu.',
      '**Aturannya sekarang: warna menjelaskan PANAHNYA, bukan akibatnya.** Penilaian tetap disampaikan \u2014 lewat kata (\u201crising\u201d/\u201cfalling\u201d di ticker), lewat peringatan, lewat angka margin yang memerah atas alasannya sendiri. Kata bisa membawa penilaian tanpa bikin pembaca menebak. Warna tidak bisa membawa dua arti sekaligus.',
      'Aturan ini sudah dua kali dibalik, dan dua kali itu ditulis ulang di setiap layar \u2014 jadi \u201cbalik lagi\u201d berarti berburu pakai grep dan berharap tidak ada yang terlewat. Sekarang satu tempat (`lib/priceMovement.ts`) dengan tes yang membaca layar-layarnya dan gagal kalau ada yang menulis warnanya sendiri lagi.',
      'Ticker Spend Overview juga dapat deadband 0,5%: rata-rata yang bergerak seperlima persen itu bukan kategori \u201crising\u201d, itu cuma riak angka.',
      'TIDAK ikut berubah: panel dampak biaya di Proposal dan selisih rekonsiliasi stok. Itu bukan laporan pergerakan harga, itu penilaian atas uang sekarang \u2014 dan di baris yang sama ada angka margin yang memerah. Dua warna yang bertentangan dalam satu baris lebih buruk daripada konvensi mana pun.',
    ],
  },
  {
    at: '2026-09-09T13:00:00Z',
    title: 'Design System v9: enam angka yang dulu diam sekarang bersuara',
    details: [
      'Mesinnya tidak berubah hitungannya \u2014 semua angka desain lama tetap sama persis. Yang berubah: mesin sekarang MENGAKUI kalau sebuah angka datang dari default-nya sendiri, bukan dari lokasi proyek.',
      '**Demand factor** \u2014 tabel beban itu daftar yang TERPASANG. Menjumlahkannya berarti menganggap semua MCB tarik penuh di detik yang sama. Perumahan lazimnya 40\u201360%. Kosongkan dan mesin memakai 100% sambil bilang begitu. Surge tidak ikut dikali: arus start pompa itu kejadian fisik, bukan rata-rata.',
      '**Power loss factor (Fs)** \u2014 kalau gambar konsultan menyebut Fs 30%, inverter disizing di beban \u00f7 (1 \u2212 0,30) = \u00d71,4286, bukan \u00d71,25. Selisihnya 14% inverter.',
      '**Headroom inverter** \u2014 di bawah 30% sekarang diperingatkan. Sisa daya itu yang menyerap surge yang tidak terdaftar, derating siang bolong, dan beban tahun depan.',
      '**Tegangan string baterai** \u2014 bank disizing ke KELAS bus (48, 384\u2026) tapi dirangkai di tegangan pack yang sebenarnya, dan setiap pack LiFePO4 itu 6,67% di atas kelasnya. Mesin membandingkannya ke batas port baterai inverter \u2014 kalau spesifikasi `Battery Voltage Range` diisi di Tech Specs. Hari ini baru 1 dari 50 inverter yang mengisinya.',
      '**Jarak kabel** \u2014 6 m per panel itu angka ATAP. Untuk lapangan ground-mount jaraknya bisa 5\u201310\u00d7 lebih jauh; sekarang ada isian meter per string yang terukur, dan default-nya mengaku default.',
      '**Asal angka PSH** \u2014 PSH 3,5 lawan 3,0 menggeser luas array 17%. Sekarang ditanya: diukur, PVsyst, atau perkiraan.',
      'Semuanya datang dari satu proyek nyata (PT Kayan Plantation, 440 kWp hybrid) di mana enam kesalahan sizing tertangkap oleh insinyur senior saat review \u2014 bukan oleh mesin. Polanya sama di keenamnya: mesin punya default yang masuk akal untuk hal yang seharusnya dijawab LOKASI, lalu memakainya diam-diam. Angka yang tidak dipilih siapa pun terbaca persis seperti angka yang dipilih seseorang.',
    ],
  },
  {
    at: '2026-09-06T12:00:00Z',
    title: 'Design System dan Design Mounting kini bisa dipanggil lewat API',
    details: [
      '`/api/agent/design/mounting` dan `/api/agent/design/system` menjalankan MESIN YANG SAMA dengan layar Design Mounting dan Design System \u2014 kalkulator v11 dan v7/v8 \u2014 lalu mencocokkannya ke katalog dengan harga tier pelanggan yang sama. Kalau angkanya berbeda dari layar, salah satunya rusak; tidak ada implementasi kedua untuk disalahkan.',
      'Ini alasan mesinnya TIDAK ditulis ulang di SQL: dua salinan aturan sizing akan menyimpang diam-diam.',
      'Kumpulan kandidatnya adalah katalog yang sudah disaring: barang yang diarsipkan, yang disembunyikan dari dokumen pelanggan, atau yang spesifikasinya belum lengkap tidak bisa masuk ke desain. Modul harus dipilih dari katalog \u2014 tidak bisa dikarang.',
      'Jawabannya membawa peringatan mesin, jumlah baris yang tidak ketemu di katalog, yang belum berharga, dan yang melebihi stok \u2014 plus aturan Voc dan suhu lokasi di balik panjang string. Itu bagian dari jawabannya, bukan hiasan.',
    ],
  },
  {
    at: '2026-09-06T11:00:00Z',
    title: 'Dua endpoint baru: apa yang perlu diperhatikan hari ini',
    details: [
      '`/api/agent/attention` dan `/api/agent/attention/summary` menjawab pertanyaan "apa yang perlu saya perhatikan" sebagai data: faktur jatuh tempo, PO lewat ETA, penawaran yang didiamkan, barang yang dijual di bawah harga pokok, stok yang tidak menutup pesanan berjalan, barang bergerak tanpa harga, dan barang tanpa spesifikasi.',
      'Keduanya HANYA MEMBACA. Sebuah agen bisa berguna sebelum ia boleh menulis apa pun.',
      'Keduanya menjawab SEBAGAI PEMANGGIL, memakai token orang yang meminta \u2014 bukan kunci service-role. Jadi yang terlihat persis sama dengan yang boleh dilihat peran itu di layar. Akun Project Engineer tidak melihat faktur, PO, atau harga pokok.',
      'Setiap jawaban menyertakan `visible_kinds` dan `hidden_kinds`. Ini bukan hiasan: agen harus melaporkan berdasarkan itu, supaya "tidak ada faktur jatuh tempo" tidak pernah tertukar dengan "saya tidak boleh melihat faktur".',
    ],
  },
  {
    at: '2026-09-06T09:00:00Z',
    title: 'Data pembelian ditutup dari akses anonim, dan hak tulis kini dijaga database',
    details: [
      'DITEMUKAN DAN DITUTUP hari ini: dengan kunci anon saja \u2014 tanpa login \u2014 siapa pun bisa MEMBACA 37 pemasok, 226 PO, 651 baris PO lengkap dengan harga beli, dan seluruh 1.005 baris katalog; serta MENGUBAH katalog. Kunci anon ikut terkirim di setiap halaman situs, jadi ini tidak butuh pencurian apa pun. Lima kebijakan lama menyasar peran "public" (yang mencakup anonim), bukan "authenticated". Sudah dihapus dan dibuktikan tertutup: anon kini melihat 0 baris.',
      'Hak tulis sisi pembelian sekarang dijaga di DATABASE, bukan hanya di tampilan React. Sepuluh tabel dulu mengizinkan semua pengguna yang login menulis apa pun. Sekarang: pemasok, penawaran pemasok, PO dan biaya hanya bisa ditulis owner, buy_admin, data_entry, finance. Katalog bisa ditulis semua peran yang memang boleh menyunting (termasuk sell_admin untuk harga). Gudang tetap bisa menandai PO diterima.',
      'Yang bisa DIBACA tidak berubah sama sekali \u2014 tidak ada layar yang kehilangan datanya. Diuji per peran dengan transaksi yang di-rollback: buy_admin dan owner tetap bisa menulis semuanya, sell_admin bisa katalog tapi bukan PO, dan akun Project Engineer ditolak di keempatnya.',
      'Membaca tabel biaya masih terbuka untuk semua yang login. Itu tahap berikutnya \u2014 perlu pemeriksaan satu per satu atas view analitik yang membacanya.',
    ],
  },
  {
    at: '2026-09-06T03:00:00Z',
    title: 'Panjang string dihitung dari suhu lokasi, bukan lagi satu angka pukul rata',
    details: [
      'Voc modul naik saat dingin, dan kasus terburuknya pagi cerah yang dingin. Mesin lama memakai satu faktor 0,95 untuk semua modul; sekarang Voc tiap modul dikoreksi memakai koefisien suhunya sendiri ke suhu terdingin lokasi. Inilah yang sebenarnya diminta IEC 62548 dan NEC 690.7.',
      'Ada kolom baru "Coldest site temperature" di Design system, dan bisa diubah. Bawaannya 18 \u00b0C untuk dataran rendah Indonesia; TURUNKAN untuk lokasi dataran tinggi \u2014 Bandung sekitar 14 \u00b0C, Dieng bisa di bawah nol. Lebih rendah selalu arah yang aman: string jadi lebih pendek.',
      'Faktor 0,95 yang lama setara merancang untuk 3\u20139 \u00b0C, tergantung modulnya \u2014 terlalu berhati-hati untuk sebagian besar Indonesia. Jadi string biasanya jadi LEBIH PANJANG sekarang, artinya lebih banyak panel per string dan per MPPT. Kalau hasilnya melewati batas aturan lama, mesin mengatakannya di layar tinjauan, lengkap dengan tegangan per modul pada suhu itu \u2014 supaya perubahan itu terlihat, bukan ditemukan belakangan.',
      'Modul yang belum punya Temp Coeff. Voc di Tech Specs (3 dari 13, termasuk JINKO JKM575N) tetap dihitung dengan margin lama, dan mesin MENYEBUTKAN bahwa itu yang terjadi serta spec mana yang kurang. Tidak ada angka koefisien yang dikarang sendiri.',
      'Desain yang tersimpan tetap bisa dijelaskan: versi mesin naik dari 7 ke 8, dan aturan lama tetap ada di kode. Sepuluh uji paritas terhadap kalkulator v7 sekarang meminta aturan lama secara eksplisit, jadi keduanya tetap terjaga.',
    ],
  },
  {
    at: '2026-09-06T02:00:00Z',
    title: 'Barang yang diarsipkan benar-benar hilang dari semua pemilih dokumen',
    details: [
      'Mengarsipkan barang di Item Editor kini menghentikannya muncul di Design mounting, Design system, pemilih item EPC Proposal, dan Surat Dukungan. Sebelumnya tidak: kelima layar itu hanya menanyakan Cost Basis \u2014 Hidden, karena semuanya ditulis sebelum kolom arsip ada (3 September). Dua modul yang sudah diarsipkan masih terdaftar sampai hari ini.',
      'Sekarang ada SATU pertanyaan, `isOfferable`: sebuah barang ditawarkan hanya bila ia tidak Hidden DAN tidak diarsipkan. Ada uji yang membaca kode aplikasi sendiri dan menggagalkan build kalau ada layar baru yang menanyakan setengahnya saja.',
      'Daftar merek di Surat Dukungan ikut: sebuah merek hilang begitu SEMUA barangnya hilang \u2014 diarsipkan maupun disembunyikan.',
      'Catatan: bagian "Calculator presets" di Design mounting bukan katalog. Itu database panel bawaan kalkulator v11, dipakai saat barang katalog belum punya dimensi, jadi nama seperti ICA450-72HMG tetap ada di sana meski barang katalognya diarsipkan.',
      'Design system juga kini membaca kategori Switchgear dan Monitoring & Comms yang baru dipisah dari Aksesori, supaya box distribusi dan pengaman DC tetap ketemu saat menyusun bill of materials.',
    ],
  },
  {
    at: '2026-09-05T14:30:00Z',
    title: 'System Designer: bank baterai kini selalu bilangan bulat, dan kimia baterai dibaca dengan benar',
    details: [
      'Jumlah baterai tidak akan pernah lagi keluar sebagai pecahan. Rumus lama membagi tegangan bus dengan tegangan baterai tanpa penjagaan bilangan bulat, sehingga pak 25,6 V pada bus 48 V menghasilkan 1,875 seri \u2014 penawaran untuk 3,75 buah baterai. Sekarang sebuah pak yang tidak membentuk bus secara utuh bukan kandidat sama sekali, dan ditolak dengan pesan, bukan dibulatkan diam-diam.',
      'Tegangan baterai dibaca sebagai KELAS bus. Katalog menulis sebagian baris sebagai 48 V dan sebagian lagi sebagai 51,2 V untuk pak LiFePO4 yang sama; keduanya kini menghasilkan bank 48 V yang sama. Berlaku juga untuk 12,8 V, 25,6 V, dan 409,6 V.',
      'Sistem litium 24 V sekarang bisa dirancang. Sebelumnya inverter litium dibatasi ke bus 48 V atau 384 V lewat daftar tertulis di kode, sehingga lima inverter 24 V di katalog tidak pernah terpakai meskipun ada lima pak LiFePO4 25,6 V untuk melayaninya. Kecocokan sekarang ditanyakan ke KATALOG, bukan ke daftar.',
      'Pemilihan baterai lead-acid diperbaiki. Kode mencocokkan teks "Lead-Acid" persis, sementara katalog menulis "Lead-acid (deep cycle)" \u2014 sehingga desain lead-acid tidak menemukan apa pun lalu jatuh ke baris pertama daftar, yang bisa jadi baterai litium. Bank lalu dihitung pada kedalaman pemakaian yang salah tanpa peringatan apa pun. Pencocokan kini tidak peduli huruf besar-kecil.',
      'Bila kimia yang diminta memang tidak ada di katalog, penawaran tetap jalan: mesin turun ke lead-acid dan MENGATAKANNYA, karena perpindahan itu memotong kedalaman pemakaian dari 0,8 ke 0,5.',
      'Sepuluh uji paritas terhadap kalkulator "Smart Solar BoM v7" tetap lulus \u2014 angka desain yang sudah ada tidak berubah. Belum ada satu pun penawaran tersimpan yang memakai System Designer, jadi tidak ada dokumen lama yang perlu diperbaiki.',
    ],
  },
  {
    at: '2026-09-05T12:00:00Z',
    title: 'Kategori produk punya nama yang bisa dibaca, dan induknya sendiri',
    details: [
      'Setiap kategori kini punya SATU nama di seluruh ICAPROC. Item Editor dulu menampilkan kode mentah (pv_module), Daftar Produk menebak sendiri ("PV Module"), dan tampilan biaya memakai daftar terpisah \u2014 sekarang ketiganya membaca daftar yang sama. "pv_module" menjadi "Solar Panels", "on_grid_inverter" menjadi "On-Grid Inverters". Tidak ada garis bawah lagi di layar mana pun.',
      'Pemilih kategori sekarang dikelompokkan menurut kategori induk \u2014 Inverters, Cables, Switchgears \u2014 sebagai judul di dalam daftar yang sama. Dua tingkat terlihat, kolomnya tetap satu: tidak ada kolom baru di Item Editor maupun Daftar Produk.',
      'Tiga kategori baru. Kabel AC (415 item: NYA, NYAF, NYM, NYY, N2XY, N2XSY, NFA2X dan sejenisnya) keluar dari Non-Stock dan berdiri sendiri; satu kabel H1Z2Z2-K yang tersasar dikembalikan ke Kabel PV. Rak kabel dan cable tray TIDAK ikut pindah \u2014 itu dudukan kabel, bukan kabel.',
      'Aksesori dipecah: Switchgears (27 item \u2014 MCB, MCCB, SPD, fuse, box distribusi) dan Monitoring & Comms (22 item \u2014 logger, WiFi, kWh meter, gateway) kini kategori masing-masing. Keduanya tidak menjawab satu pun pertanyaan datasheet yang sama, jadi keduanya bukan satu kategori.',
      'Di /shop, departemen kini diturunkan dari daftar kategori yang sama, sehingga sebuah departemen tidak bisa muncul di toko kalau Item Editor belum mengenalnya. Kabel AC masuk sebagai keluarga menurut konstruksinya (20 kV, XLPE tanah, berperisai, udara berpilin, NYY/NYM, NYAF/NYA).',
    ],
  },
  {
    at: '2026-09-01T04:00:00Z',
    title: 'The Sales Orders list shows totals before PPN',
    details: [
      'The money column now shows the value before tax, and is renamed "Total (excl. PPN)" \u2014 "Grand Total" means the figure with tax in it, so the old name would have been wrong for the new number. Hover any figure to see both, and the PPN rate applied.',
      'Quoted, Ordered and Delivered above the list follow it, so the column still adds up to the totals printed over it. Sorting by the column sorts on what you can see.',
      'The Payment bar, the paid and outstanding badges, and the invoiced percentage all still use the figure WITH tax, because that is what a customer actually pays. Measuring those against the pre-tax number would show a fully settled order at 111%.',
    ],
  },
  {
    at: '2026-08-31T11:30:00Z',
    title: 'The Item Editor toolbar is the same size as the one on Selling Prices',
    details: [
      'The search box, the six dropdowns and the twelve quick filters were all a size larger than the equivalent controls on Selling Prices. They now match: the search and the filter buttons are pixel-identical to it, and the dropdowns sit 5 pixels shorter than before.',
      'The filter buttons also stop growing on a wide screen \u2014 they used to jump a size at desktop width for no reason, which is what made them look heavy.',
      'Nothing is smaller than the text elsewhere in the app, and nothing moved.',
    ],
  },
  {
    at: '2026-08-31T08:00:00Z',
    title: 'Item Editor: the toolbar, a draggable Item column, and a smaller Fix button',
    details: [
      'The filter row went back to its own line. Putting the search and all six dropdowns together made the search \u2014 the control used most \u2014 the smallest thing on the row, and cut its placeholder off mid-word. The search stays capped, but it now shares its row only with Replace and the result count.',
      'The Item column can be dragged wider or narrower from the divider in its heading, and double-clicking the divider puts it back. Your width is remembered. Merging the description and the model into one column freed a column\u2019s worth of table \u2014 this is how you spend it.',
      '"Fix source" on a quoted Last Price is now just "Fix". The label was wrapping onto two lines in that narrow column, which is what made the button look fat: 72\u00d736 pixels down to 31\u00d721. It does the same thing \u2014 corrects the price on the supplier quote it came from, so the fix applies everywhere that quote is used.',
    ],
  },
  {
    at: '2026-08-31T07:00:00Z',
    title: 'Item Editor and Products now read like Selling Prices',
    details: [
      'The description and the model are one column, stacked \u2014 the description on top in white, because that is what you recognise, and the supplier\u2019s SKU beneath it in small mono, because that is the lookup key. Two columns for one identity made the eye jump sideways to answer the first question anyone asks of a row.',
      'In the Item Editor both halves are still separately editable and separately sortable: the heading sorts by description, and the small "sku" beside it sorts by model. Hiding either one in the column picker still works.',
      'The search box no longer spans the whole width. It is capped, and the category, brand and supplier dropdowns sit on the row beside it instead of below \u2014 the same shape as Selling Prices. On a phone they still wrap underneath.',
      'The quick-filter toggles keep their own row.',
    ],
  },
  {
    at: '2026-08-29T18:15:00Z',
    title: 'Undo on Selling Prices, a Price History tab, and typed prices round like the rest',
    details: [
      'Undo, in both senses. While editing: "Undo" on a row puts it back to its saved value, and "Undo all" beside Save all resets everything. After saving: every entry in an item\u2019s history has its own Undo that puts the price back to what it was \u2014 which is itself recorded as a change, because it is one.',
      'A Price History tab shows every change across all items, newest first, with what it was, what it became, the GP at the time and whether that landed inside target. Filter to just the ones that landed outside, or search by item or by who changed it. The per-item view is still on Set Pricing under "Last set".',
      'A price you type is now rounded to the house step when you leave the box. Tier 2 and Tier 3 were always rounded by the markup chain; the net you typed was not, so a price like 8.000.123 could sit un-rounded under a column of clean numbers.',
      'A tier you have pinned does not follow the net \u2014 that is what pinning means \u2014 but it used to go stale in silence. Now, when you change the net, a pinned tier shows what the chain would say, and one click releases it. "Follow chain" on the row releases all of them at once.',
    ],
  },
  {
    at: '2026-08-29T17:30:00Z',
    title: 'Pricing Tiers is now called Selling Prices',
    details: [
      'The name was right when the page was only the tier ladder. It now opens on Set Pricing, and "selling" is the word that separates these numbers from the landed cost sitting next to them on every row.',
      'Everything is where it was \u2014 only the menu entry, the page title and the header line changed.',
    ],
  },
  {
    at: '2026-08-29T17:00:00Z',
    title: 'Every price change is now on the record',
    details: [
      'Set Pricing has a "Last set" column. Click the date to open that item\u2019s history: what the price was, what it became, the GP it earned, and whether that was inside its target band \u2014 plus who changed it and when. Sortable, so the items nobody has touched in months come to the top.',
      'The GP and the band shown against each past change are the ones that applied AT THE TIME. Landed cost moves and the targets are editable, so working an old margin out from today\u2019s numbers would answer a different question.',
      'The log is written by the database itself, not by this screen, so a price changed from Deal Lookup, from the Floor Audit\u2019s "raise to floor", or by the procurement agent through the API is recorded exactly the same way.',
      'It starts empty and fills from the next change onwards \u2014 there is no way to recover the history of changes made before today.',
    ],
  },
  {
    at: '2026-08-29T16:00:00Z',
    title: 'Set Pricing suggests the price range that lands inside the target, and the GP updates as you type',
    details: [
      'An item priced outside its band now shows the two prices that would put it back inside \u2014 for example Rp 6.750.000 \u2013 Rp 7.199.000 for a 20\u201325% item costing Rp 5.399.776. Click either end to fill it in.',
      'Both ends are clean numbers, rounded to the house step from Settings \u203a Pricing. The low end rounds up and the high end rounds down, on purpose: rounding both up would make the top of the suggestion itself sit above the target, so every price between the two ends now earns inside the band.',
      'The GP column now follows what you type instead of what is saved, and shows what it was beside it. Before this, typing a new price left the old GP on screen \u2014 a confident wrong answer to the exact question you were asking.',
      'Tier 2 and Tier 3 also preview from the new net price as you type.',
    ],
  },
  {
    at: '2026-08-29T15:00:00Z',
    title: 'The Progress board works on a phone',
    details: [
      'Seven columns side by side is about 1.650 pixels wide \u2014 fine on a desk, unusable on a phone, where you saw one card cut off at the edge and had to scroll sideways to find the rest.',
      'On a phone the stages now stack down the screen at full width, and only the stages holding something are drawn. An empty column is worth a placeholder on a board you scan across, and clutter on one you scroll down. On a tablet or a desktop the board is unchanged.',
      'Measured at 390, 768 and 1280 pixels wide: the card now sits fully on screen at phone width instead of ending 1.731 pixels off the right edge.',
    ],
  },
  {
    at: '2026-08-29T14:00:00Z',
    title: 'Set Pricing filters by product category, and only owners and sell-side admins can change a price',
    details: [
      'A product category dropdown \u2014 Batteries, PV Module, UPS and the rest \u2014 each showing how many items it holds, so you can price one category at a time.',
      'The margin column is now called "Margin profile \u00b7 target" and its dropdown says "All margin profiles". It used to say "category", which in ICAPROC has always meant the product category \u2014 two different things wearing one name.',
      'Setting a price is limited to owners and sell-side admins. It always was for reaching the page; now the price boxes themselves are read-only for anyone else, and every save checks the permission rather than trusting the screen.',
    ],
  },
  {
    at: '2026-08-29T13:10:00Z',
    title: 'Every column on Set Pricing sorts',
    details: [
      'Click a heading to sort by it \u2014 item, on hand, landed cost, any tier price, category or GP. Click it again to reverse.',
      'Items with nothing in that column always sink to the bottom, whichever way the arrow points. Sorting by price with the cheapest first would otherwise open with the 902 items that have no price at all, which is ordered but useless.',
      'On hand moved into its own column instead of sitting under the landed cost, so it can be sorted on too.',
      'The list starts in alphabetical order rather than whatever order the database returned, so scrolling to a known item works.',
    ],
  },
  {
    at: '2026-08-29T12:20:00Z',
    title: 'Set Pricing shows each item\u2019s category and target, and the filter bar is one row shorter',
    details: [
      'A new column shows whether an item is Value Capture or Loss Leader, and the margin its category is supposed to earn. It is a dropdown, so an unclassified item can be classified right there \u2014 38 items have no category, and that is the setting the "under target" filter depends on.',
      'A category dropdown sits beside the search box, so you can work through one category at a time.',
      'The filters are one row instead of two. The two groups are separated by a divider rather than a stacked row and an "ONLY" label, because they behave differently: the left group widens the list, the right narrows it.',
      'A filter with nothing behind it is now greyed out instead of looking clickable, and the counts sit quieter beside each label.',
      '"Has landed cost" is gone. It matched exactly the same 156 items as "In stock" \u2014 an item gets a moving-average cost when goods are received, which is the same moment it reaches the shelf \u2014 so it was one chip pretending to be a second question.',
    ],
  },
  {
    at: '2026-08-29T11:15:00Z',
    title: 'Set Pricing: narrow the list to the stock you hold, or the items with a known cost',
    details: [
      'A second row of filters on Set Pricing: In stock, Has landed cost, No landed cost \u2014 each with its own count.',
      'These NARROW what the filters above them found, rather than widening it. "Under target" plus "In stock" means the under-earning items you are actually holding, which is the shorter list worth working through first. The filters in the top row still widen: picking two of them shows both.',
      'Each row also shows how many are on hand under its landed cost, so the answer is visible without switching to Stock.',
    ],
  },
  {
    at: '2026-08-29T10:30:00Z',
    title: 'Setting prices has its own screen, and has left the Item Editor',
    details: [
      'Pricing Mode is gone from the Item Editor. Prices are now set in Catalog \u2192 Pricing Tiers, on a new Set Pricing tab that opens first \u2014 beside the tier ladder and the margin bands that decide what a price should be, instead of bolted onto a grid that already carries brand, specs, suppliers, market intel and stock.',
      'One row per item, one column per tier. The first column is the item\u2019s own net price; the columns after it show what the markup chain works out to, and typing in one pins it. Empty a pinned box and that tier goes back to the chain.',
      'Save one row, or save every change at once.',
      'Five filters, each with a live count, so you can see the size of a problem before opening it: no price, below floor, under target, above target, and unclassified. "Under target" is the one that finds items priced legally but earning less than their category is supposed to \u2014 and those rows offer a "To target" button that fills in the price that would reach the band.',
      'The floors and bands are still data: an admin moves a band on the Tiers or Margin Profiles tab and this screen follows immediately.',
    ],
  },
  {
    at: '2026-08-29T09:05:00Z',
    title: 'Put a deal on the Progress board from Deal Lookup',
    details: [
      'Every purchase order in Deal Lookup now has an "On Progress board" tick, under its status. Deals that already existed \u2014 including every PO raised before the board was built \u2014 can go on it without re-entering anything.',
      'It is also the honest place for the decision: whether a deal is really going to be processed is often settled after the PO was recorded, not while it was being typed.',
    ],
  },
  {
    at: '2026-08-29T08:20:00Z',
    title: 'Purchasing \u2192 Progress: which PO is at which stage, without dragging anything',
    details: [
      'A new Progress tab in Purchasing shows every tracked purchase order as a card in one of seven columns: PI Received, PO Sent, DP Paid, Balance Paid, Docs Checked, Hard Copy Received, PIB & OPS Paid. It replaces the Basecamp board.',
      'Five of the seven columns are worked out from what ICAPROC already holds \u2014 the PI number, the PO date, and the payments themselves. So the card moves the moment you record the payment, and there is nothing to drag and nothing to forget. Only Docs Checked and Hard Copy Received are ticked by hand, because nothing else in the system knows them.',
      'A card that is paid in full without a down payment does not get stuck: a stage that never applied is not a blocker, and the card sits at the furthest point it has actually reached.',
      'Each card offers the next real step \u2014 Log balance, Log PIB / OPS \u2014 which opens Payments with that PO already selected.',
      'When you raise a PO in New Deal there is now a "Track on Progress board" tick, on by default. Quote-only deals stay off the board, so a quote kept for future reference does not clutter it.',
      'The board starts empty. Existing purchase orders are not on it until someone puts them there.',
    ],
  },
  {
    at: '2026-08-28T12:40:00Z',
    title: 'Switching between dark and light is instant, and both choices are visible again',
    details: [
      'Changing the skin used to take a visible moment. The cause: almost every element in ICAPROC is set to animate its colours over 150ms, and changing the skin changes every colour at once \u2014 so the whole screen tried to fade at the same time and the browser could not keep up. Measured on a screen with 4,000 such elements it took 1.7 seconds; on a small screen, 79 milliseconds. The change now happens in one step instead of a fade, and everything else (buttons lighting up under the cursor, and so on) still animates as before.',
      'The two settings at the top of the menu also show BOTH choices again, in a small pill, with the one you are on highlighted \u2014 moon or sun, EN or ID. The single-icon version showed where a tap would take you, which is the only honest reading when there is one icon and the wrong one as soon as there are two. Settings sits on the right.',
    ],
  },
  {
    at: '2026-08-28T11:45:00Z',
    title: 'Appearance, language and settings sit together on the left',
    details: [
      'The three controls at the top of the menu are one group on the left now, instead of spread across the width of the panel. The first one lines up with Dashboard, Suppliers and the rest of the menu below it, so the whole panel reads down one left edge.',
    ],
  },
  {
    at: '2026-08-28T11:00:00Z',
    title: 'The appearance and language row no longer looks half-empty',
    details: [
      'Shrinking those two settings down to one switch each left the row mostly blank \u2014 the two switches hugged the left and the settings cog sat pinned to the far right, with 108px of nothing between them in a 210px row. It read as unfinished, because it was.',
      'The three controls now share the row evenly, so it looks like a deliberate strip of controls rather than a few icons scattered along a line. Each one is also a much bigger thing to tap: about 66px wide instead of 28px, which matters on a phone.',
      'If your account cannot open Settings there is no cog, and the two switches simply take half the row each.',
    ],
  },
  {
    at: '2026-08-28T10:05:00Z',
    title: 'Stock opens on what moved most recently, instead of what is worth most',
    details: [
      'Purchasing \u203a Stock now opens sorted by Last move, newest first \u2014 so goods that have just been received are the first thing on the page, with the green IN date beside them. Value is still one click away on its own column heading.',
      'Items that have never moved sort to the bottom rather than the top.',
      'Worth knowing: "Last move" is the most recent movement in either direction, not the date received. They agree for 151 of the 153 items that have moved, because the ledger holds 189 receipts against only 5 shipments \u2014 but every delivery you ship adds a movement that outranks the receipt, so the two will drift apart as fulfilment picks up. A proper "received" sort is a small separate job when you want it.',
    ],
  },
  {
    at: '2026-08-28T09:20:00Z',
    title: 'Bright/dark and EN/ID are one tap each now, in the menu',
    details: [
      'The top of the wordmark menu used to hold two pickers side by side \u2014 two colour circles and two language buttons \u2014 so changing either meant finding the one that was not lit and pressing it. Each is a single switch now: a sun or moon for the screen, a two-letter code for the language.',
      'Both show where the tap TAKES you, not where you are. On the dark skin you see a sun because tapping gives you the bright one; in English you see ID because tapping gives you Indonesian. Where you already are needs no icon \u2014 the skin is the whole screen and the language is every word around it. Hovering either one spells it out.',
      'The row is 179px wide before and 114px after, measured, so it has room to spare in Indonesian as well as English \u2014 and the switch is two letters in both, which the old pair of buttons never was.',
      'One real bug went with it: the brightness switch was still written to cycle through every skin in order, from back when there were four of them. On a six-skin list that could have walked you onto Dim or Paper \u2014 skins that are deliberately no longer offered anywhere. It flips between the Terminal pair and nothing else now, with tests that say so.',
    ],
  },
  {
    at: '2026-08-28T08:30:00Z',
    title: 'Items opens in your sort order straight away, and slow screens stop settling on stale data',
    details: [
      'The Items list used to draw in its built-in order first and then jump to the order you set in Settings \u203a Lists, because the setting was applied a beat after the first paint. It now opens in your order. Clicking a column still overrides it for that visit, exactly as before.',
      'Items, Pricing, Stock, Profitability and the item scores behind them now DROP a result that arrives after you have already left or reloaded the screen. Before, if two loads were in flight \u2014 you opened a screen, your permissions resolved, it loaded again \u2014 whichever answer came back last won, even if it was the older one. It was rare and it was silent, which is the bad combination.',
      'The spinner also stops being raised by the load itself, so a refresh you triggered shows one and a background reload does not flash it at you.',
    ],
  },
  {
    at: '2026-08-28T07:35:00Z',
    title: 'Groundwork: eight database indexes, for later rather than for today',
    details: [
      'Said plainly \u2014 you will not feel these. Opening an EPC proposal was already reading its lines in about a third of a millisecond, and it is now about a fifth. That is not the point of them.',
      'The point is that the database was reading EVERY proposal line in the system to find the ones belonging to the proposal you opened, and it did that on every open, every automatic refresh and every save. That costs whatever the whole table costs, so it grows with the table; looking it up by index barely does. The work per read is down from 30 pages to 8 today, and that gap widens as the file grows.',
      'Three of the eight are a different matter: the columns that link a delivery order or an invoice back to the order line it came from had never been indexed, so deleting an order line made the database read those tables end to end. They are tiny today. They will not stay tiny.',
    ],
  },
  {
    at: '2026-08-28T07:10:00Z',
    title: 'The row-limit fix is now the only way the app reads a long table',
    details: [
      'Nothing on screen changes today. This removes a trap: ten different screens each carried their own copy of the code that reads a table longer than the database will return in one go, and every copy had the same flaw \u2014 it decided it had reached the end of the table whenever the database handed back fewer rows than it asked for. That is only true while the row limit is exactly 1,000. Lower it and Items, Products, Pricing, Stock, Profitability, Spotlight search, the serial register and the landed-cost report would all have started quietly showing partial data.',
      'They all use the one shared, tested reader now, which counts what actually came back. The limit setting can be changed to anything without any screen silently under-reporting.',
      'Item scores also stop drifting: the 90/180/360-day sales windows are now anchored to the moment the data was read, instead of being re-measured against the clock every time the screen redrew.',
    ],
  },
  {
    at: '2026-08-28T06:20:00Z',
    title: 'Two people can now edit the same sales order without losing each other\u2019s work',
    details: [
      'Until now, two browsers open on the same quotation or order was last-one-wins on any line you both touched \u2014 and because a draft saves itself a couple of seconds after you stop typing, you could lose a colleague\u2019s price without either of you doing anything wrong. The sales editor now works the way the EPC proposal editor already did.',
      'A save writes only the lines YOU changed. Anything you did not touch is left exactly as your colleague left it, instead of being written back to the value it had when you opened the page.',
      'Their changes come to you on their own \u2014 every 15 seconds, whenever you come back to the tab, and the moment they save. A short note says so: \u21bb Merged Budi\u2019s changes. If you both edited the same line, it counts them and tells you, and the line you are looking at stays yours.',
      'Their avatar now sits in the top bar while they have the document open, with an amber dot while they are holding unsaved edits \u2014 so you can see the overlap coming instead of finding out afterwards.',
      'A tab left open on an old version can no longer drag the document backwards. If someone confirms the order while you sit on the quotation, your next save keeps it confirmed, and pressing a status button that is no longer the right one tells you what happened instead of doing it.',
    ],
  },
  {
    at: '2026-08-28T03:40:00Z',
    title: 'EPC proposal totals were quietly short — a row limit had been crossed',
    details: [
      'The database returns at most 1,000 rows per request. Your EPC proposal lines passed that on 28 August — there are 1,040 — and any screen that asked for all of them was being handed the first 1,000 with no error and nothing on screen to say so.',
      'That means the totals on the EPC Proposals list have been understating some proposals, and the AI advisor was totalling the same short list. Both read every line now.',
      'The same limit was clipping the brand suggestions in the proposal editor and the directory, the description library, and the cost history behind price suggestions. All fixed.',
      'Your item catalogue is at 993 of the same 1,000, so it was days away from the same problem. The screens that read it in pages already were fine; the fix is written once now, and it counts what the database actually returned rather than assuming, so lowering the limit can never silently truncate anything again.',
    ],
  },
  {
    at: '2026-08-28T02:30:00Z',
    title: 'Saving a sales order no longer breaks its delivery and invoice links',
    details: [
      'Every save of a sales quote or order used to delete all of its lines and write them back as new ones. The lines looked identical, but each one came back with a new identity — so any delivery order or invoice raised from that order quietly lost its link back to the line it came from. It happened on every save, including the automatic one that runs a couple of seconds after you stop typing.',
      'Lines are now updated in place and keep their identity. Removing a line still removes it, but only that line, and only after the rest have been written — so an order is never briefly empty, and a failed save can no longer delete anything.',
      'It also makes two browsers much safer. Before, whichever tab saved last replaced the whole list and erased the other tab\u2019s work. Now a tab only writes the lines it actually changed and never touches a line a colleague added while it was open. Two people editing the same line at the same moment is still last-one-wins — the full merge that EPC proposals have is a separate piece of work.',
    ],
  },
  {
    at: '2026-08-28T00:20:00Z',
    title: 'Terminal Dark is graphite now, not near-black',
    details: [
      'The dark skin sat on a true near-black page, which smears and bands on the cheaper monitors around the office. It now uses the same graphite the old Dim skin used — that skin was built for exactly this problem in August, so there was no reason to invent a second answer to it.',
      'Everything else about Terminal is untouched: the same Inter typeface with monospaced figures so columns line up, the same market green and red, the same hairline panel edges. Only the surfaces moved.',
      'The small grey text did NOT get harder to read, which is what usually happens when a dark background is lightened. The three working greys were lifted to hold exactly the contrast they had before — a plain copy of Dim would have dropped body text from 7.5:1 to 5.9:1 and the smallest print from 2.4:1 to 1.9:1. The red used for overdue and negative figures was lifted too, so it stays legible on a highlighted row.',
      'If you prefer the old near-black, nothing is lost — but it is not on the skin list; say the word and it comes back as its own choice.',
    ],
  },
  {
    at: '2026-08-27T23:25:00Z',
    title: 'Settings › Appearance now offers the two Terminal skins only',
    details: [
      'Dark, Dim, Light and Paper are no longer offered as the company default — the choice is Terminal or Terminal Light, the same two the ICAPROC menu offers, so both places finally agree.',
      'Nothing was deleted. The four older skins still exist and still render; a browser already on one keeps it until its person changes it, and if your company default is still one of them it is shown here so you can see what you are on.',
      'Both Terminal skins use Inter with monospaced figures, which is what makes columns of numbers line up under each other.',
    ],
  },
  {
    at: '2026-08-27T23:10:00Z',
    title: 'Header: the online-users pill and the header buttons now match',
    details: [
      'The green “who is online” pill and the button beside it were built differently — one a filled box with no outline at 11px, the other an outlined box with no fill at 10px — so they read as two different kinds of thing sitting together. Both are the same height, the same text size and the same box now, and they share one centre line.',
    ],
  },
  {
    at: '2026-08-27T21:15:00Z',
    title: 'Deal Lookup was hiding 207 of your 287 deals',
    details: [
      'The list stopped at the 80 most recent deals and said nothing about it. Everything older was invisible unless you searched for it by number — including eleven purchase orders that are Confirmed and still waiting on goods. All 287 deals are reachable now: each section shows its first 25 and a button that says exactly how many more it is holding back.',
      'The counts were wrong for the same reason. The chip at the top counted every deal and said “Active (173)”, while the heading directly beneath it counted only what survived the cut and said “In process 39”. Both numbers are the real ones now.',
      'A Draft purchase order is no longer counted as running money. 148 of your 222 POs are Drafts — never sent to a supplier, no goods coming — and every one is more than 90 days old, 125 of them more than a year. They were sitting in “In process”, the section whose job is showing what is actually moving. They have their own section now, and the “Ordered” tile counts the 25 POs that genuinely are.',
    ],
  },
  {
    at: '2026-08-27T19:45:00Z',
    title: 'Filter bars: every box and button is the same height now',
    details: [
      'The Products filter bar had five different control heights sitting side by side — the search box and the three dropdowns were 44 pixels tall, while Show, View, the date button, Text quote mode and Clear were 30½, 30, 26½ and 24½. The boxes had a set height; the buttons were only ever as tall as their text plus padding, and no two had been given the same padding.',
      'They are all one height now: 36 pixels on a laptop, which also gives the row 8 pixels back, and 44 on a phone so nothing gets harder to tap.',
      'The date button is shared, so Sales, Invoices, Delivery, After Sales, Support Letters, Banks and Deal Lookup line up better too.',
    ],
  },
  {
    at: '2026-08-27T18:40:00Z',
    title: 'EPC proposals: the section name was invisible on a phone',
    details: [
      'On a phone the section header had no room for the section title, so the field shrank to nothing — the pencil ended up sitting on top of the lead-time dropdown and the name could be neither read nor tapped. The header now wraps: the name and its lead time on the first line, the subtotal, share and Rp/Wp underneath.',
      'That row was also 43 pixels wider than the screen, which is what dragged the whole page sideways and pushed Save, Export and the Qty column off the right edge. Nothing runs over now.',
      'On a tablet or a laptop the header is unchanged — still one line, with the title taking whatever room is spare.',
    ],
  },
  {
    at: '2026-08-27T17:30:00Z',
    title: 'Products: “Just arrived” is now “New”, and the filter bar fits on one line',
    details: [
      '“Just arrived” is called “New” — the same word the tag on the row already uses, so the filter and the thing it finds finally match. It still means what it meant: a goods receipt inside the window set in Settings › Defaults, shared with the dashboard’s New arrivals panel. Hover it for the days.',
      'The row had thirteen controls competing for one line and needed 1,724 pixels to hold them. A 1536 laptop gives it 1,488 and a 1366 gives 1,318, so it wrapped onto a second row on every machine except a 1920 monitor.',
      'Priced, In stock / incoming and New now sit under one Show button, and the button says which of them are on rather than just counting them — a list narrowed by a default nobody can see is a list pretending to be the whole catalogue.',
      'Compact / Card and the column picker sit under one View button, and the “91 of 990” count moved inside the search box where it belongs. Eight controls instead of thirteen, 1,268 pixels instead of 1,724 — one clean line from a 1366 laptop upwards, and one row shorter on a phone.',
      'In Indonesian the words are longer and the row needs 1,349 pixels, so a 1366 screen still wraps; 1440 and up is one line.',
    ],
  },
  {
    at: '2026-08-27T16:05:00Z',
    title: 'Item Editor: the Margin Tier column heading was the wrong size',
    details: [
      'The Margin Tier heading rendered large and bright while every heading beside it — Brand, Category, Unit, Capacity — is small grey capitals. It was missing the styling the rest of the row carries, so it read as a title sitting inside the table rather than as another column. It now matches its neighbours.',
    ],
  },
  {
    at: '2026-08-27T14:20:00Z',
    title: 'Audit which items are priced outside their margin tier',
    details: [
      'The Item Editor has an Off Target button beside Low Margin. It shows every item whose real margin — selling price against TUC — sits outside the band its own tier sets, with the count on the button. Sort by margin to work down the worst first.',
      'It is a different question from Low Margin, which measures every item against one percentage you type. Off Target measures each item against what THAT item is supposed to earn: 18% passes a Low Margin check at 15%, is comfortably on target for a Loss Leader, and is well short for Value Capture. Only the tier knows which.',
      'Items with no tier, no selling price, or no settled purchase order to cost against are deliberately left out of the audit — none of those is evidence of a pricing fault, and the Unclassified filter already shows the first.',
      'The cost basis is TUC, the same figure the GM column beside it shows: settled purchase orders only, each line carrying its share of freight, duty and bank fees, taxes excluded.',
    ],
  },
  {
    at: '2026-08-27T12:40:00Z',
    title: 'Margin tiers — every item now says what margin it is supposed to earn',
    details: [
      'Items are classified into pricing profiles: Loss Leader (commodity, wins the deal, 10–15%) and Value Capture (technical, funds the margin and pays for after-sales, 20–25%). 297 items are classified on day one — solar panels, batteries, cables and mounting as Loss Leader; all four inverter types and charge controllers as Value Capture.',
      'The Item Editor has a Margin Tier column with a coloured tag, and you can filter the list by tier. Change an item’s tier in the row itself, or select a batch and set them all at once from the bulk bar — the same way brand and category already work, so it saves with the normal Save and shows the normal before/after.',
      'The remaining 693 items show as Unclassified rather than being quietly counted as one tier or the other. Filter to them in the Item Editor to work through the pile — 603 of them are non-stock, so the real gap is smaller than it looks.',
      'Pricing has a new Margin Profiles tab where the target percentages live. Change 10–15 to something else and every screen follows immediately — the numbers are not written into the app anywhere. You can add a profile too, for a middle "Standard" tier later.',
      'Where an item’s margin falls outside its own tier’s target, the Item Editor now says so beside the GM figure — a note, not a block. This matters because the colour on that figure uses fixed thresholds: 18% looks fine on any item, but it is comfortably on target for a Loss Leader and well short for Value Capture, and only the tier knows which.',
    ],
  },
  {
    at: '2026-08-27T09:30:00Z',
    title: 'Follow-up notes can be edited — and the panel’s small print is readable in the dark skin',
    details: [
      'A note can be rewritten in place: press Edit under it, fix the wording, Save. Handy for a typo in a line that is showing on the proposals list — better than clearing it and retyping, which would lose the date the point was first raised.',
      'An edit says so. The note shows “edited” with the time, and the original date it was raised never moves. A panel whose job is to keep a time log cannot let lines change quietly. Opening a note and saving it untouched is not treated as an edit.',
      'Escape cancels, Ctrl/Cmd+Enter saves — the same keys as the box you post with.',
      'The small print in that panel was nearly invisible on the dark skin, which is what prompted this: the “for example…” prompt in the writing box measured 1.4:1 against its background where 4.5:1 is the readable threshold, and the who-and-when line under each note measured 2.4:1. They are now 4.1:1 and 7.4:1. The who-and-when line is the time log itself, so it had to be legible rather than decorative.',
    ],
  },
  {
    at: '2026-08-27T07:15:00Z',
    title: 'Follow-up notes moved to the top of the proposal',
    details: [
      'The notes panel was near the bottom, under the totals and the energy figures — so answering “what is this one waiting on?” meant scrolling the whole proposal past every item group first. It is now the first thing on the page, above the proposal’s own fields.',
      'To keep it from pushing the proposal down, settled notes fold away: you see what is still open, and “Show 3 settled notes” brings the history back when you want it. A note you tick off stays on screen, struck through, for the rest of that sitting — a tick should read as settled, not as deleted — and folds away with the others next time you open the page.',
    ],
  },
  {
    at: '2026-08-27T04:10:00Z',
    title: 'EPC proposals can now carry follow-up notes, and the list shows what each one is waiting on',
    details: [
      'Open a proposal and there is a Follow-up notes panel: write a line like “Awaiting answer from the customer on the revised scope” and it appears on the EPC Proposals list, in amber, on that proposal’s row — so the list finally says what each job is waiting on instead of only what it is worth.',
      'It works as a thread rather than a single box. Every line keeps who wrote it and when, and you tick lines off one at a time as they get settled. A ticked line does not disappear — it stays in the thread, greyed, with both dates, so you can read back “chased them on the 21st, they answered on the 26th”. Ticked by mistake? Tick it again to put it back.',
      'On the list, the row shows the newest line still open, in the place the project description used to sit — no row got taller. Once every line on a proposal is ticked off, the row goes quiet and the description comes back. Card view still shows the description as before.',
      'A filter appears beside the project types once anything is noted, so you can pull up just the proposals waiting on somebody.',
      'Notes work on a proposal that has already been SENT. Everything else on a sent proposal is locked, which is right — the customer has that document — but “awaiting answer” is exactly the note a sent proposal needs. These notes are internal and are never printed on anything a customer sees.',
    ],
  },
  {
    at: '2026-08-26T06:30:00Z',
    title: 'The arrow on every dropdown now sits properly inside its box',
    details: [
      'The little arrow on the right of a dropdown was almost touching the border — measured at under 5 pixels of clearance, against the 12 pixels the text gets on the other side. It now sits 12.7 pixels in, so both edges of the box read the same.',
      'It could not be fixed by padding: the browser draws that arrow itself and pins it a fixed distance from the edge no matter what the page asks for (checked at four different paddings — the arrow did not move once). So the app draws the arrow now instead of the browser, which is also why it finally looks the same on an iPhone as it does on a desktop.',
      'Done in one place, so it applies to every dropdown on every screen — all 141 of them — and to any screen added later. It also follows the colour scheme, so it stays readable on the light skins.',
      'Two stragglers came along: the three dropdowns on the competitor-price form had no arrow at all and read as plain text boxes, and the form builder was drawing its own with a different symbol. Both use the same arrow as everything else now.',
      'Left alone on purpose: the status pill on an EPC proposal and the currency box on a New Deal line, which both deliberately have no arrow because the space is too tight for one.',
    ],
  },
  {
    at: '2026-08-26T04:05:00Z',
    title: 'Colour and language now sit at the top of the menu, on one line',
    details: [
      'Changing the colour or the language meant opening the menu and scrolling to the very bottom of it, past every module — on a phone that is the whole list. Both switches are now the first thing in the menu, before the modules.',
      'They are also one line instead of four. Between them they are two coloured circles and two two-letter buttons; what was taking up the room was the two headings above them, and a filled circle and “EN / ID” already say what they are. The headings are still there for screen readers, they just no longer cost a row. The block went from 110 pixels tall to 36.',
      'The link through to the other colour schemes is now the small gear at the end of the row. As words it read “Lainnya →” in Indonesian, which was 5 pixels too wide for the menu — and the menu clips rather than scrolls, so it would have been cut off. The gear is the same width in either language.',
    ],
  },
  {
    at: '2026-08-26T02:20:00Z',
    title: 'The EN / ID switch now actually switches the app',
    details: [
      'Pressing EN or ID lit up the button and changed nothing else — the page stayed in whichever language it had loaded in, so the switch looked broken and the app could sit there highlighting EN while every word on screen was Indonesian. That is exactly what it was doing in the owner’s screenshot.',
      'The cause: the language choice was being kept separately by each part of the screen that needed it. The switch kept its own copy, and so did every panel. Pressing the switch updated the switch’s copy and nobody else’s, so only a full page reload — where everything starts fresh and re-reads the saved choice — appeared to work.',
      'There is one copy now, and everything watches it. Verified in a browser against six panels at once (Needs you today, Position, Stock alerts, Month in motion, Latest activity, Quick Actions): before the fix, pressing ID moved the button and left all six in English; after it, all six turn together, both directions, and the choice still survives a reload.',
      'The choice remains personal to the browser you are on, and still falls back to the company default in Settings › Defaults for anyone who has never picked one.',
    ],
  },
  {
    at: '2026-08-25T13:10:00Z',
    title: 'Document statuses read in Indonesian, on every list that shows one',
    details: [
      'A status badge is the same handful of words repeated across Sales, Invoices, Delivery, Deal Lookup, Purchasing, the customer and supplier profiles, After Sales, EPC Proposals and the dashboard’s activity feed — so translating them once turns a piece of every list screen at the same time. Konsep, Tervalidasi, Dikirim, Diterima, Dipesan, Ditagih, Disiapkan, Terkirim, Dibatalkan, Ditolak on the sell side; Dikonfirmasi, Diganti, Diterima Sebagian, Diterima Penuh on the buy side.',
      'The status is translated only where it is SHOWN. What is stored in the database, compared against, or written back stays English exactly as before — so nothing about filtering, sorting or saving changes, in either language.',
      'Two of them were deliberately shortened. “Confirmed Order” reads properly as “Pesanan Dikonfirmasi”, but that is 135 pixels in a badge column English sizes at 112, and “Preparing Items” the same. They are “Dipesan” and “Disiapkan” — the words the badge has room for. The widest badge now grows by 4 pixels going into Indonesian instead of 31.',
      'The build now fails if a new status is added to the sell-side ladder or the purchase-order ladder without an Indonesian word for it.',
      'Not yet turned: the proforma-invoice statuses, which share a word with a button elsewhere and need a decision rather than a translation.',
    ],
  },
  {
    at: '2026-08-25T11:40:00Z',
    title: 'The Dashboard reads in Indonesian — every panel, down to the sentences with numbers in them',
    details: [
      'Everything on the dashboard turns with the language now: the four position tiles (Kas, Sisa piutang, Sisa utang, CCC · masa perputaran), Perlu tindakan hari ini and every line in it, Barang baru masuk, Segera tiba, Peringatan stok, Pergerakan bulan ini, Langkah terbaik berikutnya, Aktivitas terbaru, the leaderboards and the Sesuaikan panel.',
      'The hard part was the sentences that carry numbers. “3 POs are past due with nothing received, the oldest raised 214 days ago” was being assembled in English word order, with the “s” glued on by a rule that only English has. Those sentences are now written out whole, with the numbers dropped into place — so the Indonesian says it the way Indonesian says it, instead of reading like an English sentence with the words swapped.',
      'The month name under Paid This Month and the date beside the wordmark follow the language too. They were pinned to English, which left “August” sitting under a translated tile.',
      'Two words were quietly wrong before this and are now fixed: the activity feed labelled a supplier payment “Paid”, which the phrase book translates as “Lunas” — settled — when it meant money going out. It says “Paid out” / “Dibayar” now, matching the row in Month in motion that counts the same money.',
      'One measured layout change: the activity feed’s left-hand badge column was 72 pixels, sized for English, where the widest word is RECEIVED at 60. PENAWARAN is 77 and has nowhere to break, so it ran over the description beside it. The column is 88 pixels now.',
    ],
  },
  {
    at: '2026-08-25T09:20:00Z',
    title: 'Bahasa Indonesia now turns the menus too, not just the explanations',
    details: [
      'Until today, switching to Indonesian translated everything that EXPLAINS the app — the one-liners under menu entries, the page subtitles, the hints in Settings — while every menu name itself stayed in English. Choosing Indonesian now turns the navigation: Dasbor, Editor Barang, Transaksi Baru, Pembayaran, Telusur Transaksi, Pemasok, Stok, Terima Barang, Biaya Sampai Gudang, Pelanggan, Faktur, Pengiriman, Nomor Seri, Purna Jual, Keuangan, Belanja & Kas, Pengaturan.',
      'It is the whole navigation, not one menu: the group headers, the dropdowns on a wide screen, the bottom bar on a phone, the More sheet, and the page results in Spotlight. The dashboard’s panel names and its Quick Actions turn with it, and so do the ten role names and the description of what each role may do.',
      'Codes stay English in both languages — PO, PI, GRN, DO, SO, SQ, INV, RCPT, SKU, kWp, PPN, EPC, FOB, CIF. These are printed on the documents suppliers and customers hold and said aloud unchanged in an Indonesian sentence; translating one would give a single document two names, which is the fault the old English-only menu rule was really aimed at.',
      'Spotlight still answers to the English. Type “Deal Lookup” with the app in Indonesian and it finds Telusur Transaksi, so nobody has to relearn a search they already know.',
      'Six older translations still carried an English menu name inside them — “Kembali ke Stock”, “Buka Item Hub”, “Serial Numbers · Daftar unit” — because those names were deliberately left in English before. They read as one language now.',
      'One measured layout change came with it: the wide-screen menu bar shows the open module’s name beside its group, and clipped it at 120 pixels. No English name has ever reached that — the longest is 105 — but “Biaya Sampai Gudang” is 145, so it would have arrived truncated. The cap is 150 now, which costs at most 25 pixels of the bar and only on the one screen with a name that long.',
      'A new check in the test suite fails the build if a screen is ever added with a menu entry, a dashboard panel or a role that has no Indonesian name — unless it is written down as a code that stays English on purpose. “I forgot” and “this stays English deliberately” look identical on screen; now they do not look identical to the build.',
    ],
  },
  {
    at: '2026-08-24T09:40:00Z',
    title: 'The \u22ef menu opens beside its row again, and the Curr field stops shouting',
    details: [
      'The row menu was opening well below the row you clicked \u2014 far enough that it looked like it belonged to a different item. The table sits inside a card with a blurred background, and a blurred background quietly changes what \u201cfixed to the screen\u201d means for anything inside it: the menu was being positioned against the card instead of the window, so it fell by exactly the card\u2019s own distance down the page. Measured at 301 pixels out. It now draws outside the card, where it lands where it should.',
      'It also flips above the button when the row is near the bottom of the screen, so the last rows in a long list no longer open a menu that runs off the edge.',
      'On New Deal, the Curr box wrote its \u201cCurr\u201d prompt in white while Supplier description, Qty and Price wrote theirs in grey. A dropdown has no real placeholder \u2014 the word is an ordinary option, so it took the box\u2019s own text colour. Empty now reads the same grey as its neighbours, and turns white the moment you pick a currency, like every other filled field.',
    ],
  },
  {
    at: '2026-08-24T08:30:00Z',
    title: 'Item Editor: the action column gives back 148 pixels of every row',
    details: [
      'Each row carried seven icon buttons \u2014 252 pixels of width, 288 on items with a datasheet \u2014 and the number changed from row to row depending on whether the item takes specs or has a file, so the column was ragged as well as wide.',
      'Two of the seven actually tell you something at a glance: the specs button is amber when a spec the calculator needs is missing and green when it is ready, and the pencil turns amber when the row has unsaved changes. Those stay in the row. Stock, Inspect, Item hub, Copy row and Delete now sit behind a \u22ef button \u2014 104 pixels, and the same 104 on every row.',
      'The five moved actions gained something in the move: names. A cube, a magnifier, an arrow, a clipboard and a bin could only be told apart by hovering each one; the menu says \u201cStock \u00b7 physical, reserved, live\u201d, \u201cInspect \u00b7 quotes, POs, market intel\u201d, \u201cItem hub \u00b7 buy, sell, stock, specs\u201d and so on. A datasheet link appears there too when the item has one.',
      'Deleting still asks first, and still asks inside the row itself rather than in the menu \u2014 the question belongs next to the thing it would delete.',
      'The quick peek is still there: rest on the \u22ef button for a moment and you get the same card as before \u2014 landed cost, last quote, where the item is used, competitor prices. It used to hang off the magnifying glass, and it moved with the job rather than being lost with the button.',
    ],
  },
  {
    at: '2026-08-24T07:05:00Z',
    title: 'Fixed the cause: New Deal \u2192 Quote + PO was doubling the PO total',
    details: [
      'The owner\u2019s hunch was right \u2014 it was the Quote + PO save. The second tally was not in the form, though: the database keeps the PO total in step with its line items, and it preserves whatever the total is ABOVE those lines, because that gap is the freight a supplier bills on top of the goods.',
      'The save wrote the PO with its total already filled in, before its line items existed. With no lines to compare against, the database read the WHOLE total as freight \u2014 and then added the goods on top of it. The PO came out at exactly twice its own items. One line or eight, same result.',
      'It now saves the line items first and the total last, which is all the calculation ever needed. Verified against the live database, before and after: a PO stated at 809.730 with one line of 809.730 used to store 1.619.460 and now stores 809.730 \u2014 and freight still works, a PO of 45.371 goods plus 1.065 freight stays 46.436, and still keeps that 1.065 when a line is edited later.',
      'This only ever affected purchase orders raised through New Deal, which is why 207 of 222 POs were unaffected. The three that were wrong have already been corrected, and the deal card now flags any total that disagrees with its own lines.',
    ],
  },
  {
    at: '2026-08-24T05:45:00Z',
    title: 'Three PO totals corrected \u2014 PO-149 now shows what was really paid',
    details: [
      'PO-149-MBS-08-2026 is settled, not half-owed: its total was IDR 1.619.460 against one line item of IDR 809.730, and the bank had paid IDR 809.729,73 \u2014 the lines, to the rupiah. The total is now IDR 809.730 and the deal reads 100% paid.',
      'Two more were carrying exactly twice their own line items: EB.42277 (1.357.440 \u2192 678.720) and EB.42324 (268.800 \u2192 134.400). Neither has any payment recorded, so only the committed figure moves. Between them, IDR 1.622.850 of accounts payable that we never actually owed has come off the books.',
      'Of 222 purchase orders with line items, 210 now agree with their own lines. The remaining 11 are the older foreign POs whose total leaves out the freight \u2014 left as they are on purpose, since several are long closed, and they are flagged on the deal card instead.',
      'The correction is recorded in migrations/fix_doubled_po_totals.sql with the before and after of every row, and it re-proves the fault before touching anything \u2014 so it can never fire twice, or touch a PO someone has corrected by hand.',
    ],
  },
  {
    at: '2026-08-24T05:10:00Z',
    title: 'A PO whose total disagrees with its own line items now says so',
    details: [
      'PO-149-MBS-08-2026 showed \u201cIDR 1.619.460 committed \u00b7 50% paid \u00b7 IDR 809.730 outstanding\u201d while its single line item said IDR 809.730 and the bank had paid exactly that, in full. The deal was settled; the screen said half of it was still owed.',
      'The line-item sum was already on screen next to the total \u2014 in grey, looking like a footnote rather than a contradiction. A gap that freight explains and a gap that nothing explains were drawn identically. Now an unexplained gap is amber and states the size of it: \u201c\u26a0 over by IDR 809.730 \u00b7 lines IDR 809.730\u201d. A freight gap still just shows its workings, because it is not a fault.',
      'It catches the opposite error too: eleven POs carry a total that is SHORT by exactly their freight, which under-states what we owe the supplier. Those now read \u201c\u26a0 short by \u2026\u201d.',
      'Across 222 POs with line items: 207 agree with their lines, 3 are over by exactly the lines counted twice, 11 are short by their freight, 1 is otherwise over. Outstanding, the paid percentage and the Dashboard\u2019s \u201cWe owe\u201d all come from the PO total, so those 15 were quietly distorting what the company thinks it owes \u2014 they can now be seen and corrected.',
    ],
  },
  {
    at: '2026-08-24T03:20:00Z',
    title: 'EPC editor: the quote number is readable on a phone, and Save is on screen',
    details: [
      'The proposal editor\u2019s top bar put the customer, the quote number, the status and six buttons in one row that scrolled sideways. On a phone that left \u201cAYANA Ko\u2026 / Q-20\u2026\u201d wedged against the DRAFT pill \u2014 and pushed \u2018Save\u2019 clean off the screen, with nothing to show it was there.',
      'The first row now carries what you need at a glance and the one thing you came to press: the customer, the full quote number, the status, and Save. Undo, redo, Columns, Costs, PDF and Excel move to their own row underneath (they still scroll there, but nothing essential is hidden in them any more).',
      'Measured across seven widths: the quote number goes from 78 pixels and cut off to 188 pixels and whole on a phone, and Save is visible at every size. Nothing changes on a laptop \u2014 the bar is the same single row it always was.',
    ],
  },
  {
    at: '2026-08-24T00:30:00Z',
    title: 'On a phone, the At-stake total now lines up with the amounts it totals',
    details: [
      'In \u201cNeeds you today\u201d the total sat 24 pixels inside the column of figures beneath it \u2014 close enough to look like a mistake, which it was. Every row on a desktop ends with an arrow, so the total reserves the arrow\u2019s width to stay level with the money; on a phone the amount drops to its own line with no arrow beside it, so that reserved space was pushing the total off the column.',
      'The total and every amount below it now share one right edge \u2014 measured at 360, 390, 430, 768, 1440 and 1920 wide.',
    ],
  },
  {
    at: '2026-08-23T14:20:00Z',
    title: 'Dragging to reorder now shows a LINE where the row will land',
    details: [
      'Every list you can reorder by dragging \u2014 the Dashboard\u2019s Customise panel, Settings \u203a Menu (groups and their entries), the deal lines on a PI/PO, the lines on a sales quotation, and the sections and items in an EPC proposal \u2014 used to answer the wrong question while you dragged. It drew a ring around the row your pointer was over, which tells you what you are hovering, not where the thing you are carrying will end up.',
      'Now a bright green line is drawn on the exact seam it will land in, and it flips to the other side of the row the moment you cross that row\u2019s middle. The row you picked up fades so you can see it is in the air.',
      'It is also the same everywhere now. Three of those six lists always dropped the row ABOVE the one you were pointing at, while the other three read which half you were in \u2014 so the same gesture did different things on different screens and nothing told you which. One rule now, one line, all six.',
      'Two consequences worth knowing: you can drop a row at the very bottom of a list by aiming at the lower half of the last row, and on an EPC proposal a row dropped below a section lands after that section\u2019s last item rather than inside it.',
      'The \u25b2\u25bc arrows are untouched \u2014 they are still how this works on a phone and on a keyboard.',
    ],
  },
  {
    at: '2026-08-23T11:15:00Z',
    title: 'The Dashboard reads properly on a phone \u2014 and the cash cycle stops printing a nonsense number',
    details: [
      'CCC showed 1.702.981 days. The arithmetic was right and the answer was meaningless: it divides everything on the shelf (Rp 24,7 miliar) by what we have actually delivered in the last 90 days (Rp 1.304.228 \u2014 five delivery movements, three of them booked with no cost at all). Dividing a full warehouse by that gives 4.600 years.',
      'The tile now refuses to answer instead, and says why: \u201c5 deliveries in 90d, 3 with no cost \u2014 too little to measure\u201d. That also points at the fix: cost those delivery movements and the number becomes real. The same guard is on the Profitability screen, which was computing the same figure.',
      'The AI \u201cNext best step\u201d was reading that same broken number and opening with \u201ca cash conversion cycle essentially broken by prepayment\u201d. It no longer receives a figure we cannot stand behind.',
      'Where the cycle CAN be measured and we pay suppliers before the goods arrive, the line used to read \u201c\u2212 DPO -23d\u201d, a double negative that looks like a typo. It now reads \u201c+ 23d prepaid\u201d \u2014 same maths, plain words.',
      'On a phone, panel headings were breaking mid-phrase: \u201cNeeds you / today\u201d, \u201c4 / ITEMS\u201d, \u201cIDR / 2.816.173.107\u201d, \u201cNew / arrivals\u201d. Headings now break between their parts and never inside one.',
      'Also on a phone, the New arrivals and Arriving soon rows wrapped wherever the item name happened to end, so six rows had six different shapes and the NEW badge jumped between lines. Every row now has one shape: the item name on the first line, the badges and quantity on the second, the age on the right. Stock alerts got the same treatment.',
      'In \u201cNeeds you today\u201d the amount no longer squeezes the title on a phone \u2014 \u201c23 POs costing mo\u2026\u201d now reads in full, with the rupiah figure on its own line beneath it. On a laptop nothing moved: the money still sits in one column under the At-stake total, to the pixel.',
    ],
  },
  {
    at: '2026-08-23T09:30:00Z',
    title: 'Your Dashboard now opens on the work your role actually does',
    details: [
      'Until today everyone who had never rearranged their Dashboard got the same panels in the same order, with whatever their role may not see simply missing. A warehouse login and the finance lead opened on the same screen with different holes in it.',
      'Each role now opens on its own panels first. Purchasing starts with what is stuck, what cannot ship, what is on the water and what has just landed. The sell-side desk starts with what needs chasing, the cash position, then who and what is earning. A salesperson starts with what needs chasing, what has just landed and can be quoted today, and who buys it. The warehouse and the service desk keep their three and two panels — there was never anything to reorder there, so their shortcuts were tailored instead.',
      'Nothing was taken away from the Owner: all eighteen panels, in the money-first order they were already in. Project Engineers start with the two sales league tables switched OFF — they are one tick away in Customise for anyone who wants them.',
      'Press Customise on the Dashboard and the panels your role opens on are grouped at the top, marked “For your role”. Everything else sits below the line, exactly as before — you can still tick, untick and drag anything into any order, and your arrangement is still yours alone, on this browser.',
      'The Quick Actions card is ordered by the same rule now, instead of by a second list kept by hand: the screens your role starts its day on come first. Along the way the service desk gained the Customers shortcut it could always open but was never offered, and the warehouse gained Serial Numbers.',
      'Settings › Dashboard gained “What each role opens on”: pick a role and see the exact screen that role gets from the house layout above it. Your house arrangement still counts — what you switch off stays off for everyone, and your ordering is kept underneath each role’s own panels.',
    ],
  },
  {
    at: '2026-08-23T02:55:00Z',
    title: 'Tighter header and page margins \u2014 more of every screen is your data',
    details: [
      'The bar at the top of every page, and the gap beneath it, are slimmer. Nothing moved and nothing was removed \u2014 the menu, the search field, the clock and the buttons all sit exactly where they did, just with less air around them.',
      'On a laptop the chrome above the first row of a list drops from 147px to 121px; on a 1920 monitor at the usual 125% zoom, from 147px to 81px \u2014 the header stops needing a second row there, so it halves. On a phone a list page gives back 20px, and the Dashboard 12px.',
      'That is roughly one extra table row on a laptop and two on a wide monitor, on every list in the system, for free.',
      'On screens between 1280 and about 1530 wide, list pages still push their page buttons onto a second header row: the seven menu items alone need 720px, and with the search field and the buttons there is genuinely not enough width. Shortening the menu labels is the only remaining lever \u2014 say the word and we will look at it.',
    ],
  },
  {
    at: '2026-08-22T09:40:00Z',
    title: 'Groundwork: the Dashboard panels can now be inspected before they ship',
    details: [
      'Nothing changes on your Dashboard \u2014 every panel is the same code, moved to its own file so it can be opened and looked at outside the app.',
      'This follows the run of visual faults this week: a chart colour that resolved to nothing, letter spacing that collapsed a label, a total that did not line up with the figures under it. None of those could fail a test, and none of the Dashboard panels could be rendered anywhere a person might see them first. Now all eleven can, in every skin, driven by made-up numbers.',
      'The sample data is deliberately awkward \u2014 a customer who lost money, a cost that is only an estimate, a name too long for its space, a missing date. Those are the cases where a panel actually breaks.',
    ],
  },
  {
    at: '2026-08-22T08:05:00Z',
    title: 'The donut labels are readable again, and the At Stake total lines up',
    details: [
      'Hovering a slice on Spend & Cash showed the vendor name and its share as a pile of overlapping letters. The Terminal skin tightens the spacing between letters very slightly \u2014 a fraction of a pixel, which is right for text on a page. Inside a chart the drawing is scaled up, so that same fraction became roughly half a letter of overlap on every character. Charts are now left out of the tightening.',
      'On the Dashboard, \u201cAt Stake\u201d sat about 25 pixels further right than the figures underneath it, because each row below ends with an arrow and the total did not. The heading now reserves exactly the arrow\u2019s width, so the money reads down one straight edge.',
    ],
  },
  {
    at: '2026-08-22T04:30:00Z',
    title: 'Spend & Cash donuts are back, and the EPC header lines up',
    details: [
      'The two donut charts on Spend & Cash had turned into black discs. That was our doing yesterday: moving the chart colours onto the theme so they would work on a light background, and then handing the donut the NAME of a colour instead of the colour. The legend dots kept working, which is why it looked like only the charts had broken.',
      'While fixing it: the text in the middle of the donut was hard-coded white, which would have been invisible on the light skins the moment you hovered a slice. It follows the skin now.',
      'The EPC Proposals header had your email, Set password and Sign out stacked in a two-line block wedged between single-line buttons, which is what made that row look crooked. The wordmark menu already shows who is signed in and signs you out on every page, so only Set password stays there \u2014 as a normal button, level with Directory and Library.',
    ],
  },
  {
    at: '2026-08-22T02:10:00Z',
    title: 'Tidier header on phones \u2014 one date, one row, no smudge',
    details: [
      'The date was printed twice in two different formats \u2014 \u201cSun, 23 Aug 2026\u201d under the wordmark and \u201c23 Aug 26, 07:13\u201d beside it. Where the page already prints the date, the clock now shows only the time.',
      'On the Dashboard the Customise button had a whole row to itself, hanging off the left edge under the date. It now sits on the same line as the wordmark, and only drops to its own line if there is genuinely no room.',
      'Sticky headers are solid in the Terminal skins instead of frosted. A translucent near-black header over a near-black page let whatever you scrolled past ghost through it, which is what made the top of the screen look smeared. Fixed on every page at once. The older skins keep their frosted look.',
    ],
  },
  {
    at: '2026-08-21T23:55:00Z',
    title: 'Terminal is now the default look \u2014 and your dark or light choice came with you',
    details: [
      'ICAPROC opens in the Terminal skin: flat panels, market green and red, and Inter with monospaced figures so columns of numbers line up digit under digit.',
      'Nobody has to re-choose. If you were on Dark or Dim you are now on Terminal; if you were on Light or Paper you are on Terminal Light. It happens once \u2014 pick anything you like afterwards and it sticks.',
      'The wordmark menu now offers two skins instead of six, because two is a switch people use and six is a decision they postpone. Dark, Dim, Light and Paper are all still there, unchanged, in Settings \u203a Appearance.',
      'Charts follow the skin properly now. The category tiles on Spend & Cash and the brand dots on the positioning map were painted in fixed colours picked against a black screen \u2014 amber on white is barely a colour \u2014 so they now take their colour from whichever skin is on. One of them was even naming a colour that does not exist, and had been rendering as nothing at all.',
    ],
  },
  {
    at: '2026-08-21T22:40:00Z',
    title: 'Two new skins: Terminal and Terminal Light',
    details: [
      'A trading-desk look, in the wordmark menu beside the four you already have. Terminal is flat near-black panels with hairline separators; Terminal Light is plain white cards on a soft grey page. Nothing was replaced \u2014 Dark, Dim, Light and Paper are exactly as they were, down to the pixel.',
      'Three things change beyond the colours. Green and red become the market pair rather than the house teal, so a rise reads as a rise. Corners go square-ish, the way a dense screen wants them. And the typeface switches to Inter with monospaced figures, so every column of numbers lines up digit under digit.',
      'The typeface is now part of the skin rather than fixed for the whole app, which is what lets the terminal pair look different without touching a single screen.',
      'Also fixed on the way past: the Paper skin was still telling the browser to paint dark dropdowns and scrollbars. It now says light, like the rest of its family.',
      'Try them from the wordmark menu (top left) \u2014 the same place as the other four.',
    ],
  },
  {
    at: '2026-08-21T20:15:00Z',
    title: 'Three new Dashboard feeds: last payments, last deliveries, last service tickets',
    details: [
      'Five most recent of each, side by side. The wide Latest activity panel mixes every module together, which answers \u201cwhat has everyone been doing\u201d \u2014 these answer \u201cshow me the payments\u201d without scrolling past everything else. Every row opens the document behind it.',
      'Last payments carries BOTH directions where you may see both: money in from customers (emerald) and money out to suppliers (rose), newest first, whichever came last. A sell-side login sees only the money in \u2014 supplier payments are the buy price read backwards \u2014 and the card says so at the foot rather than quietly presenting half the payments as all of them.',
      'Last deliveries is dated by when a delivery actually LANDED where that is known, so the list is not led by one merely raised this morning. It shows the DO number the driver carries, the customer, and the state it is in.',
      'Last service tickets shows the subject, the customer, the serial, and whether the unit is one we sold \u2014 open tickets first by date.',
      'All three arrive switched on and can be dragged or switched off like any other widget. The Warehouse sees deliveries, the After-Sales desk sees tickets, and each only what its job needs.',
    ],
  },
  {
    at: '2026-08-21T18:30:00Z',
    title: 'Two league tables on the Dashboard: Top products and Top customers',
    details: [
      'Both rank the last period\u2019s sales, and both carry a switch: rank by REVENUE, or rank by GROSS PROFIT. They routinely disagree \u2014 the biggest seller is often not the biggest earner \u2014 and watching the order change when you press Profit is the whole point of putting them on one card. Your choice is remembered.',
      'Each row shows its share of the total, drawn behind the row. A \u201ctop ten\u201d of four names means little on its own; \u201cthese four are 62% of everything delivered\u201d tells you whether the business is resting on one customer.',
      'A name that LOST money still appears, at the bottom, in red. A league table that only ever shows winners is not a league table.',
      'A sale counts from the day the goods ship, not the day the order is signed \u2014 the same rule Profitability uses, because both now read the same engine rather than each keeping its own copy of \u201cwhat did we sell and what did it cost\u201d.',
      'The profit view is only offered where item economics already are. For everyone else the cost is never even fetched, and the board says it is ranked by revenue rather than quietly showing a different measure.',
      'Where a delivery predates the stock ledger its cost is today\u2019s average rather than the cost of the day, and the board says so instead of presenting the profit as exact.',
      'Both are switchable and draggable like every other widget \u2014 Customise on the Dashboard. The period follows Settings \u203a Defaults.',
    ],
  },
  {
    at: '2026-08-21T16:20:00Z',
    title: 'Indonesian wording tightened where the space is tight',
    details: [
      'The tooltip on the landed-cost history button wrapped onto two lines and left one word stranded below. Indonesian runs longer than English \u2014 fine in a sentence, not in a button \u2014 so the wording now depends on the space it has to live in.',
      'Checked every phrase, not just that one: ten short labels were running well past their slot. The pager buttons said \u201cSebelumnya / Berikutnya\u201d in a space built for \u201cPrev / Next\u201d and now say \u201cMundur / Maju\u201d; the Incoming column says \u201cTransit\u201d; a unit we did not sell is tagged \u201ceksternal\u201d; the totals row says \u201cTotal (sebelum PPN)\u201d.',
      'And one wording made consistent: a unit from outside is \u201cbukan dari kami\u201d everywhere now, rather than that in one place and \u201cbukan penjualan kami\u201d in the next.',
      'Sentences, hints and empty states keep their full wording \u2014 they have the room, and shortening those would only make them curt.',
    ],
  },
  {
    at: '2026-08-21T15:10:00Z',
    title: 'Bahasa Indonesia reaches nine more screens',
    details: [
      'Sales, Products, Stock, After Sales, Serial Numbers, Suppliers, Invoices and Delivery now follow the language, along with the date-range filter and the table pager that appear on almost every list. The phrase book has gone from 131 entries to 284.',
      'Filters, buttons, search boxes, empty states and the sentences that explain a screen are translated. Column headings and field names deliberately stay English \u2014 Invoice, Customer, Date, Total, Status, Product, Quantity, Serial number \u2014 because those are the words already shared with suppliers and customers. Any one of them can be switched to Indonesian later without touching a single screen.',
      'Wording follows the trade: barang for an item, penawaran for a quotation, pesanan for a confirmed order, dalam perjalanan for goods on the water, gudang for a warehouse. Anything that reads wrong is a one-line change.',
      'Still English: Purchasing, EPC Proposals, Pricing, Profitability, Spend & Cash, Support Letters, Import & Export and the body of Settings. Those follow next.',
    ],
  },
  {
    at: '2026-08-21T13:05:00Z',
    title: 'The top bar stops overlapping itself \u2014 properly this time',
    details: [
      'On some window widths the menu bar painted over whatever the page had put beside it \u2014 the online-users dot landing on top of \u201cExport CSV\u201d, the clock sitting on the search box. It has been patched three times before and kept coming back.',
      'The reason it kept coming back: each patch set a fixed minimum width for the bar, and that number was a guess about something that keeps changing \u2014 how many menu groups your role has, how long the current module\u2019s name is, and now which language you read in. Measured on the actual screen: at 1500px wide the bar needed 1126px while the guess claimed 1020px, and those missing 106px are what landed on the buttons.',
      'The bar now tells the layout the truth about how much room it needs, so the page\u2019s own buttons move to a second line instead of being painted over. If a window is so narrow that even a full line is not enough, the bar gives up its clock first, then its menu groups \u2014 which the wordmark menu still lists in full, so nothing becomes unreachable.',
      'Because it measures rather than guesses, adding a module, renaming one, or switching language cannot bring this back.',
    ],
  },
  {
    at: '2026-08-21T08:30:00Z',
    title: 'Language is now your own choice \u2014 EN / ID in the wordmark menu',
    details: [
      'Open the wordmark menu (top left) and you will find EN / ID sitting beside the theme swatches. It is a personal choice, remembered on your own browser: a buyer who writes to suppliers in English all day keeps English while the warehouse works in Bahasa Indonesia, and neither is switched by the other.',
      'Settings \u203a Defaults now sets the language a person starts in \u2014 what someone sees until they choose for themselves. Choosing your own is never overwritten by a later change there.',
      'What actually translates has been widened: not only the one-line hints, but the sentences, empty states, buttons, filters and placeholders on screen. The Customers screen is the first fully done \u2014 its filters, its tiles, its \u201cno documents yet\u201d lines and its search box all follow the language now.',
      'The NAMES of things stay English on purpose: menu entries, Stock, PO, SO, GRN, Deal Lookup, Surat Jalan, and every document number. Those are the words the team already uses with suppliers and customers, and giving one thing two names costs more than it buys.',
      'Wording is chosen for the trade, not from a dictionary \u2014 piutang for receivables, penawaran for a quotation, pesanan for a confirmed order. Tell us any word that reads wrong and it changes in one line.',
      'More screens follow. Anything not translated yet reads in English, never as a blank or a code.',
    ],
  },
  {
    at: '2026-08-20T11:40:00Z',
    title: 'Two new Dashboard panels: New arrivals, and Arriving soon',
    details: [
      'New arrivals \u2014 what came into the warehouse recently, marked New the first time we have ever stocked an item and left unmarked when it is a restock. It also flags the ones that CANNOT be sold yet because they have no selling price; clicking through opens Products on exactly those items, with the \u201cpriced only\u201d filter already switched off.',
      'Arriving soon \u2014 what is still on the water, how much, and when it should land. A date the supplier actually gave us is shown plainly; a date we estimated from that supplier\u2019s own past deliveries is marked \u201cest.\u201d, and the panel says how many open POs carry no supplier date at all. An estimate is never dressed up as a promise.',
      'Buy-side also sees a warning where it matters: purchase orders long past their expected date with nothing ever received against them. Those are either genuinely late or already in the building and never booked in \u2014 the panel says both readings rather than guessing.',
      'Neither panel shows a cost, a supplier or a purchase-order number to sell-side staff, so both are safe on a salesperson\u2019s dashboard. The Warehouse role gets Arriving soon too \u2014 it is the desk that will receive it.',
      'Settings \u203a Defaults \u203a \u201cAn item counts as new for (days)\u201d now controls both this panel and the Just arrived filter on Products \u2014 one definition of new, not one per screen. Fourteen days by default; raise it if your containers land quarterly.',
      'Both panels are switchable and draggable like every other widget \u2014 Customise on the Dashboard.',
    ],
  },
  {
    at: '2026-08-20T09:20:00Z',
    title: 'The Dashboard is yours to arrange \u2014 pick the panels you watch',
    details: [
      'A new Customise button on the Dashboard: tick the panels you want and drag them into the order you want. Every section is now its own widget \u2014 Position, Needs you today, Next best step, Month in motion, Stock alerts, Latest activity, Quick Actions, and the four figures at the top (Paid This Month, Stock Value, Active POs, Components) which are now four separate tiles, so you can keep the one you check every morning and drop the rest.',
      'Your arrangement is yours: it is remembered on your own browser and changes nobody else\u2019s screen.',
      'Settings \u203a Dashboard sets the starting point for everyone \u2014 which panels the team begins with, and in what order. Changing it resets personal arrangements, so a change made there actually reaches people instead of being outvoted by an old local preference.',
      'A role still only sees what it may see. The buy-side figures never render for a sell-side login, however the dashboard is arranged \u2014 and a panel that could only ever say \u201cnothing here\u201d is no longer offered at all, so the Warehouse and After-Sales desks get a short, useful screen instead of a page of empty boxes.',
      'Quick Actions now carries the service desk and the warehouse too (After Sales, Serial Numbers, Stock), and every shortcut is checked against the same access rule as the menu \u2014 no shortcut can lead to a door that turns you away.',
      'Panels you switch off are not fetched at all, so a leaner dashboard is also a faster one.',
    ],
  },
  {
    at: '2026-08-19T23:30:00Z',
    title: 'New PO cost category: Freight \u2014 and it counts towards the item cost',
    details: [
      '\u201cfreight_cost\u201d is now in the PO Costs dropdown, for freight billed separately from the supplier\u2019s invoice \u2014 the forwarder\u2019s own bill. Freight the supplier charges on the PO itself still belongs in the PO\u2019s Freight Cost field, inside the document total.',
      'It counts as landed cost everywhere that matters: the true unit cost behind Last Price, the moving-average stock cost when goods are received, and the landed-cost true-up. Only local VAT and income tax stay out of those, as before.',
    ],
  },
  {
    at: '2026-08-19T22:10:00Z',
    title: 'Two new roles: Warehouse and After-Sales Desk',
    details: [
      'Warehouse \u2014 goods in, counted and out: Stock, Receive Goods, Serial Numbers and Delivery, opening straight onto Stock. It never sees supplier prices, selling prices or the bank. Until now a warehouse login had to be Data Entry, which also opened the Purchasing catalog and every buy price in it.',
      'After-Sales Desk \u2014 service tickets, the serial register, warranty, and the customer behind the machine, opening straight onto After Sales. No pricing, no invoicing, no bank. Until now it had to be Sell-side Admin, which granted all three.',
      'Both are in Settings \u203a Users like any other role. Nobody lost anything: every role that could open After Sales still can, and the buy-side roles keep Stock and Receive Goods.',
      'Enforced in the database too \u2014 each new role can write exactly the records its job needs, and supplier costs stay buy-side.',
    ],
  },
  {
    at: '2026-08-19T20:40:00Z',
    title: 'Bahasa Indonesia for the descriptions \u2014 Settings \u203a Defaults \u203a Language',
    details: [
      'Set \u201cLanguage of the descriptions\u201d to Bahasa Indonesia and the text that EXPLAINS the app follows: the one-liners under menu entries and in search results, the page subtitles, the hints under Settings fields, and the tooltips people hover.',
      'Menu names, column headings and document numbers stay English on purpose \u2014 Stock, Deal Lookup, Landed Cost, SO, PO, GRN are the words the team already shares with suppliers and customers, and translating them would give one thing two names.',
      'Anything not translated yet simply reads in English, so nothing ever shows as blank or as a code. More Indonesian can be added later without touching any screen.',
    ],
  },
  {
    at: '2026-08-19T19:15:00Z',
    title: 'Supplier payments are buy-side only \u2014 sell-side Finance now shows money in',
    details: [
      'A sell-side login could open Finance and read every payment made to every supplier \u2014 amount, date and the account it left. Supplier payments against a purchase order are the buy price read backwards, so that is now buy-side only.',
      'Sell-side roles keep Finance for the customer receipts they record: money in, searchable, per account. Supplier payments, the Money out and Balance columns, and the untagged-movements panel are gone from that view.',
      'Bank balances are NOT shown in that view, deliberately. A balance built from receipts alone would look like the account\u2019s real position while ignoring everything paid out \u2014 a wrong number wearing the right label. The screen says so rather than leaving a blank.',
      'The dashboard follows the same line: the cash tile and the untagged-movements nudge are buy-side.',
      'Enforced in the database as well as on screen, so a direct link cannot reach what the screen will not show.',
    ],
  },
  {
    at: '2026-08-19T18:05:00Z',
    title: 'Customer list: the column titles now sit over their own columns',
    details: [
      'The tick box on each row sits outside the row\u2019s columns, but the header row had no matching space \u2014 so every title, Name included, was drawn about a tick-box\u2019s width to the left of the values under it. The header now carries the same leading space and the columns line up.',
    ],
  },
  {
    at: '2026-08-19T17:30:00Z',
    title: 'The menu no longer shows everything and then takes it away',
    details: [
      'Staff were shown the full menu at first, and a moment later the modules they cannot open disappeared one by one. The menu was treating \u201crole not known yet\u201d as permission to show everything \u2014 it now shows nothing until the role is known, so the menu fills in instead of emptying out.',
      'The wait itself is gone too: the app remembers the role from the last sign-in on that computer, so from the second visit onwards the correct menu is there on the very first frame. Signing out forgets it, and a different person signing in on the same computer never inherits the previous menu.',
      'This is only about what the menu DRAWS. Every screen still checks with the server before it opens, so a remembered role can never let anyone into a page they are not allowed to open.',
    ],
  },
  {
    at: '2026-08-19T16:10:00Z',
    title: 'Serial numbers: scan with the gun, and see at a glance what has gone out',
    details: [
      'Recording units now follows the warehouse\u2019s actual motion: pick the product once, then scan. The box takes one unit per scan, clears itself and keeps the focus, so a whole pallet goes in without touching the mouse. Each line says whether it is new, already registered, or the same label read twice. Pasting a column still works \u2014 it is the second tab.',
      'Attaching to paperwork is now a separate job, done later. Units scan into stock when they arrive; when they ship, tick them in the list, pick the sales order (and the delivery order if it is going out today) and press Attach. \u201cBack to stock\u201d undoes it.',
      'The master list says where every unit stands: In stock, Allocated (spoken for by an order, still on the shelf) or Out \u2014 with the sales order beside it. The status chips at the top filter the list to any one of them, and every column sorts.',
      'The Serial Numbers header no longer overlaps the menu bar.',
      'Item fix: eleven ICA SOLAR SNV items (SNV-GH5042 and its GF / GH / SP sister models) were flagged Cost Basis \u2192 Hidden, which keeps an item out of the EPC proposal and Surat Dukungan pickers. They are quotable again.',
    ],
  },
  {
    at: '2026-08-19T14:20:00Z',
    title: 'Serial numbers, and an After Sales desk that starts from the unit',
    details: [
      'New menu: Serial Numbers. The warehouse records the units on a delivery by PASTING the whole column off the packing list — pick the order, the delivery and the product once, paste, and the screen says what it will write before it writes: how many are new, how many are already registered, and which lines the paste repeated.',
      'A serial matches however it is typed. “SN-1234”, “sn 1234” and “SN1234” are the same unit everywhere — the register, the search box and Spotlight (type “sn 1234”).',
      'After Sales now opens BY TICKET: one row per service ticket, newest first, and every column sorts — ticket number, reported date, serial, product, customer, order, category, status. Ticket numbers already carry their date (AS-YYYYMMDD-NNNN), so sorting by ticket is sorting by day.',
      'A new ticket starts from the serial number. Type it off the label and the product, the customer, the sales order, the invoice and the delivery order arrive with it. If the same serial exists on two products, the desk picks; nothing is guessed.',
      'The old view is untouched: “By order” in the toolbar is the grouped-by-status screen exactly as it was. Which one opens by default is now a setting — Settings › Defaults › “After Sales opens on”.',
      'Products that did not come from us are finally allowed. A ticket can be marked “not bought from us”, name the product in free text, and record where and when the customer bought it — no order of ours, no warranty of ours, but a real service history.',
      'Deliveries carry an “SN” button through to the units recorded against them, and any unit in the register opens a service ticket in one click.',
    ],
  },
  {
    at: '2026-08-19T12:30:00Z',
    title: 'EPC proposals are now for project roles only — the same rule the menu shows',
    details: [
      'The EPC proposal screens used to let in anyone with the older “edit quotes” flag, which included the warehouse (Data Entry) and Finance logins even though Proposals has never appeared in their menu. They now follow the menu exactly: Owner and Engineer.',
      'The Description Library says “Owners only” to everybody else, so that is now what its door says too; the Directory stays open to project roles for reviewing duplicates, with merging and renaming still owner-only.',
      'Nothing else changed hands: sales roles never had proposal access, and the customer profile has always hidden the EPC section from them.',
    ],
  },
  {
    at: '2026-08-19T11:45:00Z',
    title: 'The menu now shows exactly what your account can open — nothing more, nothing less',
    details: [
      'A menu that offers a page you are not allowed to open is a broken menu. Access is now decided in ONE place: the menu, the search bar and the screens themselves all ask the same question, so a hidden item is genuinely closed and a visible item genuinely opens.',
      'Two things were quietly out of step and are now fixed. Search offered “Sales · Description Library” to every sell-side role although the page has always been owner-only — it is no longer offered. And several screens were hidden from people who could already use them: Invoices and Landed Cost now appear for Finance, Delivery for the warehouse roles who post the stock, and Products for buy-side admins.',
      'Nobody lost access to anything they had. If a page let you in before, it still does — the menu simply stopped pretending otherwise.',
      'A test now reads the app\u2019s own screens and fails the build if any of them starts deciding access on its own again.',
    ],
  },
  {
    at: '2026-08-19T10:35:00Z',
    title: 'Sell-side accounts no longer sign in straight into “Access restricted”',
    details: [
      'Signing in sent everyone to Purchasing, and a Sell-side Admin is not allowed to open Purchasing — so a brand-new sales account entered the right code, signed in perfectly, and was met with “Access restricted”. The account was never the problem.',
      'Sign-in now lands each role somewhere it can actually open: buy-side roles on Purchasing as before, sell-side roles on Sales, and anyone else on the Dashboard, which every signed-in role can open.',
      'The “Access restricted” screen also gained a “Go to my home page” button — “Go back” alone led straight back to the page you are not allowed to open.',
    ],
  },
  {
    at: '2026-08-19T09:40:00Z',
    title: 'Landed cost: the bills that arrive after the goods now correct the stock cost',
    details: [
      'Goods arrive before their invoices do. Receiving books stock at the costs recorded that day — usually the principal and whatever fees are in — and the freight, the duty and the final payment land weeks later. Until now nothing went back, so imports sat in stock below what they cost and every margin measured off that cost looked better than it was.',
      'Stock › Landed Cost is the going back. Per purchase order it shows what the receipt booked, what the bills now say, and the difference per item — with the new average cost each item would carry. Right now it finds 23 purchase orders and about Rp 709 million of understated cost, of which nearly all is still sitting in stock and can be recovered.',
      'The correction is split honestly: units STILL ON HAND are revalued, units ALREADY SOLD are shown separately as gross profit that was overstated, because that sale is history and cannot be re-priced.',
      '“Post true-up” writes value-only ledger entries — quantities never move, and the item’s movement history shows them as a per-unit correction rather than goods arriving. Safe to press twice: a trued-up PO drops off the list, and if another bill turns up later only the new difference comes back.',
      'The Stock screen and the dashboard action queue both carry the total, and Receive Goods now points at the true-up for the bills it knows are still coming. Corrections too small to matter are counted at the bottom of the screen instead of being dropped quietly.',
    ],
  },
  {
    at: '2026-08-19T06:15:00Z',
    title: 'Customer find & replace: whole words, and no more “Bpk..”',
    details: [
      'Replacing “Bpk” with “Bpk.” used to also hit the names already written “Bpk.” and stack another dot (“Bpk..”). When the replacement extends the search term, matches already carrying the full form are now skipped — running the same replace twice changes nothing.',
      'A “Whole words” option (on by default) makes “Bpk” match the word Bpk but never letters inside a longer word.',
    ],
  },
  {
    at: '2026-08-19T05:30:00Z',
    title: 'Customers: auto-tagged individuals, tick-to-select bulk actions, find & replace',
    details: [
      '80 customers whose names carry a person marker (Pak, Ibu, Bpk, Bp, Bapak, Sdr) and no company marker (PT, CV, UD, PD, Toko, Yayasan, Koperasi) are now tagged Individual; the other 409 stay Company. The rule was the owner’s: no marker = usually a company.',
      'Every row has a tick box, plus “Select shown” in the toolbar. Ticked rows get a bulk bar: set Company / Individual / Active / Inactive in one go — the fastest way to correct any tagging the name rule got wrong.',
      '“⇅ Replace” beside the filters is the Item Editor’s find-and-replace for customer names: find → replace-with, scoped to Display / Legal / both names, match-case optional, live before→after preview, and it applies to the SELECTED rows when a selection exists, otherwise to everything currently filtered.',
    ],
  },
  {
    at: '2026-08-19T04:30:00Z',
    title: 'Customer save crash fixed for real; New Order can no longer become a quote',
    details: [
      'The frozen “Save changes” finally confessed: customers with empty fields (imports, quick adds) crashed the save before any request was sent — “Cannot read properties of null”. Every field is now null-safe, so those customers save instantly. This was the actual cause all along.',
      'New Order mode no longer shows Validate or Sent at all — those are quotation actions, and offering them is how a direct order quietly validated into a PQ price quote. The only forward action is Confirm Order, and the mode now survives the automatic URL change after the first save.',
      'The PQ that resulted from the earlier attempt is one click from being an order: open it and press Confirm Order.',
    ],
  },
  {
    at: '2026-08-19T03:30:00Z',
    title: 'Fix: sales editor buttons could go silently dead; saves that stall now say so',
    details: [
      'If anything threw during a save or status change in the sales editor, the “busy” flag stayed on forever — Validate, Confirm Order and every other button silently ignored clicks from then on. Every action now releases the buttons no matter what and shows the actual error.',
      'The customer editor’s Save now times out after 15 seconds with “this tab looks stuck — reload the tab” instead of spinning forever when a request never leaves the browser.',
      'A draft opened via “+ New Order” is labelled “Draft order”; the DQ number is the draft’s identity — the SO number stamps at Confirm Order, as with any order.',
    ],
  },
  {
    at: '2026-08-19T02:30:00Z',
    title: '“+ New Order” button, and the real fix for stuck saves',
    details: [
      'Sales gained a “+ New Order” button beside “+ New Quote” — same editor, but Confirm Order is the primary action, so a customer who simply ordered never walks the quotation steps.',
      'The stuck “Save changes” had nothing to do with the customer form: the browser’s cross-tab auth lock could be held forever by a stale background tab, and then EVERY request from other tabs queued silently (the save never even reached the server — a fresh tab saved in under half a second). The app now uses a per-tab lock, so one wedged tab can no longer freeze the rest. If a tab was already stuck, reload it once.',
    ],
  },
  {
    at: '2026-08-19T01:45:00Z',
    title: 'Fix: saving a customer-type change no longer stalls; emoji dropped',
    details: [
      'Changing a customer between Company and Individual could hang on “Save changes” — the API layer’s schema cache didn’t know the new column yet. The cache has been reloaded (and the migration now does this itself), so saves go through instantly.',
      'The Company / Individual labels lost their emoticons — plain text in the filter, the editor toggle and the row badge.',
    ],
  },
  {
    at: '2026-08-19T01:00:00Z',
    title: 'Straight to Sales Order, plus two visual fixes',
    details: [
      'Not every order arrives through a quotation: a draft can now be confirmed as a Sales Order in one click — fill in the customer and items, hit “Confirm Order”, and the SO number stamps and stock reserves exactly as if it had walked the quote → validated → sent path. The full quote flow is unchanged for deals that DO negotiate.',
      'Fixed: on some screens the top navigation painted underneath the search field (the active group’s “· Sales Orders” suffix widened the bar). The nav no longer shrinks below its content and the suffix is capped — the search field yields space instead of overlapping.',
      'Fixed: the chips under a sales line (catalog link, live stock, lead time) now align exactly with the Product / description field above them.',
    ],
  },
  {
    at: '2026-08-14T13:30:00Z',
    title: 'Customers: companies vs individuals, and people are searchable',
    details: [
      'A customer is now either a 🏢 Company (with contact people and their positions, as before) or a 👤 Individual (the person IS the customer). The type is set in the editor — for an individual, the name fields relabel accordingly. Existing customers all start as Company; flip the few individuals as you meet them.',
      'The customers list gained an “All types / Companies / Individuals” filter, and individuals carry a 👤 badge on their row. The CSV export includes the type.',
      'People are searchable everywhere: the customers search now also matches contact names, positions, emails and phones — and Spotlight finds a company by typing its contact person (“Budi” lands on the company Budi works at).',
    ],
  },
  {
    at: '2026-08-14T12:15:00Z',
    title: 'Deal Lookup: In process leads the list; tag a quote as replaced from either side',
    details: [
      '“In process” (accepted quotes and active POs) now sits at the top of the list — the running money first, the decision pile right under it.',
      'A quote card can now be tagged from either direction: “+ replaces a quote” (this newer quote supersedes an older one) or “+ replaced by…” (pick the newer quote that supersedes THIS one). Both write the same link — the old quote is set to Replaced and shows “⤷ Replaced by …”, the new one shows “↩ Revision of …”.',
    ],
  },
  {
    at: '2026-08-14T11:30:00Z',
    title: 'Deal Lookup: the list now reads in work order',
    details: [
      'The “All” view is grouped into sections instead of one long stream: “Quotes — awaiting an answer” (no PO, not accepted — the decisions) first, then “In process” (accepted quotes and active POs), “Received — balance open” (goods in, supplier not fully paid, with the summed outstanding on the header), “Completed”, and “Void / replaced” at the bottom.',
      'An accepted quote counts as in-process even before its PO exists; a rejected or expired quote sinks to Void instead of sitting among the open ones.',
      'The stage chips still work as before — picking one shows that bucket as a flat list; in the sectioned view, column sorting applies within each section.',
    ],
  },
  {
    at: '2026-08-14T09:30:00Z',
    title: 'New Deal: Total Value and Incoterms inputs retired — the total is automatic',
    details: [
      'The deal’s total is no longer typed: it saves as line items + supplier-billed freight, and the footer now shows exactly what will be stored, live (“Items CNY 134.400 + freight 1.800 — saves as Total CNY 136.200”). A discount is entered as a negative-price line, so it stays visible as a line.',
      'Raising a PO from a stored quote no longer inherits the quote’s full total — the PO totals from the lines you actually keep in the editor (plus freight), so a partial PO is never over-stated. Revisions compute the same way.',
      'The Incoterms input is hidden with it (data kept — historical values still show in Deal Lookup; freight context lives on the supplier’s documents).',
      'Guidance for the two freight cases: freight the SUPPLIER bills (a CIF PI, or a quoted freight line like KSTAR’s CNY 1.800) goes in Freight Cost and lands in the total; freight billed by a third party (forwarder, destination charges) is logged at payment time as a landed cost instead — it is part of landed cost, not of what you owe the supplier.',
    ],
  },
  {
    at: '2026-08-14T08:15:00Z',
    title: 'Fix: editing a PO’s line items no longer erases the freight in its total',
    details: [
      'A database trigger recalculated a PO’s total as the plain sum of its line items on every line edit — so a total that rightly includes freight (like PIO-2026012’s USD 60.765) silently snapped back to items-only (57.980) the moment any line was touched. That is why the corrected total reverted.',
      'The trigger now keeps the DIFFERENCE between the stored total and the items sum across edits: change a quantity and the total moves by exactly that change, with the freight (or discount) portion intact. POs whose total equals their items sum behave exactly as before.',
      'PIO-2026012 re-corrected to USD 60.765 and verified to survive a line edit.',
    ],
  },
  {
    at: '2026-08-14T07:30:00Z',
    title: 'Deal Lookup: one basis for a PO’s value',
    details: [
      'The PO card’s headline said USD 57.980 while its IDR figure was computed from the 60.765 document total — two bases on one line. The document total now leads everywhere (it is the committed obligation, freight included when the supplier bills it), with the line-item sum shown beside it as detail: “items 57.980 + freight 2.785”. The quote card’s Total follows the same rule.',
      'Data repair: PIO-2026012’s two line items carried CNY from the old-draft bug fixed earlier today — corrected to USD.',
    ],
  },
  {
    at: '2026-08-14T06:30:00Z',
    title: 'New Deal fixes: stored quote loads clean, lines always seed, totals include freight',
    details: [
      '“Create PO” / “Revise →” from Deal Lookup now REPLACES any half-typed draft with the chosen document — header and items. Before, an old draft kept its grip until you clicked Clear draft, and mixing the two risked saving wrong values.',
      'The seeded line items are now driven by their CONTENT, not by an internal identity that a background refresh could remake — so a selected quote’s items reliably appear, a data refresh mid-edit no longer wipes your rows, and “Clear draft” with a quote selected returns to THAT quote’s items instead of stranding you with empty rows.',
      'When Total Value is left blank, the auto-filled total is now items PLUS freight — the full obligation to the supplier. (Freight was already carried onto the PO; it just wasn’t counted into an auto-filled total, which is how PIO-2026012 showed USD 57,980 in Payments instead of 60,765 — that PO has been corrected.) A typed total is still taken exactly as typed.',
    ],
  },
  {
    at: '2026-08-14T03:30:00Z',
    title: 'Products: priced items by default + PO-number hardening',
    details: [
      'The Products list now opens showing only items with a sell price set — the list is for quoting, and an unpriced item cannot be quoted. A new “Priced” checkbox (on by default) brings the rest back when you need them; “Clear ×” returns to the priced view.',
      'Hardening: PO numbers are no longer even FETCHED for sales roles on Products — they no longer appear in the browser’s network traffic, the same rule already applied to costs and brands. Buy-side roles are unaffected.',
    ],
  },
  {
    at: '2026-08-14T03:00:00Z',
    title: 'Products polish: tidier arrival hover, PO numbers gated, resizable Description',
    details: [
      'The Incoming hover is restructured — each shipment on its own two lines (quantity + date, then how the date was derived) instead of one long run-on line.',
      'PO numbers in that hover now show only to buy-side roles; a sales login sees “Shipment 1 / 2 / …” with the same dates — purchase documents are not sell-side data.',
      'The Description column is now resizable: drag the thin handle at the right edge of its header to set the width you like (remembered on your device), double-click it to return to the automatic width.',
    ],
  },
  {
    at: '2026-08-14T02:00:00Z',
    title: 'Products: pick your columns, owner-enforced visibility, arrival on hover',
    details: [
      'The Products table gained a “▦ Columns” menu — tick which columns you want (Sell Price, Stock, Incoming, Brand, Category, Capacity, Warranty, Sheet, Updated). Your choice is remembered on your device; Description always shows.',
      'Settings › Lists gained “Products columns”: columns the owner switches off there disappear for EVERYONE — they also leave the page’s Columns menu, so a personal toggle can never reveal what the owner hid.',
      'Hover the Incoming number to see when the goods should land: each open PO with its quantity and expected arrival — the supplier’s stated ETA, or the PO date plus the lead time quoted on the supplier quote (working days skip weekends), or the supplier’s measured history. Late shipments show amber.',
      'Settings › Terms gained a Lead times editor — add your own options (e.g. “120 working days”) and the New Deal form offers them; the database column was widened from a fixed list to free text to allow it.',
      'Fixed: the Description column header no longer sits on a different colour tone than the rest of the header row.',
    ],
  },
  {
    at: '2026-08-14T00:15:00Z',
    title: 'Fix: Settings › Layout now actually changes the lists',
    details: [
      'Changing the house default to Card did nothing on lists whose Compact/Card toggle had ever been clicked — each click silently pinned that list on that device forever (even clicking the option that was already active), and nothing could un-pin it.',
      'A per-list flip now lasts until the house default is next changed: flip Sales to Card and it stays Card on your device, but when the owner changes Settings › Layout, every list follows the new default again. Picking the option that matches the house default simply un-pins the list.',
      'Old permanent pins are cleared automatically the first time each list is opened — no action needed; your Card default now applies everywhere.',
    ],
  },
  {
    at: '2026-08-13T23:15:00Z',
    title: 'Item Editor: filter items by vendor / supplier',
    details: [
      'Item Editor gained an “All Suppliers” filter beside Brand — it narrows the list to the items a vendor has quoted or that were ordered from them. Because most POs carry their vendor on the linked quote, the filter resolves it there, so PO-only history counts too. The choice is remembered and shows as a clearable chip like the other filters.',
    ],
  },
  {
    at: '2026-08-13T22:30:00Z',
    title: 'Rename PO / PI numbers and link quote revisions in Deal Lookup',
    details: [
      'Click a PO number in Deal Lookup to rename it in place (guarded against clashing with an existing PO number).',
      'Click a PI / quote reference to rename it — and it updates the POs raised from that quote too, so the deal stays grouped under the new reference.',
      'Quotes now show their revision lineage like POs do (“↩ Revision of …” / “⤷ Replaced by …”), and a “+ mark as replacing a quote” link lets you point a quote at the one it supersedes right from Deal Lookup — the old quote is set to Replaced and linked, no need to open the New Deal form.',
    ],
  },
  {
    at: '2026-08-13T21:30:00Z',
    title: 'Delete redundant deals and POs from Deal Lookup',
    details: [
      'Deal Lookup can now delete the clutter: each PO card has a “Delete” action, and every deal has a “Delete deal” that removes the PI/quote and all its POs together. Both take a two-step confirm.',
      'Safety first: only records with NO payments and NO goods received can be deleted (drafts, replaced, unpaid). Anything paid or received shows “🔒 Paid / received — cancel instead”, because that money and stock history has to stay auditable. The guard is re-checked against the live database at delete time, not just in the screen.',
      'Deleting a PO removes its line items, and deleting a deal removes the quote’s items too (the database cascades those). A superseded PO’s successor is never dragged along by the delete.',
    ],
  },
  {
    at: '2026-08-13T20:00:00Z',
    title: 'PO revision, round two — Revise button, richer picker, Replaces PO',
    details: [
      'Deal Lookup: every live PO card now has a “Revise →” button that opens New Deal with that PO already loaded (header + items) — no need to find it again in the picker.',
      'The “Stored PO” picker now shows and searches by vendor, PO date, value and the PI/deal reference, not just the PO number — most POs carry their vendor on the linked quote, which the picker now resolves. Newest first, with a stable tiebreak.',
      'The PO section gained its own “Replaces PO” field (and the shared one is now clearly labelled “Replaces Quote”). Picking a PO here marks it Replaced and links it to the new PO — the declarative counterpart to loading it via Stored PO.',
    ],
  },
  {
    at: '2026-08-13T18:00:00Z',
    title: 'Revise a stored PO — amend, split, or supersede',
    details: [
      'New Deal (Quote + PO) gained a searchable “Stored PO” picker beside “Stored Quote”, sorted newest first and showing each PO’s vendor and value. Picking one loads its whole header AND its line items into the editor — no more re-typing a PO to change it.',
      'Keep the PO number and Save amends that PO in place — its line items are replaced with what the editor shows, and its payments and goods receipts stay attached. This is how you drop or change lines on an existing PO (e.g. trimming EB.42278 down to the items that stay).',
      'Change the PO number and a choice appears: “Split off” creates a new PO under the same PI while the original is left unchanged (for moving some lines into a fresh PO, e.g. PIO-2026013) — both stay in the same deal group; or “Supersede”, which creates the new PO and marks the original Replaced, linked to its successor.',
      'Deal Lookup now shows the lineage on each PO card: “↩ Revision of …” on a successor and “⤷ Replaced by …” on the one it replaced, so a superseded order is never a dead end.',
    ],
  },
  {
    at: '2026-08-13T16:00:00Z',
    title: 'In-transit goods: what’s on the water, and what’s late',
    details: [
      'Every open purchase order (ordered, not yet fully received) now has an expected arrival date — its stamped ETA when it has one, otherwise its PO date plus the supplier’s own measured lead time (average PO→goods-receipt days, falling back to the business-wide average, then 30 days).',
      'Products: each item with incoming stock shows when it should land — a muted “ETA 20 Aug” chip beside the “+N incoming” tag, or an amber “⚠ 5d late” chip when a shipment is past due and still not received.',
      'Dashboard: the “We owe” tile now carries a second line — “Rp X on the water” — the cash already paid out on goods not yet in the warehouse (the prepaid-import money that makes our payment cycle run ahead of delivery), with an overdue count when shipments are late.',
      'Dashboard action queue: a new “N POs overdue” signal for orders past their expected arrival, ranked by the money at stake, linking straight to Deal Lookup to chase the supplier.',
      'Item hub: the Incoming figure and its Overview signal now show the nearest expected arrival, turning amber when a shipment is overdue.',
    ],
  },
  {
    at: '2026-08-13T11:00:00Z',
    title: 'Deal Lookup line items: numbers finally line up straight',
    details: [
      'The edit / delete / add buttons that used to sit inside the price cells were pushing the numbers left by different amounts per row (a quote-only row got an extra button, so its price landed further left than a matched row). Those actions now live in their own column at the right of each row, revealed on hover — so the Q Qty, Q Price, PO Qty and PO Price columns are perfectly aligned in every row.',
    ],
  },
  {
    at: '2026-08-13T09:00:00Z',
    title: 'Deal Lookup: line-item columns line up, PI/PO cards are tighter',
    details: [
      'The line-items comparison no longer sprawls across a wide monitor — the four number columns (Q Qty · Q Price · PO Qty · PO Price) are fixed-width and cluster neatly beside the component name, so quote and PO figures line up cleanly instead of drifting apart.',
      'The quote and purchase-order cards are more compact: tighter field spacing, and the Committed / Paid / Outstanding figures now sit on one dense line instead of three stacked boxes — same information, less scrolling.',
    ],
  },
  {
    at: '2026-08-12T15:00:00Z',
    title: 'Deal Lookup line items: each section names its PO',
    details: [
      'When a quote is split across POs, each Line Items table now carries a header naming its PO (number, date, status, “1 of 2 POs on this quote”), so you can see which items went on which PO.',
      'A line that belongs to another PO of the same deal now reads “on EB.42278” (dimmed) instead of the misleading “← quote only” — it isn’t missing, it’s just on the other PO. The “+ PO” add button now appears only for items genuinely not ordered on any PO.',
    ],
  },
  {
    at: '2026-08-12T14:00:00Z',
    title: 'Deal Lookup: two POs off one quote read as two separate POs',
    details: [
      'When a single quote is ordered across several POs, the deal title now shows each PO as its own chip (e.g. “2 POs · EB.42277 · EB.42278”) with the quote name following — so they read clearly as two separate purchase orders sharing one quote source, not one fused label. The deal is still grouped by its quote, and the individual PO cards inside are unchanged.',
    ],
  },
  {
    at: '2026-08-12T13:00:00Z',
    title: 'Deal Lookup: PO number leads the title; splitting a quote into POs is no longer a “mismatch”',
    details: [
      'Once a deal reaches a PO, the deal title now leads with the PO number(s) — what the warehouse and finance quote back — with the quote name following in a dimmer tone. Quote-only deals (no PO yet) still lead with the quote name and keep their “+ Create PO” button.',
      'The “⚠ Mismatch” warning was firing whenever one quote was ordered across several POs, because each PO was checked against the whole quote and looked “incomplete”. It now compares the quote against ALL of its POs together — a quote split into two POs that add up is correct, not a mismatch. It still flags real problems: a component on a PO that was never quoted, more ordered than quoted, or a component duplicated on a quote. Ordering only part of a quote (a partial or in-progress order) is normal and no longer warns.',
    ],
  },
  {
    at: '2026-08-12T10:00:00Z',
    title: 'New Deal: drag to reorder the line items',
    details: [
      'On the New Deal form (Quote only and Quote + PO), each line now has a drag handle — grab it and drop a line where you want it. On phones, ▲▼ buttons on each item card move it up or down. The order you set is the order that lands on the quote and the PO.',
    ],
  },
  {
    at: '2026-08-12T08:00:00Z',
    title: 'Item Hub tabs scroll sideways only on phones',
    details: [
      'The Item Hub tab row (Overview · Purchases · Sales · …) used to rubber-band up and down on touch. It now scrolls horizontally only, and the header stats sit in a tidy two-column grid on phones.',
    ],
  },
  {
    at: '2026-08-11T16:00:00Z',
    title: 'New Deal (Quote + PO): the stored-quote items are fully editable again',
    details: [
      'When you raise a PO from a stored quote, its line items now open in the SAME full editor as a fresh deal — each row is the component picker showing the supplier model SKU (and description), and you can change items, edit the description, add new lines, adjust qty / cost, or remove a line. The old read-only “items going onto the PO” list (checkbox + qty + cost only) is gone.',
      'The PO gets exactly what the editor shows on save; the stored quote’s own line items are still never rewritten.',
    ],
  },
  {
    at: '2026-08-11T13:00:00Z',
    title: 'Receiving goods flows end-to-end — prompts, tags, cost history',
    details: [
      'Deal Lookup: marking a PO Fully (or Partially) Received now prompts the next step — “Receive goods →”, one click into the Receive page with that PO pre-selected. The status records the fact; receiving is what writes the stock and its landed cost, and now the path between the two is one tap.',
      'Products: items whose goods receipt landed in the last 14 days carry a tag — “New” (first stock ever, a brand-new product, emerald) or “New stock” (fresh arrival of a known item, blue) — and a “Just arrived” filter shows only them. Hover a tag for the arrival date.',
      'Receive Goods: the pre-filled Landed Cost/Unit now has a small clock button showing this item’s previous landed costs (date, PO, cost — from earlier booked receipts, newest first). Click one to use it, so today’s entry can be sanity-checked against history in place.',
      'Ways back: the Receive Goods page has a “Deal Lookup →” button in its header (carrying the selected PO), and the Dashboard quick actions gained Deal Lookup and Receive Goods.',
    ],
  },
  {
    at: '2026-08-11T10:00:00Z',
    title: 'Spend & Cash slims down; “Pricing” becomes “Pricing Tiers”',
    details: [
      'With Pricing, Cash Cycle and Exchange Rates now living on the Item Hub, their tabs are gone from Spend & Cash entirely — the page keeps what is genuinely portfolio-wide: Spend Overview, Cost Breakdown and the Positioning Map. Old links to the removed tabs land on Spend Overview.',
      'The Catalog menu entry “Pricing” is renamed “Pricing Tiers” — the page manages the tier ladder, floors and overrides; per-item pricing intelligence is the Item Hub’s Pricing tab. Searching “pricing”, “cash cycle”, “exchange rate” or “fx” in Spotlight now points at the right doors.',
    ],
  },
  {
    at: '2026-08-11T08:00:00Z',
    title: 'Item Hub: Pricing, Exchange Rate and Cash Cycle move in — one item, every lens',
    details: [
      'The Item Hub gained three tabs, each pinned to the item you are viewing: Pricing (the pricing-intelligence engine that lived in Spend & Cash — ideal price, pricing score, competitor band, sell-price simulator — no more searching for the item, the page IS the item), Exchange Rate (what this item’s foreign POs actually cost in rupiah: the foreign nominal vs the IDR principal paid, the implied rate per deal, realized vs estimate, newest first), and Cash Cycle (money out → goods in → sold, for this item’s POs only).',
      'Tabs renamed to plain words: Purchases (was Buy) and Sales (was Sell).',
      'In the Items list, clicking the item’s NAME now opens its hub page — no more hunting for the little ↗ symbol. Clicking anywhere else on the row still expands the cost forensics in place.',
      'Spend & Cash: the Pricing tab retired (it lives on the hub now); Cash Cycle and Exchange Rates stay as the portfolio-wide views. Old pricing links fall back to Spend Overview.',
    ],
  },
  {
    at: '2026-08-10T19:00:00Z',
    title: 'New Deal — tidier Quote + PO layout, more formulas, more carried forward',
    details: [
      'Freight Cost (and Exch Rate) now accept “=” formulas, like Qty and Unit Price.',
      'A Freight Cost typed on a quote is carried forward — it survives switching to Quote + PO, and when you raise the PO from a stored quote its freight, lead time and document folder all prefill, so you re-enter nothing.',
      'The Quote + PO form was misaligned because a few labels ran onto two lines and pushed their inputs out of row. Labels are now single-line (the full text is on hover), and the PO’s own violet fields are grouped together at the end — so the form reads “the deal, then what the PO adds”.',
      'Document URL is renamed Document Folder — it’s the link to the deal’s folder, not a single file.',
      'On phones the form stays neat: the header fields stack one per line, each item is its own numbered card, and the amount fields bring up the numeric keypad.',
    ],
  },
  {
    at: '2026-08-10T17:30:00Z',
    title: 'New Deal: a Freight Cost field, formulas in Qty & Price, and Item Editor back in Purchasing',
    details: [
      'New Deal now has a Freight Cost field in BOTH modes — Quote only and Quote + PO. The supplier quotes freight and the PO pays it, so it belongs on the quote itself; when you raise the PO, the freight carries across automatically.',
      'Qty and Unit Price on each line now accept Excel-style formulas: type “=1200*0.98” or “=500+40” and it evaluates when you leave the field — the same behaviour the sales quote editor already has.',
      'Item Editor is back in the Purchasing menu, next to New Deal — the two buy-side entry points sit together, which is where buyers look for it. The Item Hub, Market Intel and Pricing stay under Catalog.',
    ],
  },
  {
    at: '2026-08-10T16:00:00Z',
    title: 'Cleaner menu dropdowns — labels, no icons',
    details: [
      'The desktop menu dropdowns showed a small icon beside each entry, and items without their own icon fell back to a generic “home” glyph (so Item Editor and Market Intel both looked like Home). The dropdowns are now plain labels, matching the phone menu. The bottom tab bar on phones keeps its icons — those are how you tell the tabs apart at a glance.',
    ],
  },
  {
    at: '2026-08-10T15:00:00Z',
    title: 'Products: item names use the space a wide monitor gives them',
    details: [
      'On the Products list, the description column was capped at a fixed width, so a long item name got cut with “…” even on a big screen with empty space to spare. It now grows with the monitor — the full description shows whenever it fits, and only shortens when the row genuinely runs out of room.',
    ],
  },
  {
    at: '2026-08-10T13:00:00Z',
    title: 'The item screens now hang together — one center, its lenses',
    details: [
      'Catalog now leads with the Item Hub — the 360° page — followed by the item’s back-office lenses: Item Editor (the record), Market Intel and Pricing. Products stays in the Sales menu, where the sales team reaches for it. Same doors, same permissions per entry.',
      'The Hub gained a lens bar right under its tabs — “This item elsewhere”: Edit in Item Editor (new — you could see a wrong spec but had no door to fix it), Products, Stock, Deal Lookup and Profitability, each landing pre-filtered on the item you were reading. Item Editor and Profitability now accept those pre-filled links.',
      'Spend & Cash closes the ring: item names in the price-drift and top-items tables now open that item’s hub page.',
      'Spotlight: pressing → on a Customer now expands their latest sales documents (with line previews), exactly as → on a supplier expands its PI/POs. Enter opens the document.',
      'Settings › Users: the permission table’s module names caught up with the menu renames (Purchasing, Finance, Insights). Labels only — nobody’s access changed.',
    ],
  },
  {
    at: '2026-08-10T09:00:00Z',
    title: 'Every page is searchable now — and a tidier dashboard',
    details: [
      'Spotlight (⌘I) now finds every screen in the app. A few that had no menu tile — the AI assistant (“Ask”), and the Menu, Lists and Terms tabs in Settings — were reachable by URL but not by search; they’re indexed now, so typing “ask”, “menu order”, “lists” or “terms” lands you there. As always, search only ever offers a door your role can actually open.',
      'On the dashboard, the “Next best step” card and “Month in motion” were cramped in a side rail next to a short action queue, leaving an awkward gap. The queue now runs full width with those two balanced in a row beneath it — nothing floats in half-empty space.',
    ],
  },
  {
    at: '2026-08-09T12:00:00Z',
    title: 'Dashboard: the company position at a glance, and an AI next-best-step',
    details: [
      'The dashboard now opens with the position strip — the four numbers that ARE the business: Cash (what the bank accounts hold, by the same math as the /banks statements), Owed to us (every open customer invoice, with the overdue slice called out), We owe (unpaid across active POs, with “goods already received” called out — this replaces the old Outstanding KPI tile; draft/cancelled POs and POs with no recorded exchange rate are excluded rather than mis-valued), and CCC — the runway (DIO + DSO − DPO on a 90-day basis, same rule as Profitability). Each tile appears only for roles that can see its module.',
      '“Month in motion” compares this month so far against the SAME days of last month — on the 9th you compare to the 9th, never to a whole month — for what was invoiced, collected, and paid out, with the swing in percent.',
      'A “Next best step” card asks the AI what it would do next, given the position, the month’s motion and the action queue — one proposed step and its economic consequence, refreshed once a day (or on demand with ↻). It reads only the numbers this page already shows for your role, and it proposes — you decide.',
    ],
  },
  {
    at: '2026-08-07T18:00:00Z',
    title: 'Menu reorganised — a Catalog section, and Insights for the numbers',
    details: [
      'Everything about the items you trade now lives in one place — a new Catalog group: Item Editor, Products, the Item Hub, Market Intel and Pricing. The item is the pivot of the whole business, so its screens are no longer scattered between Purchasing, Sales and Analytics.',
      'Analytics is renamed Insights and holds the decision dashboards — Profitability (GP, capital allocation) and Spend & Cash (cash cycle, FX, pricing intelligence). Purchasing is now the clean buy flow (deals, payments, suppliers, stock, receiving); Sales is the clean sell flow (customers, orders, invoices, delivery, after-sales, support letters).',
      'Finance keeps its own top-level menu, for one-tap access to bank accounts and transactions. Pages and links are unchanged — nothing moved, only where they sit in the menu — and you can still reorder any of it in Settings › Menu.',
    ],
  },
  {
    at: '2026-08-07T17:20:00Z',
    title: 'Spend & Cash header no longer overlaps on the phone',
    details: [
      'The Spend & Cash page shows its own “Updated …” stamp, so the global clock and online-users dot were doubling up and colliding with the Refresh button on a narrow screen. Those two are now hidden on this page, leaving the header clean.',
    ],
  },
  {
    at: '2026-08-07T17:00:00Z',
    title: 'Pricing intelligence — the right price, and a score for how close you are',
    details: [
      'The pricing lookup (Spend & Cash) now proposes an ideal sell price and scores your current one 0–100. It’s not cost-plus: the ideal is settled between the FX-adjusted cost floor, the competitor band from Market Intel, your target margin, and demand — so the number reflects whether the market says you’re too dear or too cheap, not just whether you’re above cost.',
      'The pricing score gates the way it should: below cost scores near zero, below the margin floor is capped low, dearer than every competitor reads “overpriced”, cheaper than the cheapest reads “underpriced” (money left on the table), and sitting at target margin inside the market band reads “well priced”. Each verdict says why.',
      'Two levers you asked for: an FX-risk % that raises the floor toward what the NEXT restock will cost (so a weakening rupiah lifts the price ahead of the cost), and a demand setting (strong/normal/weak) that positions you high or low in the market band. When even the floor sits above the whole market, it’s flagged “uncompetitive” — a supply-cost problem to renegotiate, not a discount to give.',
    ],
  },
  {
    at: '2026-08-07T16:00:00Z',
    title: 'Capital allocation — where the cash earns most, and where it must not go',
    details: [
      'Profitability now answers the real question: where should the company’s cash go for the most return, and — the point in a slow market — where should it NOT go. Each item gets a capital verdict: Deploy (put cash here), Hold, Trim (don’t add, let it run down), or Divest (free the frozen cash). The verdict is gated downside-first — below cost, dead stock, obsolete or weak-return items are pulled back before any item is deployed, because a trap that happens to score well is still a trap.',
      'The headline number is GMROI — return on cash: gross margin per rupiah of stock per year (shown as “2.3×”). It’s the one figure that compares “bang for cash” across any item; sort the new Capital column by it. A summary strip totals the cash working vs the cash frozen in items you shouldn’t allocate to, and “Deploy” / “⚑ Don’t allocate” filters give you each shortlist in a click.',
      'A Defensive mode toggle switches to slow-market thinking: it raises the return bar (a staple must clear a higher GMROI and actually be due to reorder before new cash goes in) and widens the traps (weak-return held stock becomes cash to pull back) — deploy less, protect more.',
    ],
  },
  {
    at: '2026-08-07T15:00:00Z',
    title: 'A “Buy now” board on Profitability — quality meets timing',
    details: [
      'The Item Score says WHAT is worth buying; the reorder engine says WHEN. Profitability now shows both together: each item that’s due for restock carries a badge — amber “reorder” (below its reorder point) or red “● order now” (a stock-out is projected before a PO raised today would even land) — with the suggested order quantity and days of cover on hover.',
      'A new “⚡ Buy now” filter combines the two axes into a shortlist: the items that are BOTH a good trade (Core or Solid) AND due to reorder right now. That’s the “what / how much / when to buy” question answered in one click. Same reorder engine as the Dashboard’s Stock alerts.',
    ],
  },
  {
    at: '2026-08-07T14:30:00Z',
    title: 'Item Score: honest bands, plus profit-per-day-of-cash',
    details: [
      'A top band now means good in ABSOLUTE terms, not just “best of a weak category”. Two reality checks override the rank: an item selling below cost can’t be Core or Solid (its action says “fix pricing before buying more”), and stock that hasn’t moved recently can’t be Core (“clear before restocking”).',
      'Profitability adds a “GP / locked day” column — gross profit ÷ DIO, i.e. the profit each item earns per day its cash sits as stock. It’s the single truest “is this worth restocking” number; sort by it to see which items work your cash hardest.',
    ],
  },
  {
    at: '2026-08-07T14:00:00Z',
    title: 'Item Score is steadier: smoothed momentum and confidence for thin data',
    details: [
      'Momentum now reads sales VALUE against the item’s TYPICAL 90 days (a smoothed average of the prior nine months), instead of unit count against the single prior quarter — so one lumpy B2B order no longer reads as a 300% surge or crash.',
      'Thin histories are handled honestly: an item with only a sale or two has its sales-driven factors pulled toward neutral (we shouldn’t sound confident about a fluke), and its chip carries a small “~” marker — hover shows “thin sales history”. As real sales accumulate the score firms up on its own.',
      'Both screens (Items and Profitability) now compute the score through one shared engine, so a given item always reads the same score on both.',
    ],
  },
  {
    at: '2026-08-07T13:00:00Z',
    title: 'Sort items by volume and what’s trending',
    details: [
      'The Items list now has a “Vol · 90d” column — each item’s sales value over the last 90 days, the item equivalent of 24-hour volume on an exchange, with a green/red arrow for demand growth vs the prior 90 days (and a “new” tag for a first sale). Click the header to rank items by recent volume, high to low.',
      'The sort menu adds two views: “Volume · 90d (high)” for the biggest movers, and “Trending (rising volume)” which floats items that are both selling well AND accelerating — the closest thing to an exchange’s trending board. Both read off the same sales data as the Item Score.',
    ],
  },
  {
    at: '2026-08-07T12:30:00Z',
    title: 'The Item Score now shows on the Items list too',
    details: [
      'The Item Score wasn’t only meant for the Profitability screen — it now has its own column on Items (Analytics › Items), right after the name. Sort by it (or pick “Item Score” in the sort menu) to put the best items to keep buying at the top; hover a chip for the seven factor scores and the suggested action.',
      'It’s the same score, same engine and same basis as Profitability — computed across the whole catalog so the category ranking is identical on both screens.',
    ],
  },
  {
    at: '2026-08-07T12:00:00Z',
    title: 'Item Score gains a seventh factor: cash cycle',
    details: [
      'The Item Score now also weighs how fast each item turns its cash — its days inventory outstanding (stock value ÷ daily COGS). An item that sits on the shelf for months ranks below one that cycles in weeks, so the score leans toward what keeps the cash conversion cycle short. (The inventory leg is the part of the cycle an item actually drives; DSO and DPO are customer- and supplier-level and stay on the company CCC strip.)',
      'Its weight is set alongside the others in Settings › Defaults, defaulting to 15.',
    ],
  },
  {
    at: '2026-08-07T11:30:00Z',
    title: 'Item Score — one 0–100 number for “what to keep buying”',
    details: [
      'Profitability now scores every item 0–100, GuruFocus-style: each item is ranked against others in its OWN category on six factors — sales-volume share, gross margin, momentum (demand growth), lead time (shorter is better), position (is the trade already in profit) and consistency (repeat sales, cost stability, still-current model). The blend lands in a band — Core, Solid, Watch or Reduce — with a plain suggested action next to it (“keep stocked — reorder on the point”, “reduce / clear — free the cash”). A superseded item is never told to restock.',
      'The Score column sorts like the rest; hover any score to see the six factor scores and the action behind it. Two new filters — Core buys and Clear / reduce — turn the table straight into a shortlist. Every input is already measured (margin and position from delivered GP, lead time from PO→receipt, momentum from the last two 90-day windows, cost stability from receipt costs, successor from item links).',
      'How much each factor counts is yours to set in Settings › Defaults — the weights need not add to 100, and the share each carries is shown as you type.',
      'This is the first of the item-economics decision aids; “how much to buy” (order quantity from demand variability) and “when to buy” (reorder timing, FX and price momentum) build on it next.',
    ],
  },
  {
    at: '2026-08-07T10:00:00Z',
    title: 'Sort the Suppliers list by any column',
    details: [
      'Every Suppliers column header now sorts — Code, Supplier, Quotes / POs, Purchased and Outstanding. Click a header to sort by it, click again to flip ascending/descending; the arrow shows which is active. The list still opens on the biggest spender, as before.',
    ],
  },
  {
    at: '2026-08-07T09:00:00Z',
    title: 'The Chinese-yuan currency is now CNY everywhere, not RMB',
    details: [
      'Every place that named the Chinese yuan “RMB” now uses the ISO code “CNY” — the currency dropdown on quotes, POs and bank accounts, the market-rate strip, competitor-price handling and the cost calculators. Existing quotes, POs, line items and exchange-rate history were migrated in place, so nothing needs re-entering; the numbers are unchanged, only the code.',
      'A nice side effect: supplier quotes priced in yuan now share the exact code (CNY) with the live market-rate feed, so the reference rate lines up instead of sitting under two different names.',
      'PDF import still reads supplier documents that write “RMB” or “¥” and records them as CNY.',
    ],
  },
  {
    at: '2026-08-07T08:00:00Z',
    title: 'Drag to reorder the menu — groups and the entries inside each — and Finance stands on its own',
    details: [
      'The Sell menu group is now named Sales.',
      'Finance is its own section again in the wordmark dropdown and the phone’s More sheet — it had lost its heading and looked like the tail of Sales. Its heading is back, so it reads as a standalone group.',
      'Settings › Menu is now drag-and-drop: grab a group and drop it where you want, and open a group to drag the entries inside it — e.g. put Payments above New Deal in Purchasing, or Sales Orders first in Sales. Drop above or below a row to land exactly there. The arrows still work for touch and keyboard. Group order and entry order both land across the whole menu the moment you save, and Reset to default clears both. As before, a saved order can never hide a module: an entry added in a later release keeps its shipped place automatically.',
    ],
  },
  {
    at: '2026-08-07T07:00:00Z',
    title: 'The Finance menu is just “Finance”, and you can set the menu order',
    details: [
      'The Finance group held a single entry that read “Finance Banks” on the desktop bar — it now reads simply “Finance” everywhere (it still opens the bank accounts and cash position; searching “banks” still finds it).',
      'New Settings › Menu: put the daily menu groups — Purchasing, Sell, Finance, Analytics, Projects — into the order you want, with up/down arrows and a Reset to default. Home always leads and Admin (Pricing, Settings, Import & Export) always sits last, so neither moves. The change lands across the wordmark dropdown, the desktop bar and the phone’s More sheet the moment you save; each role still only sees the groups it may open.',
    ],
  },
  {
    at: '2026-08-07T05:30:00Z',
    title: 'Design the whole solar system inside the sales quotation',
    details: [
      'New “⚡ Design system” on the sales quote, next to the mounting designer: a three-step wizard — context (on-grid / off-grid / hybrid, the panel, the roof), then the PLN connection or the load table, then review. It runs the same Smart Solar BoM v7 engine the golden tests pin to the standalone calculator.',
      'On-grid: pick the PLN capacity (1300 VA – 53 kVA or custom) and the DC/AC ratio — the engine takes the largest inverter that fits the connection and sizes the array. Off-grid/hybrid: type the loads (watts, hours, qty; motors count double for surge) — the engine sizes the inverter with its 1.25× margin, the battery bank from autonomy and chemistry (DoD 80% lithium / 50% lead-acid), and the array from the sun hours.',
      'The review shows everything before anything lands: the picked inverter, battery bank (strings × series, usable kWh) and array, every structure and balance-of-system line resolved to real catalog items at this customer’s tier, live stock, string-limit and rail warnings, and the system total. Only calculator-ready, visible items are ever offered.',
      'Applying inserts ordinary editable lines stamped with a design role, so Regenerate replaces exactly what the engine created and never a hand-typed line. The wizard’s answers are stored on the quote and come back on reopen — regenerate means “same questions, current catalog”, not “start over”.',
    ],
  },
  {
    at: '2026-08-07T03:30:00Z',
    title: 'Spec proposals read battery names properly — and 76 items got their specs filled',
    details: [
      'The Spec Readiness proposals now understand how batteries are actually named: “51.2V/314Ah” reads as the 48 V bus class (the calculator sizes by bus, so a 51.2 V pack now fits a 48 V inverter instead of being skipped), “LFP2.56KWH” fills the energy directly, and “12V/7,2Ah” with a comma-decimal parses too. Energy always comes from the voltage as written, so a 51.2 V × 205 Ah rack is 10.5 kWh, not 9.8.',
      'Grid-tie phase guessing got honest: 20 kW+ units default to three-phase (nobody makes them single-phase), “3P” in a name is recognised, and mid-size unmarked units (8–20 kW) get no guess at all rather than a wrong one. An AC voltage like “220/380V” on a PCS is no longer misread as a battery bus.',
      'With the smarter reader, the standing proposals were accepted across the catalog: 76 items now carry specs straight from their names and the ICA calculator database. Batteries jump from 3/25 to 19/25 calculator-ready, inverter-chargers from 0 to 5/46. What remains is blocked on datasheet-only numbers (PV max Voc and the like) — the per-column bulk fill on Spec Readiness is built for exactly those.',
    ],
  },
  {
    at: '2026-08-07T01:10:00Z',
    title: 'The Buy menu is now PURCHASING, and its workspaces are listed by name',
    details: [
      'The menu group “Buy” is renamed Purchasing, and its five workspaces now appear directly instead of hiding behind one entry: Item Editor, New Deal, Payments, Deal Lookup and Market Intel — each opens straight on its own tab. Suppliers, Stock and Receive Goods stay in the group.',
      'Payments moves here from Finance rather than appearing twice; Finance keeps Banks. The menu highlight now follows the tab you are actually on, and the phone’s bottom bar still finds Purchasing.',
    ],
  },
  {
    at: '2026-08-06T06:40:00Z',
    title: 'Spec Readiness — the workbench that unlocks the system calculator',
    details: [
      'New screen (Analytics › Spec Readiness, or search “specs”): one row per item, one column per spec the calculator actually needs, and a progress bar per category showing how close each is to being sizeable. Today: charge controllers 46/72, on-grid inverters 8/23, PV modules 5/11, batteries 3/25, inverter-chargers 0/46.',
      'It proposes rather than asks. Blanks are pre-filled from the ICA calculator’s own database when it knows the model, otherwise read out of the item’s own name — “EPEVER ELS3K-E 3kW/48V” yields 3000 W and a 48 V bus, “DEYE SUN-5K” yields 5000 W. Proposals show dashed blue and explain themselves on hover; nothing is written until you save, because a wrong spec is worse than a missing one.',
      'Accepting the proposals takes batteries from 3/25 to 14/25 on its own. The rest are blocked by datasheet-only numbers a model name cannot carry (PV max Voc, Voc STC) — so every column has a fill-the-whole-column box: type the value once, apply it to every blank on screen. Those values are usually constant across a product family, which turns the 46 inverter-chargers into about one column of typing.',
    ],
  },
  {
    at: '2026-08-06T05:55:00Z',
    title: 'Mounting designer: only real mounting brands, and fields say who fills them',
    details: [
      'The mounting system list was drawing on every category the designer had loaded, so cable and connector brands (JEMBO, JJLAPP) appeared as “mounting systems”. It now builds from the Mounting category alone — every part this calculator sizes (rail, splice, clamps, supports, grounding) is catalogued there. Cable and MC4 are balance-of-system and belong to the full system calculator, not this one.',
      'First time you open it, the designer now starts on the MIBET MD family rather than “Any system”; your own choice still wins and is remembered.',
      'Fields now say who is responsible for them: white with a solid border = yours to fill; amber = still needed before anything can be sized (panel, dimensions, a custom rail length); dashed and dimmed with an “auto” label = filled from the catalog item or worked out by the engine (panels per row), so nobody wastes time typing into them.',
    ],
  },
  {
    at: '2026-08-06T05:30:00Z',
    title: 'Smart Solar BoM v7 sizing engine ported (on-grid, off-grid, hybrid)',
    details: [
      'The full system calculator now lives in the app as tested code: on-grid sizes the inverter against the PLN connection and the array by DC/AC ratio; off-grid and hybrid size the inverter from the load table (continuous ×1.25, inductive loads counted at double for surge), the battery bank from the inverter’s bus voltage and the days of autonomy at the right depth of discharge, and the array from daily energy ÷ peak sun hours ÷ system losses. String length and count are validated against the inverter’s real Voc and MPPT limits, and it warns when an array needs more strings than the inverter accepts.',
      'Verified the same way as the mounting engine: five scenarios were run through the HTML calculator in headless Chromium — including the exact component database it ships with — and its bills of materials are pinned as the expected values. 45 tests green.',
      'The structure is not re-derived: v7’s mounting block is v11’s, so the system engine calls the mounting engine. One set of rules, one set of tests.',
      'Not wired to a screen yet — that comes next, and needs the inverter and battery specs filled in first (today 0 of 46 inverter-chargers carry the specs a calculator can size from).',
    ],
  },
  {
    at: '2026-08-06T04:45:00Z',
    title: 'Mounting designer builds from ONE system — MIBET MD, T-slot rail',
    details: [
      'New shortlist at the top of the designer: pick the mounting system (MIBET MD, MIBET MA, SOEASY…) and the rail profile (T-slot / Symmetric). Only that family’s parts can enter the bill of materials, so a quote can never mix an MD clamp onto an MA rail. Defaults to MIBET MD + T-slot and remembers your choice; the design saves it, so a regenerate rebuilds from the same shortlist.',
      'The rail-length dropdown now offers the lengths actually on the shelf for the chosen system — MD T-slot gives 1340 / 2490 / 3650 / 4610 / 4850 / 4900 mm instead of a fixed pair — and warns if the system carries no rail in that profile. The profile filter applies to the splice kit too, since a T-slot rail takes the T-slot splice.',
      'Fix found while wiring this up: clamps are catalogued as FIT RANGES (“35-39”, “30/33”, “30-34/50”), and the resolver was matching sizes exactly — so a 35 mm panel silently failed to find the MD 35-39 mid clamp and fell back to a hand-priced line. Ranges and either/or sizes are now understood: a dash spans, a slash lists.',
    ],
  },
  {
    at: '2026-08-06T04:10:00Z',
    title: 'Sales quotations can size a system, not just list products',
    details: [
      'New “⚙ Design mounting” button on the quotation: answer the array questions (panel, how many, rows, rail length, gap, roof/ground/flat, portrait/landscape) and the ICA mounting calculator v11 sizes the whole structure — rails, joints, end and mid clamps, supports, grounding clips and lugs.',
      'The bill of materials arrives as REAL catalog items at THIS customer’s tier price, with live stock per line, before anything is inserted. A 35 mm clamp can only resolve to a 35 mm clamp; anything the catalog cannot serve lands as a clearly flagged free-text line instead of blocking the quote. Items hidden from customer-facing pickers are never offered.',
      'Panels come from the catalog by name when their specs carry dimensions (the calculator’s five ICA presets remain for modules not yet specced), so the numbers fill themselves.',
      'The engineering warnings come across too: edge spacing under 25 mm is called structurally risky, a barely-used extra rail is flagged as waste, and asking for more rows than panels adjusts itself and says so.',
      'Generated lines are tagged, so “regenerate” after changing the array replaces only the calculator’s own lines — anything you typed yourself survives untouched. The design is saved with the quotation, so next month it can still be explained.',
      'Under the hood: the engine is a line-for-line port of the calculator, and the project now has tests — 22 of them, 8 pinned to values read out of the HTML app itself, so the quote and the calculator can never quietly disagree.',
    ],
  },
  {
    at: '2026-08-06T03:20:00Z',
    title: 'Surat Dukungan prints on one page, on your letterhead paper',
    details: [
      'The letter now leaves a blank band at the top for pre-printed letterhead stock — 30 mm by default, and the print screen lets you pick 20 / 30 / 40 / 50 mm, or “plain paper” to print our own letterhead instead. Your choice is remembered.',
      'The whole document is tuned to fit a single A4 sheet, signature block included — verified at five materials and three clauses. A longer letter is scaled down automatically rather than spilling onto a second page, and the print screen tells you the fit (“Fits one page · 92%”). If it is too long even at the smallest size, it says so instead of quietly printing two pages.',
    ],
  },
  {
    at: '2026-08-06T02:55:00Z',
    title: 'Hidden items stay out of Surat Dukungan',
    details: [
      'An item set to Cost Basis → Hidden is already kept out of the Project Quote picker; it is now kept out of support letters the same way. Hidden items no longer appear in the letter’s catalog search (41 items today), and a brand disappears from the Merk suggestions once every item carrying it is hidden — COLAN, ICA and VOLTRONIC drop off, while ICA SOLAR and SOLARMAN stay because they still have visible items. A brand line reused from an older letter is dropped too if one of its brands has been hidden since.',
      'The rule now lives in one place and both screens read it, so hiding an item takes effect everywhere at once. Letters already issued are untouched — their item text is a snapshot of what was signed.',
    ],
  },
  {
    at: '2026-08-06T02:35:00Z',
    title: 'Links light up instead of underlining · Surat Dukungan remembers every field',
    details: [
      'One link behaviour app-wide (owner’s call): links brighten on hover, they never underline. The mixed treatment is gone from Sales Orders, Products, the Item hub, Purchasing, Deal Lookup, the Item Editor, Proposals and the sign-in screen — document numbers, customer names and inline links all react the same way now. Printed PDFs keep their own typography.',
      'Surat Dukungan: every repeated field now autocompletes from the letters already written — project, end user and its address, signatories and titles, place, brands, and the material rows (Nama Barang · Tipe · Garansi). Type a project you have backed before and its tender owner and address fill themselves, so backing several resellers into the same tender is one field of typing.',
    ],
  },
  {
    at: '2026-08-06T02:10:00Z',
    title: 'Fix: the customer search in Surat Dukungan would not accept typing',
    details: [
      'The customer and catalog pickers in the New Surat Dukungan form ignored what you typed — the list opened but every keystroke was wiped. The search box resets whenever its option list is rebuilt, and the form was rebuilding that list on each keystroke. Both pickers now hold a stable list, so typing filters normally. The same hardening went into the shared form renderer so no other picker can develop the fault.',
      'Same pass: clearing the customer no longer erases the company name and address already typed on the letter; the draft header shows the exact number the letter will get (“next is 002-ISL-SD-VIII-2026”); the fee field shows grouped digits; two admins saving at the same moment can no longer collide on a number; and Delete is a two-step button rather than a browser pop-up.',
    ],
  },
  {
    at: '2026-08-06T01:40:00Z',
    title: 'Surat Dukungan — support letters become a module, not a duplicated file',
    details: [
      'New sell-side screen (Sell › Support Letters): write the Surat Dukungan that backs a reseller entering a tender. Pick the customer and the standard clauses, the addressee block, the numbering and the letterhead are already there — no more opening last month’s letter and overtyping the names.',
      'Everything connects: the supported company comes from Customers (its signatory and address prefill from the CRM contact), the materials come from the item master, and each item’s Garansi is the structured warranty you set in Products or the Item Editor — a letter can no longer promise a warranty the catalog disagrees with. The handling salesperson defaults to the customer’s account manager, and the author is stamped automatically.',
      'Numbering follows the paper: 013-ISL-SD-VII-2026, restarting each January. The Rp 300.000 administration fee is tracked on the letter — one click marks it received and flips the letter to Issued, and the list can show just the ones still waiting on payment.',
      'Duplicate turns an existing letter into the next one in a click: same customer, items and clauses, empty project and end user — the only two things that genuinely change.',
      'The list is the project register: search suggests as you type (number, customer, project, end user), every column sorts both ways, and it filters by status, customer, sales, fee and date. A summary line counts the projects backed and the resellers supported.',
      'Print → Save as PDF produces the letter itself; a customer’s profile now lists the Surat Dukungan issued to them (replacing the stale “no after-sales module yet” placeholder).',
    ],
  },
  {
    at: '2026-08-06T00:55:00Z',
    title: 'Products list: every column sorts',
    details: [
      'Description, Incoming, Warranty and Sheet join the sortable columns — every header now click-sorts, and a second click flips ascending/descending (▲/▼ shows the direction). Warranty sorts by actual period length (10 years > 18 months > 90 days), items with only a legacy note group after those, no warranty last. Sheet sorts items with a datasheet first.',
      'The phone layout’s sort dropdown gains the same options, each in both directions.',
      'Header titles all sit on one baseline again: only Stock keeps its “Live/Physical” second line, and the rest of the sorting notes moved into hover tooltips.',
      '“Quote mode” is now “Text quote mode”, and the panel reads “WhatsApp text quote” — it builds a message to paste into a chat, it never creates a Sales Quotation document. The tooltips say so too.',
    ],
  },
  {
    at: '2026-08-06T00:35:00Z',
    title: 'New Deal on phones: the Items section announces itself',
    details: [
      'On desktop the column headers separate the line items from the header fields; phones had nothing — the first item card blended straight into Document URL. Mobile now gets an “Items” section title above a divider, and every card carries its own “Item 1 / Item 2” header with the remove ✕ up there instead of floating in the footer. The line total appears (labeled) only once the line has an amount.',
    ],
  },
  {
    at: '2026-08-06T00:15:00Z',
    title: 'After-sales cases carry a warranty verdict',
    details: [
      'Every case now states the answer directly: an “In warranty” / “Out of warranty” / “Partly in warranty” badge on the case row itself (compact and card layouts), computed from the linked items’ structured warranty against the delivery (or invoice) date. The badge carries the tightest clock — e.g. “In warranty · 9.8 years left”.',
      'The expanded case keeps the per-item detail: each part’s period, start date, and ✓ remaining / ✕ expired with the end date. Items without a structured warranty still show the judge-by-both-clocks note — set the warranty in Products or the Item Editor and the verdict appears.',
    ],
  },
  {
    at: '2026-08-05T23:55:00Z',
    title: 'Stock alerts on the Dashboard · New Deal is phone-friendly · smarter Item Editor filters',
    details: [
      'The Dashboard gains a dedicated Stock alerts section: Shortages (committed orders that cannot ship — red, with the waiting order numbers one click away) and Reorder points (amber, with the suggested order qty and a New PO shortcut). Same engines as /stock, so fixing it there clears it here.',
      'New Deal on phones: line rows are tidy cards — catalog + description full-width, Qty · Price · Currency on one row, line total and remove ✕ sharing the footer. The card title keeps its own line with the PDF/Clear buttons beneath, and Save goes full-width.',
      'Item Editor: the Unused filter no longer flags items that sit on an EPC proposal or a sales document — “unused” now really means used nowhere. And a new Reorder quick-filter shows exactly the items at their reorder point, with the live count on the button.',
    ],
  },
  {
    at: '2026-08-05T23:40:00Z',
    title: 'One-form New Deal · Reorder alerts · structured warranties · doc numbers open Deal Lookup · “newer version” tags',
    details: [
      'New Deal (Purchasing): header and line items are ONE card with ONE save — no more Step 1 / Step 2. Quote-only writes the quote + its lines; Quote + PO writes both documents from the same rows (price on the quote = cost on the PO). A PDF upload prefills everything, components auto-matched; a failed save keeps your typing.',
      'Stock Reorder Alerts: the Dashboard queue and /stock now warn BEFORE a shortage exists. Alert when live + incoming ≤ the reorder point = 90-day outbound demand × measured lead time (Deal Lookup’s PO → receipt number) + a safety buffer (25% of lead, min 7 days). Red = at the current rate, stock runs out before a PO raised today could arrive. Each alert suggests an order qty (lead + safety + a month of runway) with one-click paths to the item and New PO.',
      'Warranties are structured now: value + unit (Years default, Months/Days selectable), Product warranty and Performance warranty separately (PV modules: the claimable repair period vs the output guarantee). Entered in the Item Editor’s edit row or the Products expanded row; shown on Products, the item hub and CSV export.',
      'After Sales computes the warranty clock itself: each case item linked to the catalog shows its product warranty running from the delivery (or invoice) date — “✓ 8.2 years left · until 03 Aug 36” or “✕ expired 3 months ago”. No structured warranty set → the both-clocks note stays.',
      'Every Quote / PI / PO number is a link into Deal Lookup — payment status, item forensics, PO cash cycle, pricing intel, goods receipt — opening in a new tab like every document link.',
      'Superseded items say so everywhere: an amber “↑ Newer version” tag with a link to the successor appears on the item hub header, the Products list, and sales quote lines that still point at the old model.',
      'Fix: the stray scrollbar beside the item hub’s tab row is gone.',
    ],
  },
  {
    at: '2026-08-05T22:38:00Z',
    title: 'Full rupiah everywhere · GP on every Sales Order (owner) · customer links on the Sales list',
    details: [
      'Money always shows FULL digits now — no more “Rp 2,0M” or “IDR 21,55B” anywhere: Dashboard, Analytics (Items, Profitability, Position), Spend & Cash, Stock, Banks, Invoices. Where a full figure is wider than its tile the digits shrink to fit instead of wrapping or truncating, so phones show the same complete number.',
      'Owner-only, Dolibarr-style margins on the sales document: every line linked to a costed catalog item shows its est. GP and margin % (at the current moving-average landed cost), and the totals card adds Est. COGS + Est. gross profit for the whole order. Lines without a landed cost are excluded and counted, so a partial estimate says so. Other roles see nothing — the cost column is not even fetched for them.',
      'Sales Orders list: the customer name is now a link — opens that customer’s profile in a new tab; clicking anywhere else on the row still expands the preview.',
      'Fix on the way: the sales editor’s live-stock figure summed only one warehouse per item; it now sums all warehouses, matching /stock.',
    ],
  },
  {
    at: '2026-08-05T04:02:00Z',
    title: 'My Spotlight — personal search settings · who’s online, live',
    details: [
      'Spotlight gains a ⚙ settings panel (bottom-right of the palette): switch whole sections on or off — sell side, after-sales, buy side, EPC, items, pages. Personal per browser: a sell admin can keep their palette purely sell-side, and switched-off sections are not even loaded. Also there: recents on/off + clear history, and the new filter-token hint row (tap “po”, “inv”, “cust”… to learn the shortcuts).',
      'The header now shows a green “who’s online” counter next to the clock — everywhere, like the EPC proposals presence but app-wide. Click it to see each signed-in colleague and the exact screen they are on right now (“Sales · SO-20260803-0002”), and open that screen yourself with one click. Live, no refresh, built to handle 30+ concurrent users.',
    ],
  },
  {
    at: '2026-08-05T01:39:00Z',
    title: 'Sales Orders: compact really is compact on the phone',
    details: [
      'The Compact layout previously only tightened the desktop table — phones still got tall stacked cards. Compact rows are now one line on mobile too: code · customer · status · amount, with the payment bar and date waiting in the expansion. Card layout keeps the roomy stacked view.',
    ],
  },
  {
    at: '2026-08-05T01:26:00Z',
    title: 'Decimal quantities print correctly — 0.5 kg stays 0.5 kg',
    details: [
      'Quantities on printed documents were rounded to whole numbers for DISPLAY (0.5 became 1 on the PDF) even though the stored value and all totals used the real 0.5. Fixed on the EPC proposal PDF, the sales quotation/invoice print, and the Surat Jalan: whole numbers stay whole, fractions keep up to 3 decimals.',
      'Internal screens follow the same rule (customer profile’s most-ordered items, after-sales part counts). Nothing needs re-entering — existing documents already hold the exact figures; reprint and the correct quantity shows.',
    ],
  },
  {
    at: '2026-08-05T00:24:00Z',
    title: 'Drafts get their own section under the Sales Orders list',
    details: [
      'The live pipeline (PQ/SO) and unfinished drafts are no longer mixed: drafts sit in their own box below the list, with a Select-All checkbox and the Delete action in its header. The main list loses the checkbox column entirely — clean rows, aligned numbers.',
      'The Stage filter drops the Draft option (drafts always have their section); it now toggles Quote (PQ) / Order (SO) over the live list. Search and the period range still apply to drafts too.',
    ],
  },
  {
    at: '2026-08-04T23:52:00Z',
    title: 'Sales list: numbers back in column, never wrapping',
    details: [
      'Every row now reserves the draft-checkbox slot, so DQ/PQ/SO numbers align whether or not a row is selectable; the Number column widened so a code with badges never breaks onto two lines.',
    ],
  },
  {
    at: '2026-08-04T23:40:00Z',
    title: 'Sales Orders: Quoted / Ordered / Delivered totals · stage filter · draft cleanup',
    details: [
      'The period totals now read the lifecycle: Quoted (live PQs, sky), Ordered (SO onward, violet), Delivered (fully shipped, emerald) — Received left the strip (it lives in the Payment column and Invoices). All three follow the selected period and filters.',
      'New Stage filter: show only Drafts (DQ), Price Quotes (PQ) or Orders (SO).',
      'Drafts can be bulk-deleted: tick the checkbox that appears on DQ rows, then Delete → Confirm. Only drafts are selectable — a PQ/SO cannot be deleted here; to unwind an SO, revert or cancel its invoices and delivery orders first.',
    ],
  },
  {
    at: '2026-08-04T23:32:00Z',
    title: 'Lifecycle codes verified on every list',
    details: [
      'Audit of the DQ/PQ/SO codes: Invoices and Delivery lists, the After Sales case panel, Accounts Receivable rows on the customer profile, the editor’s price-history popover, and the Surat Jalan reference line now all derive the lifecycle code. Searching by PQ-/DQ- also matches on Invoices and Delivery. EPC proposals keep their own Q- numbers by design.',
    ],
  },
  {
    at: '2026-08-04T23:29:00Z',
    title: 'SQ becomes PQ — Price Quote',
    details: [
      'The quote-stage code now reads PQ (Price Quote) instead of SQ, so it can never be confused with SO even at a glance: DQ → PQ → SO. Applied across the Sales Orders list, editor, customer profile, After Sales and the printed quote (including the Ref. Penawaran line on invoices).',
      'Stored numbers are unchanged — searching an old “SQ-…” reference still finds the document.',
    ],
  },
  {
    at: '2026-08-04T23:10:00Z',
    title: 'DQ, SQ and SO each get their own colour',
    details: [
      'Document codes are colour-coded so SQ and SO can never be misread: DQ grey (unfinished), SQ sky blue (offer out), SO violet (confirmed order — same violet as the status chip). Cancelled and rejected documents fade out. Applied on the Sales Orders list and the customer profile.',
    ],
  },
  {
    at: '2026-08-04T23:03:00Z',
    title: 'Document codes follow the lifecycle: DQ → SQ → SO',
    details: [
      'A draft shows as DQ-…; validation turns it into SQ-… (Sent stays an SQ — it is a status, not a new document); confirming the order shows the SO-… number. The list, the editor header, the browser tab and the customer profile all follow. Stored numbers are untouched — the code is derived, so history and links never break.',
      'The menu entry is now “Sales Orders” (searching “sales” still finds it), and the list’s column headers sort on click — ascending, click again for descending — on Number, Customer, Status, Payment, Grand Total and Updated.',
    ],
  },
  {
    at: '2026-08-04T22:48:00Z',
    title: 'Description library: the Duplicates view explains itself',
    details: [
      'The Duplicates filter now opens with a plain-language explainer: what a near-duplicate is, what clicking “~N similar · merge” does (unify the spelling everywhere, histories join, prices never change), and when to leave rows alone.',
    ],
  },
  {
    at: '2026-08-04T10:20:00Z',
    title: 'Stored quote → PO: carried items are editable before saving',
    details: [
      'The carried-items panel is no longer read-only: untick lines, change quantities or unit costs right there — the PO receives exactly what the panel shows when you save. Partial orders and renegotiated prices no longer detour through Deal Lookup.',
      'The stored quote itself is never rewritten — it stays the record of what the supplier offered.',
    ],
  },
  {
    at: '2026-08-04T10:14:00Z',
    title: 'Comparables: link many at once · successors show direction',
    details: [
      'Adding comparable links is batch now: before you even type, the picker lists every item in the SAME CATEGORY — tap to tick as many as you want (chips stack up), search the whole catalog for the rest, one save links them all.',
      'Successor links are directional: when creating one you say which replaces which, and the linked cards show “Successor ↑” (replaces this item) vs “Predecessor ↓” (older model) instead of one ambiguous badge. Existing successor links may need re-creating in the right direction.',
      'Normalized links in a batch take each item’s Wp/kWh value right on its chip.',
    ],
  },
  {
    at: '2026-08-04T10:09:00Z',
    title: 'New Deal — the Purchase Orders tab retires',
    details: [
      'Supplier Quotes is now NEW DEAL: one form for every buy-side entry — a price quote alone, PI + PO in one save, or raising the PO for a stored quote.',
      'The Purchase Orders tab is gone. Old links land on New Deal; Deal Lookup’s “+ Create PO” and the “Raise its PO →” banner open the form with the stored quote preselected and the header prefilled — type the PO number, save.',
      'Searching “purchase order”, “supplier quotes” or “PI” in Spotlight still finds it. PO line amendments live in Deal Lookup.',
    ],
  },
  {
    at: '2026-08-04T10:03:00Z',
    title: 'Quote + PO reaches full PO parity',
    details: [
      'The violet PO section gains Incoterms, Ship Via, Freight and PO Terms (terms prefilled from Settings) — everything the old PO form asked for now lives in the one combined form.',
      'Picking a Stored Quote shows its line items immediately in a violet panel — you see exactly what will carry onto the PO before saving, no Import click needed.',
      'Mode-switch safety: a quote-only save now strips any PO fields lingering in the shared draft.',
    ],
  },
  {
    at: '2026-08-04T03:57:00Z',
    title: 'Stored quote → PO, inside the same form',
    details: [
      'Quote + PO mode gains a Stored Quote selector: pick a quote entered earlier and the whole shared header prefills, PO date jumps to today, and only the PO # is left to type.',
      'On save the quote flips to Accepted, the PO is raised, and the quote’s items carry across automatically (price → cost). Item changes? Amend the PO lines in Deal Lookup.',
      'It also warns if that quote already has a PO. No more separate PO form for processing a stored quote.',
    ],
  },
  {
    at: '2026-08-04T03:41:00Z',
    title: 'Quote modes mean what they say',
    details: [
      'Quote only: stores price quotes, full stop — no PO is ever created or written to in this mode.',
      'Quote + PO: the straight PI → PO pipeline. The quote lands as Accepted automatically (ordering against it IS accepting it), so the Status field disappears — one less thing to fill.',
      'The card titles follow the mode — “Quote + PO Header” and “Quote + PO Items” when both documents are being recorded. Drafts survive switching modes.',
    ],
  },
  {
    at: '2026-08-04T03:36:00Z',
    title: 'Quote items mirror to the linked PO — always',
    details: [
      'Line items entered for a quote now copy onto its linked PO whenever that PO has no lines yet — combined Quote + PO save, after a page reload, or via the classic Create PO → flow. Quote price becomes PO cost; a PO that already carries lines is never touched.',
    ],
  },
  {
    at: '2026-08-04T03:33:00Z',
    title: 'Quote-mode selector steady on mobile',
    details: [
      'The Quote only / Quote + PO buttons no longer wrap onto two lines on a phone — the explainer caption moves to its own line instead of squeezing them.',
    ],
  },
  {
    at: '2026-08-04T03:32:00Z',
    title: 'EPC proposals list fits the phone again',
    details: [
      'The compact rows carried fixed-width amount and date columns that overflowed a phone screen and dragged the whole page sideways. On phones the amount now sizes itself and the date steps aside; from tablet up the aligned columns are unchanged.',
    ],
  },
  {
    at: '2026-08-04T02:02:00Z',
    title: 'Quote entry: mode chosen up front, PO fields in violet',
    details: [
      'The Supplier Quote form now opens with a “Quote only / Quote + PO” selector — the choice is remembered, so your usual mode is preselected next visit.',
      'In Quote + PO mode the three PO fields wear a violet border and label, so what belongs to the PO is visible at a glance; shared fields stay standard.',
    ],
  },
  {
    at: '2026-08-04T01:36:00Z',
    title: 'Quote + PO in one save — fill the shared fields once',
    details: [
      'New “+ PO in one go” toggle on the Supplier Quote form. Off: the plain quote form, exactly as before. On: three extra fields (PO #, PO date, estimated rate) and ONE save creates the quote and its linked PO — supplier, company, currency, value and PI details copied across, PO date defaulting to the PI date unless you set another.',
      'The exchange rate auto-fills from what payments on this supplier’s past POs actually implied when left empty; IDR needs none.',
      'Step 2 items are typed once and land on BOTH documents (quote price = PO cost), with the quote↔PO link already in place for Deal Lookup and payments.',
    ],
  },
  {
    at: '2026-08-04T01:30:00Z',
    title: 'Sales: New Quote joins the toolbar · Deal Lookup columns sort',
    details: [
      'The New Quote button moved from the header corner to the start of the Sales toolbar — same position and ghost style as After Sales’ New Case.',
      'Deal Lookup’s table view: every column header (PI #, Supplier, Date, Stage, Total, Paid, Outstanding) now sorts on click — once for ascending, again to flip. Dates and amounts start biggest-first, text columns A→Z.',
    ],
  },
  {
    at: '2026-08-04T01:22:00Z',
    title: 'After-sales rows link their documents without expanding',
    details: [
      'Collapsed case rows now show the SO, invoice and DO numbers as quiet clickable links (new tab) — compact rows show one of each with a “+n” for the rest, card rows show them all.',
    ],
  },
  {
    at: '2026-08-04T01:06:00Z',
    title: 'After Sales: New Case moves left, ghost-styled',
    details: [
      'The New Case button left the header’s far corner for the start of the toolbar, restyled as a slim outlined button matching the rest of the design.',
    ],
  },
  {
    at: '2026-08-04T01:04:00Z',
    title: 'After-sales cases expand into a warranty overview',
    details: [
      'Clicking a case now expands it in place (like the Sales list) instead of jumping straight into editing: sales order, every invoice and delivery order (all linked, new tab), the items involved, and any repair quotes.',
      'Each invoice and delivered DO shows its running age — “13.4 months running” from the issue date and the delivery date — the two clocks the warranty judgement runs on. No automatic verdict: after-sales decides.',
      'Collapsed rows now say WHAT is being repaired: the subject, or failing that the items involved — no more bare “Repair” chips.',
      'Sales quote editor: the Notes/terms box now aligns edge-to-edge with the totals card.',
    ],
  },
  {
    at: '2026-08-04T00:16:00Z',
    title: 'After-sales quotes — repairs & replacements, one quote system',
    details: [
      'A case can now raise its own quotes: “+ New quote” on the case opens the full Sales Quote editor with the customer pre-selected and the quote linked to the case. It is a real sales quote — free-text lines, revisions, print, and the SO → invoice → payment pipeline for billable work all come with it.',
      'The case shows every quote raised for it (number, status, value); the quote carries an orange “Service · CASE-x” badge, and service quotes are tagged SVC in the Sales list.',
      'The Description Library has a new After-sales section for repair and component-replacement texts. Both sections feed the same item picker: on a service quote the after-sales texts (SVC) surface first, on a normal quote last.',
    ],
  },
  {
    at: '2026-08-04T00:02:00Z',
    title: 'After-sales case form: searchable pickers · items from the order',
    details: [
      'Customer and Sales Order are now searchable comboboxes (same as the Payment pickers) — type to find, instead of scrolling a 489-entry dropdown.',
      'When a sales order is selected, its own line items appear as one-click chips under Items Involved — click to log the exact item that came back, already linked to the catalog. Free search stays for anything else.',
    ],
  },
  {
    at: '2026-08-03T23:53:00Z',
    title: 'PDF upload lives in the form headers',
    details: [
      'The Upload Quote/PI PDF and Upload PI/PO PDF banners are gone. Each is now a small button at the right end of the Step-1 form’s own title row — exactly matching the items form’s Upload PDF button, so all four cards read the same.',
      'After an extraction, “✓ n items” and a Clear link appear beside the button; the explanation lives in the tooltip.',
    ],
  },
  {
    at: '2026-08-03T23:41:00Z',
    title: 'Tab titles fixed everywhere · slimmer purchasing forms',
    details: [
      'The browser tab now always names the screen you are on — “Purchasing · Supplier Quotes”, “Settings · Banks” — instead of getting stuck on “Catalog”. Every module was audited so the tab title, the menu name and the URL agree; Settings tabs now update the URL too, so any view can be bookmarked or shared.',
      'The Upload Quote/PI PDF hero card shrank to a one-line strip (both on the page and inside Step 2), and the Supplier Quote / Purchase Order forms are tighter — smaller paddings, labels and inputs — so more of the form fits on screen.',
    ],
  },
  {
    at: '2026-08-03T10:51:00Z',
    title: 'Customer profile: sleeker Edit button',
    details: [
      'Edit moved next to the customer context line (was parked at the far right) and slimmed into a bordered ghost button with a pencil icon — emerald on hover.',
    ],
  },
  {
    at: '2026-08-03T10:47:00Z',
    title: 'Sales list: fulfillment digest realigned',
    details: [
      'The expanded row now stacks SO · Payment · Invoices · Delivery as aligned rows with a fixed label column — no more chips drifting across one long line.',
      'Invoices and DOs use the same quiet link + state dot language as the customer profile, and now open their own document in a new tab.',
    ],
  },
  {
    at: '2026-08-03T10:42:00Z',
    title: 'Sales list: search finds orders by product',
    details: [
      'The Sales search box now also matches the items ON each document — type a product name (e.g. “ICA550” or “MPPT”) to surface every quote and order that carries it, alongside the existing number/customer/status matching.',
    ],
  },
  {
    at: '2026-08-03T10:40:00Z',
    title: 'Customer profile document line decluttered',
    details: [
      'The SO/invoice/DO line under each document lost its coloured boxes and repeated status words — now quiet uniform links with a small state dot (green paid/delivered, amber partial/preparing, grey unpaid). Hover for the full status and amounts.',
      'Dropped the doubled prefix (“SO SO-…”) — the document number already says what it is.',
    ],
  },
  {
    at: '2026-08-03T09:16:00Z',
    title: 'Customers can be sorted by most transactions',
    details: [
      'New “Most transactions” option in the Customers order dropdown — ranks by confirmed orders (SO onward), ties broken by total order value.',
      'While that sort is active, each row shows its order count (hover for the total value).',
    ],
  },
  {
    at: '2026-08-03T09:05:00Z',
    title: 'Customer profile: every document is a link · Sales-page status chips',
    details: [
      'In Documents & Activity, the quote/SO row, every invoice, and every delivery order (previously not shown per-DO) now open their own document in a NEW browser tab — split invoices and split shipments each get their own chip.',
      'Payment and delivery states on the profile now use the exact same title-case chips as the Sales page — “INV-… · Paid / Partial / Unpaid”, “DO-… · Delivered / Preparing” — no more ALL-CAPS mismatch.',
      'Accounts-receivable rows open the document in a new tab too.',
    ],
  },
  {
    at: '2026-08-03T08:23:50Z',
    title: 'Milestones show every document with its time · full activity log',
    details: [
      'The milestone strip now stacks EVERY invoice and delivery order under its step — “Invoice ×2”, “Delivery ×3”, one line each with its own stamp — and timestamps include the time of day.',
      'New Activity panel at the foot of every sales document: who did what, when — created, status changes, revisions, invoices created/deleted, DOs created/delivered/reopened/deleted, payments recorded/removed. Written by the database itself, so no change can slip through unlogged, and the log cannot be edited or deleted.',
      'History starts today — actions from before this update were not recorded.',
    ],
  },
  {
    at: '2026-08-03T08:04:34Z',
    title: 'Payment is a progress bar · half-shipped orders say “Partly Delivered”',
    details: [
      'The Payment column (and the expanded digest) dropped the word-chips for a slim progress bar + % — green when paid, amber when partial, red when the goods are delivered and nothing has been received. Amounts stay in the tooltip.',
      'An order with some delivery orders delivered and the rest still preparing now reads “Partly Delivered” on the list and in the editor — before, it misleadingly said “Preparing” until the last item shipped. Display only: the stored status still completes when everything is delivered.',
    ],
  },
  {
    at: '2026-08-03T08:01:47Z',
    title: 'Sales list: the number IS the link',
    details: [
      'Click the SQ number to open the document; click anywhere else on the row to expand the preview. The “Open document →” button is gone — the number underlines green on hover to say it’s the door.',
    ],
  },
  {
    at: '2026-08-03T07:45:40Z',
    title: 'Sales list: fulfillment digest in the expanded row + Payment/Delivery filters',
    details: [
      'Expanding an order now shows the whole fulfillment picture above the items: payment state with Rp received of total, every invoice with its own Paid/Partial/Unpaid chip and how much of the order is billed, and every delivery order with its Delivered/Preparing chip — including ×2 counts and “partly delivered / fully invoiced” notes for split fulfillment.',
      'Two new filters beside the sort: Payment (Unpaid / Partial / Outstanding / Paid) and Delivery (Not shipped / Preparing / Partly delivered / Delivered) — “delivered but not fully paid” is now two clicks.',
    ],
  },
  {
    at: '2026-08-03T07:42:35Z',
    title: 'Status chips read the same everywhere · doc tags count every child',
    details: [
      'All state chips now use the same style as the status pills — Paid, Partial, Unpaid, Outstanding, Expired, Delivered, Preparing — instead of a mix of ALL-CAPS badges.',
      'The SO / INV / DO tags in the editor’s top bar now come from the real child documents: two delivery orders show as “DO-… +1”, and hovering the tag lists every number. Before, only the first invoice/DO ever appeared.',
    ],
  },
  {
    at: '2026-08-03T07:29:29Z',
    title: 'Sales list: Status and Payment are separate columns',
    details: [
      '“Where is the order” and “where is the money” no longer share one crowded cell: Status keeps the lifecycle pill (and EXPIRED), and a new Payment column shows exactly one chip — PAID, PARTIAL, UNPAID, or OUTSTANDING (delivered but money open) — with the paid %.',
      'Grand Total went back to being just the number.',
    ],
  },
  {
    at: '2026-08-03T07:09:45Z',
    title: 'Delivered-but-unpaid orders are tagged OUTSTANDING',
    details: [
      'When goods have gone out but the money hasn’t fully come in, the sales list and the editor now show an OUTSTANDING badge next to Delivered — red when nothing is received, amber when partly paid, with the open amount in the tooltip. Typing “outstanding” (or “belum lunas”) in the list search finds them.',
      'Fixed: a payment a rounding-hair under 100% showed “100%” in amber with no PAID badge — paid checks now use the house half-rupiah tolerance.',
    ],
  },
  {
    at: '2026-08-03T07:07:31Z',
    title: 'Fulfillment: Invoices and Delivery each get their own box',
    details: [
      'The panel is now two side-by-side boxes — INVOICES (meter, + New Invoice, its documents) and DELIVERY (meter, + New Delivery Order, Ship from, its DOs) — instead of one interleaved list. On a phone they stack as two clean sections.',
      'Row chips slimmed to fit the narrower boxes: the box title says what the rows are, so the INV/DO badges went.',
    ],
  },
  {
    at: '2026-08-03T07:04:03Z',
    title: 'Money & quantity fields accept =formulas like Excel',
    details: [
      'The payment Amount, the invoice/DO quantity fields and the progress-% field now evaluate =formulas on blur — type =2181773/2 and it becomes the number. Same calculator as the quote lines and the EPC editor.',
    ],
  },
  {
    at: '2026-08-03T06:56:42Z',
    title: 'Payments are now applied to a specific invoice',
    details: [
      'Record Payment opens with the invoice pre-selected (the first one still owed) and the amount pre-filled with THAT invoice’s outstanding — switch invoice and the amount follows. The payment writes its invoice link, so the invoice’s UNPAID badge finally turns PARTIAL/PAID.',
      'Each payment row now shows which invoice it pays; “Whole order” remains available for money not tied to one invoice (e.g. a DP taken before invoicing).',
      'The Payments panel moved up to sit directly under Fulfillment — invoices, deliveries and money in one screenful, no scrolling past the item list.',
      'The printed invoice already counted only its own payments for the LUNAS stamp — with payments now linked, that stamp is finally fed correctly.',
    ],
  },
  {
    at: '2026-08-03T06:46:02Z',
    title: '“Set to today’s date” is always under the quote date',
    details: [
      'The button no longer appears and disappears — it sits permanently under the Quote date box, muted when the quote is already dated today.',
    ],
  },
  {
    at: '2026-08-03T06:40:25Z',
    title: 'Fulfillment panel: each side owns its button',
    details: [
      '“+ New Invoice” now sits under the Invoiced meter and “+ New Delivery Order” (with Ship from) under the Delivered meter — billing on the left, shipping on the right.',
      'All fulfillment buttons restyled to the sleek outlined language of the command bar.',
      'Reminder of what was already there: an order can carry any number of invoices and delivery orders, and both dialogs let you pick which items and quantities go on each one (set a line to 0 to leave it for later).',
    ],
  },
  {
    at: '2026-08-03T06:38:16Z',
    title: 'Sales quote: pre-set Payment terms & Delivery terms',
    details: [
      'Two new dropdowns on the quotation: Payment terms (lunas 100%, DP 20/30/50%, or 7/14/21/30 hari setelah Invoice / Surat Jalan) and Delivery terms (Di antar / Di ambil sendiri).',
      'The lists live in Settings › Terms — one term per line, edit them any time; documents keep the exact wording they were saved with.',
      'The chosen payment term prints on the quotation, the order confirmation AND the invoice (“Ketentuan Pembayaran”); the delivery term prints on the quotation and order (“Pengiriman”).',
    ],
  },
  {
    at: '2026-08-03T06:30:51Z',
    title: '“Set to today’s date” shows on every quote, and “today” means YOUR today',
    details: [
      'The shortcut under the quote date now appears whenever the date isn’t today — on any status, not only drafts (the date field was always editable anyway).',
      'Fixed: “today” was computed in UTC, so before 07:00 WIB a new quote was dated yesterday and expiry flipped a day early. New documents, the expiry badges and the dashboard check now use your local date.',
    ],
  },
  {
    at: '2026-08-03T06:19:07Z',
    title: 'Sales quote editor restyled to the EPC command-bar language',
    details: [
      'The action bar now matches the EPC proposal editor: quiet outlined buttons that light up on hover, with Save as the single solid green button. Status actions keep their meaning through colour — green for the natural next step, red for Reject/Cancel, blue for Revise.',
      'The 7d/14d/30d validity presets became one segmented control, and “Set to today’s date” is a proper button beneath the quote date (drafts only).',
      'PPN %, Qty and Unit price now align left like every other field; the ƒ formula badge moved to the right corner of the field.',
    ],
  },
  {
    at: '2026-08-02T10:20:00Z',
    title: 'Sales quote: formula cells now work like the EPC editor',
    details: [
      'Qty and Unit price fields look normal again — no “(=formula)” hint in the empty field.',
      'Type =2*6 and the field shows 12 with a small ƒ badge saying a formula is behind it (hover the badge to read it). Click back into the field and the formula returns for editing — exactly like the EPC proposal editor.',
      'The formula is remembered with the quote, so the ƒ badge survives reopening the document. Documents and totals always use the calculated number.',
    ],
  },
  {
    at: '2026-08-02T09:45:00Z',
    title: 'Sales quote: one-click validity presets + “Set to today’s date”',
    details: [
      '“Valid until” now has 7d / 14d / 30d buttons — one click sets the date from the quote date, with the active preset highlighted and the day count shown beside it.',
      'On a draft, a “Set to today’s date” shortcut appears under the quote date whenever it isn’t today — sent documents keep their date without a one-click rewrite.',
    ],
  },
  {
    at: '2026-08-02T09:10:00Z',
    title: 'Sales quotes now carry a validity date',
    details: [
      'A new quotation gets a “Valid until” date automatically — quote date + the days set in Settings › Defaults › “Quotation valid for (days)” (ships at 30). Editable per quote; clear it for an open-ended offer.',
      'The PDF prints “Berlaku s/d …” under the quote date — on the quotation only, never on the order confirmation or invoice.',
      'A validated/sent quote past its date shows an amber EXPIRED badge on the sales list and in the editor. Existing quotes have no date, so nothing expires retroactively.',
      'Revising a quote the customer has seen restarts validity from today — a revision is a fresh offer.',
      'The dashboard’s “quotations awaiting an answer” now also flags sent quotes past their validity, however recent, and says how many are past it.',
    ],
  },
  {
    at: '2026-08-02T08:20:00Z',
    title: 'Sales list: “Open document” moved to the left of the preview, more compact',
    details: [
      'Expanding a quote row now puts the Open document button first, where reading starts, with the SO / INV / DO numbers beside it — and the button is smaller so the preview stays about the items.',
    ],
  },
  {
    at: '2026-08-01T18:30:00Z',
    title: 'Sales quote: no phantom “Unsaved” after saving · Library lists used custom lines',
    details: [
      'Fixed: after saving, Back to list could still claim unsaved changes and the Save button stayed lit — the freshly loaded state now always counts as saved.',
      'The Sales Description Library now also lists custom lines already used in sales quotes (with usage count and last price) — one click adds any of them as a curated LIB suggestion.',
    ],
  },
  {
    at: '2026-08-01T17:45:00Z',
    title: 'Sales quote revisions only count what the customer has seen',
    details: [
      'Revising a quote that was validated but never sent re-opens it under the SAME revision number — Rev only bumps when the quote has actually gone out (sent or accepted).',
    ],
  },
  {
    at: '2026-08-01T17:15:00Z',
    title: 'Sales quote: no “Ready” without the stock to back it',
    details: [
      'A line whose live stock can’t cover the quantity never gets “Ready” suggested — the field stays blank instead.',
      'If a short line still says “Ready” (or is left blank), the lead-time control turns amber with a warning to set the real lead time.',
    ],
  },
  {
    at: '2026-08-01T16:45:00Z',
    title: 'Sales quote Save behaves like EPC: mutes when saved, Ctrl+S works',
    details: [
      'The Save button dims and stops being clickable once everything is saved — it lights up again on the next change (auto-save counts).',
      'Ctrl+S / Cmd+S saves from anywhere in the editor, same as EPC proposals.',
    ],
  },
  {
    at: '2026-08-01T16:15:00Z',
    title: 'Sales quote price intel opens on hover / while editing — like EPC costs',
    details: [
      'No more clicking the Unit price label: hovering the price shows the log when THIS customer has bought or quoted the item before (a green dot marks such lines), and focusing the field to edit opens tier prices + history whenever there is anything to show.',
      'Clicking a price in the panel still applies it; typing your own still overrides.',
    ],
  },
  {
    at: '2026-08-01T15:45:00Z',
    title: 'Sold-before history stays inside Sales Quotes',
    details: [
      'Owner’s call: the Sales Quote price history reads sales quotes ONLY, and EPC proposals keep their own price log — the two product lines’ libraries never mix.',
    ],
  },
  {
    at: '2026-08-01T15:15:00Z',
    title: 'Sales quote: one command bar on top — number, status and every action together',
    details: [
      'Save, PDF and the status buttons moved from the bottom of the page into a sticky bar at the top, right above the milestone strip — always in reach while you edit.',
      'Back to list sits beside the quote number and status pill in the same bar.',
      'A draft shows its own unique SQ number the moment the first auto-save lands — no more “New Sales Quote” placeholder hanging around.',
    ],
  },
  {
    at: '2026-08-01T14:30:00Z',
    title: 'Sales quotes: leave-warning · smart lead times · searchable customer · EPC price history',
    details: [
      'Leaving a quote with unsaved changes now warns you: closing or refreshing the tab shows the browser prompt, and Back to list offers Save & leave / Discard. Drafts simply save themselves and go.',
      'Lead time now suggests itself: when live stock covers the ordered quantity it proposes “Ready”; otherwise it uses the item’s real historical PO → received average from Purchasing, always rounded up to whole months (82 days → 3 bulan). One tap applies it, and it pre-fills when you pick a catalog item.',
      'The Customer field is now type-to-search instead of a scroll-through list.',
    ],
  },
  {
    at: '2026-08-01T13:45:00Z',
    title: 'Sales quotes: drafts save themselves · formulas · price intel · per-item lead time',
    details: [
      'A draft now auto-saves a moment after every change (and when you leave the tab) — walking away no longer loses work. Only drafts; sent and later stages still save explicitly.',
      'Qty and Unit price accept Excel-style formulas: type “=12*40”, get 480 on leaving the cell — same as EPC proposals.',
      'Click the Unit price label on a catalog line for the price picker: every tier’s price with the customer’s tier pre-marked, plus what the item actually sold for before (this customer’s deals first). One click applies; typing any number still overrides.',
      'Every item line has a lead time (same presets as EPC proposals, custom allowed) and it prints on the PDF when the lead-time column is on.',
    ],
  },
  {
    at: '2026-08-01T12:45:00Z',
    title: 'Customers: duplicate finder with merge · header never overlaps again',
    details: [
      'New Duplicates button groups customers with similar names or a shared contact email / phone. Pick the record to keep and merge: blank fields fill in, contacts, sales documents and links move across, the copies are deleted.',
      'Clicking Updated now sorts newest-first (a second click flips) — text columns still start A→Z.',
      'The top menu now claims the width it actually needs, so when the browser narrows, page buttons wrap to a second row instead of painting over the search box and clock.',
    ],
  },
  {
    at: '2026-08-01T11:15:00Z',
    title: 'Customers: last-modified column · Referred by · linked customers',
    details: [
      'The list shows when each customer was last modified (hover for by whom) — sortable like the other columns.',
      'New “Referred by” field on every customer — a customer, a person, or a channel; existing customer names autocomplete.',
      'Customers can now be linked to each other (same group, subsidiaries): add links in the editor, and the profile shows them as chips that jump straight to the linked company.',
    ],
  },
  {
    at: '2026-08-01T10:30:00Z',
    title: 'Customers: sortable column titles + manager / tier / status filters',
    details: [
      'Click Code, Name, Tier, Account Manager or Status to sort ascending; click again to flip. The order dropdown takes back over when you change it.',
      'New toolbar filters: by account manager (incl. Unassigned), by tier (incl. No tier), and by status — the “Show inactive” checkbox became a proper Active / Inactive / All selector.',
    ],
  },
  {
    at: '2026-08-01T09:30:00Z',
    title: 'Live market FX rates · tidier headers · Positioning Map readable',
    details: [
      'Exchange Rates now opens with live market rates (USD / CNY / EUR → IDR) with an “Updated” stamp — fetched automatically and refreshed hourly, next to the supplier implied rates.',
      'Supplier rate history defaults to a compact one-line view; the detailed cards are one tap away.',
      'Headers no longer repeat your email + Sign out next to the clock — the account lives in the ICAPROC menu.',
      'Positioning Map: the price axis switches to a log scale when one outlier would flatten everything, axis labels are back to a sane count, and point labels no longer overlap.',
    ],
  },
  {
    at: '2026-08-01T04:00:00Z',
    title: 'Skin circles sit on their own row under APPEARANCE',
    details: ['Cleaner and consistent on desktop and mobile — label above, the four colour circles below.'],
  },
  {
    at: '2026-08-01T03:30:00Z',
    title: 'Menu fits the phone screen — no more sideways scroll',
    details: [
      'The skin circles were wider than the menu, which silently gave the whole dropdown a sideways scroll and clipped the first letter of every entry.',
      'Each skin is now one plain circle in its main colour, the menu is slightly wider, and sideways scrolling is disabled for good.',
    ],
  },
  {
    at: '2026-08-01T03:00:00Z',
    title: 'Mobile polish round · Cost Lookup retired · “Item Editor” naming',
    details: [
      'Skin switcher in the ICAPROC menu is now four colour circles — no more cut-off labels; the name shows on hover.',
      'Payments: the Single PO / Multi-PO Batch toggle no longer wraps oddly on phones.',
      'Compact layout is now genuinely compact on phones: Customers become one line per customer, Products drop to name + stock + list price.',
      'Item Editor filters (Unused, Has Specs, Low Margin…) wrap into visible rows on mobile instead of scrolling far off to the right.',
      'Spend & Cash › Cost Lookup is retired — everything it showed lives in Analytics › Items.',
      'The catalog editor is now titled “Item Editor” to match the Items naming everywhere.',
    ],
  },
  {
    at: '2026-08-01T01:20:00Z',
    title: 'Skins: menu row no longer cut off · Settings previews the default live',
    details: [
      'The Appearance chips in the ICAPROC menu now sit on their own line, so all four fit instead of running off the edge.',
      'Selecting a skin in Settings › Appearance now repaints the screen immediately so you see what you are choosing — it only becomes the company default when you Save, and leaving the tab restores your own skin.',
    ],
  },
  {
    at: '2026-08-01T00:45:00Z',
    title: 'Four skins — Dark, Dim, Light and Paper — plus a company default in Settings',
    details: [
      'Two new looks join the originals: Dim is a softened dark (graphite instead of near-black — kinder to office monitors), and Paper is a warm cream light for all-day reading.',
      'Pick yours from the ICAPROC menu: the choice sticks to your browser.',
      'Settings › Appearance sets the company-wide default — what everyone sees before they pick their own.',
    ],
  },
  {
    at: '2026-08-01T00:05:00Z',
    title: 'Fixed: the Buy / Sell / Finance / Analytics dropdowns open again',
    details: [
      'Yesterday’s header overlap fix accidentally clipped the open menus into invisibility — the group button toggled but no list appeared.',
      'The overlap protection stays; only the clipping is gone.',
    ],
  },
  {
    at: '2026-07-31T10:45:00Z',
    title: 'Price history: free-text lines now name their deal too',
    details: [
      'Lines not linked to a catalog item had a separate price history that showed only the quote number — that is why some entries had no customer or project.',
      'Both histories now describe the deal the same way: customer, and the project’s system and size.',
    ],
  },
  {
    at: '2026-07-31T10:10:00Z',
    title: 'Page headers survive a narrow desktop window on every screen',
    details: [
      'Every page header now wraps its buttons onto a second line instead of letting them overlap the menu when the browser is made smaller.',
      'Applied across all 21 screens, not just the ones where it was noticed.',
    ],
  },
  {
    at: '2026-07-31T09:30:00Z',
    title: 'Back from a proposal always works · header stops overlapping on narrow screens',
    details: [
      'Leaving a proposal now saves your changes and goes, instead of asking a question that some browsers silently answer “stay” — which is why Back sometimes did nothing.',
      'The top bar no longer piles the menu, search and page buttons on top of each other between laptop and desktop widths; the full menu stays in the ICAPROC dropdown.',
    ],
  },
  {
    at: '2026-07-31T08:40:00Z',
    title: 'Proposal price history says which deal each price came from',
    details: [
      'A previously-used cost now shows the customer and the system it was quoted for — e.g. “Xurya Daya Indonesia · PV On-Grid 234 kWp DC / 200 kW AC” — under the quote number.',
      'A price is only reusable if you can see whether the job was comparable.',
    ],
  },
  {
    at: '2026-07-31T08:05:00Z',
    title: 'Fixed: an Owner can move a SENT proposal back to Draft',
    details: [
      'Picking DRAFT on a sent proposal was refused with “Not saved — quote is SENT”, or silently forced back to Sent: the guard that stops a stale tab un-sending someone else’s quote could not tell that apart from a deliberate un-send.',
      'A status you pick yourself now always reaches the database; the stale-tab protection still applies when you did not touch it.',
      'Non-owners get a clear message instead: only an Owner can move a sent proposal back.',
      'The status pill no longer squeezes the quote number off the header on phones.',
    ],
  },
  {
    at: '2026-07-30T09:05:00Z',
    title: 'Fixed: EPC proposals no longer fall back to Drafts after being sent',
    details: [
      'Engineers and project admins picking SENT locked their own editor before the save could run, so the change never reached the database and the proposal reappeared under Drafts.',
      'The editor now locks only once SENT is actually saved — choose Sent, save (or just close), and it stays sent.',
    ],
  },
  {
    at: '2026-07-30T08:25:00Z',
    title: 'Header clock no longer clashes with the menu on smaller desktops',
    details: [
      'Between laptop and wide-desktop widths the clock shows the time only; the full date returns when there is room.',
      'The search field keeps a usable minimum width instead of collapsing.',
    ],
  },
  {
    at: '2026-07-30T07:55:00Z',
    title: 'A clock in the header · this update log',
    details: [
      'The date and time sit fixed at the top of every page, phones included, in your own timezone.',
      'Tapping the clock opens What’s New — every update, what changed and when. Spotlight finds it as "What\'s New".',
    ],
  },
  {
    at: '2026-07-30T07:08:38Z',
    title: 'Item cost forensics: the last Cost Lookup details arrive',
    details: [
      'Last Price shows the ▲/▼ movement vs the previous supplier quote.',
      'Quote lines regained their Total column; payment records their notes.',
      'Expanded /items rows carry the item’s datasheet link.',
    ],
  },
  {
    at: '2026-07-30T06:14:02Z',
    title: 'Search results for items open the Items list, row already expanded',
    details: [
      'Picking an item in Spotlight lands on /items with the search pre-filled and that row’s cost forensics open.',
      'The full item hub stays one ↗ away.',
    ],
  },
  {
    at: '2026-07-30T05:39:10Z',
    title: 'Cost Lookup’s audit trail now lives in the Item hub · Pricing back under Admin',
    details: [
      'Items rows expand in place: quote lines, per-PO TUC allocations (principal / fees / landed split), payment records, linked & comparable items.',
      'The hub’s Buy tab shows the same forensic layer; Spend & Cash › Cost Lookup stays until it’s retired.',
      'Pricing moved back to the Admin menu group; the ICAPROC menu is more compact so it fits without scrolling.',
    ],
  },
  {
    at: '2026-07-30T02:57:18Z',
    title: 'Settings › Lists covers Items and After Sales',
    details: [
      'Items: choose the opening sort (ships on Most traded).',
      'After Sales gained a reported-date period filter, configurable like every other list.',
    ],
  },
  {
    at: '2026-07-30T02:51:43Z',
    title: 'Bank account pickers show the owning company',
    details: ['"Paid from" / "Received in" now read like BCA · 0827211111 — PT Indodaya Surya Lestari.'],
  },
  {
    at: '2026-07-30T02:12:19Z',
    title: 'Page addresses match the menu names',
    details: [
      '/catalog → /purchasing, /insights → /spend-cash, /economics → /profitability, /data → /import-export.',
      'Old links and bookmarks redirect permanently, tabs and searches included.',
    ],
  },
  {
    at: '2026-07-30T01:59:58Z',
    title: 'Money is now Finance · Analytics is owner-only',
    details: [
      'The Items hub sits in the Analytics group beside Spend & Cash and Profitability.',
      'Analytics (all three screens) requires the new owner-only permission; other roles keep their own screens.',
    ],
  },
  {
    at: '2026-07-30T01:45:39Z',
    title: 'The Item hub: one page per stock item',
    details: [
      '/items — every item, one click to its buy history, tier prices, warehouse ledger, specs and economics.',
      'Every number is assembled from the screen that owns it, so the hub always agrees with its sources.',
    ],
  },
];
