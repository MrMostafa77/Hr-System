// سجل النشاط: يسجّل من أضاف/عدّل/حذف، ومتى، وما الذي تغيّر بصياغة عربية مفهومة.
// يعمل بمقارنة الحالة المحفوظة سابقاً بالحالة الجديدة عند كل حفظ، ويكتب في hr_audit (إضافة فقط).
export const SECTION_LABELS = {
  employees:'الموظفين', projects:'المشاريع', coverage:'التغطيات', contracts:'العقود', commencements:'المباشرات',
  projectAccounts:'حسابات المشاريع', invoices:'الفواتير', settlements:'المخالصات', empRequests:'طلبات الموظفين',
  departments:'الأقسام', regions:'المناطق', payrollRecords:'الرواتب', inventory:'المخزون', pnl:'الأرباح والخسائر',
  arPay:'دفعات العملاء', schedules:'جداول الموقع', attendance:'الحضور والانصراف', penalties:'الإجراءات والجزاءات', settings:'الإعدادات'
};
// أسماء الحقول بالعربي (أي حقل غير موجود هنا يظهر باسمه الأصلي)
const F = {
  firstname:'الاسم الأول', fathername:'اسم الأب', grandname:'اسم الجد', familyname:'اسم العائلة', fullname:'الاسم الكامل', name:'الاسم',
  idnum:'رقم الهوية', nationality:'الجنسية', dob:'تاريخ الميلاد', gender:'الجنس', iddate_issue:'تاريخ إصدار الهوية', iddate_expiry:'تاريخ انتهاء الهوية',
  idplace:'مكان الإصدار', phone:'رقم الجوال', email:'البريد الإلكتروني', address:'العنوان', emname:'اسم شخص الطوارئ', emphone:'هاتف الطوارئ',
  empcode:'الرقم الوظيفي', jobtitle:'المسمى الوظيفي', dept:'القسم', startdate:'تاريخ المباشرة', region:'المنطقة', project:'المشروع',
  basicsalary:'الراتب الأساسي', housingPct:'نسبة بدل السكن', housing:'بدل السكن', transportPct:'نسبة بدل المواصلات', transport:'بدل المواصلات',
  otherallowPct:'نسبة البدلات الأخرى', otherallow:'بدلات أخرى', otherded:'استقطاعات أخرى', gosi:'التأمينات', lastwage:'الأجر الأخير',
  bankname:'اسم البنك', iban:'الآيبان', accountno:'رقم الحساب', bankcode:'رمز البنك', bankAccountType:'نوع الحساب البنكي',
  delegate_name:'اسم المفوض', delegate_id:'هوية المفوض', delegate_memo:'مذكرة التفويض', holder_name:'صاحب الحساب',
  status:'الحالة', contractstatus:'حالة العقد', stopDate:'تاريخ الإيقاف', settleDate:'تاريخ المخالصة', notes:'ملاحظات', note:'ملاحظة',
  bonus:'مكافأة', uniform:'خصم الزي', newspaper:'جريدة', advance:'سلفة', other:'أخرى', internalAction:'إجراء داخلي',
  paidAt:'تاريخ الصرف', paid:'تم الصرف', batch:'الدفعة', reason:'السبب', posted:'ترحيل الراتب',
  date:'التاريخ', code:'رمز الإجراء', type:'نوع الإجراء', days:'عدد الأيام', manualDays:'أيام يدوية', manualAmount:'مبلغ يدوي', amount:'المبلغ',
  absent:'الحارس الغائب', location:'الموقع', shift:'الوردية', pay:'المستحق', bank:'البنك', account:'رقم الحساب',
  quantity:'الكمية', price:'السعر', total:'الإجمالي', vat:'الضريبة', guards:'عدد الحراس', supervisors:'عدد المشرفين', managers:'عدد المدراء',
  cr:'السجل التجاري', vatNo:'الرقم الضريبي', repName:'اسم الممثل', repId:'هوية الممثل', phones:'أرقام التواصل', emails:'الإيميلات',
  costItems:'التكاليف', revenueItems:'الإيرادات', guardsFemale:'حراس نساء', unit:'سعر الوحدة', medAnnual:'تأمين طبي سنوي',
  customer:'العميل', client:'العميل', number:'الرقم', no:'الرقم', title:'العنوان', method:'طريقة الدفع', ref:'المرجع', supplier:'المورد', item:'الصنف', size:'المقاس'
};
// أعمدة «متابعة موظفين»
const FU = { contract:'العقد', commencement:'المباشرة', tawakkalna:'هوية توكلنا', iban:'الايبان البنكي', delegation:'مذكرة التفويض', gosi:'إقرار التأمينات الاجتماعية',
  medical:'الكشف الطبي', criminal:'صحيفة السوابق', address:'العنوان الوطني', photo:'الصورة الشخصية', cv:'السي في', kafala:'الكفالة الحضورية', qualification:'المؤهل العملي' };
// جمل الإضافة/الحذف لكل قسم ({l} = اسم السجل)
const ADD = {
  employees:['تمت إضافة حارس جديد: {l}','تم حذف الحارس: {l}'], contracts:['تم إنشاء عقد للحارس {l}','تم حذف عقد الحارس {l}'],
  commencements:['تم تسجيل مباشرة للحارس {l}','تم حذف مباشرة الحارس {l}'], penalties:['تم تسجيل إجراء: {l}','تم حذف إجراء: {l}'],
  coverage:['تم تسجيل تغطية: {l}','تم حذف تغطية: {l}'], invoices:['تم إصدار فاتورة: {l}','تم حذف فاتورة: {l}'],
  settlements:['تم تسجيل مخالصة: {l}','تم حذف مخالصة: {l}'], empRequests:['تم تسجيل طلب موظف: {l}','تم حذف طلب موظف: {l}'],
  projects:['تمت إضافة مشروع: {l}','تم حذف مشروع: {l}'], departments:['تمت إضافة قسم: {l}','تم حذف قسم: {l}'], regions:['تمت إضافة منطقة: {l}','تم حذف منطقة: {l}'],
  'inventory.issues':['تم صرف من المخزون للحارس {l}','تم حذف أمر صرف مخزون: {l}'], 'inventory.receipts':['تم تسجيل وارد مخزون: {l}','تم حذف وارد مخزون: {l}'],
  'inventory.suppliers':['تمت إضافة مورد: {l}','تم حذف مورد: {l}'], 'inventory.payments':['تم تسجيل دفعة لمورد: {l}','تم حذف دفعة مورد: {l}'],
  'inventory.items':['تمت إضافة صنف مخزون: {l}','تم حذف صنف مخزون: {l}']
};
const INV_SUB = { suppliers:'الموردين', receipts:'الوارد', issues:'المنصرف', payments:'مدفوعات الموردين', items:'الأصناف', settings:'إعدادات المخزون' };
const SKIP = new Set(['updatedAt','snap','html','customHtml','files','attachments']);
const MAX_ENTRIES = 300, MAX_FIELDS = 14;
const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const stable = v => Array.isArray(v) ? '[' + v.map(stable).join(',') + ']'
  : (v && typeof v === 'object') ? '{' + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}'
  : JSON.stringify(v === undefined ? null : v);
// فارغ = null = undefined = '' ، وترتيب الحقول لا يهم
const norm = v => (v === '' || v === undefined) ? null : v;
const same = (a, b) => stable(norm(a)) === stable(norm(b));
const val = v => {
  if(v === undefined || v === null || v === '') return '';
  if(v === true) return 'نعم';
  if(v === false) return 'لا';
  if(Array.isArray(v)) return v.every(x => typeof x !== 'object') ? v.join('، ') : `${v.length} عنصر`;
  if(typeof v === 'object') return '(بيانات)';
  const s = String(v); return s.length > 60 ? s.slice(0, 60) + '…' : s;
};
const labelKey = (k, section) => {
  if(F[k]) return F[k];
  if(section === 'attendance' && /^\d+$/.test(k)) return 'يوم ' + k;
  return k;
};

// يحصي فروق الأوراق (leaf) بين قيمتين، مع مسار مقروء: التكاليف — حراس نساء — بند 1 — سعر الوحدة
const pathLabel = (path, section) => path.map(k => {
  k = String(k);
  if(section === 'attendance' && /^\d+$/.test(k)) return 'يوم ' + k;
  if(/^\d+$/.test(k)) return 'بند ' + (Number(k) + 1);
  return F[k] || k;
}).join(' — ');
function sentence(lab, a, b){
  if(typeof b === 'boolean' || typeof a === 'boolean'){
    return b === true ? `تم وضع علامة صح على «${lab}»` : `تم إزالة علامة صح من «${lab}»`;
  }
  const fa = val(a), fb = val(b);
  if(!fa && fb) return `تم إدخال «${lab}»: ${fb}`;
  if(fa && !fb) return `تم مسح «${lab}» (كان ${fa})`;
  return `تم تغيير «${lab}» من ${fa} إلى ${fb}`;
}
function leafDiff(a, b, section, path, out){
  if(out.length >= MAX_FIELDS) return;
  if(same(a, b)) return;
  if(isObj(a) && isObj(b)){
    for(const k of new Set([...Object.keys(a), ...Object.keys(b)])){
      if(SKIP.has(k)) continue;
      leafDiff(a[k], b[k], section, [...path, k], out);
    }
    return;
  }
  if(Array.isArray(a) && Array.isArray(b) && [...a, ...b].some(x => x && typeof x === 'object')){
    const n = Math.max(a.length, b.length);
    for(let i = 0; i < n; i++){
      if(a[i] === undefined) out.push({ f: pathLabel([...path, i], section), from:'', to:'بند جديد' });
      else if(b[i] === undefined) out.push({ f: pathLabel([...path, i], section), from:'بند محذوف', to:'' });
      else leafDiff(a[i], b[i], section, [...path, i], out);
      if(out.length >= MAX_FIELDS) return;
    }
    return;
  }
  const fu = path[0] === 'followup' && path.length === 2;
  const lab = fu ? (FU[path[1]] || path[1]) : (pathLabel(path, section) || 'القيمة');
  out.push({ f: fu ? 'متابعة الموظفين — ' + lab : lab, from: val(a), to: val(b), t: sentence(lab, a, b) });
}
const mapById = list => {
  if(!Array.isArray(list)) return null;
  if(!list.every(x => isObj(x) && x.id != null)) return null;
  const m = {}; list.forEach(x => { m[String(x.id)] = x; }); return m;
};

export function diffState(before, after){
  before = before || {}; after = after || {};
  const entries = []; let overflow = 0;
  const push = e => { if(entries.length < MAX_ENTRIES) entries.push(e); else overflow++; };
  const emp = {};
  [...(before.employees || []), ...(after.employees || [])].forEach(e => { if(e && e.id != null) emp[String(e.id)] = e.fullname || e.name || ''; });
  const labelOf = (o, sec) => {
    if(!isObj(o)) return '';
    const who = o.empId != null ? emp[String(o.empId)] : '';
    const supN = o.supplierId != null ? sup[String(o.supplierId)] : '';
    const base = o.fullname || o.name || o.title || o.projectName || o.no || o.number || '';
    if(sec === 'inventory.receipts') return [supN, o.item].filter(Boolean).join(' — ') || String(o.no || '');
    if(sec === 'inventory.payments') return [supN, o.amount != null ? o.amount + ' ريال' : ''].filter(Boolean).join(' — ');
    if(sec === 'inventory.issues') return [who, o.item].filter(Boolean).join(' — ') || String(o.no || '');
    if(sec === 'penalties') return [who, o.type].filter(Boolean).join(' — ');
    if(sec === 'coverage') return [o.absent || who, o.date].filter(Boolean).join(' — ');
    return String(who && !base ? who : base).slice(0, 80);
  };

  const sup = {};
  [...(before.inventory?.suppliers || []), ...(after.inventory?.suppliers || [])].forEach(x => { if(x && x.id != null) sup[String(x.id)] = x.name || ''; });
  const diffList = (sec, ma, mb, key, subLabel) => {
    const pre = subLabel ? subLabel + ' — ' : '';
    const tpl = ADD[key] || [`تمت إضافة سجل في «${SECTION_LABELS[sec] || sec}»: {l}`, `تم حذف سجل من «${SECTION_LABELS[sec] || sec}»: {l}`];
    for(const id of new Set([...Object.keys(ma), ...Object.keys(mb)])){
      const x = ma[id], y = mb[id];
      if(same(x, y)) continue;
      if(x === undefined){ const l = labelOf(y, key); push({ section:sec, entityId:id, entityLabel:pre + l, action:'add', changes:[], summary: tpl[0].replace('{l}', l) }); }
      else if(y === undefined){ const l = labelOf(x, key); push({ section:sec, entityId:id, entityLabel:pre + l, action:'delete', changes:[], summary: tpl[1].replace('{l}', l) }); }
      else{
        const ch = []; leafDiff(x, y, sec, [], ch);
        if(sec === 'employees'){ const nm = labelOf(y, sec); ch.forEach(c => { if(c.t && nm) c.t += ' للحارس ' + nm; }); }
        if(ch.length) push({ section:sec, entityId:id, entityLabel:pre + (labelOf(y, key) || labelOf(x, key)), action:'edit', changes:ch });
      }
    }
  };
  for(const sec of new Set([...Object.keys(before), ...Object.keys(after)])){
    const a = before[sec], b = after[sec];
    if(same(a, b)) continue;

    // أقسام: شهر → موظف → بيانات (الرواتب والحضور): كل موظف/شهر سجل مستقل
    if(sec === 'payrollRecords' || sec === 'attendance'){
      const A = isObj(a) ? a : {}, B = isObj(b) ? b : {};
      for(const ym of new Set([...Object.keys(A), ...Object.keys(B)])){
        const ra = isObj(A[ym]) ? A[ym] : {}, rb = isObj(B[ym]) ? B[ym] : {};
        for(const id of new Set([...Object.keys(ra), ...Object.keys(rb)])){
          if(same(ra[id], rb[id])) continue;
          const lbl = `${emp[id] || ('موظف ' + id)} — شهر ${ym}`;
          if(ra[id] === undefined) push({ section:sec, entityId:id, entityLabel:lbl, action:'add', changes:[] });
          else if(rb[id] === undefined) push({ section:sec, entityId:id, entityLabel:lbl, action:'delete', changes:[] });
          else{
            const ch = []; leafDiff(ra[id], rb[id], sec, [], ch);
            if(sec === 'payrollRecords' && !ch.length) ch.push({ f:'كشف الراتب', from:'', to:'تم تحديث/تثبيت الكشف' });
            if(ch.length) push({ section:sec, entityId:id, entityLabel:lbl, action:'edit', changes:ch });
          }
        }
      }
      continue;
    }

    // المخزون: مجموعة أقسام فرعية (موردين، وارد، منصرف...) كل سجل منها مستقل
    if(sec === 'inventory' && (a == null || isObj(a)) && (b == null || isObj(b))){
      const A = a || {}, B = b || {};
      for(const sub of new Set([...Object.keys(A), ...Object.keys(B)])){
        if(same(A[sub], B[sub])) continue;
        const la = A[sub] == null ? [] : A[sub], lb = B[sub] == null ? [] : B[sub];
        const sa = mapById(la), sb = mapById(lb);
        if(sa && sb) diffList(sec, sa, sb, sec + '.' + sub, INV_SUB[sub]);
        else{
          const ch = []; leafDiff(A[sub], B[sub], sec, [sub], ch);
          push({ section:sec, entityId:'', entityLabel:INV_SUB[sub] || sub, action:'edit', changes: ch.length ? ch : [{ f:INV_SUB[sub] || sub, from:'', to:'تم التعديل', t:`تم تعديل ${INV_SUB[sub] || sub}` }] });
        }
      }
      continue;
    }
    const ma = mapById(Array.isArray(a) || a == null ? (a || []) : null), mb = mapById(Array.isArray(b) || b == null ? (b || []) : null);
    if(ma && mb){ diffList(sec, ma, mb, sec, ''); continue; }
    // أقسام أخرى (إعدادات/مخزون/أرباح...): تفاصيل الفروق على مستوى المفاتيح
    const ch = []; leafDiff(a, b, sec, [], ch);
    push({ section:sec, entityId:'', entityLabel:'', action:'edit', changes: ch.length ? ch : [{ f:'بيانات القسم', from:'', to:'تم التعديل' }] });
  }
  if(overflow) entries.push({ section:'_summary', entityId:'', entityLabel:'', action:'edit', changes:[{ f:'تغييرات إضافية لم تُفصَّل', from:'', to:String(overflow) + ' سجل' }] });
  return entries;
}
export { clone };
