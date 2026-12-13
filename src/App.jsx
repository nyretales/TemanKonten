import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Sparkles,
  Calendar as CalendarIcon,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  Store,
  LayoutDashboard,
  PlusCircle,
  Check,
  X,
  Edit3,
  RefreshCw,
  Send,
  ShieldCheck,
  AlertCircle,
  Download,
  Upload,
  MessageCircle,
  Copy,
  Trash2,
  Wand2,
  Eye,
  EyeOff,
  ExternalLink,
  Info,
  Key
} from 'lucide-react';

/**
 * KONFIGURASI GEMINI API (Google AI Studio)
 * - Model Teks & Ide Konten: gemini-3.8-flash
 * - Model Visual Pendukung: gemini-3.1-flash-image
 *
 * CATATAN KEAMANAN DEPLOYMENT (VERCEL):
 * Jangan menulis API Key pribadi Anda langsung di DEFAULT_API_KEY jika kode akan di-deploy ke publik.
 * Aplikasi ini sudah mendukung 2 mode aman untuk Vercel:
 * 1. Mode BYOK (Bring Your Own Key): Setiap pengguna memasukkan API Key Google AI Studio pribadi mereka
 *    melalui tombol "API Key" di aplikasi (tersimpan lokal di browser masing-masing).
 * 2. Mode Backend Proxy (/api/gemini): Jika API Key pengguna kosong, aplikasi otomatis memanggil
 *    endpoint server /api/gemini di Vercel yang membaca process.env.GEMINI_API_KEY secara aman.
 */
const DEFAULT_API_KEY = "";

// Helper Exponential Backoff untuk ketahanan panggilan API
class ApiError extends Error {
  constructor(message, status, { retryable = false, quotaExhausted = false } = {}) {
    super(message);
    this.status = status;
    this.retryable = retryable;
    this.quotaExhausted = quotaExhausted;
  }
}

async function fetchWithRetry(url, options, maxRetries = 3) {
  let delay = 1000;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(url, options);
      if (response.ok) {
        return await response.json();
      }
      if (response.status === 404 && url === '/api/gemini') {
        throw new ApiError(
          "API Key belum diatur. Silakan klik tombol 'API Key' di menu untuk memasukkan kunci Google AI Studio Anda.",
          404
        );
      }
      const errText = await response.text();
      let errMsg = errText;
      try {
        errMsg = JSON.parse(errText)?.error?.message || errText;
      } catch (e) {
        /* bukan JSON */
      }
      // Kuota nol / habis harian tidak akan pulih dengan mengulang, jadi jangan diulang.
      const quotaExhausted = response.status === 429 && /limit:\s*0|PerDay/i.test(errText);
      const retryable = (response.status === 429 || response.status >= 500) && !quotaExhausted;
      throw new ApiError(errMsg || `Permintaan gagal dengan status ${response.status}`, response.status, {
        retryable,
        quotaExhausted
      });
    } catch (error) {
      // Galat jaringan (bukan ApiError) boleh diulang; galat API hanya jika retryable.
      const canRetry = error instanceof ApiError ? error.retryable : true;
      if (!canRetry || attempt === maxRetries) throw error;
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay *= 2;
    }
  }
}

// Ubah galat API mentah menjadi pesan singkat yang bisa ditindaklanjuti.
function friendlyError(error, kind = 'text') {
  const status = error?.status;
  if (error?.quotaExhausted) {
    return kind === 'image'
      ? 'Kuota gambar AI untuk API Key ini habis atau belum aktif. Pakai tombol Buat Prompt Gambar, lampirkan logo dan tempel prompt di aplikasi Gemini, lalu unggah hasilnya.'
      : 'Kuota AI untuk API Key ini habis. Coba lagi nanti atau pakai API Key lain.';
  }
  if (status === 429) return 'Terlalu banyak permintaan. Tunggu satu menit lalu coba lagi.';
  if (status === 401 || status === 403 || (status === 400 && /api key/i.test(error?.message || ''))) {
    return 'API Key ditolak Google. Periksa kembali kuncinya di tombol API Key.';
  }
  if (status >= 500) return 'Server Google sedang bermasalah. Coba lagi sebentar lagi.';
  const msg = (error?.message || 'Terjadi kesalahan.').toString();
  return msg.length > 160 ? `${msg.slice(0, 160)}…` : msg;
}

// Data awal contoh UMKM (Kopi Sudut)
const INITIAL_BUSINESS_PROFILE = {
  name: 'Kopi Sudut',
  category: 'Kedai Kopi & Kuliner Rumahan',
  description: 'Kedai kopi lingkungan yang menyajikan kopi susu gula aren racikan biji kopi lokal Nusantara dan camilan hangat buatan sendiri dengan suasana akrab.',
  products: [
    { id: 'p1', name: 'Kopi Susu Gula Aren Sudut', price: 'Rp18.000', note: 'Biji robusta-arabika lokal + gula aren asli' },
    { id: 'p2', name: 'Roti Bakar Cokelat Keju', price: 'Rp15.000', note: 'Roti tebal panggang mentega' },
    { id: 'p3', name: 'Es Kopi Hitam Americano', price: 'Rp14.000', note: 'Segar tanpa gula' },
    { id: 'p4', name: 'Paket Hemat Pagi (Kopi Susu + Roti Bakar)', price: 'Rp30.000', note: 'Berlaku pukul 07.00 - 11.00 WITA' }
  ],
  address: 'Jl. Persatuan Raya No. 42, Sinjai Utara',
  serviceArea: 'Sinjai Utara & Sekitarnya (Bisa Pesan Antar)',
  hours: 'Setiap Hari, 07.00 - 22.00 WITA',
  whatsapp: '0812-3456-7890',
  usp: 'Biji kopi lokal pilihan, harga ramah di kantong, tempat nyaman untuk kerja atau santai sore.',
  targetAudience: 'Mahasiswa, pekerja kantoran, dan warga lokal pecinta kopi santai.',
  tone: 'Santai & Akrab',
  brandColor: '#92400E',
  accentColor: '#D97706',
  avoidWords: 'terbaik sedunia, nomor 1 di Indonesia, menyembuhkan penyakit, viral, dijamin bikin kaya'
};

const createPlaceholderArtwork = (title, bg1, bg2, emoji) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${bg1}"/>
        <stop offset="100%" stop-color="${bg2}"/>
      </linearGradient>
    </defs>
    <rect width="800" height="800" fill="url(#g)"/>
    <circle cx="400" cy="360" r="190" fill="rgba(255,255,255,0.14)"/>
    <text x="400" y="395" font-size="150" text-anchor="middle" dominant-baseline="middle">${emoji}</text>
    <text x="400" y="610" font-family="sans-serif" font-size="34" font-weight="bold" fill="#ffffff" text-anchor="middle">${title}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

const INITIAL_MEDIA_ASSETS = [
  {
    id: 'm1',
    name: 'Kopi Susu Gula Aren',
    tag: 'Menu',
    type: 'photo',
    url: createPlaceholderArtwork('Kopi Susu Gula Aren', '#78350F', '#B45309', '🧋'),
    createdAt: '2026-12-10'
  },
  {
    id: 'm2',
    name: 'Roti Bakar Hangat',
    tag: 'Menu',
    type: 'photo',
    url: createPlaceholderArtwork('Roti Bakar Cokelat Keju', '#9A3412', '#EA580C', '🍞'),
    createdAt: '2026-12-11'
  },
  {
    id: 'm3',
    name: 'Suasana Kedai Sore',
    tag: 'Suasana',
    type: 'photo',
    url: createPlaceholderArtwork('Sudut Santai Kedai', '#065F46', '#059669', '☕'),
    createdAt: '2026-12-11'
  }
];

const formatDateISO = (dateObj) => {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const addDays = (baseStr, days) => {
  const dt = new Date(baseStr + 'T00:00:00');
  dt.setDate(dt.getDate() + days);
  return formatDateISO(dt);
};

const TODAY_STR = '2026-12-12';

const INITIAL_POSTS = [
  {
    id: 'post-101',
    title: 'Kenalan dengan Kopi Susu Gula Aren Sudut',
    category: 'Produk Unggulan',
    platform: 'Instagram Feed',
    scheduledDate: addDays(TODAY_STR, 1),
    scheduledTime: '09:00',
    status: 'menunggu_persetujuan',
    hook: 'Butuh penyemangat pagi biar kerja makin fokus? ☕✨',
    caption:
      'Kenalan dulu sama andalan kami: Kopi Susu Gula Aren Sudut! Racikan biji kopi lokal pilihan berpadu sama manis legit gula aren asli, pas banget nemenin aktivitas pagi kamu.\n\nHarganya ramah banget, cuma Rp18.000 aja. Mampir langsung ke Jl. Persatuan Raya No. 42 atau pesan antar lewat WhatsApp ya!',
    cta: 'Pesan cepat via WhatsApp: 0812-3456-7890',
    hashtags: '#KopiSudut #KopiSusuGulaAren #NgopiSantai #UMKMIndonesia #KulinerLokal',
    mediaUrl: INITIAL_MEDIA_ASSETS[0].url,
    overlayText: 'Kopi Susu Gula Aren • Rp18.000',
    isAiImage: false,
    revisionNote: ''
  },
  {
    id: 'post-102',
    title: 'Promo Paket Hemat Pagi Kopi & Roti Bakar',
    category: 'Promo & Penawaran',
    platform: 'WhatsApp Status',
    scheduledDate: addDays(TODAY_STR, 2),
    scheduledTime: '07:30',
    status: 'menunggu_persetujuan',
    hook: 'Sarapan praktis sebelum mulai aktivitas hari ini! 🍞☕',
    caption:
      'Biar pagi nggak buru-buru tapi perut tetap kenyang, cobain Paket Hemat Pagi dari Kopi Sudut. Sudah dapat 1 Kopi Susu Gula Aren + 1 Roti Bakar Cokelat Keju cuma Rp30.000!\n\nBerlaku khusus pukul 07.00 - 11.00 WITA. Yuk mampir sebelum kehabisan!',
    cta: 'Chat WhatsApp sekarang buat pesan duluan: 0812-3456-7890',
    hashtags: '#SarapanPraktis #PaketHemat #KopiSudut #RotiBakar #JajanLokal',
    mediaUrl: INITIAL_MEDIA_ASSETS[1].url,
    overlayText: 'Paket Pagi Rp30.000 (07.00 - 11.00)',
    isAiImage: false,
    revisionNote: ''
  },
  {
    id: 'post-103',
    title: 'Info Jam Buka & Lokasi Kedai Akhir Pekan',
    category: 'Informasi Lokasi & Jam Buka',
    platform: 'Instagram Story',
    scheduledDate: addDays(TODAY_STR, 3),
    scheduledTime: '15:30',
    status: 'terjadwal',
    hook: 'Sore ini enaknya ngopi santai di mana ya? 🤔',
    caption:
      'Pintu Kopi Sudut selalu terbuka buat kamu yang pengen rehat sejenak atau ngerjain tugas dengan suasana nyaman. Kami buka setiap hari mulai pukul 07.00 sampai 22.00 WITA di Jl. Persatuan Raya No. 42, Sinjai Utara.\n\nKalau lagi mager keluar rumah, tenang aja—bisa pesan antar area Sinjai Utara!',
    cta: 'Klik link / hubungi WA 0812-3456-7890 untuk info lokasi & delivery',
    hashtags: '#TempatNgopi #SinjaiUtara #KopiSudut #NgopiSore #DukungUMKM',
    mediaUrl: INITIAL_MEDIA_ASSETS[2].url,
    overlayText: 'Buka Setiap Hari • 07.00 - 22.00 WITA',
    isAiImage: false,
    revisionNote: ''
  }
];

function VisualPreviewCard({
  mediaUrl,
  overlayText,
  businessName,
  brandColor,
  accentColor,
  templateStyle = 'modern-badge',
  isAiImage = false,
  aspectClass = 'aspect-square'
}) {
  return (
    <div className={`relative w-full ${aspectClass} rounded-2xl overflow-hidden bg-stone-200 shadow-inner select-none`}>
      {mediaUrl ? (
        <img src={mediaUrl} alt={overlayText || businessName} className="w-full h-full object-cover" />
      ) : (
        <div
          className="w-full h-full flex flex-col items-center justify-center p-6 text-white text-center"
          style={{ background: `linear-gradient(135deg, ${brandColor}, ${accentColor})` }}
        >
          <Store className="w-12 h-12 mb-2 opacity-90" />
          <p className="font-bold text-lg">{businessName}</p>
        </div>
      )}

      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/25 pointer-events-none" />

      <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
        <span
          className="px-3 py-1 rounded-full text-xs font-bold text-white shadow-sm backdrop-blur-sm"
          style={{ backgroundColor: `${brandColor}E6` }}
        >
          {businessName}
        </span>
        {isAiImage && (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-black/60 text-amber-200 border border-amber-400/30">
            Visual AI
          </span>
        )}
      </div>

      {overlayText && (
        <div className="absolute bottom-3 left-3 right-3">
          {templateStyle === 'modern-badge' && (
            <div className="bg-white/95 backdrop-blur-md p-3 rounded-xl shadow-lg border-l-4" style={{ borderColor: accentColor }}>
              <p className="text-stone-900 font-bold text-sm sm:text-base leading-snug">{overlayText}</p>
              <p className="text-[11px] text-stone-500 mt-0.5 flex items-center gap-1">
                <MessageCircle className="w-3 h-3 text-emerald-600" /> Pesan mudah via WhatsApp
              </p>
            </div>
          )}
          {templateStyle === 'bold-banner' && (
            <div
              className="p-3 rounded-xl text-white shadow-lg text-center"
              style={{ backgroundColor: `${brandColor}F2` }}
            >
              <p className="font-extrabold text-sm sm:text-base tracking-tight">{overlayText}</p>
            </div>
          )}
          {templateStyle === 'minimal-pill' && (
            <div className="inline-block bg-black/75 backdrop-blur-md px-3.5 py-2 rounded-lg text-white">
              <p className="font-semibold text-xs sm:text-sm">{overlayText}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');

  const [business, setBusiness] = useState(() => {
    try {
      const saved = localStorage.getItem('temankonten_business_v1');
      return saved ? JSON.parse(saved) : INITIAL_BUSINESS_PROFILE;
    } catch {
      return INITIAL_BUSINESS_PROFILE;
    }
  });

  const [posts, setPosts] = useState(() => {
    try {
      const saved = localStorage.getItem('temankonten_posts_v1');
      return saved ? JSON.parse(saved) : INITIAL_POSTS;
    } catch {
      return INITIAL_POSTS;
    }
  });

  const [mediaAssets, setMediaAssets] = useState(() => {
    try {
      const saved = localStorage.getItem('temankonten_media_v1');
      return saved ? JSON.parse(saved) : INITIAL_MEDIA_ASSETS;
    } catch {
      return INITIAL_MEDIA_ASSETS;
    }
  });

  const [customApiKey, setCustomApiKey] = useState(() => {
    try {
      return localStorage.getItem('temankonten_apikey_v1') || '';
    } catch {
      return '';
    }
  });
  const [isApiModalOpen, setIsApiModalOpen] = useState(false);
  const [showApiKeyText, setShowApiKeyText] = useState(false);
  const [isTestingApiKey, setIsTestingApiKey] = useState(false);
  const [apiKeyStatus, setApiKeyStatus] = useState(() => {
    try {
      return localStorage.getItem('temankonten_apikey_v1') ? 'saved' : 'default';
    } catch {
      return 'default';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('temankonten_business_v1', JSON.stringify(business));
    } catch (e) {
      console.warn('Gagal menyimpan profil:', e);
    }
  }, [business]);

  useEffect(() => {
    try {
      localStorage.setItem('temankonten_posts_v1', JSON.stringify(posts));
    } catch (e) {
      console.warn('Gagal menyimpan konten:', e);
    }
  }, [posts]);

  useEffect(() => {
    try {
      localStorage.setItem('temankonten_media_v1', JSON.stringify(mediaAssets));
    } catch (e) {
      console.warn('Gagal menyimpan media:', e);
    }
  }, [mediaAssets]);

  const [toast, setToast] = useState(null);
  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4200);
  };

  // Mengambil API Key pribadi pengguna (jika diisi di UI)
  const getActiveApiKey = () => customApiKey.trim() || DEFAULT_API_KEY;

  // Pemanggil terpusat:
  // - Jika pengguna mengisi API Key pribadi -> langsung memanggil Google AI Studio
  // - Jika kosong -> otomatis meneruskan ke Backend Proxy Vercel (/api/gemini) agar API Key server tetap rahasia
  const callGeminiApi = async (model, payload) => {
    const activeKey = getActiveApiKey();

    if (activeKey) {
      const directUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${activeKey}`;
      return await fetchWithRetry(directUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    }

    return await fetchWithRetry('/api/gemini', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, payload })
    });
  };

  const handleSaveAndTestApiKey = async () => {
    const trimmed = customApiKey.trim();
    localStorage.setItem('temankonten_apikey_v1', trimmed);

    if (!trimmed) {
      setApiKeyStatus('default');
      showToast('API Key pribadi dikosongkan. Aplikasi akan memakai mode server (/api/gemini) jika tersedia.');
      return;
    }

    setIsTestingApiKey(true);
    try {
      const testUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${trimmed}`;
      const res = await fetch(testUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: 'Balas singkat dengan satu kata: Siap' }] }]
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error?.message || `Kode error ${res.status}`);
      }

      setApiKeyStatus('verified');
      showToast('Berhasil! API Key Google AI Studio pribadi Anda aktif & siap digunakan.');
      setIsApiModalOpen(false);
    } catch (err) {
      setApiKeyStatus('error');
      showToast(`API Key tidak valid atau gagal terhubung: ${err.message}`, 'error');
    } finally {
      setIsTestingApiKey(false);
    }
  };

  const handleClearApiKey = () => {
    setCustomApiKey('');
    localStorage.removeItem('temankonten_apikey_v1');
    setApiKeyStatus('default');
    showToast('API Key pribadi dihapus dari perangkat ini.');
  };

  const stats = useMemo(() => {
    const pending = posts.filter((p) => p.status === 'menunggu_persetujuan');
    const scheduled = posts.filter((p) => p.status === 'terjadwal');
    const published = posts.filter((p) => p.status === 'diterbitkan');
    return { pending, scheduled, published };
  }, [posts]);

  // ============================================================================
  // STATE & LOGIKA AI GENERATOR (Google AI Studio / Gemini API)
  // ============================================================================
  const [createMode, setCreateMode] = useState('single');
  const [selectedProductId, setSelectedProductId] = useState(business.products[0]?.id || '');
  const [selectedCategory, setSelectedCategory] = useState('Produk Unggulan');
  const [selectedPlatform, setSelectedPlatform] = useState('Instagram Feed');
  const [selectedTone, setSelectedTone] = useState(business.tone || 'Santai & Akrab');
  const [extraContext, setExtraContext] = useState('');
  const [targetDate, setTargetDate] = useState(addDays(TODAY_STR, 1));
  const [targetTime, setTargetTime] = useState('10:00');

  const [isGeneratingText, setIsGeneratingText] = useState(false);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [draftResult, setDraftResult] = useState({
    title: '',
    hook: '',
    caption: '',
    cta: '',
    hashtags: '',
    overlayText: '',
    mediaUrl: mediaAssets[0]?.url || '',
    templateStyle: 'modern-badge',
    isAiImage: false
  });
  const [aiImagePrompt, setAiImagePrompt] = useState('');
  const [imagePromptText, setImagePromptText] = useState('');
  const [imagePromptLang, setImagePromptLang] = useState('en');
  const [isBuildingImagePrompt, setIsBuildingImagePrompt] = useState(false);

  const [planDuration, setPlanDuration] = useState('7_hari');
  const [planCampaignTopic, setPlanCampaignTopic] = useState('');
  const [isGeneratingPlan, setIsGeneratingPlan] = useState(false);
  const [generatedIdeas, setGeneratedIdeas] = useState([]);

  const buildFactualBusinessContext = () => {
    const productList =
      business.products.length > 0
        ? business.products.map((p) => `- ${p.name}: ${p.price} (${p.note || 'Tersedia'})`).join('\n')
        : 'Belum ada daftar produk spesifik.';

    return `
PROFIL USAHA (FAKTA WAJIB DIPATUHI):
- Nama Usaha: ${business.name}
- Kategori: ${business.category}
- Deskripsi: ${business.description}
- Daftar Produk & Harga Resmi:
${productList}
- Alamat: ${business.address}
- Area Layanan: ${business.serviceArea}
- Jam Operasional: ${business.hours}
- Kontak WhatsApp: ${business.whatsapp}
- Keunggulan Utama: ${business.usp}
- Target Pelanggan: ${business.targetAudience}
- Gaya Bahasa: ${selectedTone}
- KATA/KLAIM YANG DILARANG KERAS: ${business.avoidWords}

ATURAN PENGAMAN KUALITAS AI:
1. DILARANG mengarang harga, diskon, alamat, nomor WhatsApp, atau jam buka di luar data di atas.
2. Gunakan bahasa Indonesia yang natural, hangat, akrab, dan mudah dipahami audiens lokal (bukan bahasa terjemahan kaku).
3. Jangan membuat testimoni palsu atau klaim berlebihan yang dilarang.
    `.trim();
  };

  const handleGenerateSingleContent = async () => {
    setIsGeneratingText(true);
    try {
      const chosenProduct = business.products.find((p) => p.id === selectedProductId);
      const productFocusText = chosenProduct
        ? `Fokus produk utama: ${chosenProduct.name} dengan harga resmi ${chosenProduct.price} (${chosenProduct.note}).`
        : 'Fokus pada profil usaha secara umum.';

      const systemInstruction = `Kamu adalah asisten pemasaran media sosial khusus UMKM Indonesia bernama TemanKonten AI. Tugasmu membantu pemilik usaha membuat konten media sosial yang jujur, menarik, dan siap tayang tanpa jargon pemasaran yang rumit.\n\n${buildFactualBusinessContext()}`;

      const userQuery = `Buatkan satu paket konten media sosial untuk platform "${selectedPlatform}" dengan kategori "${selectedCategory}".
${productFocusText}
${extraContext ? `Catatan tambahan dari pemilik usaha: "${extraContext}"` : ''}

Berikan output dalam format JSON yang valid dengan properti:
- title: judul singkat ide konten (maksimal 60 karakter)
- hook: 1 kalimat pembuka yang menarik perhatian di baris pertama
- caption: isi caption lengkap (2-3 paragraf singkat, natural, mencantumkan fakta harga/alamat/jam buka secara akurat jika relevan)
- cta: kalimat ajakan bertindak yang mengarahkan ke WhatsApp (${business.whatsapp}) atau datang ke toko
- hashtags: 4-6 hashtag relevan dalam satu string dipisah spasi
- overlayText: teks singkat maksimal 45 karakter untuk ditempel pada foto produk (misalnya nama produk & harga resmi)`;

      const payload = {
        contents: [{ role: 'user', parts: [{ text: userQuery }] }],
        systemInstruction: { parts: [{ text: systemInstruction }] },
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
              hook: { type: 'STRING' },
              caption: { type: 'STRING' },
              cta: { type: 'STRING' },
              hashtags: { type: 'STRING' },
              overlayText: { type: 'STRING' }
            },
            required: ['title', 'hook', 'caption', 'cta', 'hashtags', 'overlayText']
          }
        }
      };

      const result = await callGeminiApi('gemini-3.8-flash', payload);
      const rawText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) throw new Error('Respons AI kosong. Silakan periksa pengaturan API Key Anda.');

      const parsed = JSON.parse(rawText);
      setDraftResult((prev) => ({
        ...prev,
        title: parsed.title || '',
        hook: parsed.hook || '',
        caption: parsed.caption || '',
        cta: parsed.cta || '',
        hashtags: parsed.hashtags || '',
        overlayText: parsed.overlayText || ''
      }));

      if (chosenProduct) {
        setAiImagePrompt(
          `Foto produk komersial yang hangat dan menggugah selera untuk ${chosenProduct.name} (${business.category}), pencahayaan alami pagi hari, meja kayu estetik, tanpa teks tulisan di dalam gambar`
        );
      }

      showToast('Caption dan materi konten berhasil disiapkan oleh AI!');
    } catch (error) {
      console.error(error);
      showToast(`Gagal membuat konten: ${friendlyError(error)}`, 'error');
    } finally {
      setIsGeneratingText(false);
    }
  };

  const handleGenerateAiVisual = async () => {
    const promptToUse =
      aiImagePrompt.trim() ||
      `Foto estetika produk ${business.category} milik ${business.name}, pencahayaan alami hangat, bersih, siap untuk promosi media sosial UMKM, tanpa tulisan teks`;

    setIsGeneratingImage(true);
    try {
      const payload = {
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `${promptToUse}. Pastikan tidak ada teks atau huruf acak di dalam gambar karena teks harga akan ditambahkan terpisah.`
              }
            ]
          }
        ],
        generationConfig: {
          responseModalities: ['IMAGE'],
          imageConfig: {
            aspectRatio: selectedPlatform === 'Instagram Story' || selectedPlatform === 'WhatsApp Status' ? '9:16' : '1:1'
          }
        }
      };

      const result = await callGeminiApi('gemini-3.1-flash-image', payload);
      const imagePart = result?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
      if (!imagePart?.inlineData?.data) {
        throw new Error('Model tidak mengembalikan gambar. Coba ubah deskripsi visual.');
      }

      const mimeType = imagePart.inlineData.mimeType || 'image/png';
      const dataUrl = `data:${mimeType};base64,${imagePart.inlineData.data}`;

      setDraftResult((prev) => ({
        ...prev,
        mediaUrl: dataUrl,
        isAiImage: true
      }));

      const newAsset = {
        id: `m-${Date.now()}`,
        name: `Visual AI - ${draftResult.title || business.name}`,
        tag: 'Visual AI',
        type: 'ai-image',
        url: dataUrl,
        createdAt: TODAY_STR
      };
      setMediaAssets((prev) => [newAsset, ...prev]);

      showToast('Visual pendukung AI selesai dibuat & disimpan ke Pustaka!');
    } catch (error) {
      console.error(error);
      showToast(`Gagal membuat gambar AI: ${friendlyError(error, 'image')}`, 'error');
    } finally {
      setIsGeneratingImage(false);
    }
  };

  // Membuat prompt gambar profesional (teks) untuk ditempel ke aplikasi Gemini.
  // Adegan foto disesuaikan AI dengan jenis produk; tata letak logo, caption, dan harga
  // dibuat tetap (logo kanan atas, caption + harga kanan bawah) agar semua konten seragam.
  // Hanya memakai model teks, jadi tetap jalan walau kuota gambar API habis.
  const handleBuildImagePrompt = async () => {
    setIsBuildingImagePrompt(true);
    try {
      const chosenProduct = business.products.find((p) => p.id === selectedProductId);
      const isVertical = selectedPlatform === 'Instagram Story' || selectedPlatform === 'WhatsApp Status';
      const isEn = imagePromptLang === 'en';
      const subject =
        aiImagePrompt.trim() ||
        (chosenProduct ? `${chosenProduct.name} (${chosenProduct.note})` : `produk khas ${business.category}`);
      const contentContext = [
        draftResult.title && `Judul konten: ${draftResult.title}`,
        draftResult.hook && `Hook: ${draftResult.hook}`
      ]
        .filter(Boolean)
        .join('\n');

      const systemInstruction =
        'Kamu adalah art director dan fotografer produk untuk UMKM kuliner Indonesia. Kamu menulis deskripsi adegan foto yang detail dan spesifik untuk model gambar Gemini.';

      const userQuery = `Susun bagian adegan foto dan dua baris caption untuk satu gambar promosi.

Data usaha:
- Nama usaha: ${business.name}
- Kategori: ${business.category}
- Gaya komunikasi: ${selectedTone}
- Target pelanggan: ${business.targetAudience}

Subjek utama: ${subject}
${contentContext}
${extraContext ? `Catatan pemilik usaha: ${extraContext}` : ''}

GAYA FOTO ACUAN (wajib dipertahankan untuk semua produk):
Fotografi produk editorial yang moody dan low-key. Latar gelap (sofa/dinding kafe cokelat espresso hampir hitam), produk berada di sudut meja kayu pucat berserat halus di bagian kiri-bawah gambar, satu sumber cahaya jendela yang lembut dari samping dengan bayangan diagonal halus, kedalaman bidang dangkal, nuansa kafe premium dan hangat. Sisi kanan dan area kanan-bawah gambar dibiarkan gelap dan lapang untuk teks.

Tugasmu:
1. "scene": satu paragraf deskripsi adegan dalam ${isEn ? 'bahasa Inggris' : 'bahasa Indonesia'}. Pertahankan gaya foto acuan di atas, tetapi sesuaikan wadah/piring/gelas, alas, garnish alami, tekstur, uap/embun, dan penataan dengan jenis produk di atas (minuman, makanan berat, camilan, dsb.). Sebut sudut kamera dan pencahayaan. JANGAN menyebut teks, logo, atau tulisan apa pun di dalam deskripsi adegan.
2. "captionLine1" dan "captionLine2": dua baris caption pendek dalam bahasa Indonesia untuk ditempel di gambar, masing-masing maksimal 36 karakter, sesuai gaya komunikasi. Jangan memuat harga, diskon, atau klaim yang tidak ada di data.

Balas dalam JSON valid.`;

      const payload = {
        contents: [{ role: 'user', parts: [{ text: userQuery }] }],
        systemInstruction: { parts: [{ text: systemInstruction }] },
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              scene: { type: 'STRING' },
              captionLine1: { type: 'STRING' },
              captionLine2: { type: 'STRING' }
            },
            required: ['scene', 'captionLine1', 'captionLine2']
          }
        }
      };

      const result = await callGeminiApi('gemini-3.8-flash', payload);
      const parts = result?.candidates?.[0]?.content?.parts || [];
      const rawText = parts
        .filter((part) => part.text && !part.thought)
        .map((part) => part.text)
        .join('')
        .trim();
      if (!rawText) throw new Error('Respons AI kosong. Silakan periksa pengaturan API Key Anda.');

      const parsed = JSON.parse(rawText);
      const line1 = (parsed.captionLine1 || '').trim();
      const line2 = (parsed.captionLine2 || '').trim();
      const line3 = chosenProduct ? `${chosenProduct.name} - ${chosenProduct.price}` : '';

      const ratio = isVertical ? '9:16 vertical (1080x1920)' : '4:5 portrait (1080x1350)';
      const ratioId = isVertical ? '9:16 vertikal (1080x1920)' : '4:5 potret (1080x1350)';
      const textLines = [
        line1 && `  - ${isEn ? 'Line 1 (regular)' : 'Baris 1 (biasa)'}: "${line1}"`,
        line2 && `  - ${isEn ? 'Line 2 (regular)' : 'Baris 2 (biasa)'}: "${line2}"`,
        line3 && `  - ${isEn ? 'Line 3 (bold italic)' : 'Baris 3 (tebal miring)'}: "${line3}"`
      ]
        .filter(Boolean)
        .join('\n');

      const layoutBlock = isEn
        ? `LAYOUT AND TEXT (follow exactly):
- Canvas: ${ratio}. Keep the whole right side and the bottom-right area clean and dark so the text stays legible.
- Logo: use the attached ${business.name} logo as a reference image. Place it in the top-right corner, kept small and subtle like a discreet brand mark: about 14% of the image width (roughly 150 px wide on a 1080 px wide canvas), never more than 15%, with a margin of about 7% from the top and right edges. It must stay clearly smaller than the product. Recolor it pure white. Keep the letterforms exactly as in the attachment; do not redraw, restyle, or translate it.
- Text block in the bottom-right corner, right-aligned, white, clean modern sans-serif, with a margin of about 7% from the right and bottom edges:
${textLines}
- Render the quoted text exactly as written, letter by letter. No other text, no extra logos, no watermark anywhere in the image.`
        : `TATA LETAK DAN TEKS (ikuti persis):
- Kanvas: ${ratioId}. Biarkan seluruh sisi kanan dan area kanan-bawah tetap gelap dan lapang agar teks terbaca jelas.
- Logo: pakai logo ${business.name} yang saya lampirkan sebagai gambar referensi. Letakkan di pojok kanan atas dengan ukuran kecil dan halus seperti tanda merek yang tidak mencolok: lebar sekitar 14% dari lebar gambar (kira-kira 150 px pada kanvas selebar 1080 px), tidak boleh lebih dari 15%, dengan jarak sekitar 7% dari tepi atas dan kanan. Ukurannya harus jelas lebih kecil dari produk. Warnai putih bersih. Bentuk huruf harus sama persis dengan lampiran; jangan digambar ulang, diubah gayanya, atau diterjemahkan.
- Blok teks di pojok kanan bawah, rata kanan, warna putih, font sans-serif modern yang bersih, dengan jarak sekitar 7% dari tepi kanan dan bawah:
${textLines}
- Tulis teks dalam tanda kutip persis seperti aslinya, huruf demi huruf. Tidak ada teks lain, logo tambahan, atau watermark di mana pun dalam gambar.`;

      setImagePromptText(`${(parsed.scene || '').trim()}\n\n${layoutBlock}`);
      showToast('Prompt gambar siap! Lampirkan logo di Gemini, lalu tempel prompt ini.');
    } catch (error) {
      console.error(error);
      showToast(`Gagal membuat prompt gambar: ${friendlyError(error)}`, 'error');
    } finally {
      setIsBuildingImagePrompt(false);
    }
  };

  const handleCopyImagePrompt = async () => {
    try {
      await navigator.clipboard.writeText(imagePromptText);
      showToast('Prompt gambar disalin! Tempel di aplikasi Gemini.');
    } catch (e) {
      showToast('Gagal menyalin otomatis. Tekan lama pada teks prompt lalu pilih Salin.', 'error');
    }
  };

  const handleGenerateContentPlan = async () => {
    setIsGeneratingPlan(true);
    try {
      const countMap = {
        hari_ini: '2 ide konten untuk hari ini (pagi dan sore)',
        '7_hari': '5 ide konten terstruktur untuk 7 hari ke depan dengan variasi kategori',
        kampanye: `4 ide konten bertema kampanye khusus: "${planCampaignTopic || 'Promo Akhir Pekan & Pelanggan Setia'}"`
      };

      const systemInstruction = `Kamu adalah perencana konten media sosial untuk UMKM Indonesia.\n\n${buildFactualBusinessContext()}`;
      const userQuery = `Susun ${countMap[planDuration]}.
Untuk setiap ide, berikan:
- dayOffset: angka urutan hari mulai dari 1
- category: salah satu dari [Produk Unggulan, Behind the Scenes, Edukasi & Tips, Promo & Penawaran, Informasi Lokasi & Jam Buka, Interaksi Pelanggan]
- platform: salah satu dari [Instagram Feed, Instagram Story, WhatsApp Status]
- title: judul ide konten yang jelas
- visualConcept: saran singkat foto apa yang perlu diambil pemilik usaha dengan HP-nya
- hook: kalimat pembuka caption
- caption: draf caption siap pakai yang mematuhi harga dan fakta usaha
- cta: ajakan bertindak ke WhatsApp ${business.whatsapp}
- hashtags: 4 hashtag relevan
- overlayText: teks singkat untuk banner foto (maks 40 karakter)`;

      const payload = {
        contents: [{ role: 'user', parts: [{ text: userQuery }] }],
        systemInstruction: { parts: [{ text: systemInstruction }] },
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                dayOffset: { type: 'INTEGER' },
                category: { type: 'STRING' },
                platform: { type: 'STRING' },
                title: { type: 'STRING' },
                visualConcept: { type: 'STRING' },
                hook: { type: 'STRING' },
                caption: { type: 'STRING' },
                cta: { type: 'STRING' },
                hashtags: { type: 'STRING' },
                overlayText: { type: 'STRING' }
              },
              required: ['dayOffset', 'category', 'platform', 'title', 'visualConcept', 'hook', 'caption', 'cta', 'hashtags', 'overlayText']
            }
          }
        }
      };

      const result = await callGeminiApi('gemini-3.8-flash', payload);
      const rawText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) throw new Error('Respons ide konten kosong.');

      const ideas = JSON.parse(rawText);
      setGeneratedIdeas(ideas);
      showToast(`${ideas.length} ide konten berhasil disusun untuk ${business.name}!`);
    } catch (error) {
      console.error(error);
      showToast(`Gagal menyusun ide konten: ${friendlyError(error)}`, 'error');
    } finally {
      setIsGeneratingPlan(false);
    }
  };

  const handleSendDraftToApproval = () => {
    if (!draftResult.caption.trim()) {
      showToast('Silakan buat atau tulis caption terlebih dahulu.', 'error');
      return;
    }

    const newPost = {
      id: `post-${Date.now()}`,
      title: draftResult.title || `Konten ${selectedCategory}`,
      category: selectedCategory,
      platform: selectedPlatform,
      scheduledDate: targetDate,
      scheduledTime: targetTime,
      status: 'menunggu_persetujuan',
      hook: draftResult.hook,
      caption: draftResult.caption,
      cta: draftResult.cta,
      hashtags: draftResult.hashtags,
      mediaUrl: draftResult.mediaUrl || mediaAssets[0]?.url || '',
      overlayText: draftResult.overlayText,
      isAiImage: draftResult.isAiImage,
      revisionNote: ''
    };

    setPosts((prev) => [newPost, ...prev]);
    showToast('Konten masuk ke antrean Persetujuan. Silakan periksa sebelum dijadwalkan!');
    setActiveTab('approval');
  };

  const handleSendIdeaToApproval = (idea, idx) => {
    const assetMatch = mediaAssets[idx % mediaAssets.length];
    const newPost = {
      id: `post-${Date.now()}-${idx}`,
      title: idea.title,
      category: idea.category,
      platform: idea.platform,
      scheduledDate: addDays(TODAY_STR, idea.dayOffset || 1),
      scheduledTime: '10:00',
      status: 'menunggu_persetujuan',
      hook: idea.hook,
      caption: idea.caption,
      cta: idea.cta,
      hashtags: idea.hashtags,
      mediaUrl: assetMatch?.url || '',
      overlayText: idea.overlayText,
      isAiImage: false,
      revisionNote: ''
    };

    setPosts((prev) => [newPost, ...prev]);
    setGeneratedIdeas((prev) => prev.filter((_, i) => i !== idx));
    showToast(`"${idea.title}" dikirim ke antrean Persetujuan!`);
  };

  const handleDownloadCompositeImage = async (postItem) => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1080;
      const ctx = canvas.getContext('2d');

      ctx.fillStyle = business.brandColor || '#92400E';
      ctx.fillRect(0, 0, 1080, 1080);

      if (postItem.mediaUrl) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        await new Promise((resolve) => {
          img.onload = resolve;
          img.onerror = resolve;
          img.src = postItem.mediaUrl;
        });
        if (img.width > 0) {
          ctx.drawImage(img, 0, 0, 1080, 1080);
        }
      }

      const grad = ctx.createLinearGradient(0, 620, 0, 1080);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.82)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 620, 1080, 460);

      ctx.fillStyle = business.brandColor || '#92400E';
      ctx.beginPath();
      ctx.roundRect(48, 48, 360, 68, 34);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText(business.name, 80, 92);

      if (postItem.overlayText) {
        ctx.fillStyle = 'rgba(255,255,255,0.96)';
        ctx.beginPath();
        ctx.roundRect(48, 860, 984, 165, 24);
        ctx.fill();

        ctx.fillStyle = business.accentColor || '#D97706';
        ctx.fillRect(48, 860, 14, 165);

        ctx.fillStyle = '#1C1917';
        ctx.font = 'bold 40px sans-serif';
        ctx.fillText(postItem.overlayText.slice(0, 42), 92, 932);

        ctx.fillStyle = '#57534E';
        ctx.font = '28px sans-serif';
        ctx.fillText(`WhatsApp: ${business.whatsapp} • ${business.address.slice(0, 38)}`, 92, 988);
      }

      const link = document.createElement('a');
      link.download = `${business.name.toLowerCase().replace(/\s+/g, '-')}-konten.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      showToast('Gambar siap tayang berhasil diunduh ke perangkat!');
    } catch (e) {
      console.error(e);
      showToast('Gagal mengunduh gambar gabungan.', 'error');
    }
  };

  // ============================================================================
  // STATE & LOGIKA PERSETUJUAN KONTEN (APPROVAL QUEUE)
  // ============================================================================
  const [editingPostId, setEditingPostId] = useState(null);
  const [editBuffer, setEditBuffer] = useState(null);
  const [revisingPostId, setRevisingPostId] = useState(null);

  const startEditingPost = (post) => {
    setEditingPostId(post.id);
    setEditBuffer({ ...post });
  };

  const saveEditedPost = () => {
    if (!editBuffer) return;
    setPosts((prev) => prev.map((p) => (p.id === editBuffer.id ? editBuffer : p)));
    setEditingPostId(null);
    setEditBuffer(null);
    showToast('Perubahan konten berhasil disimpan.');
  };

  const approveAndSchedulePost = (postId) => {
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, status: 'terjadwal' } : p))
    );
    showToast('Konten disetujui & masuk jadwal tayang!');
  };

  const markPostPublished = (postId) => {
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, status: 'diterbitkan' } : p))
    );
    showToast('Status konten ditandai sudah diterbitkan!');
  };

  const deletePost = (postId) => {
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    showToast('Konten dihapus dari daftar.');
  };

  const handleAiRevisePost = async (post, note) => {
    if (!note.trim()) {
      showToast('Tulis catatan singkat bagian mana yang ingin diubah.', 'error');
      return;
    }
    setRevisingPostId(post.id);
    try {
      const systemInstruction = `Kamu adalah asisten media sosial UMKM. Perbaiki draf caption sesuai catatan pemilik usaha tanpa mengubah fakta harga, alamat, atau jam buka.\n\n${buildFactualBusinessContext()}`;
      const userQuery = `Draf saat ini:
Hook: ${post.hook}
Caption: ${post.caption}
CTA: ${post.cta}

Catatan revisi dari pemilik usaha: "${note}"

Berikan hasil revisi dalam JSON dengan properti: hook, caption, cta, hashtags.`;

      const payload = {
        contents: [{ role: 'user', parts: [{ text: userQuery }] }],
        systemInstruction: { parts: [{ text: systemInstruction }] },
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              hook: { type: 'STRING' },
              caption: { type: 'STRING' },
              cta: { type: 'STRING' },
              hashtags: { type: 'STRING' }
            },
            required: ['hook', 'caption', 'cta', 'hashtags']
          }
        }
      };

      const result = await callGeminiApi('gemini-3.8-flash', payload);
      const rawText = result?.candidates?.[0]?.content?.parts?.[0]?.text;
      const revised = JSON.parse(rawText);

      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? {
                ...p,
                hook: revised.hook,
                caption: revised.caption,
                cta: revised.cta,
                hashtags: revised.hashtags,
                revisionNote: ''
              }
            : p
        )
      );
      showToast('Caption berhasil direvisi oleh AI!');
    } catch (error) {
      showToast(`Gagal merevisi: ${friendlyError(error)}`, 'error');
    } finally {
      setRevisingPostId(null);
    }
  };

  // ============================================================================
  // STATE KALENDER & PUSTAKA MEDIA & PROFIL USAHA
  // ============================================================================
  const [calendarFilterStatus, setCalendarFilterStatus] = useState('semua');
  const [selectedCalendarDate, setSelectedCalendarDate] = useState(TODAY_STR);

  const weekDays = useMemo(() => {
    const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    return Array.from({ length: 7 }, (_, i) => {
      const dateStr = addDays(TODAY_STR, i);
      const d = new Date(dateStr + 'T00:00:00');
      return {
        dateStr,
        dayName: dayNames[d.getDay()],
        dayNum: d.getDate(),
        monthShort: d.toLocaleDateString('id-ID', { month: 'short' })
      };
    });
  }, []);

  const fileInputRef = useRef(null);
  const [uploadTag, setUploadTag] = useState('Menu');

  const handleUploadAsset = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      showToast('Ukuran foto maksimal 4MB agar ringan di ponsel.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const newAsset = {
        id: `m-${Date.now()}`,
        name: file.name.replace(/\.[^/.]+$/, ''),
        tag: uploadTag,
        type: 'photo',
        url: reader.result,
        createdAt: TODAY_STR
      };
      setMediaAssets((prev) => [newAsset, ...prev]);
      setDraftResult((prev) => ({ ...prev, mediaUrl: reader.result, isAiImage: false }));
      showToast('Foto produk berhasil ditambahkan ke Pustaka!');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const [newProduct, setNewProduct] = useState({ name: '', price: '', note: '' });
  const handleAddProduct = () => {
    if (!newProduct.name.trim() || !newProduct.price.trim()) {
      showToast('Isi nama produk dan harga resminya terlebih dahulu.', 'error');
      return;
    }
    setBusiness((prev) => ({
      ...prev,
      products: [
        ...prev.products,
        { id: `p-${Date.now()}`, name: newProduct.name.trim(), price: newProduct.price.trim(), note: newProduct.note.trim() }
      ]
    }));
    setNewProduct({ name: '', price: '', note: '' });
    showToast('Produk ditambahkan ke katalog fakta usaha!');
  };

  const handleRemoveProduct = (id) => {
    setBusiness((prev) => ({
      ...prev,
      products: prev.products.filter((p) => p.id !== id)
    }));
  };

  const handleCopyFullCaption = (post) => {
    const fullText = `${post.hook}\n\n${post.caption}\n\n${post.cta}\n\n${post.hashtags}`;
    navigator.clipboard?.writeText(fullText);
    showToast('Caption & hashtag disalin! Siap ditempel ke Instagram / WhatsApp.');
  };

  const todayLabel = new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 11) return 'Selamat pagi';
    if (h < 15) return 'Selamat siang';
    if (h < 18) return 'Selamat sore';
    return 'Selamat malam';
  })();

  const navItems = [
    { id: 'dashboard', label: 'Beranda', icon: LayoutDashboard },
    { id: 'create', label: 'Buat Konten', icon: Sparkles },
    { id: 'approval', label: 'Persetujuan', icon: CheckCircle2, badge: stats.pending.length },
    { id: 'calendar', label: 'Kalender', icon: CalendarIcon },
    { id: 'library', label: 'Pustaka', icon: ImageIcon },
    { id: 'profile', label: 'Profil Usaha', icon: Store }
  ];

  const hasPersonalKey = customApiKey.trim().length > 10;

  return (
    <div className="min-h-screen bg-stone-50 text-stone-800 flex flex-col md:flex-row font-sans pb-20 md:pb-0">
      {/* Toast Notification Mengambang */}
      {toast && (
        <div
          className={`fixed top-4 right-4 left-4 md:left-auto md:max-w-md z-50 px-4 py-3.5 rounded-2xl shadow-xl border flex items-center gap-3 transition-all ${
            toast.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-emerald-900 border-emerald-700 text-white'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0" />
          )}
          <p className="text-sm font-medium leading-snug">{toast.message}</p>
        </div>
      )}

      {/* MODAL PENGATURAN GOOGLE AI STUDIO API KEY PRIBADI */}
      {isApiModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-stone-200 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-900 flex items-center justify-center">
                  <Key className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-lg text-stone-900">API Key Google AI Studio</h3>
                  <p className="text-xs text-stone-500">Gunakan akun Gemini pribadi Anda sendiri</p>
                </div>
              </div>
              <button
                onClick={() => setIsApiModalOpen(false)}
                className="p-1.5 rounded-xl text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 text-xs text-stone-700 space-y-2">
              <p className="font-bold text-stone-900">Cara mendapatkan API Key gratis dari Google AI Studio:</p>
              <ol className="list-decimal list-inside space-y-1 text-stone-600">
                <li>
                  Buka halaman{' '}
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noreferrer"
                    className="text-amber-800 font-bold underline inline-flex items-center gap-0.5"
                  >
                    Google AI Studio (aistudio.google.com/apikey) <ExternalLink className="w-3 h-3" />
                  </a>
                </li>
                <li>Login dengan akun Google/Gmail pribadi, lalu klik <strong>Create API key</strong>.</li>
                <li>Salin kode yang diawali <code className="bg-stone-200 px-1 rounded">AIzaSy...</code> dan tempel di kolom bawah ini.</li>
              </ol>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-stone-800">
                Masukkan Google AI Studio API Key Pribadi Anda
              </label>
              <div className="relative">
                <input
                  type={showApiKeyText ? 'text' : 'password'}
                  value={customApiKey}
                  onChange={(e) => setCustomApiKey(e.target.value)}
                  placeholder="Contoh: AIzaSyD-xxxxxxxxxxxxxxxxxxxxxxxxx"
                  className="w-full pl-3.5 pr-11 py-3 rounded-xl border border-stone-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-600"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKeyText(!showApiKeyText)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                  title={showApiKeyText ? 'Sembunyikan API Key' : 'Tampilkan API Key'}
                >
                  {showApiKeyText ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-stone-500">
                Aman untuk deployment publik: kunci disimpan lokal di browser perangkat Anda dan tidak pernah tertulis di kode sumber.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              {customApiKey.trim() ? (
                <button
                  onClick={handleClearApiKey}
                  className="px-3.5 py-2.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold"
                >
                  Hapus Key
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setIsApiModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold"
                >
                  Tutup
                </button>
                <button
                  onClick={handleSaveAndTestApiKey}
                  disabled={isTestingApiKey}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
                >
                  {isTestingApiKey ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Menguji Koneksi...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" /> Simpan & Tes API Key
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sidebar Navigasi Desktop */}
      <aside className="hidden md:flex md:w-64 lg:w-72 md:flex-col md:fixed md:inset-y-0 bg-white border-r border-stone-200 p-5 justify-between">
        <div>
          <div className="flex items-center gap-3 px-2 mb-6">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center text-white"
              style={{ background: 'linear-gradient(135deg, #8f7bff, #5a3ee0)', boxShadow: '0 0 28px rgba(124,92,255,.35)' }}
            >
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-extrabold text-lg tracking-tight text-stone-900">TemanKonten AI</h1>
              <p className="text-xs text-stone-500">Asisten Media Sosial UMKM</p>
            </div>
          </div>

          <div className="mb-5 p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200/80">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">Usaha Aktif</p>
            <p className="font-bold text-stone-900 truncate mt-0.5">{business.name}</p>
            <p className="text-xs text-stone-600 truncate">{business.category}</p>
          </div>

          <nav className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl text-sm font-semibold transition-all ${
                    isActive
                      ? 'bg-amber-900 text-white shadow-sm'
                      : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-5 h-5" />
                    {item.label}
                  </span>
                  {item.badge > 0 && (
                    <span
                      className={`px-2 py-0.5 text-xs rounded-full font-bold ${
                        isActive ? 'bg-amber-400 text-amber-950' : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3">
          <button
            onClick={() => setIsApiModalOpen(true)}
            className="w-full p-3 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/10 text-white text-left transition-all flex items-center justify-between shadow-sm"
          >
            <div className="flex items-center gap-2.5">
              <Key className="w-4 h-4 text-amber-400 shrink-0" />
              <div>
                <p className="text-xs font-bold">API Key Google AI</p>
                <p className="text-[10px] text-stone-300">
                  {hasPersonalKey ? 'Akun Pribadi Aktif' : 'Klik untuk atur API Key'}
                </p>
              </div>
            </div>
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                apiKeyStatus === 'verified' || hasPersonalKey ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
          </button>

          <div className="p-3.5 rounded-2xl bg-stone-100 border border-stone-200 text-xs text-stone-600 space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-stone-800">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Kontrol Penuh Pemilik
            </div>
            <p className="leading-relaxed text-[11px]">
              Konten hanya dijadwalkan setelah Anda menekan <strong>Setujui</strong>.
            </p>
          </div>
        </div>
      </aside>

      {/* Header Mobile */}
      <header className="md:hidden sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-stone-200 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center text-white"
            style={{ background: 'linear-gradient(135deg, #8f7bff, #5a3ee0)' }}
          >
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h1 className="font-extrabold text-base text-stone-900 leading-tight">TemanKonten AI</h1>
            <p className="text-[11px] text-stone-500 truncate max-w-[140px]">{business.name}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setIsApiModalOpen(true)}
            className="px-2.5 py-1.5 rounded-xl bg-white/10 border border-white/10 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Key className="w-3.5 h-3.5 text-amber-400" />
            <span>API Key</span>
            <span
              className={`w-2 h-2 rounded-full ${hasPersonalKey ? 'bg-emerald-400' : 'bg-amber-400'}`}
            />
          </button>
          <button
            onClick={() => setActiveTab('profile')}
            className="px-2.5 py-1.5 rounded-xl bg-stone-100 text-xs font-semibold text-stone-700 flex items-center gap-1"
          >
            <Store className="w-3.5 h-3.5" /> Profil
          </button>
        </div>
      </header>

      {/* Konten Utama */}
      <main className="flex-1 md:pl-64 lg:pl-72">
        <div className="max-w-5xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
          {/* 1. HALAMAN BERANDA */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              <div
                className="rounded-3xl p-6 sm:p-8 text-white relative overflow-hidden border border-white/10"
                style={{
                  background:
                    'radial-gradient(60% 90% at 100% 0%, rgba(124,92,255,0.32), transparent 70%), radial-gradient(50% 70% at 0% 100%, rgba(0,212,255,0.08), transparent 70%), #121218'
                }}
              >
                <div className="relative z-10 max-w-2xl space-y-3">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-amber-100 text-xs font-semibold">
                    <Sparkles className="w-3.5 h-3.5" /> {todayLabel}
                  </span>
                  <h2 className="font-display text-4xl sm:text-5xl">
                    {greeting}, {business.name}
                  </h2>
                  <p className="text-amber-100/95 text-sm sm:text-base leading-relaxed">
                    {stats.pending.length > 0
                      ? `Ada ${stats.pending.length} konten yang sudah disiapkan AI dan menunggu pemeriksaan Anda sebelum dijadwalkan.`
                      : 'Semua draf konten sudah rapi! Yuk siapkan ide konten baru untuk beberapa hari ke depan.'}
                  </p>

                  <div className="pt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <button
                      onClick={() => setActiveTab('create')}
                      className="px-4 py-3.5 rounded-2xl bg-amber-400 hover:bg-amber-300 text-amber-950 font-bold text-sm flex items-center justify-center gap-2 shadow-md transition-all"
                    >
                      <PlusCircle className="w-5 h-5" /> Buat Konten
                    </button>
                    <button
                      onClick={() => setActiveTab('approval')}
                      className="px-4 py-3.5 rounded-2xl bg-white hover:bg-stone-100 text-stone-900 font-bold text-sm flex items-center justify-center gap-2 shadow-md transition-all"
                    >
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" /> Periksa Konten ({stats.pending.length})
                    </button>
                    <button
                      onClick={() => setActiveTab('calendar')}
                      className="px-4 py-3.5 rounded-2xl bg-white/15 hover:bg-white/25 text-white font-bold text-sm flex items-center justify-center gap-2 border border-white/25 transition-all"
                    >
                      <CalendarIcon className="w-5 h-5" /> Lihat Kalender
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 sm:gap-4">
                <div
                  onClick={() => setActiveTab('approval')}
                  className="cursor-pointer bg-white p-4 sm:p-5 rounded-2xl border border-amber-200 shadow-sm hover:border-amber-400 transition-all"
                >
                  <p className="text-xs font-semibold text-amber-800">Menunggu Persetujuan</p>
                  <p className="text-2xl sm:text-3xl font-extrabold text-stone-900 mt-1">{stats.pending.length}</p>
                  <p className="text-[11px] text-stone-500 mt-1">Perlu dicek harga & teksnya</p>
                </div>

                <div
                  onClick={() => setActiveTab('calendar')}
                  className="cursor-pointer bg-white p-4 sm:p-5 rounded-2xl border border-stone-200 shadow-sm hover:border-emerald-400 transition-all"
                >
                  <p className="text-xs font-semibold text-emerald-700">Siap / Terjadwal</p>
                  <p className="text-2xl sm:text-3xl font-extrabold text-stone-900 mt-1">{stats.scheduled.length}</p>
                  <p className="text-[11px] text-stone-500 mt-1">Sudah Anda setujui</p>
                </div>

                <div className="bg-white p-4 sm:p-5 rounded-2xl border border-stone-200 shadow-sm">
                  <p className="text-xs font-semibold text-stone-500">Sudah Tayang</p>
                  <p className="text-2xl sm:text-3xl font-extrabold text-stone-900 mt-1">{stats.published.length}</p>
                  <p className="text-[11px] text-stone-500 mt-1">Riwayat bulan ini</p>
                </div>
              </div>

              <div className="bg-white rounded-3xl border border-stone-200 p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-lg text-stone-900">Perlu Persetujuan Anda</h3>
                    <p className="text-xs text-stone-500">Periksa kesesuaian harga, promo, dan foto sebelum dijadwalkan.</p>
                  </div>
                  <button
                    onClick={() => setActiveTab('approval')}
                    className="text-xs font-bold text-amber-800 hover:underline"
                  >
                    Lihat Semua →
                  </button>
                </div>

                {stats.pending.length === 0 ? (
                  <div className="text-center py-8 bg-stone-50 rounded-2xl border border-dashed border-stone-200">
                    <p className="text-sm font-semibold text-stone-700">Tidak ada konten menunggu persetujuan</p>
                    <p className="text-xs text-stone-500 mt-1 mb-3">
                      Minta AI menyusun ide dan caption untuk seminggu ke depan.
                    </p>
                    <button
                      onClick={() => {
                        setCreateMode('plan');
                        setActiveTab('create');
                      }}
                      className="px-4 py-2 rounded-xl bg-amber-900 text-white text-xs font-bold"
                    >
                      Susun Rencana 7 Hari
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {stats.pending.slice(0, 2).map((post) => (
                      <div
                        key={post.id}
                        className="border border-stone-200 rounded-2xl p-4 flex gap-4 items-start hover:bg-stone-50/70 transition-all"
                      >
                        <img
                          src={post.mediaUrl}
                          alt={post.title}
                          className="w-20 h-20 rounded-xl object-cover shrink-0 bg-stone-100"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[10px] font-bold">
                              {post.platform}
                            </span>
                            <span className="text-[11px] text-stone-500">{post.scheduledDate}</span>
                          </div>
                          <h4 className="font-bold text-sm text-stone-900 truncate mt-1">{post.title}</h4>
                          <p className="text-xs text-stone-600 line-clamp-2 mt-1">{post.caption}</p>
                          <div className="mt-3 flex items-center gap-2">
                            <button
                              onClick={() => approveAndSchedulePost(post.id)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" /> Setujui
                            </button>
                            <button
                              onClick={() => {
                                startEditingPost(post);
                                setActiveTab('approval');
                              }}
                              className="px-3 py-1.5 rounded-lg bg-stone-200 hover:bg-stone-300 text-stone-800 text-xs font-semibold"
                            >
                              Periksa / Edit
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-4 sm:p-5 flex items-start gap-3.5">
                <Info className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm text-emerald-950 space-y-1">
                  <p className="font-bold">Tips Praktis untuk {business.name}</p>
                  <p className="text-emerald-900/90 leading-relaxed">
                    Konten foto menu asli dengan informasi harga yang jelas dan tombol ajakan ke WhatsApp cenderung lebih mudah dipercaya pelanggan lokal. Pastikan daftar harga di menu <strong>Profil Usaha</strong> selalu terbaru.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* 2. HALAMAN BUAT KONTEN */}
          {activeTab === 'create' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-4xl text-stone-900">Buat Konten Usaha</h2>
                  <p className="text-sm text-stone-500">
                    AI otomatis membaca daftar harga, alamat, dan gaya bahasa <strong>{business.name}</strong>.
                  </p>
                </div>

                <div className="inline-flex p-1 rounded-2xl bg-stone-200/80 self-start">
                  <button
                    onClick={() => setCreateMode('single')}
                    className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                      createMode === 'single' ? 'bg-amber-900 text-white' : 'text-stone-600'
                    }`}
                  >
                    Racik 1 Konten
                  </button>
                  <button
                    onClick={() => setCreateMode('plan')}
                    className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all ${
                      createMode === 'plan' ? 'bg-amber-900 text-white' : 'text-stone-600'
                    }`}
                  >
                    Ide 7 Hari / Kampanye
                  </button>
                </div>
              </div>

              {createMode === 'single' ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-6 bg-white rounded-3xl border border-stone-200 p-5 sm:p-6 shadow-sm space-y-5">
                    <div className="flex items-center gap-2 text-amber-900 font-bold text-base">
                      <Sparkles className="w-5 h-5" />
                      <span>1. Pilih Topik & Produk</span>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-bold text-stone-700 mb-1.5">
                          Produk / Menu yang Ingin Dipromosikan
                        </label>
                        <select
                          value={selectedProductId}
                          onChange={(e) => setSelectedProductId(e.target.value)}
                          className="w-full px-3.5 py-3 rounded-xl border border-stone-300 bg-white text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-600"
                        >
                          {business.products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} — {p.price}
                            </option>
                          ))}
                          <option value="">Umum (Profil & Suasana Usaha)</option>
                        </select>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-stone-700 mb-1.5">Kategori Konten</label>
                          <select
                            value={selectedCategory}
                            onChange={(e) => setSelectedCategory(e.target.value)}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white text-sm"
                          >
                            <option>Produk Unggulan</option>
                            <option>Promo & Penawaran</option>
                            <option>Behind the Scenes / Proses</option>
                            <option>Edukasi & Tips</option>
                            <option>Informasi Lokasi & Jam Buka</option>
                            <option>Interaksi / Pertanyaan</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-stone-700 mb-1.5">Platform Tujuan</label>
                          <select
                            value={selectedPlatform}
                            onChange={(e) => setSelectedPlatform(e.target.value)}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white text-sm"
                          >
                            <option>Instagram Feed</option>
                            <option>Instagram Story</option>
                            <option>WhatsApp Status</option>
                            <option>Facebook Page</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-stone-700 mb-1.5">Gaya Bahasa</label>
                          <select
                            value={selectedTone}
                            onChange={(e) => setSelectedTone(e.target.value)}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 bg-white text-sm"
                          >
                            <option>Santai & Akrab</option>
                            <option>Ramah & Sopan</option>
                            <option>Lucu & Menggelitik</option>
                            <option>Profesional & Rapi</option>
                            <option>Elegan</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-stone-700 mb-1.5">Rencana Tanggal</label>
                          <input
                            type="date"
                            value={targetDate}
                            onChange={(e) => setTargetDate(e.target.value)}
                            className="w-full px-3 py-2.5 rounded-xl border border-stone-300 bg-white text-sm"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-stone-700 mb-1.5">Jam Tayang</label>
                          <input
                            type="time"
                            value={targetTime}
                            onChange={(e) => setTargetTime(e.target.value)}
                            className="w-full px-3 py-2.5 rounded-xl border border-stone-300 bg-white text-sm"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-stone-700 mb-1.5">
                          Catatan Tambahan (Opsional)
                        </label>
                        <input
                          type="text"
                          placeholder="Contoh: Hujan sore paling pas ngopi hangat, stok terbatas hari ini"
                          value={extraContext}
                          onChange={(e) => setExtraContext(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
                        />
                      </div>

                      <button
                        onClick={handleGenerateSingleContent}
                        disabled={isGeneratingText}
                        className="w-full py-3.5 px-5 rounded-2xl bg-amber-900 hover:bg-amber-800 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md transition-all"
                      >
                        {isGeneratingText ? (
                          <>
                            <RefreshCw className="w-4 h-4 animate-spin" /> AI Sedang Menulis Caption...
                          </>
                        ) : (
                          <>
                            <Wand2 className="w-4 h-4" /> Buat Caption & Teks Promo dengan AI
                          </>
                        )}
                      </button>
                    </div>

                    <div className="pt-4 border-t border-stone-200 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-stone-800">2. Pilih Foto Produk / Visual</span>
                        <button
                          onClick={() => fileInputRef.current?.click()}
                          className="text-xs font-bold text-amber-800 hover:underline flex items-center gap-1"
                        >
                          <Upload className="w-3.5 h-3.5" /> Unggah Foto HP
                        </button>
                      </div>

                      <div className="flex gap-2.5 overflow-x-auto pb-1">
                        {mediaAssets.map((asset) => (
                          <button
                            key={asset.id}
                            onClick={() =>
                              setDraftResult((prev) => ({
                                ...prev,
                                mediaUrl: asset.url,
                                isAiImage: asset.type === 'ai-image'
                              }))
                            }
                            className={`relative w-16 h-16 rounded-xl overflow-hidden shrink-0 border-2 transition-all ${
                              draftResult.mediaUrl === asset.url ? 'border-amber-600 scale-105' : 'border-transparent opacity-75'
                            }`}
                          >
                            <img src={asset.url} alt={asset.name} className="w-full h-full object-cover" />
                          </button>
                        ))}
                      </div>

                      <div className="p-3.5 rounded-2xl bg-stone-50 border border-stone-200 space-y-2.5">
                        <p className="text-xs font-bold text-stone-700 flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                          Belum punya foto? Buat latar/ilustrasi dengan AI
                        </p>
                        <input
                          type="text"
                          value={aiImagePrompt}
                          onChange={(e) => setAiImagePrompt(e.target.value)}
                          placeholder="Contoh: Secangkir es kopi susu gula aren di meja kayu hangat..."
                          className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs"
                        />
                        <button
                          onClick={handleGenerateAiVisual}
                          disabled={isGeneratingImage}
                          className="w-full py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                        >
                          {isGeneratingImage ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Membuat Gambar AI...
                            </>
                          ) : (
                            <>
                              <ImageIcon className="w-3.5 h-3.5" /> Generate Visual AI (Gemini Image)
                            </>
                          )}
                        </button>

                        <div className="pt-3 mt-1 border-t border-stone-200 space-y-2.5">
                          <p className="text-xs font-bold text-stone-700 flex items-center gap-1.5">
                            <Wand2 className="w-3.5 h-3.5 text-amber-600" />
                            Buat gambar di aplikasi Gemini
                          </p>
                          <p className="text-[11px] text-stone-500 leading-relaxed">
                            Adegan foto disesuaikan dengan produk. Tata letaknya tetap: logo di kanan atas, caption dan harga di
                            kanan bawah. Lampirkan file logo usaha Anda di Gemini bersama prompt ini, lalu unggah hasilnya lewat
                            tombol Unggah Foto HP.
                          </p>

                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-stone-500">Bahasa prompt:</span>
                            {[
                              { id: 'en', label: 'Inggris' },
                              { id: 'id', label: 'Indonesia' }
                            ].map((opt) => (
                              <button
                                key={opt.id}
                                onClick={() => setImagePromptLang(opt.id)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                                  imagePromptLang === opt.id ? 'bg-amber-900 text-white' : 'bg-stone-100 text-stone-600'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>

                          <button
                            onClick={handleBuildImagePrompt}
                            disabled={isBuildingImagePrompt}
                            className="w-full py-2.5 px-3 rounded-xl bg-amber-900 hover:bg-amber-800 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                          >
                            {isBuildingImagePrompt ? (
                              <>
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Menyusun Prompt...
                              </>
                            ) : (
                              <>
                                <Wand2 className="w-3.5 h-3.5" /> {imagePromptText ? 'Buat Ulang Prompt Gambar' : 'Buat Prompt Gambar'}
                              </>
                            )}
                          </button>

                          {imagePromptText && (
                            <div className="space-y-2">
                              <textarea
                                value={imagePromptText}
                                onChange={(e) => setImagePromptText(e.target.value)}
                                rows={14}
                                className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs leading-relaxed"
                              />
                              <div className="flex flex-wrap gap-2">
                                <button
                                  onClick={handleCopyImagePrompt}
                                  className="flex-1 min-w-[120px] py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                                >
                                  <Copy className="w-3.5 h-3.5" /> Salin Prompt
                                </button>
                                <a
                                  href="https://gemini.google.com/app"
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex-1 min-w-[120px] py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" /> Buka Gemini
                                </a>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-6 bg-white rounded-3xl border border-stone-200 p-5 sm:p-6 shadow-sm space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-base text-stone-900">Pratinjau & Hasil AI</span>
                      <div className="flex items-center gap-1.5">
                        {['modern-badge', 'bold-banner', 'minimal-pill'].map((styleId, i) => (
                          <button
                            key={styleId}
                            onClick={() => setDraftResult((prev) => ({ ...prev, templateStyle: styleId }))}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                              draftResult.templateStyle === styleId
                                ? 'bg-amber-900 text-white'
                                : 'bg-stone-100 text-stone-600'
                            }`}
                          >
                            Gaya {i + 1}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="max-w-sm mx-auto">
                      <VisualPreviewCard
                        mediaUrl={draftResult.mediaUrl}
                        overlayText={draftResult.overlayText}
                        businessName={business.name}
                        brandColor={business.brandColor}
                        accentColor={business.accentColor}
                        templateStyle={draftResult.templateStyle}
                        isAiImage={draftResult.isAiImage}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-stone-700 mb-1">
                        Teks Stiker di Gambar (Periksa Harga!)
                      </label>
                      <input
                        type="text"
                        value={draftResult.overlayText}
                        onChange={(e) => setDraftResult((prev) => ({ ...prev, overlayText: e.target.value }))}
                        placeholder="Contoh: Kopi Susu Gula Aren • Rp18.000"
                        className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm font-semibold"
                      />
                    </div>

                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-bold text-stone-700 mb-1">Kalimat Pembuka (Hook)</label>
                        <input
                          type="text"
                          value={draftResult.hook}
                          onChange={(e) => setDraftResult((prev) => ({ ...prev, hook: e.target.value }))}
                          placeholder="Kalimat pertama yang menarik perhatian..."
                          className="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-stone-700 mb-1">Isi Caption</label>
                        <textarea
                          rows={4}
                          value={draftResult.caption}
                          onChange={(e) => setDraftResult((prev) => ({ ...prev, caption: e.target.value }))}
                          placeholder="Hasil caption AI akan muncul di sini dan bebas Anda ubah..."
                          className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm leading-relaxed"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-bold text-stone-700 mb-1">Ajakan (CTA WhatsApp)</label>
                          <input
                            type="text"
                            value={draftResult.cta}
                            onChange={(e) => setDraftResult((prev) => ({ ...prev, cta: e.target.value }))}
                            className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-stone-700 mb-1">Hashtag</label>
                          <input
                            type="text"
                            value={draftResult.hashtags}
                            onChange={(e) => setDraftResult((prev) => ({ ...prev, hashtags: e.target.value }))}
                            className="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs text-amber-900"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 flex flex-col sm:flex-row gap-3">
                      <button
                        onClick={handleSendDraftToApproval}
                        className="flex-1 py-3.5 px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md"
                      >
                        <Send className="w-4 h-4" /> Simpan ke Antrean Persetujuan
                      </button>
                      <button
                        onClick={() => handleDownloadCompositeImage(draftResult)}
                        className="py-3.5 px-4 rounded-2xl bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-sm flex items-center justify-center gap-2"
                      >
                        <Download className="w-4 h-4" /> Unduh Gambar
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="bg-white rounded-3xl border border-stone-200 p-5 sm:p-6 shadow-sm space-y-4">
                    <h3 className="font-bold text-lg text-stone-900">Susun Rencana Konten Otomatis</h3>
                    <p className="text-xs sm:text-sm text-stone-500">
                      Tidak perlu bingung mau posting apa besok. AI akan merancang variasi ide konten yang seimbang antara promosi produk, cerita usaha, dan info lokasi.
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {[
                        { id: 'hari_ini', title: 'Hari Ini', desc: '2 ide konten (Pagi & Sore)' },
                        { id: '7_hari', title: '7 Hari ke Depan', desc: '5 ide konten terjadwal rapi' },
                        { id: 'kampanye', title: 'Kampanye Khusus', desc: 'Promo gajian / hari besar' }
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          onClick={() => setPlanDuration(opt.id)}
                          className={`p-4 rounded-2xl border-2 text-left transition-all ${
                            planDuration === opt.id
                              ? 'border-amber-700 bg-amber-50/70'
                              : 'border-stone-200 hover:border-stone-300'
                          }`}
                        >
                          <p className="font-bold text-sm text-stone-900">{opt.title}</p>
                          <p className="text-xs text-stone-500 mt-0.5">{opt.desc}</p>
                        </button>
                      ))}
                    </div>

                    {planDuration === 'kampanye' && (
                      <div>
                        <label className="block text-xs font-bold text-stone-700 mb-1">
                          Tema Kampanye / Momen Spesial
                        </label>
                        <input
                          type="text"
                          value={planCampaignTopic}
                          onChange={(e) => setPlanCampaignTopic(e.target.value)}
                          placeholder="Contoh: Promo Akhir Tahun, Jumat Berkah, atau Menu Baru"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
                        />
                      </div>
                    )}

                    <button
                      onClick={handleGenerateContentPlan}
                      disabled={isGeneratingPlan}
                      className="px-6 py-3.5 rounded-2xl bg-amber-900 hover:bg-amber-800 disabled:opacity-60 text-white font-bold text-sm flex items-center gap-2 shadow-md"
                    >
                      {isGeneratingPlan ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" /> AI Sedang Menyusun Jadwal Ide...
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4" /> Buat Rencana Konten Sekarang
                        </>
                      )}
                    </button>
                  </div>

                  {generatedIdeas.length > 0 && (
                    <div className="space-y-4">
                      <h4 className="font-bold text-base text-stone-900">
                        Hasil Rekomendasi AI ({generatedIdeas.length} Ide)
                      </h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {generatedIdeas.map((idea, idx) => (
                          <div
                            key={idx}
                            className="bg-white rounded-3xl border border-stone-200 p-5 shadow-sm flex flex-col justify-between space-y-4"
                          >
                            <div className="space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 text-xs font-bold">
                                  Hari ke-{idea.dayOffset} • {idea.category}
                                </span>
                                <span className="text-xs font-semibold text-stone-500">{idea.platform}</span>
                              </div>
                              <h5 className="font-extrabold text-base text-stone-900">{idea.title}</h5>
                              <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs text-stone-600">
                                <strong>Saran Foto HP:</strong> {idea.visualConcept}
                              </div>
                              <p className="text-xs sm:text-sm text-stone-700 leading-relaxed whitespace-pre-line">
                                <strong className="text-stone-900">{idea.hook}</strong>
                                {'\n\n'}
                                {idea.caption}
                              </p>
                              <p className="text-xs font-semibold text-emerald-700">{idea.cta}</p>
                            </div>

                            <button
                              onClick={() => handleSendIdeaToApproval(idea, idx)}
                              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5"
                            >
                              <PlusCircle className="w-4 h-4" /> Masukkan ke Antrean Persetujuan
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 3. HALAMAN PERSETUJUAN KONTEN */}
          {activeTab === 'approval' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-4xl text-stone-900">Persetujuan Konten</h2>
                <p className="text-sm text-stone-500">
                  Periksa harga, alamat, dan foto produk. Konten hanya masuk jadwal setelah Anda menyetujuinya.
                </p>
              </div>

              {stats.pending.length === 0 ? (
                <div className="bg-white rounded-3xl border border-stone-200 p-10 text-center space-y-3">
                  <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>
                  <h3 className="font-bold text-lg text-stone-900">Semua Konten Sudah Diperiksa!</h3>
                  <p className="text-sm text-stone-500 max-w-md mx-auto">
                    Tidak ada draf yang menunggu persetujuan. Anda bisa mengecek jadwal tayang di Kalender atau membuat konten baru.
                  </p>
                  <div className="pt-2 flex justify-center gap-3">
                    <button
                      onClick={() => setActiveTab('create')}
                      className="px-5 py-2.5 rounded-xl bg-amber-900 text-white text-sm font-bold"
                    >
                      + Buat Konten Baru
                    </button>
                    <button
                      onClick={() => setActiveTab('calendar')}
                      className="px-5 py-2.5 rounded-xl bg-stone-100 text-stone-800 text-sm font-bold"
                    >
                      Lihat Kalender
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  {stats.pending.map((post) => {
                    const isEditing = editingPostId === post.id;
                    return (
                      <div
                        key={post.id}
                        className="bg-white rounded-3xl border border-stone-200 p-5 sm:p-6 shadow-sm grid grid-cols-1 lg:grid-cols-12 gap-6"
                      >
                        <div className="lg:col-span-5 space-y-3">
                          <VisualPreviewCard
                            mediaUrl={isEditing ? editBuffer.mediaUrl : post.mediaUrl}
                            overlayText={isEditing ? editBuffer.overlayText : post.overlayText}
                            businessName={business.name}
                            brandColor={business.brandColor}
                            accentColor={business.accentColor}
                            isAiImage={post.isAiImage}
                          />
                          <button
                            onClick={() => handleDownloadCompositeImage(isEditing ? editBuffer : post)}
                            className="w-full py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold flex items-center justify-center gap-1.5"
                          >
                            <Download className="w-3.5 h-3.5" /> Unduh Gambar Siap Posting
                          </button>
                        </div>

                        <div className="lg:col-span-7 flex flex-col justify-between space-y-4">
                          {isEditing ? (
                            <div className="space-y-3">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                                  Mode Edit Manual
                                </span>
                                <button
                                  onClick={() => setEditingPostId(null)}
                                  className="text-xs text-stone-500 hover:text-stone-800"
                                >
                                  Batal
                                </button>
                              </div>

                              <div>
                                <label className="block text-xs font-bold text-stone-700 mb-1">Teks Stiker Gambar</label>
                                <input
                                  type="text"
                                  value={editBuffer.overlayText}
                                  onChange={(e) => setEditBuffer({ ...editBuffer, overlayText: e.target.value })}
                                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm font-semibold"
                                />
                              </div>

                              <div>
                                <label className="block text-xs font-bold text-stone-700 mb-1">Hook Pembuka</label>
                                <input
                                  type="text"
                                  value={editBuffer.hook}
                                  onChange={(e) => setEditBuffer({ ...editBuffer, hook: e.target.value })}
                                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                                />
                              </div>

                              <div>
                                <label className="block text-xs font-bold text-stone-700 mb-1">Caption Lengkap</label>
                                <textarea
                                  rows={4}
                                  value={editBuffer.caption}
                                  onChange={(e) => setEditBuffer({ ...editBuffer, caption: e.target.value })}
                                  className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                                />
                              </div>

                              <div className="grid grid-cols-2 gap-3">
                                <div>
                                  <label className="block text-xs font-bold text-stone-700 mb-1">Tanggal Jadwal</label>
                                  <input
                                    type="date"
                                    value={editBuffer.scheduledDate}
                                    onChange={(e) => setEditBuffer({ ...editBuffer, scheduledDate: e.target.value })}
                                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-bold text-stone-700 mb-1">Jam Tayang</label>
                                  <input
                                    type="time"
                                    value={editBuffer.scheduledTime}
                                    onChange={(e) => setEditBuffer({ ...editBuffer, scheduledTime: e.target.value })}
                                    className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm"
                                  />
                                </div>
                              </div>

                              <button
                                onClick={saveEditedPost}
                                className="w-full py-3 rounded-xl bg-amber-900 text-white font-bold text-sm"
                              >
                                Simpan Perubahan
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 text-xs font-bold">
                                      {post.platform}
                                    </span>
                                    <span className="px-2.5 py-1 rounded-lg bg-stone-100 text-stone-700 text-xs font-semibold">
                                      {post.category}
                                    </span>
                                  </div>
                                  <span className="text-xs font-semibold text-stone-500 flex items-center gap-1">
                                    <Clock className="w-3.5 h-3.5" /> Rencana: {post.scheduledDate} • {post.scheduledTime}
                                  </span>
                                </div>

                                <h3 className="font-extrabold text-lg text-stone-900">{post.title}</h3>

                                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs text-amber-950 flex items-center gap-2">
                                  <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
                                  <span>
                                    Pastikan harga & kontak WA (<strong>{business.whatsapp}</strong>) di bawah sudah sesuai sebelum menyetujui.
                                  </span>
                                </div>

                                <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-2 text-sm">
                                  <p className="font-bold text-stone-900">{post.hook}</p>
                                  <p className="text-stone-700 whitespace-pre-line leading-relaxed">{post.caption}</p>
                                  <p className="font-semibold text-emerald-700 pt-1">{post.cta}</p>
                                  <p className="text-xs text-amber-800">{post.hashtags}</p>
                                </div>

                                <div className="flex gap-2">
                                  <input
                                    type="text"
                                    placeholder="Minta AI revisi (misal: buat lebih singkat / tambahkan info bisa pesan antar)..."
                                    value={post.revisionNote || ''}
                                    onChange={(e) =>
                                      setPosts((prev) =>
                                        prev.map((p) => (p.id === post.id ? { ...p, revisionNote: e.target.value } : p))
                                      )
                                    }
                                    className="flex-1 px-3 py-2 rounded-xl border border-stone-300 text-xs"
                                  />
                                  <button
                                    onClick={() => handleAiRevisePost(post, post.revisionNote || '')}
                                    disabled={revisingPostId === post.id}
                                    className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 disabled:opacity-60 text-white text-xs font-bold shrink-0 flex items-center gap-1"
                                  >
                                    {revisingPostId === post.id ? (
                                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Wand2 className="w-3.5 h-3.5" />
                                    )}
                                    Revisi AI
                                  </button>
                                </div>
                              </div>

                              <div className="pt-3 border-t border-stone-100 flex flex-wrap gap-2.5">
                                <button
                                  onClick={() => approveAndSchedulePost(post.id)}
                                  className="flex-1 min-w-[160px] py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm"
                                >
                                  <Check className="w-4 h-4" /> Setujui & Jadwalkan
                                </button>
                                <button
                                  onClick={() => startEditingPost(post)}
                                  className="py-3 px-4 rounded-2xl bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-sm flex items-center justify-center gap-1.5"
                                >
                                  <Edit3 className="w-4 h-4" /> Edit
                                </button>
                                <button
                                  onClick={() => deletePost(post.id)}
                                  className="py-3 px-4 rounded-2xl bg-red-50 hover:bg-red-100 text-red-700 font-bold text-sm flex items-center justify-center gap-1.5"
                                >
                                  <X className="w-4 h-4" /> Lewati
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 4. HALAMAN KALENDER KONTEN */}
          {activeTab === 'calendar' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-4xl text-stone-900">Kalender Konten</h2>
                  <p className="text-sm text-stone-500">
                    Pantau jadwal posting mingguan dan pastikan tidak ada hari penting yang terlewat.
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'semua', label: 'Semua' },
                    { id: 'menunggu_persetujuan', label: 'Menunggu ACC' },
                    { id: 'terjadwal', label: 'Terjadwal' },
                    { id: 'diterbitkan', label: 'Diterbitkan' }
                  ].map((f) => (
                    <button
                      key={f.id}
                      onClick={() => setCalendarFilterStatus(f.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                        calendarFilterStatus === f.id
                          ? 'bg-amber-900 text-white'
                          : 'bg-white border border-stone-200 text-stone-600'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-7 gap-2">
                {weekDays.map((day) => {
                  const dayPosts = posts.filter((p) => p.scheduledDate === day.dateStr);
                  const isSelected = selectedCalendarDate === day.dateStr;
                  return (
                    <button
                      key={day.dateStr}
                      onClick={() => setSelectedCalendarDate(day.dateStr)}
                      className={`p-2.5 sm:p-3.5 rounded-2xl border text-center transition-all flex flex-col items-center ${
                        isSelected
                          ? 'bg-amber-900 text-white border-amber-900 shadow-md'
                          : 'bg-white text-stone-800 border-stone-200 hover:border-amber-400'
                      }`}
                    >
                      <span className={`text-[11px] font-semibold ${isSelected ? 'text-amber-200' : 'text-stone-500'}`}>
                        {day.dayName}
                      </span>
                      <span className="text-base sm:text-xl font-extrabold my-0.5">{day.dayNum}</span>
                      <span className={`text-[10px] ${isSelected ? 'text-amber-200' : 'text-stone-400'}`}>
                        {day.monthShort}
                      </span>
                      <div className="mt-2 flex gap-1">
                        {dayPosts.length > 0 ? (
                          dayPosts.map((dp) => (
                            <span
                              key={dp.id}
                              className={`w-2 h-2 rounded-full ${
                                dp.status === 'terjadwal'
                                  ? 'bg-emerald-400'
                                  : dp.status === 'diterbitkan'
                                  ? 'bg-sky-400'
                                  : 'bg-amber-400'
                              }`}
                            />
                          ))
                        ) : (
                          <span className="w-2 h-2 rounded-full bg-stone-200/60" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="bg-white rounded-3xl border border-stone-200 p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-stone-100">
                  <div>
                    <h3 className="font-bold text-base text-stone-900">
                      Jadwal Tanggal: {selectedCalendarDate}
                    </h3>
                    <p className="text-xs text-stone-500">
                      Anda bisa menyalin caption atau mengunduh gambar untuk langsung diposting ke aplikasi sosial media.
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setTargetDate(selectedCalendarDate);
                      setCreateMode('single');
                      setActiveTab('create');
                    }}
                    className="px-4 py-2 rounded-xl bg-amber-900 text-white text-xs font-bold flex items-center gap-1.5 self-start"
                  >
                    <PlusCircle className="w-4 h-4" /> + Buat Konten Tanggal Ini
                  </button>
                </div>

                {(() => {
                  const filtered = posts.filter((p) => {
                    const matchDate = p.scheduledDate === selectedCalendarDate;
                    const matchStatus = calendarFilterStatus === 'semua' || p.status === calendarFilterStatus;
                    return matchDate && matchStatus;
                  });

                  if (filtered.length === 0) {
                    return (
                      <div className="py-8 text-center bg-stone-50 rounded-2xl border border-dashed border-stone-200">
                        <p className="text-sm font-semibold text-stone-700">Belum ada konten pada tanggal ini</p>
                        <p className="text-xs text-stone-500 mt-1">
                          Klik tombol <strong>+ Buat Konten Tanggal Ini</strong> untuk mengisi jadwal.
                        </p>
                      </div>
                    );
                  }

                  return (
                    <div className="space-y-4">
                      {filtered.map((post) => (
                        <div
                          key={post.id}
                          className="p-4 rounded-2xl border border-stone-200 flex flex-col sm:flex-row gap-4 justify-between"
                        >
                          <div className="flex gap-4">
                            <img
                              src={post.mediaUrl}
                              alt={post.title}
                              className="w-20 h-20 rounded-xl object-cover shrink-0 bg-stone-100"
                            />
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                    post.status === 'terjadwal'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : post.status === 'diterbitkan'
                                      ? 'bg-sky-100 text-sky-800'
                                      : 'bg-amber-100 text-amber-900'
                                  }`}
                                >
                                  {post.status === 'terjadwal'
                                    ? 'Disetujui & Terjadwal'
                                    : post.status === 'diterbitkan'
                                    ? 'Sudah Tayang'
                                    : 'Menunggu Persetujuan'}
                                </span>
                                <span className="text-xs font-semibold text-stone-500">
                                  {post.platform} • {post.scheduledTime}
                                </span>
                              </div>
                              <h4 className="font-bold text-base text-stone-900">{post.title}</h4>
                              <p className="text-xs text-stone-600 line-clamp-2">{post.caption}</p>
                            </div>
                          </div>

                          <div className="flex sm:flex-col justify-end gap-2 shrink-0">
                            <button
                              onClick={() => handleCopyFullCaption(post)}
                              className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold flex items-center justify-center gap-1.5"
                            >
                              <Copy className="w-3.5 h-3.5" /> Salin Caption
                            </button>
                            <button
                              onClick={() => handleDownloadCompositeImage(post)}
                              className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold flex items-center justify-center gap-1.5"
                            >
                              <Download className="w-3.5 h-3.5" /> Unduh Foto
                            </button>
                            {post.status === 'terjadwal' && (
                              <button
                                onClick={() => markPostPublished(post.id)}
                                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> Tandai Sudah Tayang
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* 5. HALAMAN PUSTAKA MEDIA */}
          {activeTab === 'library' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-4xl text-stone-900">Pustaka Media Usaha</h2>
                  <p className="text-sm text-stone-500">
                    Simpan foto produk asli, foto kedai, dan visual AI dalam satu tempat agar tidak tercecer di galeri HP.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={uploadTag}
                    onChange={(e) => setUploadTag(e.target.value)}
                    className="px-3 py-2.5 rounded-xl border border-stone-300 bg-white text-xs font-bold"
                  >
                    <option value="Menu">Label: Menu / Produk</option>
                    <option value="Promo">Label: Promo</option>
                    <option value="Suasana">Label: Suasana Toko</option>
                    <option value="Testimoni">Label: Testimoni</option>
                  </select>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2.5 rounded-xl bg-amber-900 hover:bg-amber-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
                  >
                    <Upload className="w-4 h-4" /> Unggah Foto
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {mediaAssets.map((asset) => (
                  <div
                    key={asset.id}
                    className="bg-white rounded-2xl border border-stone-200 overflow-hidden shadow-sm flex flex-col justify-between group"
                  >
                    <div className="relative aspect-square bg-stone-100">
                      <img src={asset.url} alt={asset.name} className="w-full h-full object-cover" />
                      <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-black/65 text-white text-[10px] font-bold">
                        {asset.tag}
                      </span>
                    </div>
                    <div className="p-3 space-y-2">
                      <p className="font-bold text-xs text-stone-900 truncate">{asset.name}</p>
                      <button
                        onClick={() => {
                          setDraftResult((prev) => ({
                            ...prev,
                            mediaUrl: asset.url,
                            isAiImage: asset.type === 'ai-image'
                          }));
                          setCreateMode('single');
                          setActiveTab('create');
                          showToast(`Foto "${asset.name}" dipilih untuk dibuatkan konten.`);
                        }}
                        className="w-full py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold"
                      >
                        Pakai untuk Konten
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 6. HALAMAN PROFIL USAHA & PENGATURAN API KEY */}
          {activeTab === 'profile' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-4xl text-stone-900">Profil Usaha & Identitas Brand</h2>
                  <p className="text-sm text-stone-500">
                    Informasi di halaman ini menjadi <strong>sumber fakta utama</strong> bagi AI agar tidak salah menyebut harga, alamat, atau jam buka.
                  </p>
                </div>
                <button
                  onClick={() => setIsApiModalOpen(true)}
                  className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white text-xs font-bold flex items-center gap-2 self-start"
                >
                  <Key className="w-4 h-4 text-amber-400" />
                  {hasPersonalKey ? 'Ganti API Key Pribadi' : 'Atur API Key Google AI'}
                </button>
              </div>

              <div className="bg-white rounded-3xl border border-stone-200 p-5 sm:p-6 shadow-sm space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">Nama Usaha</label>
                    <input
                      type="text"
                      value={business.name}
                      onChange={(e) => setBusiness({ ...business, name: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">Kategori Bisnis</label>
                    <input
                      type="text"
                      value={business.category}
                      onChange={(e) => setBusiness({ ...business, category: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">Deskripsi Singkat Usaha</label>
                  <textarea
                    rows={2}
                    value={business.description}
                    onChange={(e) => setBusiness({ ...business, description: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
                  />
                </div>

                <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
                      Daftar Produk & Harga Resmi (Wajib Akurat)
                    </span>
                  </div>

                  <div className="space-y-2">
                    {business.products.map((prod) => (
                      <div
                        key={prod.id}
                        className="flex items-center justify-between gap-3 bg-white p-3 rounded-xl border border-amber-200/80"
                      >
                        <div>
                          <p className="font-bold text-sm text-stone-900">
                            {prod.name} — <span className="text-emerald-700">{prod.price}</span>
                          </p>
                          {prod.note && <p className="text-xs text-stone-500">{prod.note}</p>}
                        </div>
                        <button
                          onClick={() => handleRemoveProduct(prod.id)}
                          className="p-1.5 text-stone-400 hover:text-red-600"
                          title="Hapus produk"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2">
                    <input
                      type="text"
                      placeholder="Nama produk / menu"
                      value={newProduct.name}
                      onChange={(e) => setNewProduct({ ...newProduct, name: e.target.value })}
                      className="sm:col-span-4 px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Harga (mis: Rp20.000)"
                      value={newProduct.price}
                      onChange={(e) => setNewProduct({ ...newProduct, price: e.target.value })}
                      className="sm:col-span-3 px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Keterangan singkat"
                      value={newProduct.note}
                      onChange={(e) => setNewProduct({ ...newProduct, note: e.target.value })}
                      className="sm:col-span-3 px-3 py-2 rounded-xl border border-stone-300 bg-white text-xs"
                    />
                    <button
                      onClick={handleAddProduct}
                      className="sm:col-span-2 py-2 px-3 rounded-xl bg-amber-900 text-white text-xs font-bold"
                    >
                      + Tambah
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">Nomor WhatsApp CTA</label>
                    <input
                      type="text"
                      value={business.whatsapp}
                      onChange={(e) => setBusiness({ ...business, whatsapp: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">Jam Operasional</label>
                    <input
                      type="text"
                      value={business.hours}
                      onChange={(e) => setBusiness({ ...business, hours: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">Alamat Lengkap</label>
                    <input
                      type="text"
                      value={business.address}
                      onChange={(e) => setBusiness({ ...business, address: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">Keunggulan / Pembeda Usaha</label>
                    <input
                      type="text"
                      value={business.usp}
                      onChange={(e) => setBusiness({ ...business, usp: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-stone-700 mb-1">
                      Kata / Klaim yang Harus Dihindari AI
                    </label>
                    <input
                      type="text"
                      value={business.avoidWords}
                      onChange={(e) => setBusiness({ ...business, avoidWords: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-6 pt-2">
                  <div className="flex items-center gap-2.5">
                    <input
                      type="color"
                      value={business.brandColor}
                      onChange={(e) => setBusiness({ ...business, brandColor: e.target.value })}
                      className="w-9 h-9 rounded-lg cursor-pointer border-0"
                    />
                    <span className="text-xs font-bold text-stone-700">Warna Utama Brand</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="color"
                      value={business.accentColor}
                      onChange={(e) => setBusiness({ ...business, accentColor: e.target.value })}
                      className="w-9 h-9 rounded-lg cursor-pointer border-0"
                    />
                    <span className="text-xs font-bold text-stone-700">Warna Aksen Promo</span>
                  </div>
                </div>

                <div className="pt-4 border-t border-stone-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
                      <Key className="w-4 h-4 text-amber-700" />
                      Google AI Studio API Key (Akun Pribadi)
                    </label>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        hasPersonalKey
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-stone-100 text-stone-600'
                      }`}
                    >
                      {hasPersonalKey ? 'Menggunakan API Key Pribadi' : 'Mode Server / Belum Diisi'}
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <input
                        type={showApiKeyText ? 'text' : 'password'}
                        value={customApiKey}
                        onChange={(e) => setCustomApiKey(e.target.value)}
                        placeholder="Tempel API Key pribadi Anda (AIzaSy...) di sini..."
                        className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-stone-300 text-xs font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowApiKeyText(!showApiKeyText)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                      >
                        {showApiKeyText ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <button
                      onClick={handleSaveAndTestApiKey}
                      disabled={isTestingApiKey}
                      className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      {isTestingApiKey ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      Simpan & Tes Koneksi
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleUploadAsset}
        className="hidden"
      />

      {/* Navigasi Bawah Mobile */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-stone-200 px-1 py-1.5 flex justify-around">
        {navItems.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`relative flex flex-col items-center justify-center py-1.5 px-2 rounded-xl text-[10px] font-bold transition-all ${
                isActive ? 'text-amber-900 bg-amber-50' : 'text-stone-500'
              }`}
            >
              <Icon className="w-5 h-5 mb-0.5" />
              <span>{item.label}</span>
              {item.badge > 0 && (
                <span className="absolute top-1 right-1.5 w-4 h-4 rounded-full bg-amber-500 text-white text-[9px] flex items-center justify-center font-extrabold">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}