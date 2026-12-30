import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatTicketMarkdown,
  redactSensitiveText,
  sanitizeAssistantContext,
  validateAssistantRequest,
} from '../server/assistantService';

test('redactSensitiveText removes Indonesian phone numbers, emails, long numeric IDs, and secrets', () => {
  const input =
    'Hubungi 081234567890 atau +62 813-4444-5555, email contoh@gmail.com, rek 123456789012345, password=rahasia123';
  const clean = redactSensitiveText(input);

  assert.ok(!clean.includes('081234567890'));
  assert.ok(!clean.includes('813-4444-5555'));
  assert.ok(!clean.includes('contoh@gmail.com'));
  assert.ok(!clean.includes('123456789012345'));
  assert.ok(!clean.includes('rahasia123'));
});

test('sanitizeAssistantContext omits private house addresses and drops unexpected sensitive fields', () => {
  const sanitized = sanitizeAssistantContext({
    currentPage: 'Jadwal Ibadah',
    churchName: 'GPI Getsemani Sorong',
    bankAccounts: [{ accountNumber: '123456789012' }],
    finance: [{ amount: 5000000 }],
    adminUsers: [{ username: 'superuser', hash: 'secret' }],
    schedules: [
      {
        category: 'Sektor/Unit',
        title: 'Ibadah Unit Silo',
        date: 'Kamis, 26 Nov 2026',
        time: '19.00 WIT',
        location: 'Rumah Kel. Bpk. X, Jl. Melati No. 45 RT 02/03',
        leader: 'Pdt. Y',
      },
      {
        category: 'Ibadah Minggu',
        title: 'Ibadah Minggu Pagi',
        date: 'Minggu, 22 Nov 2026',
        time: '09.00 WIT',
        location: 'Gedung Gereja GPI Getsemani, Jl. Ahmad Yani',
        leader: 'Pdt. Z',
      },
    ],
    warta: [
      {
        edition: 'Edisi 48',
        title: 'Warta Jemaat',
        date: '22 Nov 2026',
        summary: 'Ringkasan',
        announcements: ['Rapat majelis Sabtu. Hubungi 081299998888 untuk info.'],
        birthdaysCount: 4,
        pastoralCount: 2,
      },
    ],
  });

  const serialized = JSON.stringify(sanitized);
  assert.ok(!serialized.includes('123456789012'));
  assert.ok(!serialized.includes('superuser'));
  assert.ok(!serialized.includes('Melati No. 45'));
  assert.ok(!serialized.includes('081299998888'));
  assert.equal(sanitized.warta[0].birthdaysCount, 4);
  assert.equal(sanitized.warta[0].pastoralCount, 2);
});

test('validateAssistantRequest rejects empty chat message and normalizes report_issue impact', () => {
  const emptyChat = validateAssistantRequest({ action: 'chat', message: '   ' });
  assert.equal(emptyChat.ok, false);

  const issueReq = validateAssistantRequest({
    action: 'report_issue',
    message: 'Tombol download PDF tidak jalan',
    issueForm: {
      pageMenu: 'Warta Jemaat',
      summary: 'Tombol download PDF tidak jalan',
      impact: 'Tinggi',
    },
    context: { currentPage: 'Warta Jemaat' },
  });
  assert.equal(issueReq.ok, true);
  if (issueReq.ok) {
    assert.equal(issueReq.data.action, 'report_issue');
    assert.equal(issueReq.data.issueForm?.impact, 'Tinggi');
  }
});

test('formatTicketMarkdown includes required fields and read-only notice', () => {
  const text = formatTicketMarkdown({
    pageMenu: 'Jadwal Ibadah',
    summary: 'Filter sektor tidak menampilkan hasil',
    impact: 'Sedang',
    details: 'Terjadi setelah mengganti tab.',
    nextStep: 'Sampaikan ke Sekretariat / Tim IT Portal.',
  });
  assert.match(text, /Halaman\/Menu:\s*Jadwal Ibadah/);
  assert.match(text, /Dampak:\s*Sedang/);
  assert.match(text, /Ringkasan:\s*Filter sektor tidak menampilkan hasil/);
  assert.match(text, /TIDAK mengubah data aplikasi/i);
});
