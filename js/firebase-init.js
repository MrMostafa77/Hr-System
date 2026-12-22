// Firebase Authentication + Firestore bootstrap.
// No npm/build step is required; this project is static and GitHub/Firebase Hosting ready.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc, deleteDoc, onSnapshot, writeBatch, runTransaction, collection, getDocs, query, where, documentId, serverTimestamp } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';
import { diffState, clone as cloneState } from './audit.js?v=20261220f';
import { firebaseConfig, APP_CHECK_SITE_KEY } from './firebase-config.js';
import { getStorage, ref, uploadBytes, getDownloadURL, deleteObject } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-storage.js';

const app = initializeApp(firebaseConfig);
// App Check اختياري: يُفعَّل فقط لو وُضع مفتاح في firebase-config.js
if(APP_CHECK_SITE_KEY){
  try{
    const ac = await import('https://www.gstatic.com/firebasejs/12.19.0/firebase-app-check.js');
    ac.initializeAppCheck(app, { provider: new ac.ReCaptchaV3Provider(APP_CHECK_SITE_KEY), isTokenAutoRefreshEnabled: true });
  }catch(e){ console.warn('App Check init failed:', e); }
}
const auth = getAuth(app);
const firestore = getFirestore(app);
const storage = getStorage(app);
const stateRef = doc(firestore, 'hr_system', 'main');
const financeRef = doc(firestore, 'hr_finance', 'main');        // بيانات مالية (رواتب/بنوك/أسعار/مسيرات...) - بصلاحية finance فقط
const backupRef = doc(firestore, 'hr_finance', 'backup_v1');    // نسخة احتياطية من الوثيقة القديمة قبل التقسيم

// ===== تقسيم البيانات العامة / المالية =====
const canFin = () => { const p = window.HRAuth?.profile; return !!p && (p.role === 'admin' || p.finance === true || p.legacy === true); };
const isSingle = () => !!window.HRAuth?.profile?.legacy; // قواعد Firestore القديمة (قبل النشر): وثيقة واحدة كما كان
const stable = v => Array.isArray(v) ? '[' + v.map(stable).join(',') + ']'
  : (v && typeof v === 'object') ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}'
  : JSON.stringify(v === undefined ? null : v);
const stamp = o => ({ ...o, updatedAt: new Date().toISOString() });
const stripStamp = o => { const { updatedAt, ...rest } = o || {}; return rest; };
const emptyFinance = () => ({ schema: 2, employees: {}, projects: {}, coverage: {}, contracts: {}, payrollRecords: {}, projectAccounts: [], invoices: [], inventory: {}, pnl: {}, arPay: {}, settlements: [], empRequests: [] });
const sig = { general: null, finance: null, ctr: {} };

// ===== سجل النشاط (hr_audit): من فعل ماذا ومتى =====
let auditBase = null;   // آخر حالة معروفة في قاعدة البيانات (للمقارنة)
const setAuditBase = st => { try{ auditBase = cloneState(st); }catch(e){ auditBase = null; } };
// اسم التبويب الحالي كما في القائمة الجانبية: «بيانات عامة - متابعة موظفين»
function currentScreen(){
  try{
    const v = window.getCurrentView?.(); if(!v) return '';
    let links = [...document.querySelectorAll('.navlink[data-view="' + v + '"]')];
    if(v === 'reports' && window.currentReport){ const m = links.find(a => a.dataset.report === window.currentReport); if(m) links = [m]; }
    const a = links[0]; if(!a) return v;
    const text = (a.querySelector('span')?.textContent || a.textContent || '').trim();
    const g = a.closest('.nav-group');
    const gt = g ? (g.querySelector('.nav-group-toggle span')?.textContent || '').trim() : '';
    return gt && gt !== text ? gt + ' - ' + text : text;
  }catch(e){ return ''; }
}
async function writeAudit(entries, screen){
  const u = auth.currentUser; if(!u || !entries.length) return;
  const p = window.HRAuth?.profile || {};
  for(let i = 0; i < entries.length; i += 400){
    const batch = writeBatch(firestore);
    entries.slice(i, i + 400).forEach(e => batch.set(doc(collection(firestore, 'hr_audit')), {
      ...e, screen: screen || '', uid: u.uid, email: u.email || '', userName: p.name || '', at: serverTimestamp(), clientAt: new Date().toISOString()
    }));
    await batch.commit();
  }
}
let auditInflight = 0;   // آخر محتوى كُتب/قُرئ لتفادي الكتابة المكررة

// ===== نصوص العقود: كل عقد في مستند مستقل hr_finance/ctr_<id> (القواعد تغطيه ضمن hr_finance/{docId} بصلاحية المالية) =====
const CTR_PREFIX = 'ctr_';
const ctrRef = id => doc(firestore, 'hr_finance', CTR_PREFIX + id);
const ctrQuery = () => query(collection(firestore, 'hr_finance'), where(documentId(), '>=', CTR_PREFIX), where(documentId(), '<=', CTR_PREFIX + '\uf8ff'));
const ctrMapOf = snap => { const m = {}; snap.forEach(d => { const h = d.data()?.html; if(typeof h === 'string'){ const id = d.id.slice(CTR_PREFIX.length); m[id] = h; sig.ctr[id] = stable(h); } }); return m; };
async function readContractHtml(){ return ctrMapOf(await getDocs(ctrQuery())); }
async function writeContractHtml(htmlMap){   // يكتب فقط ما تغيّر
  const jobs = [];
  Object.keys(htmlMap).forEach(id => {
    const s = stable(htmlMap[id]);
    if(sig.ctr[id] !== s) jobs.push(setDoc(ctrRef(id), { html: htmlMap[id], updatedAt: new Date().toISOString() }).then(() => { sig.ctr[id] = s; }));
  });
  await Promise.all(jobs);
}


window.FB = {
  app, auth, firestore, storage,
  // ملفات الموظفين تُخزَّن الآن كـ base64 داخل مستند Firestore خاص بكل ملف
  // (مستقل عن مستند حالة النظام الرئيسي)، بدل رفعها لـ Cloud Storage —
  // لأن Storage يتطلب ترقية الحساب لخطة Blaze، بينما Firestore يعمل مجاناً.
  saveEmployeeFileData: async (employeeId, fileKey, payload) => {
    if(!auth.currentUser) throw new Error('AUTH_REQUIRED');
    const ref = doc(firestore, 'hr_system', 'main', 'employee_files', employeeId+'__'+fileKey);
    await setDoc(ref, { ...payload, updatedAt: new Date().toISOString() });
    return { name: payload.name, type: payload.type || '', size: payload.size || 0, key: fileKey, uploadedAt: new Date().toISOString() };
  },
  getEmployeeFileData: async (employeeId, fileKey) => {
    const ref = doc(firestore, 'hr_system', 'main', 'employee_files', employeeId+'__'+fileKey);
    const snap = await getDoc(ref);
    return snap.exists() ? snap.data() : null;
  },
  deleteEmployeeFileData: async (employeeId, fileKey) => {
    const ref = doc(firestore, 'hr_system', 'main', 'employee_files', employeeId+'__'+fileKey);
    await deleteDoc(ref);
  },
  // الدوال التالية (Storage) لا تزال موجودة للتوافق مع أي ملفات قديمة رُفعت
  // بالطريقة السابقة قبل هذا التعديل فقط.
  uploadEmployeeFile: async (employeeId, fileKey, file) => {
    if(!auth.currentUser) throw new Error('AUTH_REQUIRED');
    const safeName = String(file.name || 'file').replace(/[^a-zA-Z0-9._-]+/g,'_').slice(0,120);
    const path = `employee-files/${auth.currentUser.uid}/${employeeId}/${fileKey}/${Date.now()}_${safeName}`;
    const storageRef = ref(storage, path);
    await uploadBytes(storageRef, file, {contentType:file.type || 'application/octet-stream', customMetadata:{employeeId, fileKey}});
    const url = await getDownloadURL(storageRef);
    return {path, url, name:file.name, type:file.type || '', size:file.size || 0, uploadedAt:new Date().toISOString()};
  },
  deleteEmployeeFile: async (path) => {
    if(!path) return;
    await deleteObject(ref(storage, path));
  },
  // عدّاد تسلسلي دائم لا ينقص أبداً (أرقام العقود): معاملة Firestore تمنع تكرار الرقم حتى مع أكثر من مستخدم.
  // floor = أعلى رقم معروف محلياً، فيبدأ العدّاد منه إن كان أعلى من المخزّن.
  reserveCounter: async (key, floor) => {
    if(!auth.currentUser) throw new Error('AUTH_REQUIRED');
    const cref = doc(firestore, 'hr_counters', String(key));
    return runTransaction(firestore, async tx => {
      const snap = await tx.get(cref);
      const cur = snap.exists() ? (Number(snap.data().n) || 0) : 0;
      const n = Math.max(cur, Number(floor) || 0) + 1;
      tx.set(cref, { n, updatedAt: new Date().toISOString() });
      return n;
    });
  },
  hydrateState: async (fallbackState) => {
    const S = window.HRSplit;
    if(isSingle()){
      const snap = await getDoc(stateRef);
      if (snap.exists()) return snap.data();
      await setDoc(stateRef, { ...fallbackState, updatedAt: new Date().toISOString() });
      return fallbackState;
    }
    const snap = await getDoc(stateRef);
    if(!snap.exists()){
      const { general, finance } = S.split(fallbackState);
      await setDoc(stateRef, stamp(general)); sig.general = stable(general);
      if(canFin()){ await setDoc(financeRef, stamp(finance)); sig.finance = stable(finance); return fallbackState; }
      return S.merge(general, null);
    }
    const data = snap.data();
    if(S.isLegacy(data)){
      // وثيقة بالنسق القديم (كل البيانات داخل main): الترحيل يقوم به مدير/صاحب صلاحية مالية فقط
      if(!canFin()) throw new Error('MIGRATION_REQUIRED');
      const legacy = stripStamp(data);
      const { general, finance } = S.split(legacy);
      try{ await setDoc(backupRef, { ...data, backupAt: new Date().toISOString(), note: 'نسخة احتياطية قبل تقسيم البيانات إلى عام/مالي' }); }
      catch(err){ console.warn('تعذر حفظ النسخة الاحتياطية (قد يكون الحجم كبيراً):', err); }
      await setDoc(financeRef, stamp(finance));   // المالية أولاً حتى لا تضيع أي بيانات
      await setDoc(stateRef, stamp(general));
      sig.general = stable(general); sig.finance = stable(finance);
      return S.merge(general, finance);
    }
    const general = stripStamp(data);
    sig.general = stable(general);
    if(!canFin()) return S.merge(general, null);
    const fsnap = await getDoc(financeRef);
    const finance = fsnap.exists() ? stripStamp(fsnap.data()) : emptyFinance();
    const ctr = await readContractHtml();
    const { slim, html } = S.extractContractHtml(finance);
    try{
      if(Object.keys(html).length){
        // ترحيل لمرة واحدة: نصوص العقود ما زالت داخل المستند المالي → انقلها لمستندات مستقلة أولاً، ثم أعد كتابة المالي مختصراً
        const toMove = {}; Object.keys(html).forEach(id => { if(!(id in ctr)) toMove[id] = html[id]; });
        if(Object.keys(toMove).length) await writeContractHtml(toMove);
        await setDoc(financeRef, stamp(slim));
      }
      sig.finance = stable(slim);
      return S.merge(general, S.withContractHtml(slim, { ...html, ...ctr }));
    }catch(err){
      console.error('تعذر ترحيل نصوص العقود لمستندات مستقلة (يُستخدم النسق الحالي):', err);
      sig.finance = stable(slim);   // لا نكتب المالي كاملاً من جديد؛ الكتابة التالية ستحاول من جديد
      return S.merge(general, S.withContractHtml(finance, ctr));
    }
  },
  saveState: async (state) => {
    const S = window.HRSplit;
    if(isSingle()) return setDoc(stateRef, { ...state, updatedAt: new Date().toISOString() });
    const { general, finance } = S.split(state);
    const gs = stable(general);
    // الوثيقتان العامة والمالية تُكتبان بالتوازي (بدل الانتظار لواحدة بعد الأخرى) لتقليل زمن الحفظ إلى النصف تقريباً
    const jobs = [];
    if(gs !== sig.general) jobs.push(setDoc(stateRef, stamp(general)).then(() => { sig.general = gs; }));
    // من لا يملك صلاحية المالية لا يكتب وثيقة المالية أبداً (وبياناته أصلاً لا تحتوي الحقول المالية)
    if(canFin()){
      const { slim, html } = S.extractContractHtml(finance);
      await writeContractHtml(html);   // نصوص العقود أولاً (المتغيّر منها فقط) ثم المستند المالي المختصر
      const fs = stable(slim);
      if(fs !== sig.finance) jobs.push(setDoc(financeRef, stamp(slim)).then(() => { sig.finance = fs; }));
    }
    await Promise.all(jobs);
  },
  startRealtimeSync: (callback) => {
    const S = window.HRSplit;
    if(isSingle()) return onSnapshot(stateRef, snap => callback(snap.exists() ? snap.data() : null), err => console.error('Firestore realtime sync failed:', err));
    const needFin = canFin();
    const cache = { general: null, finance: null, ctr: {}, gReady: false, fReady: !needFin, cReady: !needFin };
    const emit = () => {
      if(!cache.gReady || !cache.fReady || !cache.cReady || !cache.general) return;
      callback(S.merge(cache.general, needFin ? S.withContractHtml(cache.finance || emptyFinance(), cache.ctr) : null));
    };
    const u1 = onSnapshot(stateRef, snap => {
      cache.gReady = true;
      const d = snap.exists() ? snap.data() : null;
      if(d && S.isLegacy(d)){ cache.general = null; return; }   // بانتظار الترحيل؛ لا نطبّق نسقاً قديماً
      cache.general = d ? stripStamp(d) : null;
      if(cache.general) sig.general = stable(cache.general);
      emit();
    }, err => console.error('Firestore realtime sync failed:', err));
    let u2 = () => {};
    if(needFin){
      u2 = onSnapshot(financeRef, snap => {
        cache.fReady = true;
        cache.finance = snap.exists() ? stripStamp(snap.data()) : null;
        sig.finance = stable(cache.finance || emptyFinance());
        emit();
      }, err => console.error('Firestore finance sync failed:', err));
    }
    let u3 = () => {};
    if(needFin){
      u3 = onSnapshot(ctrQuery(), snap => {
        cache.cReady = true; cache.ctr = ctrMapOf(snap); emit();
      }, err => console.error('Firestore contracts sync failed:', err));
    }
    return () => { u1(); u2(); u3(); };
  }
};

window.FB.hydrateState = (orig => async fb => { const st = await orig(fb); setAuditBase(st); return st; })(window.FB.hydrateState);
// رسالة رفض الصلاحيات: تظهر مرة واحدة، ثم نعيد تحميل البيانات من السحابة لإلغاء التغيير المحلي المرفوض
let lastDeniedAt = 0;
function notifyDenied(msg){
  const now = Date.now();
  if(now - lastDeniedAt < 3000) return;
  lastDeniedAt = now;
  const t = document.getElementById('toast');
  if(t){ t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 4500); }
  // لا نعيد التحميل أكثر من مرة كل 20 ثانية (حتى لا نقع في حلقة لو كان التغيير تلقائياً)
  const last = Number(sessionStorage.getItem('hrPermReloadAt') || 0);
  if(now - last > 20000){ sessionStorage.setItem('hrPermReloadAt', String(now)); setTimeout(() => location.reload(), 2500); }
}
window.FB.saveState = (orig => async st => {
  // نلتقط الحالة القديمة قبل الحفظ (تحديثات Firestore اللحظية قد تستبدلها أثناء الكتابة)
  const scr = currentScreen(), before = auditBase;
  let entries = [];
  try{ entries = before ? diffState(before, st) : []; }catch(e){ console.error('diffState', e); }
  // فحص الصلاحيات (إضافة/تعديل/حذف + مستويات المالية) قبل أي كتابة في قاعدة البيانات
  const A = window.HRAuth;
  if(before && A && A.profile && !A.isAdmin() && !A.profile.legacy){
    let denied = null;
    try{ denied = A.checkWrite(entries, before, st); }catch(e){ console.error('checkWrite', e); }
    if(denied){ notifyDenied(denied); const err = new Error(denied); err.code = 'hr-perm-denied'; throw err; }
  }
  auditInflight++; setAuditBase(st);
  try{ await orig(st); }
  catch(e){ auditBase = before; throw e; }
  finally{ auditInflight--; }
  try{
    if(entries.length) await writeAudit(entries, scr);
    window.__auditLastError = '';
  }catch(err){ console.error('تعذر تسجيل سجل النشاط:', err); window.__auditLastError = (err && (err.code || err.message)) || 'unknown'; }
})(window.FB.saveState);
window.FB.startRealtimeSync = (orig => cb => orig(st => { if(st && !auditInflight) setAuditBase(st); cb(st); }))(window.FB.startRealtimeSync);
window.FB.logAudit = (section, action, label, extra) => writeAudit([{ section, entityId:'', entityLabel:label||'', action, changes: extra || [] }]).catch(() => {});


// تنبيه تحديث: لو اتنشرت نسخة جديدة والصفحة مفتوحة من قبل، يظهر شريط يطلب إعادة التحميل (حتى لا يعمل مستخدم بنسخة قديمة بلا تسجيل)
(function(){
  const sigOf = txt => (txt.match(/src="js\/[^"]+"/g) || []).join('|');
  const mine = sigOf([...document.scripts].map(x => 'src="' + (x.getAttribute('src') || '') + '"').join(' '));
  async function check(){
    try{
      const r = await fetch(location.pathname + '?_=' + Date.now(), { cache: 'no-store' });
      if(!r.ok) return;
      const theirs = sigOf(await r.text());
      if(theirs && mine && theirs !== mine && !document.getElementById('hrUpdateBar')){
        const b = document.createElement('div'); b.id = 'hrUpdateBar';
        b.style.cssText = 'position:fixed;bottom:0;left:0;right:0;z-index:99998;background:#175cd3;color:#fff;padding:10px 16px;text-align:center;font-weight:700;font-size:14px;cursor:pointer';
        b.textContent = 'يوجد تحديث جديد للنظام. احفظ شغلك ثم اضغط هنا لإعادة التحميل.';
        b.onclick = () => location.reload();
        document.body.appendChild(b);
      }
    }catch(e){}
  }
  setTimeout(check, 20000); setInterval(check, 300000);
})();

function ensureLoginUI(){
  if(document.getElementById('firebaseLogin')) return;
  const box=document.createElement('div');
  box.id='firebaseLogin';
  box.innerHTML=`
    <div class="firebase-login-card">
      <div class="firebase-login-mark">HR</div>
      <div class="firebase-login-kicker">HR MANAGEMENT SYSTEM</div>
      <h2>تسجيل الدخول</h2>
      <p>أدخل بيانات حساب Firebase للوصول إلى النظام.</p>
      <form id="firebaseLoginForm" autocomplete="on">
        <label>البريد الإلكتروني<input id="firebaseEmail" type="email" autocomplete="username" required placeholder="البريد الإلكتروني"></label>
        <label>كلمة المرور<input id="firebasePassword" type="password" autocomplete="current-password" required placeholder="كلمة المرور"></label>
        <button class="btn btn-primary firebase-login-btn" type="submit">دخول</button>
        <div id="firebaseLoginError" class="firebase-login-error" role="alert"></div>
      </form>
    </div>`;
  document.body.appendChild(box);
  const form=document.getElementById('firebaseLoginForm');
  form.addEventListener('submit', async e=>{
    e.preventDefault();
    const email=document.getElementById('firebaseEmail').value.trim();
    const password=document.getElementById('firebasePassword').value;
    const err=document.getElementById('firebaseLoginError');
    const btn=form.querySelector('button[type=submit]');
    err.textContent=''; btn.disabled=true; btn.textContent='جارٍ الدخول...';
    try{ await signInWithEmailAndPassword(auth,email,password); }
    catch(ex){
      const map={
        'auth/invalid-credential':'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
        'auth/invalid-email':'صيغة البريد الإلكتروني غير صحيحة.',
        'auth/user-disabled':'هذا الحساب معطّل.',
        'auth/too-many-requests':'تمت محاولات كثيرة. حاول مرة أخرى لاحقاً.',
        'auth/network-request-failed':'تعذر الاتصال بالإنترنت.'
      };
      err.textContent=map[ex?.code]||'تعذر تسجيل الدخول. تحقق من إعدادات Firebase.';
    } finally { btn.disabled=false; btn.textContent='دخول'; }
  });
}

function showLogin(){
  ensureLoginUI();
  document.body.classList.add('firebase-locked');
  document.getElementById('firebaseLogin').classList.add('show');
}
function installUserBar(user){
  const side=document.querySelector('.side-bottom')||document.querySelector('.sidebar-foot');
  if(!side || document.getElementById('firebaseUserBar')) return;
  const wrap=document.createElement('div');
  wrap.id='firebaseUserBar'; wrap.className='firebase-user-bar';
  wrap.innerHTML='<span id="firebaseUserEmail"></span><button type="button" id="firebaseLogoutBtn" class="btn btn-sm">خروج</button>';
  side.parentNode.insertBefore(wrap,side);
  document.getElementById('firebaseLogoutBtn').onclick=window.firebaseSignOut;
}
function showApp(user){
  ensureLoginUI();
  document.body.classList.remove('firebase-locked');
  document.getElementById('firebaseLogin').classList.remove('show');
  installUserBar(user);
  const badge=document.getElementById('firebaseUserEmail');
  if(badge) badge.textContent=user?.email||'';
}
window.firebaseSignOut=async()=>{ await signOut(auth); location.reload(); };

// تحميل صلاحيات المستخدم من hr_users/{uid}.
// أول مستخدم يسجل دخوله بعد تفعيل النظام يصبح مديراً تلقائياً (مرة واحدة فقط عبر hr_meta/access).
async function loadProfile(user){
  const meRef = doc(firestore,'hr_users',user.uid);
  const markerRef = doc(firestore,'hr_meta','access');
  try{
    const snap = await getDoc(meRef);
    if(snap.exists()) return { ...snap.data() };
    const marker = await getDoc(markerRef);
    if(!marker.exists()){
      const now = new Date().toISOString();
      const profile = { email:user.email||'', name:'', role:'admin', views:[], disabled:false, createdAt:now };
      const batch = writeBatch(firestore);
      batch.set(meRef, profile);
      batch.set(markerRef, { firstAdminUid:user.uid, createdAt:now });
      await batch.commit();
      return profile;
    }
    return { role:'none' };
  }catch(err){
    console.warn('تعذر قراءة صلاحيات المستخدم (هل نُشرت firestore.rules الجديدة؟):', err);
    if(err && err.code==='permission-denied') return { role:'user', legacy:true, views:[] };
    throw err;
  }
}

window.firebaseUserReady = new Promise(resolve=>{
  let resolved=false;
  onAuthStateChanged(auth, async user=>{
    if(!user){ showLogin(); return; }
    let profile;
    try{ profile = await loadProfile(user); }
    catch(err){ profile = { role:'none', error:true }; }
    if(profile.role==='none' || profile.disabled){
      const why = profile.disabled ? 'هذا الحساب موقوف. تواصل مع مدير النظام.'
        : (profile.error ? 'تعذر التحقق من صلاحيات الحساب. حاول مرة أخرى.' : 'هذا الحساب غير مصرح له بدخول النظام. تواصل مع مدير النظام.');
      await signOut(auth).catch(()=>{});
      showLogin();
      const errEl=document.getElementById('firebaseLoginError'); if(errEl) errEl.textContent=why;
      return;
    }
    showApp(user);
    document.getElementById('hrLegacyBanner')?.remove();
    if(profile.legacy){
      const bar=document.createElement('div'); bar.id='hrLegacyBanner';
      bar.style.cssText='position:fixed;top:0;left:0;right:0;z-index:99999;background:#b42318;color:#fff;padding:10px 16px;text-align:center;font-weight:700;font-size:14px';
      bar.textContent='قواعد Firestore الجديدة غير منشورة، لذلك الصلاحيات وقسم "إدارة النظام" غير مفعّلين. نفّذ: firebase deploy --only firestore:rules ثم حدّث الصفحة.';
      document.body.appendChild(bar);
    }
    window.HRAuth?.setSession(profile,user);
    if(!sessionStorage.getItem('hrLoginLogged')){ sessionStorage.setItem('hrLoginLogged','1'); window.FB.logAudit('_auth','login',''); }
    if(!resolved){resolved=true;resolve(user);}
  });
});

if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',ensureLoginUI,{once:true});
else ensureLoginUI();
