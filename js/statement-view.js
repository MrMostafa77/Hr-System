// صفحة كشف الموظف (للعرض فقط): تقرأ مستنداً واحداً من hr_statements بالرمز الموجود في الرابط ?t=...
import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import { getFirestore, doc, getDoc } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';
import { firebaseConfig, APP_CHECK_SITE_KEY } from './firebase-config.js';

const $app = document.getElementById('app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const nf = n => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = s => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; };
const toDate = v => v && typeof v.toDate === 'function' ? v.toDate() : (v ? new Date(v) : null);
const COLOR = { 'دعم':'#175cd3', 'ح':'#0f8a4d', 'غ':'#c22b2b', 'ش':'#e08a00', 'ج':'#8a3fd1', 'س':'#a0522d', 'ط':'#175cd3', 'ض':'#0c8fa6', 'ق':'#4b6bd6', 'راحة':'#7d8aa0', 'جمع':'#7d8aa0', 'عيد':'#d1a000', 'إجازة':'#2a9d8f', 'مرضية':'#d1569b', '-':'#9aa6b8' };
const DOW = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

function fail(title, text){
  $app.innerHTML = '<div class="card msg"><h1>' + esc(title) + '</h1><p class="co">' + esc(text) + '</p></div>';
}
function table(rows, totalLabel, total, cls){
  const body = rows.filter(r => Number(r.v) !== 0).map(r => '<tr class="' + cls + '"><td>' + esc(r.l) + '</td><td class="n">' + nf(r.v) + '</td></tr>').join('')
    || '<tr><td colspan="2" class="empty">لا يوجد</td></tr>';
  return '<table>' + body + '<tr class="tot ' + cls + '"><td>' + esc(totalLabel) + '</td><td class="n">' + nf(total) + '</td></tr></table>';
}
function calendar(att, ym){
  const [y, m] = ym.split('-').map(Number);
  let cells = DOW.map(d => '<div class="h">' + d.slice(0, 3) + '</div>').join('');
  for(let i = 0; i < (att.first || 0); i++) cells += '<div class="d e"></div>';
  (att.codes || []).forEach((c, i) => {
    const col = COLOR[c] || 'var(--mut)';
    cells += '<div class="d"' + (c ? ' style="border-color:' + col + '"' : '') + '>' + (i + 1) + '<b style="color:' + col + '">' + esc(c || '·') + '</b></div>';
  });
  const counts = att.counts || {}, legend = att.legend || {};
  const leg = Object.keys(legend).map(c => '<span><i class="dot" style="background:' + (COLOR[c] || '#7d8aa0') + '"></i>' + esc(c) + ' = ' + esc(legend[c]) + ' (' + (counts[c] || 0) + ')</span>').join('');
  return '<div class="cal">' + cells + '</div><div class="legend">' + leg + '</div>';
}
function render(x, exp){
  const acts = (x.acts || []).map(a => '<tr><td>' + esc(dmy(a.date)) + '</td><td>' + esc(a.kind) + '</td><td>' + esc(a.type || '—') + '</td><td>' + esc(a.days || '—') + '</td><td>' + esc(a.notes || '—') + '</td></tr>').join('');
  $app.innerHTML =
    '<div class="card"><h1>كشف راتب شهر ' + esc(x.monthLabel) + '<span class="tag">للاطلاع فقط</span></h1>'
    + (x.company ? '<div class="co">' + esc(x.company) + '</div>' : '')
    + '<div class="emp" style="margin-top:12px">'
    + '<div><span>الاسم</span>' + esc(x.name) + '</div>'
    + (x.empcode ? '<div><span>الرقم الوظيفي</span>' + esc(x.empcode) + '</div>' : '')
    + (x.job ? '<div><span>الوظيفة</span>' + esc(x.job) + '</div>' : '')
    + (x.project ? '<div><span>المشروع</span>' + esc(x.project) + '</div>' : '')
    + (x.paidAt ? '<div><span>تاريخ الصرف</span>' + esc(dmy(x.paidAt)) + '</div>' : '')
    + '</div>'
    + '<div class="net"><small>صافي الراتب</small><b>' + nf(x.net) + ' ر.س</b></div></div>'

    + '<div class="card"><h2>مسير الراتب</h2><h3 style="font-size:14px;margin:6px 0">المستحقات</h3>' + table(x.earn || [], 'إجمالي المستحقات', x.earned, 'pos')
    + '<h3 style="font-size:14px;margin:14px 0 6px">الخصومات</h3>' + table(x.ded || [], 'إجمالي الخصومات', x.deduction, 'neg')
    + '<div class="chips">'
    + (x.workDays ? '<span class="chip">أيام الدوام<b>' + x.workDays + '</b></span>' : '')
    + (x.absenceDays ? '<span class="chip">أيام الغياب<b>' + x.absenceDays + '</b></span>' : '')
    + (x.nonWorkDays ? '<span class="chip">أيام عدم الدوام<b>' + x.nonWorkDays + '</b></span>' : '')
    + (x.day ? '<span class="chip">أجر اليوم<b>' + nf(x.day) + '</b></span>' : '')
    + '</div></div>'

    + '<div class="card"><h2>الحضور والانصراف</h2>' + calendar(x.att || {}, x.ym) + '</div>'

    + '<div class="card"><h2>المخالفات والإجراءات</h2>'
    + (acts ? '<div style="overflow-x:auto"><table><tr><th>التاريخ</th><th>النوع</th><th>الإجراء</th><th>الأيام</th><th>ملاحظات</th></tr>' + acts + '</table></div>' : '<div class="empty">لا توجد مخالفات أو إجراءات في هذا الشهر.</div>')
    + '</div>'
    + '<button class="btn" onclick="window.print()">طباعة / حفظ PDF</button>'
    + '<div class="note">هذا الكشف للاطلاع فقط. أي ملاحظة أو استفسار يُرفع للإدارة.' + (exp ? '<br>الرابط صالح حتى ' + esc(exp.toLocaleDateString('en-GB')) + '</div>' : '</div>');
  document.title = 'كشف راتب ' + x.monthLabel;
}
(async () => {
  const token = new URLSearchParams(location.search).get('t') || '';
  if(!/^[A-Za-z0-9]{20,64}$/.test(token)){ fail('رابط غير صالح', 'تأكد أنك فتحت الرابط كاملاً كما وصلك.'); return; }
  try{
    const app = initializeApp(firebaseConfig);
    if(APP_CHECK_SITE_KEY){
      try{ const ac = await import('https://www.gstatic.com/firebasejs/12.19.0/firebase-app-check.js'); ac.initializeAppCheck(app, { provider: new ac.ReCaptchaV3Provider(APP_CHECK_SITE_KEY), isTokenAutoRefreshEnabled: true }); }catch(e){ console.warn(e); }
    }
    const snap = await getDoc(doc(getFirestore(app), 'hr_statements', token));
    if(!snap.exists()){ fail('الكشف غير موجود', 'الرابط غير صحيح أو تم حذفه. تواصل مع الإدارة.'); return; }
    const x = snap.data();
    render(x, toDate(x.expiresAt));
  }catch(err){
    console.error(err);
    fail('تعذر فتح الكشف', String(err.code || '').includes('permission') ? 'انتهت صلاحية هذا الرابط أو لم يعد متاحاً. تواصل مع الإدارة لإرسال رابط جديد.' : 'تأكد من الاتصال بالإنترنت ثم حاول مرة أخرى.');
  }
})();
