window.onerror = function (msg, src, line) {
  var mc = document.getElementById('main-content');
  if (mc) {
    mc.innerHTML = '<div class="warn-box">Uygulama hatası (satır ' + line + '): ' + String(msg) + '</div>';
  }
};

(function loadInterFont() {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https' + '://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap';
  document.head.appendChild(link);
})();

const SUPABASE_URL = 'https://pwenwxotubnuqwsijobl.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_EDgf6Ul13NIlZzR01E8L_A_6IUOLnIL';

const LS_SAVED_EVENTS = 'pano_saved_events_v1';
const LS_SAVED_VENUES = 'pano_saved_venues_v1';
const LS_ALARMS = 'pano_alarms_v1';
const LS_SESSION = 'pano_auth_session_v1';
const LS_PLAN = 'pano_early_plan_v1';

const AGE_BANDS = [
  { id: 'all', label: 'Tümü', min: 0, max: 12 },
  { id: '0-3', label: '0–3', min: 0, max: 3 },
  { id: '4-6', label: '4–6', min: 4, max: 6 },
  { id: '7-9', label: '7–9', min: 7, max: 9 },
  { id: '10-12', label: '10–12', min: 10, max: 12 },
];

const state = {
  tab: 'etkinlikler',
  viewStack: [],
  selectedPlan: 'aylik',
  loading: false,
  error: null,
  rlsWarning: false,
  sources: [],
  sourcesById: {},
  events: [],
  ageBand: 'all',
  weekendOnly: false,
  statusFilter: null,
  freeOnly: false,
  yakaFilter: null,
  venueBlock: 'sabit',
  venueQuery: '',
  mondayOpen: false,
  venueYaka: null,
  venueCategory: null,
  venueShowAllEvents: false,
  ajandaSub: 'listem',
  savedEvents: loadJson(LS_SAVED_EVENTS, []),
  savedVenues: loadJson(LS_SAVED_VENUES, []),
  alarms: normalizeAlarms(loadJson(LS_ALARMS, { sourceId: null, eventId: null, ages: [4, 5, 6] })),
  session: loadJson(LS_SESSION, null),
  profile: null,
  earlyAccessActive: Boolean(loadJson(LS_PLAN, null)),
  otpStep: 'email', // 'email' | 'code'
  otpEmail: '',
  otpCode: '',
  otpBusy: false,
  otpMessage: '',
  otpError: '',
  kvkkAccepted: true,
};

function normalizeAlarms(raw) {
  const ages = Array.isArray(raw?.ages) && raw.ages.length > 0
    ? raw.ages.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 12)
    : [4, 5, 6];
  return {
    sourceId: raw?.sourceId ?? null,
    eventId: raw?.eventId ?? null,
    ages: ages.length ? ages : [4, 5, 6],
  };
}

function loadJson(key, fallback) {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}
function saveJson(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
}
function trLower(str) {
  return String(str || '').toLocaleLowerCase('tr-TR');
}
function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function cleanEditorialText(text) {
  if (!text) return '';
  return String(text).replace(/\[Teyit:[^\]]*\]\.?/gi, '').replace(/\s{2,}/g, ' ').replace(/\.\s*\./g, '.').trim();
}
function displayCategory(cat) {
  if (!cat) return '';
  if (cat === 'İBB Miras & Kültür') return 'Kültür & Sanat';
  return cat;
}
function formatDateTr(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const months = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const days = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cts'];
  return `${d.getDate()} ${months[d.getMonth()]} ${days[d.getDay()]} · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function formatShortDateTr(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const months = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
  return `${d.getDate()} ${months[d.getMonth()]} · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
function formatAge(minY, maxY) {
  return minY === maxY ? `${minY} yaş` : `${minY}–${maxY} yaş`;
}
function isThisWeekend(iso) {
  const d = new Date(iso);
  const now = new Date();
  const dayOfWeek = now.getDay();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysUntilSat = dayOfWeek === 0 ? -1 : (6 - dayOfWeek);
  const satStart = new Date(startOfToday);
  satStart.setDate(startOfToday.getDate() + daysUntilSat);
  const sunEnd = new Date(satStart);
  sunEnd.setDate(satStart.getDate() + 2);
  return d >= satStart && d < sunEnd;
}

function getUserId() {
  return state.session?.user?.id || null;
}

function getAuthHeaders(includeJson = false) {
  const headers = {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    Accept: 'application/json',
  };
  const token = state.session?.access_token;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (includeJson) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

function consumeUrlAuthHash() {
  const hash = window.location.hash || '';
  if (!hash.includes('access_token=')) return false;
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token') || '';
  const expiresAt = Number(params.get('expires_at') || 0);
  if (!accessToken) return false;
  state.session = {
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_at: expiresAt,
    user: { id: null, email: '' },
  };
  saveJson(LS_SESSION, state.session);
  try {
    history.replaceState(null, '', window.location.pathname + window.location.search);
  } catch {}
  return true;
}

async function refreshSessionIfNeeded() {
  if (!state.session) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  if (state.session.expires_at && state.session.expires_at - nowSec > 45 && state.session.user?.id) {
    return true;
  }
  if (!state.session.refresh_token) return Boolean(state.session.access_token);
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refresh_token: state.session.refresh_token }),
    });
    if (!res.ok) {
      state.session = null;
      saveJson(LS_SESSION, null);
      return false;
    }
    const data = await res.json();
    state.session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token || state.session.refresh_token,
      expires_at: data.expires_at || 0,
      user: data.user || state.session.user,
    };
    saveJson(LS_SESSION, state.session);
    return true;
  } catch {
    return Boolean(state.session.access_token);
  }
}

async function fetchCurrentUser() {
  if (!state.session?.access_token) return null;
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${state.session.access_token}`,
    },
  });
  if (!res.ok) {
    if (res.status === 401) {
      const ok = await refreshSessionIfNeeded();
      if (!ok) return null;
      const retry = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
        headers: {
          apikey: SUPABASE_PUBLISHABLE_KEY,
          Authorization: `Bearer ${state.session.access_token}`,
        },
      });
      if (!retry.ok) return null;
      const u2 = await retry.json();
      state.session.user = u2;
      saveJson(LS_SESSION, state.session);
      return u2;
    }
    return null;
  }
  const u = await res.json();
  state.session.user = u;
  saveJson(LS_SESSION, state.session);
  return u;
}

async function sendOtpCode(email) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { ok: false, error: 'Geçerli bir e-posta adresi gir.' };
  }
  state.otpBusy = true;
  state.otpError = '';
  state.otpMessage = '';
  render();

  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/otp`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: cleanEmail,
        create_user: true,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: window.location.origin + window.location.pathname,
        },
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        error: body.msg || body.error_description || body.message || `Kod gönderilemedi (HTTP ${res.status}).`,
      };
    }
    state.otpEmail = cleanEmail;
    state.otpStep = 'code';
    state.otpCode = '';
    state.otpMessage = `${cleanEmail} adresine doğrulama kodu / bağlantısı gönderildi. Gelen 6 haneli kodu aşağıya gir (veya e-postadaki bağlantıya tıkla).`;
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message || 'Bağlantı hatası oluştu.' };
  } finally {
    state.otpBusy = false;
    render();
  }
}

async function verifyOtpCode(email, token) {
  const cleanEmail = String(email || state.otpEmail || '').trim().toLowerCase();
  const cleanToken = String(token || '').replace(/\s+/g, '');
  if (!cleanEmail) {
    return { ok: false, error: 'Önce e-posta adresini gir.' };
  }
  if (!cleanToken) {
    return { ok: false, error: 'E-postana gelen tek kullanımlık kodu gir.' };
  }
  state.otpBusy = true;
  state.otpError = '';
  render();

  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/verify`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: cleanEmail,
        token: cleanToken,
        type: 'email',
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.access_token) {
      return {
        ok: false,
        error: body.msg || body.error_description || body.message || 'Kod doğrulanamadı. Kodun süresinin dolmadığından emin ol.',
      };
    }
    state.session = {
      access_token: body.access_token,
      refresh_token: body.refresh_token || '',
      expires_at: body.expires_at || 0,
      user: body.user || { email: cleanEmail },
    };
    saveJson(LS_SESSION, state.session);
    state.otpStep = 'email';
    state.otpCode = '';
    state.otpMessage = '';
    await syncUserDataWithCloud(true);
    showToast('Giriş yapıldı ve verilerin eşitlendi.');
    state.viewStack = [];
    render();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message || 'Doğrulama sırasında ağ hatası oluştu.' };
  } finally {
    state.otpBusy = false;
    render();
  }
}

async function signOutUser() {
  try {
    if (state.session?.access_token) {
      await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_PUBLISHABLE_KEY,
          Authorization: `Bearer ${state.session.access_token}`,
        },
      });
    }
  } catch {}
  state.session = null;
  state.profile = null;
  state.otpStep = 'email';
  state.otpCode = '';
  state.otpMessage = '';
  state.otpError = '';
  saveJson(LS_SESSION, null);
  showToast('Çıkış yapıldı.');
  render();
}

async function ensureProfileRow(user) {
  if (!user?.id) return null;
  const uid = user.id;
  const email = user.email || state.otpEmail || '';
  const hdrs = getAuthHeaders(true);
  hdrs.Prefer = 'return=representation';

  const getRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(uid)}&select=*`, {
    headers: getAuthHeaders(false),
  });
  if (getRes.ok) {
    const rows = await getRes.json();
    if (Array.isArray(rows) && rows.length > 0) {
      return rows[0];
    }
  }

  // Tetikleyici çalışmadıysa veya profil yoksa oluşturmayı dene
  const insRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles`, {
    method: 'POST',
    headers: hdrs,
    body: JSON.stringify({
      id: uid,
      email: email || `${uid}@pano.local`,
      bildirim_yaslari: state.alarms.ages,
      kvkk_onay_versiyonu: 'v1.0',
      kvkk_onay_zamani: new Date().toISOString(),
    }),
  });
  if (insRes.ok) {
    const created = await insRes.json();
    return Array.isArray(created) ? created[0] : created;
  }

  const getAfter = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(uid)}&select=*`, {
    headers: getAuthHeaders(false),
  });
  if (getAfter.ok) {
    const rowsAfter = await getAfter.json();
    if (Array.isArray(rowsAfter) && rowsAfter.length > 0) return rowsAfter[0];
  }
  return null;
}

async function syncUserDataWithCloud(mergeLocalBookmarks = false) {
  const user = await fetchCurrentUser();
  if (!user?.id) return;
  const uid = user.id;

  const prof = await ensureProfileRow(user);
  if (prof) {
    state.profile = prof;
    if (Array.isArray(prof.bildirim_yaslari) && prof.bildirim_yaslari.length > 0) {
      state.alarms.ages = normalizeAlarms({ ...state.alarms, ages: prof.bildirim_yaslari }).ages;
      saveJson(LS_ALARMS, state.alarms);
    }
    if (prof.uyelik_durumu === 'erken_erisim' || prof.secilen_plan_tercihi) {
      state.earlyAccessActive = true;
      saveJson(LS_PLAN, prof.secilen_plan_tercihi || 'erken_erisim');
      if (prof.secilen_plan_tercihi === 'yillik_790') state.selectedPlan = 'yillik';
      else if (prof.secilen_plan_tercihi === 'aylik_99') state.selectedPlan = 'aylik';
    }
  }

  // Bookmarks senkronizasyonu
  const bmRes = await fetch(`${SUPABASE_URL}/rest/v1/bookmarks?user_id=eq.${encodeURIComponent(uid)}&select=source_id,event_id`, {
    headers: getAuthHeaders(false),
  });
  if (bmRes.ok) {
    const cloudBms = await bmRes.json();
    const cloudSrcIds = cloudBms.map((b) => b.source_id).filter((x) => x !== null && x !== undefined);
    const cloudEvIds = cloudBms.map((b) => b.event_id).filter(Boolean);

    if (mergeLocalBookmarks) {
      const missingSrc = state.savedVenues.filter((id) => !cloudSrcIds.includes(id));
      const missingEv = state.savedEvents.filter((id) => !cloudEvIds.includes(id));
      const toInsert = [
        ...missingSrc.map((source_id) => ({ user_id: uid, source_id, event_id: null })),
        ...missingEv.map((event_id) => ({ user_id: uid, source_id: null, event_id })),
      ];
      if (toInsert.length > 0) {
        await fetch(`${SUPABASE_URL}/rest/v1/bookmarks`, {
          method: 'POST',
          headers: getAuthHeaders(true),
          body: JSON.stringify(toInsert),
        }).catch(() => {});
      }
      state.savedVenues = Array.from(new Set([...cloudSrcIds, ...state.savedVenues]));
      state.savedEvents = Array.from(new Set([...cloudEvIds, ...state.savedEvents]));
    } else {
      state.savedVenues = cloudSrcIds;
      state.savedEvents = cloudEvIds;
    }
    saveJson(LS_SAVED_VENUES, state.savedVenues);
    saveJson(LS_SAVED_EVENTS, state.savedEvents);
  }

  // Alarms senkronizasyonu
  const alRes = await fetch(`${SUPABASE_URL}/rest/v1/alarms?user_id=eq.${encodeURIComponent(uid)}&durum=eq.aktif&select=source_id,event_id`, {
    headers: getAuthHeaders(false),
  });
  if (alRes.ok) {
    const activeAlarms = await alRes.json();
    const srcAlarm = activeAlarms.find((a) => a.source_id !== null && a.source_id !== undefined);
    const evAlarm = activeAlarms.find((a) => Boolean(a.event_id));
    state.alarms.sourceId = srcAlarm ? srcAlarm.source_id : null;
    state.alarms.eventId = evAlarm ? evAlarm.event_id : null;
    saveJson(LS_ALARMS, state.alarms);
  }
}

async function persistBookmark(type, id, add) {
  const uid = getUserId();
  if (!uid) return;
  try {
    if (add) {
      const payload = type === 'source'
        ? { user_id: uid, source_id: id, event_id: null }
        : { user_id: uid, source_id: null, event_id: id };
      await fetch(`${SUPABASE_URL}/rest/v1/bookmarks`, {
        method: 'POST',
        headers: getAuthHeaders(true),
        body: JSON.stringify(payload),
      });
    } else {
      const filter = type === 'source'
        ? `user_id=eq.${encodeURIComponent(uid)}&source_id=eq.${encodeURIComponent(id)}`
        : `user_id=eq.${encodeURIComponent(uid)}&event_id=eq.${encodeURIComponent(id)}`;
      await fetch(`${SUPABASE_URL}/rest/v1/bookmarks?${filter}`, {
        method: 'DELETE',
        headers: getAuthHeaders(false),
      });
    }
  } catch {}
}

async function persistAlarmAges(ages) {
  const uid = getUserId();
  if (!uid) return;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(uid)}`, {
      method: 'PATCH',
      headers: { ...getAuthHeaders(true), Prefer: 'return=representation' },
      body: JSON.stringify({ bildirim_yaslari: ages }),
    });
    if (res.ok) {
      const rows = await res.json().catch(() => []);
      if (Array.isArray(rows) && rows[0]) state.profile = rows[0];
    }
  } catch {}
}

async function persistEarlyAccessPlan(planKey) {
  saveJson(LS_PLAN, planKey);
  state.earlyAccessActive = true;
  const uid = getUserId();
  if (!uid) return { synced: false };
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(uid)}`, {
      method: 'PATCH',
      headers: { ...getAuthHeaders(true), Prefer: 'return=representation' },
      body: JSON.stringify({
        uyelik_durumu: 'erken_erisim',
        secilen_plan_tercihi: planKey,
        erken_erisim_baslangic: new Date().toISOString(),
      }),
    });
    if (res.ok) {
      const rows = await res.json().catch(() => []);
      if (Array.isArray(rows) && rows[0]) state.profile = rows[0];
      return { synced: true };
    }
    return { synced: false };
  } catch {
    return { synced: false };
  }
}

async function setAlarmDirect(type, id, activate) {
  const uid = getUserId();
  if (!uid) return { ok: true };
  try {
    if (!activate) {
      const filter = type === 'source'
        ? `user_id=eq.${encodeURIComponent(uid)}&source_id=eq.${encodeURIComponent(id)}`
        : `user_id=eq.${encodeURIComponent(uid)}&event_id=eq.${encodeURIComponent(id)}`;
      const res = await fetch(`${SUPABASE_URL}/rest/v1/alarms?${filter}`, {
        method: 'DELETE',
        headers: getAuthHeaders(false),
      });
      return { ok: res.ok };
    }

    const payload = type === 'source'
      ? { user_id: uid, source_id: id, event_id: null, durum: 'aktif' }
      : { user_id: uid, source_id: null, event_id: id, durum: 'aktif' };

    const res = await fetch(`${SUPABASE_URL}/rest/v1/alarms`, {
      method: 'POST',
      headers: { ...getAuthHeaders(true), Prefer: 'return=representation' },
      body: JSON.stringify(payload),
    });
    if (res.ok) return { ok: true };
    const errText = await res.text().catch(() => '');
    if (errText.includes('FREE_SOURCE_LIMIT_REACHED') || errText.includes('FREE_EVENT_LIMIT_REACHED')) {
      return { ok: false, limitReached: true };
    }
    return { ok: false, error: errText || 'Alarm kaydedilemedi.' };
  } catch (err) {
    return { ok: false, error: err.message || 'Bağlantı hatası.' };
  }
}

async function callReplaceFreeAlarmRpc(type, id) {
  const uid = getUserId();
  if (!uid) return { ok: true };
  try {
    const params = type === 'source'
      ? { p_yeni_source_id: Number(id), p_yeni_event_id: null }
      : { p_yeni_source_id: null, p_yeni_event_id: String(id) };

    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/replace_free_alarm`, {
      method: 'POST',
      headers: getAuthHeaders(true),
      body: JSON.stringify(params),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { ok: false, error: txt || `RPC hatası (${res.status})` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message || 'RPC bağlantı hatası.' };
  }
}

function getGroupedVenueEvents(srcId) {
  const raw = state.events.filter((e) => e.source_id === srcId || e.mekan_id === srcId);
  const map = new Map();
  raw.forEach((ev) => {
    const key = trLower(ev.baslik).trim();
    if (!map.has(key)) {
      map.set(key, {
        key, baslik: ev.baslik, sessions: [],
        minYas: ev.min_yas, maxYas: ev.max_yas,
        hasOpen: false, hasSoon: false,
      });
    }
    const grp = map.get(key);
    grp.sessions.push(ev);
    if (ev.min_yas < grp.minYas) grp.minYas = ev.min_yas;
    if (ev.max_yas > grp.maxYas) grp.maxYas = ev.max_yas;
    if (ev.durum === 'kayit_acik') grp.hasOpen = true;
    if (ev.durum === 'yakinda') grp.hasSoon = true;
  });

  const list = Array.from(map.values()).map((grp) => {
    const openSession = grp.sessions.find((s) => s.durum === 'kayit_acik');
    const soonSession = grp.sessions.find((s) => s.durum === 'yakinda');
    grp.primarySession = openSession || soonSession || grp.sessions[0];
    return grp;
  });

  list.sort((a, b) => {
    const aSold = !a.hasOpen && !a.hasSoon;
    const bSold = !b.hasOpen && !b.hasSoon;
    if (aSold !== bSold) return aSold ? 1 : -1;
    return new Date(a.primarySession.baslangic_zamani) - new Date(b.primarySession.baslangic_zamani);
  });
  return list;
}

function getEventOrganizerLine(ev) {
  const src = state.sourcesById[ev.source_id];
  const orgName = src ? src.kaynak_adi : '';
  const mekan = ev.mekan_id ? state.sourcesById[ev.mekan_id] : null;
  if (mekan && mekan.id !== ev.source_id) return `${orgName} · ${mekan.kaynak_adi}`;
  if (!mekan && ev.mekan_adi_override) return `${orgName} · ${ev.mekan_adi_override}`;
  if (!mekan && src && src.alt_kategori === 'Çoklu Mekânlı Ekip') return `${orgName} · ${ev.semt}`;
  return orgName || ev.semt;
}

function getMapUrlForEvent(ev) {
  if (ev.harita_url) {
    return ev.harita_url.replace('www.google.com/maps/search/?api=1&query=', 'maps.google.com/?q=');
  }
  const mekan = ev.mekan_id ? state.sourcesById[ev.mekan_id] : null;
  const src = state.sourcesById[ev.source_id];
  const place = ev.mekan_adi_override || (mekan ? mekan.kaynak_adi : (src ? src.kaynak_adi : ''));
  const query = [place, ev.semt].filter(Boolean).join(', ');
  return 'https' + '://maps.google.com/?q=' + encodeURIComponent(query);
}

function getMapUrlForVenue(src) {
  const query = [src.kaynak_adi, src.semt !== 'Farklı Mekânlarda' ? src.semt : ''].filter(Boolean).join(', ');
  return 'https' + '://maps.google.com/?q=' + encodeURIComponent(query);
}

function getGoogleCalendarUrl(ev) {
  const start = new Date(ev.baslangic_zamani);
  const end = ev.bitis_zamani ? new Date(ev.bitis_zamani) : new Date(start.getTime() + 60 * 60 * 1000);
  const fmt = (d) => d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const loc = [getEventOrganizerLine(ev), ev.semt].filter(Boolean).join(', ');
  const details = `${ev.aciklama}\n\nKayıt: ${ev.kayit_url}`;
  return (
    'https' + '://calendar.google.com/calendar/render?action=TEMPLATE' +
    '&text=' + encodeURIComponent(ev.baslik) +
    '&dates=' + fmt(start) + '/' + fmt(end) +
    '&location=' + encodeURIComponent(loc) +
    '&details=' + encodeURIComponent(details)
  );
}

function downloadAppleCalendar(ev) {
  const start = new Date(ev.baslangic_zamani);
  const end = ev.bitis_zamani ? new Date(ev.bitis_zamani) : new Date(start.getTime() + 60 * 60 * 1000);
  const fmt = (d) => d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const loc = [getEventOrganizerLine(ev), ev.semt].filter(Boolean).join(', ');
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pano//TR', 'BEGIN:VEVENT',
    `UID:${ev.id}@pano`, `DTSTAMP:${fmt(new Date())}`, `DTSTART:${fmt(start)}`, `DTEND:${fmt(end)}`,
    `SUMMARY:${(ev.baslik || '').replace(/\n/g, ' ')}`,
    `DESCRIPTION:${(ev.aciklama || '').replace(/\n/g, ' ')}`,
    `LOCATION:${loc.replace(/\n/g, ' ')}`, `URL:${ev.kayit_url || ''}`,
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'pano-etkinlik.ics';
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('Etkinlik Apple Takvim için eklendi.');
}

const svgBookmark = (f) => `<svg width="17" height="17" viewBox="0 0 24 24" fill="${f ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>`;
const svgBell = (f, c) => `<svg width="17" height="17" viewBox="0 0 24 24" fill="${f ? (c || 'currentColor') : 'none'}" stroke="${c || 'currentColor'}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>`;
const svgPin = () => `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>`;
const svgOpenBook = () => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path></svg>`;
const svgCalendar = () => `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="3"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>`;
const svgExternal = () => `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>`;
const svgSearch = () => `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>`;
const svgBack = () => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>`;
const svgChevronRight = () => `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>`;
const svgUser = () => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"></circle><path d="M20 21a8 8 0 0 0-16 0"></path></svg>`;

let toastTimer = null;
function showToast(text, greenBell = false) {
  const el = document.getElementById('toast');
  document.getElementById('toast-text').textContent = text;
  document.getElementById('toast-icon').innerHTML = greenBell ? svgBell(true, '#2D6347') : '';
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

function pushView(view, replaceTop = false) {
  const scrollY = window.scrollY || 0;
  if (replaceTop && state.viewStack.length > 0) {
    const prevScroll = state.viewStack[state.viewStack.length - 1].scrollY;
    state.viewStack[state.viewStack.length - 1] = { ...view, scrollY: prevScroll };
  } else {
    state.viewStack.push({ ...view, scrollY });
  }
  render();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function goBack() {
  const popped = state.viewStack.pop();
  render();
  if (popped && typeof popped.scrollY === 'number') {
    requestAnimationFrame(() => window.scrollTo({ top: popped.scrollY, behavior: 'instant' }));
  }
}

function openEventDetail(evId, replaceTop = false) {
  pushView({ type: 'event', id: evId }, replaceTop);
}
function openVenueDetail(srcId) {
  state.venueShowAllEvents = false;
  pushView({ type: 'venue', id: srcId });
}
function openSeckiPage() {
  pushView({ type: 'secki' });
}
function openAccountPage() {
  pushView({ type: 'account' });
}
function openMembershipPage(replaceTop = false) {
  pushView({ type: 'membership' }, replaceTop);
}

async function fetchSupabaseData() {
  state.loading = true;
  state.error = null;
  state.rlsWarning = false;
  render();

  const headers = { apikey: SUPABASE_PUBLISHABLE_KEY, Accept: 'application/json' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    const nowIso = new Date().toISOString();
    const [srcRes, evRes] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/sources?select=*&order=id.asc`, { headers, signal: controller.signal }),
      fetch(`${SUPABASE_URL}/rest/v1/events?select=*&yayinda=eq.true&baslangic_zamani=gte.${encodeURIComponent(nowIso)}&order=baslangic_zamani.asc`, { headers, signal: controller.signal }),
    ]);
    if (!srcRes.ok || !evRes.ok) {
      const errText = await (!srcRes.ok ? srcRes.text() : evRes.text());
      throw new Error(`HTTP ${!srcRes.ok ? srcRes.status : evRes.status}: ${errText.slice(0, 180)}`);
    }
    const sources = await srcRes.json();
    const events = await evRes.json();
    state.sources = Array.isArray(sources) ? sources : [];
    state.sourcesById = {};
    state.sources.forEach((s) => { state.sourcesById[s.id] = s; });
    state.events = Array.isArray(events) ? events : [];
    if (state.sources.length === 0 && state.events.length === 0) state.rlsWarning = true;

    if (state.session?.access_token) {
      await syncUserDataWithCloud(false);
    }
  } catch (err) {
    state.error = err.name === 'AbortError' ? 'Bağlantı zaman aşımına uğradı. İnternetini kontrol edip yenile.' : (err.message || 'Bağlantı kurulamadı.');
  } finally {
    clearTimeout(timer);
    state.loading = false;
    render();
  }
}

async function toggleSaveEvent(evId, e) {
  if (e) e.stopPropagation();
  const idx = state.savedEvents.indexOf(evId);
  const adding = idx < 0;
  if (adding) {
    state.savedEvents.push(evId);
    showToast('Etkinlik Listeme eklendi.');
  } else {
    state.savedEvents.splice(idx, 1);
    showToast('Etkinlik Listemden çıkarıldı.');
  }
  saveJson(LS_SAVED_EVENTS, state.savedEvents);
  render();
  await persistBookmark('event', evId, adding);
}

async function toggleSaveVenue(srcId, e) {
  if (e) e.stopPropagation();
  const idx = state.savedVenues.indexOf(srcId);
  const adding = idx < 0;
  if (adding) {
    state.savedVenues.push(srcId);
    showToast('Mekân Listeme eklendi.');
  } else {
    state.savedVenues.splice(idx, 1);
    showToast('Mekân Listemden çıkarıldı.');
  }
  saveJson(LS_SAVED_VENUES, state.savedVenues);
  render();
  await persistBookmark('source', srcId, adding);
}

async function requestAlarmToggle(type, id, e) {
  if (e) e.stopPropagation();
  const label = type === 'source'
    ? (state.sourcesById[id]?.kaynak_adi || 'Seçili kaynak')
    : (state.events.find((x) => x.id === id)?.baslik || 'Seçili etkinlik');
  const field = type === 'source' ? 'sourceId' : 'eventId';
  const current = state.alarms[field];

  if (current === id) {
    state.alarms[field] = null;
    saveJson(LS_ALARMS, state.alarms);
    showToast('Alarm kapatıldı.');
    render();
    await setAlarmDirect(type, id, false);
    return;
  }

  if (current === null) {
    const res = await setAlarmDirect(type, id, true);
    if (!res.ok && res.limitReached) {
      const otherLabel = type === 'source' ? 'Mevcut mekân takibi' : 'Mevcut etkinlik takibi';
      pushView({ type: 'swap', data: { field, id, label, currentLabel: otherLabel } });
      return;
    }
    if (!res.ok) {
      showToast(res.error || 'Alarm kurulamadı.');
      return;
    }
    state.alarms[field] = id;
    saveJson(LS_ALARMS, state.alarms);
    showToast(`Alarm kuruldu: ${label}`, true);
    render();
    return;
  }

  const currentLabel = type === 'source'
    ? (state.sourcesById[current]?.kaynak_adi || 'Mevcut takip')
    : (state.events.find((x) => x.id === current)?.baslik || 'Mevcut etkinlik');

  pushView({ type: 'swap', data: { field, id, label, currentLabel } });
}

document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.viewStack = [];
    state.tab = btn.dataset.tab;
    document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b === btn));
    render();
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
});

function renderBookRecommendation(ev, onCard = false) {
  if (!ev.hazirlik_kitap_adi) return '';
  return `
    <div class="book-rec-card ${onCard ? 'on-card' : ''}">
      <span class="book-icon-badge">${svgOpenBook()}</span>
      <div style="min-width:0;">
        <div class="book-rec-label">Kitap Önerisi</div>
        <div class="book-rec-title">${esc(ev.hazirlik_kitap_adi)}</div>
        ${ev.hazirlik_kitap_yazar ? `<div class="book-rec-author">${esc(ev.hazirlik_kitap_yazar)}</div>` : ''}
      </div>
    </div>
  `;
}

function renderTopBar() {
  const topBar = document.getElementById('top-bar');
  const currentView = state.viewStack.length > 0 ? state.viewStack[state.viewStack.length - 1] : null;

  if (!currentView) {
    topBar.innerHTML = `
      <div>
        <h1 class="brand-title">Pano</h1>
        <p class="brand-sub">0–12 yaş için sanat, tasarım ve doğa seçkisi</p>
      </div>
      <button class="icon-btn" id="btn-account" aria-label="Hesap" title="Hesap">${svgUser()}</button>
    `;
    document.getElementById('btn-account').onclick = openAccountPage;
    return;
  }

  if (currentView.type === 'event') {
    const ev = state.events.find((x) => x.id === currentView.id);
    const isSaved = ev ? state.savedEvents.includes(ev.id) : false;
    const isAlarm = ev ? state.alarms.eventId === ev.id : false;
    topBar.innerHTML = `
      <button class="back-btn" id="btn-detail-back">${svgBack()} <span>Geri</span></button>
      <div style="display:flex;align-items:center;gap:4px;">
        ${ev && ev.durum === 'yakinda' ? `<button class="icon-btn plain" id="top-alarm-btn" aria-label="Alarm kur">${svgBell(isAlarm, '#1A1A1A')}</button>` : ''}
        ${ev ? `<button class="icon-btn plain" id="top-save-btn" aria-label="Listeme ekle">${svgBookmark(isSaved)}</button>` : ''}
      </div>
    `;
    document.getElementById('btn-detail-back').onclick = goBack;
    if (ev) {
      document.getElementById('top-save-btn').onclick = () => toggleSaveEvent(ev.id);
      const ab = document.getElementById('top-alarm-btn');
      if (ab) ab.onclick = () => requestAlarmToggle('event', ev.id);
    }
    return;
  }

  if (currentView.type === 'venue') {
    const src = state.sourcesById[currentView.id];
    const isSaved = src ? state.savedVenues.includes(src.id) : false;
    const isAlarm = src ? state.alarms.sourceId === src.id : false;
    topBar.innerHTML = `
      <button class="back-btn" id="btn-detail-back">${svgBack()} <span>Geri</span></button>
      <div style="display:flex;align-items:center;gap:4px;">
        ${src && src.alarm_uygun ? `<button class="icon-btn plain" id="top-alarm-btn" aria-label="Mekân alarmı">${svgBell(isAlarm, '#1A1A1A')}</button>` : ''}
        ${src ? `<button class="icon-btn plain" id="top-save-btn" aria-label="Listeme ekle">${svgBookmark(isSaved)}</button>` : ''}
      </div>
    `;
    document.getElementById('btn-detail-back').onclick = goBack;
    if (src) {
      document.getElementById('top-save-btn').onclick = () => toggleSaveVenue(src.id);
      const ab = document.getElementById('top-alarm-btn');
      if (ab) ab.onclick = () => requestAlarmToggle('source', src.id);
    }
    return;
  }

  const titles = {
    secki: 'Bu Haftanın Seçkisi',
    account: 'Hesap',
    membership: 'Üyelik',
    early: 'Erken Erişim',
    swap: 'Takip Değiştir',
  };
  topBar.innerHTML = `
    <button class="back-btn" id="btn-detail-back">${svgBack()} <span>Geri</span></button>
    <span style="font-size:13px;font-weight:500;color:${currentView.type === 'secki' ? 'var(--secki-text)' : 'var(--text-sec)'};">${titles[currentView.type] || ''}</span>
  `;
  document.getElementById('btn-detail-back').onclick = goBack;
}

function renderSeckiPage() {
  const seckiEvents = state.events.filter((e) => e.haftanin_seckisi);
  if (seckiEvents.length === 0) {
    return '<div class="empty-box">Bu hafta için işaretlenmiş seçki etkinliği henüz yok.</div>';
  }
  const minA = Math.min(...seckiEvents.map((e) => e.min_yas));
  const maxA = Math.max(...seckiEvents.map((e) => e.max_yas));

  return `
    <div class="secki-page-hero">
      <div class="secki-page-kicker">Editör Seçkisi · ${seckiEvents.length} etkinlik (${minA}–${maxA} yaş)</div>
      <h2 class="secki-page-title">Bu Haftanın Seçkisi</h2>
      <p class="secki-page-sub">Her etkinlik için yola çıkmadan konuşulacak sorular ve eşlikçi kitap önerisiyle hazırlandı.</p>
    </div>
    <div class="card-list">
      ${seckiEvents.map((ev) => renderEventCard(ev, { inSeckiPage: true })).join('')}
    </div>
  `;
}

function renderEventDetailPage(evId) {
  const ev = state.events.find((x) => x.id === evId);
  if (!ev) return '<div class="empty-box">Etkinlik bulunamadı.</div>';
  const mekan = ev.mekan_id ? state.sourcesById[ev.mekan_id] : null;
  const orgLine = getEventOrganizerLine(ev);

  const sameWorkshops = state.events.filter(
    (x) => x.source_id === ev.source_id && trLower(x.baslik).trim() === trLower(ev.baslik).trim()
  );

  const otopark = cleanEditorialText(ev.otopark_ve_ulasim_override || (mekan ? mekan.otopark_ve_ulasim : ''));
  const ziyaret = cleanEditorialText(ev.ziyaret_notlari_override || (mekan ? mekan.ziyaret_notlari : ''));
  const showOtopark = otopark && otopark !== 'O günkü mekândan otomatik çekilir';
  const showZiyaret = ziyaret && ziyaret !== 'O günkü mekândan otomatik çekilir';

  const statusBadge = ev.durum === 'kayit_acik'
    ? '<span class="badge badge-acik">Kayıt Açık</span>'
    : (ev.durum === 'yakinda' ? '<span class="badge badge-yakinda">Yakında</span>' : '<span class="badge badge-neutral">Tükendi</span>');
  const langBadge = (ev.dil && ev.dil !== 'Türkçe') ? `<span class="tag-neutral">${esc(ev.dil)}</span>` : '';
  const priceHtml = ev.ucretsiz
    ? '<span class="tag-neutral">Ücretsiz</span>'
    : (ev.ucret_metni ? `<span class="price-box">${esc(ev.ucret_metni)}</span>` : '');

  const hasHazirlik = ev.haftanin_seckisi && (ev.hazirlik_soru_1 || ev.hazirlik_soru_2 || ev.hazirlik_kitap_adi);
  const hazirlikHtml = hasHazirlik ? `
    <div class="hazirlik-box">
      <h4>Yola Çıkmadan · Hazırlık Notu</h4>
      ${(ev.hazirlik_soru_1 || ev.hazirlik_soru_2) ? `
        <ul>
          ${ev.hazirlik_soru_1 ? `<li>${esc(ev.hazirlik_soru_1)}</li>` : ''}
          ${ev.hazirlik_soru_2 ? `<li>${esc(ev.hazirlik_soru_2)}</li>` : ''}
        </ul>
      ` : ''}
      ${renderBookRecommendation(ev, false)}
    </div>
  ` : '';

  const otherSessionsHtml = sameWorkshops.length > 1 ? `
    <div class="detail-block">
      <h4>Diğer Seanslar (${sameWorkshops.length})</h4>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
        ${sameWorkshops.map((s) => {
          const isCurrent = s.id === ev.id;
          const isSold = s.durum === 'tukendi';
          return `
            <button
              class="filter-chip ${isCurrent ? 'active' : ''}"
              style="font-size:12px;${isSold && !isCurrent ? 'opacity:0.55;' : ''}"
              onclick="openEventDetail('${esc(s.id)}', true)"
            >${esc(formatShortDateTr(s.baslangic_zamani))}${isSold ? ' · Dolu' : ''}</button>
          `;
        }).join('')}
      </div>
    </div>
  ` : '';

  return `
    <div class="detail-hero">
      <div class="badge-group" style="margin-bottom:10px;">
        ${statusBadge}
        ${ev.haftanin_seckisi ? '<span class="badge badge-secki">Seçki</span>' : ''}
      </div>
      <div class="source-line">${esc(orgLine)}</div>
      <h2 class="card-title" style="font-size:17.5px;margin-bottom:8px;">${esc(ev.baslik)}</h2>
      <div class="card-datetime">${svgCalendar()} <span>${esc(formatDateTr(ev.baslangic_zamani))}</span></div>

      <div class="meta-row" style="margin-bottom:12px;">
        <span class="tag-neutral">${esc(formatAge(ev.min_yas, ev.max_yas))}</span>
        <span class="tag-neutral">${esc(ev.semt)} · ${esc(ev.yaka)}</span>
        ${langBadge}
        ${priceHtml}
      </div>

      <p class="card-desc" style="color:#1A1A1A;font-size:13.5px;margin-bottom:0;">${esc(ev.aciklama)}</p>

      <div class="cta-stack">
        ${ev.durum === 'tukendi'
          ? `<a class="primary-btn disabled" href="${esc(ev.kayit_url)}" target="_blank" rel="noopener">Kontenjan Doldu · Kaynak Sayfası</a>`
          : `<a class="primary-btn" href="${esc(ev.kayit_url)}" target="_blank" rel="noopener">${svgExternal()} <span>Kayıt / Bilet Sayfasına Git</span></a>`
        }
        <button class="secondary-btn" id="btn-toggle-cal">${svgCalendar()} <span>Takvime Ekle</span></button>
        <div class="cal-menu" id="cal-menu" style="display:none;">
          <button class="secondary-btn" id="btn-apple-cal">Apple Takvim</button>
          <a class="secondary-btn" href="${esc(getGoogleCalendarUrl(ev))}" target="_blank" rel="noopener">Google Takvim</a>
        </div>
        <a class="secondary-btn" href="${esc(getMapUrlForEvent(ev))}">${svgPin()} <span>Haritada Aç (${esc(ev.mekan_adi_override || (mekan ? mekan.kaynak_adi : ev.semt))})</span></a>
      </div>
    </div>

    ${hazirlikHtml}
    ${otherSessionsHtml}
    ${showOtopark ? `<div class="detail-block"><h4>Otopark & Ulaşım</h4><p>${esc(otopark)}</p></div>` : ''}
    ${showZiyaret ? `<div class="detail-block"><h4>Ziyaret Notları</h4><p>${esc(ziyaret)}</p></div>` : ''}
    ${!showOtopark && !showZiyaret ? `<div class="detail-block"><h4>Konum Notu</h4><p>Bu etkinlik sabit mekân listesi dışındaki bir alanda gerçekleşir; kesin adres için kayıt sayfası ve harita bağlantısını kontrol edin.</p></div>` : ''}
  `;
}

function renderVenueDetailPage(srcId) {
  const src = state.sourcesById[srcId];
  if (!src) return '<div class="empty-box">Mekân bulunamadı.</div>';
  const groupedWorkshops = getGroupedVenueEvents(src.id);
  const visibleWorkshops = state.venueShowAllEvents ? groupedWorkshops : groupedWorkshops.slice(0, 6);
  const isSabit = src.tur === 'Sabit Mekân';

  const ziyaretUcret = cleanEditorialText(src.ziyaret_ve_ucret);
  const otopark = cleanEditorialText(src.otopark_ve_ulasim);
  const ziyaretNot = cleanEditorialText(src.ziyaret_notlari);

  const tags = [];
  if (src.bebek_arabasi && src.bebek_arabasi !== 'Teyit Bekliyor' && src.bebek_arabasi !== 'Uygulanmaz') tags.push(`Bebek arabası: ${src.bebek_arabasi}`);
  if (src.alt_degistirme && src.alt_degistirme !== 'Teyit Bekliyor' && src.alt_degistirme !== 'Uygulanmaz') tags.push(`Alt değiştirme ünitesi ${src.alt_degistirme.toLowerCase()}`);
  if (src.kafe && src.kafe !== 'Teyit Bekliyor' && src.kafe !== 'Uygulanmaz') tags.push(`Kafe: ${src.kafe}`);

  const kickerText = isSabit
    ? `${displayCategory(src.alt_kategori)} · ${src.semt}`
    : `${src.semt} · ${src.yaka}`;

  return `
    <div class="detail-hero">
      <div class="source-line" style="margin-bottom:4px;">${esc(kickerText)}</div>
      <h2 class="card-title" style="font-size:17.5px;margin-bottom:8px;">${esc(src.kaynak_adi)}</h2>
      ${src.kart_durum_satiri ? `<div class="card-status-wrap"><span class="card-status-strip">${esc(src.kart_durum_satiri)}</span></div>` : ''}
      <p class="card-desc" style="color:#1A1A1A;font-size:13.5px;margin-bottom:${tags.length ? '10px' : '0'};">${esc(src.aciklama)}</p>
      ${tags.length ? `<div class="meta-row">${tags.map((t) => `<span class="tag-neutral">${esc(t)}</span>`).join('')}</div>` : ''}
      ${src.alt_kategori !== 'Çoklu Mekânlı Ekip' ? `
        <div class="cta-stack">
          <a class="primary-btn" href="${esc(getMapUrlForVenue(src))}">${svgPin()} <span>Haritada Aç</span></a>
        </div>
      ` : ''}
    </div>

    ${ziyaretUcret ? `<div class="detail-block"><h4>Ziyaret & Ücret</h4><p>${esc(ziyaretUcret)}</p></div>` : ''}
    ${otopark && otopark !== 'O günkü mekândan otomatik çekilir' ? `<div class="detail-block"><h4>Otopark & Ulaşım</h4><p>${esc(otopark)}</p></div>` : ''}
    ${ziyaretNot && ziyaretNot !== 'O günkü mekândan otomatik çekilir' ? `<div class="detail-block"><h4>Ziyaret Notları</h4><p>${esc(ziyaretNot)}</p></div>` : ''}
    ${groupedWorkshops.length ? `
      <div class="detail-block">
        <h4>Yaklaşan Etkinlikler (${groupedWorkshops.length})</h4>
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px;">
          ${visibleWorkshops.map((grp) => {
            const ev = grp.primarySession;
            const sessionCount = grp.sessions.length;
            const isAllSold = !grp.hasOpen && !grp.hasSoon;
            return `
              <div class="grouped-ev-card" style="${isAllSold ? 'opacity:0.65;' : ''}" onclick="openEventDetail('${esc(ev.id)}')">
                <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:3px;">
                  <div style="font-size:13.5px;font-weight:600;color:var(--text-main);line-height:1.35;">${esc(grp.baslik)}</div>
                  ${sessionCount > 1 ? `<span class="badge badge-neutral" style="flex-shrink:0;">${sessionCount} seans</span>` : ''}
                </div>
                <div style="font-size:12px;color:#5C5A55;">
                  ${esc(formatDateTr(ev.baslangic_zamani))} · ${esc(formatAge(grp.minYas, grp.maxYas))}${isAllSold ? ' · Tükendi' : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>
        ${!state.venueShowAllEvents && groupedWorkshops.length > 6 ? `
          <button class="secondary-btn" id="btn-show-all-venue-evs" style="margin-top:10px;">
            Tüm etkinlikleri gör (${groupedWorkshops.length})
          </button>
        ` : ''}
      </div>
    ` : ''}
  `;
}

function renderAccountPage() {
  const email = state.session?.user?.email || state.profile?.email || '';
  if (state.session?.access_token) {
    const planLabel = state.profile?.secilen_plan_tercihi === 'yillik_790'
      ? 'Yıllık (790 TL) · Erken Erişim'
      : (state.profile?.secilen_plan_tercihi === 'aylik_99'
        ? 'Aylık (99 TL) · Erken Erişim'
        : (state.earlyAccessActive ? 'Erken Erişim' : 'Ücretsiz'));

    return `
      <div class="detail-hero">
        <div class="source-line" style="margin-bottom:4px;">Oturum aktif</div>
        <h3 class="card-title" style="margin-bottom:6px;">${esc(email || 'Kullanıcı hesabı')}</h3>
        <p class="card-desc" style="margin-bottom:12px;">
          Listem (${state.savedEvents.length + state.savedVenues.length} kayıt), bildirim yaşları ve alarm tercihlerin hesabınla eşitleniyor. Durum: <strong>${esc(planLabel)}</strong>.
        </p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <button class="secondary-btn" id="btn-open-membership-acc">Üyelik Tercihi</button>
          <button class="secondary-btn" id="btn-sign-out">Çıkış Yap</button>
        </div>
      </div>

      <div class="detail-block">
        <h4>Bilgilendirme</h4>
        <p>Girişsiz gezindiğinde Listem ve alarm tercihlerin bu cihazda saklanır; giriş yaptığında hesaba taşınır ve eşitlenir.</p>
        <div style="margin-top:10px;"><button class="mini-link" id="btn-kvkk">KVKK Aydınlatma Notu</button></div>
      </div>
    `;
  }

  return `
    <div class="detail-hero">
      <h3 class="card-title" style="margin-bottom:6px;">Giriş yap</h3>
      <p class="card-desc">E-posta adresine tek kullanımlık kod gönderelim; böylece Listem ve alarmların hesabında saklansın.</p>
      ${state.otpError ? `<div class="warn-box">${esc(state.otpError)}</div>` : ''}
      ${state.otpMessage ? `<div class="card-status-wrap"><span class="card-status-strip">${esc(state.otpMessage)}</span></div>` : ''}

      <label class="field-label" for="login-email-input">E-posta adresi</label>
      <input class="text-input" id="login-email-input" type="email" value="${esc(state.otpEmail)}" placeholder="ornek@eposta.com" style="margin-bottom:10px;" />

      ${state.otpStep === 'email' ? `
        <button class="primary-btn ${state.otpBusy ? 'disabled' : ''}" id="btn-send-otp" ${state.otpBusy ? 'disabled' : ''}>
          ${state.otpBusy ? 'Gönderiliyor...' : 'Giriş Kodu Gönder'}
        </button>
      ` : `
        <label class="field-label" for="login-otp-code">6 haneli doğrulama kodu</label>
        <input class="text-input" id="login-otp-code" type="text" inputmode="numeric" maxlength="10" value="${esc(state.otpCode)}" placeholder="123456" style="margin-bottom:10px;letter-spacing:0.12em;" />
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <button class="primary-btn ${state.otpBusy ? 'disabled' : ''}" id="btn-verify-otp" ${state.otpBusy ? 'disabled' : ''}>
            ${state.otpBusy ? 'Doğrulanıyor...' : 'Kodu Doğrula'}
          </button>
          <button class="secondary-btn" id="btn-resend-otp" ${state.otpBusy ? 'disabled' : ''}>Tekrar Gönder</button>
        </div>
        <div style="margin-top:8px;text-align:center;">
          <button class="mini-link" id="btn-change-email">E-posta adresini değiştir</button>
        </div>
      `}

      <div style="margin-top:12px;text-align:center;">
        <button class="mini-link" id="btn-kvkk">KVKK Aydınlatma Metni</button>
      </div>
    </div>
  `;
}

function renderMembershipPage() {
  const savedPref = state.profile?.secilen_plan_tercihi || loadJson(LS_PLAN, null);
  return `
    <div class="detail-hero">
      <h3 class="card-title" style="font-size:16.5px;margin-bottom:8px;">Tüm mekân, ekip ve etkinlikleri takip et</h3>
      <p class="card-desc" style="margin-bottom:14px;">Yalnızca seçtiğin yaşa uygun etkinlikler açıldığında bildirim gelir.</p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px;">
        <button class="card" id="plan-aylik" style="text-align:left;border-color:${state.selectedPlan === 'aylik' ? '#1A1A1A' : '#E2DFD7'};padding:12px;">
          <div style="font-size:12px;color:#5C5A55;">Aylık</div>
          <div style="font-size:16px;font-weight:600;margin-top:2px;">99 TL</div>
          <div style="font-size:11.5px;color:#5C5A55;margin-top:2px;">Aylık yenilenir</div>
        </button>
        <button class="card" id="plan-yillik" style="text-align:left;border-color:${state.selectedPlan === 'yillik' ? '#1A1A1A' : '#E2DFD7'};padding:12px;">
          <div style="font-size:12px;color:#5C5A55;">Yıllık</div>
          <div style="font-size:16px;font-weight:600;margin-top:2px;">790 TL</div>
          <div style="font-size:11.5px;color:#5C5A55;margin-top:2px;">Aylık 66 TL'ye denk gelir</div>
        </button>
      </div>
      ${savedPref ? `<div class="card-status-wrap"><span class="card-status-strip">Kayıtlı tercihin: ${savedPref === 'yillik_790' ? 'Yıllık (790 TL)' : 'Aylık (99 TL)'}</span></div>` : ''}
      <button class="primary-btn" id="btn-start-early">Üyeliği Başlat</button>
    </div>
  `;
}

function renderEarlyAccessPage() {
  return `
    <div class="detail-hero">
      <h3 class="card-title" style="margin-bottom:8px;">Erken Erişim Dönemi</h3>
      <p class="card-desc" style="color:#1A1A1A;font-size:13.5px;line-height:1.6;">
        Şu an erken erişim dönemindeyiz. Ödeme veya kart bilgisi almadan tüm mekân ve etkinlik takiplerini senin için açtık. Ücretli dönem başlamadan önce e-posta ile haber vereceğiz; onayın olmadan hiçbir ücretlendirme başlamaz.
      </p>
      <button class="primary-btn" id="btn-early-ok">Tamam</button>
    </div>
  `;
}

function renderSwapPage(data) {
  return `
    <div class="detail-hero">
      <div class="source-line" style="margin-bottom:6px;">Ücretsiz planda 1/1 hak dolu</div>
      <h3 class="card-title" style="margin-bottom:8px;">Mevcut takibi değiştirmek ister misin?</h3>
      <p class="card-desc" style="margin-bottom:14px;">
        Şu an <strong>${esc(data.currentLabel)}</strong> takip ediliyor. Ücretsiz planda aynı anda 1 mekân/ekip ve 1 etkinlik takip edilebilir.
      </p>
      <div class="cta-stack">
        <button class="primary-btn" id="btn-swap-alarm">Mevcut takibi değiştir</button>
        <button class="secondary-btn" id="btn-show-offer">Üyelikle ikisini de takip et</button>
      </div>
    </div>
  `;
}

function renderEventCard(ev, options = {}) {
  const { hideAlarm = false, inSeckiPage = false } = options;
  const isSaved = state.savedEvents.includes(ev.id);
  const isAlarm = state.alarms.eventId === ev.id;
  const isSoldOut = ev.durum === 'tukendi';
  const statusBadge = ev.durum === 'kayit_acik'
    ? '<span class="badge badge-acik">Kayıt Açık</span>'
    : (ev.durum === 'yakinda' ? '<span class="badge badge-yakinda">Yakında</span>' : '<span class="badge badge-neutral">Tükendi</span>');
  const langTag = (ev.dil && ev.dil !== 'Türkçe') ? `<span class="tag-neutral">${esc(ev.dil)}</span>` : '';
  const priceHtml = ev.ucretsiz
    ? '<span class="tag-neutral">Ücretsiz</span>'
    : (ev.ucret_metni ? `<span class="price-box">${esc(ev.ucret_metni)}</span>` : '');
  const alarmBtnHtml = (!hideAlarm && ev.durum === 'yakinda')
    ? `<button class="icon-btn plain" aria-label="Alarm kur" onclick="requestAlarmToggle('event', '${esc(ev.id)}', event)">${svgBell(isAlarm, '#1A1A1A')}</button>`
    : '';

  return `
    <article class="card ${isSoldOut ? 'sold-out' : ''} ${inSeckiPage ? 'secki-card' : ''}" onclick="openEventDetail('${esc(ev.id)}')">
      <div class="card-top">
        <div class="badge-group">${statusBadge}${ev.haftanin_seckisi ? '<span class="badge badge-secki">Seçki</span>' : ''}</div>
        <div class="card-actions">
          ${alarmBtnHtml}
          <button class="icon-btn plain" aria-label="Listeme ekle" onclick="toggleSaveEvent('${esc(ev.id)}', event)">${svgBookmark(isSaved)}</button>
        </div>
      </div>
      <div class="source-line">${esc(getEventOrganizerLine(ev))}</div>
      <h3 class="card-title">${esc(ev.baslik)}</h3>
      <p class="card-desc">${esc(ev.aciklama)}</p>
      <div class="card-datetime">${svgCalendar()} <span>${esc(formatDateTr(ev.baslangic_zamani))}</span></div>
      <div class="meta-row">
        <span class="tag-neutral">${esc(formatAge(ev.min_yas, ev.max_yas))}</span>
        <span class="tag-neutral">${esc(ev.semt)} · ${esc(ev.yaka)}</span>
        ${langTag}${priceHtml}
      </div>
      ${inSeckiPage ? renderBookRecommendation(ev, true) : ''}
    </article>
  `;
}

function renderVenueCard(src, options = {}) {
  const { hideAlarm = false } = options;
  const isSaved = state.savedVenues.includes(src.id);
  const isAlarm = state.alarms.sourceId === src.id;
  const uniqueWorkshopCount = getGroupedVenueEvents(src.id).length;
  const isSabit = src.tur === 'Sabit Mekân';
  const alarmBtnHtml = (!hideAlarm && src.alarm_uygun)
    ? `<button class="icon-btn plain" aria-label="Mekân alarmı" onclick="requestAlarmToggle('source', ${src.id}, event)">${svgBell(isAlarm, '#1A1A1A')}</button>`
    : '';

  return `
    <article class="card" onclick="openVenueDetail(${src.id})">
      <div class="venue-card-head">
        <div style="min-width:0;">
          <h3 class="card-title" style="margin-bottom:2px;">${esc(src.kaynak_adi)}</h3>
          ${isSabit ? `<div class="source-line" style="margin-bottom:0;">${esc(displayCategory(src.alt_kategori))}</div>` : ''}
        </div>
        <div class="card-actions">
          ${alarmBtnHtml}
          <button class="icon-btn plain" aria-label="Listeme ekle" onclick="toggleSaveVenue(${src.id}, event)">${svgBookmark(isSaved)}</button>
        </div>
      </div>
      ${src.kart_durum_satiri ? `<div class="card-status-wrap"><span class="card-status-strip">${esc(src.kart_durum_satiri)}</span></div>` : ''}
      <p class="card-desc">${esc(src.aciklama)}</p>
      <div class="card-footer-row">
        <span class="tag-neutral">${esc(src.semt)} · ${esc(src.yaka)}</span>
        ${uniqueWorkshopCount > 0 ? `<span class="badge badge-acik">${uniqueWorkshopCount} etkinlik</span>` : ''}
        ${src.pazartesi_acik_filtre === 'Evet' && !src.kart_durum_satiri ? '<span class="tag-neutral">Pazartesi açık</span>' : ''}
      </div>
    </article>
  `;
}

function renderEtkinlikler() {
  const band = AGE_BANDS.find((b) => b.id === state.ageBand) || AGE_BANDS[0];
  const seckiEvents = state.events.filter((e) => e.haftanin_seckisi);
  const filtered = state.events.filter((ev) => {
    if (band.id !== 'all' && (ev.max_yas < band.min || ev.min_yas > band.max)) return false;
    if (state.weekendOnly && !isThisWeekend(ev.baslangic_zamani)) return false;
    if (state.statusFilter && ev.durum !== state.statusFilter) return false;
    if (state.freeOnly && !ev.ucretsiz) return false;
    if (state.yakaFilter && ev.yaka !== state.yakaFilter) return false;
    return true;
  });
  const activeList = filtered.filter((e) => e.durum !== 'tukendi');
  const soldOutList = filtered.filter((e) => e.durum === 'tukendi');

  let seckiStripHtml = '';
  if (seckiEvents.length > 0) {
    const minA = Math.min(...seckiEvents.map((e) => e.min_yas));
    const maxA = Math.max(...seckiEvents.map((e) => e.max_yas));
    seckiStripHtml = `
      <button class="secki-strip" id="btn-secki-strip">
        <span>Bu Haftanın Seçkisi · ${seckiEvents.length} etkinlik (${minA}–${maxA} yaş)</span>
        <span class="secki-strip-right">İncele ${svgChevronRight()}</span>
      </button>
    `;
  }

  return `
    <div class="age-strip" role="group" aria-label="Yaş aralığı">
      ${AGE_BANDS.map((b) => `<button class="age-pill ${state.ageBand === b.id ? 'active' : ''}" data-age="${b.id}">${b.label}</button>`).join('')}
    </div>
    <div class="chip-row" role="group" aria-label="Hızlı filtreler">
      <button class="filter-chip ${state.weekendOnly ? 'active' : ''}" id="f-weekend">Bu Hafta Sonu</button>
      <button class="filter-chip ${state.statusFilter === 'kayit_acik' ? 'active-acik' : ''}" id="f-acik">Kayıt Açık</button>
      <button class="filter-chip ${state.statusFilter === 'yakinda' ? 'active-yakinda' : ''}" id="f-yakinda">Yakında</button>
      <button class="filter-chip ${state.freeOnly ? 'active' : ''}" id="f-free">Ücretsiz</button>
      <button class="filter-chip ${state.yakaFilter === 'Avrupa' ? 'active' : ''}" id="f-avrupa">Avrupa</button>
      <button class="filter-chip ${state.yakaFilter === 'Anadolu' ? 'active' : ''}" id="f-anadolu">Anadolu</button>
    </div>
    ${seckiStripHtml}
    <div class="section-meta">
      <span>${filtered.length} etkinlik</span>
      ${(state.ageBand !== 'all' || state.weekendOnly || state.statusFilter || state.freeOnly || state.yakaFilter)
        ? '<button class="mini-link" id="btn-reset-filters">Filtreleri temizle</button>' : ''}
    </div>
    ${filtered.length === 0 ? `
      <div class="empty-box"><strong>Bu filtrelerde etkinlik bulunamadı</strong>Yaş aralığını veya yaka filtresini genişleterek diğer etkinlikleri görebilirsin.</div>
    ` : `
      <div class="card-list">${activeList.map((ev) => renderEventCard(ev)).join('')}</div>
      ${soldOutList.length > 0 ? `<div class="section-divider-label">Kontenjanı Dolanlar (${soldOutList.length})</div><div class="card-list">${soldOutList.map((ev) => renderEventCard(ev)).join('')}</div>` : ''}
    `}
  `;
}

function renderMekanlar() {
  const isSabit = state.venueBlock === 'sabit';
  const base = state.sources.filter((s) => isSabit ? s.tur === 'Sabit Mekân' : s.tur !== 'Sabit Mekân');
  const categories = isSabit
    ? ['Müze', 'Kültür & Sanat', 'Kitapçı & Stüdyo', 'Doğa & Açık Hava']
    : [];
  const q = trLower(state.venueQuery).trim();

  const filtered = base.filter((s) => {
    if (isSabit && state.mondayOpen && s.pazartesi_acik_filtre !== 'Evet') return false;
    if (state.venueYaka && !String(s.yaka || '').includes(state.venueYaka)) return false;
    if (state.venueCategory && displayCategory(s.alt_kategori) !== state.venueCategory) return false;
    if (q) {
      const hay = trLower(`${s.kaynak_adi} ${s.semt} ${displayCategory(s.alt_kategori)}`);
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const sabitCount = state.sources.filter((s) => s.tur === 'Sabit Mekân').length;
  const progCount = state.sources.length - sabitCount;

  return `
    <div class="segment">
      <button class="segment-btn ${isSabit ? 'active' : ''}" id="seg-sabit">Sabit Mekânlar (${sabitCount})</button>
      <button class="segment-btn ${!isSabit ? 'active' : ''}" id="seg-program">Program & Ekipler (${progCount})</button>
    </div>
    <div class="venue-search-wrap">
      <span class="venue-search-icon">${svgSearch()}</span>
      <input
        class="venue-search-input"
        id="venue-search-input"
        type="search"
        value="${esc(state.venueQuery)}"
        placeholder="${isSabit ? 'Mekân veya semt ara...' : 'Program veya ekip ara...'}"
        autocomplete="off"
      />
      ${state.venueQuery ? '<button class="venue-search-clear" id="btn-clear-vsearch" aria-label="Aramayı temizle">&times;</button>' : ''}
    </div>
    <div class="chip-row">
      ${isSabit ? `<button class="filter-chip ${state.mondayOpen ? 'active' : ''}" id="vf-mon">Pazartesi Açık</button>` : ''}
      <button class="filter-chip ${state.venueYaka === 'Avrupa' ? 'active' : ''}" id="vf-avrupa">Avrupa</button>
      <button class="filter-chip ${state.venueYaka === 'Anadolu' ? 'active' : ''}" id="vf-anadolu">Anadolu</button>
      ${categories.map((cat) => `<button class="filter-chip ${state.venueCategory === cat ? 'active' : ''}" data-vcat="${esc(cat)}">${esc(cat)}</button>`).join('')}
    </div>
    <div class="section-meta">
      <span>${filtered.length} kaynak</span>
      ${(state.mondayOpen || state.venueYaka || state.venueCategory || state.venueQuery) ? '<button class="mini-link" id="btn-reset-vfilters">Filtreleri temizle</button>' : ''}
    </div>
    ${filtered.length === 0
      ? `<div class="empty-box"><strong>Eşleşen mekân bulunamadı</strong>Aramayı veya seçili filtreleri temizleyerek tüm kaynakları görebilirsin.</div>`
      : `<div class="card-list">${filtered.map((s) => renderVenueCard(s)).join('')}</div>`}
  `;
}

function renderAjandam() {
  const isListem = state.ajandaSub === 'listem';
  const savedEvs = state.events.filter((e) => state.savedEvents.includes(e.id));
  const savedVns = state.sources.filter((s) => state.savedVenues.includes(s.id));
  const trackedSource = state.alarms.sourceId ? state.sourcesById[state.alarms.sourceId] : null;
  const trackedEvent = state.alarms.eventId ? state.events.find((e) => e.id === state.alarms.eventId) : null;

  return `
    <div class="segment">
      <button class="segment-btn ${isListem ? 'active' : ''}" id="seg-listem">Listem</button>
      <button class="segment-btn ${!isListem ? 'active' : ''}" id="seg-alarmlar">Alarmlar</button>
    </div>
    ${isListem ? `
      ${(savedEvs.length === 0 && savedVns.length === 0)
        ? `<div class="empty-box"><strong>Listem henüz boş</strong>Kaydettiğin etkinlikler ve gitmek istediğin mekânlar burada toplanır.</div>`
        : `${savedEvs.length ? `<div class="section-meta"><span>Kaydedilen Etkinlikler (${savedEvs.length})</span></div><div class="card-list" style="margin-bottom:16px;">${savedEvs.map((ev) => renderEventCard(ev, { hideAlarm: true })).join('')}</div>` : ''}
           ${savedVns.length ? `<div class="section-meta"><span>Kaydedilen Mekânlar (${savedVns.length})</span></div><div class="card-list">${savedVns.map((s) => renderVenueCard(s, { hideAlarm: true })).join('')}</div>` : ''}`}
    ` : `
      <div class="card" style="cursor:default;margin-bottom:14px;">
        <div style="font-size:13.5px;font-weight:600;margin-bottom:4px;">Bildirim yaşı</div>
        <div style="font-size:12px;color:#5C5A55;">Mekân ve ekip takiplerinde yalnızca seçili yaşlara uygun etkinlikler açıldığında bildirim gelir.</div>
        <div class="age-grid-13">
          ${Array.from({ length: 13 }, (_, age) => `<button class="age-num-btn ${state.alarms.ages.includes(age) ? 'active' : ''}" data-alarm-age="${age}">${age}</button>`).join('')}
        </div>
      </div>
      <div class="section-meta"><span>Mekân / Ekip Takibi (${trackedSource ? '1/1' : '0/1'})</span></div>
      ${trackedSource
        ? `<div class="alarm-row" style="margin-bottom:14px;"><div class="alarm-left">${svgBell(true, '#1A1A1A')}<div><div class="alarm-title">${esc(trackedSource.kaynak_adi)}</div><div class="alarm-sub">${esc(trackedSource.semt)} · ${esc(trackedSource.yaka)}</div></div></div><button class="text-action-btn" id="btn-clear-src-alarm">Kapat</button></div>`
        : `<div class="empty-box" style="padding:16px;margin-bottom:14px;">Mekânlar sekmesindeki zil ikonuna dokunarak 1 mekân veya ekip takip edebilirsin.</div>`}
      <div class="section-meta"><span>Yaklaşan Etkinlik Takibi (${trackedEvent ? '1/1' : '0/1'})</span></div>
      ${trackedEvent
        ? `<div class="alarm-row" style="margin-bottom:16px;"><div class="alarm-left">${svgBell(true, '#1A1A1A')}<div><div class="alarm-title">${esc(trackedEvent.baslik)}</div><div class="alarm-sub">${esc(formatDateTr(trackedEvent.baslangic_zamani))}</div></div></div><button class="text-action-btn" id="btn-clear-ev-alarm">Kapat</button></div>`
        : `<div class="empty-box" style="padding:16px;margin-bottom:16px;">Yakında açılacak bir etkinliğin zil ikonuna dokunarak kayıt açıldığı an bildirim alabilirsin.</div>`}
      <button class="secondary-btn" id="btn-open-offer-from-alarms">Tüm mekân, ekip ve etkinlikleri takip et</button>
    `}
  `;
}

function bindEvents() {
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };

  const currentView = state.viewStack.length > 0 ? state.viewStack[state.viewStack.length - 1] : null;
  if (currentView) {
    if (currentView.type === 'event') {
      on('btn-toggle-cal', () => {
        const menu = document.getElementById('cal-menu');
        if (menu) menu.style.display = menu.style.display === 'none' ? 'grid' : 'none';
      });
      const ev = state.events.find((x) => x.id === currentView.id);
      if (ev) on('btn-apple-cal', () => downloadAppleCalendar(ev));
    } else if (currentView.type === 'venue') {
      on('btn-show-all-venue-evs', () => { state.venueShowAllEvents = true; render(); });
    } else if (currentView.type === 'account') {
      const emailEl = document.getElementById('login-email-input');
      if (emailEl) {
        emailEl.oninput = (e) => { state.otpEmail = e.target.value; };
      }
      const codeEl = document.getElementById('login-otp-code');
      if (codeEl) {
        codeEl.oninput = (e) => { state.otpCode = e.target.value; };
      }
      on('btn-send-otp', () => sendOtpCode(state.otpEmail));
      on('btn-verify-otp', () => verifyOtpCode(state.otpEmail, state.otpCode));
      on('btn-resend-otp', () => sendOtpCode(state.otpEmail));
      on('btn-change-email', () => {
        state.otpStep = 'email';
        state.otpCode = '';
        state.otpError = '';
        state.otpMessage = '';
        render();
      });
      on('btn-sign-out', signOutUser);
      on('btn-open-membership-acc', () => openMembershipPage());
      on('btn-kvkk', () => showToast('KVKK Aydınlatma Metni: E-posta ve tercih verilerin hizmet sunumu için işlenir.'));
    } else if (currentView.type === 'membership') {
      on('plan-aylik', () => { state.selectedPlan = 'aylik'; render(); });
      on('plan-yillik', () => { state.selectedPlan = 'yillik'; render(); });
      on('btn-start-early', async () => {
        const planKey = state.selectedPlan === 'yillik' ? 'yillik_790' : 'aylik_99';
        const res = await persistEarlyAccessPlan(planKey);
        if (!getUserId()) {
          showToast('Erken erişim tercihi bu cihazda kaydedildi.');
        } else if (res.synced) {
          showToast('Erken erişim tercihin hesabına kaydedildi.');
        } else {
          showToast('Erken erişim tercihi kaydedildi.');
        }
        pushView({ type: 'early' }, true);
      });
    } else if (currentView.type === 'early') {
      on('btn-early-ok', goBack);
    } else if (currentView.type === 'swap') {
      const d = currentView.data;
      on('btn-swap-alarm', async () => {
        const type = d.field === 'sourceId' ? 'source' : 'event';
        const res = await callReplaceFreeAlarmRpc(type, d.id);
        if (!res.ok) {
          showToast(res.error || 'Takip değiştirilemedi.');
          return;
        }
        state.alarms[d.field] = d.id;
        saveJson(LS_ALARMS, state.alarms);
        goBack();
        showToast(`Takip güncellendi: ${d.label}`, true);
      });
      on('btn-show-offer', () => openMembershipPage(true));
    }
    return;
  }

  document.querySelectorAll('[data-age]').forEach((b) => { b.onclick = () => { state.ageBand = b.dataset.age; render(); }; });
  on('f-weekend', () => { state.weekendOnly = !state.weekendOnly; render(); });
  on('f-acik', () => { state.statusFilter = state.statusFilter === 'kayit_acik' ? null : 'kayit_acik'; render(); });
  on('f-yakinda', () => { state.statusFilter = state.statusFilter === 'yakinda' ? null : 'yakinda'; render(); });
  on('f-free', () => { state.freeOnly = !state.freeOnly; render(); });
  on('f-avrupa', () => { state.yakaFilter = state.yakaFilter === 'Avrupa' ? null : 'Avrupa'; render(); });
  on('f-anadolu', () => { state.yakaFilter = state.yakaFilter === 'Anadolu' ? null : 'Anadolu'; render(); });
  on('btn-secki-strip', openSeckiPage);
  on('btn-reset-filters', () => { state.ageBand = 'all'; state.weekendOnly = false; state.statusFilter = null; state.freeOnly = false; state.yakaFilter = null; render(); });

  on('seg-sabit', () => { state.venueBlock = 'sabit'; state.venueCategory = null; render(); });
  on('seg-program', () => { state.venueBlock = 'program'; state.mondayOpen = false; state.venueCategory = null; render(); });

  const vSearch = document.getElementById('venue-search-input');
  if (vSearch) {
    vSearch.oninput = (e) => {
      const pos = e.target.selectionStart;
      state.venueQuery = e.target.value;
      render();
      const inp = document.getElementById('venue-search-input');
      if (inp) {
        inp.focus();
        try { inp.setSelectionRange(pos, pos); } catch {}
      }
    };
  }
  on('btn-clear-vsearch', () => { state.venueQuery = ''; render(); });

  on('vf-mon', () => { state.mondayOpen = !state.mondayOpen; render(); });
  on('vf-avrupa', () => { state.venueYaka = state.venueYaka === 'Avrupa' ? null : 'Avrupa'; render(); });
  on('vf-anadolu', () => { state.venueYaka = state.venueYaka === 'Anadolu' ? null : 'Anadolu'; render(); });
  document.querySelectorAll('[data-vcat]').forEach((b) => { b.onclick = () => { state.venueCategory = state.venueCategory === b.dataset.vcat ? null : b.dataset.vcat; render(); }; });
  on('btn-reset-vfilters', () => { state.mondayOpen = false; state.venueYaka = null; state.venueCategory = null; state.venueQuery = ''; render(); });

  on('seg-listem', () => { state.ajandaSub = 'listem'; render(); });
  on('seg-alarmlar', () => { state.ajandaSub = 'alarmlar'; render(); });
  document.querySelectorAll('[data-alarm-age]').forEach((b) => {
    b.onclick = async () => {
      const age = Number(b.dataset.alarmAge);
      const idx = state.alarms.ages.indexOf(age);
      if (idx >= 0) { if (state.alarms.ages.length > 1) state.alarms.ages.splice(idx, 1); }
      else { state.alarms.ages.push(age); state.alarms.ages.sort((a, c) => a - c); }
      saveJson(LS_ALARMS, state.alarms);
      render();
      await persistAlarmAges(state.alarms.ages);
    };
  });
  on('btn-clear-src-alarm', async () => {
    const prevId = state.alarms.sourceId;
    state.alarms.sourceId = null;
    saveJson(LS_ALARMS, state.alarms);
    showToast('Mekân takibi kapatıldı.');
    render();
    if (prevId !== null) await setAlarmDirect('source', prevId, false);
  });
  on('btn-clear-ev-alarm', async () => {
    const prevId = state.alarms.eventId;
    state.alarms.eventId = null;
    saveJson(LS_ALARMS, state.alarms);
    showToast('Etkinlik takibi kapatıldı.');
    render();
    if (prevId) await setAlarmDirect('event', prevId, false);
  });
  on('btn-open-offer-from-alarms', () => openMembershipPage());
}

function render() {
  const shell = document.getElementById('app-shell');
  const main = document.getElementById('main-content');
  const nav = document.getElementById('bottom-nav');
  const currentView = state.viewStack.length > 0 ? state.viewStack[state.viewStack.length - 1] : null;

  renderTopBar();
  shell.classList.toggle('in-detail', Boolean(currentView));
  shell.classList.toggle('in-secki', Boolean(currentView && currentView.type === 'secki'));
  nav.classList.toggle('hidden', Boolean(currentView));

  let banners = '';
  if (state.loading) banners += '<div class="empty-box" style="margin-bottom:12px;">Veriler yükleniyor...</div>';
  if (state.error) banners += `<div class="warn-box">Bağlantı hatası: ${esc(state.error)}<br><br><button class="mini-link" style="color:#B54834;" onclick="openAccountPage()">Hesap ekranını aç</button></div>`;
  if (state.rlsWarning) banners += '<div class="warn-box">Bağlantı başarılı ancak 0 satır döndü. Okuma izinlerini kontrol et.</div>';

  let body = '';
  if (!state.loading) {
    if (currentView) {
      if (currentView.type === 'secki') body = renderSeckiPage();
      else if (currentView.type === 'event') body = renderEventDetailPage(currentView.id);
      else if (currentView.type === 'venue') body = renderVenueDetailPage(currentView.id);
      else if (currentView.type === 'account') body = renderAccountPage();
      else if (currentView.type === 'membership') body = renderMembershipPage();
      else if (currentView.type === 'early') body = renderEarlyAccessPage();
      else if (currentView.type === 'swap') body = renderSwapPage(currentView.data);
    } else if (state.tab === 'etkinlikler') {
      body = renderEtkinlikler();
    } else if (state.tab === 'mekanlar') {
      body = renderMekanlar();
    } else {
      body = renderAjandam();
    }
  }
  main.innerHTML = banners + body;
  bindEvents();
}

consumeUrlAuthHash();
fetchSupabaseData();
