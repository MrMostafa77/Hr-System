// شاشة «كشوف الواتساب» (للمدير أو صاحب صلاحية المالية):
// بعد صرف الرواتب، لكل موظف رابط شخصي (للعرض فقط) فيه الحضور والانصراف ومسير الراتب والمخالفات والإجراءات،
// وزر يفتح واتساب برقمه ومعه رسالة جاهزة فيها الرابط.
import { collection, doc, getDocs, query, where, setDoc, serverTimestamp, Timestamp } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const $ = id => document.getElementById(id);
const bridge = () => window.HRStmtBridge;
const fs = () => window.FB.firestore;
const nf = n => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = d => d ? d.toLocaleDateString('en-GB') : '';
const dmyhm = d => d ? d.toLocaleDateString('en-GB') + ' ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
const toDate = v => v && typeof v.toDate === 'function' ? v.toDate() : (v ? new Date(v) : null);

const S = { ym: '', dept: '', project: '', q: '', days: 45, people: [], recs: {}, busy: false };

// رقم الجوال بالصيغة الدولية لواتساب (السعودية: 05xxxxxxxx أو 5xxxxxxxx أو +9665xxxxxxxx)
function normPhone(raw){
  let d = String(raw || '').replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 1776)).replace(/[^\d]/g, '');
  if(d.startsWith('00')) d = d.slice(2);
  if(d.startsWith('966') && d.length === 12) return { ok: true, num: d };
  if(d.length === 10 && d.startsWith('05')) return { ok: true, num: '966' + d.slice(1) };
  if(d.length === 9 && d.startsWith('5')) return { ok: true, num: '966' + d };
  if(d.length >= 10 && d.length <= 15 && !d.startsWith('0')) return { ok: true, num: d };
  return { ok: false, num: '' };
}
// رمز عشوائي طويل (≈140 بت) لا يمكن تخمينه
function newToken(){
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789', b = new Uint8Array(24);
  crypto.getRandomValues(b); return Array.from(b, x => A[x % A.length]).join('');
}
const linkOf = token => new URL('s.html', location.href).href.split('#')[0] + '?t=' + token;

function toast(msg){
  const el = $('stmMsg'); if(!el) return;
  el.innerHTML = msg; el.style.display = '';
  clearTimeout(toast._t); toast._t = setTimeout(() => { el.style.display = 'none'; }, 9000);
}

async function loadRecs(){
  S.recs = {};
  if(!S.ym) return;
  const snap = await getDocs(query(collection(fs(), 'hr_statements'), where('ym', '==', S.ym)));
  snap.docs.forEach(d => {
    const x = d.data();
    S.recs[String(x.empId)] = { token: d.id, sentAt: toDate(x.sentAt), sentBy: x.sentBy || '', expiresAt: toDate(x.expiresAt), generatedAt: toDate(x.generatedAt) };
  });
}
function filtered(){
  const q = S.q.trim().toLowerCase();
  return S.people.filter(p => (!S.dept || p.dept === S.dept) && (!S.project || p.project === S.project)
    && (!q || (p.name + ' ' + p.empcode + ' ' + p.phone).toLowerCase().includes(q)));
}
function statusOf(p){
  const r = S.recs[p.id];
  if(!normPhone(p.phone).ok) return { k: 'nophone', t: 'رقم الجوال غير صالح' };
  if(!r) return { k: 'none', t: 'لم يُجهَّز' };
  if(r.expiresAt && r.expiresAt < new Date()) return { k: 'expired', t: 'انتهى الرابط (' + dmy(r.expiresAt) + ')' };
  if(r.sentAt) return { k: 'sent', t: 'أُرسل ' + dmyhm(r.sentAt) };
  return { k: 'ready', t: 'جاهز — ينتهي ' + dmy(r.expiresAt) };
}

// ينشئ/يحدّث الكشف (نفس الرابط يبقى ثابتاً عند التحديث) ويرجع الرمز
async function ensureStatement(p){
  const payload = bridge().build(p.id, S.ym);
  if(!payload) throw new Error('الموظف غير موجود');
  const old = S.recs[p.id], token = old ? old.token : newToken();
  const expires = new Date(Date.now() + Math.max(1, Number(S.days) || 45) * 86400000);
  await setDoc(doc(fs(), 'hr_statements', token), {
    ...payload,
    generatedAt: serverTimestamp(),
    expiresAt: Timestamp.fromDate(expires),
    sentAt: old && old.sentAt ? Timestamp.fromDate(old.sentAt) : null,
    sentBy: old ? old.sentBy : ''
  });
  S.recs[p.id] = { token, sentAt: old ? old.sentAt : null, sentBy: old ? old.sentBy : '', expiresAt: expires, generatedAt: new Date() };
  return token;
}
function messageFor(p, token){
  const r = S.recs[p.id], b = bridge();
  return ['السلام عليكم ورحمة الله وبركاته',
    'الأخ/ ' + p.name,
    'تم صرف راتبك عن شهر ' + b.monthLabel(S.ym) + '.',
    'هذا رابط كشفك الشخصي (للاطلاع فقط): الحضور والانصراف، ومسير الراتب، والمخالفات والإجراءات:',
    linkOf(token),
    'الرابط خاص بك فقط، يرجى عدم مشاركته مع أحد. صالح حتى ' + dmy(r && r.expiresAt) + '.',
    b.company()].filter(Boolean).join('\n');
}
async function markSent(p){
  const r = S.recs[p.id]; if(!r) return;
  await setDoc(doc(fs(), 'hr_statements', r.token), { sentAt: serverTimestamp(), sentBy: (window.HRAuth?.user?.email) || '' }, { merge: true });
  r.sentAt = new Date(); r.sentBy = (window.HRAuth?.user?.email) || '';
}
async function sendOne(id){
  const p = S.people.find(x => x.id === id); if(!p || S.busy) return;
  const ph = normPhone(p.phone);
  if(!ph.ok){ toast('رقم جوال «' + esc(p.name) + '» غير صالح. صحّحه من ملف الموظف.'); return; }
  S.busy = true;
  // نفتح النافذة فوراً من نفس النقرة حتى لا يحجبها المتصفح، ثم نوجّهها لواتساب بعد تجهيز الكشف
  const w = window.open('about:blank', '_blank');
  try{
    const token = await ensureStatement(p);
    const url = 'https://wa.me/' + ph.num + '?text=' + encodeURIComponent(messageFor(p, token));
    if(w) w.location.href = url; else toast('المتصفح منع فتح النافذة. <a href="' + esc(url) + '" target="_blank" rel="noopener">اضغط هنا لفتح واتساب</a>');
    await markSent(p);
  }catch(err){
    console.error(err); if(w) w.close();
    toast('تعذر التجهيز: ' + esc(err.code || err.message) + (String(err.code || '').includes('permission') ? ' — تأكد من نشر firestore.rules الجديدة.' : ''));
  }finally{ S.busy = false; draw(); }
}
async function prepareAll(){
  if(S.busy) return;
  const list = filtered().filter(p => normPhone(p.phone).ok && !(S.recs[p.id]));
  if(!list.length){ toast('كل المعروضين جاهزون بالفعل.'); return; }
  S.busy = true; let n = 0;
  try{ for(const p of list){ await ensureStatement(p); n++; $('stmProg') && ($('stmProg').textContent = 'تم تجهيز ' + n + ' من ' + list.length); } toast('تم تجهيز ' + n + ' كشف.'); }
  catch(err){ console.error(err); toast('تعذر التجهيز: ' + esc(err.code || err.message) + (String(err.code || '').includes('permission') ? ' — تأكد من نشر firestore.rules الجديدة.' : '')); }
  finally{ S.busy = false; draw(); }
}
function sendNext(){
  const p = filtered().find(x => { const s = statusOf(x).k; return s !== 'nophone' && s !== 'sent'; });
  if(!p){ toast('لا يوجد موظف متبقٍ للإرسال في القائمة المعروضة.'); return; }
  sendOne(p.id);
}
async function copyLink(id){
  const r = S.recs[id]; if(!r){ toast('جهّز الكشف أولاً.'); return; }
  try{ await navigator.clipboard.writeText(linkOf(r.token)); toast('تم نسخ الرابط.'); }catch(e){ prompt('انسخ الرابط:', linkOf(r.token)); }
}
async function prepareOne(id){
  const p = S.people.find(x => x.id === id); if(!p || S.busy) return;
  S.busy = true;
  try{ await ensureStatement(p); toast('تم تجهيز كشف «' + esc(p.name) + '».'); }
  catch(err){ console.error(err); toast('تعذر التجهيز: ' + esc(err.code || err.message) + (String(err.code || '').includes('permission') ? ' — تأكد من نشر firestore.rules الجديدة.' : '')); }
  finally{ S.busy = false; draw(); }
}

function optionsOf(key, cur){
  const vals = [...new Set(S.people.map(p => p[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
  return '<option value="">الكل</option>' + vals.map(v => '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(v) + '</option>').join('');
}
const CHIP = { none:'pill-gray', ready:'pill-blue', sent:'pill-green', expired:'pill-danger', nophone:'pill-danger' };
function draw(){
  const list = filtered(), body = $('stmBody'); if(!body) return;
  let ready = 0, sent = 0, bad = 0;
  list.forEach(p => { const k = statusOf(p).k; if(k === 'ready') ready++; else if(k === 'sent') sent++; else if(k === 'nophone') bad++; });
  body.innerHTML = list.map((p, i) => {
    const st = statusOf(p), has = !!S.recs[p.id], ph = normPhone(p.phone);
    return '<tr><td>' + (i + 1) + '</td><td><b>' + esc(p.name) + '</b><div class="field-note">' + esc(p.job || '') + (p.empcode ? ' · ' + esc(p.empcode) : '') + '</div></td>'
      + '<td dir="ltr" style="text-align:right">' + (ph.ok ? esc('+' + ph.num) : '<span style="color:#e25555">' + esc(p.phone || '—') + '</span>') + '</td>'
      + '<td>' + esc(p.project || '—') + '<div class="field-note">' + esc(p.dept || '') + '</div></td>'
      + '<td class="mono">' + nf(p.net) + '</td>'
      + '<td><span class="pill ' + (CHIP[st.k] || 'pill-gray') + '">' + esc(st.t) + '</span></td>'
      + '<td class="stm-acts">'
      + '<button type="button" class="btn" data-stm="send" data-id="' + esc(p.id) + '"' + (ph.ok ? '' : ' disabled') + '>📲 إرسال واتساب</button> '
      + '<button type="button" class="btn" data-stm="prep" data-id="' + esc(p.id) + '">' + (has ? 'تحديث الكشف' : 'تجهيز') + '</button> '
      + (has ? '<button type="button" class="btn" data-stm="copy" data-id="' + esc(p.id) + '">نسخ الرابط</button> <button type="button" class="btn" data-stm="view" data-id="' + esc(p.id) + '">معاينة</button>' : '')
      + '</td></tr>';
  }).join('') || '<tr><td colspan="7">لا يوجد موظفون تم صرف رواتبهم في هذا الشهر بهذه الفلاتر.</td></tr>';
  $('stmCount').textContent = list.length + ' موظف — جاهز ' + ready + ' — أُرسل ' + sent + (bad ? ' — رقم غير صالح ' + bad : '');
  const nextBtn = $('stmNext'); if(nextBtn) nextBtn.disabled = S.busy;
}
async function reload(){
  const b = bridge(); if(!b){ return; }
  S.people = S.ym ? b.people(S.ym) : [];
  try{ await loadRecs(); }catch(err){
    console.error(err);
    toast('تعذر قراءة الكشوف: ' + esc(err.code || err.message) + (String(err.code || '').includes('permission') ? ' — انشر firestore.rules الجديدة من Firebase.' : ''));
  }
  const dept = $('stmDept'), proj = $('stmProject');
  dept.innerHTML = optionsOf('dept', S.dept); proj.innerHTML = optionsOf('project', S.project);
  dept.value = S.dept; proj.value = S.project;
  draw();
}
async function render(){
  const root = $('stmtsRoot'); if(!root) return;
  const b = bridge();
  if(!(window.HRAuth && window.HRAuth.canFinance && window.HRAuth.canFinance())){ root.innerHTML = '<div class="card section-card" style="padding:24px">هذه الشاشة لأصحاب صلاحية المالية.</div>'; return; }
  const months = b.months();
  if(!months.includes(S.ym)) S.ym = months[0] || '';
  root.innerHTML = '<div class="card section-card">'
    + '<p class="field-note" style="margin:0 0 10px">بعد صرف الرواتب: جهّز كشف كل موظف ثم أرسله برابط شخصي على واتساب. الرابط يعرض الحضور والانصراف ومسير الراتب والمخالفات والإجراءات <b>للاطلاع فقط</b>، وينتهي تلقائياً.</p>'
    + '<div class="field-grid">'
    + '<div class="field"><label>الشهر (المصروف)</label><select id="stmMonth">' + (months.map(m => '<option value="' + m + '"' + (m === S.ym ? ' selected' : '') + '>' + esc(b.monthLabel(m)) + '</option>').join('') || '<option value="">لا يوجد شهر مصروف بعد</option>') + '</select></div>'
    + '<div class="field"><label>القسم / الإدارة</label><select id="stmDept"></select></div>'
    + '<div class="field"><label>المشروع</label><select id="stmProject"></select></div>'
    + '<div class="field"><label>بحث (اسم / رقم وظيفي / جوال)</label><input id="stmQ" placeholder="ابحث..."></div>'
    + '<div class="field"><label>مدة صلاحية الرابط (يوم)</label><input id="stmDays" type="number" min="1" max="365" value="' + S.days + '"></div>'
    + '</div>'
    + '<div class="action-row" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:12px 0">'
    + '<button type="button" class="btn" id="stmPrepAll">تجهيز كل المعروضين</button>'
    + '<button type="button" class="btn" id="stmNext">📲 إرسال التالي ←</button>'
    + '<button type="button" class="btn" id="stmReload">تحديث</button>'
    + '<span id="stmCount" class="field-note"></span><span id="stmProg" class="field-note"></span></div>'
    + '<div id="stmMsg" class="field-note" style="display:none;padding:8px 12px;border:1px solid rgba(201,150,63,.5);border-radius:8px;margin-bottom:10px"></div>'
    + '<div class="table-wrap"><table class="payroll-table"><thead><tr><th>#</th><th>الموظف</th><th>الجوال (واتساب)</th><th>المشروع / القسم</th><th>الصافي</th><th>الحالة</th><th>الإجراءات</th></tr></thead><tbody id="stmBody"><tr><td colspan="7">جاري التحميل...</td></tr></tbody></table></div>'
    + '<p class="field-note" style="margin-top:10px">زر «إرسال واتساب» يجهّز الكشف بأحدث بياناته ثم يفتح واتساب على رقم الموظف برسالة جاهزة، وإنت تضغط إرسال. «إرسال التالي» يفتح التالي ممن لم يُرسل له.</p>'
    + '</div>';
  $('stmMonth').onchange = e => { S.ym = e.target.value; reload(); };
  $('stmDept').onchange = e => { S.dept = e.target.value; draw(); };
  $('stmProject').onchange = e => { S.project = e.target.value; draw(); };
  $('stmQ').oninput = e => { S.q = e.target.value; draw(); };
  $('stmDays').onchange = e => { S.days = Math.min(365, Math.max(1, Number(e.target.value) || 45)); e.target.value = S.days; };
  $('stmPrepAll').onclick = prepareAll;
  $('stmNext').onclick = sendNext;
  $('stmReload').onclick = reload;
  $('stmBody').onclick = e => {
    const b2 = e.target.closest('button[data-stm]'); if(!b2) return;
    const id = b2.dataset.id, a = b2.dataset.stm;
    if(a === 'send') sendOne(id); else if(a === 'prep') prepareOne(id); else if(a === 'copy') copyLink(id);
    else if(a === 'view'){ const r = S.recs[id]; if(r) window.open(linkOf(r.token), '_blank'); }
  };
  // الاختبار الأول: لو فيه قسم/إدارة اسمه فيه «إدار» نختاره تلقائياً
  if(!S.dept && !S.project){
    S.people = S.ym ? b.people(S.ym) : [];
    const hit = [...new Set(S.people.map(p => p.dept).filter(Boolean))].find(d => /إدار/.test(d));
    if(hit) S.dept = hit;
  }
  await reload();
}
window.HRStmts = { render, normPhone };
