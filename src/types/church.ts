export type UserRole = 'jemaat' | 'admin1' | 'admin2' | 'multimedia' | 'superuser';

export type PageRoute =
  | 'beranda'
  | 'tata-ibadah'
  | 'liturgi-unsur'
  | 'jadwal'
  | 'warta'
  | 'khotbah'
  | 'multimedia'
  | 'alkitab-kidung'
  | 'nyanyian'
  | 'alkitab'
  | 'layanan'
  | 'kotak-doa'
  | 'perangkat-pelayan'
  | 'galeri'
  | 'keuangan'
  | 'statistik'
  | 'profil'
  | 'tentang'
  | 'pengaturan'
  | 'dashboard';

export type HymnBook = 'KJ' | 'PKJ' | 'NKB' | 'DSL' | 'NR';

export type SektorName = 'Sektor Filadelfia' | 'Sektor Petra';
export type UnitName = 'Unit Rehoboth' | 'Unit Silo' | 'Unit Pniel' | 'Unit Siloam';
export type UnsurName = 'PAR' | 'PP' | 'PERWATA' | 'PERPRI' | 'LANSIA';

export interface AdminAccount {
  username: string;
  role: UserRole;
  displayName: string;
  title: string;
  password?: string;
  permissionsSummary: string;
}

export interface ServiceSchedule {
  id: string;
  category: 'Ibadah Minggu' | 'Unsur' | 'Sektor/Unit';
  unsur?: UnsurName;
  sektor?: SektorName;
  unit?: UnitName;
  title: string;
  date: string;
  time: string;
  location: string;
  mapsQuery: string;
  leader: string;
  liturgos?: string;
  notes?: string;
}

export interface LiturgyHymnRef {
  book: HymnBook;
  number: number;
  title: string;
  versesToSing: string;
}

export interface LiturgyStep {
  id: string;
  order: number;
  section: string;
  instruction?: string;
  leaderText: string;
  congregationText?: string;
  hymnRef?: LiturgyHymnRef;
}

export interface SundayLiturgy {
  id: string;
  title: string;
  sundayName: string;
  date: string;
  theme: string;
  scriptureReading: string;
  preacher: string;
  liturgos: string;
  steps: LiturgyStep[];
}

export interface UnsurLiturgyModel {
  id: string;
  unsur: UnsurName;
  modelCode: string;
  title: string;
  subtitle: string;
  theme: string;
  occasionHint: string;
  steps: LiturgyStep[];
}

export interface WartaBirthday {
  name: string;
  date: string;
  unit: string;
}

export interface WartaPastoralNews {
  type: 'Sakit' | 'Duka' | 'Sukacita';
  name: string;
  detail: string;
}

export interface WartaItem {
  id: string;
  edition: string;
  title: string;
  date: string;
  summary: string;
  announcements: string[];
  birthdays: WartaBirthday[];
  pastoralNews: WartaPastoralNews[];
  allowPdfDownload: boolean;
  pdfUrl: string;
}

export interface HymnVerse {
  number: number;
  text: string;
}

export interface Hymn {
  id: string;
  book: HymnBook;
  number: number;
  codeLabel?: string;
  title: string;
  keySignature?: string;
  verses: HymnVerse[];
  chorus?: string;
}

export interface BibleVerse {
  verse: number;
  text: string;
  title?: string;
}

export interface BibleChapter {
  chapter: number;
  title?: string;
  verses: BibleVerse[];
}

export interface BibleBook {
  id: string;
  name: string;
  testament: 'PL' | 'PB';
  chapters: BibleChapter[];
}

export interface FinanceEntry {
  id: string;
  date: string;
  description: string;
  category: 'Persembahan' | 'Aksi Pembangunan' | 'Diakonia' | 'Operasional';
  type: 'Pemasukan' | 'Pengeluaran';
  amount: number;
}

export interface GalleryItem {
  id: string;
  title: string;
  caption: string;
  date: string;
  imageUrl: string;
  category?: 'Ibadah Minggu' | 'Persekutuan & Sektor' | 'PAR & Pemuda' | 'Diakonia & Sosial' | 'Pembangunan & Lainnya';
}

export interface CongregationStatRow {
  id: string;
  sektor: string;
  unit: string;
  kk: number;
  jiwa: number;
  par: number;
  pp: number;
  perwata: number;
  perpri: number;
  lansia: number;
}

export interface BankAccountInfo {
  bank: string;
  accountNumber: string;
  accountName: string;
  purpose: string;
}

export interface ChurchProfile {
  name: string;
  synod: string;
  klasis: string;
  address: string;
  mapsQuery: string;
  whatsappSekretariat: string;
  email: string;
  history: string;
  vision: string;
  mission: string[];
  bankAccounts: BankAccountInfo[];
  logoDriveFolderId: string;
  logoUrl: string;
  weeklyVerse: {
    ref: string;
    text: string;
    imageUrl?: string;
  };
  ministryTheme: string;
}

export interface WorkspaceSyncConfig {
  spreadsheetId: string;
  spreadsheetUrl: string;
  masterHymnsSheetId: string;
  masterHymnsSheetUrl: string;
  externalStatsSheetId: string;
  externalStatsSheetName: string;
  driveFolderId: string;
  driveBackupFileId: string;
  autoSyncEnabled: boolean;
  lastSyncedAt: string | null;
}

export interface ServiceRequestLog {
  id: string;
  type: 'Pokok Doa' | 'Lapor Sakit' | 'Baptis/Sidi/Nikah' | 'Kunjungan Pastoral';
  requesterName: string;
  phone: string;
  unit: string;
  detail: string;
  createdAt: string;
}

export type MinistryLeaderGroup =
  | 'PHMJ'
  | 'PAR'
  | 'PP'
  | 'PERWATA'
  | 'PERPRI'
  | 'LANSIA'
  | 'Koordinator Sektor';

export interface MinistryLeaderItem {
  id: string;
  group: MinistryLeaderGroup;
  roleTitle: string; // e.g. 'Ketua PHMJ', 'Sekretaris', 'Bendahara'
  name: string;
  titleOrStatus?: string; // e.g. 'Pendeta Jemaat', 'Penatua', 'Diaken'
  phone?: string;
  email?: string;
  photoUrl?: string;
  sectorOrUnit?: string;
  notes?: string;
}

export interface PastoralWorkPlan {
  id: string;
  quarter: string;
  title: string;
  objective: string;
  sectorOrUnit: string;
  targetMonth: string;
  status: 'Direncanakan' | 'Berjalan' | 'Selesai';
}

export interface PastoralVisitation {
  id: string;
  planId?: string;
  familyName: string;
  sectorOrUnit: string;
  address: string;
  scheduledDate: string; // format 'YYYY-MM-DD' or 'Senin, 23 Nov 2026'
  time: string;
  status: 'Terjadwal' | 'Selesai' | 'Dijadwalkan Ulang';
  assignedMajelis: string;
  prayerNeed: string;
  resultReport?: string;
  diakoniaAction?: string;
  linkedRequestId?: string;
}

export type PrayerCategory =
  | 'Kesembuhan'
  | 'Keluarga & Rumah Tangga'
  | 'Pekerjaan & Usaha'
  | 'Pendidikan & Masa Depan'
  | 'Ucapan Syukur'
  | 'Pelayanan & Gereja'
  | 'Lainnya';

export type PrayerStatus = 'Menunggu' | 'Didoakan' | 'Selesai';

export interface PrayerRequest {
  id: string;
  requesterName: string;
  isAnonymous: boolean;
  phone: string;
  category: PrayerCategory;
  unit: string;
  prayerText: string;
  status: PrayerStatus;
  adminNote: string;
  handledBy: string;
  createdAt: string;
  updatedAt: string;
  source?: 'firestore' | 'local';
}

export type ActivityLogCategory =
  | 'Autentikasi'
  | 'Warta'
  | 'Jadwal'
  | 'Liturgi'
  | 'Khotbah'
  | 'Nyanyian'
  | 'Galeri'
  | 'Keuangan'
  | 'Statistik'
  | 'Layanan'
  | 'Kotak Doa'
  | 'Akun'
  | 'Sinkronisasi'
  | 'Kunjungan Pastoral'
  | 'Perangkat Pelayan';

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: UserRole;
  category: ActivityLogCategory;
  action: string;
  detail: string;
}

export interface PortalDataState {
  profile: ChurchProfile;
  schedules: ServiceSchedule[];
  liturgy: SundayLiturgy;
  unsurLiturgies: UnsurLiturgyModel[];
  warta: WartaItem[];
  hymns: Hymn[];
  finance: FinanceEntry[];
  gallery: GalleryItem[];
  statistics: CongregationStatRow[];
  adminAccounts: AdminAccount[];
  syncConfig: WorkspaceSyncConfig;
  serviceRequests: ServiceRequestLog[];
  prayerRequests: PrayerRequest[];
  pastoralWorkPlans: PastoralWorkPlan[];
  pastoralVisitations: PastoralVisitation[];
  ministryLeaders?: MinistryLeaderItem[];
  activityLogs: ActivityLogEntry[];
}

export type SermonCategory = 'Khotbah Minggu' | 'Khotbah Unsur' | 'Renungan Suara';

export interface SermonEntry {
  id: string;
  title: string;
  category: SermonCategory;
  preacher: string;
  scripture: string;
  date: string;
  summary: string;
  keyPoints: string[];
  fileName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  audioUrl: string;
  uploadedBy: string;
  createdAt: string;
}

export type GalleryAlbumCategory =
  | 'Ibadah Minggu'
  | 'Persekutuan & Sektor'
  | 'PAR & Pemuda'
  | 'Diakonia & Sosial'
  | 'Pembangunan & Lainnya';

export interface GalleryYouTubeVideo {
  id: string;
  youtubeId: string;
  url: string;
  title: string;
  addedAt: string;
}

export interface GalleryMediaFileItem {
  fileName: string;
  mediaType: 'image' | 'video';
  mimeType: string;
  sizeBytes: number;
  mtimeIso: string;
  ageDays: number;
  daysRemaining: number | null;
  expiringSoon: boolean;
  permanent: boolean;
  url: string;
}

export interface GalleryAlbumView {
  id: string;
  folderName: string;
  title: string;
  category: GalleryAlbumCategory;
  date: string;
  description: string;
  youtubeVideos: GalleryYouTubeVideo[];
  createdAt: string;
  updatedAt: string;
  publishedFiles: GalleryMediaFileItem[];
  tempFiles?: GalleryMediaFileItem[];
  publishedCount: number;
  tempCount?: number;
  coverUrl: string | null;
}

export interface CleanupLogEntry {
  id: string;
  checkedAt: string;
  trigger: 'auto' | 'manual';
  retentionDays: number;
  deletedCount: number;
  freedBytes: number;
  deletedFiles: { album: string; fileName: string; ageDays: number; sizeBytes: number }[];
}

export interface CasaOsStorageSummary {
  checkedAt: string;
  retentionDays: number;
  expiringSoonWindowDays: number;
  disk: {
    available: boolean;
    totalBytes: number;
    freeBytes: number;
    usedBytes: number;
  };
  audio: { bytes: number; count: number };
  galleryUpload: { bytes: number; count: number };
  galleryTemp: { bytes: number; count: number };
  expiringSoonCount: number;
  expiredPendingCount: number;
  lastCleanup: CleanupLogEntry | null;
  cleanupHistory: CleanupLogEntry[];
}

export interface ServerAdminUser {
  username: string;
  role: 'superuser' | 'admin1' | 'admin2' | 'multimedia';
  displayName: string;
  title: string;
  permissionsSummary: string;
  hasPassword: boolean;
  updatedAt: string;
}
