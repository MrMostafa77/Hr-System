// سجل النشاط: يسجّل من أضاف/عدّل/حذف، ومتى، وما الذي تغيّر (قبل → بعد).
// يعمل بمقارنة الحالة المحفوظة سابقاً بالحالة الجديدة عند كل حفظ، ويكتب في مجموعة hr_audit (إضافة فقط، لا تعديل ولا حذف).
export const SECTION_LABELS = {
  employees:'الموظفين', projects:'المشاريع', coverage:'التغطيات', contracts:'العقود', commencements:'المباشرات',
  projectAccounts:'حسابات المشاريع', invoices:'الفواتير', settlements:'المخالصات', empRequests:'طلبات الموظفين',
  departments:'الأقسام', regions:'المناطق', payrollRecords:'الرواتب', inventory:'المخزون', pnl:'الأرباح والخسائر',
  arPay:'دفعات العملاء', schedules:'جداول الموقع', attendance:'الحضور والانصراف', penalties:'الإجراءات والجزاءات', settings:'الإعدادات'
};
const SKIP_FIELDS = new Set(['updatedAt']);
const MAX_ENTRIES = 300, MAX_FIELDS = 12, MAX_STR = 120;
const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const short = v => {
  if(v === undefined || v === null) return '';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return s.length > MAX_STR ? s.slice(0, MAX_STR) + '…' : s;
};
const labelOf = o => isObj(o) ? String(o.name || o.fullName || o.title || o.employeeName || o.projectName || o.no || o.number || '').slice(0, 80) : '';

function fieldChanges(a, b){
  const out = [];
  if(!isObj(a) || !isObj(b)){ if(!same(a, b)) out.push({ f:'(القيمة)', from:short(a), to:short(b) }); return out; }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for(const k of keys){
    if(SKIP_FIELDS.has(k) || same(a[k], b[k])) continue;
    out.push({ f:k, from:short(a[k]), to:short(b[k]) });
    if(out.length >= MAX_FIELDS) break;
  }
  return out;
}
// يحوّل قسماً (مصفوفة بها id أو كائن مفاتيحه معرّفات) إلى خريطة id → عنصر
function toMap(v){
  if(Array.isArray(v)){
    if(!v.every(x => isObj(x) && x.id != null)) return null;
    const m = {}; v.forEach(x => { m[String(x.id)] = x; }); return m;
  }
  return isObj(v) ? v : null;
}
export function diffState(before, after){
  const entries = []; let overflow = 0;
  const push = e => { if(entries.length < MAX_ENTRIES) entries.push(e); else overflow++; };
  const sections = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  for(const sec of sections){
    const a = before?.[sec], b = after?.[sec];
    if(same(a, b)) continue;
    const ma = toMap(a ?? (Array.isArray(b) ? [] : {})), mb = toMap(b ?? (Array.isArray(a) ? [] : {}));
    if(!ma || !mb){ push({ section:sec, entityId:'', entityLabel:'', action:'edit', changes:[{ f:'(القسم كله)', from:'', to:'' }] }); continue; }
    const ids = new Set([...Object.keys(ma), ...Object.keys(mb)]);
    for(const id of ids){
      const x = ma[id], y = mb[id];
      if(same(x, y)) continue;
      if(x === undefined) push({ section:sec, entityId:id, entityLabel:labelOf(y), action:'add', changes:[] });
      else if(y === undefined) push({ section:sec, entityId:id, entityLabel:labelOf(x), action:'delete', changes:[] });
      else{
        const ch = fieldChanges(x, y);
        if(ch.length) push({ section:sec, entityId:id, entityLabel:labelOf(y) || labelOf(x), action:'edit', changes:ch });
      }
    }
  }
  if(overflow) entries.push({ section:'_summary', entityId:'', entityLabel:'', action:'edit', changes:[{ f:'تغييرات إضافية لم تُفصَّل', from:'', to:String(overflow) }] });
  return entries;
}
export { clone };
