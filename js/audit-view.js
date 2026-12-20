// شاشة «سجل النشاط» (للمدير فقط)
import { collection, getDocs, query, orderBy, limit, startAfter } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';
import { SECTION_LABELS } from './audit.js?v=20261220f';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ACTION = { add:'إضافة', edit:'تعديل', delete:'حذف', login:'تسجيل دخول' };
const PILL = { add:'pill-blue', edit:'pill-gray', delete:'pill-danger', login:'pill-gray' };
let rows = [], last = null, done = false;

const when = r => { const d = r.at?.toDate ? r.at.toDate() : new Date(r.clientAt || 0); return isNaN(d) ? null : d; };
const fmt = d => d ? d.toLocaleDateString('en-GB') + '  ' + d.toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit', second:'2-digit' }) : '—';
const secName = s => SECTION_LABELS[s] || (s === '_auth' ? 'الدخول' : s === '_summary' ? 'ملخص' : s);

function filtered(){
  const u = document.getElementById('au_user').value, s = document.getElementById('au_sec').value, a = document.getElementById('au_act').value;
  const from = document.getElementById('au_from').value, to = document.getElementById('au_to').value;
  const q = document.getElementById('au_q').value.trim().toLowerCase();
  return rows.filter(r => {
    if(u && r.uid !== u) return false;
    if(s && r.section !== s) return false;
    if(a && r.action !== a) return false;
    const d = when(r), day = d ? d.toLocaleDateString('sv-SE') : '';
    if(from && day < from) return false;
    if(to && day > to) return false;
    if(q && !(`${r.screen||''} ${r.entityLabel} ${r.entityId} ${(r.changes||[]).map(c => (c.t||'')+' '+c.f+' '+c.from+' '+c.to).join(' ')}`.toLowerCase().includes(q))) return false;
    return true;
  });
}
function detail(r){
  if(r.summary) return esc(r.summary);
  const sec = esc(secName(r.section));
  if(r.action === 'add') return `<b>تمت إضافة</b> سجل جديد في «${sec}»`;
  if(r.action === 'delete') return `<b>تم حذف</b> سجل من «${sec}»`;
  if(r.action === 'login') return 'دخل النظام';
  return (r.changes || []).map(c => {
    if(c.t) return `<div>${esc(c.t)}</div>`;
    const f = `<b>${esc(c.f)}</b>`, fr = esc(c.from), to = esc(c.to);
    if(!fr && to) return `<div>${f}: أُضيف <span style="color:#2e9e5b">${to}</span></div>`;
    if(fr && !to) return `<div>${f}: اتمسح <span style="color:#e25555">${fr}</span></div>`;
    if(!fr && !to) return `<div>${f}</div>`;
    return `<div>${f}: كان <span style="color:#e25555">${fr}</span> وبقى <span style="color:#2e9e5b">${to}</span></div>`;
  }).join('');
}
function draw(){
  const list = filtered();
  document.getElementById('au_body').innerHTML = list.map(r => `<tr>
    <td>${esc(r.screen || (r.action === 'login' ? '' : secName(r.section)))}</td>
    <td dir="ltr" style="text-align:right;white-space:nowrap">${fmt(when(r))}</td>
    <td>${esc(r.userName || '')}<div dir="ltr" style="text-align:right;font-size:12px;opacity:.7">${esc(r.email)}</div></td>
    <td><span class="pill ${PILL[r.action] || 'pill-gray'}">${ACTION[r.action] || esc(r.action)}</span></td>
    <td>${esc(secName(r.section))}</td>
    <td>${esc(r.entityLabel || r.entityId || '')}</td>
    <td style="font-size:13px">${detail(r)}</td></tr>`).join('') || '<tr><td colspan="7">لا توجد سجلات مطابقة.</td></tr>';
  document.getElementById('au_count').textContent = `${list.length} سجل معروض من ${rows.length} محمّل` + (done ? ' (كل السجل)' : '') + ' — آخر تحديث ' + new Date().toLocaleTimeString('en-GB') + (window.__auditLastError ? ' — ⚠ تعذر تسجيل آخر حفظ: ' + window.__auditLastError : '');
  document.getElementById('au_more').style.display = done ? 'none' : '';
  const sel = document.getElementById('au_user'), cur = sel.value;
  const users = [...new Map(rows.map(r => [r.uid, r.userName || r.email])).entries()];
  sel.innerHTML = '<option value="">كل المستخدمين</option>' + users.map(([id, n]) => `<option value="${esc(id)}">${esc(n)}</option>`).join('');
  sel.value = cur;
}
async function load(more){
  const btn = document.getElementById('au_more'); btn.disabled = true;
  try{
    const col = collection(window.FB.firestore, 'hr_audit');
    const snap = await getDocs(more && last ? query(col, orderBy('at', 'desc'), startAfter(last), limit(300)) : query(col, orderBy('at', 'desc'), limit(300)));
    if(!more){ rows = []; done = false; }
    snap.docs.forEach(d => rows.push({ id:d.id, ...d.data() }));
    last = snap.docs[snap.docs.length - 1] || last;
    if(snap.docs.length < 300) done = true;
    draw();
  }catch(err){
    console.error(err);
    document.getElementById('au_body').innerHTML = `<tr><td colspan="7">تعذر تحميل السجل (${esc(err.code || err.message)}). تأكد من نشر firestore.rules الجديدة.</td></tr>`;
  }finally{ btn.disabled = false; }
}
function exportCsv(){
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const lines = [['التبويب','التاريخ والوقت','المستخدم','البريد','العملية','القسم','السجل','التفاصيل'].map(q).join(',')];
  filtered().forEach(r => lines.push([r.screen || '', fmt(when(r)), r.userName, r.email, ACTION[r.action] || r.action, secName(r.section), r.entityLabel || r.entityId,
    (r.changes || []).map(c => c.t || (c.from ? `${c.f}: كان ${c.from} وبقى ${c.to}` : `${c.f}: ${c.to}`)).join(' | ')].map(q).join(',')));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], { type:'text/csv;charset=utf-8' }));
  a.download = 'audit-log-' + new Date().toISOString().slice(0, 10) + '.csv';
  document.body.appendChild(a); a.click(); a.remove();
}
async function render(){
  const root = document.getElementById('auditRoot');
  if(!window.HRAuth?.isAdmin()){ root.innerHTML = '<div class="card section-card" style="padding:24px">هذه الشاشة للمدير فقط.</div>'; return; }
  root.innerHTML = `<div class="card section-card">
    <div class="field-grid">
      <div class="field"><label>المستخدم</label><select id="au_user"><option value="">كل المستخدمين</option></select></div>
      <div class="field"><label>القسم</label><select id="au_sec"><option value="">كل الأقسام</option>${Object.entries(SECTION_LABELS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}<option value="_auth">الدخول</option></select></div>
      <div class="field"><label>العملية</label><select id="au_act"><option value="">الكل</option><option value="add">إضافة</option><option value="edit">تعديل</option><option value="delete">حذف</option><option value="login">تسجيل دخول</option></select></div>
      <div class="field"><label>من تاريخ</label><input type="date" id="au_from"></div>
      <div class="field"><label>إلى تاريخ</label><input type="date" id="au_to"></div>
      <div class="field"><label>بحث (اسم/حقل/قيمة)</label><input id="au_q" placeholder="مثال: اسم موظف"></div>
    </div>
    <div class="action-row" style="display:flex;gap:10px;align-items:center;margin:10px 0">
      <button class="btn" type="button" id="au_reload">تحديث</button>
      <button class="btn" type="button" id="au_csv">تنزيل Excel (CSV)</button>
      <span id="au_count" class="field-note"></span>
    </div>
    <div class="table-wrap"><table class="payroll-table"><thead><tr><th>التبويب</th><th>التاريخ والوقت</th><th>المستخدم</th><th>العملية</th><th>القسم</th><th>السجل</th><th>ماذا تغيّر</th></tr></thead>
    <tbody id="au_body"><tr><td colspan="7">جاري التحميل...</td></tr></tbody></table></div>
    <div style="margin-top:10px"><button class="btn" type="button" id="au_more">تحميل المزيد</button></div>
  </div>`;
  ['au_user','au_sec','au_act','au_from','au_to'].forEach(id => document.getElementById(id).addEventListener('change', draw));
  document.getElementById('au_q').addEventListener('input', draw);
  document.getElementById('au_reload').onclick = () => load(false);
  document.getElementById('au_more').onclick = () => load(true);
  document.getElementById('au_csv').onclick = exportCsv;
  await load(false);
}
window.HRAudit = { render };
