import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseSchedulesFromTableRows,
  parseSchedulesFromText,
  parseWartaFromText,
} from '../src/utils/documentParsers';

test('parseWartaFromText extracts metadata, announcements, birthdays, and pastoral news', () => {
  const sample = `
    Warta Jemaat GPI Getsemani Sorong
    Edisi 48 / Thn. 2026
    Minggu, 22 November 2026
    Tema: Berbuah Lebat di Dalam Kristus

    PENGUMUMAN:
    1. Ibadah Persiapan Pelayan Firman dilaksanakan hari Jumat pukul 19.00 WIT.
    2. Aksi pembangunan gedung gereja dilanjutkan setiap hari Sabtu.

    HARI ULANG TAHUN:
    - Bpk. Yohanis Pattinama (23 November 2026) - Unit Silo
    - Ibu Maria Siahaya | 25 Nov 2026 | Unit Rehoboth

    BERITA PASTORAL:
    Sakit:
    - Bpk. Frans Korwa - Dirawat di RSUD Sele Be Solu
    Duka:
    - Ibu Ester Latupeirissa - Telah berpulang ke rumah Bapa di Surga
    Sukacita:
    - Kel. R. Tanamal - Kelahiran seorang putra
  `;

  const parsed = parseWartaFromText('Warta_Minggu_48.docx', sample);
  assert.match(parsed.title, /Warta Jemaat GPI Getsemani Sorong/i);
  assert.match(parsed.edition, /Edisi 48/i);
  assert.match(parsed.date, /22 November 2026/i);
  assert.match(parsed.summary, /Berbuah Lebat/i);
  assert.equal(parsed.announcements.length, 2);
  assert.equal(parsed.birthdays.length, 2);
  assert.equal(parsed.birthdays[0].unit, 'Unit Silo');
  assert.equal(parsed.birthdays[1].unit, 'Unit Rehoboth');
  assert.equal(parsed.pastoralNews.length, 3);
  assert.equal(parsed.pastoralNews[0].type, 'Sakit');
  assert.equal(parsed.pastoralNews[1].type, 'Duka');
  assert.equal(parsed.pastoralNews[2].type, 'Sukacita');
});

test('parseWartaFromText preserves unstructured lines as announcements fallback', () => {
  const sample = `
    Pengingat Mingguan Jemaat Getsemani
    Seluruh anggota majelis diharapkan hadir dalam rapat evaluasi besok malam di konsistori.
    Mohon setiap unit membawa laporan kehadiran ibadah bulan berjalan.
  `;
  const parsed = parseWartaFromText('Pengingat.pdf', sample);
  assert.ok(parsed.title.length > 0);
  assert.ok(parsed.announcements.length >= 2);
});

test('parseSchedulesFromTableRows parses Word schedule tables with Indonesian headers', () => {
  const tables = [
    [
      ['No', 'Kategori', 'Judul Ibadah', 'Tanggal', 'Waktu', 'Lokasi', 'Pelayan', 'Liturgos'],
      [
        '1',
        'Ibadah Minggu',
        'Ibadah Minggu Biasa',
        'Minggu, 22 November 2026',
        '09.00 WIT',
        'Gedung Gereja GPI Getsemani',
        'Pdt. S. Pattinama',
        'Pnt. R. Siahaya',
      ],
      [
        '2',
        'Unsur PERWATA',
        'Ibadah PERWATA',
        'Rabu, 25 November 2026',
        '17:00',
        'Rumah Ibu M. Korwa (Unit Pniel)',
        'Pnt. D. Manuputty',
        'Dkn. E. Wattimena',
      ],
      [
        '3',
        'Sektor Petra',
        'Ibadah Sektor Petra Unit Siloam',
        'Kamis, 26 November 2026',
        '19.00 WIT',
        'Kel. A. Rumbiak',
        'Pdt. S. Pattinama',
        '',
      ],
    ],
  ];

  const rows = parseSchedulesFromTableRows(tables);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].category, 'Ibadah Minggu');
  assert.equal(rows[0].time, '09.00 WIT');
  assert.equal(rows[0].liturgos, 'Pnt. R. Siahaya');
  assert.equal(rows[1].category, 'Unsur');
  assert.equal(rows[1].unsur, 'PERWATA');
  assert.equal(rows[1].time, '17.00 WIT');
  assert.equal(rows[2].category, 'Sektor/Unit');
  assert.equal(rows[2].sektor, 'Sektor Petra');
  assert.equal(rows[2].unit, 'Unit Siloam');
});

test('parseSchedulesFromText parses PDF pipe-delimited rows and labeled blocks', () => {
  const text = `
    JADWAL IBADAH MINGGU
    Ibadah Minggu Pagi | Minggu, 22 November 2026 | 09.00 WIT | Gedung Gereja | Pdt. J. Mailoa

    IBADAH UNSUR PP
    Ibadah Pemuda (PP) | Sabtu, 28 November 2026 | 19.00 WIT | Gedung Serbaguna | Pnt. L. Siahaya

    Judul: Ibadah Unit Rehoboth
    Tanggal: Kamis, 26 November 2026
    Waktu: 19:00 WIT
    Tempat: Rumah Kel. Bpk. H. Tuhuteru
    Pelayan: Pdt. J. Mailoa
  `;

  const rows = parseSchedulesFromText(text);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].category, 'Ibadah Minggu');
  assert.equal(rows[1].category, 'Unsur');
  assert.equal(rows[1].unsur, 'PP');
  assert.equal(rows[2].category, 'Sektor/Unit');
  assert.equal(rows[2].unit, 'Unit Rehoboth');
  assert.equal(rows[2].time, '19.00 WIT');
});
