# Panduan Lengkap Memasang Portal GPI Getsemani di STB (CasaOS) + Domain `getsemanisorong.web.id`

Aplikasi ini sudah dilengkapi server Node.js (`server.ts`) dan penyimpanan lokal sehingga **seluruh file aplikasi, database portal (`portal-data.json`), dan foto unggahan (`uploads/`) tersimpan langsung di disk STB CasaOS** (`/DATA/AppData/gpi-getsemani/data`).

---

## Bagian 1: Persiapan & Salin Proyek ke STB

1. Unduh / ekspor seluruh folder proyek aplikasi ini sebagai file `.zip` ke komputer Anda.
2. Buka dashboard **CasaOS** di browser (`http://<IP-STB-ANDA>`), lalu buka aplikasi **Files**.
3. Masuk ke folder `DATA` → `AppData`, lalu buat struktur folder berikut:
   * `/DATA/AppData/gpi-getsemani/app` *(untuk kode aplikasi)*
   * `/DATA/AppData/gpi-getsemani/data` *(untuk database JSON)*
   * `/DATA/AppData/gpi-getsemani/data/uploads` *(untuk foto galeri yang diunggah)*
4. Upload file `.zip` proyek ke dalam `/DATA/AppData/gpi-getsemani/app`, lalu klik kanan → **Extract** (pastikan file `Dockerfile`, `docker-compose.yml`, `package.json`, dan `server.ts` berada langsung di dalam `/DATA/AppData/gpi-getsemani/app`).

*(Catatan: Untuk file `docker-compose.yml`, biarkan `ADMIN_PASSCODE=` kosong agar Anda bisa membuat sandi aktivasi langsung dari halaman web pada Bagian 3.)*

---

## Bagian 2: Build & Jalankan Aplikasi di STB

Masuk ke STB melalui **Terminal / SSH** (bisa memakai terminal bawaan CasaOS atau aplikasi PuTTY/Termius dari komputer/HP):

1. Masuk ke folder proyek:
   ```bash
   cd /DATA/AppData/gpi-getsemani/app
   ```
2. Pastikan folder penyimpanan data sudah ada:
   ```bash
   mkdir -p /DATA/AppData/gpi-getsemani/data/uploads
   ```
3. Build dan jalankan container Docker:
   ```bash
   docker compose up -d --build
   ```
   *(Proses build pertama kali memakan waktu beberapa menit tergantung kecepatan STB & internet. Tunggu sampai selesai dan muncul status `Started`.)*
4. Buka browser dan akses dari jaringan Wi-Fi yang sama:
   ```text
   http://<IP-STB-ANDA>:3000
   ```
   Ikon aplikasi **GPI Getsemani Portal** juga akan otomatis muncul di beranda CasaOS.

---

## Bagian 3: Aktivasi Sandi Penyimpanan STB (Sekali Saja)

1. Buka aplikasi di browser, lalu login sebagai **Super Admin / Admin** melalui menu **Pengaturan**.
2. Buka **Dashboard Majelis → Tab CasaOS & Cloud**.
3. Pada kotak **Aktivasi Sandi Server Pertama**, buat sandi bebas pilihan Anda (minimal **6 karakter**), lalu simpan.
4. Setelah status menjadi **Terhubung & Terbuka (Auto-Save Aktif)**:
   * Setiap perubahan data (Warta, Jadwal, Tata Ibadah, Kidung, Kunjungan Pastoral, Keuangan, dll.) otomatis tersimpan ke `/DATA/AppData/gpi-getsemani/data/portal-data.json`.
   * Setiap unggahan foto Galeri Kegiatan otomatis tersimpan di `/DATA/AppData/gpi-getsemani/data/uploads/`.

---

## Bagian 4: Menghubungkan Domain `getsemanisorong.web.id` (DomaiNesia) ke CasaOS

Agar jemaat dapat mengakses portal dari mana saja lewat **`https://getsemanisorong.web.id`** (termasuk tombol **Install Aplikasi / PWA** di HP Android/iOS) **tanpa perlu IP Publik statis atau setting port forwarding router**, gunakan **Cloudflare Tunnel**:

### Langkah A: Pindahkan DNS Domain ke Cloudflare (Gratis)
1. Buat akun gratis di [dash.cloudflare.com](https://dash.cloudflare.com) → klik **Add a site** → masukkan `getsemanisorong.web.id` → pilih paket **Free**.
2. Cloudflare akan menampilkan **2 alamat Nameserver** (contoh: `ada.ns.cloudflare.com` dan `bob.ns.cloudflare.com`).
3. Login ke akun **DomaiNesia** (`my.domainesia.com`) → menu **Domains** → pilih **`getsemanisorong.web.id`** → masuk ke menu **Nameservers**.
4. Pilih **Use custom nameservers**, masukkan 2 Nameserver dari Cloudflare tadi, lalu simpan. *(Tunggu ±5–30 menit hingga status di Cloudflare menjadi Active.)*

### Langkah B: Buat Tunnel & Hubungkan di CasaOS
1. Di dashboard Cloudflare, buka **Zero Trust** (sidebar kiri) → **Networks** → **Tunnels** → **Create a tunnel**.
2. Pilih tipe **Cloudflared**, beri nama misalnya `stb-getsemani`, lalu salin **Token** panjang yang muncul di layar instalasi.
3. Buka **CasaOS App Store** di STB Anda → cari dan install aplikasi **Cloudflare Tunnel (`cloudflared`)**.
4. Pada pengaturan container `cloudflared`, tempelkan **Token** tadi ke kolom token/environment-nya, lalu jalankan.
5. Kembali ke dashboard **Cloudflare Zero Trust → Tunnel `stb-getsemani` → tab Public Hostname → Add a public hostname**:
   * **Subdomain**: *(kosongkan untuk domain utama `getsemanisorong.web.id`)*
   * **Domain**: pilih `getsemanisorong.web.id`
   * **Service Type**: `HTTP`
   * **URL**: `http://<IP-LOKAL-STB-ANDA>:3000` *(contoh: `http://192.168.1.50:3000`)*
6. *(Opsional)* Tambahkan 1 Public Hostname lagi dengan **Subdomain** `www`, **Domain** `getsemanisorong.web.id`, **Service** `HTTP`, **URL** `http://<IP-LOKAL-STB-ANDA>:3000`.
7. Simpan! Sekarang **`https://getsemanisorong.web.id`** sudah online dengan sertifikat HTTPS otomatis.

---

## Bagian 5: Backup & Perawatan di CasaOS

* **Backup rutin:** Cukup salin folder `/DATA/AppData/gpi-getsemani/data` melalui aplikasi **Files** di CasaOS ke flashdisk atau komputer Anda.
* **Update aplikasi di kemudian hari:** Jika Anda mengganti file kode di `/DATA/AppData/gpi-getsemani/app`, cukup jalankan ulang:
  ```bash
  cd /DATA/AppData/gpi-getsemani/app
  docker compose up -d --build
  ```
  Data jemaat dan foto di `/DATA/AppData/gpi-getsemani/data` **tidak akan terhapus** saat rebuild container.
