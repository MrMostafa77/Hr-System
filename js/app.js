(async function(){
  "use strict";
  const STORAGE_KEY = 'hr_employees_v1';
  const THEME_KEY = 'hr_theme_v1';
  const ATT_KEY = 'hr_attendance_v1';
  const PEN_KEY = 'hr_penalties_v1';
  let relPayScope='';   // نطاق مشروع مؤقت لعرض مسير بديل الراحات حسب المشروع المختار فقط (للعرض والطباعة)
  const COV_KEY = 'hr_coverage_v1';
  const SET_KEY = 'hr_settings_v1';
  const REG_KEY = 'hr_regions_v1';
  const PROJECT_KEY = 'hr_projects_v1';
  const DEPT_KEY = 'hr_departments_v1';
  const CONTRACT_KEY = 'hr_contracts_v1';
  const COMMENCEMENT_KEY = 'hr_commencements_v1';
  const PROJECT_ACCOUNT_KEY = 'hr_project_accounts_v1';
  const PAYROLL_KEY = 'hr_payroll_v1';
  const INVOICE_KEY = 'hr_invoices_v1';
  const INV_KEY = 'hr_inventory_v1';
  const PNL_KEY = 'hr_pnl_v1';
  const ARPAY_KEY = 'hr_arpay_v1';
  const SETTLE_KEY = 'hr_settlements_v1';
  const REQ_KEY = 'hr_emp_requests_v1';
  const SCH_KEY = 'hr_schedules_v1';
  const ATT_CODES = ['','ح','-','غ','ش','ج','راحة','ط','ض','س','جمع','عيد','ق','إجازة','مرضية'];   // (-) = لم يحضر: لا حضور ولا غياب، يُخصم يومه من الراتب بدون جزاء
  let paySelMode=false; const paySelected=new Set();   // وضع اختيار موظفين لترحيل كشف البنك
  // hold = الراتب الإجمالي لا يدخل إجمالي المسير ولا يُرحَّل على كشف البنك حتى تُلغى الحالة
  // code = رمز الحضور الذي تفرضه الحالة على أيام الفترة (فارغ = الحضور يبقى طبيعيًا)
  // cap  = لا يُحسب الموظف من سعة المشروع طوال الفترة
  const EMP_STATUS_LIST=[
    {k:'stop',label:'إيقاف عن العمل',hold:true,code:'-',cap:true,single:true,force:true,dateLabel:'تاريخ الإيقاف',desc:'تاريخ واحد: قبل التاريخ يُحسب حضوره وراتبه عادي، ومن التاريخ لا حضور ولا راتب (يظهر «-»). لا يظهر في الشهور التالية (حضور/مسير)، ولا يُحسب من سعة المشروع، ولا يُرحَّل راتب شهر الإيقاف للبنك إلا بعد إلغاء الإيقاف.'},
    {k:'annual',label:'إجازة سنوية',hold:false,code:'إجازة',force:true,desc:'من تاريخ إلى تاريخ: لا حضور ولا راتب عن أيامها، ويُكتب «إجازة» في الحضور والانصراف.'},
    {k:'sick',label:'إجازة مرضية',hold:false,code:'مرضية',desc:'يُحتسب الحضور والراتب كاملًا في المسير، ويُكتب «مرضية» في الحضور والانصراف.'},
    {k:'mgmt',label:'إيقاف الإدارة',hold:true,code:'-',desc:'من التاريخ لا حضور تلقائي، ويُحتسب الراتب حسب المسجل في الحضور فقط، ولا يُرحَّل إلا بعد عمل مخالصة.'},
    {k:'resign',label:'استقالة',hold:false,code:'-',cap:true,single:true,force:true,dateLabel:'تاريخ الاستقالة',desc:'تاريخ واحد: قبل التاريخ حضوره وراتبه عادي، ومن التاريخ لا حضور ولا راتب (يظهر «-»). لا يظهر في الشهور التالية (حضور/مسير)، ولا يُحسب من سعة المشروع.'},
    {k:'absent',label:'تغيب عن العمل',hold:true,code:'-',force:true,cap:true,single:true,dateLabel:'تاريخ التغيب',desc:'من التاريخ يتوقف الحضور والراتب (يظهر «-») ولا يُرحَّل الراتب.'}
    ,{k:'settle',label:'مخالصة',hold:false,code:'-',cap:true,single:true,force:true,dateLabel:'تاريخ المخالصة (آخر يوم عمل)',desc:'تاريخ واحد = آخر يوم عمل: يوم المخالصة نفسه يُحسب له حضور وراتب، ومن اليوم التالي يتوقف كل شيء للحارس (لا حضور ولا راتب، يظهر «-»)، ولا يظهر في سجلات الشهور التالية (حضور/مسير)، ولا يُحسب من سعة المشروع. ينزل له راتبه المستحق وحضوره لشهر المخالصة فقط.'}
  ];
  const EMP_STATUS_PRIORITY=['settle','resign','stop','mgmt','absent','annual','sick'];
  let employees = [];
  let attendance = {};   // { "YYYY-MM": { empId: { day: code } } }
  let penalties = [];    // [{id, empId, date, type, days, notes}]
  let covIdxCache=null, covIdxSrc=null, covIdxLen=-1;   // فهرس التغطيات (حارس+تاريخ → ط / حالة الغائب) لقراءة الحضور مباشرة من سجل التغطية
  let coverage = [];     // [{id, guardId, guardName, shift, location, date, absent, status, amount, holder, iban, bank, paystatus, paydate, notes}]
  let settings = {company:'', cr:'', manager:'', managerphone:''};
  let regions = [];
  let projects = [];
  let departments = [];
  let contracts = [];
  let commencements = [];
  let projectAccounts = [];
  let payrollRecords = {};
  let invoices = [];
  let inventory = {};
  let settlements = [];   // المخالصات المحفوظة للموظفين
  let schedules = {};   // جداول الحضور الأسبوعية لكل موقع: {موقع:{shifts,names,min,base,weeks}}
  let empRequests = [];   // طلبات الموظفين المحفوظة (سلفة / إجازة / استئذان / نقل)
  let arPay = {};   // أعمار المديونيات: دفعات العملاء المسدّدة يدويًا {عميل:[{id,date,amount,note}]}
  let pnl = {};   // تقرير الأرباح والخسائر: إدخالات يدوية {شهر:{مشروع:{rev,ops}}}
  let currentView = 'dashboard';
  window.getCurrentView = () => currentView;
  // ===== جسر كشوف الواتساب (قراءة فقط): بيانات مسير/حضور/إجراءات موظف في شهر، لشاشة js/statements.js =====
  window.HRStmtBridge = {
    company(){ return String((settings&&settings.company)||'').trim(); },
    monthLabel(ym){ return monthLabel(ym); },
    // الأشهر التي فيها موظف واحد على الأقل تم صرف راتبه
    months(){ return Object.keys(payrollRecords||{}).filter(ym=>/^\d{4}-\d{2}$/.test(ym) && Object.keys(payrollRecords[ym]||{}).some(id=>payIsPaid(ym,id))).sort().reverse(); },
    // الموظفون الذين تم صرف راتبهم في الشهر
    people(ym){
      const cols=monthCols(ym);
      return (employees||[]).filter(e=>payIsPaid(ym,e.id)).map(e=>{
        let net=0; try{ net=Number(payrollStatementForCols(e,cols).net)||0; }catch(_){}
        return {id:String(e.id),name:e.fullname||'',empcode:e.empcode||'',phone:String(e.phone||''),project:e.project||'',dept:e.dept||'',region:e.region||'',job:e.jobtitle||'',net};
      });
    },
    // محتوى الكشف الذي يظهر للموظف (بدون أي حقل داخلي أو ملاحظات إدارية). Firestore لا يقبل مصفوفات متداخلة، فكل عنصر كائن.
    build(id,ym){
      const e=(employees||[]).find(x=>String(x.id)===String(id)); if(!e) return null;
      const cols=monthCols(ym), p=payrollStatementForCols(e,cols), a=p.adjustment||payrollAdjustmentFor(ym,e.id)||{};
      const rec=(payrollRecords&&payrollRecords[ym]&&payrollRecords[ym][e.id])||{};
      const n=v=>Math.round((Number(v)||0)*100)/100;
      const row=(l,v)=>({l,v:n(v)});
      const other=(Number(p.uniform)||0)+(Number(a.newspaper)||0)+(Number(a.other)||0);
      const earn=[row('الأساسي',p.basic),row('بدل السكن',p.housing),row('بدل المواصلات',p.transport),row('بدلات أخرى',p.otherAllow),row('إضافي',p.overtime),row('تطبيق',p.appAdd),row('تغطيات',p.covAdd),row('مكافآت',a.bonus)];
      const ded=[row('خصم عدم المباشرة / عدم الدوام',p.nonWorkDed),row('التأمينات',p.gosi),row('خصم الغياب',p.absence),row('الجزاءات',p.penalty),row('الانسحاب',p.withdrawal),row('السلف',a.advance),row('خصومات أخرى',other)];
      const codes=cols.map(c=>attLabel(e.id,c.iso,attCodeAt(ym,e.id,c.d)||''));
      const counts={}, legend={}; codes.forEach(c=>{ if(c){ counts[c]=(counts[c]||0)+1; legend[c]=ATT_CODE_LABELS[c]||(c==='دعم'?'دعم إضافي':c); } });
      const first=new Date(Number(ym.slice(0,4)),Number(ym.slice(5,7))-1,1).getDay();
      const acts=(penalties||[]).filter(x=>String(x.empId)===String(e.id)&&String(x.date||'').slice(0,7)===ym)
        .sort((x,y)=>String(x.date||'').localeCompare(String(y.date||'')))
        .map(x=>({date:String(x.date||'').slice(0,10),kind:penCodeText(x),type:String(x.type||''),days:(x.days==null||x.days==='')?'':String(x.days),notes:String(x.notes||'')}));
      return {v:1,ym,empId:String(e.id),name:e.fullname||'',empcode:String(e.empcode||''),job:e.jobtitle||'',project:e.project||'',
        company:String((settings&&settings.company)||'').trim(),monthLabel:monthLabel(ym),paidAt:String((rec.bank&&rec.bank.paidAt)||''),
        earn,earned:n(p.totalEarned),ded,deduction:n(p.deduction),net:n(p.net),day:n(p.day),
        workDays:Number(p.workDays)||0,absenceDays:Number(p.absenceDays)||0,nonWorkDays:Number(p.nonWorkDays)||0,
        att:{first,codes,counts,legend},acts};
    }
  };
  let currentProfileId = null;
  let pendingDeleteId = null;
  let currentDocType = 'iban';
  let currentContractId = null;
  let newContractMode = false;
  let pendingEmployeeFiles = {};
  const EMPLOYEE_FILE_TYPES = [
    {key:'contractCopy', label:'تحميل نسخة العقد'},
    {key:'idCopy', label:'تحميل صورة الهوية'},
    {key:'nationalAddress', label:'تحميل العنوان الوطني'},
    {key:'cv', label:'تحميل الـ CV'},
    {key:'commencement', label:'تحميل مباشرة العمل'},
    {key:'delegationMemo', label:'تحميل مذكرة التفويض'},
    {key:'criminalRecord', label:'تحميل صحيفة السوابق'},
    {key:'bankIban', label:'تحميل الايبان البنكي'},
    {key:'guaranteeCertificate', label:'شهادة كفالة حضورية'}
  ];

  function readLocal(key, fallback){
    try{
      const raw=localStorage.getItem(key);
      return raw===null ? fallback : JSON.parse(raw);
    }catch(e){ return fallback; }
  }
  function writeLocal(key,value){
    try{ localStorage.setItem(key, JSON.stringify(value)); }catch(e){}
  }
  function localState(){
    let projects = readLocal(PROJECT_KEY, []);
    if(!projects.length){
      try{
        const oldClients = readLocal('hr_clients_v1', []);
        oldClients.forEach(c=>(c.projects||[]).forEach(p=>projects.push({
          id:'p'+Date.now()+Math.random().toString(36).slice(2,7),
          name:p.name||'',region:p.region||'',basic:p.basic||0,housing:p.housing||0,
          transport:p.transport||0,other:p.other||0,guards:Number(p.guards)||0,
          supervisors:Number(p.supervisors)||0,managers:Number(p.managers)||0,
          patrols:Number(p.patrols)||0,includeBreaks:!!p.includeBreaks,notes:p.notes||''
        })));
      }catch(e){}
    }
    return {
      employees: readLocal(STORAGE_KEY, window.INITIAL_DATA?.employees ? structuredClone(window.INITIAL_DATA.employees) : []),
      attendance: readLocal(ATT_KEY, {}),
      penalties: readLocal(PEN_KEY, []),
      coverage: readLocal(COV_KEY, []),
      settings: readLocal(SET_KEY, window.INITIAL_DATA?.settings ? {...window.INITIAL_DATA.settings} : {company:'',cr:'',manager:'',managerphone:''}),
      regions: readLocal(REG_KEY, window.INITIAL_DATA?.regions ? structuredClone(window.INITIAL_DATA.regions) : []),
      projects,
      departments: readLocal(DEPT_KEY, []),
      contracts: readLocal(CONTRACT_KEY, []),
      commencements: readLocal(COMMENCEMENT_KEY, []),
      projectAccounts: readLocal(PROJECT_ACCOUNT_KEY, []), payrollRecords: readLocal(PAYROLL_KEY, {}),
      invoices: readLocal(INVOICE_KEY, []),
      inventory: readLocal(INV_KEY, {}),
      pnl: readLocal(PNL_KEY, {}),
      arPay: readLocal(ARPAY_KEY, {}),
      settlements: readLocal(SETTLE_KEY, []),
      empRequests: readLocal(REQ_KEY, []),
      schedules: readLocal(SCH_KEY, {})
    };
  }
  function applyState(state){
    employees = Array.isArray(state?.employees) ? state.employees : [];
    attendance = state?.attendance && typeof state.attendance==='object' ? state.attendance : {};
    penalties = Array.isArray(state?.penalties) ? state.penalties : [];
    coverage = Array.isArray(state?.coverage) ? state.coverage : [];
    settings = state?.settings && typeof state.settings==='object' ? state.settings : {company:'',cr:'',manager:'',managerphone:''};
    regions = Array.isArray(state?.regions) ? state.regions : [];
    projects = Array.isArray(state?.projects) ? state.projects : [];
    departments = Array.isArray(state?.departments) ? state.departments : [];
    contracts = Array.isArray(state?.contracts) ? state.contracts.filter((c,i,a)=>c && (c.id==null || a.findIndex(x=>x && x.id===c.id)===i)) : [];
    commencements = Array.isArray(state?.commencements) ? state.commencements : [];
    projectAccounts = Array.isArray(state?.projectAccounts) ? state.projectAccounts : [];
    payrollRecords = state?.payrollRecords && typeof state.payrollRecords==='object' ? state.payrollRecords : {};
    invoices = Array.isArray(state?.invoices) ? state.invoices : [];
    inventory = state?.inventory && typeof state.inventory==='object' && !Array.isArray(state.inventory) ? state.inventory : {};
    pnl = state?.pnl && typeof state.pnl==='object' && !Array.isArray(state.pnl) ? state.pnl : {};
    arPay = state?.arPay && typeof state.arPay==='object' && !Array.isArray(state.arPay) ? state.arPay : {};
    settlements = Array.isArray(state?.settlements) ? state.settlements : [];
    empRequests = Array.isArray(state?.empRequests) ? state.empRequests : [];
    schedules = state?.schedules && typeof state.schedules==='object' && !Array.isArray(state.schedules) ? state.schedules : {};
    syncEmployeeStartDates();
    normalizeEmployeeAccounts();
    contracts.forEach(c=>{ if(c && c.customHtml && c.contractCode) c.customHtml=fixContractHtmlNumber(c.customHtml,c.contractCode); });
    if(!departments.length && employees.length){
      const map={}; employees.forEach(e=>{const d=String(e.dept||'').trim(); if(!d)return; if(!map[d])map[d]={id:'d'+Math.random().toString(36).slice(2,9),name:d,jobs:[]}; const j=String(e.jobtitle||'').trim(); if(j&&!map[d].jobs.includes(j))map[d].jobs.push(j);}); departments=Object.values(map);
    }
  }
  // ===== تاريخ المباشرة: المصدر الوحيد هو سجل المباشرة، ويُنسخ تلقائياً لبيانات الموظف =====
  function pickLatestCommencement(list){
    return [...list].sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')) || String(b.startDate||'').localeCompare(String(a.startDate||'')))[0]||null;
  }
  // رقم العقد المحفوظ (contractCode) هو المرجع الوحيد: نصحّح الرقم الظاهر في نص العقد المحفوظ ليطابقه دائماً.
  // نص العقد المحفوظ يجب أن يخص نفس الموظف: نتحقق من رقم هويته (أو اسمه) داخل النص.
  function contractHtmlMatchesEmployee(html, e){
    if(!html || !e) return true;
    const txt=String(html).replace(/<[^>]*>/g,' ');
    const id=String(e.idnum||'').trim();
    if(id) return txt.includes(id);
    const nm=String(e.fullname||'').trim();
    return nm ? txt.includes(nm) : true;
  }
  function fixContractHtmlNumber(html, code){
    if(!html || !code) return html;
    try{
      const t=document.createElement('template'); t.innerHTML=html;
      t.content.querySelectorAll('.new-contract-number').forEach(n=>{ n.textContent='رقم العقد: '+code; });
      return t.innerHTML;
    }catch(_){ return html; }
  }
  // رقم الحساب داخل الآيبان السعودي مُبطَّن بأصفار من اليسار حتى 18 خانة؛ رقم الحساب الفعلي هو الباقي بعد حذف هذه الأصفار.
  function stripAcctZeros(a){ const t=String(a==null?'':a).trim(); return /^\d+$/.test(t) ? (t.replace(/^0+/,'')||'0') : t; }
  function normalizeEmployeeAccounts(){
    try{
      (employees||[]).forEach(e=>{
        if(!e) return;
        const fx=a=>(typeof a==='string'&&/^0\d+$/.test(a))?stripAcctZeros(a):a;
        e.accountno=fx(e.accountno);
        if(Array.isArray(e.ibans)) e.ibans.forEach(x=>{ if(x) x.accountno=fx(x.accountno); });
        if(Array.isArray(e.ibanHistory)) e.ibanHistory.forEach(x=>{ if(x) x.accountno=fx(x.accountno); });
      });
    }catch(_){}
  }
  function syncEmployeeStartDates(){
    try{
      (employees||[]).forEach(e=>{
        const c=commencementForEmployee(e.id);
        const d=String(c?.startDate||'').slice(0,10);
        if(d && e.startdate!==d) e.startdate=d;
      });
    }catch(_){}
  }
  function currentState(){
    return {employees,attendance,penalties,coverage,settings,regions,projects,departments,contracts,commencements,projectAccounts,payrollRecords,invoices,inventory,pnl,arPay,settlements,empRequests,schedules};
  }
  let cloudSaveTimer = null;
  let cloudApplying = false;
  // تتبّع حالة الحفظ السحابي: حتى لا يكتب snapshot قديم فوق تغييراتنا المحلية (سبب اختفاء العقد بعد حفظه).
  let cloudDirty = false, cloudSaving = 0, cloudSeq = 0, cloudLastSaveAt = 0;
  function localWritesPending(){ return cloudDirty || cloudSaving>0 || (Date.now()-cloudLastSaveAt)<2500; }
  let forceOperationalReset = false;
  function persistLocal(){
    writeLocal(STORAGE_KEY,employees); writeLocal(ATT_KEY,attendance);
    writeLocal(PEN_KEY,penalties); writeLocal(COV_KEY,coverage); writeLocal(SET_KEY,settings);
    writeLocal(REG_KEY,regions); writeLocal(PROJECT_KEY,projects); writeLocal(DEPT_KEY,departments); writeLocal(CONTRACT_KEY,contracts); writeLocal(COMMENCEMENT_KEY,commencements); writeLocal(PROJECT_ACCOUNT_KEY,projectAccounts); writeLocal(PAYROLL_KEY,payrollRecords); writeLocal(INVOICE_KEY,invoices); writeLocal(INV_KEY,inventory); writeLocal(PNL_KEY,pnl); writeLocal(ARPAY_KEY,arPay); writeLocal(SETTLE_KEY,settlements); writeLocal(REQ_KEY,empRequests); writeLocal(SCH_KEY,schedules);
  }
  /* ===== قفل الرواتب المصروفة: أي تعديل يمس شهرًا مصروفًا يُرفض ويُسترجع، مهما كان مصدره ===== */
  let paidBase=new Map();
  const paidCopy=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));
  function paidInputs(ym,id){
    const inM=d=>String(d||'').slice(0,7)===ym, e=(employees||[]).find(x=>String(x.id)===id);
    const rec=(payrollRecords?.[ym]||{})[id]||{};
    return {
      'الحضور والانصراف':Object.keys(attendance?.[ym]?.[id]||{}).length?paidCopy(attendance[ym][id]):undefined,
      'إجراءات الموظف':paidCopy((penalties||[]).filter(p=>String(p.empId)===id&&inM(p.date))),
      'التغطيات':paidCopy((coverage||[]).filter(c=>(String(c.guardId||'')===id||String(c.absentId||'')===id)&&inM(c.date))),
      'تعديلات المسير':paidCopy(['bonus','uniform','newspaper','advance','other'].map(k=>Number(rec[k])||0)),
      'صرف المخزون':invPayrollDeduction(id,ym),
      'حالة الموظف أو تاريخ المباشرة':e?{
        start:(st=>!st?'':(st<ym+'-01'?'before':(st>ym+'-31'?'after':st)))(attStartDateFor(id)||''),
        periods:paidCopy(empStatusPeriods(e).filter(p=>(!p.from||p.from<=ym+'-31')&&(!p.to||p.to>=ym+'-01')).map(p=>({k:p.k,from:p.from||'',to:p.to&&p.to<=ym+'-31'?p.to:''})))
      }:null
    };
  }
  function paidBaseline(){
    const m=new Map();
    Object.keys(payrollRecords||{}).forEach(ym=>{ if(!/^\d{4}-\d{2}$/.test(ym)) return;
      Object.keys(payrollRecords[ym]||{}).forEach(id=>{ if(!payIsPaid(ym,id)) return; const e=(employees||[]).find(x=>String(x.id)===id);
        m.set(ym+'|'+id,{inputs:paidInputs(ym,id),rec:paidCopy(payrollRecords[ym][id]),emp:paidCopy(e),comm:paidCopy((commencements||[]).filter(c=>String(c.empId)===id))}); }); });
    paidBase=m;
  }
  function paidRestore(ym,id,before,part){
    const inM=d=>String(d||'').slice(0,7)===ym, old=before.inputs[part];
    if(part==='الحضور والانصراف'){ attendance[ym]=attendance[ym]||{}; if(old===undefined) delete attendance[ym][id]; else attendance[ym][id]=paidCopy(old); }
    else if(part==='إجراءات الموظف') penalties=penalties.filter(p=>!(String(p.empId)===id&&inM(p.date))).concat(paidCopy(old));
    else if(part==='التغطيات') coverage=coverage.filter(c=>!((String(c.guardId||'')===id||String(c.absentId||'')===id)&&inM(c.date))).concat(paidCopy(old));
    else if(part==='تعديلات المسير') payrollRecords[ym][id]=paidCopy(before.rec);
    else if(part==='حالة الموظف أو تاريخ المباشرة'&&before.emp){
      const e=employees.find(x=>String(x.id)===id);
      if(!e) employees.push(paidCopy(before.emp)); else ['startdate','statuses','statusPeriods'].forEach(k=>{ e[k]=paidCopy(before.emp[k]); });
      commencements=commencements.filter(c=>String(c.empId)!==id).concat(paidCopy(before.comm));
    }
  }
  function paidGuard(){
    const bad=[];
    paidBase.forEach((before,key)=>{
      const [ym,id]=key.split('|');
      if(!payIsPaid(ym,id)){ // إلغاء الصرف مسموح فقط عبر زر «إلغاء الصرف» (يُسجَّل في سجل البنك)
        const log=(payrollRecords?.[ym]?.[id]?.bank?.log)||[]; if(log.length && log[log.length-1].t==='unpay') return;
        payrollRecords[ym]=payrollRecords[ym]||{}; payrollRecords[ym][id]=paidCopy(before.rec); bad.push({ym,id,part:'سجل الصرف'}); return; }
      const now=paidInputs(ym,id);
      Object.keys(before.inputs).forEach(part=>{
        if(JSON.stringify(now[part])===JSON.stringify(before.inputs[part])) return;
        paidRestore(ym,id,before,part); bad.push({ym,id,part});
      });
    });
    if(!bad.length) return false;
    const lines=bad.map(b=>`• ${paidBase.get(b.ym+'|'+b.id).rec.bank.name||b.id} — ${monthLabel(b.ym)}: محاولة تعديل ${b.part}`);
    alert('تم رفض التعديل: الراتب مصروف.\n'+[...new Set(lines)].join('\n')+'\n\nلازم «إلغاء الصرف» من كشف البنك أولًا ثم عدّل.');
    setTimeout(()=>{ try{ renderAttendanceAndPenalties?.(); renderReports(); renderCoverage(); }catch(_){} },0);
    return true;
  }
  // تغطيات «في الرواتب» المحسوبة تلقائيًا بالقسمة القديمة على 30 تُعاد على أيام الشهر (للشهور غير المصروفة فقط)
  function covFixDivisor(){
    (coverage||[]).forEach(c=>{
      const sal=Number(c.projectGuardSalary)||0, ym=String(c.date||'').slice(0,7);
      if(c.amountManual!==false || c.kind==='support' || c.paystatus!=='payroll' || !sal || !/^\d{4}-\d{2}$/.test(ym) || payIsPaid(ym,c.guardId)) return;
      if(Math.abs((Number(c.amount)||0)-r2(sal/30))<0.011) c.amount=r2(sal/daysInMonth(ym));
    });
  }
  function persistCloud(message='تم حفظ التغييرات بنجاح'){
    if(!cloudApplying){ if(paidGuard()) message=''; paidBaseline(); }
    persistLocal();
    if(message) showToast(message);
    if(!window.FB?.saveState || cloudApplying) return;
    clearTimeout(cloudSaveTimer);
    const seq=++cloudSeq; cloudDirty=true;
    cloudSaveTimer=setTimeout(()=>{
      cloudSaving++;
      window.FB.saveState(currentState()).catch(err=>{
        console.error('Firestore save failed:',err);
        showToast('تم الحفظ محليًا، وتعذر مزامنة التغييرات مع قاعدة البيانات');
      }).finally(()=>{ cloudSaving--; if(seq===cloudSeq) cloudDirty=false; cloudLastSaveAt=Date.now(); });
    },120);
  }
  // حفظ سحابي فوري يُنتظر نجاحه فعلاً (يُستخدم عند حفظ العقد) بدل إظهار «تم الحفظ» قبل انتهاء الكتابة.
  async function saveCloudNow(){
    paidGuard(); paidBaseline();
    persistLocal();
    if(!window.FB?.saveState) return;
    clearTimeout(cloudSaveTimer);
    const seq=++cloudSeq; cloudDirty=true; cloudSaving++;
    try{ await withTimeout(window.FB.saveState(currentState()),20000,'saveState'); }
    finally{ cloudSaving--; if(seq===cloudSeq) cloudDirty=false; cloudLastSaveAt=Date.now(); }
  }
  function loadEmployees(){
    const state=localState();
    applyState({...state, employees: state.employees || []});
  }
  function saveEmployees(){ persistCloud(); try{renderProjectCapacity(); renderProjects();}catch(e){} }
  function loadAux(){
    const state=localState();
    attendance=state.attendance; penalties=state.penalties; coverage=state.coverage;
    settings=state.settings; regions=state.regions; projects=state.projects; departments=state.departments||[]; contracts=state.contracts||[]; commencements=state.commencements||[]; projectAccounts=state.projectAccounts||[]; payrollRecords=state.payrollRecords||{}; invoices=state.invoices||[]; inventory=state.inventory||{}; pnl=state.pnl||{}; arPay=state.arPay||{}; settlements=Array.isArray(state.settlements)?state.settlements:[]; empRequests=Array.isArray(state.empRequests)?state.empRequests:[]; schedules=state.schedules&&typeof state.schedules==='object'&&!Array.isArray(state.schedules)?state.schedules:{};
    syncEmployeeStartDates();
    normalizeEmployeeAccounts();
    contracts.forEach(c=>{ if(c && c.customHtml && c.contractCode) c.customHtml=fixContractHtmlNumber(c.customHtml,c.contractCode); });
    if(!departments.length && employees.length){ const map={}; employees.forEach(e=>{const d=String(e.dept||'').trim(); if(!d)return; if(!map[d])map[d]={id:'d'+Math.random().toString(36).slice(2,9),name:d,jobs:[]}; const j=String(e.jobtitle||'').trim(); if(j&&!map[d].jobs.includes(j))map[d].jobs.push(j);}); departments=Object.values(map); }
    persistLocal();
  }
  function saveAttendance(){ persistCloud(); }
  function savePenalties(){ persistCloud(); }
  function saveCoverage(){ covIdxCache=null; persistCloud(); }
  function saveSettings(){ persistCloud(); }
  function saveRegions(){ persistCloud(); }
  function saveProjects(){ persistCloud(); }
  function saveDepartments(){ persistCloud(); }
  function saveContracts(){ persistCloud(); }
  function saveCommencements(){ persistCloud(); }
  function saveProjectAccounts(){ persistCloud(); }
  

  function fmt(n){ n = Number(n)||0; return n.toLocaleString('ar-SA', {maximumFractionDigits:2}); }
  function daysUntil(dateStr){
    if(!dateStr) return null;
    const d = new Date(dateStr+'T00:00:00');
    if(isNaN(d)) return null;
    const now = new Date(); now.setHours(0,0,0,0);
    return Math.round((d-now)/86400000);
  }
  function initials(name){
    const parts = (name||'').trim().split(/\s+/);
    return (parts[0]?.[0]||'') + (parts[1]?.[0]||'');
  }
  function netSalary(e){
    return (Number(e.basicsalary)||0)+(Number(e.housing)||0)+(Number(e.transport)||0)+(Number(e.otherallow)||0)-(Number(e.otherded)||0);
  }
  function showToast(msg){
    const t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(showToast._h);
    showToast._h = setTimeout(()=>t.classList.remove('show'), 2200);
  }

  /* ===== regions / projects ===== */
  function renderRegions(){
    const el=document.getElementById('regionsList');
    el.innerHTML=regions.map((r,i)=>`<div class="master-item"><div><b>${escapeHtml(r.name||r)}</b>${r.notes?`<small>${escapeHtml(r.notes)}</small>`:''}</div><div><button class="btn btn-sm" data-region-edit="${i}">تعديل</button> <button class="btn btn-sm btn-danger" data-region-del="${i}">حذف</button></div></div>`).join('');
    el.querySelectorAll('[data-region-edit]').forEach(b=>b.onclick=()=>{const r=regions[Number(b.dataset.regionEdit)];document.getElementById('regionName').value=r.name||r;document.getElementById('regionNotes').value=r.notes||'';document.getElementById('regionForm').dataset.edit=String(b.dataset.regionEdit);});
    el.querySelectorAll('[data-region-del]').forEach(b=>b.onclick=()=>{if(confirm('حذف المنطقة؟')){regions.splice(Number(b.dataset.regionDel),1);saveRegions();renderRegions();refreshRegionSelects();renderProjects();}});
  }
  const projectKinds={
    managers:'مدير مشروع', supervisors:'مشرفين امن', guards:'حارس امن', guardsFemale:'حارسات امن', patrols:'سيارات ( دوريات )', devices:'اجهزة اتصالات', uniforms:'بدل امن', extras:'اقماع وملحقات', adminEmployees:'موظفين اداريين', other:'اخرى'
  };
  const roleCapacityLabels={guards:'حراس الأمن',guardsFemale:'حارسات الأمن',supervisors:'المشرفين',managers:'مدراء المشاريع',patrols:'الدوريات'};
  function money(v){return `${fmt(Number(v)||0)} ريال`;}

  /* ===== التأمينات الاجتماعية (في تكاليف المشروع) ===== */
  const SI_GUARD_RATE=10.75, SI_COMPANY_RATE=12.75;   // نسبة حصة الحارس / حصة الشركة (%)
  const siRoles=['guards','guardsFemale','supervisors','managers'];
  const SI_MIN_SALARY=4000;
  function socialInsuranceComplianceIssues(costItems, enabled=true){
    if(!enabled) return [];
    const issues=[];
    siRoles.forEach(key=>{
      (costItems?.[key]||[]).forEach((r,i)=>{
        const qty=Number(r.quantity)||0;
        const unit=Number(r.unit)||0;
        if(qty>0 && unit>0 && unit<SI_MIN_SALARY) issues.push({key,index:i,name:projectKinds[key],qty,unit});
      });
    });
    return issues;
  }
  function socialInsuranceComplianceHtml(costItems, enabled=true){
    const issues=socialInsuranceComplianceIssues(costItems,enabled);
    if(!issues.length) return '';
    const names=[...new Set(issues.map(x=>x.name))].join('، ');
    return `<div class="pj-si-warning"><b>⚠ مخالفة محتملة للتأمينات الاجتماعية</b><div>يوجد ${escapeHtml(names)} بتكلفة للفرد أقل من ${money(SI_MIN_SALARY)}. الحد الأدنى للراتب المضاف عند تفعيل التأمينات الاجتماعية هو ${money(SI_MIN_SALARY)}.</div>${issues.map(x=>`<div class="pj-si-warning-row"><span>${escapeHtml(x.name)}${x.qty>1?` × ${fmt(x.qty)}`:''}</span><b>${money(x.unit)} للفرد</b></div>`).join('')}</div>`;
  }
  function renderSocialInsuranceCompliance(){
    const box=document.getElementById('projectSiComplianceAlert'); if(!box)return;
    const on=!!document.getElementById('projectSiToggle')?.checked;
    box.innerHTML=socialInsuranceComplianceHtml(getDetailData('cost'),on);
    box.hidden=!box.innerHTML;
  }
  function socialInsuranceCalc(){
    const data=getDetailData('cost'); const rows=[];
    siRoles.forEach(key=>(data[key]||[]).forEach(r=>rows.push({key,name:projectKinds[key],salary:Number(r.unit)||0,qty:Number(r.quantity)||0})));
    const sum=rate=>rows.reduce((a,r)=>a+r.salary*rate/100*r.qty,0);
    return {rows,guardTotal:sum(SI_GUARD_RATE),companyTotal:sum(SI_COMPANY_RATE)};
  }
  function renderSocialInsurance(){
    const box=document.getElementById('projectSocialInsurance'); if(!box)return;
    const on=!!document.getElementById('projectSiToggle')?.checked;
    box.hidden=!on;
    if(!on){box.innerHTML='';return;}
    const calc=socialInsuranceCalc();
    const build=(cls,title,rate,total)=>`<div class="project-si-box ${cls}">
        <div class="si-head"><h4>${title}</h4><span class="si-rate">${rate}%</span></div>
        ${calc.rows.length?calc.rows.map(r=>`<div class="si-row">
          <div class="si-role"><b>${r.name}</b><small>الأساسي + السكن: ${money(r.salary)} × ${fmt(r.qty)}</small></div>
          <div class="si-amt"><span>للفرد</span><b>${money(r.salary*rate/100)}</b></div>
          <div class="si-amt"><span>للعدد</span><b>${money(r.salary*rate/100*r.qty)}</b></div>
        </div>`).join(''):'<div class="si-empty">أضف حارس أمن وراتبه في التكاليف لحساب المبلغ.</div>'}
        <div class="si-total"><span>إجمالي ${title}</span><b>${money(total)}</b></div>
      </div>`;
    box.innerHTML=`<div class="project-si-title">التأمينات الاجتماعية <small>محسوبة على الأساسي + السكن</small></div>
      <div class="project-si-grid">${build('si-guard','حصة الحارس',SI_GUARD_RATE,calc.guardTotal)}${build('si-company','حصة الشركة',SI_COMPANY_RATE,calc.companyTotal)}</div>`;
  }
  const ampBoxes=a=>`<div class="pd-amt-boxes"><div class="project-calc-box"><span>للفرد</span><b class="${a}">0 ريال</b></div><div class="project-calc-box"><span>للعدد</span><b class="${a}-n">0 ريال</b></div></div>`;
  function detailCard(mode,key,title,data={}){
    const isRevenue=mode==='revenue';
    const isType=key==='devices'||key==='uniforms'||key==='other';
    const qty=Number(data.quantity||data.count||0)||0;
    const unit=Number(data.unit||data.price||data.salary||0)||0;
    const type=data.type||'';
    const num=(c,l,v,st='0.01')=>`<div class="field"><label>${l}</label><input type="number" class="${c}" min="0" step="${st}" value="${v}"></div>`;
    const typeField=isType?`<div class="field"><label>النوع / البيان</label><input class="pd-type" value="${escapeAttr(type)}" placeholder="اكتب النوع أو البيان"></div>`:'';
    if(isRevenue){
      const before=qty*unit, vat=before*(vatRate()/100), after=before+vat;
      return `<div class="project-detail-card" data-project-detail="revenue-${key}" data-key="${key}">
        <div class="project-detail-head"><h4>${title}</h4>${isType?`<button type="button" class="small-btn danger project-remove-detail">×</button>`:''}</div>
        <div class="field-grid project-detail-fields project-revenue-fields">
          ${typeField}${num('pd-qty','العدد',qty,'1')}${num('pd-unit','الإيراد / للفرد',unit)}
          <div class="project-calc-box"><span>الإجمالي قبل الضريبة</span><b class="pd-before">${money(before)}</b></div>
          <div class="project-calc-box"><span>الضريبة</span><b class="pd-vat">${money(vat)}</b></div>
          <div class="project-calc-box"><span>الإجمالي بعد الضريبة</span><b class="pd-after">${money(after)}</b></div>
        </div>
      </div>`;
    }
    return `<div class="project-detail-card" data-project-detail="cost-${key}" data-key="${key}">
      <div class="project-detail-head"><h4>${title}</h4>${isType?`<button type="button" class="small-btn danger project-remove-detail">×</button>`:''}</div>
      <div class="field-grid project-detail-fields project-cost-fields">
        ${typeField}${num('pd-qty','العدد',qty,'1')}${num('pd-unit','التكلفة / للفرد',unit)}
        <div class="project-calc-box"><span>الإجمالي</span><b class="pd-total">${money(qty*unit)}</b></div>
      </div>
    </div>`;
  }
  function refreshSalaryCard(card){ return; }
  function getDetailData(mode){
    const out={};
    document.querySelectorAll(`#project${mode==='revenue'?'Revenue':'Cost'}Details .project-detail-card`).forEach(card=>{
      const key=card.dataset.key; if(!out[key])out[key]=[];
      out[key].push({type:card.querySelector('.pd-type')?.value||'',quantity:Number(card.querySelector('.pd-qty')?.value)||0,unit:Number(card.querySelector('.pd-unit')?.value)||0});
    });
    return out;
  }
  function renderDynamicDetails(mode,data={}){
    const container=document.getElementById(mode==='revenue'?'projectRevenueDetails':'projectCostDetails'); if(!container)return;
    const toggles=[...document.querySelectorAll(`[data-project-${mode}-toggle]`)].filter(x=>x.checked).map(x=>x.dataset[`project${mode[0].toUpperCase()+mode.slice(1)}Toggle`]);
    const out=[];
    toggles.forEach(key=>{
      let rows=data[key];
      if(!Array.isArray(rows)||!rows.length) rows=[{}];
      rows.forEach((row,i)=>{
        const title=(key==='devices'||key==='uniforms') ? `${projectKinds[key]} — نوع ${i+1}` : projectKinds[key];
        out.push(detailCard(mode,key,title,row));
      });
      if(key==='devices'||key==='uniforms'||key==='other') out.push(`<button type="button" class="small-btn add-type project-add-detail" data-add-detail="${mode}-${key}">+ إضافة نوع ${projectKinds[key]}</button>`);
    });
    container.innerHTML=out.join('');
    bindProjectDetailInputs();
  }
  function bindProjectDetailInputs(){
    document.querySelectorAll('#projectRevenueDetails .project-detail-card,#projectCostDetails .project-detail-card').forEach(card=>{
      const recalc=()=>{
        const q=Number(card.querySelector('.pd-qty')?.value)||0,u=Number(card.querySelector('.pd-unit')?.value)||0;
        const before=q*u, vat=before*(vatRate()/100);
        if(card.querySelector('.pd-total')) card.querySelector('.pd-total').textContent=money(before);
        if(card.querySelector('.pd-before')) card.querySelector('.pd-before').textContent=money(before);
        if(card.querySelector('.pd-vat')) card.querySelector('.pd-vat').textContent=money(vat);
        if(card.querySelector('.pd-after')) card.querySelector('.pd-after').textContent=money(before+vat);
        updateProjectTotals();
      };
      card.querySelectorAll('input').forEach(i=>i.addEventListener('input',recalc));
      card.querySelector('.project-remove-detail')?.addEventListener('click',()=>{card.remove();updateProjectTotals();});
    });
    document.querySelectorAll('.project-add-detail').forEach(btn=>btn.onclick=()=>{
      const [mode,key]=btn.dataset.addDetail.split('-');
      const box=document.getElementById(mode==='revenue'?'projectRevenueDetails':'projectCostDetails');
      const title=projectKinds[key]+' — نوع '+(box.querySelectorAll(`.project-detail-card[data-key="${key}"]`).length+1);
      btn.insertAdjacentHTML('beforebegin',detailCard(mode,key,title,{})); bindProjectDetailInputs();
    });
  }
  function selectedKeys(mode){return [...document.querySelectorAll(`[data-project-${mode}-toggle]:checked`)].map(x=>x.dataset[`project${mode[0].toUpperCase()+mode.slice(1)}Toggle`]);}
  /* ===== لائحة الجزاءات والخصومات الخاصة بالمشروع ===== */
  const DEFAULT_PROJECT_PENALTIES = [
    {name:'يوم الغياب بدون عذر', days:2, fixed:false, amount:0, custom:false},
    {name:'يوم غياب بعذر', days:1, fixed:false, amount:0, custom:false},
    {name:'الانسحاب من الموقع', days:3, fixed:false, amount:0, custom:false},
    {name:'مخالفة الزي الرسمي', days:1, fixed:false, amount:0, custom:false},
    {name:'النوم في الموقع', days:1, fixed:false, amount:0, custom:false},
    {name:'مخالفة اوامر المدير المباشر', days:1, fixed:false, amount:0, custom:false},
    {name:'مخالفة شرب السجائر', days:1, fixed:false, amount:0, custom:false}
  ];
  function projectPenaltyDefaults(){ return DEFAULT_PROJECT_PENALTIES.map(x=>({...x})); }
  function projectPenaltyRow(item={}, index=0, editing=false){
    const fixed=!!item.fixed, days=Math.min(10,Math.max(0,Number(item.days)||0)), pct=Math.max(0,Number(item.pct)||0);
    const options=Array.from({length:21},(_,i)=>`<option value="${i/2}" ${days===i/2?'selected':''}>${i/2}</option>`).join('');
    return `<tr class="project-penalty-row" data-index="${index}" data-custom="${item.custom?'1':'0'}" data-editing="${editing?'1':'0'}">
      <td><input class="pp-name" value="${escapeAttr(item.name||'')}" readonly></td>
      <td><select class="pp-days">${options}</select></td>
      <td><input class="pp-pct" type="number" min="0" max="500" step="5" placeholder="0" title="نسبة إضافية من قيمة اليوم (مثال: 50 = نصف يوم إضافي)" value="${!fixed&&pct?escapeAttr(pct):''}"></td>
      <td class="pp-fixed-cell"><input type="checkbox" class="pp-fixed" title="مبلغ مقطوع" ${fixed?'checked':''}></td>
      <td><input class="pp-amount" type="number" min="0" step="0.01" placeholder="المبلغ" value="${fixed?escapeAttr(item.amount||''):''}"></td>
      <td class="pp-actions-cell"><div class="pp-actions"><button type="button" class="small-btn pp-edit">تعديل</button><button type="button" class="small-btn pp-save">حفظ</button>${item.custom?'<button type="button" class="small-btn danger pp-remove" title="حذف">×</button>':''}</div></td>
    </tr>`;
  }
  // يطبّق حالة القفل/التعديل على الصف (الحقول تُفتح فقط بعد الضغط على «تعديل»)
  function applyPenaltyRowState(row){
    const editing=row.dataset.editing==='1', custom=row.dataset.custom==='1';
    const fixed=!!row.querySelector('.pp-fixed')?.checked;
    const set=(sel,dis)=>{const el=row.querySelector(sel); if(el) el.disabled=dis;};
    const nm=row.querySelector('.pp-name'); if(nm) nm.readOnly=!(editing&&custom);
    set('.pp-days',!editing||fixed); set('.pp-pct',!editing||fixed);
    set('.pp-fixed',!editing); set('.pp-amount',!editing||!fixed);
    set('.pp-edit',editing); set('.pp-save',!editing);
    row.classList.toggle('is-editing',editing);
  }
  function renderProjectPenalties(items){
    const body=document.getElementById('projectPenaltiesBody'); if(!body)return;
    const list=Array.isArray(items)&&items.length?items:projectPenaltyDefaults();
    body.innerHTML=list.map((x,i)=>projectPenaltyRow(x,i,false)).join('');
    body.querySelectorAll('.project-penalty-row').forEach(applyPenaltyRowState);
  }
  function getProjectPenalties(){
    return [...document.querySelectorAll('#projectPenaltiesBody .project-penalty-row')].map(row=>({
      name:row.querySelector('.pp-name')?.value.trim()||'مخالفة أخرى',
      days:Math.min(10,Math.max(0,Number(row.querySelector('.pp-days')?.value)||0)),
      pct:Math.min(500,Math.max(0,Number(row.querySelector('.pp-pct')?.value)||0)),
      fixed:!!row.querySelector('.pp-fixed')?.checked,
      amount:Number(row.querySelector('.pp-amount')?.value)||0,
      custom:row.dataset.custom==='1'
    })).filter(x=>x.name);
  }
  function bindProjectPenalties(){
    const body=document.getElementById('projectPenaltiesBody'); if(!body)return;
    body.onchange=e=>{
      const row=e.target.closest('.project-penalty-row'); if(!row)return;
      if(e.target.classList.contains('pp-fixed')){
        const fixed=e.target.checked;
        const pctEl=row.querySelector('.pp-pct'), amount=row.querySelector('.pp-amount');
        if(fixed && pctEl) pctEl.value='';
        if(!fixed && amount) amount.value='';
        applyPenaltyRowState(row);
      }
    };
    body.onclick=e=>{
      const row=e.target.closest('.project-penalty-row'); if(!row)return;
      if(e.target.closest('.pp-remove')){ row.remove(); return; }
      if(e.target.closest('.pp-edit')){ row.dataset.editing='1'; applyPenaltyRowState(row); return; }
      if(e.target.closest('.pp-save')){
        row.dataset.editing='0'; applyPenaltyRowState(row);
        // مشروع محفوظ سابقًا: تُحفظ اللائحة مباشرة، وإلا تُحفظ مع زر حفظ المشروع
        const pid=document.getElementById('projectId')?.value, p=pid&&projects.find(x=>x.id===pid);
        if(p){ p.penaltiesPolicy=getProjectPenalties(); saveProjects(); showToast('تم حفظ المخالفة'); }
        else showToast('تم تثبيت المخالفة — تُحفظ اللائحة مع حفظ المشروع');
      }
    };
    document.getElementById('addProjectPenaltyBtn')?.addEventListener('click',()=>{
      const index=body.querySelectorAll('.project-penalty-row').length;
      body.insertAdjacentHTML('beforeend',projectPenaltyRow({name:'مخالفة أخرى',days:1,pct:0,fixed:false,amount:0,custom:true},index,true));
      const row=body.lastElementChild; applyPenaltyRowState(row); row.querySelector('.pp-name')?.focus();
    });
  }
  /* ===== طباعة لائحة الجزاءات والخصومات للتوقيع: ورق الشركة + إقرار الموظف قبل الجدول + توقيع الإدارة والختم ===== */
  function policyPrintPages(projName, items){
    const esc=escapeHtml, name=esc(projName||'');
    const ack=`<div class="pol-ack"><b>إقرار:</b> أقر أنا الموقع أدناه بأنني اطلعت على لائحة الجزاءات والخصومات الخاصة بمشروع <b>(${name||'.................'})</b> الموضحة بالجدول أدناه وفهمت ما جاء فيها، وبتوقيعي عليها أُقرّ وأوافق على خصم المخالفات الواردة فيها من مستحقاتي (راتبي) متى ثبتت علي إحدى هذه المخالفات، وأتعهد بالالتزام بها.</div>`;
    const rowTxt=x=>x.fixed?`مبلغ مقطوع: ${esc(docNum(Number(x.amount)||0))} ريال`:esc(policyDaysText(x));
    const FIRST=14, REST=20, tbl=[];
    let rest=[...items], first=true;
    while(first||rest.length){
      const n=first?FIRST:REST, chunk=rest.splice(0,n);
      tbl.push({chunk,base:items.length-rest.length-chunk.length,first}); first=false;
    }
    const sigGuards=employees.filter(e=>String(e.project||'')===String(projName||'') && !isReliefEmp(e) && !actBulkStoppedOn(e,todayISO()))
      .sort((a,b)=>String(a.fullname||'').localeCompare(String(b.fullname||''),'ar'));
    const sigRows=sigGuards.map(e=>({n:e.fullname||'',c:e.empcode||e.idnum||''}));
    while(sigRows.length<8) sigRows.push({n:'',c:''});
    const SIGN_PER=12, sigChunks=[]; for(let i=0;i<sigRows.length;i+=SIGN_PER) sigChunks.push(sigRows.slice(i,i+SIGN_PER));
    const total=tbl.length+sigChunks.length, pages=[];
    tbl.forEach((t,pi)=>{
      const rows=t.chunk.map((x,i)=>`<tr><td>${t.base+i+1}</td><td style="text-align:right">${esc(x.name||'')}</td><td>${rowTxt(x)}</td></tr>`).join('');
      const body=`${t.first?`<p>لائحة الجزاءات والخصومات المعتمدة لمشروع <b>${name}</b>:</p>${ack}`:''}
        <table class="doc-mini-table doc-grid-table pol-table"><thead><tr><th style="width:7%">م</th><th style="width:61%">المخالفة</th><th style="width:32%">مقدار الخصم</th></tr></thead><tbody>${rows}</tbody></table>
        <div class="cov-pageno">صفحة ${pi+1} من ${total}</div>`;
      pages.push(covPageShell('لائحة الجزاءات والخصومات',body));
    });
    sigChunks.forEach((ch,ci)=>{
      const last=ci===sigChunks.length-1, b=ci*SIGN_PER;
      const rows=ch.map((r,i)=>`<tr><td>${b+i+1}</td><td style="text-align:right">${esc(r.n)}</td><td>${esc(r.c)}</td><td></td><td></td></tr>`).join('');
      const body=`<p>إقرار الموظفين بالاطلاع على لائحة الجزاءات والخصومات لمشروع <b>${name}</b> والموافقة على خصم المخالفات الواردة فيها:</p>
        <table class="doc-mini-table doc-grid-table pol-sign-table"><thead><tr><th style="width:6%">م</th><th style="width:34%">الاسم</th><th style="width:16%">الرقم الوظيفي</th><th style="width:26%">التوقيع</th><th style="width:18%">التاريخ</th></tr></thead><tbody>${rows}</tbody></table>
        ${last?`<div class="cov-sign-row"><div class="cov-sign"><b>الإدارة</b><span>الاسم: ..............................</span><span class="pol-seal"><img class="pol-sig" src="assets/offer-signature.png" alt=""><img class="pol-stamp" src="assets/offer-stamp.png" alt=""></span></div></div>`:''}
        <div class="cov-pageno">صفحة ${tbl.length+ci+1} من ${total}</div>`;
      pages.push(covPageShell('إقرار الاطلاع على لائحة الجزاءات',body));
    });
    return {html:pages.join(''), count:pages.length};
  }
  document.getElementById('printProjectPenaltiesBtn')?.addEventListener('click',()=>{
    const projName=(document.getElementById('projectName')?.value||'').trim();
    const items=getProjectPenalties();
    if(!items.length){ showToast('لا توجد مخالفات في اللائحة'); return; }
    const r=policyPrintPages(projName,items);
    covMinFile='لائحة_الجزاءات_'+(projName||'مشروع').replace(/[\\/:*?"<>|]/g,'_');
    covMinOpen(r.html,r.count,'لائحة الجزاءات والخصومات — '+(projName||''));
  });
  renderProjectPenalties();
  bindProjectPenalties();
  function updateProjectTotals(){
    let detailRevenue=0, detailCost=0;
    ['revenue','cost'].forEach(mode=>{
      const box=document.getElementById(mode==='revenue'?'projectRevenueDetails':'projectCostDetails');
      if(!box)return;
      const total=[...box.querySelectorAll('.project-detail-card')].reduce((a,card)=>a+(Number(card.querySelector('.pd-qty')?.value)||0)*(Number(card.querySelector('.pd-unit')?.value)||0),0);
      box.dataset.total=total;
      if(mode==='revenue') detailRevenue=total; else detailCost=total;
    });
    const siCo=document.getElementById('projectSiToggle')?.checked?socialInsuranceCalc().companyTotal:0;
    const totalRevenue=detailRevenue, totalCost=sumRows(projectBreakdown().cost).ex, profit=totalRevenue-totalCost;
    const revData=getDetailData('revenue'), costData=getDetailData('cost');
    const humanKeys=['guards','guardsFemale','supervisors','managers','patrols'];
    const people=humanKeys.reduce((sum,key)=>{
      const rows=(costData[key]?.length?costData[key]:revData[key])||[];
      return sum+rows.reduce((n,row)=>n+(Number(row.quantity)||0),0);
    },0);
    const divisor=people>0?people:1;
    const set=(id,val)=>{const e=document.getElementById(id);if(e)e.textContent=money(val);};
    set('projectSummaryRevenuePerson',totalRevenue/divisor); set('projectSummaryRevenueTotal',totalRevenue);
    set('projectSummaryCostPerson',totalCost/divisor); set('projectSummaryCostTotal',totalCost);
    set('projectSummaryProfitPerson',profit/divisor); set('projectSummaryProfitTotal',profit);
    document.querySelectorAll('#projectRevenueDetails .project-detail-card').forEach(card=>{const q=Number(card.querySelector('.pd-qty')?.value)||0,u=Number(card.querySelector('.pd-unit')?.value)||0,b=q*u,v=b*vatRate()/100; if(card.querySelector('.pd-before'))card.querySelector('.pd-before').textContent=money(b); if(card.querySelector('.pd-vat'))card.querySelector('.pd-vat').textContent=money(v); if(card.querySelector('.pd-after'))card.querySelector('.pd-after').textContent=money(b+v);});
    document.querySelectorAll('#projectCostDetails .project-detail-card').forEach(refreshSalaryCard);
    renderBreakdowns(); renderProjectCapacity();
     renderSocialInsuranceCompliance();
  }


  /* ===== طي / فرد المستطيلات ===== */
  document.querySelectorAll('#view-projects .card').forEach(card=>{
    const head=card.querySelector(':scope > .project-section-head, :scope > .project-summary-title, :scope > h3'); if(!head)return;
    card.classList.add('pj-collapsible'); head.classList.add('pj-head'); head.tabIndex=0; head.setAttribute('role','button');
    (head.matches('.project-section-head')?head.querySelector('h3'):head).insertAdjacentHTML('afterbegin','<span class="pj-arrow" aria-hidden="true">▾</span> ');
    const toggle=()=>{card.classList.toggle('collapsed'); head.setAttribute('aria-expanded',String(!card.classList.contains('collapsed')));};
    head.setAttribute('aria-expanded','true');
    head.addEventListener('click',e=>{ if(e.target.closest('button'))return; toggle(); });
    head.addEventListener('keydown',e=>{ if((e.key==='Enter'||e.key===' ')&&e.target===head){e.preventDefault();toggle();} });
  });

  /* ===== بيانات التواصل المتعددة ===== */
  const pjRow=(kind,val='')=>`<div class="multi-row">${kind==='phone'?'<span class="pj-pfx" dir="ltr">+966</span>':''}<input class="pj-${kind}" dir="ltr" ${kind==='phone'?'inputmode="numeric" maxlength="9" placeholder="5XXXXXXXX"':'type="email" placeholder="name@example.com"'} value="${escapeAttr(val)}"><button type="button" class="small-btn danger pj-rm">×</button></div>`;
  function setMulti(kind,arr){const box=document.getElementById(kind==='phone'?'projectPhones':'projectEmails'); if(!box)return; const l=(arr&&arr.length)?arr:['']; box.innerHTML=l.map(v=>pjRow(kind,kind==='phone'?String(v).replace(/^\+966/,''):v)).join('');}
  function getMulti(kind){return [...document.querySelectorAll('.pj-'+kind)].map(i=>{let v=i.value.trim(); if(kind==='phone'){v=normalizeDigits(v).replace(/^0+/,'').slice(0,9); return v?'+966'+v:'';} return v;}).filter(Boolean);}
  document.getElementById('addProjectPhone')?.addEventListener('click',()=>document.getElementById('projectPhones').insertAdjacentHTML('beforeend',pjRow('phone')));
  document.getElementById('addProjectEmail')?.addEventListener('click',()=>document.getElementById('projectEmails').insertAdjacentHTML('beforeend',pjRow('email')));
  document.getElementById('view-projects')?.addEventListener('click',e=>{const b=e.target.closest('.pj-rm'); if(!b)return; const row=b.closest('.multi-row'); if(row.parentElement.children.length>1) row.remove(); else row.querySelector('input').value='';});
  document.getElementById('view-projects')?.addEventListener('input',e=>{if(e.target.matches('.pj-phone'))e.target.value=normalizeDigits(e.target.value).slice(0,9);});
  setMulti('phone',[]);setMulti('email',[]);

  /* ===== جداول الإيرادات/التكاليف/الملخص + سعة المشروع ===== */
  const vatRate=()=>{const v=parseFloat(document.getElementById('projectVat')?.value);return isNaN(v)?15:v;};
  function medicalTotal(cv){return siRoles.reduce((a,key)=>a+(Array.isArray(cv[key])?cv[key].reduce((s,r)=>s+(Number(r.quantity)||0)*(Number(r.medAnnual)||0)/12,0):0),0);}
  // التكلفة الحقيقية للفرد = إجمالي الراتب − حصة الموظف + حصة الشركة (تأمينات) + التأمين الطبي (بدون ضريبة)
  function rowRealCost(key,r,siOn,medOn){
    const u=Number(r.unit)||0; if(!siRoles.includes(key)) return u;
    let c=u;
    if(siOn){const base=r.basic!=null?(Number(r.basic)||0)*(1+(Number(r.hPct)||0)/100):u; c+=base*(SI_COMPANY_RATE-SI_GUARD_RATE)/100;}
    if(medOn) c+=(Number(r.medAnnual)||0)/12;
    return c;
  }
  function breakdownFrom(rv,cv,vat,siOn,medOn){
    const k=1+vat/100, rev=[], cost=[], q=r=>Number(r.quantity)||0;
    Object.keys(projectKinds).forEach(key=>{
      if(Array.isArray(rv[key])){const ex=rv[key].reduce((a,r)=>a+q(r)*(Number(r.unit)||0),0);rev.push({k:key,name:projectKinds[key],n:rv[key].reduce((a,r)=>a+q(r),0),ex,inc:ex*k});}
      if(Array.isArray(cv[key])){const ex=cv[key].reduce((a,r)=>a+q(r)*rowRealCost(key,r,siOn,medOn),0);cost.push({k:key,name:projectKinds[key],n:cv[key].reduce((a,r)=>a+q(r),0),ex,inc:ex});}
    });
    return {rev,cost};
  }
  function projectBreakdown(){
    return breakdownFrom(getDetailData('revenue'),getDetailData('cost'),vatRate(),!!document.getElementById('projectSiToggle')?.checked,!!document.getElementById('projectMedToggle')?.checked);
  }
  function profitRows(rev,cost){
    return [...new Set([...rev,...cost].map(r=>r.k))].map(key=>{
      const a=rev.find(r=>r.k===key)||{n:0,ex:0,inc:0}, b=cost.find(r=>r.k===key)||{n:0,ex:0,inc:0};
      return {k:key,name:a.name||b.name||projectKinds[key],n:a.n||b.n,ex:a.ex-b.ex,inc:a.inc-b.inc};
    });
  }
  const sumRows=rows=>rows.reduce((a,r)=>({n:a.n+r.n,ex:a.ex+r.ex,inc:a.inc+r.inc}),{n:0,ex:0,inc:0});
  function bdTable(title,rows,person,vat=true,cm=false){
    const t=sumRows(rows), per=(ex,n)=>n?money(ex/n):'—', cnt=r=>(r.k==='si'||r.k==='med')?'—':fmt(r.n), cols=2+(person?1:0)+1+(vat?2:0);
    const cells=r=>`<td class="mono">${money(r.ex)}</td>${vat?`<td class="mono">${money(r.inc-r.ex)}</td><td class="mono">${money(r.inc)}</td>`:''}`;
    return `<div class="pj-bd-title">${title}</div><div class="table-wrap"><table class="payroll-table pj-bd"><thead><tr><th>الفئة</th><th>العدد</th>${person?`<th>${cm?'الفرد':'للفرد'}</th>`:''}<th>${cm?'كل الأفراد':'الإجمالي'}</th>${vat?'<th>الضريبة</th><th>الإجمالي بالضريبة</th>':''}</tr></thead><tbody>${
      rows.map(r=>`<tr><td>${r.name}</td><td class="mono">${cnt(r)}</td>${person?`<td class="mono">${per(r.ex,r.n)}</td>`:''}${cells(r)}</tr>`).join('')||`<tr><td colspan="${cols}" class="empty-note">لا توجد بنود.</td></tr>`
    }<tr class="pj-bd-total"><td>الإجمالي</td><td class="mono">${fmt(t.n)}</td>${person?`<td class="mono">${per(t.ex,t.n)}</td>`:''}${cells(t)}</tr></tbody></table></div>`;
  }
  function renderBreakdowns(){
    const {rev,cost}=projectBreakdown(), set=(id,h)=>{const e=document.getElementById(id);if(e)e.innerHTML=h;};
    set('projectRevenueBreakdown',bdTable('إجمالي إيرادات المشروع الشهرية',rev,false,true));
    set('projectCostBreakdown',bdTable('إجمالي تكاليف المشروع الشهرية (الرواتب)',cost,true,false,true)+'<div class="project-summary-note">التكلفة الحقيقية للفرد = إجمالي الراتب − حصة الموظف + حصة الشركة (التأمينات الاجتماعية) + التأمين الطبي، بدون ضريبة.</div>');
    const profit=profitRows(rev,cost);
    set('projectSummaryDetail',bdTable('تفصيل الإيرادات بالفئات (شهريًا)',rev,true,true)+bdTable('تفصيل التكاليف بالفئات (شهريًا)',cost,true,false,true)+bdTable('هامش الربح بالفئات (شهريًا)',profit,true,true));
  }

  /* ===== عرض المشروع (قراءة فقط) ===== */
  function closeProjectView(){document.getElementById('pjViewModal')?.remove();}
  function showProjectView(p){
    closeProjectView();
    const vat=p.vatRate??15, {rev,cost}=breakdownFrom(p.revenueItems||{},p.costItems||{},vat,!!p.siEnabled,!!p.medEnabled);
    const kv=(l,v)=>`<div class="pv-item"><span>${l}</span><b>${escapeHtml(String(v||'—'))}</b></div>`;
    const sal=[]; siRoles.forEach(key=>(p.costItems?.[key]||[]).forEach(r=>{
      const hP=r.hPct??25,tP=r.tPct??38.5,oth=Number(r.other)||0,u=Number(r.unit)||0,b=r.basic!=null?Number(r.basic)||0:Math.round(u/(1+(hP+tP)/100)*100)/100, q=Number(r.quantity)||0;
      sal.push(`<tr><td>${projectKinds[key]}</td><td class="mono">${fmt(q)}</td><td class="mono">${money(b)}</td><td class="mono">${money(b*hP/100)} <small>(${hP}%)</small></td><td class="mono">${money(b*tP/100)} <small>(${tP}%)</small></td><td class="mono">${money(oth)}</td><td class="mono">${money(u)}</td><td class="mono">${money(u*q)}</td></tr>`);
    }));
    const counts=projectEmployeeCounts(p.name,null), caps=Object.fromEntries(Object.keys(roleCapacityLabels).map(k=>[k,projectRoleCapacity(p,k)]));
    const capRows=Object.keys(roleCapacityLabels).filter(k=>caps[k]>0).map(k=>{const over=(counts[k]||0)-caps[k];return `<tr class="${over>0?'pj-over-row':''}"><td>${roleCapacityLabels[k]}</td><td class="mono">${fmt(caps[k])}</td><td class="mono">${fmt(counts[k]||0)}</td><td class="mono">${over>0?'زيادة '+fmt(over):fmt(caps[k]-(counts[k]||0))}</td></tr>`;});
    const projectEmployees=employees.filter(e=>sameProjectName(e.project,p.name));
    const today=new Date(); today.setHours(0,0,0,0);
    const alertRows=[];
    projectEmployees.forEach(e=>{
      const problems=[];
      if(e.iddate_expiry){const d=new Date(e.iddate_expiry+'T00:00:00'); if(!Number.isNaN(d.getTime()) && d<=today) problems.push('الإقامة منتهية');}
      const ci=employeeContractInfo(e.id); if(!ci.contract) problems.push('لا يوجد عقد');
      const hasComm=commencements.some(c=>c.empId===e.id && sameProjectName(c.project,p.name) && c.startDate);
      if(!hasComm) problems.push('لا توجد مباشرة عمل');
      if(problems.length) alertRows.push(`<tr><td><b>${escapeHtml(e.fullname||'—')}</b></td><td>${escapeHtml(e.empcode||'—')}</td><td>${escapeHtml(e.jobtitle||'—')}</td><td>${problems.map(x=>`<span class="project-employee-alert">⚠ ${x}</span>`).join(' ')}</td></tr>`);
    });
    const alerts=[...projectOverList(p.name,caps).map(o=>`<div class="pj-over">⚠ تنبيه: عدد ${o.label} زيادة بمقدار ${fmt(o.over)}</div>`), ...((alertRows.length?[]:[]))].join('');
    const employeeAlerts=`<div class="project-alert-panel"><div class="project-alert-head"><h3>شاشة التنبيهات</h3><span class="pill ${alertRows.length?'pill-danger':'pill-gray'}">${alertRows.length?`${alertRows.length} موظف يحتاج مراجعة`:'لا توجد تنبيهات'}</span></div>${alertRows.length?`<div class="table-wrap project-alert-table-wrap"><table class="payroll-table project-alert-table"><thead><tr><th>الموظف</th><th>الرقم الوظيفي</th><th>الوظيفة</th><th>التنبيهات</th></tr></thead><tbody>${alertRows.join('')}</tbody></table></div>`:`<div class="project-alert-ok">✓ لا توجد تنبيهات على موظفي المشروع بخصوص الإقامة أو العقد أو المباشرة.</div>`}</div>`;
    const tr=sumRows(rev), tc=sumRows(cost);
    const el=document.createElement('div'); el.id='pjViewModal'; el.className='pj-modal';
    el.innerHTML=`<div class="pj-modal-box" role="dialog" aria-modal="true"><div class="pj-modal-head"><h3>${escapeHtml(p.name||'')}</h3><div><button class="btn btn-sm" data-pv-edit>تعديل</button> <button class="btn btn-sm" data-pv-close>إغلاق ✕</button></div></div>
      <div class="pj-modal-body">
        <div class="pj-bd-title">البيانات الأساسية</div>
        <div class="pv-grid">${kv('المنطقة',p.region)}${kv('السجل التجاري',p.cr)}${kv('الرقم الضريبي',p.vatNo)}${kv('العنوان',p.address)}${kv('أرقام التواصل',(p.phones||[]).join(' ، '))}${kv('إيميلات التواصل',(p.emails||[]).join(' ، '))}${kv('اسم ممثل الشركة',p.repName)}${kv('هوية ممثل الشركة',p.repId)}${kv('نسبة الضريبة',vat+'%')}${kv('التأمينات الاجتماعية',p.siEnabled?'مفعّلة':'غير مفعّلة')}${kv('التأمين الطبي',p.medEnabled?'مفعّل':'غير مفعّل')}</div>
        ${socialInsuranceComplianceHtml(p.costItems||{},!!p.siEnabled)}
        ${bdTable('الإيرادات الشهرية',rev,false,true)}
        ${sal.length?`<div class="pj-bd-title">رواتب المشروع</div><div class="table-wrap"><table class="payroll-table pj-bd"><thead><tr><th>الفئة</th><th>العدد</th><th>الأساسي</th><th>السكن</th><th>المواصلات</th><th>بدلات أخرى</th><th>إجمالي الراتب / فرد</th><th>الإجمالي للعدد</th></tr></thead><tbody>${sal.join('')}</tbody></table></div>`:''}
        <div class="pj-bd-title">سعة المشروع</div>${alerts}
        <div class="table-wrap"><table class="payroll-table pj-bd"><thead><tr><th>البند</th><th>السعة</th><th>المضاف فعليًا</th><th>المتبقي</th></tr></thead><tbody>${capRows.join('')||'<tr><td colspan="4" class="empty-note">لا توجد سعة محددة.</td></tr>'}</tbody></table></div>
        ${employeeAlerts}
      </div></div>`;
    document.body.appendChild(el);
    el.addEventListener('click',e=>{ if(e.target===el||e.target.closest('[data-pv-close]')) closeProjectView(); if(e.target.closest('[data-pv-edit]')){closeProjectView();switchView('projects');loadProjectForEdit(p);} });
  }
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closeProjectView();});
  function projectOverList(name,caps){   // caps: {key:capacity}
    const counts=name?projectEmployeeCounts(name,null):{}, out=[];
    Object.keys(roleCapacityLabels).forEach(k=>{const cap=Number(caps[k])||0, over=(counts[k]||0)-cap; if(cap>0&&over>0) out.push({k,over,label:roleCapacityLabels[k]});});
    return out;
  }
  function renderProjectCapacity(){
    const box=document.getElementById('projectCapacity'); if(!box)return;
    const name=document.getElementById('projectName')?.value.trim()||'', cv=getDetailData('cost');
    const counts=name?projectEmployeeCounts(name,null):{}, caps={}, rows=[];
    Object.keys(projectKinds).forEach(k=>{ if(!cv[k])return; const cap=cv[k].reduce((a,r)=>a+r.quantity,0); caps[k]=cap;
      const human=roleCapacityLabels[k]!==undefined, used=human?(counts[k]||0):null, over=human?used-cap:0;
      rows.push(`<tr class="${over>0?'pj-over-row':''}"><td>${projectKinds[k]}</td><td class="mono">${fmt(cap)}</td><td class="mono">${human?fmt(used):'—'}</td><td class="mono">${human?fmt(Math.max(cap-used,0)):'—'}</td></tr>`); });
    const alerts=projectOverList(name,caps).map(o=>`<div class="pj-over">⚠ تنبيه: عدد ${o.label} زيادة بمقدار ${fmt(o.over)}</div>`).join('');
    box.innerHTML=alerts+`<div class="table-wrap"><table class="payroll-table pj-bd"><thead><tr><th>البند</th><th>السعة (حسب التكاليف)</th><th>المضاف فعليًا</th><th>المتبقي</th></tr></thead><tbody>${rows.join('')||'<tr><td colspan="4" class="empty-note">أضف بنودًا في التكاليف.</td></tr>'}</tbody></table></div>`;
  }

  function projectTotal(p){return Number(p.costTotal)||0;}
  function projectRevenueTotal(p){return Number(p.revenueTotal)||0;}
  function toggleProjectConfig(){ updateProjectTotals(); }
  function resetProjectForm(){
    document.getElementById('projectForm').reset(); document.getElementById('projectId').value=''; syncProjectStopBtn(null); { const bn=document.getElementById('projectEditBanner'); if(bn) bn.hidden=true; }
    document.querySelectorAll('[data-project-revenue-toggle],[data-project-cost-toggle]').forEach(c=>c.checked=(c.dataset.projectRevenueToggle==='guards'||c.dataset.projectCostToggle==='guards'));
    renderDynamicDetails('revenue',{});renderDynamicDetails('cost',{});
    refreshRegionSelects();
    document.getElementById('projectRegion').value='';setMulti('phone',[]);setMulti('email',[]);
    const penB=document.getElementById('projectDefaultPenaltiesToggle'); if(penB) penB.checked=false;
    renderProjectPenalties();
    updateProjectTotals();toggleProjectConfig();
  }
  function resetProjectSection(section){
    if(section==='basic'){
      ['projectName','projectCR','projectVatNo','projectAddress','projectBuildingNo','projectShortAddress','projectRepId','projectRepName','projectStartDate','projectStopDate'].forEach(id=>document.getElementById(id).value='');
      document.getElementById('projectVat').value='15'; const siB=document.getElementById('projectSiToggle'); if(siB) siB.checked=false; const medB=document.getElementById('projectMedToggle'); if(medB) medB.checked=false; const penB=document.getElementById('projectDefaultPenaltiesToggle'); if(penB) penB.checked=false; setMulti('phone',[]);setMulti('email',[]);
      refreshRegionSelects();
      document.getElementById('projectRegion').value='';
    }else if(section==='revenue'){
      document.querySelectorAll('[data-project-revenue-toggle]').forEach(c=>c.checked=c.dataset.projectRevenueToggle==='guards');
      renderDynamicDetails('revenue',{});
    }else if(section==='cost'){
      document.querySelectorAll('[data-project-cost-toggle]').forEach(c=>c.checked=c.dataset.projectCostToggle==='guards');
      renderDynamicDetails('cost',{});
    }
    updateProjectTotals();
  }
  function syncProjectStopBtn(p){
    const b=document.getElementById('stopProjectBtn'); if(!b) return;
    b.hidden=!p; if(p) b.textContent=p.salesStopped?'تفعيل المشروع':'إيقاف المشروع';
  }
  function toggleProjectStop(id){
    const p=projects.find(x=>String(x.id)===String(id)); if(!p) return;
    if(!p.salesStopped){
      if(!confirm('إيقاف المشروع «'+(p.name||'')+'»؟\nلن تظهر له تنبيهات أوامر البيع والفواتير في أعمار المديونيات، ويمكنك تفعيله في أي وقت.')) return;
      p.salesStopped=true;
    } else delete p.salesStopped;
    saveProjects(); renderProjects(); syncProjectStopBtn(document.getElementById('projectId').value===String(p.id)?p:null);
    showToast(p.salesStopped?'تم إيقاف المشروع':'تم تفعيل المشروع');
    try{ dagUpdateBadge(); }catch(e){}
  }
  function loadProjectForEdit(p){
    if(!p) return;
      document.getElementById('projectId').value=p.id;syncProjectStopBtn(p);document.getElementById('projectName').value=p.name||'';document.getElementById('projectRegion').value=p.region||'';
      const sv=(id,v)=>document.getElementById(id).value=v??''; sv('projectCR',p.cr);sv('projectVatNo',p.vatNo);sv('projectStartDate',p.startDate);sv('projectStopDate',p.stopDate);sv('projectAddress',p.address); sv('projectBuildingNo',p.buildingNo); sv('projectShortAddress',p.shortAddress);sv('projectRepId',p.repId);sv('projectRepName',p.repName);sv('projectVat',p.vatRate??15);setMulti('phone',p.phones);setMulti('email',p.emails);
      const rev=p.revenueItems||{}, cost=p.costItems||{};
      document.querySelectorAll('[data-project-revenue-toggle]').forEach(c=>c.checked=c.dataset.projectRevenueToggle==='guards' || Array.isArray(rev[c.dataset.projectRevenueToggle]));
      document.querySelectorAll('[data-project-cost-toggle]').forEach(c=>c.checked=c.dataset.projectCostToggle==='guards' || Array.isArray(cost[c.dataset.projectCostToggle]));
      const siEdit=document.getElementById('projectSiToggle'); if(siEdit) siEdit.checked=!!p.siEnabled; const medEdit=document.getElementById('projectMedToggle'); if(medEdit) medEdit.checked=!!p.medEnabled; const penEdit=document.getElementById('projectDefaultPenaltiesToggle'); if(penEdit) penEdit.checked=!!p.defaultPenaltiesEnabled;
      renderProjectPenalties(p.penaltiesPolicy);
      renderDynamicDetails('revenue',rev);renderDynamicDetails('cost',cost);updateProjectTotals();window.scrollTo({top:0,behavior:'smooth'});
    try{ const bn=document.getElementById('projectEditBanner'); if(bn){ bn.textContent='تعديل المشروع: '+(p.name||''); bn.hidden=false; } }catch(_){}
  }
  function renderProjects(){
    const q=(document.getElementById('projectSearch')?.value||'').trim().toLowerCase();
    const list=projects.filter(p=>!q||[p.name,p.region].some(v=>String(v||'').toLowerCase().includes(q)));
    { const pc=document.getElementById('projectCount'); if(pc) pc.textContent=`${list.length} مشروع`; }
    const body=document.getElementById('projectsTableBody'); if(!body) return;
    body.innerHTML=list.map(p=>`<tr><td><b>${escapeHtml(p.name||'—')}</b>${p.salesStopped?' <span class="pill pill-gray">موقوف</span>':''}${projectOverList(p.name,Object.fromEntries(Object.keys(roleCapacityLabels).map(k=>[k,projectRoleCapacity(p,k)]))).map(o=>`<div class="pj-over">⚠ عدد ${o.label} زيادة بمقدار ${fmt(o.over)}</div>`).join('')}${socialInsuranceComplianceHtml(p.costItems||{},!!p.siEnabled)}</td><td>${escapeHtml(p.region||'—')}</td><td class="mono">${Number(p.guards)||0}</td><td class="mono">${money(Number(p.revenueGuard)||0)}</td><td class="mono">${money(Number(p.costGuard)||0)}</td><td class="mono"><b>${money(p.revenueTotal)}</b></td><td class="mono"><b>${money(p.costTotal)}</b></td><td><div class="row-actions"><button class="btn btn-sm" data-project-view="${p.id}">عرض</button><button class="btn btn-sm" data-project-edit="${p.id}">تعديل</button><button class="btn btn-sm" data-project-stop="${p.id}">${p.salesStopped?'تفعيل':'إيقاف'}</button><button class="btn btn-sm btn-danger" data-project-del="${p.id}">حذف</button></div></td></tr>`).join('')||'<tr><td colspan="8" class="empty-note">لا توجد مشاريع مطابقة.</td></tr>';
    body.querySelectorAll('[data-project-edit]').forEach(b=>b.onclick=()=>{const p=projects.find(x=>x.id===b.dataset.projectEdit); if(p) loadProjectForEdit(p); });
    body.querySelectorAll('[data-project-stop]').forEach(b=>b.onclick=()=>toggleProjectStop(b.dataset.projectStop));
    body.querySelectorAll('[data-project-view]').forEach(b=>b.onclick=()=>{const p=projects.find(x=>x.id===b.dataset.projectView); if(p)showProjectView(p);});
    body.querySelectorAll('[data-project-del]').forEach(b=>b.onclick=()=>{if(confirm('حذف المشروع؟')){projects=projects.filter(x=>x.id!==b.dataset.projectDel);saveProjects();renderProjects();refreshEmployeeProjectSelect();}});
  }
  function refreshRegionSelects(){
    const opts='<option value="">اختر المنطقة</option>'+regions.map(r=>`<option value="${escapeAttr(r.name||r)}">${escapeHtml(r.name||r)}</option>`).join('');
    const e=document.getElementById('projectRegion');if(e){const cur=e.value;e.innerHTML=opts;e.value=cur;}
    const r=document.getElementById('f_region');if(r){const cur=r.value;r.innerHTML=opts;r.value=cur;}
  }
  /* ===== فترة تشغيل المشروع (الإدارة الرئيسية ليست مشروعاً: بلا بداية ولا نهاية) ===== */
  function isMainAdmin(name){ return String(name||'').replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/\s+/g,' ').trim()==='الاداره الرئيسيه'; }
  function projectClosedOn(name,iso){
    if(!name||isMainAdmin(name)) return false;
    const p=projects.find(x=>String(x.name||'')===String(name)), end=String(p&&p.stopDate||'').slice(0,10);
    return !!end && String(iso||'').slice(0,10)>end;   // يوم النهاية نفسه آخر يوم عمل
  }
  function projectSelectable(p){ return isMainAdmin(p.name) || (!!p.startDate && !projectClosedOn(p.name,todayISO())); }
  function refreshEmployeeProjectSelect(regionValue=''){
    const e=document.getElementById('f_project'); if(!e)return;
    const region=String(regionValue ?? document.getElementById('f_region')?.value ?? '').trim();
    const cur=e.value;
    const filtered=(region ? projects.filter(p=>String(p.region||'').trim()===region) : projects).filter(p=>projectSelectable(p)||String(p.name||'')===String(cur));
    const curStillValid=filtered.some(p=>String(p.name||'')===String(cur));
    e.innerHTML='<option value="">اختر المشروع</option>'+filtered.map(p=>`<option value="${escapeAttr(p.name)}">${escapeHtml(p.name)}</option>`).join('');
    e.value=curStillValid?cur:'';
  }
    document.getElementById('regionForm').addEventListener('submit',ev=>{ev.preventDefault();const i=document.getElementById('regionForm').dataset.edit;const obj={name:document.getElementById('regionName').value.trim(),notes:document.getElementById('regionNotes').value.trim()};if(!obj.name)return;if(i!==undefined){regions[Number(i)]=obj;delete document.getElementById('regionForm').dataset.edit;}else regions.push(obj);saveRegions();ev.target.reset();renderRegions();refreshRegionSelects();showToast('تم حفظ المنطقة');});
  document.getElementById('addRegionBtn').onclick=()=>{document.getElementById('regionForm').reset();delete document.getElementById('regionForm').dataset.edit();window.scrollTo({top:0,behavior:'smooth'});};
  document.getElementById('addProjectBtn').onclick=()=>{resetProjectForm();window.scrollTo({top:0,behavior:'smooth'});};
  document.getElementById('newProjectEntryBtn').onclick=()=>{resetProjectForm();window.scrollTo({top:0,behavior:'smooth'});};
  document.getElementById('cancelProjectBtn').onclick=resetProjectForm;
  document.getElementById('stopProjectBtn')?.addEventListener('click',()=>{ const id=document.getElementById('projectId').value; if(id) toggleProjectStop(id); });
  document.querySelectorAll('[data-project-section-reset]').forEach(btn=>btn.addEventListener('click',()=>resetProjectSection(btn.dataset.projectSectionReset)));
  document.getElementById('projectForm').addEventListener('submit',ev=>{
    ev.preventDefault();
    const revenueItems=getDetailData('revenue'), costItems=getDetailData('cost');
    const sumQty=(obj,key)=>Array.isArray(obj[key])?obj[key].reduce((a,r)=>a+(Number(r.quantity)||0),0):0;
    const unitFrom=(obj,key)=>Array.isArray(obj[key])&&obj[key][0]?Number(obj[key][0].unit)||0:0;
    const guards=sumQty(revenueItems,'guards');
    const guardsFemale=sumQty(revenueItems,'guardsFemale');
    const costGuards=sumQty(costItems,'guards')||guards;
    const costGuardsFemale=sumQty(costItems,'guardsFemale')||guardsFemale;
    const supervisorQty=sumQty(costItems,'supervisors')||sumQty(revenueItems,'supervisors');
    const managerQty=sumQty(costItems,'managers')||sumQty(revenueItems,'managers');
    const patrolQty=sumQty(costItems,'patrols')||sumQty(revenueItems,'patrols');
    const deviceQty=sumQty(costItems,'devices')||sumQty(revenueItems,'devices');
    const uniformQty=sumQty(costItems,'uniforms')||sumQty(revenueItems,'uniforms');
    const extraQty=sumQty(costItems,'extras')||sumQty(revenueItems,'extras');
    const guardSalary=unitFrom(costItems,'guards');
    const guardRevenue=unitFrom(revenueItems,'guards');
    const data={
      id:document.getElementById('projectId').value||'p'+Date.now(), name:document.getElementById('projectName').value.trim(), region:document.getElementById('projectRegion').value,
      cr:document.getElementById('projectCR').value.trim(), vatNo:document.getElementById('projectVatNo').value.trim(), address:document.getElementById('projectAddress').value.trim(), phones:getMulti('phone'), emails:getMulti('email'), repId:document.getElementById('projectRepId').value.trim(), repName:document.getElementById('projectRepName').value.trim(), vatRate:vatRate(), medEnabled:!!document.getElementById('projectMedToggle')?.checked, defaultPenaltiesEnabled:!!document.getElementById('projectDefaultPenaltiesToggle')?.checked, penaltiesPolicy:getProjectPenalties(),
      guards, guardsFemale, supervisors:supervisorQty, managers:managerQty, patrols:patrolQty, devices:deviceQty, uniforms:uniformQty, cones:extraQty,
      revenueGuard:guardRevenue, costGuard:guardSalary, revenueTotal:guards*guardRevenue, costTotal:costGuards*guardSalary,
      revenueItems, costItems, guardBasic:guardSalary, guardHousing:0, guardTransport:0, guardOther:0,
      supervisorBasic:unitFrom(costItems,'supervisors'), supervisorHousing:0, supervisorTransport:0, supervisorOther:0,
      managerBasic:unitFrom(costItems,'managers'), managerHousing:0, managerTransport:0, managerOther:0,
      projectCostGuards:costGuards, includeBreaks:false, socialInsurance:false, socialInsuranceRate:0, siEnabled:!!document.getElementById('projectSiToggle')?.checked, siGuardRate:SI_GUARD_RATE, siCompanyRate:SI_COMPANY_RATE, siGuardTotal:document.getElementById('projectSiToggle')?.checked?socialInsuranceCalc().guardTotal:0, siCompanyTotal:document.getElementById('projectSiToggle')?.checked?socialInsuranceCalc().companyTotal:0, patrolBilling:''
    };
    const allCostCards=[...document.querySelectorAll('#projectCostDetails .project-detail-card')];
    data.costTotal=allCostCards.reduce((a,c)=>a+(Number(c.querySelector('.pd-qty')?.value)||0)*(Number(c.querySelector('.pd-unit')?.value)||0),0);
    const allRevenueCards=[...document.querySelectorAll('#projectRevenueDetails .project-detail-card')];
    data.revenueTotal=allRevenueCards.reduce((a,c)=>a+(Number(c.querySelector('.pd-qty')?.value)||0)*(Number(c.querySelector('.pd-unit')?.value)||0),0);
    data.costTotal=sumRows(projectBreakdown().cost).ex;
    data.startDate=document.getElementById('projectStartDate')?.value||''; data.stopDate=document.getElementById('projectStopDate')?.value||'';   // فترة تشغيل الموقع (تعتمد عليها تقارير الدوام)
data.buildingNo=document.getElementById('projectBuildingNo')?.value.trim()||''; data.shortAddress=document.getElementById('projectShortAddress')?.value.trim()||'';
if(!data.startDate&&!isMainAdmin(data.name)){showToast('تاريخ بداية المشروع إجباري');return;}
    if(data.startDate&&data.stopDate&&data.stopDate<data.startDate){showToast('تاريخ توقف المشروع قبل تاريخ بدايته');return;}
    if(!data.name||!data.region){showToast('يرجى إدخال اسم المشروع واختيار المنطقة');return;}
    const existing=projects.find(x=>x.id===data.id);
    if(existing&&existing.salesStopped) data.salesStopped=true;
    if(existing&&Array.isArray(existing.capacityHistory)&&existing.capacityHistory.length){   // حفظ سجل تعديلات الأعداد من التاريخ
      data.capacityHistory=existing.capacityHistory;
      Object.keys(roleCapacityLabels).forEach(k=>{ const h=projCapHist(existing,k); if(h.length>=2) data[k]=h[h.length-1].qty; });
    }
    const capacityError=validateProjectCapacities(existing?existing.name:data.name,null,data);
    if(capacityError){showToast(capacityError);}
    const idx=projects.findIndex(x=>x.id===data.id);if(idx>=0)projects[idx]=data;else projects.push(data);
    saveProjects();refreshEmployeeProjectSelect();refreshDepartmentJobSelects();renderProjects();resetProjectForm();showToast(idx>=0?'تم تعديل المشروع':'تم إضافة المشروع');
  });
  document.getElementById('projectStartTodayBtn')?.addEventListener('click',()=>{ document.getElementById('projectStartDate').value=todayISO(); });
  document.getElementById('projectStopTodayBtn')?.addEventListener('click',()=>{ document.getElementById('projectStopDate').value=todayISO(); });
  document.getElementById('projectStopClearBtn')?.addEventListener('click',()=>{ document.getElementById('projectStopDate').value=''; });
  function projectEmployeeTotal(projectName){
    return employees.filter(e=>sameProjectName(e.project,projectName) && empCountsInCapacity(e)).length;
  }
  function projectCapacityTotal(p){
    return Object.keys(roleCapacityLabels).reduce((sum,k)=>sum+projectRoleCapacity(p,k),0);
  }
  function renderAllProjectsPage(){
    const q=(document.getElementById('allProjectsSearch')?.value||'').trim().toLowerCase();
    const list=projects.filter(p=>!q||[p.name,p.region].some(v=>String(v||'').toLowerCase().includes(q)));
    const body=document.getElementById('allProjectsTableBody');
    const count=document.getElementById('allProjectsCount');
    if(!body)return;
    if(count) count.textContent=`${list.length} مشروع`;
    body.innerHTML=list.map(p=>{
      const cap=projectCapacityTotal(p), emp=projectEmployeeTotal(p.name), over=emp>cap && cap>0;
      return `<tr class="all-project-row" data-all-project-row="${p.id}" title="دبل كليك لعرض المشروع">
        <td class="project-name-cell"><b>${escapeHtml(p.name||'—')}</b>${socialInsuranceComplianceHtml(p.costItems||{},!!p.siEnabled)}</td>
        <td>${escapeHtml(p.region||'—')}</td>
        <td class="mono">${fmt(cap)}</td>
        <td class="mono">${fmt(emp)}${over?`<span class="table-alert-dot" title="عدد الموظفين أكبر من سعة المشروع">⚠</span>`:''}</td>
        <td class="mono money-cell">${money(Number(p.revenueTotal)||0)}</td>
        <td class="mono money-cell">${money(Number(p.costTotal)||0)}</td>
        <td class="mono money-cell">${money((Number(p.revenueTotal)||0)-(Number(p.costTotal)||0))}</td>
        <td><div class="row-actions"><button class="btn btn-sm" data-all-project-view="${p.id}">عرض</button><button class="btn btn-sm" data-all-project-edit="${p.id}">تعديل</button><button class="btn btn-sm btn-danger" data-all-project-del="${p.id}">حذف</button></div></td>
      </tr>`;
    }).join('')||'<tr><td colspan="8" class="empty-note">لا توجد مشاريع مضافة.</td></tr>';
    body.querySelectorAll('[data-all-project-view]').forEach(b=>b.onclick=()=>{const p=projects.find(x=>x.id===b.dataset.allProjectView);if(p)showProjectView(p);});
    body.querySelectorAll('[data-all-project-row]').forEach(row=>row.ondblclick=()=>{const p=projects.find(x=>x.id===row.dataset.allProjectRow);if(p)showProjectView(p);});
    body.querySelectorAll('[data-all-project-edit]').forEach(b=>b.onclick=()=>{const p=projects.find(x=>x.id===b.dataset.allProjectEdit);if(p){switchView('projects');loadProjectForEdit(p);}});
    body.querySelectorAll('[data-all-project-del]').forEach(b=>b.onclick=()=>{if(confirm('حذف المشروع؟')){projects=projects.filter(x=>x.id!==b.dataset.allProjectDel);saveProjects();renderProjects();refreshEmployeeProjectSelect();renderAllProjectsPage();}});
  }
  document.getElementById('allProjectsBtn')?.addEventListener('click',()=>{switchView('allprojects');});
  document.getElementById('backToProjectsBtn')?.addEventListener('click',()=>{switchView('projects');});
  document.getElementById('allProjectsSearch')?.addEventListener('input',renderAllProjectsPage);
  document.getElementById('projectSearch')?.addEventListener('input',renderProjects);
  document.getElementById('projectSiToggle')?.addEventListener('change',()=>{
    updateProjectTotals();
    if(document.getElementById('projectSiToggle').checked && socialInsuranceComplianceIssues(getDetailData('cost'),true).length) showToast('⚠ يوجد راتب أقل من 4000 ريال ومخالف لحد التأمينات المحدد.');
  });
  document.getElementById('projectMedToggle')?.addEventListener('change',updateProjectTotals);
  ['projectVat','projectName'].forEach(id=>document.getElementById(id)?.addEventListener('input',updateProjectTotals));
  document.querySelectorAll('[data-project-tab]').forEach(btn=>btn.addEventListener('click',()=>{
    const tab=btn.dataset.projectTab;
    document.querySelectorAll('[data-project-tab]').forEach(b=>b.classList.toggle('active',b===btn));
    document.querySelectorAll('[data-project-panel]').forEach(p=>p.classList.toggle('active',p.dataset.projectPanel===tab));
    const rev=document.getElementById('projectRevenueDetails'), cost=document.getElementById('projectCostDetails');
    if(rev) rev.style.display=tab==='revenue'?'grid':'none';
    if(cost) cost.style.display=tab==='cost'?'grid':'none';
  }));
  document.querySelectorAll('[data-project-tab]').forEach(btn=>{ if(btn.dataset.projectTab==='basic') btn.style.display='none'; });
  renderDynamicDetails('revenue',{});renderDynamicDetails('cost',{});updateProjectTotals();  // عرض بطاقة الحارس فور فتح التبويب
  document.querySelectorAll('[data-project-revenue-toggle],[data-project-cost-toggle]').forEach(cb=>cb.addEventListener('change',()=>{const rv=getDetailData('revenue'),cv=getDetailData('cost');renderDynamicDetails('revenue',rv);renderDynamicDetails('cost',cv);updateProjectTotals();}));


  /* ===== Universal Excel / PDF / Word exports ===== */
  const exportableViews=['dashboard','regions','projects','allprojects','employees','departments','add','projectpromotions','employeepromotions','attendance','actions','coverage','support','documents','contracts','allcontracts','commencements','commencement-list','projectaccounts','reports'];
  function currentViewElement(){ return currentView ? document.getElementById('view-'+currentView) : null; }
  function exportFileBase(){
    const titles={dashboard:'الرئيسية',regions:'المناطق',projects:'المشاريع',allprojects:'كل المشاريع',employees:'الموظفين',departments:'الأقسام والوظائف',add:'إضافة موظف',attendance:'الحضور والانصراف',actions:'إجراءات الموظفين',coverage:'التغطيات',support:'حراس الدعم',documents:'المستندات',contracts:'عقود الموظفين',allcontracts:'كل العقود',commencements:'مباشرات الموظفين',projectaccounts:'حاسبة نهاية الخدمة والإجازات',sales:'فاتورة مبيعات',salesorder:'أمر بيع',allinvoices:'كل الفواتير',salesorderreport:'تقرير أوامر البيع',invoicereport:'تقرير الفواتير',debtaging:'أعمار المديونيات للعملاء',inventory:'المخزون',reports:'التقارير'};
    return titles[currentView]||'تصدير';
  }
  function exportCurrentExcel(){
    const el=currentViewElement(); if(!el)return;
    const clone=el.cloneNode(true);
    clone.querySelectorAll('button,input,select,textarea,svg,.no-print,.export-toolbar').forEach(n=>n.remove());
    const html=`<!doctype html><html dir="rtl"><head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;direction:rtl}table{border-collapse:collapse;width:100%}th,td{border:1px solid #777;padding:6px}th{font-weight:bold}h1,h2,h3{margin:8px 0}</style></head><body>${clone.innerHTML}</body></html>`;
    const blob=new Blob(['\ufeff',html],{type:'application/vnd.ms-excel;charset=utf-8'});
    const url=URL.createObjectURL(blob),a=document.createElement('a'); a.href=url; a.download=exportFileBase()+'.xls'; document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url); showToast('تم تصدير التبويب بصيغة Excel');
  }
  // وضع «ورقة واحدة كاملة» أثناء طباعة المباشرات والمستندات فقط (يعمل مع زر الطباعة وCtrl+P)
  window.addEventListener('beforeprint',()=>{ document.body.classList.toggle('print-onepage',['documents','commencements','requests'].includes(currentView)); if(currentView==='documents'){ try{ fitDocPages(); }catch(_){} } if(currentView==='requests'){ try{ fitReqPages(); }catch(_){} } });
  window.addEventListener('afterprint',()=>{ document.body.classList.remove('print-onepage'); });
  function printCurrentForExport(){
    if(currentView==='contracts'){ downloadContractPdf(); return; }
    // المباشرات والمستندات ورق رسمي A4 كامل (كليشة + علامة مائية): نطبعها بقواعد الطباعة الخاصة بها بدون هوامش إضافية
    if(currentView==='commencements'){ printCurrentCommencement(); return; }
    if(currentView==='documents'||currentView==='requests'){ window.print(); return; }
    const id='exportPrintStyle'; document.getElementById(id)?.remove();
    const st=document.createElement('style'); st.id=id;
    // الأسماء والأرقام كاملة على سطر واحد: نقيس عرض أعرض جدول ثم نختار الاتجاه ونصغّر ليناسب الصفحة
    const nowrapCss=`#view-${currentView} table th,#view-${currentView} table td{white-space:nowrap!important;overflow-wrap:normal!important;word-break:keep-all!important;overflow:visible!important}`;
    st.textContent=`@media screen{${nowrapCss}}`;
    document.head.appendChild(st);
    let maxW=0; document.querySelectorAll(`#view-${currentView} table`).forEach(t=>{ maxW=Math.max(maxW,t.scrollWidth||0); });
    const isLandscape=['projects','allprojects','allcontracts','coverage','support','attendance','reports','actions','employees','all-employees'].includes(currentView)||maxW>700;
    const target=Math.floor(((isLandscape?297-16:210-20))/25.4*96);
    const zoom=maxW>target?Math.max(.3,target/maxW):1;
    st.textContent=`@media print{ @page{size:A4 ${isLandscape?'landscape':'portrait'} !important;margin:${isLandscape?'8mm':'10mm'} !important;} body *{visibility:hidden!important} #view-${currentView},#view-${currentView} *{visibility:visible!important} #view-${currentView}{display:block!important;position:static!important;width:100%!important;max-width:none!important;zoom:${zoom.toFixed(4)}} .no-print,.export-toolbar,.sidebar,.topbar-actions{display:none!important} .table-wrap{overflow:visible!important} ${nowrapCss} #view-${currentView} table{width:auto!important;min-width:100%!important;table-layout:auto!important} }`;
    const cleanup=()=>{document.getElementById(id)?.remove();window.removeEventListener('afterprint',cleanup)};
    window.addEventListener('afterprint',cleanup);
    window.print();
  }
  function exportCurrentWord(){
    const el=currentViewElement(); if(!el)return;
    const clone=el.cloneNode(true);
    clone.querySelectorAll('button,input,select,textarea,svg,.no-print,.export-toolbar').forEach(n=>n.remove());
    const html=`<!doctype html><html dir="rtl"><head><meta charset="utf-8"><style>@page{size:A4 portrait;margin:12mm}body{font-family:'JF Flat',Arial,sans-serif;direction:rtl;color:#111}table{border-collapse:collapse;width:100%}th,td{border:1px solid #777;padding:6px;vertical-align:top}h1,h2,h3{margin:8px 0}.card{border:1px solid #ddd;padding:10px;margin:8px 0}</style></head><body>${clone.innerHTML}</body></html>`;
    const blob=new Blob(['\ufeff',html],{type:'application/msword;charset=utf-8'});
    const url=URL.createObjectURL(blob),a=document.createElement('a'); a.href=url; a.download=exportFileBase()+'.doc'; document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url); showToast('تم تصدير التبويب بصيغة Word');
  }
  function installExportButtons(){
    exportableViews.forEach(view=>{
      const section=document.getElementById('view-'+view); if(!section)return;
      const topbar=section.querySelector('.topbar'); if(!topbar)return;
      const actions=topbar.querySelector('.topbar-actions') || (()=>{const d=document.createElement('div');d.className='topbar-actions';topbar.appendChild(d);return d;})();
      if(actions.querySelector('.export-toolbar'))return;
      const wrap=document.createElement('div'); wrap.className='export-toolbar no-print';
      wrap.innerHTML='<button type="button" class="btn export-excel">EXCEL</button><button type="button" class="btn export-pdf">PDF</button><button type="button" class="btn export-word">WORD</button>';
      wrap.querySelector('.export-excel').addEventListener('click',exportCurrentExcel);
      wrap.querySelector('.export-pdf').addEventListener('click',printCurrentForExport);
      wrap.querySelector('.export-word').addEventListener('click',exportCurrentWord);
      actions.appendChild(wrap);
    });
  }
  installExportButtons();

  /* ===== المبيعات: فاتورة مبيعات ضريبية (js/sales.js) ===== */
  if(window.HRSales){
    window.HRSales.init({
      getInvoices:()=>invoices, getProjects:()=>projects, getSettings:()=>settings,
      save:(msg)=>persistCloud(msg), toast:showToast, todayISO
    });
  }

  /* ===== navigation ===== */
  // Expose navigation and install a resilient early click handler so the
  // "إضافة موظف" screen remains reachable even if a later optional
  // initialization step fails.
  function switchView(view){
    if(!hrSourceReadOnly || !['attendance','reports'].includes(view)) { hrSourceReadOnly=false; hrSourceEmployeeId=''; hrSourceMonth=''; }
    // ===== صلاحيات المستخدم: منع فتح أي شاشة غير مسموحة =====
    if(window.HRAuth && window.HRAuth.profile){
      if(!window.HRAuth.canView(view)){
        const f=window.HRAuth.firstAllowed();
        try{ showToast('ليس لديك صلاحية لفتح هذه الشاشة'); }catch(e){}
        if(!f) return;
        if(f.report) window.currentReport=f.report;
        view=f.view;
      }
      if(view==='reports' && !window.HRAuth.canReport(window.currentReport||'payroll')){
        const r=window.HRAuth.firstReport(); if(r) window.currentReport=r;
      }
    }
    currentView = view;
    try{ pjTabsSync(view); }catch(e){ console.error('tabs',e); }
    document.querySelector('main')?.classList.toggle('wide-data-view', view==='attendance' || view==='followup' || view==='reports' || view==='projectaccounts' || view==='all-employees' || view==='debtaging');
    document.body.classList.toggle('hr-source-readonly', !!hrSourceReadOnly);
    // Printing orientation for wide data screens. Projects, All Contracts and Coverage
    // are intentionally landscape so their full tables/columns fit on the printed page.
    document.body.classList.remove('print-landscape-projects','print-landscape-allprojects','print-landscape-allcontracts','print-landscape-coverage');
    if(view==='projects') document.body.classList.add('print-landscape-projects');
    if(view==='allprojects') document.body.classList.add('print-landscape-allprojects');
    if(view==='allcontracts') document.body.classList.add('print-landscape-allcontracts');
    if(view==='coverage'||view==='support') document.body.classList.add('print-landscape-coverage');
    // @page cannot be scoped to a normal selector in all browsers, so inject the
    // orientation rule only while one of the requested wide tabs is active.
    const printOrientationId='dynamicPrintOrientation';
    document.getElementById(printOrientationId)?.remove();
    const st=document.createElement('style');
    st.id=printOrientationId;
    const isLandscape=['projects','allprojects','allcontracts','coverage','support','schedules'].includes(view);
    st.textContent=`@media print { @page { size: A4 ${isLandscape?'landscape':'portrait'} !important; margin: ${isLandscape?'8mm':'10mm'} !important; } }`;
    document.head.appendChild(st);
    ['dashboard','regions','projects','allprojects','employees','all-employees','departments','add','attendance','actions','coverage','support','documents','contracts','allcontracts','commencements','commencement-list','projectaccounts','reports','sales','salesorder','allinvoices','salesorderreport','invoicereport','debtaging','users','auditlog','stmts','projectpromotions','employeepromotions','inventory','followup','schedules','sitesheets','requests'].forEach(v=>{
      document.getElementById('view-'+v).style.display = (v===view)?'':'none';
    });
    document.querySelectorAll('.navlink[data-view]').forEach(a=>{
      let active = a.dataset.view===view;
      if(view==='reports' && a.dataset.view==='reports') active = (a.dataset.report||'payroll') === (window.currentReport||'payroll');
      if(view==='requests' && a.dataset.view==='requests') active = (a.dataset.req||'advance') === (window.currentReq||'advance');
      a.classList.toggle('active', active);
    });
    document.getElementById('sidebar').classList.remove('open');
    if(view==='dashboard') renderDashboard();
    if(view==='regions'){renderRegions();refreshRegionSelects();}
    if(view==='projects'){renderProjects();refreshRegionSelects();}
    if(view==='allprojects'){renderAllProjectsPage();}
    if(view==='employees') renderEmployeeTable();
    if(view==='all-employees') renderAllEmployees();
    if(view==='departments') renderDepartments();
    if(view==='add'){
      const dept=document.getElementById('f_dept')?.value||'';
      const job=document.getElementById('f_jobtitle')?.value||'';
      refreshDepartmentJobSelects(dept,job);
      fillNationalityAndIssueRegion();
      refreshEmployeeProjectSelect(document.getElementById('f_region')?.value||''); applyReliefProjectLock();
    }
    if(view==='attendance'){ renderAttendance(); }
    if(view==='actions'){ renderPenalties(); }
    if(view==='coverage') renderCoverage();
    if(view==='support') renderSupport();
    if(view==='followup') renderFollowup();
    if(view==='schedules') renderSchedules();
    if(view==='sitesheets') renderSiteSheets();
    if(view==='requests') renderRequests();
    if(view==='documents') renderDocuments();
    if(view==='contracts'){ renderContracts(); setTimeout(fitContractPages,60); }
    if(view==='allcontracts') renderAllContracts();
    if(view==='commencements') renderCommencements();
    if(view==='commencement-list') renderCommencementList();
    if(view==='projectaccounts'){ renderProjectAccount(); renderHrDues(); }
    if(view==='reports') renderReports();
    if(view==='inventory') renderInventory();
    if(view==='sales') window.HRSales?.render();
    if(view==='salesorder') window.HRSales?.renderOrder();
    if(view==='allinvoices') window.HRSales?.renderAll();
    if(view==='salesorderreport') window.HRSales?.renderOrderReport();
    if(view==='invoicereport') window.HRSales?.renderInvoiceReport();
    if(view==='debtaging'){ try{ renderDebtAging(); }catch(err){ console.error(err); } }
    if(view==='users') window.HRUsers?.render();
    if(view==='auditlog') window.HRAudit?.render();
    if(view==='stmts') window.HRStmts?.render();
    if(view==='employeepromotions') renderEmployeePromotions();
    if(view==='projectpromotions') renderProjectPromotions();
    if(view==='reports'){
      const activeReport=document.querySelector('.nav-child[data-view="reports"].active');
      const titleMap={months:'ملخص الشهور',payroll:'تقارير الرواتب',employees:'تقارير الموظفين',projects:'تقارير المشاريع',coverage:'تقارير التغطيات',bank:'كشف البنك',delegations:'التفاويض',pnl:'تقرير الأرباح والخسائر'};
      const title=titleMap[activeReport?.dataset.report||'payroll']||'تقارير الرواتب';
      const h=document.querySelector('#view-reports .pagetitle h1');
      if(h) h.textContent=title;
    }
    window.scrollTo(0,0);
  }
  window.switchView = switchView;

  /* ===== تابات التبويبات (تبويب منفصل لكل شاشة مع الحفاظ على بياناتها) ===== */
  const PJ_TITLES={requests:'طلبات الموظفين',followup:'متابعة موظفين',schedules:'جداول الحضور',sitesheets:'جداول الموقع',inventory:'المخزون',users:'المستخدمون والصلاحيات',dashboard:'الرئيسية',regions:'المناطق',projects:'المشاريع',allprojects:'كل المشاريع',employees:'الموظفين','all-employees':'كل الموظفين',departments:'الأقسام والوظائف',add:'إضافة موظف',projectpromotions:'ترقيات المشاريع',employeepromotions:'ترقيات الموظفين',attendance:'الحضور والانصراف',actions:'إجراءات الموظفين',coverage:'التغطيات',support:'حراس الدعم',documents:'المستندات',contracts:'عقود الموظفين',allcontracts:'كل العقود',commencements:'مباشرات الموظفين','commencement-list':'كل المباشرات',projectaccounts:'حاسبة نهاية الخدمة والإجازات',sales:'فاتورة مبيعات',salesorder:'أمر بيع',allinvoices:'كل الفواتير',salesorderreport:'تقرير أوامر البيع',invoicereport:'تقرير الفواتير',debtaging:'أعمار المديونيات للعملاء',reports:'التقارير'};
  const PJ_REPORTS={months:'ملخص الشهور',payroll:'تقارير الرواتب',employees:'تقارير الموظفين',projects:'تقارير المشاريع',coverage:'تقارير التغطيات',bank:'كشف البنك',pnl:'تقرير الأرباح والخسائر'};
  const PJ_SAVE={add:['form','empForm'],projects:['form','projectForm'],regions:['form','regionForm'],departments:['form','departmentForm'],actions:['form','penaltyForm'],coverage:['form','coverageForm'],contracts:['btn','saveContractBtn'],commencements:['btn','saveCommencementBtn'],projectaccounts:['btn','saveProjectAccountBtn'],sales:['btn','saveInvoiceBtn'],salesorder:['btn','saveOrderBtn']};
  const pjTabs={open:[],dirty:new Set()};
  // عند فتح سجل تاريخي من التقارير، نعرض شاشة الإدخال نفسها لكن للقراءة فقط.
  let hrSourceReadOnly=false;
  let hrSourceEmployeeId='';
  let hrSourceMonth='';
  function pjTabOpen(v){return pjTabs.open.includes(v);}
  // كل تقرير (رواتب/موظفين/مشاريع/تغطيات) له تبويب مستقل: المفتاح reports:payroll ... إلخ
  function pjKey(view){ return view==='reports' ? 'reports:'+(window.currentReport||'payroll') : view; }
  function pjViewOf(key){ return String(key).split(':')[0]; }
  function pjGo(key){ const v=pjViewOf(key); if(v==='reports') window.currentReport=String(key).split(':')[1]||'payroll'; expandParentGroup(v); switchView(v); }
  function pjTitle(v){ const b=pjViewOf(v), sub=String(v).split(':')[1]; return b==='reports'?(PJ_REPORTS[sub||window.currentReport||'payroll']||PJ_TITLES.reports):(PJ_TITLES[b]||b); }
  function pjTabsSync(view){ const k=pjKey(view); if(!pjTabs.open.includes(k)) pjTabs.open.push(k); pjTabsRender(k); }
  function pjTabsRender(active){
    const bar=document.getElementById('pjTabs'); if(!bar)return; active=active||pjKey(currentView);
    bar.innerHTML=pjTabs.open.map(v=>`<div class="pj-tab${v===active?' active':''}" data-tab="${v}" role="tab" aria-selected="${v===active}"><span class="pj-tab-title">${pjTitle(v)}${pjTabs.dirty.has(v)?' <i class="pj-dot" title="بيانات غير محفوظة">●</i>':''}</span>${PJ_SAVE[v]?`<button type="button" class="pj-tab-btn" data-tab-save="${v}" title="حفظ" aria-label="حفظ">💾</button>`:''}<button type="button" class="pj-tab-btn pj-tab-x" data-tab-close="${v}" title="إغلاق التبويب" aria-label="إغلاق">✕</button></div>`).join('');
    bar.querySelector('.pj-tab.active')?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function pjSave(v){
    const t=PJ_SAVE[v]; if(!t)return;
    if(currentView!==v){ expandParentGroup(v); switchView(v); }
    setTimeout(()=>{ const el=document.getElementById(t[1]); if(!el)return; if(t[0]==='form') el.requestSubmit(); else el.click(); },60);
  }
  function pjResetView(v){
    if(v==='allprojects'){ document.getElementById('allProjectsSearch')?.setAttribute('value',''); }
    else if(v==='sales') window.HRSales?.reset();
    else if(v==='salesorder') window.HRSales?.resetOrder();
    else if(v==='allinvoices') document.getElementById('allInvSearch')?.setAttribute('value','');
    else if(v==='add') resetForm();
    else if(v==='projects') document.getElementById('cancelProjectBtn')?.click();
    else document.querySelectorAll('#view-'+v+' form').forEach(f=>f.reset());
  }
  function pjClose(v){
    if(pjTabs.dirty.has(v) && !confirm('هذا التبويب به بيانات لم تُحفظ بعد. هل تريد إغلاقه وتجاهلها؟')) return;
    const i=pjTabs.open.indexOf(v); if(i<0)return;
    pjTabs.open.splice(i,1); pjTabs.dirty.delete(v);
    try{ if(pjViewOf(v)!=='reports') pjResetView(v); }catch(e){ console.error(e); }
    if(pjKey(currentView)===v){ const next=pjTabs.open[i]||pjTabs.open[i-1]||'dashboard'; pjGo(next); }
    else pjTabsRender();
  }
  function pjCloseAll(){
    const dirty=[...pjTabs.dirty].filter(v=>pjTabs.open.includes(v));
    if(dirty.length){
      const names=dirty.map(pjTitle).join('، ');
      if(!confirm(`هناك تبويبات بها بيانات غير محفوظة: ${names}.\n\nهل تريد إغلاق كل التبويبات وتجاهل هذه البيانات؟`)) return;
    }
    const opened=[...pjTabs.open];
    opened.forEach(v=>{ try{ if(pjViewOf(v)!=='reports') pjResetView(v); }catch(e){} });
    pjTabs.open=[]; pjTabs.dirty.clear();
    hrSourceReadOnly=false; hrSourceEmployeeId=''; hrSourceMonth='';
    pjTabs.open=['dashboard'];
    expandParentGroup('dashboard');
    switchView('dashboard');
  }
  document.getElementById('pjCloseAllBtn')?.addEventListener('click',pjCloseAll);

  document.getElementById('pjTabs')?.addEventListener('click',e=>{
    const sv=e.target.closest('[data-tab-save]'), cl=e.target.closest('[data-tab-close]'), tab=e.target.closest('.pj-tab');
    if(sv){ pjSave(sv.dataset.tabSave); return; }
    if(cl){ pjClose(cl.dataset.tabClose); return; }
    if(tab && tab.dataset.tab!==pjKey(currentView)){ pjGo(tab.dataset.tab); }
  });
  document.querySelector('main')?.addEventListener('input',e=>{
    const sec=e.target.closest('section[id^="view-"]'); if(!sec)return; const v=sec.id.slice(5);
    if(!PJ_SAVE[v]||e.target.type==='search')return;
    if(!(e.target.closest('form')||v==='contracts'||v==='projectaccounts'||v==='sales'||v==='salesorder'))return;
    if(!pjTabs.dirty.has(v)){ pjTabs.dirty.add(v); pjTabsRender(); }
  });
  const pjClean=e=>{ const sec=e.target.closest?.('section[id^="view-"]'); if(sec && pjTabs.dirty.delete(sec.id.slice(5))) pjTabsRender(); };
  document.addEventListener('submit',pjClean,true);
  ['saveContractBtn','saveProjectAccountBtn','saveInvoiceBtn','saveOrderBtn'].forEach(id=>document.getElementById(id)?.addEventListener('click',pjClean));
  pjTabsSync(currentView);
  if(!window.__hrNavFallbackInstalled){
    window.__hrNavFallbackInstalled = true;
    document.addEventListener('click', (ev)=>{
      const target = ev.target.closest?.('[data-view]');
      if(!target || target.classList.contains('nav-group-toggle')) return;
      const view = target.dataset.view;
      if(!view) return;
      ev.preventDefault();
      if(view==='reports') window.currentReport = target.dataset.report || 'payroll'; if(view==='requests') window.currentReq = target.dataset.req || 'advance';   // حدّد نوع التقرير قبل فتح التبويب (وإلا يُفتح تبويب الرواتب بالغلط)
      try{
        if(view==='add' && document.getElementById('f_id')?.value==='' && !pjTabOpen('add')) resetForm();
        expandParentGroup(view);
        switchView(view);
      }catch(err){
        console.error('Navigation error:', err);
        // Minimal fallback: always make the requested section visible.
        document.querySelectorAll('main > section[id^="view-"]').forEach(sec=>sec.style.display='none');
        const section=document.getElementById('view-'+view);
        if(section) section.style.display='';
      }
    }, true);
  }
  // ===== Collapsible sidebar groups =====
  document.querySelectorAll('.nav-group-toggle').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      const group=btn.closest('.nav-group');
      group?.classList.toggle('expanded');
    });
  });
  function expandParentGroup(view){
    const child=document.querySelector(`.nav-child[data-view="${view}"]`);
    const group=child?.closest('.nav-group');
    if(group) group.classList.add('expanded');
  }
  document.querySelectorAll('[data-view]').forEach(el=>{
    el.addEventListener('click', (ev)=>{
      ev.preventDefault();
      if(el.classList.contains('nav-group-toggle')) return;
      const view = el.dataset.view;
      if(view==='reports') window.currentReport = el.dataset.report || 'payroll'; if(view==='requests') window.currentReq = el.dataset.req || 'advance';
      if(view==='add' && !document.getElementById('f_id').value && !pjTabOpen('add')){
        resetForm();
      }
      expandParentGroup(view);
      switchView(view);
      const scrollTarget=el.dataset.scroll;
      if(scrollTarget){
        setTimeout(()=>document.getElementById(scrollTarget)?.scrollIntoView({behavior:'smooth',block:'start'}),120);
      }
    });
  });
  document.getElementById('menuBtn').addEventListener('click', ()=>document.getElementById('sidebar').classList.toggle('open'));
  document.querySelectorAll('[data-menu]').forEach(b=>b.addEventListener('click', ()=>document.getElementById('sidebar').classList.toggle('open')));
  document.getElementById('quickAddEmployee')?.addEventListener('click',(ev)=>{
    ev.preventDefault(); ev.stopPropagation();
    try{ if(!pjTabOpen('add')) resetForm(); }catch(err){ console.error('Add employee reset error:',err); }
    try{ expandParentGroup('add'); switchView('add'); }catch(err){
      console.error('Add employee navigation error:',err);
      document.querySelectorAll('main > section[id^=\"view-\"]').forEach(sec=>sec.style.display='none');
      const section=document.getElementById('view-add'); if(section) section.style.display='';
      currentView='add';
    }
  });
  document.querySelectorAll('[data-quick-view]').forEach(btn=>btn.addEventListener('click',()=>{
    const view=btn.dataset.quickView;
    if(view==='add' && !pjTabOpen('add')) resetForm();
    expandParentGroup(view);
    switchView(view);
    const trigger=btn.dataset.quickClick;
    if(trigger) setTimeout(()=>document.getElementById(trigger)?.click(),80);
  }));
  setInterval(updateDashboardClock,1000);

  /* ===== theme ===== */
  function applyTheme(){
    let t = null;
    try{ t = localStorage.getItem(THEME_KEY); }catch(e){}
    document.documentElement.setAttribute('data-theme', t==='light' ? 'light' : 'dark');
  }
  document.getElementById('themeToggle')?.addEventListener('click', ()=>{
    const cur = document.documentElement.getAttribute('data-theme') || 'dark';
    const next = cur==='dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try{ localStorage.setItem(THEME_KEY, next); }catch(e){}
  });

  /* ===== start a fresh data cycle ===== */
  async function resetOperationalData(){
    const ok = confirm('سيتم حذف بيانات التشغيل المدخلة فقط: الموظفين، المشاريع، العقود، الحضور والانصراف، الإجراءات، التغطيات، ومعلومات الحسابات المرتبطة بها.\n\nستبقى الأقسام والوظائف والمناطق وإعدادات النظام والمذكرات والمستندات كما هي.\n\nهل تريد المتابعة؟');
    if(!ok) return;
    const ok2 = confirm('تأكيد نهائي: هل تريد بالفعل بدء دورة بيانات جديدة؟ لا يمكن التراجع عن حذف البيانات التشغيلية.');
    if(!ok2) return;
    try{
      cloudApplying = true;
      forceOperationalReset = true;
      clearTimeout(cloudSaveTimer);

      // Remove uploaded employee files that belong to the employee records being cleared.
      const oldEmployees = Array.isArray(employees) ? employees.slice() : [];
      for(const emp of oldEmployees){
        const files = emp?.files && typeof emp.files==='object' ? emp.files : {};
        for(const entry of Object.values(files)){
          if(entry?.path && window.FB?.deleteEmployeeFile){
            try{ await window.FB.deleteEmployeeFile(entry.path); }catch(err){ console.warn('Could not delete employee file:',err); }
          }
        }
      }

      employees=[];
      attendance={};
      penalties=[];
      coverage=[];
      projects=[];
      contracts=[];
      commencements=[];
      projectAccounts=[];
      settlements=[];
      empRequests=[];

      // Keep these system/setup data intact: settings, regions, departments/jobs.
      persistLocal();
      const freshState=currentState();
      if(window.FB?.saveState) await window.FB.saveState(freshState);
      applyState(freshState);
      persistLocal();

      renderRegions?.();
      renderProjects?.();
      renderDepartments?.();
      renderEmployeeTable?.();
      renderAttendanceAndPenalties?.();
      renderEmployeeFiles?.();
      switchView(currentView);
      showToast('تم بدء دورة بيانات جديدة مع الاحتفاظ بإعدادات النظام.');
    }catch(err){
      console.error('Operational data reset failed:',err);
      showToast('تعذر إكمال تصفير البيانات. تحقق من الاتصال ثم حاول مرة أخرى.');
    }finally{
      forceOperationalReset = false;
      cloudApplying = false;
    }
  }
  document.getElementById('resetDataBtn')?.addEventListener('click', resetOperationalData);
  document.getElementById('floatingLogoutBtn')?.addEventListener('click', async ()=>{
    if(!window.firebaseSignOut) return;
    if(confirm('هل تريد تسجيل الخروج من البرنامج؟')){
      try{ await window.firebaseSignOut(); }catch(err){ console.error('Logout failed:',err); showToast('تعذر تسجيل الخروج.'); }
    }
  });

  /* ===== dashboard ===== */
  function updateDashboardClock(){
    const now=new Date();
    const h=now.getHours();
    const m=String(now.getMinutes()).padStart(2,'0');
    const hour12=String((h%12)||12).padStart(2,'0');
    const ampm=h>=12?'PM':'AM';
    const clock=document.getElementById('dashClock');
    if(clock) clock.textContent=`${hour12}:${m} ${ampm}`;
    const date=document.getElementById('dashDate');
    if(date) date.textContent=now.toLocaleDateString('ar-SA-u-ca-gregory',{weekday:'long',year:'numeric',month:'long',day:'numeric'});
  }
  function renderDashboard(){
    updateDashboardClock();
    document.getElementById('statTotal').textContent = employees.length;
    const active = employees.filter(e=>employeeContractStatus(e)==='ساري').length;
    document.getElementById('statActive').textContent = active;
    const contractEmployeeIds=new Set(contracts.map(c=>c.empId).filter(Boolean));
    const noContracts=employees.filter(e=>!contractEmployeeIds.has(e.id)).length;
    document.getElementById('statNoContracts').textContent=noContracts;
    const payroll = employees.reduce((s,e)=>s+netSalary(e),0);
    document.getElementById('statPayroll').textContent = fmt(payroll);

    const expiringItems = [];
    employees.forEach(e=>{
      const ci=employeeContractInfo(e.id); const dc = daysUntil(ci.contract?.end || e.contractend);
      if(dc!==null && dc<=30) expiringItems.push({who:e.fullname, what:'انتهاء العقد', days:dc});
      const di = daysUntil(e.iddate_expiry);
      if(di!==null && di<=30) expiringItems.push({who:e.fullname, what:'انتهاء الهوية/الإقامة', days:di});
    });
    expiringItems.sort((a,b)=>a.days-b.days);
    document.getElementById('statExpiring').textContent = expiringItems.length;

    const expEl = document.getElementById('expiringList');
    if(expiringItems.length===0){
      expEl.innerHTML = '<p class="empty-note">لا توجد وثائق أو عقود تنتهي خلال 30 يوماً.</p>';
    }else{
      expEl.innerHTML = expiringItems.slice(0,8).map(it=>{
        const pillClass = it.days<0 ? 'pill-red' : it.days<=7 ? 'pill-red' : 'pill-gold';
        const label = it.days<0 ? `منتهي منذ ${Math.abs(it.days)} يوم` : `خلال ${it.days} يوم`;
        return `<div class="expiring-item"><div><div class="who">${escapeHtml(it.who)}</div><div class="what">${it.what}</div></div><span class="pill ${pillClass}">${label}</span></div>`;
      }).join('');
    }

    const depCounts = {};
    employees.forEach(e=>{ const d = e.dept||'غير محدد'; depCounts[d]=(depCounts[d]||0)+1; });
    const maxC = Math.max(1, ...Object.values(depCounts));
    const depEl = document.getElementById('depList');
    const entries = Object.entries(depCounts);
    if(entries.length===0){
      depEl.innerHTML = '<p class="empty-note">لا يوجد موظفون بعد.</p>';
    }else{
      depEl.innerHTML = entries.map(([d,c])=>`
        <div class="dep-row">
          <div class="name">${escapeHtml(d)}</div>
          <div class="bar"><i style="width:${(c/maxC*100).toFixed(0)}%"></i></div>
          <div class="count">${c}</div>
        </div>`).join('');
    }
  }

  /* ===== departments / jobs ===== */
  function departmentMap(){
    const map = {};
    departments.forEach(d=>{ map[d.name]={jobs:{}}; (d.jobs||[]).forEach(j=>map[d.name].jobs[j]=0); });
    employees.forEach(e=>{
      const dept=String(e.dept||'').trim(), job=String(e.jobtitle||'').trim(); if(!dept)return;
      if(!map[dept]) map[dept]={jobs:{}};
      if(job) map[dept].jobs[job]=(map[dept].jobs[job]||0)+1;
    });
    return map;
  }
  function renderDepartments(){
    const map=departmentMap();
    const q=(document.getElementById('deptSearch')?.value||'').trim().toLowerCase();
    const rows=[];
    Object.keys(map).sort((a,b)=>a.localeCompare(b,'ar')).forEach(dept=>{
      const jobs=Object.entries(map[dept].jobs).sort((a,b)=>a[0].localeCompare(b[0],'ar'));
      const matchesDept=!q || dept.toLowerCase().includes(q);
      const matchedJobs=jobs.filter(([job])=>matchesDept || job.toLowerCase().includes(q));
      if(!matchedJobs.length && !matchesDept)return;
      const list=matchedJobs.length?matchedJobs:[['—',0]];
      list.forEach(([job,count],idx)=>rows.push(`<tr>${idx===0?`<td rowspan="${list.length}"><strong>${escapeHtml(dept)}</strong><div class="row-actions dept-row-actions"><button class="btn btn-sm" data-dept-edit="${escapeAttr(dept)}">تعديل القسم</button><button class="btn btn-sm btn-danger" data-dept-del="${escapeAttr(dept)}">حذف القسم</button></div></td>`:''}<td>${escapeHtml(job)}</td><td>${count}</td><td><div class="row-actions">${job!=='—'?`<button class="btn btn-sm" data-job-edit="${escapeAttr(dept)}" data-job="${escapeAttr(job)}">تعديل</button><button class="btn btn-sm btn-danger" data-job-del="${escapeAttr(dept)}" data-job="${escapeAttr(job)}">حذف</button>`:''}</div></td></tr>`));
    });
    const body=document.getElementById('departmentsTableBody'); if(body)body.innerHTML=rows.join('');
    const badge=document.getElementById('deptSummaryCount'); if(badge)badge.textContent=`${departments.length} قسم`;
    const empty=document.getElementById('departmentsEmptyNote'); if(empty)empty.style.display=rows.length?'none':'';
    body?.querySelectorAll('[data-job-del]').forEach(b=>b.onclick=()=>{
      const d=departments.find(x=>normalizeDepartmentName(x.name)===normalizeDepartmentName(b.dataset.jobDel)); if(!d)return;
      if(confirm(`حذف الوظيفة "${b.dataset.job}" من قسم "${d.name}"؟`)){
        d.jobs=(d.jobs||[]).filter(j=>normalizeJobName(j)!==normalizeJobName(b.dataset.job));
        saveDepartments(); renderDepartments(); refreshDepartmentJobSelects(); refreshEmployeeProjectSelect(document.getElementById('f_region')?.value||'');
      }
    });
    body?.querySelectorAll('[data-job-edit]').forEach(b=>b.onclick=()=>{
      const d=departments.find(x=>normalizeDepartmentName(x.name)===normalizeDepartmentName(b.dataset.jobEdit)); if(!d)return;
      const form=document.getElementById('departmentForm');
      form.reset();
      form.dataset.editMode='job';
      document.getElementById('departmentEditorMode').value='job';
      document.getElementById('departmentEditor').style.display='';
      document.getElementById('departmentEditorTitle').textContent='تعديل وظيفة';
      document.getElementById('departmentId').value=d.id||'';
      document.getElementById('departmentOldJob').value=b.dataset.job||'';
      document.getElementById('departmentName').value=d.name||'';
      document.getElementById('departmentJob').value=b.dataset.job||'';
      document.getElementById('departmentNameField').style.display='none';
      document.getElementById('jobDepartmentField').style.display='';
      document.getElementById('departmentJobField').style.display='';
      // نعبّئ قائمة الأقسام ونحدد قسم هذه الوظيفة الحالي، وإلا يظهر الحقل
      // فارغاً ويطلب اختيار القسم رغم أنه معروف بالفعل (تعديل وظيفة).
      const deptSelect=document.getElementById('jobDepartmentSelect');
      const depts=uniqueDepts();
      deptSelect.innerHTML='<option value="">اختر القسم</option>'+depts.map(x=>`<option value="${escapeAttr(x)}">${escapeHtml(x)}</option>`).join('');
      deptSelect.value=depts.find(x=>normalizeDepartmentName(x)===normalizeDepartmentName(d.name))||'';
    });
    body?.querySelectorAll('[data-dept-edit]').forEach(b=>b.onclick=()=>{
      const d=departments.find(x=>normalizeDepartmentName(x.name)===normalizeDepartmentName(b.dataset.deptEdit)); if(!d)return;
      const form=document.getElementById('departmentForm');
      form.reset();
      form.dataset.editMode='department';
      document.getElementById('departmentEditorMode').value='department';
      document.getElementById('departmentEditor').style.display='';
      document.getElementById('departmentEditorTitle').textContent='تعديل القسم';
      document.getElementById('departmentId').value=d.id||'';
      document.getElementById('departmentOldJob').value='';
      document.getElementById('departmentName').value=d.name||'';
      document.getElementById('departmentJob').value='';
      document.getElementById('departmentNameField').style.display='';
      document.getElementById('jobDepartmentField').style.display='none';
      document.getElementById('departmentJobField').style.display='';
    });
    body?.querySelectorAll('[data-dept-del]').forEach(b=>b.onclick=()=>{
      const i=departments.findIndex(x=>normalizeDepartmentName(x.name)===normalizeDepartmentName(b.dataset.deptDel)); if(i<0)return;
      const d=departments[i];
      if(confirm(`حذف القسم "${d.name}" وجميع وظائفه؟`)){
        departments.splice(i,1);
        saveDepartments(); renderDepartments(); refreshDepartmentJobSelects(); refreshEmployeeProjectSelect(document.getElementById('f_region')?.value||'');
      }
    });
  }

  function prepareDepartmentEditor(mode='department', deptName='', jobName=''){
    const form=document.getElementById('departmentForm');
    const editor=document.getElementById('departmentEditor');
    if(!form||!editor)return;
    form.reset();
    form.dataset.editMode=mode;
    document.getElementById('departmentEditorMode').value=mode;
    document.getElementById('departmentId').value='';
    document.getElementById('departmentOldJob').value=jobName||'';
    const nameField=document.getElementById('departmentNameField');
    const deptField=document.getElementById('jobDepartmentField');
    const jobField=document.getElementById('departmentJobField');
    const deptSelect=document.getElementById('jobDepartmentSelect');
    if(mode==='job'){
      document.getElementById('departmentEditorTitle').textContent='إضافة وظيفة جديدة';
      nameField.style.display='none';
      deptField.style.display='';
      jobField.style.display='';
      const depts=uniqueDepts();
      deptSelect.innerHTML='<option value="">اختر القسم</option>'+depts.map(d=>`<option value="${escapeAttr(d)}">${escapeHtml(d)}</option>`).join('');
      deptSelect.value=deptName||'';
      document.getElementById('departmentJob').value=jobName||'';
    }else{
      document.getElementById('departmentEditorTitle').textContent='إضافة قسم جديد';
      nameField.style.display='';
      deptField.style.display='none';
      jobField.style.display='';
      document.getElementById('departmentName').value=deptName||'';
      document.getElementById('departmentJob').value=jobName||'';
    }
    editor.style.display='';
  }

  document.getElementById('deptSearch')?.addEventListener('input',renderDepartments);
  document.getElementById('addDepartmentBtn')?.addEventListener('click',()=>prepareDepartmentEditor('department'));
  document.getElementById('addJobBtn')?.addEventListener('click',()=>{
    if(!uniqueDepts().length){showToast('أضف قسمًا أولًا ثم أضف الوظيفة');return;}
    prepareDepartmentEditor('job');
  });
  document.getElementById('addDepartmentFromEmployeeBtn')?.addEventListener('click',()=>{
    document.getElementById('departmentForm')?.setAttribute('data-return-to','add');
    switchView('departments');
    setTimeout(()=>document.getElementById('addDepartmentBtn')?.click(),50);
  });
  document.getElementById('cancelDepartmentBtn')?.addEventListener('click',()=>{
    const form=document.getElementById('departmentForm');
    form?.removeAttribute('data-edit-mode');
    document.getElementById('departmentEditor').style.display='none';
  });
  document.getElementById('departmentForm')?.addEventListener('submit',ev=>{
    ev.preventDefault();
    const form=document.getElementById('departmentForm');
    const mode=form.dataset.editMode || document.getElementById('departmentEditorMode').value || 'department';
    const id=document.getElementById('departmentId').value;
    const oldJob=document.getElementById('departmentOldJob').value.trim();
    const name=document.getElementById('departmentName').value.trim();
    const job=document.getElementById('departmentJob').value.trim();
    const selectedDept=document.getElementById('jobDepartmentSelect')?.value.trim()||'';

    if(mode==='job'){
      if(!selectedDept){showToast('اختر القسم أولًا');return;}
      if(!job){showToast('اكتب اسم الوظيفة');return;}
      const d=departments.find(x=>normalizeDepartmentName(x.name)===normalizeDepartmentName(selectedDept));
      if(!d){showToast('القسم المحدد غير موجود');return;}
      d.jobs=d.jobs||[];
      const normalizedOld=normalizeJobName(oldJob);
      if(normalizedOld)d.jobs=d.jobs.filter(j=>normalizeJobName(j)!==normalizedOld);
      if(d.jobs.some(j=>normalizeJobName(j)===normalizeJobName(job))){showToast('هذه الوظيفة موجودة بالفعل في القسم');return;}
      d.jobs.push(job);
      saveDepartments(); renderDepartments(); refreshDepartmentJobSelects(); refreshEmployeeProjectSelect(document.getElementById('f_region')?.value||'');
      form.reset(); form.removeAttribute('data-edit-mode'); document.getElementById('departmentEditor').style.display='none';
      showToast(oldJob?'تم تعديل الوظيفة':'تمت إضافة الوظيفة');
      return;
    }

    if(!name){showToast('اكتب اسم القسم');return;}
    let d=departments.find(x=>x.id===id)||departments.find(x=>normalizeDepartmentName(x.name)===normalizeDepartmentName(name));
    const oldName=d?.name||'';
    if(!d){d={id:'d'+Date.now(),name,jobs:[]};departments.push(d);}
    else{
      if(departments.some(x=>x!==d && normalizeDepartmentName(x.name)===normalizeDepartmentName(name))){showToast('اسم القسم موجود بالفعل');return;}
      d.name=name; d.jobs=d.jobs||[];
    }
    if(job && !d.jobs.some(j=>normalizeJobName(j)===normalizeJobName(job)))d.jobs.push(job);
    saveDepartments(); renderDepartments(); refreshDepartmentJobSelects(); refreshEmployeeProjectSelect(document.getElementById('f_region')?.value||'');
    const returnToAdd=form.getAttribute('data-return-to');
    form.removeAttribute('data-return-to'); form.removeAttribute('data-edit-mode');
    form.reset(); document.getElementById('departmentEditor').style.display='none';
    if(returnToAdd==='add'){
      switchView('add');
      refreshDepartmentJobSelects(name,'');
      document.getElementById('f_dept').value=name;
      refreshDepartmentJobSelects(name,'');
    }
    showToast(oldName?'تم تعديل القسم':'تم حفظ القسم والوظيفة');
  });

  function normalizeDepartmentName(v){ return String(v||'').replace(/\s+/g,' ').trim(); }
  function normalizeJobName(v){ return String(v||'').replace(/\s+/g,' ').trim(); }
  function departmentsJobsSource(){
    // نفس المصدر الذي يُعرض فعليًا في تبويب «الأقسام والوظائف».
    // departmentMap يجمع وظائف سجلات الأقسام + الوظائف الموجودة في الموظفين،
    // لذلك لن تختفي وظيفة مثل «حارس أمن» من قائمة الموظف إذا كانت ظاهرة في التبويب.
    return departmentMap();
  }
  function uniqueDepts(){
    const map=departmentsJobsSource();
    return Object.keys(map).map(normalizeDepartmentName).filter(Boolean)
      .filter((d,i,a)=>a.indexOf(d)===i)
      .sort((a,b)=>a.localeCompare(b,'ar'));
  }
  function jobsForDepartment(deptName){
    const target=normalizeDepartmentName(deptName);
    if(!target) return [];
    const map=departmentsJobsSource();
    const sourceDept=Object.keys(map).find(d=>normalizeDepartmentName(d)===target);
    if(!sourceDept) return [];
    return Object.keys(map[sourceDept]?.jobs||{})
      .map(normalizeJobName).filter(Boolean)
      .filter((j,i,a)=>a.indexOf(j)===i)
      .sort((a,b)=>a.localeCompare(b,'ar'));
  }
  function refreshDepartmentJobSelects(selectedDept='', selectedJob=''){
    const deptSel=document.getElementById('f_dept'), jobSel=document.getElementById('f_jobtitle');
    if(!deptSel||!jobSel) return;
    const wantedDept=normalizeDepartmentName(selectedDept || deptSel.value);
    const wantedJob=normalizeJobName(selectedJob || jobSel.value);
    const depts=uniqueDepts();
    deptSel.innerHTML='<option value="">اختر القسم / الإدارة</option>'+depts.map(d=>`<option value="${escapeAttr(d)}">${escapeHtml(d)}</option>`).join('');
    deptSel.value=depts.find(d=>normalizeDepartmentName(d)===wantedDept)||'';
    const jobs=jobsForDepartment(deptSel.value);
    jobSel.innerHTML='<option value="">اختر الوظيفة</option>'+jobs.map(j=>`<option value="${escapeAttr(j)}">${escapeHtml(j)}</option>`).join('');
    jobSel.value=jobs.find(j=>normalizeJobName(j)===wantedJob)||'';
  }
  function refreshDeptFilterOptions(){ const sel=document.getElementById('filterDept'); if(!sel)return; const cur=sel.value; sel.innerHTML='<option value="">كل الأقسام</option>'+uniqueDepts().map(d=>`<option>${escapeHtml(d)}</option>`).join(''); sel.value=cur; }

  /* ===== all employees ===== */
  function lastWageTotal(e){
    const n=v=>Number(v)||0;
    return n(e.basicsalary)+n(e.housing)+n(e.transport)+n(e.otherallow);
  }
  function employeeCommencementInfo(e){
    const list=commencements.filter(c=>c && c.empId===e.id && String(c.project||'').trim()===String(e.project||'').trim());
    return pickLatestCommencement(list);
  }
  function employeeCommencementStatus(e){ return employeeCommencementInfo(e) ? 'مباشر' : 'غير مباشر'; }
  function employeeAlertList(e){
    const today=new Date(); today.setHours(0,0,0,0);
    const problems=[];
    if(e.iddate_expiry){const d=new Date(e.iddate_expiry+'T00:00:00'); if(!Number.isNaN(d.getTime()) && d<=today) problems.push('الإقامة منتهية');}
    if(!employeeContractInfo(e.id).contract) problems.push('لا يوجد عقد');
    if(!employeeCommencementInfo(e)) problems.push('لا توجد مباشرة عمل');
    return problems;
  }
  function renderAllEmployeeProjectFilter(){
    const sel=document.getElementById('allEmployeesProjectFilter'); if(!sel)return;
    const cur=sel.value;
    const vals=uniqueSorted(employees.map(e=>e.project).filter(Boolean));
    sel.innerHTML='<option value="">كل المشاريع</option>'+vals.map(v=>`<option value="${escapeAttr(v)}">${escapeHtml(v)}</option>`).join('');
    sel.value=vals.includes(cur)?cur:'';
  }
  // الحالات السارية اليوم للموظف (مفاتيح الحالات). لا شيء = على رأس العمل
  function empActiveStatusKeys(e){
    const td=todayISO();
    return empStatusPeriods(e).filter(p=>(!p.from||stEff(p)<=td) && (!p.to||p.to>=td)).map(p=>p.k);
  }
  function renderAllEmployeeStatusFilter(){
    const sel=document.getElementById('allEmployeesStatusFilter'); if(!sel) return;
    const cur=sel.value, cnt={}; let onDuty=0;
    employees.forEach(e=>{ const ks=empActiveStatusKeys(e); if(!ks.length) onDuty++; ks.forEach(k=>cnt[k]=(cnt[k]||0)+1); });
    sel.innerHTML='<option value="">كل الحالات</option><option value="__duty">على رأس العمل ('+onDuty+')</option>'
      +EMP_STATUS_LIST.map(s=>`<option value="${escapeAttr(s.k)}">${escapeHtml(s.label)} (${cnt[s.k]||0})</option>`).join('');
    sel.value=[...sel.options].some(o=>o.value===cur)?cur:'';
  }
  const allEmpIbanOpen=new Set();
  function allEmpIbanSubRow(e){
    const list=employeeIbanList(e), hist=employeeIbanHistory(e);
    const rows=list.map(x=>{
      const isActive=x.iban===e.iban;
      const h=[...hist].filter(z=>z.iban===x.iban).sort((a,b)=>String(a.from||'').localeCompare(String(b.from||''))).pop();
      const since=isActive?(h&&h.from?`مفعّل من ${fmtDMY(h.from)}`:'الآيبان الأصلي'):'';
      return `<tr class="${isActive?'iban-active':''}"><td><input type="checkbox" class="iban-active-cb" data-emp="${escapeAttr(e.id)}" data-iban="${escapeAttr(x.iban)}" ${isActive?'checked':''} title="الآيبان المفعّل"></td>
        <td>${escapeHtml(x.bankname||'—')}</td><td class="mono">${escapeHtml(x.iban)}</td><td class="mono">${escapeHtml(x.accountno||'—')}</td><td class="mono">${escapeHtml(x.bankcode||'—')}</td>
        <td>${since?`<span class="pill pill-gray">${escapeHtml(since)}</span>`:''}</td>
        <td><button type="button" class="btn btn-sm btn-danger iban-del" data-emp="${escapeAttr(e.id)}" data-iban="${escapeAttr(x.iban)}">حذف</button></td></tr>`;
    }).join('')||'<tr><td colspan="7" class="empty-note">لا توجد آيبانات مضافة.</td></tr>';
    return `<tr class="iban-sub-row" data-sub="${escapeAttr(e.id)}"><td colspan="19"><div class="iban-sub-box"><div class="iban-sub-title">آيبانات ${escapeHtml(e.fullname||'')} — علّم على الآيبان المفعّل ليصبح الافتراضي من التاريخ الذي تدخله، وما قبله يبقى على الآيبان السابق</div>
      <table class="iban-sub-table"><thead><tr><th>مفعّل</th><th>اسم البنك</th><th>رقم الآيبان</th><th>رقم الحساب</th><th>رمز البنك</th><th>الحالة</th><th></th></tr></thead><tbody>${rows}</tbody></table><button type="button" class="btn btn-sm btn-ghost iban-add" data-emp="${escapeAttr(e.id)}">+ إضافة آيبان</button></div></td></tr>`;
  }
  function setActiveIban(empId, iban){
    const e=employees.find(x=>x.id===empId); if(!e) return;
    const item=employeeIbanList(e).find(x=>x.iban===iban); if(!item) return;
    if(e.iban===iban){ showToast('هذا هو الآيبان المفعّل حالياً — فعّل آيبان آخر لتغييره'); renderAllEmployees(); return; }
    const today=String(prompt('تاريخ تفعيل الآيبان (سنة-شهر-يوم)',todayISO())||'').trim();
    if(!/^\d{4}-\d{2}-\d{2}$/.test(today)||isNaN(Date.parse(today))){ showToast('لم يتم التفعيل: التاريخ غير صحيح'); renderAllEmployees(); return; }
    const hist=employeeIbanHistory(e).filter(x=>x.from!==today);
    hist.push({iban:item.iban,bankname:item.bankname,accountno:item.accountno,bankcode:item.bankcode,from:today});
    if(!Array.isArray(e.ibans)||!e.ibans.length) e.ibans=employeeIbanList(e);
    if(item.type){ e.bankAccountType=item.type; e.delegate_name=item.delegate_name; e.delegate_id=item.delegate_id; }
    e.ibanHistory=hist; e.iban=item.iban; e.bankname=item.bankname; e.accountno=item.accountno; e.bankcode=item.iban.slice(4,6);
    saveEmployees(); renderAllEmployees();
    showToast('تم تفعيل الآيبان كافتراضي من تاريخ '+fmtDMY(today));
  }
  function deleteEmployeeIban(empId, iban){
    const e=employees.find(x=>x.id===empId); if(!e) return;
    if(e.iban===iban){ showToast('لا يمكن حذف الآيبان المفعّل — فعّل آيبان آخر أولاً'); return; }
    if(!confirm('هل تريد حذف هذا الآيبان؟')) return;
    e.ibans=employeeIbanList(e).filter(x=>x.iban!==iban);
    if(!e.ibanHistory) e.ibanHistory=employeeIbanHistory(e);
    saveEmployees(); renderAllEmployees();
  }
  document.getElementById('allEmployeesTableBody')?.addEventListener('click',ev=>{
    const t=ev.target.closest('.iban-toggle');
    if(t){ const id=t.dataset.id; if(allEmpIbanOpen.has(id)) allEmpIbanOpen.delete(id); else allEmpIbanOpen.add(id); renderAllEmployees(); return; }
const add=ev.target.closest('.iban-add'); if(add){ loadIntoForm(add.dataset.emp); switchView('add'); document.querySelector('[data-tab="bank"]')?.click(); addExtraIbanRow(); return; }
    const del=ev.target.closest('.iban-del'); if(del){ deleteEmployeeIban(del.dataset.emp, del.dataset.iban); return; }
  });
  document.getElementById('allEmployeesTableBody')?.addEventListener('change',ev=>{
    const cb=ev.target.closest('.iban-active-cb'); if(!cb) return;
    setActiveIban(cb.dataset.emp, cb.dataset.iban);
  });
  function renderAllEmployees(){
    renderAllEmployeeProjectFilter(); renderAllEmployeeStatusFilter();
    const q=(document.getElementById('allEmployeesSearch')?.value||'').trim().toLowerCase();
    const project=document.getElementById('allEmployeesProjectFilter')?.value||'';
    const stF=document.getElementById('allEmployeesStatusFilter')?.value||'';
    const list=employees.filter(e=>{
      if(project && String(e.project||'')!==project)return false;
      if(stF){ const ks=empActiveStatusKeys(e); if(stF==='__duty'?ks.length:!ks.includes(stF)) return false; }
      if(q){const hay=[e.fullname,e.empcode,e.jobtitle,e.project,e.idnum].join(' ').toLowerCase();if(!hay.includes(q))return false;}
      return true;
    });
    const count=document.getElementById('allEmpCount'); if(count) count.textContent=`${employees.length} موظف${q||project||stF?' — '+list.length+' مطابق':''}`;
    const body=document.getElementById('allEmployeesTableBody'); if(!body)return;
    document.getElementById('allEmployeesEmpty').style.display=list.length?'none':'';
    body.innerHTML=list.map(e=>{
      const cs=employeeContractStatus(e), comm=employeeCommencementStatus(e);
      const contractBtn=cs==='ساري'?' <span class="status-badge status-ساري">ساري</span>':'<button class="btn btn-sm btn-primary all-employee-add-contract" data-id="'+escapeAttr(e.id)+'">إضافة عقد</button>';
      const commBtn=comm==='مباشر'?' <span class="status-badge status-ساري">مباشر</span>':'<button class="btn btn-sm btn-primary all-employee-add-comm" data-id="'+escapeAttr(e.id)+'">إضافة مباشرة</button>';
      const startD=commencementForEmployee(e.id)?.startDate, stTxt=empStatusInfo(e).text||'على رأس العمل';
      return `<tr data-id="${escapeAttr(e.id)}" class="all-employee-row">
        <td><b>${escapeHtml(e.fullname||'—')}</b>${e.linkedEmpId?' <span class="pill pill-amber">تعيين إضافي</span>':''}</td>
        <td class="mono">${escapeHtml(e.empcode||'—')}</td>
        <td class="mono">${escapeHtml(e.idnum||'—')}</td>
        <td>${escapeHtml(e.nationality||'—')}</td>
        <td class="mono" dir="ltr">${escapeHtml(e.phone||'—')}</td>
        <td>${escapeHtml(e.region||'—')}</td>
        <td>${escapeHtml(e.project||'—')}</td>
        <td>${escapeHtml(e.jobtitle||'—')}</td>
        <td class="mono">${startD?fmtDMY(startD):'—'}</td>
        <td>${contractBtn}</td>
        <td>${commBtn}</td>
        <td>${escapeHtml(stTxt)}</td>
        <td class="mono">${fmt(Number(e.basicsalary)||0)}</td>
        <td class="mono">${fmt(Number(e.housing)||0)}</td>
        <td class="mono">${fmt(Number(e.transport)||0)}</td>
        <td class="mono">${fmt(Number(e.otherallow)||0)}</td>
        <td class="mono"><b>${fmt(lastWageTotal(e))} ﷼</b></td>
        <td><div class="row-actions"><button class="btn btn-sm btn-ghost all-employee-view" data-id="${escapeAttr(e.id)}">معاينة</button><button class="btn btn-sm btn-ghost all-employee-edit" data-id="${escapeAttr(e.id)}">تعديل</button><button class="btn btn-sm btn-ghost iban-toggle${allEmpIbanOpen.has(e.id)?' on':''}" data-id="${escapeAttr(e.id)}" title="عرض الآيبانات">الآيبانات (${employeeIbanList(e).length})</button></div></td>
        <td><button class="btn btn-sm btn-primary all-employee-add-project" data-id="${escapeAttr(e.id)}" title="إضافة الموظف على مشروع آخر براتب وحضور ومسير مستقلين">تعيين جديد</button></td>
      </tr>${allEmpIbanOpen.has(e.id)?allEmpIbanSubRow(e):''}`;
    }).join('') || '';
  }
  document.getElementById('allEmployeesSearch')?.addEventListener('input',renderAllEmployees);
  document.getElementById('allEmployeesProjectFilter')?.addEventListener('change',renderAllEmployees);
  document.getElementById('allEmployeesStatusFilter')?.addEventListener('change',renderAllEmployees);
  document.getElementById('allEmployeesTableBody')?.addEventListener('click',e=>{
    const row=e.target.closest('tr[data-id]'); if(!row)return; const id=row.dataset.id;
    if(e.target.closest('.all-employee-add-project')){ const emp=employees.find(x=>String(x.id)===String(id)); if(emp) openAddProjectDialog(emp); return; }
    if(e.target.closest('.all-employee-add-contract')){
      expandParentGroup('contracts'); switchView('contracts');
      setTimeout(()=>{const sel=document.getElementById('contract_emp');if(sel){sel.value=id;sel.dispatchEvent(new Event('change'));}},80);return;
    }
    if(e.target.closest('.all-employee-add-comm')){
      const emp=employees.find(x=>x.id===id); expandParentGroup('commencements'); switchView('commencements');
      setTimeout(()=>{const ps=document.getElementById('comm_project'), es=document.getElementById('comm_employee'); if(ps){ps.value=emp?.project||'';ps.dispatchEvent(new Event('change'));} setTimeout(()=>{if(es){es.value=id;es.dispatchEvent(new Event('change'));}},60);},80);return;
    }
    if(e.target.closest('.all-employee-view')){openProfile(id);return;}
    if(e.target.closest('.all-employee-edit')){loadIntoForm(id);switchView('add');return;}
  });
  document.getElementById('allEmployeesTableBody')?.addEventListener('dblclick',e=>{const row=e.target.closest('tr[data-id]');if(row)openProfile(row.dataset.id);});

  /* ===== employees table ===== */
  function renderEmployeeTable(){
    refreshDeptFilterOptions();
    const q = (document.getElementById('searchInput').value||'').trim().toLowerCase();
    const fd = document.getElementById('filterDept').value;
    const fs = document.getElementById('filterStatus').value;
    let list = employees.filter(e=>{
      if(fd && e.dept!==fd) return false;
      if(fs && employeeContractStatus(e)!==fs) return false;
      if(q){
        const hay = [e.fullname,e.idnum,e.empcode,e.jobtitle].join(' ').toLowerCase();
        if(!hay.includes(q)) return false;
      }
      return true;
    });
    document.getElementById('empCount').textContent = `${employees.length} موظف${fd||fs||q ? ' — ' + list.length + ' مطابق' : ''}`;
    const body = document.getElementById('empTableBody');
    document.getElementById('empEmptyNote').style.display = list.length ? 'none' : '';
    body.innerHTML = list.map(e=>{
      const contractStatus=employeeContractStatus(e); const statusClass = 'status-' + contractStatus.replace(/\s+/g,'_');
      return `<tr data-id="${e.id}">
        <td><div class="emp-name-cell"><div class="avatar">${escapeHtml(initials(e.fullname))}</div><div class="emp-name"><b>${escapeHtml(e.fullname||'—')}</b><span>${escapeHtml(e.idnum||'')}</span></div></div></td>
        <td>${escapeHtml(e.dept||'—')}</td>
        <td>${escapeHtml(e.jobtitle||'—')}</td>
        <td><span class="status-badge ${statusClass}">${escapeHtml(contractStatus)}</span></td>
        <td class="mono">${fmt(e.basicsalary)}</td>
        <td><div class="row-actions">
          <button class="btn icon-btn btn-ghost" data-act="view" title="عرض">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/></svg>
          </button>
          <button class="btn icon-btn btn-ghost" data-act="edit" title="تعديل">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.1 2.1 0 013 3L12 15l-4 1 1-4z"/></svg>
          </button>
          ${contractStatus==='بدون عقد'?`<button class="btn btn-sm btn-primary add-contract-employee" data-act="add-contract" title="إضافة عقد">إضافة عقد</button>`:''}
        </div></td>
      </tr>`;
    }).join('');
    body.querySelectorAll('tr').forEach(tr=>{
      tr.addEventListener('click', (ev)=>{
        const id = tr.dataset.id;
        const act = ev.target.closest('[data-act]')?.dataset.act;
        if(act==='edit'){ loadIntoForm(id); switchView('add'); }
        else if(act==='add-contract'){ switchView('contracts'); setTimeout(()=>{ const sel=document.getElementById('contract_emp'); if(sel){sel.value=id; sel.dispatchEvent(new Event('change'));} },80); }
        else{ openProfile(id); }
      });
    });
  }
  ['searchInput','filterDept','filterStatus'].forEach(id=>{
    document.getElementById(id).addEventListener('input', renderEmployeeTable);
    document.getElementById(id).addEventListener('change', renderEmployeeTable);
  });

  /* ===== profile drawer ===== */
  function openProfile(id){
    const e = employees.find(x=>x.id===id);
    if(!e) return;
    currentProfileId = id;
    const net = netSalary(e);
    const alerts = employeeAlertList(e);
    document.getElementById('profileBody').innerHTML = `
      <div class="profile-head">
        <div class="profile-avatar">${escapeHtml(initials(e.fullname))}</div>
        <div><h2>${escapeHtml(e.fullname||'—')}</h2><p>${escapeHtml(e.jobtitle||'—')} · ${escapeHtml(e.dept||'—')}</p></div>
      </div>
      <div class="info-block">
        <h4>التنبيهات</h4>
        ${alerts.length
          ? `<div class="profile-alerts-list">${alerts.map(a=>`<span class="project-employee-alert">⚠ ${escapeHtml(a)}</span>`).join('')}</div>`
          : `<div class="project-alert-ok">✓ لا توجد تنبيهات على هذا الموظف.</div>`}
      </div>
      <div class="info-block">
        <h4>البيانات الشخصية</h4>
        <div class="info-grid">
          ${infoItem('رقم الهوية / الإقامة', e.idnum, true)}
          ${infoItem('الجنسية', e.nationality)}
          ${infoItem('تاريخ الميلاد', e.dob)}
          ${infoItem('الجنس', e.gender)}
          ${infoItem('تاريخ إصدار الهوية', e.iddate_issue)}
          ${infoItem('تاريخ انتهاء الهوية', e.iddate_expiry)}
          ${infoItem('مكان الإصدار', e.idplace)}
          ${infoItem('رقم الهاتف', e.phone, true)}
          ${infoItem('البريد الإلكتروني', e.email, true)}
          ${infoItem('العنوان', e.address)}
          ${infoItem('جهة الطوارئ', e.emname ? (e.emname + (e.emphone? ' — '+e.emphone : '')) : '')}
        </div>
      </div>
      <div class="info-block">
        <h4>البيانات الوظيفية</h4>
        <div class="info-grid">
          ${infoItem('الرقم الوظيفي', e.empcode, true)}
          ${infoItem('تاريخ المباشرة', commencementForEmployee(e.id)?.startDate||e.startdate)}
          ${infoItem('حالة العقد', employeeContractStatus(e))}
          ${infoItem('نوع العقد', employeeContractInfo(e.id).contract?.type || '')}
          ${infoItem('مدة العقد', employeeContractInfo(e.id).contract?.duration ? employeeContractInfo(e.id).contract.duration+' شهر' : '')}
          ${infoItem('تاريخ انتهاء العقد', employeeContractInfo(e.id).contract?.end || '')}
        </div>
      </div>
      <div class="info-block">
        <h4>الرواتب والماليات</h4>
        <div class="info-grid">
          ${infoItem('الراتب الأساسي', fmt(e.basicsalary))}
          ${infoItem('بدل السكن', fmt(e.housing))}
          ${infoItem('بدل المواصلات', fmt(e.transport))}
          ${infoItem('بدلات أخرى', fmt(e.otherallow))}
          ${infoItem('التأمينات الاجتماعية', fmt(e.gosi))}
          ${infoItem('استقطاعات أخرى', fmt(e.otherded))}
          ${infoItem('اسم البنك', e.bankname)}
          ${infoItem('رقم الآيبان', e.iban, true)}
        </div>
        <div class="salary-total"><span class="k">صافي الراتب الشهري</span><span class="v">${fmt(net)} ﷼</span></div>
      </div>
    `;
    document.getElementById('profileOverlay').classList.add('open');
  }
  function infoItem(label, value, mono){
    return `<div class="info-item"><div class="k">${escapeHtml(label)}</div><div class="v${mono?' mono':''}">${value ? escapeHtml(String(value)) : '—'}</div></div>`;
  }
  document.getElementById('profileCloseBtn').addEventListener('click', ()=>document.getElementById('profileOverlay').classList.remove('open'));
  document.getElementById('profileOverlay').addEventListener('click', (e)=>{ if(e.target.id==='profileOverlay') e.currentTarget.classList.remove('open'); });
  document.getElementById('profileEditBtn').addEventListener('click', ()=>{
    document.getElementById('profileOverlay').classList.remove('open');
    loadIntoForm(currentProfileId);
    switchView('add');
  });
  document.getElementById('profileDeleteBtn').addEventListener('click', ()=>{
    pendingDeleteId = currentProfileId;
    document.getElementById('confirmOverlay').classList.add('open');
  });

  /* ===== delete confirm ===== */
  document.getElementById('confirmDeleteNo').addEventListener('click', ()=>{ document.getElementById('confirmOverlay').classList.remove('open'); pendingDeleteId=null; });
  document.getElementById('confirmOverlay').addEventListener('click', (e)=>{ if(e.target.id==='confirmOverlay'){ e.currentTarget.classList.remove('open'); pendingDeleteId=null; } });
  document.getElementById('confirmDeleteYes').addEventListener('click', ()=>{
    if(pendingDeleteId){
      employees = employees.filter(e=>e.id!==pendingDeleteId);
      saveEmployees();
      showToast('تم حذف بيانات الموظف');
    }
    document.getElementById('confirmOverlay').classList.remove('open');
    document.getElementById('profileOverlay').classList.remove('open');
    pendingDeleteId = null;
    if(currentView==='employees') renderEmployeeTable();
    if(currentView==='dashboard') renderDashboard();
    if(currentView==='reports') renderReports();
  });

  /* ===== form ===== */
  const SAUDI_REGIONS = ['مكة المكرمة','المدينة المنورة','الرياض','القصيم','المنطقة الشرقية','عسير','تبوك','حائل','الحدود الشمالية','جازان','نجران','الباحة','الجوف'];
  const REGION_CODES = {
    'مكة المكرمة':'MAK','جدة':'JED','الطائف':'TAI','الرياض':'RIY','المدينة المنورة':'MED','القصيم':'QAS','المنطقة الشرقية':'EAS','الدمام':'DAM','الخبر':'KHO','الظهران':'DHA','الهفوف':'HOF','الأحساء':'AHS','القطيف':'QAT','عسير':'ASI','أبها':'ABH','خميس مشيط':'KHA','تبوك':'TAB','حائل':'HAI','الحدود الشمالية':'NOR','عرعر':'ARA','جازان':'JAZ','نجران':'NAJ','الباحة':'BAH','الجوف':'JOU','سكاكا':'SAK','بريدة':'BUR','عنيزة':'UNA','الرس':'RAS','ينبع':'YAN','رابغ':'RAB','القنفذة':'QUN'
  };
  const NATIONALITIES = [
    'سعودي','إماراتي','بحريني','كويتي','عُماني','قطري','مصري','أردني','فلسطيني','سوري','لبناني','عراقي','يمني','سوداني','ليبي','تونسي','جزائري','مغربي','موريتاني','صومالي','جيبوتي','قمري','تشادي','إريتري','إثيوبي','جنوب سوداني','نيجيري','غانا','سنغالي','غيني','غيني بيساوي','سيراليوني','ليبيري','غامبي','مالي','نيجري','بوركيني','توغولي','بِنيني','ساحل العاج','كاميروني','أوغندي','كينِي','تنزاني','رواندي','بوروندي','زيمبابوي','زامبي','موزمبيقي','ناميبي','بوتسواني','جنوب أفريقي','مالاوي','مدغشقري','موريشي','نيبالي','هندي','باكستاني','بنغلاديشي','أفغاني','إيراني','تركي','أذربيجاني','أوزبكي','كازاخستاني','طاجيكي','تركماني','قرغيزستاني','روسي','أوكراني','بيلاروسي','جورجي','أرميني','ألباني','بوسني','كرواتي','صربي','سلوفيني','سلوفاكي','تشيكي','بولندي','روماني','بلغاري','مولدوفي','مجري','نمساوي','ألماني','سويسري','فرنسي','بلجيكي','هولندي','لوكسمبورغي','بريطاني','أيرلندي','إسباني','برتغالي','إيطالي','مالطي','يوناني','قبرصي','دنماركي','سويدي','نرويجي','فنلندي','آيسلندي','إستوني','لاتفي','ليتواني','كندي','أمريكي','مكسيكي','كوبي','جامايكي','هايتي','دومينيكاني','كوستاريكي','بنمي','كولومبي','فنزويلي','إكوادوري','بيروفي','بوليفي','تشيلي','أرجنتيني','برازيلي','أوروغوياني','باراغواياني','أسترالي','نيوزيلندي','صيني','ياباني','كوري جنوبي','كوري شمالي','منغولي','تايلاندي','فيتنامي','فلبيني','إندونيسي','ماليزي','سنغافوري','بروناي','ميانماري','كمبودي','لاوسي','بنغالي','سريلانكي','بوتاني','مالديفي','نيكاراغوي','هندوراسي','سلفادوري','غواتيمالي','بورمي','تايواني','منغولي','إسرائيلي','فاتيكان','فلسطيني','باهاماسي','باربادوسي','ترينيدادي وتوباغوني','دومينيكي','غرينادي','سانت لوسي','سانت فنسنت والغرينادين','أنتيغوي وبربودي','سانت كيتس ونيفيس','بليزي','سورينامي','غياني','غوياني','باهامي','ساموي','تونغي','فيجي','فانواتوي','بابوا غينيا الجديدة','ميكرونيزي','جزر مارشال','بالاوي','ناوروي','كيريباتي','توفالوي','أندوري','موناكي','ليختنشتايني','سان مارينو','مدينة الفاتيكان','كوسوفي','مونتينيغري','مقدوني شمالي','بريطاني أنغيلي','برمودي','جزر كايمان','أروبي','كوراساوي','جزر فيرجن أمريكي','جزر فيرجن بريطاني','بورتوريكي','غوامي','كاليدوني جديد','بولينيزي فرنسي','أخرى'
  ];
  const SAUDI_BANKS = {
    '05':{code:'INMA',name:'مصرف الإنماء'},
    '10':{code:'NCBK',name:'البنك الأهلي السعودي'},
    '15':{code:'ALBI',name:'بنك البلاد'},
    '20':{code:'RIBL',name:'بنك الرياض'},
    '30':{code:'ARNB',name:'البنك العربي الوطني'},
    '40':{code:'SAMB',name:'مجموعة سامبا المالية'},
    '45':{code:'SABB',name:'البنك السعودي البريطاني'},
    '55':{code:'BSFR',name:'البنك السعودي الفرنسي'},
    '60':{code:'BJAZ',name:'بنك الجزيرة'},
    '65':{code:'SIBC',name:'البنك السعودي للاستثمار'},
    '80':{code:'RJHI',name:'مصرف الراجحي'},
    '90':{code:'GULF',name:'بنك الخليج الدولي'},
    '95':{code:'EBIL',name:'بنك الإمارات الدولي'}
  };

  const formFields = ['firstname','fathername','grandname','familyname','fullname','idnum','nationality','dob','gender','iddate_issue','iddate_expiry','idplace',
    'phone','email','address','emname','emphone','empcode','jobtitle','dept','startdate','region','project','basicsalary','housingPct','housing','transportPct','transport','otherallowPct','otherallow','otherded','bankname','iban','accountno','bankcode','bankAccountType','delegate_name','delegate_id','delegate_memo','lastwage'];

  function fillNationalityAndIssueRegion(){
    const n=document.getElementById('f_nationality');
    if(n){ const cur=n.value; n.innerHTML='<option value="">اختر الجنسية</option>'+NATIONALITIES.filter((v,i,a)=>a.indexOf(v)===i).map(v=>`<option value="${escapeAttr(v)}">${escapeHtml(v)}</option>`).join(''); n.value=cur; }
    const r=document.getElementById('f_idplace');
    if(r){ const cur=r.value; r.innerHTML='<option value="">اختر المنطقة</option>'+SAUDI_REGIONS.map(v=>`<option value="${escapeAttr(v)}">${escapeHtml(v)}</option>`).join(''); r.value=cur; }
  }
  function normalizeDigits(v){ return String(v||'').replace(/[^0-9]/g,''); }
  function composeFullName(){
    const parts=['firstname','fathername','grandname','familyname'].map(k=>document.getElementById('f_'+k)?.value.trim()).filter(Boolean);
    const el=document.getElementById('f_fullname'); if(el) el.value=parts.join(' ');
  }
  function employeeContractInfo(empId,_depth=0){
    const list=contracts.filter(c=>c && c.empId===empId);
    if(!list.length){
      // سجل تعيين إضافي على مشروع آخر: العقد عقد الموظف نفسه (لا يُنشأ عقد/رقم عقد جديد)
      const me=employees.find(x=>x && x.id===empId);
      if(me?.linkedEmpId && me.linkedEmpId!==empId && _depth<10) return employeeContractInfo(me.linkedEmpId,_depth+1);
      return {status:'بدون عقد', contract:null};
    }
    const contract=[...list].sort((a,b)=>String(b.createdAt||b.id||'').localeCompare(String(a.createdAt||a.id||'')))[0];
    return {status:'ساري', contract};
  }
  function employeeContractStatus(emp){ return employeeContractInfo(emp?.id).status; }
  function syncEmployeeContractStatus(empId){
    const el=document.getElementById('f_contractstatus_display');
    if(el) el.value=employeeContractStatus({id:empId});
  }
  function allowanceAmount(base,pct){ return Math.round((Number(base)||0)*(Number(pct)||0)/100*100)/100; }
  function updateLastWage(){ const b=Number(document.getElementById('f_basicsalary')?.value)||0, h=Number(document.getElementById('f_housing')?.value)||0, t=Number(document.getElementById('f_transport')?.value)||0, o=Number(document.getElementById('f_otherallow')?.value)||0; const el=document.getElementById('f_lastwage'); if(el) el.value=(b+h+t+o).toFixed(2); }
  function inferAllowancePct(amount,base){ return Number(base)>0 ? Math.round((Number(amount)||0)/Number(base)*10000)/100 : 0; }
  function syncAllowance(field,pctField){
    const base=Number(document.getElementById('f_basicsalary')?.value)||0;
    const pctEl=document.getElementById(pctField), amountEl=document.getElementById(field);
    if(!pctEl||!amountEl) return;
    amountEl.value=allowanceAmount(base,pctEl.value).toFixed(2);
  }
  function syncAllAllowances(){
    syncAllowance('f_housing','f_housing_pct');
    syncAllowance('f_transport','f_transport_pct');
    syncAllowance('f_otherallow','f_otherallow_pct');
    updateLastWage();
  }
  function splitOldPhone(phone){ const d=normalizeDigits(phone); return d.length>=9 ? d.slice(-9) : d; }
  function regionCode(region){ return REGION_CODES[String(region||'').trim()] || String(region||'').trim().replace(/[^A-Za-z]/g,'').slice(0,3).toUpperCase() || 'REG'; }
  function nextEmployeeCode(region, currentId=''){
    const code=regionCode(region), now=new Date(), yy=String(now.getFullYear()).slice(-2), mm=String(now.getMonth()+1).padStart(2,'0'), prefix=`${code}-${yy}-${mm}-`;
    if(currentId){ const old=employees.find(e=>e.id===currentId); if(old?.empcode && String(old.empcode).startsWith(prefix)) return old.empcode; }
    let max=0; employees.forEach(e=>{ const m=String(e.empcode||'').match(new RegExp('^'+prefix.replace(/[-]/g,'\\-')+'(\\d{4})$')); if(m) max=Math.max(max,Number(m[1])); });
    return prefix+String(max+1).padStart(4,'0');
  }
  // Contract numbers are independent from employee numbers, while following the same region/year/month/sequence format.
  // أول رقم ناقص في تسلسل العقود لنفس البادئة (مثال: 1..7 ثم 9..14 => 8). يرجع 0 إن لم يوجد ناقص.
  function firstMissingContractSeq(prefix, excludeId=''){
    const re=new RegExp('^'+prefix.replace(/[-]/g,'\\-')+'(\\d{4})$');
    const used=new Set(); let max=0;
    contracts.forEach(c=>{
      if(!c || (excludeId && c.id===excludeId)) return;
      const m=String(c.contractCode||'').match(re);
      if(m){ const n=Number(m[1]); used.add(n); if(n>max) max=n; }
    });
    for(let n=1;n<max;n++){ if(!used.has(n)) return n; }
    return 0;
  }
  function nextContractCode(region, excludeId=''){
    const code=regionCode(region), now=new Date(), yy=String(now.getFullYear()).slice(-2), mm=String(now.getMonth()+1).padStart(2,'0');
    const prefix=`${code}-${yy}-${mm}-`;
    { const gap=firstMissingContractSeq(prefix,excludeId); if(gap) return prefix+String(gap).padStart(4,'0'); } // الرقم الناقص أولاً
    // العدّاد الدائم للأرقام الجديدة بعد آخر رقم.
    let max=Number(settings?.contractSeq?.[prefix])||0;
    contracts.forEach(c=>{
      if(excludeId && c.id===excludeId) return;
      const m=String(c.contractCode||'').match(new RegExp('^'+prefix.replace(/[-]/g,'\\-')+'(\\d{4})$'));
      if(m) max=Math.max(max,Number(m[1]));
    });
    return prefix+String(max+1).padStart(4,'0');
  }
  // حجز رقم العقد عند الحفظ فقط: معاملة (Transaction) على عدّاد في Firestore تمنع التكرار حتى مع أكثر من مستخدم،
  // مع نسخة محلية دائمة في settings.contractSeq. العدّاد لا ينقص أبداً.
  async function reserveContractCode(region){
    const code=regionCode(region), now=new Date(), yy=String(now.getFullYear()).slice(-2), mm=String(now.getMonth()+1).padStart(2,'0');
    const prefix=`${code}-${yy}-${mm}-`;
    if(!settings || typeof settings!=='object') settings={};
    if(!settings.contractSeq || typeof settings.contractSeq!=='object') settings.contractSeq={};
    { const gap=firstMissingContractSeq(prefix,''); if(gap) return prefix+String(gap).padStart(4,'0'); } // املأ الرقم الناقص قبل فتح رقم جديد
    let floor=Number(settings.contractSeq[prefix])||0;
    const re=new RegExp('^'+prefix.replace(/[-]/g,'\\-')+'(\\d{4})$');
    contracts.forEach(c=>{ const m=String(c.contractCode||'').match(re); if(m) floor=Math.max(floor,Number(m[1])); });
    let n=floor+1;
    if(window.FB?.reserveCounter){
      try{ n=await window.FB.reserveCounter('contract_'+prefix,floor); }
      catch(err){ console.warn('Contract counter transaction failed, using local counter:',err); showToast('تعذر حجز رقم العقد من الخادم — استُخدم العدّاد المحلي'); n=floor+1; }
    }
    settings.contractSeq[prefix]=Math.max(Number(settings.contractSeq[prefix])||0,n);
    return prefix+String(n).padStart(4,'0');
  }
  function updateEmployeeCode(force=false){
    const el=document.getElementById('f_empcode'), region=document.getElementById('f_region')?.value, id=document.getElementById('f_id')?.value;
    if(!el) return;
    // كود الموظف يُنشأ تلقائياً عند الإضافة فقط، ولا يتغير أثناء تعديل موظف موجود.
    if(id){ const existing=employees.find(e=>e.id===id); if(existing?.empcode){ el.value=existing.empcode; return; } }
    if(region && (force || !el.value)) el.value=nextEmployeeCode(region,'');
  }
  function syncStartDateAction(){
    const date=document.getElementById('f_startdate'), btn=document.getElementById('addStartDateBtn'), none=document.getElementById('f_startdate_none');
    if(!date||!btn) return;
    const has=!!date.value;
    date.style.display=has?'':'none'; if(none) none.style.display=has?'none':'';
    btn.style.display=has?'none':'inline-flex';
    updateEmpAge();
  }
  // العمر التلقائي بجانب تاريخ الميلاد
  function updateEmpAge(){
    const dob=document.getElementById('f_dob')?.value, out=document.getElementById('f_age'); if(!out) return;
    const b=dob?new Date(dob+'T00:00:00'):null, t=new Date();
    if(!b||isNaN(b)||b>t){ out.value=''; return; }
    let y=t.getFullYear()-b.getFullYear(), m=t.getMonth()-b.getMonth();
    if(t.getDate()<b.getDate()) m--;
    if(m<0){ y--; m+=12; }
    out.value=y+' سنة'+(m?' و '+m+' شهر':'');
  }
  // تاريخ المباشرة الفعلي للموظف من سجل المباشرات (أحدث تاريخ)
  function commencementDateForEmployee(id){
    const list=(commencements||[]).filter(x=>String(x.empId)===String(id)&&x.startDate);
    return pickLatestCommencement(list)?.startDate||'';
  }
  function validateSaudiIBAN(value){
    const iban=String(value||'').replace(/\s+/g,'').toUpperCase();
    if(!/^SA[0-9]{22}$/.test(iban)) return {ok:false,message:'رقم الايبان يجب أن يبدأ بـ SA ويتكون من 24 خانة بالضبط.'};
    const rearranged=iban.slice(4)+iban.slice(0,4);
    const numeric=rearranged.replace(/[A-Z]/g,ch=>String(ch.charCodeAt(0)-55));
    let rem=0; for(const ch of numeric) rem=(rem*10+Number(ch))%97;
    if(rem!==1) return {ok:false,message:'رقم الايبان غير صحيح أو لا يجتاز التحقق.'};
    const bankCode=iban.slice(4,6), account=stripAcctZeros(iban.slice(6));
    return {ok:true,bankCode,bank:SAUDI_BANKS[bankCode]||'بنك مرخص داخل المملكة — الرمز '+bankCode,account};
  }
  function updateBankFromIBAN(){
    const iban=document.getElementById('f_iban')?.value||'', bank=document.getElementById('f_bankname'), account=document.getElementById('f_accountno'), code=document.getElementById('f_bankcode');
    const clean=iban.replace(/\s+/g,'').toUpperCase();
    if(clean.length>=6){ const bankCode=clean.slice(4,6); const bankInfo=SAUDI_BANKS[bankCode]; if(bank) bank.value=bankInfo?.name||''; if(code) code.value=bankInfo?.code||''; } else { if(bank) bank.value=''; if(code) code.value=''; }
    if(account) account.value=/^SA[0-9]{6,}$/.test(clean) ? stripAcctZeros(clean.slice(6,24)) : '';
  }

  /* ===== الآيبانات المتعددة للموظف ===== */
  // employee.ibans        : كل الآيبانات [{id,iban,bankname,accountno,bankcode}]
  // employee.ibanHistory  : سجل التفعيل [{iban,bankname,accountno,bankcode,from}] — from فارغ = الآيبان الأصلي
  // employee.iban/bankname/accountno/bankcode : الآيبان المفعّل حالياً (الافتراضي)
  function ibanBankInfo(clean){
    const c=String(clean||'').slice(4,6), info=SAUDI_BANKS[c];
    return {bankname:info?.name||'', bankcode:info?.code||'', accountno:/^SA[0-9]{6,}$/.test(clean)?stripAcctZeros(clean.slice(6,24)):''};
  }
  function employeeIbanList(e){
    if(!e) return [];
    if(Array.isArray(e.ibans)&&e.ibans.length) return e.ibans;
    if(e.iban){ const i=ibanBankInfo(e.iban); return [{id:'ib0',iban:e.iban,bankname:e.bankname||i.bankname,accountno:e.accountno||i.accountno,bankcode:i.bankcode}]; }
    return [];
  }
  function employeeIbanHistory(e){
    if(Array.isArray(e?.ibanHistory)&&e.ibanHistory.length) return e.ibanHistory;
    return e&&e.iban?[{iban:e.iban,bankname:e.bankname||'',accountno:e.accountno||'',bankcode:ibanBankInfo(e.iban).bankcode,from:''}]:[];
  }
  // الآيبان الساري في تاريخ معيّن (لاستخدامه لاحقاً في مسيرات الرواتب): آخر تفعيل تاريخه <= التاريخ
  function employeeIbanAt(e, dateISO){
    const d=String(dateISO||todayISO()).slice(0,10);
    const h=employeeIbanHistory(e).filter(x=>!x.from||x.from<=d).sort((a,b)=>String(a.from||'').localeCompare(String(b.from||'')));
    return h.length?h[h.length-1]:(e&&e.iban?{iban:e.iban,bankname:e.bankname,accountno:e.accountno,bankcode:e.bankcode,from:''}:null);
  }
  let extraIbanSeq=0;
  function clearExtraIbans(){ const box=document.getElementById('extraIbans'); if(box) box.innerHTML=''; }
  function addExtraIbanRow(val='',info={}){
    const box=document.getElementById('extraIbans'); if(!box) return;
    const n=++extraIbanSeq, row=document.createElement('div'); row.className='iban-extra-card';
    row.innerHTML=`<div class="field-grid">
      <div class="field"><label>رقم الايبان البنكي</label><input type="text" id="f_extra_iban_${n}" class="mono extra-iban" placeholder="SA..." maxlength="24" inputmode="text"></div>
      <div class="field"><label>اسم البنك</label><input type="text" class="extra-bankname" readonly></div>
      <div class="field"><label>رقم الحساب البنكي</label><input type="text" class="mono extra-accountno" readonly></div>
      <div class="field"><label>رمز البنك</label><input type="text" class="mono extra-bankcode" readonly></div>
      <div class="field"><label>نوع الحساب البنكي</label><select class="extra-type"><option value="">اختر</option><option>حساب شخصي</option><option>تفويض بنكي</option></select></div>
      <div class="field extra-dlg"><label>اسم المفوض</label><input type="text" id="f_extra_dname_${n}" class="extra-dname"></div>
      <div class="field extra-dlg"><label>هوية المفوض</label><input type="text" id="f_extra_did_${n}" class="extra-did mono" maxlength="15" inputmode="numeric"></div>
    </div><button type="button" class="btn btn-sm btn-danger iban-extra-del" title="حذف هذا الآيبان">حذف</button>`;
    box.appendChild(row);
    const inp=row.querySelector('.extra-iban');
    const sync=()=>{ inp.value=inp.value.replace(/[^a-zA-Z0-9]/g,'').toUpperCase().slice(0,24); const i=ibanBankInfo(inp.value.length>=6?inp.value:'');
      row.querySelector('.extra-bankname').value=i.bankname; row.querySelector('.extra-bankcode').value=i.bankcode; row.querySelector('.extra-accountno').value=i.accountno; };
    inp.addEventListener('input',sync); inp.value=val; sync();
    const type=row.querySelector('.extra-type'); type.value=info.type||''; row.querySelector('.extra-dname').value=info.delegate_name||''; row.querySelector('.extra-did').value=info.delegate_id||'';
    const tg=()=>row.querySelectorAll('.extra-dlg').forEach(x=>x.hidden=type.value!=='تفويض بنكي'); type.addEventListener('change',tg); tg();
    row.querySelector('.iban-extra-del').addEventListener('click',()=>row.remove());
    return inp;
  }
  document.getElementById('addIbanBtn')?.addEventListener('click',()=>{ addExtraIbanRow('')?.focus(); });
  function loadIbansIntoForm(e){
    clearExtraIbans();
    const list=employeeIbanList(e); if(!list.length) return;
    const f=document.getElementById('f_iban'); if(f){ f.value=list[0].iban; updateBankFromIBAN(); }
    const info=x=>x.type?x:(x.iban===e.iban?{type:e.bankAccountType||'حساب شخصي',delegate_name:e.delegate_name,delegate_id:e.delegate_id}:{});
    const first=info(list[0]), radio=document.querySelector(`input[name=bankAccountType][value="${first.type||'حساب شخصي'}"]`); if(radio) radio.checked=true; syncBankAccountType();
    const dn=document.getElementById('f_delegate_name'), di=document.getElementById('f_delegate_id'); if(dn) dn.value=first.delegate_name||''; if(di) di.value=first.delegate_id||'';
    list.slice(1).forEach(x=>addExtraIbanRow(x.iban,info(x)));
  }
  function collectExtraIbanInputs(){ return [...document.querySelectorAll('#extraIbans .extra-iban')]; }
  function markField(id, message=''){
    const el=document.getElementById(id)||document.getElementById('f_'+id); if(!el)return; const field=el.closest('.field'); if(!field)return; field.classList.toggle('field-invalid',!!message); let err=field.querySelector('.field-error'); if(message){ if(!err){err=document.createElement('div');err.className='field-error';field.appendChild(err);} err.textContent=message; } else if(err) err.remove();
  }
  function clearValidation(){ document.querySelectorAll('.field-invalid').forEach(x=>x.classList.remove('field-invalid')); document.querySelectorAll('.field-error').forEach(x=>x.remove()); }
  function showFormError(errors, focusId){
    clearValidation(); Object.entries(errors).forEach(([id,msg])=>markField(id,msg)); if(focusId){(document.getElementById(focusId)||document.getElementById('f_'+focusId))?.focus();} const first=Object.keys(errors)[0]; const tab=first && ['firstname','fathername','grandname','familyname','fullname','idnum','nationality','dob','gender','iddate_issue','iddate_expiry','idplace','phone9','email','address','emname','emphone'].includes(first)?'personal':(first&&['iban','bankname','accountno','basicsalary','housing','transport','otherallow','gosi','otherded'].includes(first)?'pay':'job'); if(tab) document.querySelector(`.tab[data-tab="${tab}"]`)?.click(); if(first&&/^f_(extra|delegate)/.test(String(first))) document.querySelector('.tab[data-tab="bank"]')?.click(); showToast(Object.values(errors)[0]); }

  // توحيد التحقق من الخانات الإلزامية وإظهار رسالة واضحة بدل الاعتماد على تنبيه المتصفح فقط.
  document.addEventListener('invalid', ev=>{
    const el=ev.target;
    if(!(el instanceof HTMLElement) || !el.matches(':required')) return;
    const label=el.closest('.field')?.querySelector('label')?.textContent?.replace('*','').trim() || 'هذه الخانة';
    markField(el.id, `يرجى إدخال ${label}`);
    showToast(`الخانة الإلزامية: ${label}`);
  }, true);
  document.addEventListener('input', ev=>{ if(ev.target?.matches?.(':required')) markField(ev.target.id,''); }, true);
  document.addEventListener('change', ev=>{ if(ev.target?.matches?.(':required')) markField(ev.target.id,''); }, true);

  fillNationalityAndIssueRegion();
  refreshRegionSelects();
  refreshEmployeeProjectSelect(document.getElementById('f_region')?.value||'');
  refreshDepartmentJobSelects();
  document.getElementById('f_dept')?.addEventListener('change', ()=>refreshDepartmentJobSelects(document.getElementById('f_dept').value,''));
  ['f_basicsalary','f_housing_pct','f_transport_pct','f_otherallow_pct'].forEach(id=>document.getElementById(id)?.addEventListener('input',syncAllAllowances));
  function syncAllowancePercentagesFromData(){
    const base=Number(document.getElementById('f_basicsalary')?.value)||0;
    [['f_housing_pct','f_housing'],['f_transport_pct','f_transport'],['f_otherallow_pct','f_otherallow']].forEach(([pct,amt])=>{
      const p=document.getElementById(pct), a=document.getElementById(amt);
      if(p && !p.value && a) p.value=inferAllowancePct(a.value,base);
    });
    syncAllAllowances();
  }
  function applyReliefProjectLock(){
    const jobEl=document.getElementById('f_jobtitle'), pj=document.getElementById('f_project'); if(!jobEl||!pj) return;
    const rel=isReliefEmp({jobtitle:jobEl.value});
    if(rel){ pj.value=''; }
    pj.disabled=rel;
    let h=document.getElementById('reliefProjectHint');
    if(rel && !h){ h=document.createElement('small'); h.id='reliefProjectHint'; h.className='field-note'; h.textContent='بديل راحات: غير مرتبط بمشروع — يداوم في أي مشروع من تبويب «إجراءات الموظفين» (الإجراء ط).'; pj.parentElement.appendChild(h); }
    if(h) h.style.display=rel?'':'none';
  }
  document.getElementById('f_jobtitle')?.addEventListener('change',applyReliefProjectLock);
  document.getElementById('f_project').addEventListener('change', ()=>{ const p=projects.find(x=>x.name===document.getElementById('f_project').value); if(p && document.getElementById('f_region')) { document.getElementById('f_region').value=p.region||''; refreshEmployeeProjectSelect(p.region||''); document.getElementById('f_project').value=p.name||''; updateEmployeeCode(true); } });
  document.getElementById('f_region')?.addEventListener('change',()=>{ refreshEmployeeProjectSelect(document.getElementById('f_region').value); updateEmployeeCode(true); });

  /* ===== تعبئة الراتب تلقائياً من راتب المشروع حسب فئة الوظيفة ===== */
  const AUTO_HOUSING_PCT=0, AUTO_TRANSPORT_PCT=0, AUTO_OTHER_PCT=0;   // الافتراضي: بدون بدلات (0%) إلا إذا كان للمشروع توزيع بدلات محفوظ في حسابات المشاريع
  // توزيع البدلات المحفوظ للمشروع (آخر حساب مشروع بنفس الاسم) لفئة الوظيفة: {hp,tp,op} بنسب من الأساسي، أو null إن لم يوجد توزيع
  function projectAllowanceSplit(project,key){
    if(!project||!key) return null;
    const recs=(projectAccounts||[]).filter(r=>sameProjectName(r?.name,project.name));
    for(let i=recs.length-1;i>=0;i--){
      const d=(recs[i].roles||[]).find(x=>x?.def?.key===key)?.data; if(!d) continue;
      const basic=Number(d.basic)||0, hp=Number(d.housingPct)||0, tp=Number(d.transportPct)||0, op=basic>0?(Number(d.other)||0)/basic*100:0;
      return (hp>0||tp>0||op>0) ? {hp,tp,op:Math.round(op*100)/100} : null;
    }
    return null;
  }
  function projectRoleSalary(project,key){
    if(!project||!key) return 0;
    const costRows=Array.isArray(project.costItems?.[key])?project.costItems[key]:[];
    const revenueRows=Array.isArray(project.revenueItems?.[key])?project.revenueItems[key]:[];
    // استخدم التكاليف أولاً، وإن لم يوجد سعر استخدم سعر الإيراد كاحتياط حتى تصل بيانات المشروع للموظف.
    const rows=costRows.length?costRows:revenueRows;
    const row=rows.find(x=>Number(x?.unit)>0)||rows[0];
    const legacy={guards:project.costGuard??project.guardBasic, supervisors:project.supervisorBasic, managers:project.managerBasic}[key];
    return Number(row?.unit)||Number(legacy)||0;
  }
  // يحسب الأساسي بحيث (أساسي + سكن + مواصلات + أخرى) = راتب المشروع بالضبط بعد تقريب الهللات
  function solveBasicForTotal(total,hp,tp,op){
    const target=Math.round(total*100), c0=Math.round(total/(1+(hp+tp+op)/100)*100);
    let best=null;
    for(let d=-5;d<=5;d++){
      const b=(c0+d)/100;
      const sum=Math.round((b+allowanceAmount(b,hp)+allowanceAmount(b,tp)+allowanceAmount(b,op))*100);
      const diff=Math.abs(sum-target);
      if(!best||diff<best.diff||(diff===best.diff&&Math.abs(d)<Math.abs(best.d))) best={b,diff,d};
    }
    return best.b;
  }
  function applyProjectSalaryToEmployee(){
    const pName=document.getElementById('f_project')?.value||'';
    const job=document.getElementById('f_jobtitle')?.value||'';
    if(!pName||!job) return;
    const key=roleCapacityKey(job); if(!key) return;
    const project=projects.find(x=>String(x.name||'')===String(pName)); if(!project) return;
    const hint=document.getElementById('payAutoHint');
    const total=projectRoleSalary(project,key);
    if(!(total>0)){ if(hint) hint.hidden=true; showToast(`لا يوجد راتب محدد لفئة «${job}» في مشروع ${pName}`); return; }
    const editing=!!document.getElementById('f_id')?.value;
    const currentTotal=Number(document.getElementById('f_lastwage')?.value)||0;
    if(editing && currentTotal>0 && Math.abs(currentTotal-total)>=0.01 && !confirm(`تحديث راتب الموظف إلى راتب فئة «${job}» في المشروع (${money(total)}) بدل الراتب الحالي (${money(currentTotal)})؟`)) return;
    const sp=projectAllowanceSplit(project,key)||{hp:AUTO_HOUSING_PCT,tp:AUTO_TRANSPORT_PCT,op:AUTO_OTHER_PCT};
    document.getElementById('f_housing_pct').value=sp.hp;
    document.getElementById('f_transport_pct').value=sp.tp;
    document.getElementById('f_otherallow_pct').value=sp.op;
    const b0=solveBasicForTotal(total,sp.hp,sp.tp,sp.op);
    const hAmt=allowanceAmount(b0,sp.hp), tAmt=allowanceAmount(b0,sp.tp), oAmt=allowanceAmount(b0,sp.op);
    const residual=Math.round(total*100)-Math.round((b0+hAmt+tAmt+oAmt)*100);      // فرق هللات نادر بسبب التقريب يُضاف على الأساسي
    document.getElementById('f_basicsalary').value=(b0+residual/100).toFixed(2);
    syncAllAllowances();
    document.getElementById('f_housing').value=hAmt.toFixed(2);
    document.getElementById('f_transport').value=tAmt.toFixed(2);
    document.getElementById('f_otherallow').value=oAmt.toFixed(2);
    updateLastWage();
    if(hint){ hint.textContent=`تم توزيع الراتب تلقائياً من مشروع «${pName}» لفئة «${job}» — إجمالي الراتب ${money(total)}.`; hint.hidden=false; }
    showToast('تم تعبئة الرواتب والماليات من راتب المشروع');
  }
  document.getElementById('f_project')?.addEventListener('change',applyProjectSalaryToEmployee);
  document.getElementById('f_jobtitle')?.addEventListener('change',applyProjectSalaryToEmployee);
  ['f_basicsalary','f_housing_pct','f_transport_pct','f_otherallow_pct'].forEach(id=>document.getElementById(id)?.addEventListener('input',()=>{ const h=document.getElementById('payAutoHint'); if(h) h.hidden=true; }));
  ['firstname','fathername','grandname','familyname'].forEach(id=>document.getElementById('f_'+id)?.addEventListener('input',composeFullName));
  document.getElementById('f_idnum')?.addEventListener('input',e=>{e.target.value=normalizeDigits(e.target.value).slice(0,10);});
  document.getElementById('f_phone9')?.addEventListener('input',e=>{e.target.value=normalizeDigits(e.target.value).slice(0,9);});
  document.getElementById('f_iban')?.addEventListener('input',e=>{e.target.value=e.target.value.replace(/[^a-zA-Z0-9]/g,'').toUpperCase().slice(0,24);updateBankFromIBAN();});
  document.getElementById('f_basicsalary')?.addEventListener('input',()=>{syncAllAllowances();updateLastWage();});
  ['f_housing_pct','f_transport_pct','f_otherallow_pct'].forEach(id=>document.getElementById(id)?.addEventListener('input',syncAllAllowances));
  function syncBankAccountType(){
    const delegated=document.querySelector('input[name=bankAccountType]:checked')?.value==='تفويض بنكي';
    document.querySelectorAll('#view-add .delegate-only').forEach(el=>{ el.hidden=!delegated; el.classList.toggle('delegate-visible',delegated); });
    const nav=document.getElementById('delegationNotesBtn'); if(nav) nav.hidden=false;
    if(!delegated){ const n=document.getElementById('f_delegate_name'); if(n)n.value=''; }
  }
  document.querySelectorAll('input[name=bankAccountType]').forEach(r=>r.addEventListener('change',syncBankAccountType));
  syncBankAccountType();
  document.getElementById('delegateMemoBtn')?.addEventListener('click',()=>document.getElementById('f_delegate_memo')?.click());
  document.getElementById('f_delegate_memo')?.addEventListener('change',e=>{ const f=e.target.files?.[0]; if(!f)return; if(f.size>5*1024*1024){showToast('حجم مذكرة التفويض يجب ألا يتجاوز 5 ميجابايت.');return;} const r=new FileReader(); r.onload=()=>{e.target.dataset.value=r.result; const n=document.getElementById('delegateMemoName'); if(n)n.textContent=f.name;}; r.readAsDataURL(f); });
  document.getElementById('delegationNotesBtn')?.addEventListener('click',()=>showToast('سيتم ربط هذا الزر بتبويب مذكرات التفويض عند إضافته.'));
  document.getElementById('addStartDateBtn')?.addEventListener('click',()=>showToast('سيتم ربط إضافة تاريخ المباشرة بتبويب «تاريخ المباشرة» عند إنشائه.'));
  document.getElementById('f_startdate')?.addEventListener('change',syncStartDateAction);
  document.getElementById('f_dob')?.addEventListener('input',updateEmpAge);
  document.getElementById('f_dob')?.addEventListener('change',updateEmpAge);

  document.querySelectorAll('.tab').forEach(tab=>{
    tab.addEventListener('click', ()=>{
      document.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));
      document.querySelectorAll('.tabpanel').forEach(p=>p.classList.remove('active'));
      tab.classList.add('active');
      document.querySelector(`.tabpanel[data-panel="${tab.dataset.tab}"]`).classList.add('active');
    });
  });

  function currentFormEmployeeId(){ return document.getElementById('f_id')?.value || ''; }
  function employeeFileMap(e){ return (e && e.files && typeof e.files==='object') ? e.files : {}; }
  function fileEntryFor(e,key){ return employeeFileMap(e)[key] || null; }
  function renderEmployeeFiles(){
    const list=document.getElementById('employeeFilesList');
    if(!list) return;
    const id=currentFormEmployeeId();
    const e=employees.find(x=>x.id===id);
    const saved=employeeFileMap(e);
    list.innerHTML=`<div class="employee-file-row employee-files-all-row"><div class="employee-file-title"><span class="employee-file-dot ${(pendingEmployeeFiles.__all || EMPLOYEE_FILE_TYPES.some(x=>pendingEmployeeFiles[x.key]||saved[x.key]))?'has-file':''}"></span><div><strong>تحميل الكل</strong><small>الملف الكامل للموظف مرة واحدة</small></div></div><div class="employee-file-actions"><input type="file" class="employee-file-all-input" id="employeeFileAllInput" accept="*/*" hidden><button type="button" class="btn btn-sm employee-file-all-upload-btn" id="employeeUploadAllBtn">تحميل من الجهاز</button><button type="button" class="btn btn-sm employee-file-all-download-btn" id="employeeDownloadAllBtn">تنزيل الملف PDF</button><button type="button" class="btn btn-sm btn-danger employee-file-all-remove-btn" id="employeeRemoveAllBtn">إزالة الملف</button></div></div>`;

    document.getElementById('employeeDownloadAllBtn')?.addEventListener('click',downloadAllEmployeeFiles);
    document.getElementById('employeeUploadAllBtn')?.addEventListener('click',()=>document.getElementById('employeeFileAllInput')?.click());
    document.getElementById('employeeFileAllInput')?.addEventListener('change',handleUploadAllEmployeeFiles);
    document.getElementById('employeeRemoveAllBtn')?.addEventListener('click',removeAllEmployeeFiles);
  }
  async function resolveEmployeeFileBlob(entry, employeeId, key){
    // ملفات قديمة (رُفعت سابقاً عبر Cloud Storage) عندها entry.url — نجيبها بنفس الطريقة القديمة.
    if(entry.url){ const res=await fetch(entry.url); return await res.blob(); }
    // ملفات جديدة: نجيب المحتوى (base64) من مستند Firestore الخاص بالملف.
    if(!window.FB?.getEmployeeFileData) throw new Error('FILE_STORAGE_NOT_READY');
    const doc=await withTimeout(window.FB.getEmployeeFileData(employeeId,key), 15000, 'download:'+key);
    if(!doc?.dataUrl) throw new Error('FILE_NOT_FOUND');
    const res=await fetch(doc.dataUrl); return await res.blob();
  }
  async function downloadEmployeeFile(key){
    const id=currentFormEmployeeId(); const e=employees.find(x=>x.id===id); if(!e){showToast('اختر موظفاً أولاً.');return;}
    const pending=pendingEmployeeFiles[key];
    const entry=pending || fileEntryFor(e,key);
    if(!entry){showToast('لا يوجد ملف محفوظ لهذا المستند بعد.');return;}
    if(pending){
      await downloadBlobAsPdf(pending,pending.name);
      return;
    }
    try{
      const blob=await resolveEmployeeFileBlob(entry,id,key);
      await downloadBlobAsPdf(blob,entry.name||'employee-file');
    }catch(err){ console.error(err); showToast('تعذر جلب الملف. حاول مرة أخرى.'); }
  }
  async function downloadBlobAsPdf(blob,name){
    if(blob.type==='application/pdf' || /\.pdf$/i.test(name||'')){
      const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=name||'employee-file.pdf'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000); return;
    }
    if(!window.jspdf?.jsPDF){ showToast('تعذر إنشاء PDF. أعد تحميل الصفحة وحاول مرة أخرى.'); return; }
    const dataUrl=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob);});
    const img=await new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src=dataUrl;});
    const pdf=new window.jspdf.jsPDF({orientation:img.width>=img.height?'landscape':'portrait',unit:'pt',format:'a4'});
    const margin=24, maxW=pdf.internal.pageSize.getWidth()-margin*2, maxH=pdf.internal.pageSize.getHeight()-margin*2;
    const scale=Math.min(maxW/img.width,maxH/img.height); const w=img.width*scale,h=img.height*scale;
    pdf.addImage(dataUrl, /\.png$/i.test(name||'') ? 'PNG' : 'JPEG', (pdf.internal.pageSize.getWidth()-w)/2, (pdf.internal.pageSize.getHeight()-h)/2, w,h);
    pdf.save((name||'employee-file').replace(/\.[^.]+$/,'')+'.pdf');
  }
  async function downloadAllEmployeeFiles(){
    const id=currentFormEmployeeId(); const e=employees.find(x=>x.id===id); if(!e)return;
    if(pendingEmployeeFiles.__all){
      const file=pendingEmployeeFiles.__all; const url=URL.createObjectURL(file); const a=document.createElement('a'); a.href=url; a.download=file.name || `ملف-الموظف-${id||'employee'}`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000); return;
    }
    const savedAll=e.files?.__all;
    if(savedAll){
      try{ const blob=await resolveEmployeeFileBlob(savedAll,id,'__all'); const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=savedAll.name || `ملف-الموظف-${id||'employee'}`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000); return; }catch(err){ console.error(err); }
    }
    const entries=EMPLOYEE_FILE_TYPES.map(x=>({key:x.key,entry:pendingEmployeeFiles[x.key]||fileEntryFor(e,x.key)})).filter(x=>x.entry);
    if(!entries.length){showToast('لا توجد ملفات لتحميلها.');return;}
    if(!window.JSZip){showToast('تعذر تجهيز الملف الكامل. أعد تحميل الصفحة وحاول مرة أخرى.');return;}
    const zip=new window.JSZip();
    for(const x of entries){
      try{
        let blob=x.entry instanceof File ? x.entry : null;
        if(!blob){ blob=await resolveEmployeeFileBlob(x.entry,id,x.key); }
        zip.file(x.entry.name || `${x.key}.pdf`,blob);
      }catch(err){ console.error('employee bundle fetch failed',x.key,err); }
    }
    const out=await zip.generateAsync({type:'blob'});
    const url=URL.createObjectURL(out); const a=document.createElement('a'); a.href=url; a.download=`ملف-الموظف-${id||'employee'}.zip`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function handleUploadAllEmployeeFiles(ev){
    const file=ev.target.files?.[0]; ev.target.value=''; if(!file)return;
    // يقبل سطر تحميل الكل أي صيغة ملف. ملفات ZIP يتم فكها وتوزيعها على مستندات الموظف،
    // وأي صيغة أخرى تُحفظ كملف كامل مستقل كما هي بدون تغيير الامتداد أو المحتوى.
    if(!/\.zip$/i.test(file.name)){
      if(file.size>MAX_EMPLOYEE_FILE_BYTES){ showToast(`حجم الملف الكامل يجب ألا يتجاوز ${Math.round(MAX_EMPLOYEE_FILE_BYTES/1024)} كيلوبايت تقريباً (${(MAX_EMPLOYEE_FILE_BYTES/1024/1024).toFixed(2)} ميجا) لأنه يُحفظ داخل قاعدة البيانات مباشرة. جرّب ضغط الملف.`); return; }
      pendingEmployeeFiles.__all = file;
      renderEmployeeFiles();
      showToast('تم اختيار الملف الكامل وسيتم حفظه كما هو.');
      return;
    }
    if(!window.JSZip){showToast('تعذر قراءة ملف ZIP. أعد تحميل الصفحة وحاول مرة أخرى.');return;}
    try{
      const zip=await window.JSZip.loadAsync(file);
      const byBase=new Map(EMPLOYEE_FILE_TYPES.map(x=>[x.key.toLowerCase(),x]));
      const nameMap=new Map(EMPLOYEE_FILE_TYPES.map(x=>[x.label.toLowerCase(),x]));
      let count=0, skippedLarge=0;
      for(const [path,entry] of Object.entries(zip.files)){
        if(entry.dir)continue;
        const base=path.split('/').pop().replace(/\.[^.]+$/,'').trim().toLowerCase();
        const item=byBase.get(base)||nameMap.get(base);
        if(!item)continue;
        const blob=await entry.async('blob');
        if(blob.size>MAX_EMPLOYEE_FILE_BYTES){ skippedLarge++; continue; }
        const ext=(path.match(/\.[^.]+$/)||['.pdf'])[0].toLowerCase();
        const mime=ext==='.pdf'?'application/pdf':(ext==='.png'?'image/png':'image/jpeg');
        pendingEmployeeFiles[item.key]=new File([blob],path.split('/').pop(),{type:mime});
        count++;
      }
      if(!count && !skippedLarge){showToast('لم يتم العثور داخل الملف الكامل على أسماء ملفات مطابقة لملفات الموظف.');return;}
      renderEmployeeFiles();
      let msg=`تم اختيار ${count} ملف/ملفات وسيتم حفظها مع الموظف.`;
      if(skippedLarge) msg+=` تم تجاهل ${skippedLarge} ملف/ملفات تجاوز حجمها ${Math.round(MAX_EMPLOYEE_FILE_BYTES/1024)} كيلوبايت.`;
      showToast(msg);
    }catch(err){console.error(err);showToast('تعذر قراءة الملف الكامل.');}
  }
  async function removeAllEmployeeFiles(){
    const id=currentFormEmployeeId(); const e=employees.find(x=>x.id===id); if(!e)return;
    const keys=EMPLOYEE_FILE_TYPES.filter(x=>pendingEmployeeFiles[x.key]||fileEntryFor(e,x.key)).map(x=>x.key);
    const hasAll=!!(pendingEmployeeFiles.__all || e.files?.__all);
    if(!keys.length && !hasAll)return;
    if(!confirm('هل تريد إزالة جميع ملفات الموظف نهائياً؟'))return;
    try{
      if(pendingEmployeeFiles.__all){ delete pendingEmployeeFiles.__all; }
      else if(e.files?.__all){
        const entry=e.files.__all;
        if(entry.path && window.FB?.deleteEmployeeFile) await window.FB.deleteEmployeeFile(entry.path);
        else if(window.FB?.deleteEmployeeFileData) await window.FB.deleteEmployeeFileData(id,'__all');
        if(e.files) delete e.files.__all;
      }
      for(const key of keys){
        if(pendingEmployeeFiles[key]){delete pendingEmployeeFiles[key];continue;}
        const entry=fileEntryFor(e,key);
        if(entry?.path && window.FB?.deleteEmployeeFile) await window.FB.deleteEmployeeFile(entry.path);
        else if(entry && window.FB?.deleteEmployeeFileData) await window.FB.deleteEmployeeFileData(id,key);
        if(e.files) delete e.files[key];
      }
      saveEmployees(); renderEmployeeFiles(); showToast('تمت إزالة جميع ملفات الموظف.');
    }catch(err){console.error(err);showToast('تعذر إزالة ملف أو أكثر.');}
  }
  async function removeEmployeeFile(key){
    const id=currentFormEmployeeId(); const e=employees.find(x=>x.id===id); if(!e){showToast('اختر موظفاً أولاً.');return;}
    if(pendingEmployeeFiles[key]){ delete pendingEmployeeFiles[key]; renderEmployeeFiles(); showToast('تم إلغاء الملف المختار.'); return; }
    const entry=fileEntryFor(e,key); if(!entry){showToast('لا يوجد ملف محفوظ لهذا المستند بعد.');return;}
    if(!confirm('هل تريد إزالة هذا الملف نهائياً؟')) return;
    try{
      if(entry.path && window.FB?.deleteEmployeeFile) await window.FB.deleteEmployeeFile(entry.path);
      else if(window.FB?.deleteEmployeeFileData) await window.FB.deleteEmployeeFileData(id,key);
      e.files={...employeeFileMap(e)}; delete e.files[key];
      saveEmployees(); renderEmployeeFiles(); showToast('تمت إزالة الملف.');
    }catch(err){ console.error(err); showToast('تعذر إزالة الملف.'); }
  }
  function withTimeout(promise, ms, label){
    return Promise.race([
      promise,
      new Promise((_,reject)=>setTimeout(()=>reject(new Error('TIMEOUT:'+label)), ms))
    ]);
  }
  const MAX_EMPLOYEE_FILE_BYTES = 650*1024; // حد آمن لحفظ الملف كـ base64 داخل مستند Firestore (بدون Storage/Blaze)
  function readFileAsDataUrl(file){
    return new Promise((resolve,reject)=>{ const r=new FileReader(); r.onload=()=>resolve(r.result); r.onerror=reject; r.readAsDataURL(file); });
  }
  async function savePendingEmployeeFiles(employeeId, data){
    const keys=Object.keys(pendingEmployeeFiles); if(!keys.length)return data;
    data.files={...employeeFileMap(data)};
    for(const key of keys){
      const file=pendingEmployeeFiles[key];
      if(!file)continue;
      if(!window.FB?.saveEmployeeFileData) throw new Error('FILE_STORAGE_NOT_READY');
      const dataUrl=await readFileAsDataUrl(file);
      // مهلة 20 ثانية: لو تعطّل الاتصال، لا يتجمّد الحفظ إلى الأبد — نكمل حفظ
      // بيانات الموظف بدون الملف ونبلّغ المستخدم.
      data.files[key]=await withTimeout(
        window.FB.saveEmployeeFileData(employeeId,key,{name:file.name,type:file.type||'',size:file.size||0,dataUrl}),
        20000, 'upload:'+key
      );
    }
    pendingEmployeeFiles={};
    return data;
  }

  function resetForm(){
    pendingEmployeeFiles={};
    document.getElementById('f_id').value = '';
    formFields.forEach(f=>{ const el = document.getElementById('f_'+f); if(el) el.value = ''; });
    syncStartDateAction();
    const statusEl=document.getElementById('f_contractstatus_display'); if(statusEl) statusEl.value='بدون عقد';
    const housingPct=document.getElementById('f_housing_pct'), transportPct=document.getElementById('f_transport_pct'), otherPct=document.getElementById('f_otherallow_pct');
    if(housingPct) housingPct.value='0'; if(transportPct) transportPct.value='0'; if(otherPct) otherPct.value='0'; const payHint=document.getElementById('payAutoHint'); if(payHint) payHint.hidden=true;
    const delMemo=document.getElementById('f_delegate_memo'); if(delMemo){delMemo.value=''; delete delMemo.dataset.value;} const delName=document.getElementById('f_delegate_name'); if(delName) delName.value=''; const delMemoName=document.getElementById('delegateMemoName'); if(delMemoName) delMemoName.textContent=''; syncBankAccountType(); const photoEl=document.getElementById('f_idphoto'); if(photoEl){ photoEl.value=''; delete photoEl.dataset.value; } const photoName=document.getElementById('idPhotoName'); if(photoName) photoName.textContent=''; const personalRadio=document.querySelector('input[name=bankAccountType][value="حساب شخصي"]'); if(personalRadio) personalRadio.checked=true;
    document.getElementById('formTitle').textContent = 'إضافة موظف جديد';
    syncStartDateAction();
    fillNationalityAndIssueRegion(); refreshDepartmentJobSelects(); refreshEmployeeProjectSelect(''); composeFullName(); updateBankFromIBAN(); syncAllowancePercentagesFromData(); clearValidation();
    document.querySelectorAll('.tab')[0].click(); renderEmployeeFiles(); clearExtraIbans();
  }
  function loadIntoForm(id){
    const e = employees.find(x=>x.id===id);
    if(!e) return;
    document.getElementById('f_id').value = e.id;
    { const ph=document.getElementById('payAutoHint'); if(ph) ph.hidden=true; }
    formFields.forEach(f=>{ const el = document.getElementById('f_'+f); if(el) el.value = e[f]!=null ? e[f] : ''; });
    const oldNames=String(e.fullname||'').trim().split(/\s+/);
    ['firstname','fathername','grandname','familyname'].forEach((k,i)=>{const el=document.getElementById('f_'+k); if(el && !el.value) el.value=oldNames[i]||'';});
    const ph=document.getElementById('f_phone9'); if(ph) ph.value=splitOldPhone(e.phone);
    document.getElementById('f_empcode').value=e.empcode||nextEmployeeCode(e.region||'',e.id);
    const photoEl=document.getElementById('f_idphoto'); if(photoEl){ photoEl.value=''; if(e.idphoto) photoEl.dataset.value=e.idphoto; else delete photoEl.dataset.value; } const photoName=document.getElementById('idPhotoName'); if(photoName) photoName.textContent=e.idphoto?'صورة هوية محفوظة':''; const bankRadio=document.querySelector(`input[name=bankAccountType][value=\"${e.bankAccountType||'حساب شخصي'}\"]`); if(bankRadio) bankRadio.checked=true; syncBankAccountType(); updateLastWage();
    syncEmployeeContractStatus(e.id);
    syncAllowancePercentagesFromData();
    document.getElementById('formTitle').textContent = 'تعديل بيانات: ' + (e.fullname||'');
    refreshDepartmentJobSelects(e.dept||'', e.jobtitle||''); fillNationalityAndIssueRegion(); refreshEmployeeProjectSelect(e.region||''); const projectEl=document.getElementById('f_project'); if(projectEl) projectEl.value=e.project||''; applyReliefProjectLock(); composeFullName(); updateBankFromIBAN();
    { const sd=document.getElementById('f_startdate'); const cd=String(commencementForEmployee(e.id)?.startDate||'').slice(0,10); if(sd && cd) sd.value=cd; else if(sd && !sd.value) sd.value=commencementDateForEmployee(e.id); }
    syncStartDateAction();
    pendingEmployeeFiles={};
    loadIbansIntoForm(e);
    document.querySelectorAll('.tab')[0].click(); clearValidation(); renderEmployeeFiles();
  }
  function cancelEmployeeForm(){
    const editor=document.getElementById('departmentEditor');
    if(editor && editor.style.display!=='none'){
      editor.style.display='none';
      document.getElementById('departmentForm')?.removeAttribute('data-return-to');
    }
    try{ clearValidation(); }catch(e){}
    try{ resetForm(); }catch(e){}
    // Always leave the Add Employee screen and return to the complete employee list.
    try{ switchView('employees'); return; }catch(e){
      console.error('Employee cancel navigation error:',e);
    }
    document.querySelectorAll('main > section[id^="view-"]').forEach(sec=>sec.style.display='none');
    const employeesView=document.getElementById('view-employees');
    if(employeesView) employeesView.style.display='';
    try{ renderEmployeeTable(); }catch(e){}
    try{ currentView='employees'; }catch(e){}
  }
  // Use both direct and delegated handlers so Cancel still works if another
  // initialization step failed before the direct binding was reached.
  // تأكيد تشغيل زر الحفظ حتى لو حدث تعارض مع أي handler آخر على النموذج.
  // نمنع الإرسال الافتراضي ونطلق submit واحداً بشكل صريح.
  document.querySelector('#empForm button[type=submit]')?.addEventListener('click', (ev)=>{
    ev.preventDefault();
    const form=document.getElementById('empForm');
    if(form){
      if(typeof form.requestSubmit==='function') form.requestSubmit();
      else form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));
    }
  });

  document.getElementById('cancelFormBtn')?.addEventListener('click', (ev)=>{
    ev.preventDefault();
    ev.stopImmediatePropagation();
    cancelEmployeeForm();
  });
  document.addEventListener('click',(ev)=>{
    const btn=ev.target?.closest?.('#cancelFormBtn');
    if(!btn) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    cancelEmployeeForm();
  },true);
  // ESC cancels whenever the Add Employee screen is actually visible.
  document.addEventListener('keydown', (ev)=>{
    if(ev.key!=='Escape') return;
    const addView=document.getElementById('view-add');
    if(!addView || addView.style.display==='none') return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    cancelEmployeeForm();
  }, true);

  function normalizeCapacityText(value){
    return String(value||'')
      .replace(/[ًٌٍَُِّْـ]/g,'')
      .replace(/[أإآ]/g,'ا')
      .replace(/ى/g,'ي')
      .replace(/ة/g,'ه')
      .replace(/ؤ/g,'و').replace(/ئ/g,'ي')
      .replace(/\s+/g,' ').trim().toLowerCase();
  }
  function roleCapacityKey(jobtitle){
    const t=normalizeCapacityText(jobtitle);
    // كل وظيفة لها سعة مستقلة داخل كل مشروع. نتحقق من الحارسة أولاً حتى لا تدخل ضمن الحراس.
    if(/حارسه\s+امن|حارسه\s+حراسه|female\s+guard|security\s+guard(?:ess)?/.test(t)) return 'guardsFemale';
    if(/حارس\s+امن|حارس\s+حراسه|(^|\s)guard(\s|$)/.test(t)) return 'guards';
    if(/مشرف|supervisor/.test(t)) return 'supervisors';
    if(/مدير\s+مشروع|مدير\s+امن|مدراء\s+المشاريع|project\s+manager/.test(t)) return 'managers';
    if(/دوري|دوريات|patrol/.test(t)) return 'patrols';
    return null;
  }
  function sameProjectName(a,b){
    return normalizeCapacityText(a)===normalizeCapacityText(b);
  }
  // الموظف الذي عليه (إيقاف عن العمل) أو (تغيب عن العمل) ساري اليوم لا يُحسب من سعة المشروع
  function empCountsInCapacity(e){
    const td=todayISO();
    return !empStatusPeriods(e).some(p=>EMP_STATUS_LIST.find(s=>s.k===p.k).cap && (!p.from||stEff(p)<=td) && (!p.to||p.to>=td));
  }
  function projectEmployeeCounts(projectName, excludeId){
    const counts={guards:0,guardsFemale:0,supervisors:0,managers:0,patrols:0};
    employees.forEach(e=>{
      if(excludeId && e.id===excludeId) return;
      if(!sameProjectName(e.project,projectName)) return;
      if(!empCountsInCapacity(e)) return;
      const k=roleCapacityKey(e.jobtitle);
      if(k) counts[k]++;
    });
    return counts;
  }
  function validateProjectCapacities(projectName, excludeId, caps){
    if(!projectName) return null;
    const counts=projectEmployeeCounts(projectName, excludeId);
    for(const k of Object.keys(roleCapacityLabels)){
      const limit=Number(caps[k])||0;
      if(counts[k]>limit) return `تنبيه: عدد ${roleCapacityLabels[k]} الحالي (${counts[k]}) أكبر من الحد المحدد (${limit}).`;
    }
    return null;
  }
  function capacityFromRows(rows){
    if(!Array.isArray(rows)) return 0;
    return rows.reduce((sum,row)=>sum+(Number(row?.quantity ?? row?.count ?? 0)||0),0);
  }
  function projectRoleCapacity(project, key){
    if(!project) return 0;
    // القيمة المباشرة هي الأساس، لكن إذا كانت غير موجودة/صفر نبحث أيضاً في تفاصيل الإيرادات والتكاليف.
    const direct=Number(project[key]);
    if(Number.isFinite(direct) && direct>0) return direct;
    const aliases={
      guards:['guards','securityGuards','guardCount'],
      guardsFemale:['guardsFemale','femaleGuards','guardesses','femaleGuard','femaleGuardCount'],
      supervisors:['supervisors','supervisorCount'],
      managers:['managers','securityManagers','managerCount'],
      patrols:['patrols','patrolCount']
    };
    for(const alias of (aliases[key]||[])){
      const n=Number(project[alias]);
      if(Number.isFinite(n) && n>0) return n;
    }
    const costRows=project.costItems?.[key];
    const revRows=project.revenueItems?.[key];
    const fromCost=capacityFromRows(costRows);
    const fromRevenue=capacityFromRows(revRows);
    return Math.max(fromCost,fromRevenue);
  }
  function validateEmployeeCapacity(data, employeeId){
    const k=roleCapacityKey(data.jobtitle);
    if(!k || !data.project) return null;
    const project=projects.find(p=>sameProjectName(p.name,data.project));
    if(!project) return null;
    const counts=projectEmployeeCounts(data.project, employeeId);
    const limit=projectRoleCapacity(project,k);
    // إذا لم يتم تعريف سعة الوظيفة في المشروع، لا نطلب تأكيداً.
    if(limit<=0) return null;
    if(counts[k]>=limit) return {project:project.name, role:roleCapacityLabels[k], limit, current:counts[k]};
    return null;
  }

  function validateEmployeeSocialInsurance(data){
    if(!data.project) return null;
    const project=projects.find(p=>sameProjectName(p.name,data.project));
    if(!project || !project.siEnabled) return null;
    const gross=Number(data.lastwage)||0;
    if(gross < SI_MIN_SALARY) return {project:project.name,gross,min:SI_MIN_SALARY};
    return null;
  }

  function confirmProjectEmployeeWarnings(warnings){
    if(!warnings.length) return Promise.resolve(true);
    const overlay=document.getElementById('projectEmployeeWarningOverlay');
    const text=document.getElementById('projectEmployeeWarningText');
    const yes=document.getElementById('projectEmployeeWarningYes');
    const no=document.getElementById('projectEmployeeWarningNo');
    if(!overlay||!text||!yes||!no) return Promise.resolve(confirm(warnings.map(w=>w.text).join('\n\n')+'\n\nهل تريد المتابعة؟'));
    text.innerHTML=warnings.map(w=>`<div class="project-warning-item"><span class="warn-title">${escapeHtml(w.title)}</span>${w.html}</div>`).join('');
    overlay.classList.add('open');
    return new Promise(resolve=>{
      const close=(answer)=>{
        overlay.classList.remove('open');
        yes.onclick=no.onclick=null;
        resolve(answer);
      };
      yes.onclick=()=>close(true);
      no.onclick=()=>close(false);
    });
  }

  document.getElementById('empForm').addEventListener('submit', async (ev)=>{
    ev.preventDefault();
    // نعطّل الزر ونظهر حالة "جارٍ الحفظ" حتى لا يبدو الزر متجمداً وقت
    // انتظار رفع الملفات أو مزامنة Firestore، ونضمن إعادته بأي حال (finally).
    const saveBtn=document.getElementById('empSaveBtn');
    const saveBtnLabel=document.getElementById('empSaveBtnLabel');
    const prevLabel=saveBtnLabel?.textContent;
    if(saveBtn) saveBtn.disabled=true;
    if(saveBtnLabel) saveBtnLabel.textContent='جارٍ الحفظ...';
    try{
    try{
      clearValidation(); composeFullName();
    const id = document.getElementById('f_id').value || ('e'+Date.now());
    const data = {id};
    formFields.forEach(f=>{ const el = document.getElementById('f_'+f); data[f] = el ? el.value : ''; });
    { const cd=String(commencementForEmployee(id)?.startDate||'').slice(0,10); if(cd) data.startdate=cd; } // تاريخ المباشرة من شاشة المباشرة فقط
    const phone9=normalizeDigits(document.getElementById('f_phone9')?.value||'');
    data.phone=phone9?'+966'+phone9:'';
    data.fullname=['firstname','fathername','grandname','familyname'].map(k=>data[k]).filter(Boolean).join(' ');
    if(isReliefEmp(data)) data.project='';   // بديل راحات: بدون مشروع ثابت
    data.housingPct=Number(document.getElementById('f_housing_pct')?.value)||0;
    data.transportPct=Number(document.getElementById('f_transport_pct')?.value)||0;
    data.otherallowPct=Number(document.getElementById('f_otherallow_pct')?.value)||0;
    data.housing=allowanceAmount(data.basicsalary,data.housingPct);
    data.transport=allowanceAmount(data.basicsalary,data.transportPct);
    data.otherallow=allowanceAmount(data.basicsalary,data.otherallowPct);
    data.idphoto=data.idphoto||'';
    data.bankAccountType=document.querySelector('input[name=bankAccountType]:checked')?.value || data.bankAccountType || 'حساب شخصي';
    data.delegate_name=document.getElementById('f_delegate_name')?.value||'';
    const dm=document.getElementById('f_delegate_memo'); data.delegate_memo=dm?.dataset.value||data.delegate_memo||''; data.delegate_memo_name=dm?.files?.[0]?.name || data.delegate_memo_name || '';
    data.lastwage=Number(data.basicsalary||0)+Number(data.housing||0)+Number(data.transport||0)+Number(data.otherallow||0);
    { const oldE=employees.find(x=>String(x.id)===String(id)); if(oldE?.linkedEmpId) data.linkedEmpId=oldE.linkedEmpId; data.statuses=Array.isArray(oldE?.statuses)?oldE.statuses:[]; if(Array.isArray(oldE?.statusPeriods)) data.statusPeriods=oldE.statusPeriods; }   // الحالة تُدار من ملف الموظف فقط
    let guardSalaryNote=null;
    { // راتب الحراس: التعديل من «تعديل الموظف» = تصحيح بأثر رجعي. أما الراتب من تاريخ معيّن فمكانه «ترقيات الموظفين»
      const oldE=employees.find(x=>String(x.id)===String(id));
      if(oldE && Array.isArray(oldE.salaryHistory)) data.salaryHistory=oldE.salaryHistory;
      if(oldE && (isGuardEmployee(data)||empSalaryHist(oldE).length>=2) && ['basicsalary','housing','transport','otherallow'].some(k=>(Number(oldE[k])||0)!==(Number(data[k])||0))){
        const h=empSalaryHist(oldE); let fromYm='', fromDate='';
        if(h.length>=2){
          const last=h[h.length-1]; fromDate=String(last.from||''); fromYm=fromDate.slice(0,7);
          data.salaryHistory=h.map(x=>x===last?{...x,basic:Number(data.basicsalary)||0,housing:Number(data.housing)||0,transport:Number(data.transport)||0,otherallow:Number(data.otherallow)||0}:x);
        }
        guardSalaryNote={name:data.fullname,oldTotal:Number(oldE.lastwage)||0,newTotal:Number(data.lastwage)||0,fromYm,fromDate,hasPromos:h.length>=2};
      }
    }
    delete data.contracttype; delete data.contractstatus; delete data.contractduration; delete data.contractend; delete data.gosi;
    const errors={};
    if(!data.firstname) errors.firstname='الاسم مطلوب.';
    if(!data.fathername) errors.fathername='اسم الأب مطلوب.';
    if(!data.grandname) errors.grandname='اسم الجد مطلوب.';
    if(!data.familyname) errors.familyname='اسم العائلة مطلوب.';
    if(!/^\d{10}$/.test(normalizeDigits(data.idnum))) errors.idnum='رقم الهوية يجب أن يكون 10 أرقام فقط.';
    if(!data.nationality) errors.nationality='اختر الجنسية.';
        if(!data.gender) errors.gender='اختر الجنس.';
if(!data.dob) errors.dob='اختر تاريخ الميلاد.';
else { const b=new Date(data.dob+'T00:00:00'), t=new Date(); let a=t.getFullYear()-b.getFullYear(); if(t.getMonth()<b.getMonth()||(t.getMonth()===b.getMonth()&&t.getDate()<b.getDate())) a--; if(a<16||a>65) errors.dob='العمر يجب أن يكون من 16 إلى 65 سنة.'; }
if(!isReliefEmp(data)&&!data.project) errors.project='اختر المشروع.';
if(phone9&&!/^\d{9}$/.test(phone9)) errors.phone9='رقم الجوال يجب أن يكون 9 أرقام بعد +966.';
    if(!data.dept) errors.dept='اختر القسم / الإدارة.';
    if(!data.jobtitle) errors.jobtitle='اختر المسمى الوظيفي.';
    const availableJobs=jobsForDepartment(data.dept);
    if(data.jobtitle && !availableJobs.includes(normalizeJobName(data.jobtitle))) errors.jobtitle='المسمى الوظيفي يجب أن يكون من الوظائف المسجلة داخل القسم المختار.';
    const ibanCheck=validateSaudiIBAN(data.iban);
    if(data.iban&&!ibanCheck.ok) errors.iban=ibanCheck.message;
    else if(ibanCheck.ok) { data.bankname=ibanCheck.bank; data.accountno=ibanCheck.account; data.bankcode=ibanCheck.bankCode; }
    if(!data.region) errors.region='اختر المنطقة / المدينة.';
    data.delegate_id=document.getElementById('f_delegate_id')?.value.trim()||'';
if(data.bankAccountType==='تفويض بنكي'){ if(!data.delegate_name.trim()) errors.f_delegate_name='اسم المفوض إجباري.'; if(!data.delegate_id) errors.f_delegate_id='هوية المفوض إجبارية.'; }
const extraInfo={}; const extraChecked=[]; const seenIban=new Set([String(data.iban||'').replace(/\s+/g,'').toUpperCase()]);
    collectExtraIbanInputs().forEach(inp=>{
      const raw=inp.value.replace(/\s+/g,'').toUpperCase(); if(!raw) return;
      const v=validateSaudiIBAN(raw);
      if(!v.ok){ errors[inp.id]=v.message; return; }
      if(seenIban.has(raw)){ errors[inp.id]='هذا الآيبان مكرر.'; return; }
      const card=inp.closest('.iban-extra-card'), type=card.querySelector('.extra-type').value, dnEl=card.querySelector('.extra-dname'), diEl=card.querySelector('.extra-did'), dlg=type==='تفويض بنكي';
if(!type){ errors[inp.id]='حدد نوع الحساب: شخصي أم تفويض.'; return; }
if(dlg&&!dnEl.value.trim()) errors[dnEl.id]='اسم المفوض إجباري.';
if(dlg&&!diEl.value.trim()) errors[diEl.id]='هوية المفوض إجبارية.';
extraInfo[raw]={type,delegate_name:dlg?dnEl.value.trim():'',delegate_id:dlg?diEl.value.trim():''};
seenIban.add(raw); extraChecked.push(raw);
    });
    if(Object.keys(errors).length){ showFormError(errors,Object.keys(errors)[0]); return; }
    data.idnum=normalizeDigits(data.idnum); data.iban=data.iban.replace(/\s+/g,'').toUpperCase();
    {
      const prev=employees.find(x=>x.id===id), prevList=employeeIbanList(prev);
      const mk=raw=>{ const i=ibanBankInfo(raw), old=prevList.find(x=>x.iban===raw); return {id:old?.id||('ib'+Date.now().toString(36)+Math.random().toString(36).slice(2,6)), iban:raw, bankname:i.bankname, accountno:i.accountno, bankcode:i.bankcode}; };
      const primary=data.bankAccountType==='تفويض بنكي'?{type:'تفويض بنكي',delegate_name:data.delegate_name.trim(),delegate_id:data.delegate_id}:{type:'حساب شخصي',delegate_name:'',delegate_id:''};
const list=[data.iban,...extraChecked].filter(Boolean).map(raw=>({...mk(raw),...(raw===data.iban?primary:extraInfo[raw])}));
      const prevActive=prev?.iban;
      const active=list.find(x=>x.iban===prevActive) || list[0] || {iban:'',bankname:'',accountno:''};
      let hist=prev?[...employeeIbanHistory(prev)]:[];
      const lastH=hist.length?[...hist].sort((a,b)=>String(a.from||'').localeCompare(String(b.from||'')))[hist.length-1]:null;
      if(active.iban && (!lastH || lastH.iban!==active.iban)) hist.push({iban:active.iban,bankname:active.bankname,accountno:active.accountno,bankcode:active.bankcode,from:hist.length?todayISO():''});
      data.ibans=list; data.ibanHistory=hist;
if(active.type){ data.bankAccountType=active.type; data.delegate_name=active.delegate_name; data.delegate_id=active.delegate_id; }
      data.iban=active.iban; data.bankname=active.bankname; data.accountno=active.accountno; data.bankcode=String(active.iban||'').slice(4,6);
    }
    if(id && employees.find(x=>x.id===id)?.empcode) data.empcode=employees.find(x=>x.id===id).empcode; else data.empcode=nextEmployeeCode(data.region,'');
    const capacityWarning=validateEmployeeCapacity(data,id);
    const siWarning=validateEmployeeSocialInsurance(data);
    const warnings=[];
    if(capacityWarning){
      warnings.push({
        title:'تجاوز سعة المشروع',
        html:`العدد المضاف سوف يكون أكبر من سعة المشروع <b>(${fmt(capacityWarning.limit)})</b> لفئة <b>${escapeHtml(capacityWarning.role)}</b> في مشروع <b>${escapeHtml(capacityWarning.project)}</b>. هل تريد المتابعة؟`
      });
    }
    if(siWarning){
      warnings.push({
        title:'مخالفة قوانين التأمينات الاجتماعية',
        html:`الموظف المضاف الآن راتبه الإجمالي <b>${money(siWarning.gross)}</b> مخالف لقوانين التأمينات الاجتماعية لأن راتبه الإجمالي أقل من <b>(${money(siWarning.min)})</b>. هل تريد المتابعة؟`
      });
    }
    if(guardSalaryNote){
      const g=guardSalaryNote;
      warnings.push({
        title:'ملاحظة: تعديل راتب حارس',
        html:`راتب <b>${escapeHtml(g.name||'')}</b> سيتغيّر من <b>${money(g.oldTotal)}</b> إلى <b>${money(g.newTotal)}</b>.<br><br>`
          +(g.hasPromos
            ?`• التعديل من هنا يصحّح <b>راتب آخر ترقية</b> (من ${escapeHtml(fmtDMY(g.fromDate))}) وما بعده فقط، أما الشهور السابقة لها فتبقى بالراتب القديم.<br>`
            :`• التعديل من هنا يسري على <b>كل الشهور</b> في المسير حتى الشهور المنتهية، وكأن الراتب كان هكذا من البداية.<br>`)
          +`• لو تريد الراتب الجديد <b>من تاريخ معيّن</b> وتبقى الشهور القديمة بالراتب القديم: اضغط «لا لم أكن انتبه لذلك»، ثم أضفه من شاشة <b>ترقيات الموظفين</b>.<br>`
          +`• الرواتب التي سبق ترحيلها على كشف البنك تبقى بأرقامها القديمة؛ ألغِ ترحيلها ثم رحّلها من جديد لتأخذ الراتب الجديد.<br><br>هل تريد المتابعة؟`
      });
    }
{ const pr=projects.find(x=>String(x.name||'')===String(data.project)), k=roleCapacityKey(data.jobtitle), max=pr&&k?projectRoleSalary(pr,k):0;
if(max>0&&data.lastwage>max+0.01) warnings.push({title:'راتب أعلى من راتب المشروع',html:`راتب الموظف <b>${money(data.lastwage)}</b> أعلى من راتب الفئة في المشروع <b>${money(max)}</b>. هل تريد المتابعة؟`}); }
    if(warnings.length){
      const proceed=await confirmProjectEmployeeWarnings(warnings);
      if(!proceed){ showToast('لم يتم حفظ الموظف.'); return; }
    }
    const idx = employees.findIndex(x=>x.id===id);
    if(idx>=0) data.files={...employeeFileMap(employees[idx]), ...employeeFileMap(data)};
    try{
      if(Object.keys(pendingEmployeeFiles).length) await savePendingEmployeeFiles(id,data);
    }catch(err){
      console.error('Employee file upload failed:',err);
      showToast('تم حفظ بيانات الموظف، لكن تعذر رفع ملف أو أكثر. يمكنك رفعها من تبويب «ملفات الموظف» لاحقاً.');
    }
    if(idx>=0) employees[idx] = data; else employees.push(data);
    if(guardSalaryNote) payDropSnaps(id,guardSalaryNote.fromYm);   // يُعاد حساب الشهور المنتهية بالراتب الجديد
    // احفظ محلياً فوراً، ثم انتظر حفظ Firestore قبل إغلاق النموذج حتى لا يعيد
    // الـ realtime snapshot القديم البيانات مرة أخرى.
    persistLocal();
    let slowSync=false;
    if(window.FB?.saveState){
      // الحفظ المحلي تم فعلاً. لو تأخّرت الكتابة السحابية (مستند كبير/اتصال بطيء) لا نعرض «تعذر الحفظ»؛
      // الكتابة تكمل في الخلفية، ونعرض رسالة أن المزامنة جارية.
      try{ await withTimeout(window.FB.saveState(currentState()), 45000, 'saveState'); }
      catch(err){
        if(String(err?.message||'').startsWith('TIMEOUT:')){ console.warn('Cloud save is slow, continuing in background:',err); slowSync=true; }
        else throw err;
      }
    }
    try{ renderProjectCapacity(); renderProjects(); }catch(e){}
    showToast(slowSync?'تم حفظ بيانات الموظف — المزامنة مع قاعدة البيانات ما زالت جارية في الخلفية':'تم حفظ بيانات الموظف بنجاح');
    resetForm();
    switchView('employees');
    }catch(err){
      console.error('Employee save failed:',err);
      showToast('تعذر حفظ بيانات الموظف. راجع الحقول المطلوبة أو حاول مرة أخرى.');
    }
    }finally{
      if(saveBtn) saveBtn.disabled=false;
      if(saveBtnLabel) saveBtnLabel.textContent=prevLabel||'حفظ بيانات الموظف';
    }
  });

  /* ===== الخصومات من لائحة الجزاءات والخصومات الخاصة بكل مشروع ===== */
  // أجر اليوم = (الأساسي + السكن + المواصلات + بدلات أخرى) ÷ عدد أيام الشهر الفعلية (28/29/30/31)
  // days: عدد أيام الشهر المطلوب؛ إن لم يُمرَّر يُستخدم الشهر الجاري
  function empDayRate(e,days){
    const g=(Number(e?.basicsalary)||0)+(Number(e?.housing)||0)+(Number(e?.transport)||0)+(Number(e?.otherallow)||0);
    return g/(Number(days)>0?Number(days):daysInMonth(currentMonthStr()));
  }
  // أجر اليوم حسب شهر تاريخ معيّن (للإجراءات والجزاءات)
  function empDayRateOn(e,iso){
    const ym=/^\d{4}-\d{2}/.test(String(iso||''))?String(iso).slice(0,7):currentMonthStr();
    const s=empSalaryHist(e).length>=2?empSalaryAt(e,String(iso||'').slice(0,10)):null;
    return empDayRate(s?{...e,basicsalary:s.basic,housing:s.housing,transport:s.transport,otherallow:s.otherallow}:e,daysInMonth(ym));
  }
  /* ===== إضافة الموظف على مشروع آخر (سجل مستقل لكل مشروع) =====
     كل تعيين على مشروع = سجل موظف مستقل: راتبه وحضوره ومسيره وحالاته (إيقاف/إجازة/...) وسعته ولائحة جزاءاته
     خاصة بمشروعه، ويشترك مع السجل الأصلي في البيانات الشخصية والعقد فقط (linkedEmpId). */
  function empLinkRoot(e){ let cur=e, n=0; while(cur?.linkedEmpId && n++<10){ const nx=employees.find(x=>x.id===cur.linkedEmpId); if(!nx) break; cur=nx; } return cur; }
  function empGroupMembers(e){ const root=empLinkRoot(e); return employees.filter(x=>empLinkRoot(x)===root); }
  let lastAddedProj=null;   // آخر تعيين على مشروع جديد (لزر فتح ورقة المباشرة الجديدة)
  function addEmployeeToProject(src, o){
    const np=String(o.project||'').trim(), job=String(o.jobtitle||'').trim(), total=Number(o.total)||0;
    if(!np) return 'اختر المشروع';
    if(!/^\d{4}-\d{2}-\d{2}$/.test(String(o.startDate||''))) return 'اختر تاريخ بداية العمل على المشروع';
    if(!job) return 'اختر الوظيفة';
    if(!(total>0)) return 'اكتب إجمالي الراتب على هذا المشروع';
    const contract=employeeContractInfo(src.id).contract;
    if(!contract) return 'لا يمكن الإضافة: الموظف بدون عقد';
    const pObj=projects.find(x=>sameProjectName(x.name,np)); if(!pObj) return 'المشروع غير موجود';
    if(empGroupMembers(src).some(m=>sameProjectName(m.project,pObj.name))) return 'الموظف مسجل على هذا المشروع بالفعل';
    if(o.endOld){
      if(!/^\d{4}-\d{2}-\d{2}$/.test(String(o.endOldDate||''))) return 'اختر آخر يوم عمل على المشروع القديم';
    }
    src=employees.find(x=>String(x.id)===String(src.id))||src;   // نعدّل السجل الأصلي داخل القائمة (لا نسخة)
    const n=JSON.parse(JSON.stringify(src));
    n.id='e'+Date.now()+Math.random().toString(36).slice(2,5);
    n.linkedEmpId=src.id;
    n.project=pObj.name; n.region=pObj.region||src.region||'';
    n.empcode=nextEmployeeCode(n.region,'');
    n.jobtitle=job; n.startdate=o.startDate;
    n.statuses=[]; n.statusPeriods=[]; n.otherded=''; delete n.projectSince; delete n.projectHistory;
    const sp=projectAllowanceSplit(pObj,roleCapacityKey(job))||{hp:AUTO_HOUSING_PCT,tp:AUTO_TRANSPORT_PCT,op:AUTO_OTHER_PCT};
    const b0=solveBasicForTotal(total,sp.hp,sp.tp,sp.op);
    const h=allowanceAmount(b0,sp.hp), t=allowanceAmount(b0,sp.tp), x=allowanceAmount(b0,sp.op);
    const residual=Math.round(total*100)-Math.round((b0+h+t+x)*100);
    n.basicsalary=Math.round((b0+residual/100)*100)/100; n.housingPct=sp.hp; n.transportPct=sp.tp; n.otherallowPct=sp.op;
    n.housing=h; n.transport=t; n.otherallow=x; n.lastwage=Math.round(total*100)/100;
    const nowIso=new Date().toISOString();
    employees.push(n);
    const newCmId='cm'+Date.now()+Math.random().toString(36).slice(2,7);
    commencements.push({id:newCmId,empId:n.id,employeeName:n.fullname||'',empcode:n.empcode||'',project:n.project,region:n.region||'',dept:n.dept||'',jobtitle:n.jobtitle||'',contractId:contract.id||'',contractCode:contract.contractCode||'',startDate:o.startDate,types:['تعيين على مشروع إضافي'],otherType:'',linkedFrom:src.id,updatedAt:nowIso});
    if(o.endOld){
      // انتهاء العمل على المشروع القديم: حالة «مخالصة» من التاريخ (يبقى راتب شهره المستحق فقط، ولا يظهر بعده)
      const others=empStatusPeriods(src).filter(pp=>pp.k!=='settle');
      src.statusPeriods=[...others,{k:'settle',from:o.endOldDate,to:''}]; src.statuses=[];
    }
    lastAddedProj={cmId:newCmId,newEmpId:n.id,oldEmpId:src.id,oldProject:src.project||'',newProject:n.project,endOld:!!o.endOld,endOldDate:o.endOld?o.endOldDate:''};
    saveEmployees(); saveCommencements();
    try{ renderAllEmployees(); }catch(_){}
    try{ renderAttendance(); }catch(_){}
    try{ renderReports(); }catch(_){}
    try{ renderCommencementList(); }catch(_){}
    return '';
  }
  function showAddProjectDone(info){
    if(!info) return;
    document.getElementById('empAddProjectDoneOverlay')?.remove();
    const ov=document.createElement('div'); ov.className='overlay open'; ov.id='empAddProjectDoneOverlay'; ov.style.cssText='align-items:center;justify-content:center';
    ov.innerHTML=`<div class="card project-warning-box" role="dialog" aria-modal="true" dir="rtl"><h3>تم تعيين الموظف على المشروع الجديد</h3><div class="project-warning-text"><p>✓ أُنشئ سجل الموظف على «<b>${escapeHtml(info.newProject)}</b>» ومعه مباشرة جديدة.</p>${info.endOld?`<p>✓ أُوقف عمله على المشروع القديم «<b>${escapeHtml(info.oldProject||'—')}</b>» — آخر يوم عمل <b>${escapeHtml(fmtDMY(info.endOldDate))}</b> (يُحسب له): لا حضور ولا انصراف ولا مسير بعد هذا التاريخ.</p>`:''}</div><div class="project-warning-actions"><button type="button" class="btn btn-primary" id="apd_comm">📄 فتح ورقة المباشرة الجديدة</button><button type="button" class="btn" id="apd_close">إغلاق</button></div></div>`;
    document.body.appendChild(ov);
    const close=()=>ov.remove();
    ov.addEventListener('mousedown',ev=>{ if(ev.target===ov) close(); });
    document.getElementById('apd_close').onclick=close;
    document.getElementById('apd_comm').onclick=()=>{ close(); openCommencementForRecord(info.cmId); };
  }
  function openAddProjectDialog(e){
    if(!employeeContractInfo(e.id).contract){ empCtxAlert('لا يمكن إضافة الموظف على مشروع آخر: لا يوجد له عقد.'); return; }
    if(!commencementForEmployee(e.id)){ empCtxAlert('لا يمكن إضافة الموظف على مشروع آخر: لا توجد له مباشرة.'); return; }
    document.getElementById('empAddProjectOverlay')?.remove();
    const taken=empGroupMembers(e).map(m=>m.project);
    const popts=projects.filter(x=>!taken.some(t=>sameProjectName(t,x.name))).map(x=>`<option value="${escapeAttr(x.name)}">${escapeHtml(x.name)}</option>`).join('');
    const jobs=uniqueSorted([...employees.map(x=>x.jobtitle),e.jobtitle].filter(Boolean));
    const jopts=jobs.map(j=>`<option value="${escapeAttr(j)}"${j===e.jobtitle?' selected':''}>${escapeHtml(j)}</option>`).join('');
    const ov=document.createElement('div'); ov.className='overlay open'; ov.id='empAddProjectOverlay'; ov.style.cssText='align-items:center;justify-content:center';
    ov.innerHTML=`<div class="card project-warning-box" role="dialog" aria-modal="true" dir="rtl" style="max-height:92vh;overflow:auto"><h3>إضافة الموظف على مشروع آخر</h3><div class="project-warning-text"><p><b>${escapeHtml(e.fullname||'')}</b> — مشروعه الحالي: <b>${escapeHtml(e.project||'—')}</b> — راتبه الحالي: <b>${money(lastWageTotal(e))}</b></p><div class="field"><label>المشروع الجديد</label><select id="ap_project"><option value="">اختر المشروع</option>${popts}</select></div><div class="field"><label>الوظيفة على المشروع الجديد</label><select id="ap_job">${jopts}</select></div><div class="field"><label>إجمالي الراتب على المشروع الجديد</label><input type="number" step="0.01" min="0" id="ap_total" placeholder="يُعبّأ تلقائياً من راتب فئة المشروع إن وُجد"><small id="ap_hint" style="display:block;opacity:.8"></small></div><div class="field"><label>تاريخ بداية العمل على المشروع الجديد</label><input type="date" id="ap_date" value="${todayISO()}"></div><div class="field"><label>العمل على المشروع القديم (${escapeHtml(e.project||'—')})</label><label style="display:block"><input type="radio" name="ap_old" value="keep" checked> يستمر (يعمل على المشروعين معاً)</label><label style="display:block"><input type="radio" name="ap_old" value="end"> ينتهي عمله عليه — آخر يوم عمل: <input type="date" id="ap_enddate" value="${todayISO()}"></label></div><p style="font-size:12px;opacity:.85">يُنشأ للموظف سجل مستقل على المشروع الجديد (كود وظيفي وراتب وحضور ومسير وحالات خاصة به)، ويبقى السجل القديم بحضوره ومسيره وراتبه كما هو. العقد نفسه لا يتغير، ويمكنك لاحقاً إيقاف الموظف أو إعطاؤه إجازة على مشروع دون الآخر من ملف كل سجل.</p></div><div class="project-warning-actions"><button type="button" class="btn btn-primary" id="ap_ok">إضافة على المشروع</button><button type="button" class="btn" id="ap_cancel">إلغاء</button></div></div>`;
    document.body.appendChild(ov);
    const close=()=>ov.remove();
    ov.addEventListener('mousedown',ev=>{ if(ev.target===ov) close(); });
    const $p=id=>document.getElementById(id);
    const autoSalary=()=>{
      const pn=$p('ap_project').value, job=$p('ap_job').value, hint=$p('ap_hint'); hint.textContent='';
      const proj=projects.find(x=>sameProjectName(x.name,pn)), key=roleCapacityKey(job);
      if(proj&&key){ const t=projectRoleSalary(proj,key); if(t>0){ $p('ap_total').value=t; hint.textContent=`راتب فئة «${job}» في مشروع ${pn}: ${money(t)} (يمكنك تعديله)`; return; } hint.textContent=`لا يوجد راتب محدد لفئة «${job}» في هذا المشروع — اكتبه يدوياً`; }
    };
    $p('ap_project').onchange=autoSalary; $p('ap_job').onchange=autoSalary;
    $p('ap_cancel').onclick=close;
    $p('ap_ok').onclick=()=>{
      const np=$p('ap_project').value, job=$p('ap_job').value;
      if(np){ const w=validateEmployeeCapacity({jobtitle:job,project:np}, ''); if(w && !confirm(`تنبيه: المشروع «${w.project}» وصل للحد الأقصى من ${w.role} (${w.current} من ${w.limit}). هل تريد المتابعة؟`)) return; }
      const endOld=document.querySelector('input[name=ap_old]:checked')?.value==='end';
      const err=addEmployeeToProject(e,{project:np,jobtitle:job,total:$p('ap_total').value,startDate:$p('ap_date').value,endOld,endOldDate:$p('ap_enddate').value});
      if(err){ showToast('⚠ '+err); return; }
      close(); showToast('تم إنشاء سجل الموظف على المشروع الجديد');
      showAddProjectDone(lastAddedProj);
    };
  }
  function projectOfEmployee(e){ return projects.find(p=>String(p.name||'')===String(e?.project||'')); }
  function policyForProjectName(name){
    const p=projects.find(x=>String(x.name||'')===String(name||''));
    return (p && Array.isArray(p.penaltiesPolicy) && p.penaltiesPolicy.length) ? p.penaltiesPolicy : projectPenaltyDefaults();
  }
  function policyFor(e){ return policyForProjectName(e?.project); }
  function policyNorm(t){ return String(t||'').replace(/\s+/g,' ').trim(); }
  function policyItemByName(list,name){ const n=policyNorm(name); if(!n) return null; return (list||[]).find(x=>policyNorm(x.name)===n)||null; }
  // أيام الفترة التي يُحسب عليها الراتب = عدد أيام الشهر الفعلي (28/29/30/31)، أو عدد أيام دورة الراتب (28–31)
  function payMonthDaysFor(cols){
    const n=cols&&cols.length?cols.length:0;
    if(n>=28&&n<=31) return n;
    return cols&&cols.length?daysInMonth(cols[0].ym):daysInMonth(currentMonthStr());
  }
  const OVERTIME_FACTOR = 1.5;        // معامل الإضافي (يوم الإضافي = أجر اليوم × 1.5)
  function r2(n){ return Math.round((Number(n)||0)*100)/100; }
  // عدد أيام الخصم الفعلي للبند = أيام اللائحة + (النسبة الإضافية ÷ 100). مثال: يومين + 50% = 2.5 يوم
  function policyEffDays(item){ return (Number(item?.days)||0) + (Number(item?.pct)||0)/100; }
  function policyDaysText(item){
    if(!item) return '—';
    if(item.fixed) return 'مبلغ مقطوع';
    const d=Number(item.days)||0, pc=Number(item.pct)||0;
    if(d>0 && pc>0) return `${d} يوم + ${pc}% من قيمة اليوم`;
    if(pc>0) return `${pc}% من قيمة اليوم`;
    return `${d} يوم`;
  }
  function policyAmount(item,dayRate){ return item ? r2(item.fixed ? (Number(item.amount)||0) : policyEffDays(item)*dayRate) : 0; }
  function policyDefaultNameForCode(code){ return code==='غ' ? 'يوم الغياب بدون عذر' : (code==='س' ? 'الانسحاب من الموقع' : ''); }
  function penRecCode(p){ return (p.code && ATT_CODES.includes(p.code)) ? p.code : (/انسحاب/.test(String(p.type||'')) ? 'س' : 'ج'); }
  // قيمة خصم إجراء واحد: من لائحة المشروع (أيام × أجر اليوم أو مبلغ مقطوع)
  function recordPolicyAmount(e, rec, code, dayRate, listIn){
    const list=listIn||policyFor(e);
    if(rec && rec.manualAmount!=null && rec.manualAmount!=='') return {amount:r2(rec.manualAmount), name:rec.type||'', item:null};
    if(rec && rec.manualDays) return {amount:r2((Number(rec.days)||0)*dayRate), name:rec.type||'', item:null};
    let item=rec ? policyItemByName(list, rec.type) : null;
    if(!item && policyDefaultNameForCode(code)) item=policyItemByName(list, policyDefaultNameForCode(code));
    if(item) return {amount:policyAmount(item,dayRate), name:item.name, item};
    const days = (rec && rec.days!=='' && rec.days!=null) ? (Number(rec.days)||0) : 1;
    return {amount:r2(days*dayRate), name:(rec&&rec.type)||'', item:null};
  }
  /* ===== إجراءات الإضافة (ق تطبيق / ض إضافي): تُضاف للراتب ولا تُخصم =====
     المبلغ = المبلغ اليدوي إن وُجد، وإلا عدد الأيام (الافتراضي 1) × أجر اليوم من راتب المشروع (× 1.5 للإضافي) */
  const ACT_ADD_CODES=['ق','ض'];
  function actAddFactor(code){ return code==='ض' ? OVERTIME_FACTOR : 1; }
  function recordAddAmount(rec, code, dayRate){
    if(rec && rec.manualAmount!=null && rec.manualAmount!=='') return r2(rec.manualAmount);
    const hasD = rec && rec.days!=='' && rec.days!=null;
    const days = hasD ? (Number(rec.days)||0) : 1;
    return r2(days*dayRate*actAddFactor(code));
  }
  function attAdditionsFor(e, cols, dayRate){
    const out={overtime:0,app:0}, isoSet=new Set(cols.map(c=>c.iso));
    const recs=(penalties||[]).filter(p=>String(p.empId)===String(e.id) && isoSet.has(String(p.date||'').slice(0,10)) && ACT_ADD_CODES.includes(penRecCode(p)) && (!e.__scope || sameProjectName(p.project,e.__scope)));
    recs.forEach(rec=>{ const code=penRecCode(rec); out[code==='ض'?'overtime':'app']+=recordAddAmount(rec,code,recDayRate(e,rec,rec.date,dayRate)); });
    // أيام «ض» المسجلة في الحضور بدون إجراء مسجل: يوم إضافي افتراضي (أجر اليوم × 1.5)
    const otRec=new Set(recs.filter(r=>penRecCode(r)==='ض').map(r=>String(r.date||'').slice(0,10)));
    cols.forEach(c=>{ if(!otRec.has(c.iso) && attCodeAt(c.ym,e.id,c.d)==='ض') out.overtime+=dayRate*OVERTIME_FACTOR; });
    out.overtime=r2(out.overtime); out.app=r2(out.app);
    return out;
  }
  // التغطيات ↔ الرواتب: (1) مستحق الحارس المغطّي يُضاف لراتبه إن كان السداد «في الرواتب»، (2) الغائب يُخصم يومه حسب المخالفة المختارة من لائحة المشروع
  // بديل الراحات: كل يوم «ط» مسجل في الإجراءات = راتب حارس المشروع الذي غطّى فيه ÷ 30 (ما لم يكن اليوم مسجلًا في تبويب التغطيات فلا يُحسب مرتين)
  function reliefActionPayAdd(e,cols){
    const isoSet=new Set((cols||[]).map(c=>c.iso)), covDays=new Set(); let s=0;
    (coverage||[]).forEach(c=>{ if(c.guardType!=='manual' && String(c.guardId||'')===String(e.id)) covDays.add(String(c.date||'').slice(0,10)); });
    (penalties||[]).forEach(p=>{
      const d=String(p.date||'').slice(0,10);
      if(String(p.empId)!==String(e.id) || penRecCode(p)!=='ط' || !isoSet.has(d) || covDays.has(d) || (relPayScope && !sameProjectName(p.project,relPayScope))) return;
      if(p.manualAmount!=null && p.manualAmount!=='') { s+=Number(p.manualAmount)||0; return; }
      const days=(p.manualDays && p.days!=='' && p.days!=null) ? (Number(p.days)||0) : 1;
      s+=days*projectGuardSalary(p.project||e.project)/daysInMonth(d.slice(0,7));
    });
    return r2(s);
  }
  function covPayrollAdd(e,cols){
    const isoSet=new Set((cols||[]).map(c=>c.iso)); let s=0;
    (coverage||[]).forEach(c=>{ if(c.guardType!=='manual' && c.paystatus==='payroll' && String(c.guardId||'')===String(e.id) && isoSet.has(String(c.date||'').slice(0,10)) && (!(relPayScope && isReliefEmp(e)) || sameProjectName(c.location,relPayScope))) s+=Number(c.amount)||0; });
    return r2(s);
  }
  function covPenaltyNameFor(empId,iso,code){
    const c=(coverage||[]).find(x=>String(x.absentId||'')===String(empId) && String(x.date||'').slice(0,10)===iso && x.penaltyType && covStatusCode(x.status)===code);
    return c?c.penaltyType:'';
  }
  // بديل الراحات بلا راتب ثابت: أجر اليوم من راتب مشروع الإجراء ÷ أيام الشهر
  function recDayRate(e,rec,iso,dayRate){ return isReliefEmp(e) ? projectGuardSalary(rec&&rec.project)/daysInMonth(String(iso).slice(0,7)) : dayRate; }
  function attDeductionsFor(e, cols, dayRate){
    const list=policyFor(e), out={absence:0,withdrawal:0,penalty:0,absenceCount:0,items:[]};
    const DED=['غ','س','ج'];
    const add=(code,r,iso)=>{
      out[code==='غ'?'absence':(code==='س'?'withdrawal':'penalty')]+=r.amount;
      if(code==='غ') out.absenceCount++;
      out.items.push({date:iso, code, name:r.name, amount:r.amount});
    };
    cols.forEach(c=>{
      // كل إجراء مسجل في هذا اليوم يُخصم حسب لائحة المشروع، بغض النظر عن خانة الحضور
      const recs=(penalties||[]).filter(p=>String(p.empId)===String(e.id) && String(p.date||'').slice(0,10)===c.iso && DED.includes(penRecCode(p)));
      if(recs.length && !attManualAt(c.ym, e.id, c.d)){
        recs.forEach(rec=>{ const code=penRecCode(rec); add(code, recordPolicyAmount(e, rec, code, recDayRate(e,rec,c.iso,dayRate), list), c.iso); });
        return;
      }
      // لا يوجد إجراء مسجل لكن الحضور مسجل غ/س/ج: الخصم الافتراضي من اللائحة
      const code=attCodeAt(c.ym, e.id, c.d);
      if(DED.includes(code)){ const cn=covPenaltyNameFor(e.id,c.iso,code); add(code, recordPolicyAmount(e, cn?{type:cn}:null, code, dayRate, list), c.iso); }
    });
    return out;
  }
  /* ===== payroll statement ===== */
  function monthCols(ym){
    const cols=[]; for(let d=1; d<=daysInMonth(ym); d++) cols.push({ym, d, iso:`${ym}-${String(d).padStart(2,'0')}`});
    return cols;
  }
  // الدوام = كل الأيام المسجلة بأي حرف (ح + أي إجراء) على أساس أيام الشهر الفعلية
  function attWorkDays(cols, empId){
    if(!cols.length) return 0;
    let coded=0; cols.forEach(c=>{ const k=attCodeAt(c.ym, empId, c.d); if(k && k!=='-' && k!=='إجازة') coded++; });
    return Math.min(payMonthDaysFor(cols), coded)+attExtraShifts(cols,empId);
  }
  function payIsPaid(ym,id){ const r=payrollRecords&&payrollRecords[ym]&&payrollRecords[ym][id]; return !!(r&&r.bank&&r.bank.paidAt); }
  // موظف تم صرف راتبه في شهر: مسيره مقفول (حضور/جزاءات/مكافآت/خصومات/إعادة احتساب) حتى «إلغاء الصرف» من كشف البنك
  function payPaidLock(ym,id){ return payIsPaid(ym,id); }
  function payPaidLockToast(){ showToast('تم صرف راتب هذا الموظف لهذا الشهر — لا يمكن التعديل إلا بعد «إلغاء الصرف» من كشف البنك'); }
  function payrollAdjustmentFor(ym, empId){
    return (payrollRecords?.[ym]?.[empId]) || {bonus:0,uniform:0,newspaper:0,advance:0,other:0,internalAction:'',note:''};
  }
  function updatePayrollField(empId,field,value){
    const ym=document.getElementById('payrollMonth')?.value; if(!ym)return;
    if(payPaidLock(ym,empId)){ payPaidLockToast(); renderReports(); return; }
    if(!payrollRecords[ym]) payrollRecords[ym]={};
    payrollRecords[ym][empId]={...payrollAdjustmentFor(ym,empId),[field]:(['bonus','uniform','newspaper','advance','other'].includes(field)?(Number(value)||0):value)};
    persistCloud(); renderReports();
  }
  function payrollAvailableMonths(){
    // الأشهر التي فيها حضور محفوظ يدويًا (استثناءات)
    const set=new Set(Object.keys(attendance||{}).filter(ym=>/^\d{4}-\d{2}$/.test(ym) && attendance[ym] && Object.values(attendance[ym]).some(r=>r&&typeof r==='object'&&Object.keys(r).length)));
    // + الأشهر التي يُحتسب فيها الحضور تلقائيًا (ح) من تاريخ المباشرة حتى الشهر الحالي
    // (الحضور التلقائي لا يُخزَّن في البيانات، فبدون هذا السطر لا يظهر أي شهر في المسير)
    let earliest='';
    (employees||[]).forEach(e=>{ const st=attStartDateFor(e.id); if(st && (!earliest||st<earliest)) earliest=st; });
    if(earliest){
      const cur=currentMonthStr(); let y=Number(earliest.slice(0,4)), m=Number(earliest.slice(5,7)), guard=0;
      while(`${y}-${String(m).padStart(2,'0')}`<=cur && guard++<120){ set.add(`${y}-${String(m).padStart(2,'0')}`); m++; if(m>12){m=1;y++;} }
    }
    return [...set].sort().reverse();
  }
  function nonAttendanceDaysFor(e,ym){
    const start=attStartDateFor(e.id);
    if(!start || start.slice(0,7)!==ym)return 0;
    return Math.max(0,Math.min(daysInMonth(ym),Number(start.slice(8,10))-1));
  }
  // أيام الفترة الواقعة قبل المباشرة (تُحسب من أيام الفترة نفسها، فتصح مع الشهر الكامل ومع الفترات المخصصة)
  function nonAttendanceDaysForCols(e,cols){
    const start=attStartDateFor(e.id); if(!start) return 0;
    let n=0; cols.forEach(c=>{ if(c.iso<start) n++; });
    return Math.min(cols.length,n);
  }
  // لم يباشر خلال كامل الفترة: تاريخ المباشرة بعد آخر يوم فيها، أو لا يوجد تاريخ مباشرة ولا أي حضور مسجل
  function employeeNotStartedFor(e,cols){
    if(!cols.length) return false;
    const start=attStartDateFor(e.id);
    if(start) return cols[cols.length-1].iso<start;
    return !cols.some(c=>attCodeAt(c.ym,e.id,c.d));
  }
  /* ===== تثبيت مسير الشهر المنتهي =====
     الشهر الجاري: يُحسب مباشرة من الحضور والرواتب الحالية.
     الشهر المنتهي: تُحفظ نسخة منه (داخل payrollRecords[الشهر][الموظف].snap) ولا تتغير
     حتى لو تغيّر راتب الموظف أو لائحة المشروع، إلا إذا تغيّر حضور الموظف في ذلك الشهر
     أو إجراءاته أو تعديلات المسير (مكافأة/خصومات...) — وعندها يُعاد الحساب بنفس الراتب المثبّت. */
  const PAY_SNAP_KEYS=['day','basic','housing','transport','otherAllow','monthlyGross','overtime','appAdd','covAdd','bonus','totalEarned','nonWorkDays','nonWorkDed','absenceDays','absence','penalty','withdrawal','gosi','uniform','uniformInv','newspaper','advance','other','deduction','net','insuranceBase','workDays'];
  const PAY_SUM_ZERO={'ح':0,'-':0,'غ':0,'ش':0,'ج':0,'راحة':0,'ط':0,'ض':0,'س':0,'جمع':0,'عيد':0,'ق':0,'إجازة':0,'مرضية':0};
  function payCanFreeze(){ return !(window.HRAuth&&typeof window.HRAuth.canFinance==='function') || !!window.HRAuth.canFinance(); }
  // الموظف يدخل مسير الشهر فقط إذا باشر في هذا الشهر أو قبله (أول حضور له لا يقع بعد نهاية الشهر)
  function reliefPayFor(e,ym,proj){ const old=relPayScope; relPayScope=proj||''; try{ const cols=monthCols(ym); const ad=attAdditionsFor(relPayScope?{...e,__scope:relPayScope}:e,cols,0); return covPayrollAdd(e,cols)+reliefActionPayAdd(e,cols)+ad.overtime+ad.app; } finally { relPayScope=old; } }
  function reliefHasPayInMonth(e,ym){ return reliefPayFor(e,ym,'')>0; }
  function payProjOk(e,ym,pf){ if(!pf) return true; if(isReliefEmp(e)) return reliefPayFor(e,ym,pf)>0; return String(e.project||'')===pf; }
  function employeeInPayrollMonth(e,ym){ return employeeEligibleForHR(e) && !employeeNotStartedFor(e,monthCols(ym)) && !empStoppedForCols(e,monthCols(ym)) && (!isReliefEmp(e) || reliefHasPayInMonth(e,ym)); }
  function payFreezeApplies(ym,cols){
    return !!ym && ym<currentMonthStr() && cols.length===daysInMonth(ym) && cols[0].d===1 && cols.every(c=>c.ym===ym);
  }
  function payInputsFingerprint(e,cols,a){
    const ym=cols[0].ym; let s='';
    cols.forEach(c=>{ s+=(attCodeAt(c.ym,e.id,c.d)||'-')+','; });
    (penalties||[]).forEach(x=>{ if(String(x.empId)===String(e.id) && String(x.date||'').slice(0,7)===ym) s+='|'+JSON.stringify(x); });
    s+='#'+['bonus','uniform','newspaper','advance','other'].map(k=>Number(a[k])||0).join(':');
    (coverage||[]).forEach(x=>{ if(String(x.date||'').slice(0,7)===ym && (String(x.guardId||'')===String(e.id)||String(x.absentId||'')===String(e.id))) s+='^'+[x.id,x.amount,x.paystatus,x.penaltyType,x.status].join(':'); });
    { const iv=invPayrollDeduction(e.id,ym); if(iv) s+='~'+iv; }
    { const stx=empStatusInfo(e,cols); if(stx.text) s+='@'+stx.text; }
    if(isReliefEmp(e)) s+='!relief3';
    if(isReliefEmp(e) || (penalties||[]).some(x=>String(x.empId)===String(e.id) && String(x.date||'').slice(0,7)===ym && penRecCode(x)==='ط')) s+='!v4';   // بديل راحات: يُحسب بأيام التغطية فقط — يُبطل أي نسخة قديمة مثبّتة براتب ثابت
    let h=5381; for(let i=0;i<s.length;i++) h=((h<<5)+h+s.charCodeAt(i))|0;
    return (h>>>0).toString(36)+'.'+s.length.toString(36);
  }
  let paySnapTimer=null;
  function payStoreSnap(ym,empId,st,fp){
    if(!payCanFreeze() || st.notStarted || !(st.monthlyGross>0)) return;   // لا نثبّت راتب صفري (بيانات مالية لم تُحمَّل)
    if(!payrollRecords[ym]) payrollRecords[ym]={};
    const rec=payrollRecords[ym][empId]=payrollRecords[ym][empId]||{bonus:0,uniform:0,newspaper:0,advance:0,other:0,internalAction:'',note:''};
    const p={}; PAY_SNAP_KEYS.forEach(k=>{ if(st[k]) p[k]=st[k]; });
    const sum={}; Object.keys(st.sum||{}).forEach(k=>{ if(st.sum[k]) sum[k]=st.sum[k]; });
    rec.snap={v:2,fp,p,sum,ded:st.dedItems||[],held:st.held?1:0,stt:st.statusText||'',at:new Date().toISOString()};
    clearTimeout(paySnapTimer); paySnapTimer=setTimeout(()=>persistCloud(null),700);
  }
  function payStatementFromSnap(snap,cols,a){
    const st={ym:cols[0].ym,notStarted:false,frozen:true};
    PAY_SNAP_KEYS.forEach(k=>{ st[k]=Number(snap.p&&snap.p[k])||0; });
    st.sum=Object.assign({},PAY_SUM_ZERO,snap.sum||{});
    st.dedItems=Array.isArray(snap.ded)?snap.ded:[]; st.adjustment=a; st.held=!!snap.held; st.statusText=snap.stt||'';
    return st;
  }
  /* ===== بديل الراحات: سطر مستقل لكل مشروع في المسير وكشف البنك ===== */
  const RELIEF_MONEY=['overtime','appAdd','bonus','nonWorkDed','gosi','absence','penalty','withdrawal','uniform','uniformInv','newspaper','advance','other','deduction'];
  function reliefSplit(e,cols,total){
    if(!isReliefEmp(e)) return null;
    const isoSet=new Set(cols.map(c=>c.iso)), id=String(e.id), found=[];
    const add=(name,date)=>{ const n=String(name||'').trim(), d=String(date||'').slice(0,10); if(!n||!isoSet.has(d)) return; let g=found.find(x=>sameProjectName(x.project,n)); if(!g){ g={project:n,days:new Set()}; found.push(g); } g.days.add(d); };
    (coverage||[]).forEach(c=>{ if(c.guardType!=='manual' && c.paystatus==='payroll' && String(c.guardId||'')===id) add(c.location,c.date); });
    (penalties||[]).forEach(p=>{ if(String(p.empId)===id && penRecCode(p)==='ط') add(p.project,p.date); });
    const old=relPayScope; let parts;
    try{ parts=found.map(g=>{ relPayScope=g.project; return {project:g.project,days:g.days.size,cov:r2(covPayrollAdd(e,cols)+reliefActionPayAdd(e,cols))}; }).filter(x=>x.cov>0); } finally { relPayScope=old; }
    const rest=r2((Number(total.covAdd)||0)-parts.reduce((t,x)=>t+x.cov,0));
    if(rest>0.05) parts.push({project:REL_NOPROJ,days:0,cov:rest});
    if(!parts.length) return null;
    parts.sort((a,b)=>b.cov-a.cov);
    // المبالغ العامة (مكافأة/سلفة/خصومات) على سطر المشروع الأكبر، وتُوزَّع بالنسبة فقط إن كان سيصبح صافيه سالبًا
    const sumCov=parts.reduce((t,x)=>t+x.cov,0), extra=r2((Number(total.totalEarned)||0)-(Number(total.covAdd)||0));
    const prorate=parts[0].cov+extra-(Number(total.deduction)||0)<0;
    const used={}, out=[];
    for(let i=parts.length-1;i>=0;i--){
      const x=parts[i], p={...total};
      RELIEF_MONEY.concat('covAdd').forEach(k=>{
        const all=Number(total[k])||0;
        const v=i===0 ? r2(all-(used[k]||0)) : (k==='covAdd'?x.cov:(prorate?r2(all*x.cov/sumCov):0));
        p[k]=v; used[k]=r2((used[k]||0)+v);
      });
      p.totalEarned=r2(p.covAdd+p.overtime+p.appAdd+p.bonus); p.net=r2(p.totalEarned-p.deduction);
      if(i>0){ p.nonWorkDays=0; p.absenceDays=0; }
      out.unshift({project:x.project,days:x.days,p,main:i===0});
    }
    return out;
  }
  function reliefZero(total){ const p={...total,covAdd:0,totalEarned:0,net:0,nonWorkDays:0,absenceDays:0}; RELIEF_MONEY.forEach(k=>{ p[k]=0; }); return p; }
  // صفوف العرض: صف لكل مشروع لبديل الراحات، وصف واحد لغيره
  function payDisplayParts(e,cols,p,pf){
    if(!isReliefEmp(e)) return [{project:e.project||e.region||'',label:e.project||e.region||'',p,main:true}];
    const old=relPayScope; relPayScope=''; let split;
    try{ split=reliefSplit(e,cols,payrollStatementForCols(e,cols)); } finally { relPayScope=old; }
    if(split&&pf) split=split.filter(x=>sameProjectName(x.project,pf));
    if(!split||!split.length) return [{project:pf||'',label:pf||'بديل راحات (متنقل)',p,main:true}];
    return split.map(x=>({...x,label:x.project+(x.days?` (${x.days} يوم)`:'')}));
  }
  function payrollStatementForCols(e,cols,sumIn){
    if(relPayScope && isReliefEmp(e)){   // عرض مشروع واحد: نحسب الإجمالي أولًا ثم نأخذ حصة المشروع
      const scope=relPayScope; relPayScope='';
      try{ const total=payrollStatementForCols(e,cols,sumIn), x=(reliefSplit(e,cols,total)||[]).find(y=>sameProjectName(y.project,scope)); return x?x.p:reliefZero(total); }
      finally { relPayScope=scope; }
    }
    const ym=cols.length?cols[0].ym:currentMonthStr();
    if(cols.length&&cols[0].d===1&&cols.length===daysInMonth(ym)&&cols.every(c=>c.ym===ym)){ const pr=payrollRecords&&payrollRecords[ym]&&payrollRecords[ym][e.id]; if(pr&&pr.bank&&pr.bank.paidAt&&pr.snap&&pr.snap.v===2&&pr.snap.p) { const st0=payStatementFromSnap(pr.snap,cols,payrollAdjustmentFor(ym,e.id)); if(!st0.statusText) st0.statusText=empStatusInfo(e,cols).text; return st0; } }   // مصروف: الأرقام مثبّتة ولا تتغير (الحالة للعرض فقط)
    if(!payFreezeApplies(ym,cols) || employeeNotStartedFor(e,cols)) return payrollComputeStatement(e,cols,sumIn);
    const a=payrollAdjustmentFor(ym,e.id), fp=payInputsFingerprint(e,cols,a), snap=a.snap;
    if(snap && snap.v===2 && snap.fp===fp && snap.p) return payStatementFromSnap(snap,cols,a);          // نسخة مثبتة وسليمة
    // لا توجد نسخة بعد، أو تغيّر الحضور/الإجراءات/التعديلات: نعيد الحساب بالراتب المثبّت (إن وُجد) ونحفظ النسخة
    const base=(snap&&snap.p)?{...e,basicsalary:snap.p.basic||0,housing:snap.p.housing||0,transport:snap.p.transport||0,otherallow:snap.p.otherAllow||0}:e;
    const st=payrollComputeStatement(base,cols,sumIn);
    payStoreSnap(ym,e.id,st,fp);
    return st;
  }
  // إعادة احتساب شهر منتهي بالرواتب الحالية (بحذف النسخ المثبتة ليعاد تثبيتها)
  function payUnfreezeMonth(ym){
    let n=0; const m=payrollRecords[ym]||{};
    Object.keys(m).forEach(id=>{ if(m[id]&&m[id].snap&&!payIsPaid(ym,id)){ delete m[id].snap; n++; } });
    return n;
  }
  /* ===== حالة الموظف وأثرها على المسير =====
     كل الحالات عدا الإجازة المرضية = الراتب يُحسب ويظهر في سطر الموظف لكنه لا يدخل في إجمالي المسير.
     الإجازة المرضية = حساب عادي وتظهر الحالة في الملاحظات. */
  // فترات الحالة: [{k, from, to}] — to فارغ = مفتوحة. الحالات القديمة بلا تواريخ (statuses) تُعامل كفترة بلا تاريخ (تؤثر على المسير فقط كما كانت)
  function empStatusPeriods(e){
    const out=[]; if(!e) return out;
    (Array.isArray(e.statusPeriods)?e.statusPeriods:[]).forEach(x=>{ if(x && EMP_STATUS_LIST.some(s=>s.k===x.k)) out.push({k:x.k,from:String(x.from||'').slice(0,10),to:EMP_STATUS_LIST.find(z=>z.k===x.k).single?'':String(x.to||'').slice(0,10),...(x.notice?{notice:Number(x.notice)}:{})}); });
    (Array.isArray(e.statuses)?e.statuses:[]).forEach(k=>{ if(EMP_STATUS_LIST.some(s=>s.k===k) && !out.some(x=>x.k===k)) out.push({k,from:'',to:''}); });
    return out;
  }
  // بداية أثر الحالة: المخالصة تاريخها = آخر يوم عمل، فيبدأ أثرها من اليوم التالي؛ باقي الحالات من تاريخها نفسه
  function stEff(p){ if(p&&p.k==='resign'&&p.notice&&p.from) return addDaysISO(p.from,p.notice);  return (p&&p.k==='settle'&&p.from)?addDaysISO(p.from,1):(p?p.from:''); }
  function empStatusRangeText(p){ if(p&&p.k==='settle'&&p.from) return ` (آخر يوم عمل ${fmtDMY(p.from)})`; return (p.from||p.to)?` (${p.from?'من '+fmtDMY(p.from):''}${p.to?' إلى '+fmtDMY(p.to):' — مفتوحة'})`:''; }
  function empStatusInfo(e,cols){
    const per=empStatusPeriods(e);
    // مخالصة محفوظة من شاشة «المخالصة» بدون حالة «مخالصة» في ملف الموظف: تُعامل كحالة مخالصة (آخر مخالصة محفوظة له)
    if(e && !per.some(p=>p.k==='settle')){
      const rs=(Array.isArray(settlements)?settlements:[]).filter(r=>r&&String(r.empId)===String(e.id)&&r.endISO).sort((x,y)=>String(y.savedAt||'').localeCompare(String(x.savedAt||'')));
      if(rs.length) per.push({k:'settle',from:String(rs[0].endISO).slice(0,10),to:''});
    }
    if(!per.length) return {held:false,text:''};
    const a=cols&&cols.length?cols[0].iso:'', b=cols&&cols.length?cols[cols.length-1].iso:'';
    // المخالصة: تاريخها = آخر يوم عمل (أثرها يبدأ من اليوم التالي) لكن لازم تظهر في مسير شهر المخالصة نفسه، فنقارن بتاريخها هي مش بتاريخ بداية أثرها
    const hit=per.filter(p=>!a || ((!p.to||p.to>=a) && (!p.from||(p.k==='settle'?p.from:stEff(p))<=b)));
    const settled=per.some(p=>p.k==='settle');
    const held=hit.some(p=>EMP_STATUS_LIST.find(s=>s.k===p.k).hold && !(p.k==='mgmt'&&settled));
    return {held, text:hit.length?((held?'راتب موقوف: ':'')+hit.map(p=>EMP_STATUS_LIST.find(s=>s.k===p.k).label+empStatusRangeText(p)).join('، ')):''};
  }
  // رمز الحضور الذي تفرضه الحالة في يوم معيّن (للفترات المؤرّخة فقط): استقالة/إيقاف ← (-) ، تغيب ← (غ) ، إجازة ← (ق)
  function attStatusDefAt(empId,iso){
    const e=employees.find(x=>String(x.id)===String(empId)); if(!e) return null;
    const hit=empStatusPeriods(e).filter(p=>p.from && iso>=stEff(p) && (!p.to||iso<=p.to) && EMP_STATUS_LIST.find(s=>s.k===p.k).code); if(!hit.length) return null;
    hit.sort((x,y)=>EMP_STATUS_PRIORITY.indexOf(x.k)-EMP_STATUS_PRIORITY.indexOf(y.k));
    return EMP_STATUS_LIST.find(s=>s.k===hit[0].k);
  }
  function attStatusCodeAt(empId,iso){ const d=attStatusDefAt(empId,iso); return d?d.code:''; }
  function attStatusOverride(empId,iso,raw){
    { const pe=employees.find(x=>String(x.id)===String(empId)); if(pe&&!isReliefEmp(pe)&&projectClosedOn(pe.project,iso)) return ''; }
    if(iso>todayISO()) return '';
    const st=attStartDateFor(empId); if(!st||iso<st) return '';
    const d=attStatusDefAt(empId,iso); if(!d) return '';
    if(d.k==='mgmt'){ const day=Number(iso.slice(8,10)), saved=((attendance[iso.slice(0,7)]||{})[empId]||{})[day]; if(saved) return ''; }   // المسجل يدوياً يُحترم
    // الإيقاف/الاستقالة/الإجازة السنوية تفرض رمزها على كل الأيام؛ باقي الحالات تحترم ما أُدخل يدويًا (غياب/جزاء/تغطية...)
    if(!d.force && !(raw===undefined||raw===''||raw==='ح')) return '';
    return d.code;
  }
  // الموظف المنتهي (إيقاف/استقالة/تغيب/مخالصة): لا يظهر في حضور ولا مسير أي فترة تبدأ من تاريخ الحالة أو بعده
  function empStoppedForCols(e,cols){
    if(cols&&cols.length&&e&&!isReliefEmp(e)&&projectClosedOn(e.project,cols[0].iso)) return true;
    if(!cols||!cols.length) return false;
    if(empStatusPeriods(e).some(p=>(p.k==='stop'||p.k==='resign'||p.k==='settle'||p.k==='absent') && p.from && cols[0].iso>=stEff(p))) return true;
    // مخالصة محفوظة من شاشة «المخالصة» (حتى لو لم تُضف حالة «مخالصة» في ملف الموظف): تاريخها آخر يوم عمل، فلا يظهر من اليوم التالي له فصاعدًا
    return (Array.isArray(settlements)?settlements:[]).some(r=>r&&String(r.empId)===String(e.id)&&r.endISO&&cols[0].iso>=addDaysISO(String(r.endISO).slice(0,10),1));
  }
  /* ===== ترقيات الحراس: راتب جديد من تاريخ معيّن (salaryHistory) =====
     كل عنصر: {from:'YYYY-MM-DD' ('' = الراتب الأصلي), basic, housing, transport, otherallow, at}
     الشهور قبل التاريخ تُحسب بالراتب القديم، ومن التاريخ بالراتب الجديد (الشهر المختلط يُحسب بمتوسط الأيام). */
  function empSalaryHist(e){ return Array.isArray(e?.salaryHistory)?e.salaryHistory.filter(x=>x&&typeof x==='object').slice().sort((a,b)=>String(a.from||'').localeCompare(String(b.from||''))):[]; }
  function empSalaryAt(e,iso){ const h=empSalaryHist(e); if(!h.length) return null; let pick=null; h.forEach(x=>{ if(!x.from||x.from<=iso) pick=x; }); return pick||h[0]; }
  function payEffectiveEmp(e,cols){
    const h=empSalaryHist(e); if(h.length<2||!cols||!cols.length) return e;
    const acc={basic:0,housing:0,transport:0,otherallow:0};
    cols.forEach(c=>{ const s=empSalaryAt(e,c.iso); Object.keys(acc).forEach(k=>{ acc[k]+=Number(s[k])||0; }); });
    const n=cols.length;
    return {...e,basicsalary:r2(acc.basic/n),housing:r2(acc.housing/n),transport:r2(acc.transport/n),otherallow:r2(acc.otherallow/n)};
  }
  // مسح النسخ المثبّتة لمسير الموظف من شهر معيّن فصاعدًا ('' = كل الشهور) ليُعاد حسابها بالراتب الجديد
  function payDropSnaps(empId,fromYm){
    Object.keys(payrollRecords||{}).forEach(ym=>{
      if(!/^\d{4}-\d{2}$/.test(ym)||(fromYm&&ym<fromYm)) return;
      const rec=payrollRecords[ym]&&payrollRecords[ym][empId]; if(rec&&rec.snap&&!payIsPaid(ym,empId)) delete rec.snap;
    });
  }
  function empSalaryTotal(x){ return r2((Number(x?.basic)||0)+(Number(x?.housing)||0)+(Number(x?.transport)||0)+(Number(x?.otherallow)||0)); }
  function payrollComputeStatement(e,cols,sumIn){
    e=payEffectiveEmp(e,cols);
    const ym=cols.length?cols[0].ym:currentMonthStr(), sum=sumIn||attSummaryForCols(cols,e.id), a=payrollAdjustmentFor(ym,e.id);
    const rel0=isReliefEmp(e);   // بديل راحات: بلا راتب ثابت — يُحاسب بأيام التغطية فقط من راتب المشروع الذي غطّى فيه
    const basic=rel0?0:(Number(e.basicsalary)||0),housing=rel0?0:(Number(e.housing)||0),transport=rel0?0:(Number(e.transport)||0),otherAllow=rel0?0:(Number(e.otherallow)||0);
    const MD=payMonthDaysFor(cols), monthlyGross=basic+housing+transport+otherAllow, day=empDayRate(e,MD);
    const addn=attAdditionsFor(e,cols,day), overtime=addn.overtime, appAdd=addn.app, covAdd=r2(covPayrollAdd(e,cols)+reliefActionPayAdd(e,cols)), bonus=Number(a.bonus)||0, totalEarned=r2(monthlyGross+overtime+appAdd+covAdd+bonus);
    const notStarted=employeeNotStartedFor(e,cols);
    // فترة لم تنتهِ بعد (الشهر الجاري): يُستحق الراتب بعدد الأيام المنقضية فقط (من المباشرة حتى اليوم) ويزيد يوميًا تلقائيًا حتى اكتمال الشهر
    const periodOpen=cols.length>0 && cols[cols.length-1].iso>todayISO();
    let nonWorkDays;
    if(notStarted) nonWorkDays=MD;
    else if(periodOpen){ const st=attStartDateFor(e.id)||'', td=todayISO(); let el=0, dash=0; cols.forEach(c=>{ if(c.iso<=td && (!st||c.iso>=st)){ el++; { const k0=attCodeAt(c.ym,e.id,c.d); if(k0==='-'||k0==='إجازة') dash++; } } }); nonWorkDays=Math.min(MD, MD-Math.min(MD,el)+dash); }
    else nonWorkDays=Math.min(MD, nonAttendanceDaysForCols(e,cols)+(sum['-']||0)+(sum['إجازة']||0));   // (-) والإجازة السنوية: يُخصم يومها كأنه لم يحضر، ولا يدخل في الغياب
    if(rel0) nonWorkDays=0;   // لا خصم لأيام عدم الدوام: لا راتب ثابت أصلًا
    const paidDays=MD-nonWorkDays, nonWorkDed=notStarted?r2(monthlyGross):r2(nonWorkDays*day);
    const ded=attDeductionsFor(e,cols,day), penalty=ded.penalty, withdrawal=ded.withdrawal;
    // الغياب (غ) حسب لائحة المشروع، والانكشاف (ش) يوم بأجر اليوم الإجمالي
    const absenceDays=ded.absenceCount+(sum['ش']||0), absence=r2(ded.absence+(sum['ش']||0)*day);
    const project=projects.find(p=>String(p.name||'')===String(e.project||''));
    const insuranceBase=basic+housing;
    // التأمينات الاجتماعية: حصة الموظف فقط من (الأساسي + السكن)، وتُخصم إذا كانت مفعّلة في المشروع
    const gosi=(project?.siEnabled && !notStarted) ? r2(insuranceBase*(Number(project.siGuardRate)||SI_GUARD_RATE)/100*paidDays/MD) : 0;
    const uniformInv=invPayrollDeduction(e.id,ym), uniform=r2((Number(a.uniform)||0)+uniformInv),newspaper=Number(a.newspaper)||0,advance=Number(a.advance)||0,other=Number(a.other)||0;
    const deduction=r2(nonWorkDed+gosi+absence+penalty+withdrawal+uniform+newspaper+advance+other);
    const stI=empStatusInfo(e,cols);
    return {held:stI.held,statusText:stI.text,ym,day,basic,housing,transport,otherAllow,monthlyGross,overtime,appAdd,covAdd,bonus,totalEarned,nonWorkDays,nonWorkDed,absenceDays,absence,penalty,withdrawal,gosi,uniform,uniformInv,newspaper,advance,other,deduction,net:r2(totalEarned-deduction),notStarted,insuranceBase,sum,workDays:attWorkDays(cols,e.id),adjustment:a,dedItems:ded.items};
  }
  function payrollStatementFor(e){
    const ym=document.getElementById('payrollMonth')?.value||payrollAvailableMonths()[0]||currentMonthStr();
    return payrollStatementForCols(e,monthCols(ym));
  }
  function refreshPayrollMonthOptions(){
    const sel=document.getElementById('payrollMonth'); if(!sel)return;
    const months=payrollAvailableMonths(), old=sel.value;
    sel.innerHTML=months.length?months.map(m=>`<option value="${escapeAttr(m)}">${escapeHtml(monthLabel(m))}</option>`).join(''):'<option value="">لا توجد مسيرات متاحة</option>';
    sel.value=months.includes(old)?old:(months[0]||'');
  }
  function refreshPayrollFilters(){
    refreshPayrollStatusFilter();
    const pf=document.getElementById('payrollProjectFilter'),rf=document.getElementById('payrollRegionFilter'); if(!pf||!rf)return;
    const pv=pf.value,rv=rf.value,ps=[...new Set(employees.map(e=>String(e.project||'').trim()).filter(Boolean))].sort(),rs=[...new Set(employees.map(e=>String(e.region||'').trim()).filter(Boolean))].sort();
    pf.innerHTML='<option value="">كل المشاريع</option>'+ps.map(x=>`<option value="${escapeAttr(x)}">${escapeHtml(x)}</option>`).join('');
    rf.innerHTML='<option value="">كل المناطق</option>'+rs.map(x=>`<option value="${escapeAttr(x)}">${escapeHtml(x)}</option>`).join('');
    pf.value=ps.includes(pv)?pv:''; rf.value=rs.includes(rv)?rv:'';
  }
  const employeeReportOpen = new Set();
  function employeeReportRecords(){
    const rows=employees.map(e=>({key:'emp:'+e.id,emp:e,name:e.fullname||'—',code:e.empcode||'',project:e.project||'',isEmployee:true}));
    const norm=s=>String(s||'').trim().replace(/\s+/g,' ').toLocaleLowerCase('ar');
    const known=new Set(rows.map(r=>norm(r.name)));
    (coverage||[]).forEach(c=>{
      const candidates=[
        {name:c.guardName||'',code:'',project:c.location||c.project||'',role:'حارس تغطية',kind:'guard'},
        {name:c.absentName||c.absent||'',code:'',project:c.location||c.project||'',role:'اسم الغائب في التغطية',kind:'absent'}
      ];
      candidates.forEach(x=>{
        const name=String(x.name||'').trim(); if(!name||known.has(norm(name)))return;
        const key='covname:'+norm(name); if(rows.some(r=>r.key===key))return;
        rows.push({key,name,code:'—',project:x.project,isEmployee:false,coverageRole:x.role});
      });
    });
    return rows.sort((a,b)=>a.name.localeCompare(b.name,'ar'));
  }
  function reportAttendanceRows(emp){
    const start=attStartDateFor(emp.id)||String(emp.startdate||'').slice(0,10), end=todayISO();
    if(!start)return [];
    const out=[]; let cursor=start.slice(0,7), last=end.slice(0,7);
    const fr=k=>empStatusPeriods(emp).filter(p=>p.k===k&&p.from).map(p=>stEff(p)).sort()[0]||'', endStop=[fr('stop'),fr('resign'),fr('settle')].filter(Boolean).sort()[0]||'', endAbs=fr('absent');
    while(cursor<=last){
      const rec=effectiveAttendanceRecord(cursor,emp.id), max=Math.min(daysInMonth(cursor),Number(cursor===last?end.slice(8,10):daysInMonth(cursor)));
      for(let d=1;d<=max;d++){
        const date=`${cursor}-${String(d).padStart(2,'0')}`; if(date<start||date>end)continue;
        const code=rec[d]||''; if(!code)continue;
        if(endStop && date>=endStop) continue;                                  // بعد الإيقاف/الاستقالة لا حضور
        if(endAbs && date.slice(0,7)>endAbs.slice(0,7)) continue;               // بعد شهر التغيب لا يظهر
        out.push({date,code});
      }
      const [y,m]=cursor.split('-').map(Number); cursor=m===12?`${y+1}-01`:`${y}-${String(m+1).padStart(2,'0')}`;
    }
    return out;
  }
  function employeeReportSummary(r){
    if(!r.isEmployee){
      const related=(coverage||[]).filter(c=>[c.guardName,c.absentName,c.absent].some(n=>String(n||'').trim()===r.name));
      return `<div class="employee-report-summary"><div class="employee-summary-grid"><div><small>نوع السجل</small><b>اسم وارد في التغطيات فقط</b></div><div><small>المشروع / الموقع</small><b>${escapeHtml(r.project||'—')}</b></div><div><small>عدد سجلات التغطية</small><b>${related.length}</b></div></div><div class="employee-summary-actions"><span class="pill pill-amber">لا يوجد ملف موظف مرتبط</span></div></div>`;
    }
    const e=r.emp, ci=employeeContractInfo(e.id), c=ci.contract, cm=employeeCommencementInfo(e), cov=(coverage||[]).filter(x=>String(x.guardId||'')===String(e.id)||String(x.absentId||'')===String(e.id)||String(x.guardName||'').trim()===String(e.fullname||'').trim()||String(x.absentName||x.absent||'').trim()===String(e.fullname||'').trim()), pays=payrollAvailableMonths().length;
    return `<div class="employee-report-summary"><div class="employee-summary-grid"><div><small>الاسم</small><b>${escapeHtml(e.fullname||'—')}</b></div><div><small>الكود الوظيفي</small><b>${escapeHtml(e.empcode||'—')}</b></div><div><small>العقد</small><b>${escapeHtml(c?.contractNo||c?.contractCode||c?.code||ci.status||'بدون عقد')}</b></div><div><small>المباشرة</small><b>${cm?`مباشر — ${escapeHtml(fmtDMY(cm.startDate||''))}`:'غير مباشر'}</b></div><div><small>المشروع</small><b>${escapeHtml(e.project||'—')}</b></div><div><small>الوظيفة</small><b>${escapeHtml(e.jobtitle||'—')}</b></div></div><div class="employee-summary-actions"><span class="pill pill-gray">${cov.length} تغطية</span><span class="pill pill-gray">${pays} شهر رواتب متاح</span><button type="button" class="btn btn-sm employee-full-profile" data-full-employee="${escapeAttr(e.id)}">عرض كامل بيانات الموظف <span aria-hidden="true">↗</span></button></div></div>`;
  }
  function closeEmployeeReportOverlayForSource(){
    // عند فتح شاشة المصدر من داخل الملف الشامل، أغلق النافذة العائمة تلقائيًا
    // حتى لا تبقى فوق الشاشة وتمنع رؤية التبويب الذي تم فتحه.
    document.getElementById('employeeProfileModal')?.remove();
    document.body.classList.remove('employee-profile-open');
    document.getElementById('employeeReportContextMenu')?.remove();
  }
  function openEmployeeInputFromReport(empId){
    closeEmployeeReportOverlayForSource();
    hrSourceReadOnly=false; hrSourceEmployeeId=''; hrSourceMonth='';
    loadIntoForm(empId); expandParentGroup('add'); switchView('add');
  }
  function openAttendanceFromReport(empId,ym){
    closeEmployeeReportOverlayForSource();
    hrSourceReadOnly=true; hrSourceEmployeeId=String(empId||''); hrSourceMonth=ym||currentMonthStr();
    const m=document.getElementById('attMonth'); if(m) m.value=hrSourceMonth;
    attState.mode='month'; attState.calDate=''; attState.from=''; attState.to='';
    expandParentGroup('attendance'); switchView('attendance');
    showToast('تم فتح الحضور والانصراف للعرض فقط — لا يمكن تعديل السجل من هنا');
  }
  function openPayrollFromReport(empId,ym){
    closeEmployeeReportOverlayForSource();
    hrSourceReadOnly=true; hrSourceEmployeeId=String(empId||''); hrSourceMonth=ym||currentMonthStr();
    window.currentReport='payroll';
    expandParentGroup('reports'); switchView('reports');
    setTimeout(()=>{
      const sel=document.getElementById('payrollMonth'); if(sel){ sel.value=hrSourceMonth; }
      const search=document.getElementById('payrollSearch'); if(search){ const e=employees.find(x=>String(x.id)===String(empId)); search.value=e?.empcode||e?.fullname||''; }
      renderReports();
    },0);
    showToast('تم فتح المسير للعرض فقط — لا يمكن تعديل بيانات المسير من هنا');
  }
  function employeeReportSourceMenu(ev,action,label){
    ev.preventDefault(); ev.stopPropagation();
    document.getElementById('employeeReportContextMenu')?.remove();
    const menu=document.createElement('div'); menu.id='employeeReportContextMenu'; menu.className='employee-report-context-menu';
    menu.innerHTML=`<button type="button">${escapeHtml(label||'فتح شاشة الإدخال')}</button>`;
    menu.querySelector('button').onclick=()=>{menu.remove();action();};
    document.body.appendChild(menu);
    menu.style.left=Math.max(8,Math.min(ev.clientX,window.innerWidth-270))+'px';
    menu.style.top=Math.max(8,Math.min(ev.clientY,window.innerHeight-70))+'px';
    setTimeout(()=>document.addEventListener('click',()=>menu.remove(),{once:true}),0);
  }

  /* ===== حالة الموظف داخل ملفه: لكل حالة خانة وتواريخها وزر «حفظ» مستقل ===== */
  function renderEmployeeStatusSection(modal,e){
    const host=modal.querySelector('[data-status-host]'); if(!host) return;
    const canEdit=!window.HRAuth || typeof window.HRAuth.canView!=='function' || window.HRAuth.canView('add');
    const cur=()=>employees.find(x=>String(x.id)===String(e.id))||e;
    let draft=empStatusPeriods(e).map(p=>({...p}));
    const msgs={};   // رسالة آخر حفظ لكل حالة
    const sig=arr=>JSON.stringify(arr.map(p=>[p.from||'',p.to||'']).sort());
    const statusHtml=k=>{
      const mine=draft.filter(p=>p.k===k), saved=empStatusPeriods(cur()).filter(p=>p.k===k), m=msgs[k];
      const dirty=sig(mine)!==sig(saved);
      return dirty?`<span class="emp-status-msg dirty">● تعديلات غير محفوظة</span>`:(m?`<span class="emp-status-msg ${m.bad?'bad':'ok'}">${escapeHtml(m.text)}</span>`:(saved.length?`<span class="emp-status-msg ok">محفوظة</span>`:''));
    };
    // تحديث سطر الحالة فقط (بدون إعادة رسم الخانات) حتى لا يضيع المؤشر أثناء كتابة التاريخ
    const refreshLine=k=>{ const el=host.querySelector(`[data-st-line="${k}"]`); if(el) el.innerHTML=statusHtml(k); };
    const draw=()=>{
      host.innerHTML=`<h3>حالة الموظف <span class="employee-section-count">تؤثر تلقائيًا على المسير والحضور وسعة المشروع</span></h3>
        <div class="emp-status-chips">${EMP_STATUS_LIST.map(s=>{
          const on=draft.some(p=>p.k===s.k), has=empStatusPeriods(cur()).some(p=>p.k===s.k);
          return `<label class="emp-status-chip${on?' is-on':''}" title="${escapeAttr(s.desc||'')}"><input type="checkbox" data-st-toggle="${s.k}" ${on?'checked':''} ${canEdit?'':'disabled'}><span>${escapeHtml(s.label)}</span>${has?'<i class="emp-status-dot" title="محفوظة"></i>':''}</label>`;
        }).join('')}</div>
        <div class="emp-status-details">${EMP_STATUS_LIST.map(s=>{
          const mine=draft.map((p,i)=>({p,i})).filter(x=>x.p.k===s.k);
          const saved=empStatusPeriods(cur()).filter(p=>p.k===s.k);
          if(!mine.length && !saved.length) return '';
          const status=statusHtml(s.k);
          let extra='';
          if(s.k==='settle' && saved.length){
            const hasDoc=(settlements||[]).some(r=>r&&String(r.empId)===String(e.id));
            extra=`<div class="emp-status-actions"><button type="button" class="btn btn-sm btn-primary" data-st-open-settle>📄 ${hasDoc?'فتح ورقة المخالصة المحفوظة':'فتح ورقة المخالصة لحفظها'}</button>${hasDoc?'<span class="emp-status-msg ok">✓ المخالصة محفوظة</span>':'<span class="emp-status-msg dirty">لم تُحفظ ورقة المخالصة بعد</span>'}</div>`;
          }
          const rows=mine.length?mine.map(x=>s.single
            ? `<div class="emp-status-period"><label>${escapeHtml(s.dateLabel||'التاريخ')} <input type="date" data-st-from="${x.i}" value="${escapeAttr(x.p.from)}" ${canEdit?'':'disabled'}></label></div>`
            : `<div class="emp-status-period"><label>من <input type="date" data-st-from="${x.i}" value="${escapeAttr(x.p.from)}" ${canEdit?'':'disabled'}></label><label>إلى <input type="date" data-st-to="${x.i}" value="${escapeAttr(x.p.to)}" ${canEdit?'':'disabled'}></label>${canEdit?`<button type="button" class="btn btn-sm" data-st-del="${x.i}" title="حذف الفترة">✕</button>`:''}</div>`).join('')
            : `<small class="emp-status-msg dirty">الحالة غير مختارة — اضغط «حفظ» لإلغائها</small>`;
          return `<div class="emp-status-row${mine.length?' is-on':''}">
            <div class="emp-status-rowhead"><b>${escapeHtml(s.label)}</b>${(s.desc&&mine.length)?`<small class="emp-status-desc">${escapeHtml(s.desc)}</small>`:''}</div>
            <div class="emp-status-periods">${rows}${(mine.length&&!s.single&&canEdit)?`<button type="button" class="btn btn-sm emp-status-add" data-st-add="${s.k}">+ فترة أخرى</button>`:''}</div>
            ${canEdit?`<div class="emp-status-actions"><button type="button" class="btn btn-sm btn-primary" data-st-save="${s.k}">حفظ</button><span data-st-line="${s.k}">${status}</span></div>`:`<div class="emp-status-actions"><span data-st-line="${s.k}">${status}</span></div>`}
          ${extra}
          </div>`;
        }).join('')}</div>
        <small class="emp-status-hint">اختر الحالة لتظهر تواريخها، ثم اضغط «حفظ». لإلغاء حالة: شيل علامة الاختيار ثم اضغط «حفظ».</small>`;
      host.querySelectorAll('[data-st-open-settle]').forEach(b=>b.addEventListener('click',()=>openSettlementSheetFor(e.id)));
      host.querySelectorAll('[data-st-toggle]').forEach(cb=>cb.addEventListener('change',()=>{
        const k=cb.dataset.stToggle;
        if(cb.checked) draft.push({k,from:todayISO(),to:''}); else draft=draft.filter(p=>p.k!==k);
        delete msgs[k]; draw();
      }));
      host.querySelectorAll('[data-st-from]').forEach(el=>el.addEventListener('input',()=>{ const p=draft[Number(el.dataset.stFrom)]; p.from=el.value; delete msgs[p.k]; refreshLine(p.k); }));
      host.querySelectorAll('[data-st-to]').forEach(el=>el.addEventListener('input',()=>{ const p=draft[Number(el.dataset.stTo)]; p.to=el.value; delete msgs[p.k]; refreshLine(p.k); }));
      host.querySelectorAll('[data-st-add]').forEach(b=>b.addEventListener('click',()=>{ draft.push({k:b.dataset.stAdd,from:todayISO(),to:''}); delete msgs[b.dataset.stAdd]; draw(); }));
      host.querySelectorAll('[data-st-del]').forEach(b=>b.addEventListener('click',()=>{ const p=draft[Number(b.dataset.stDel)]; draft.splice(Number(b.dataset.stDel),1); delete msgs[p.k]; draw(); }));
      host.querySelectorAll('[data-st-save]').forEach(b=>b.addEventListener('click',()=>{
        const k=b.dataset.stSave, s=EMP_STATUS_LIST.find(x=>x.k===k), mine=draft.filter(p=>p.k===k);
        for(const p of mine){
          if(!p.from){ msgs[k]={text:`حدد ${s.single?s.dateLabel:'تاريخ البداية (من)'} أولًا.`,bad:true}; draw(); return; }
          if(!s.single && p.to && p.to<p.from){ msgs[k]={text:'تاريخ النهاية قبل البداية.',bad:true}; draw(); return; }
          if(k==='annual' && !p.to){ msgs[k]={text:'الإجازة السنوية تحتاج تاريخ النهاية (إلى).',bad:true}; draw(); return; }
        }
        const target=cur(); if(!target) return;
        if(k==='resign'&&mine.length){ const a=prompt('مدة إشعار الاستقالة بالأيام (يستمر الحضور خلالها)', String(mine[0].notice||15)); if(a===null) return; const n=Number(a); if(!Number.isInteger(n)||n<0){ msgs[k]={text:'مدة الإشعار غير صحيحة.',bad:true}; draw(); return; } mine[0].notice=n; }
        const others=empStatusPeriods(target).filter(p=>p.k!==k);
        target.statusPeriods=[...others,...mine.map(p=>({k,from:p.from,to:s.single?'':(p.to||''),...(p.notice?{notice:p.notice}:{})}))]; target.statuses=[];
        saveEmployees();
        try{renderAttendance();}catch(_){} try{renderReports();}catch(_){} try{renderEmployeeReports();}catch(_){}
        const t=new Date(); msgs[k]={text:`✓ تم الحفظ ${String(t.getHours()).padStart(2,'0')}:${String(t.getMinutes()).padStart(2,'0')}`};
        draw();
        try{showToast(`تم حفظ حالة «${s.label}»`);}catch(_){}
      }));
    };
    draw();
  }
  function employeeReportFullProfile(empId){
    const e=employees.find(x=>String(x.id)===String(empId)); if(!e)return;
    const ci=employeeContractInfo(e.id), c=ci.contract, cm=employeeCommencementInfo(e), alerts=employeeAlertList(e), att=reportAttendanceRows(e);
    const empCov=(coverage||[]).filter(x=>String(x.guardId||'')===String(e.id)||String(x.absentId||'')===String(e.id)||String(x.guardName||'').trim()===String(e.fullname||'').trim()||String(x.absentName||x.absent||'').trim()===String(e.fullname||'').trim()).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
    const empActs=(penalties||[]).filter(x=>String(x.empId||'')===String(e.id)).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
    const months=[]; const start=attStartDateFor(e.id); if(start){let m=start.slice(0,7),last=todayISO().slice(0,7);while(m<=last){months.push(m);const [y,n]=m.split('-').map(Number);m=n===12?`${y+1}-01`:`${y}-${String(n+1).padStart(2,'0')}`;}}
    const attendanceCounts={}; att.forEach(x=>attendanceCounts[x.code]=(attendanceCounts[x.code]||0)+1);
    const kv=(label,value)=>`<div class="employee-profile-field"><small>${escapeHtml(label)}</small><b>${escapeHtml(value==null||value===''?'—':String(value))}</b></div>`;
    const table=(heads,rows,empty)=>`<div class="employee-profile-table-wrap"><table class="employee-profile-table"><thead><tr>${heads.map(h=>`<th>${escapeHtml(h)}</th>`).join('')}</tr></thead><tbody>${rows||`<tr><td colspan="${heads.length}" class="empty-note">${escapeHtml(empty)}</td></tr>`}</tbody></table></div>`;
    const personal=[['الاسم الأول',e.firstname],['اسم الأب',e.fathername],['اسم الجد',e.grandname],['اسم العائلة',e.familyname],['الاسم الكامل',e.fullname],['الكود الوظيفي',e.empcode],['رقم الهوية',e.idnum],['الجنسية',e.nationality],['تاريخ الميلاد',e.dob],['الجنس',e.gender],['تاريخ إصدار الهوية',e.iddate_issue],['تاريخ انتهاء الهوية',e.iddate_expiry],['مكان إصدار الهوية',e.idplace],['الجوال',e.phone],['البريد الإلكتروني',e.email],['العنوان',e.address],['اسم جهة الطوارئ',e.emname],['جوال جهة الطوارئ',e.emphone],['المنطقة',e.region],['المشروع',e.project],['القسم',e.dept],['الوظيفة',e.jobtitle],['تاريخ بدء العمل المسجل',e.startdate]];
    const contractFields=c?[['رقم العقد',c.contractNo||c.contractCode||c.code||c.id],['تاريخ البداية',c.startDate||c.startdate],['تاريخ النهاية',c.endDate||c.enddate],['المدة',c.duration||c.period],['الحالة',ci.status],['الراتب الأساسي',fmt(e.basicsalary)],['بدل السكن',fmt(e.housing)],['نسبة بدل السكن',e.housingPct],['بدل المواصلات',fmt(e.transport)],['نسبة بدل المواصلات',e.transportPct],['بدلات أخرى',fmt(e.otherallow)],['نسبة البدلات الأخرى',e.otherallowPct],['خصومات أخرى',fmt(e.otherded)],['إجمالي الراتب',fmt(lastWageTotal(e))],['آخر أجر مسجل',fmt(e.lastwage)]]:[['حالة العقد','بدون عقد'],['الراتب الأساسي',fmt(e.basicsalary)],['بدل السكن',fmt(e.housing)],['بدل المواصلات',fmt(e.transport)],['بدلات أخرى',fmt(e.otherallow)],['خصومات أخرى',fmt(e.otherded)],['إجمالي الراتب',fmt(lastWageTotal(e))]];
    const bankFields=[['اسم البنك',e.bankname],['رقم الآيبان',e.iban],['رقم الحساب',e.accountno],['رمز البنك',e.bankcode],['نوع الحساب',e.bankAccountType],['اسم المفوض',e.delegate_name],['هوية المفوض',e.delegate_id],['ملاحظات التفويض',e.delegate_memo]];
    const monthNames=months.slice().reverse();
    const attendanceRows=monthNames.map(ym=>{
      const mc=att.slice().filter(x=>x.date.slice(0,7)===ym);
      const counts={}; mc.forEach(x=>counts[x.code]=(counts[x.code]||0)+1);
      const details=mc.map(x=>`<tr><td class="mono">${escapeHtml(fmtDMY(x.date))}</td><td><b>${escapeHtml(x.code)}</b></td><td>${escapeHtml(attCodeLabel(x.code))}</td></tr>`).join('');
      return `<tr class="employee-history-month" data-history-kind="attendance" data-history-month="${escapeAttr(ym)}"><td><span class="employee-row-chevron">▸</span><b>${escapeHtml(monthLabel(ym))}</b></td><td>${mc.length} يوم</td><td>${Object.entries(counts).map(([k,v])=>`${v} ${escapeHtml(attCodeLabel(k))}`).join('، ')||'لا توجد سجلات'}</td></tr><tr class="employee-history-detail" style="display:none"><td colspan="3">${table(['التاريخ','الرمز','الحالة'],details,'لا توجد سجلات لهذا الشهر')}</td></tr>`;
    }).join('');
    const payrollRows=monthNames.map(ym=>{
      const p=payrollStatementForCols(e,monthCols(ym));
      const a=p.adjustment||{};
      const detail=`<div class="employee-payroll-detail"><div class="employee-payroll-detail-grid">${[
        ['الأجر اليومي',fmt(p.day)],['الأساسي',fmt(p.basic)],['بدل السكن',fmt(p.housing)],['بدل المواصلات',fmt(p.transport)],
        ['بدلات أخرى',fmt(p.otherAllow)],['إضافي',fmt(p.overtime)],['تطبيق',fmt(p.appAdd)],['تغطيات',fmt(p.covAdd)],['مكافآت',fmt(a.bonus)],['إجمالي المستحقات',fmt(p.totalEarned)],
        ['خصم عدم المباشرة',fmt(p.nonWorkDed)],['التأمينات',fmt(p.gosi)],['خصم الغياب',fmt(p.absence)],['الجزاءات',fmt(p.penalty)],
        ['الانسحاب',fmt(p.withdrawal)],['السلف',fmt(a.advance)],['خصومات أخرى',fmt((Number(p.uniform)||0)+(Number(a.newspaper)||0)+(Number(a.other)||0))],['إجمالي الخصومات',fmt(p.deduction)],
        ['صافي الراتب',fmt(p.net)]
      ].map(x=>`<div><small>${escapeHtml(x[0])}</small><b class="mono">${escapeHtml(x[1])}</b></div>`).join('')}</div><div class="employee-payroll-note">${escapeHtml([p.statusText,a.internalAction||a.note].filter(Boolean).join(' — ')||'لا توجد ملاحظات على المسير')}</div></div>`;
      return `<tr class="employee-history-month" data-history-kind="payroll" data-history-month="${escapeAttr(ym)}"><td><span class="employee-row-chevron">▸</span><b>${escapeHtml(monthLabel(ym))}</b></td><td class="mono">${fmt(p.monthlyGross)}</td><td class="mono">${fmt(p.deduction)}</td><td class="mono"><b>${fmt(p.net)}</b></td></tr><tr class="employee-history-detail employee-payroll-history-detail" style="display:none"><td colspan="4">${detail}</td></tr>`;
    }).join('');
    const covRows=empCov.map(x=>`<tr><td class="mono">${escapeHtml(x.date||'—')}</td><td>${escapeHtml(x.guardName||'—')}</td><td>${escapeHtml(covAbsentText(x)||'—')}</td><td>${escapeHtml(x.location||x.project||'—')}</td><td>${escapeHtml(covStatusText(x.status)||'—')}</td><td class="mono">${fmt(x.amount)}</td><td>${escapeHtml(x.notes||'—')}</td></tr>`).join('');
    const actRows=empActs.map(x=>`<tr><td class="mono">${escapeHtml(x.date||'—')}</td><td>${escapeHtml(penCodeText(x)||'—')}</td><td>${escapeHtml(x.type||'—')}</td><td>${escapeHtml(String(x.days??'—'))}</td><td>${escapeHtml(x.notes||'—')}</td></tr>`).join('');
    const alertHtml=alerts.length?alerts.map(a=>`<span class="employee-alert-chip">⚠ ${escapeHtml(a)}</span>`).join(''):'<span class="employee-ok-chip">لا توجد تنبيهات مسجلة حاليًا</span>';
    document.getElementById('employeeProfileModal')?.remove();
    const modal=document.createElement('div'); modal.id='employeeProfileModal'; modal.className='employee-profile-modal';
    const grp=empGroupMembers(e);
    const projRows=grp.map(m=>{ const st=empStatusInfo(m).text; const cs=commencementForEmployee(m.id)?.startDate; const hasSt=empStatusPeriods(m).some(p=>p.k==='settle'&&p.from); return `<tr${m.id===e.id?' style="font-weight:800"':''}><td>${escapeHtml(m.project||'—')}${m.id===e.id?' (هذا السجل)':''}</td><td>${escapeHtml(m.jobtitle||'—')}</td><td>${money(lastWageTotal(m))}</td><td>${cs?fmtDMY(cs):'—'}</td><td>${escapeHtml(st||'على رأس العمل')}</td><td>${cs?`<button type="button" class="btn btn-sm" data-open-comm="${escapeAttr(m.id)}">📄 ورقة المباشرة</button>`:''} ${hasSt?`<button type="button" class="btn btn-sm" data-open-settle="${escapeAttr(m.id)}">📄 ورقة المخالصة</button>`:''}</td></tr>`; }).join('');
    modal.innerHTML=`<div class="employee-profile-backdrop" data-profile-close></div><article class="employee-profile-dialog" role="dialog" aria-modal="true" aria-label="الملف الشامل للموظف"><header class="employee-profile-header"><div><span class="employee-profile-kicker">ملف الموظف الشامل</span><h2>${escapeHtml(e.fullname||'—')}</h2><p>${escapeHtml(e.empcode||'—')} · ${escapeHtml(e.jobtitle||'—')} · ${escapeHtml(e.project||'—')}</p></div><button type="button" class="btn icon-btn" data-profile-close aria-label="إغلاق">✕</button></header><div class="employee-profile-content"><section class="employee-profile-section employee-source-section" data-source-action="personal" title="كليك يمين لفتح شاشة إدخال الموظف"><h3>البيانات الشخصية</h3><div class="employee-profile-fields">${personal.map(x=>kv(x[0],x[1])).join('')}</div></section><section class="employee-profile-section employee-source-section" data-source-action="contract" title="كليك يمين لفتح بيانات العقد"><h3>${c?'بيانات العقد والراتب':'بيانات الراتب (بدون عقد)'}</h3><div class="employee-profile-fields">${contractFields.map(x=>kv(x[0],x[1])).join('')}${kv('تاريخ المباشرة',cm?.startDate?fmtDMY(cm.startDate):'لا توجد مباشرة')}${kv('المشروع في المباشرة',cm?.project||'—')}</div></section><section class="employee-profile-section employee-source-section" data-source-action="personal" title="كليك يمين لفتح شاشة إدخال الموظف"><h3>البيانات البنكية</h3><div class="employee-profile-fields">${bankFields.map(x=>kv(x[0],x[1])).join('')}</div></section><section class="employee-profile-section employee-status-section" data-status-host></section>${grp.length>1?`<section class="employee-profile-section"><h3>تعييناته على المشاريع <span class="employee-section-count">${grp.length} مشروع</span></h3>${table(['المشروع','الوظيفة','إجمالي الراتب','تاريخ المباشرة','الحالة','المستندات'],projRows,'')}</section>`:''}<section class="employee-profile-section"><h3>الحضور والانصراف <span class="employee-section-count">${monthNames.length} شهر</span></h3><div class="employee-attendance-summary">${Object.entries(attendanceCounts).map(([code,count])=>`<span><b>${count}</b> ${escapeHtml(attCodeLabel(code)||code)}</span>`).join('')||'لا توجد سجلات ضمن الفترة'}</div>${table(['الشهر','عدد الأيام المسجلة','التفصيل'],attendanceRows,'لا توجد سجلات حضور من تاريخ المباشرة حتى اليوم')}</section><section class="employee-profile-section"><h3>مسيرات الرواتب <span class="employee-section-count">${months.length} شهر</span></h3><p class="employee-history-hint">اضغط على الشهر لعرض المسير، أو كليك يمين لفتح مسير الإدخال للعرض فقط.</p>${table(['الشهر','إجمالي المستحقات','إجمالي الخصومات','صافي الراتب'],payrollRows,'لا توجد أشهر رواتب ضمن الفترة')}</section><section class="employee-profile-section"><h3>سجل التغطيات <span class="employee-section-count">${empCov.length} سجل</span></h3>${table(['التاريخ','المغطّي','الغائب','الموقع / المشروع','الحالة','المستحق','ملاحظات'],covRows,'لا توجد تغطيات مرتبطة بهذا الموظف')}</section><section class="employee-profile-section"><h3>إجراءات الموظف <span class="employee-section-count">${empActs.length} إجراء</span></h3>${table(['التاريخ','الرمز','الإجراء','الأيام','ملاحظات'],actRows,'لا توجد إجراءات مسجلة')}</section><section class="employee-profile-section"><h3>التنبيهات والملاحظات</h3><div class="employee-alert-list">${alertHtml}</div>${e.notes?`<p class="employee-profile-notes">${escapeHtml(e.notes)}</p>`:''}</section></div></article>`;
    document.body.appendChild(modal); document.body.classList.add('employee-profile-open');
    renderEmployeeStatusSection(modal,e);
    modal.querySelectorAll('[data-open-comm]').forEach(b=>b.addEventListener('click',()=>{
      const m=employees.find(x=>String(x.id)===String(b.dataset.openComm)), r=m&&employeeCommencementInfo(m); if(!r){ showToast('لا توجد مباشرة لهذا السجل'); return; }
      modal.remove(); document.body.classList.remove('employee-profile-open'); openCommencementForRecord(r.id);
    }));
    modal.querySelectorAll('[data-open-settle]').forEach(b=>b.addEventListener('click',()=>openSettlementSheetFor(b.dataset.openSettle)));
    modal.querySelectorAll('.employee-source-section').forEach(sec=>sec.addEventListener('contextmenu',ev=>{
      const action=sec.dataset.sourceAction;
      employeeReportSourceMenu(ev,()=>{ if(action==='contract' && c?.id){ openContractForEdit(e.id,c.id); } else { openEmployeeInputFromReport(e.id); } },action==='contract'?'فتح شاشة العقد':'فتح شاشة بيانات الموظف');
    }));
    modal.querySelectorAll('.employee-history-month').forEach(row=>row.addEventListener('click',()=>{
      const detail=row.nextElementSibling; if(!detail)return;
      const open=detail.style.display!=='none'; detail.style.display=open?'none':'';
      row.querySelector('.employee-row-chevron').textContent=open?'▸':'▾';
    }));
    modal.querySelectorAll('.employee-history-month[data-history-kind="attendance"]').forEach(row=>row.addEventListener('contextmenu',ev=>{
      employeeReportSourceMenu(ev,()=>openAttendanceFromReport(e.id,row.dataset.historyMonth),'فتح صفحة الحضور والانصراف للعرض فقط');
    }));
    modal.querySelectorAll('.employee-history-month[data-history-kind="payroll"]').forEach(row=>row.addEventListener('contextmenu',ev=>{
      employeeReportSourceMenu(ev,()=>openPayrollFromReport(e.id,row.dataset.historyMonth),'فتح صفحة المسير للعرض فقط');
    }));
    modal.querySelectorAll('[data-profile-close]').forEach(el=>el.addEventListener('click',()=>{modal.remove();document.body.classList.remove('employee-profile-open');}));
    const escClose=ev=>{if(ev.key==='Escape'){modal.remove();document.body.classList.remove('employee-profile-open');document.removeEventListener('keydown',escClose);}};document.addEventListener('keydown',escClose);
  }
  function attCodeLabel(code){const map={'ح':'حضور','غ':'غياب','ش':'انكشاف','ج':'جزاء','راحة':'راحة','ط':'تغطية','ض':'إضافي','س':'انسحاب','جمع':'إجازة جمع','عيد':'إجازة عيد','ق':'إجازة','إجازة':'إجازة سنوية','مرضية':'إجازة مرضية'};return map[String(code||'')]||String(code||'—');}
  function renderEmployeeReports(){
    const body=document.getElementById('employeeReportBody'); if(!body)return;
    const q=(document.getElementById('employeeReportSearch')?.value||'').trim().toLocaleLowerCase('ar');
    const list=employeeReportRecords().filter(r=>!q||[r.name,r.code,r.project,r.coverageRole].some(v=>String(v||'').toLocaleLowerCase('ar').includes(q)));
    document.getElementById('employeeReportCount').textContent=`${list.length} سجل`;
    body.innerHTML=list.map((r,i)=>`<tr class="employee-report-main-row ${employeeReportOpen.has(r.key)?'is-open':''}" data-employee-report-row="${escapeAttr(r.key)}"><td>${i+1}</td><td><span class="employee-row-chevron">${employeeReportOpen.has(r.key)?'▾':'▸'}</span><b>${escapeHtml(r.name)}</b>${r.isEmployee?'':` <span class="pill pill-amber">تغطية فقط</span>`}</td><td class="mono">${escapeHtml(r.code||'—')}</td><td>${escapeHtml(r.project||'—')}</td><td>${r.isEmployee?escapeHtml(employeeContractInfo(r.emp.id).status):'—'}</td><td>${r.isEmployee?escapeHtml(employeeCommencementStatus(r.emp)):'—'}</td><td>${r.isEmployee?`${(coverage||[]).filter(c=>String(c.guardId||'')===String(r.emp.id)||String(c.absentId||'')===String(r.emp.id)).length} تغطية`:'تغطيات'}</td></tr>${employeeReportOpen.has(r.key)?`<tr class="employee-report-detail-row"><td colspan="7">${employeeReportSummary(r)}</td></tr>`:''}`).join('')||'<tr><td colspan="7" class="empty-note">لا توجد سجلات مطابقة.</td></tr>';
    body.querySelectorAll('[data-employee-report-row]').forEach(row=>row.addEventListener('click',()=>{const key=row.dataset.employeeReportRow;employeeReportOpen.has(key)?employeeReportOpen.delete(key):employeeReportOpen.add(key);renderEmployeeReports();}));
    body.querySelectorAll('[data-full-employee]').forEach(btn=>btn.addEventListener('click',ev=>{ev.stopPropagation();employeeReportFullProfile(btn.dataset.fullEmployee);}));
  }
  document.getElementById('employeeReportSearch')?.addEventListener('input',renderEmployeeReports);

  /* ===== تقارير الدوام: الدوام والمالية المطلوبة (حسب عقد المشروع) مقابل الفعلي — مطابق / ناقص / زيادة ===== */
  const pdrState={project:'',month:''};
  const ATD_ROLES=['guards','guardsFemale','supervisors','managers'];
  function pdrCanFinance(){ return !(window.HRAuth&&typeof window.HRAuth.canFinance==='function')||!!window.HRAuth.canFinance(); }
  function pdrRefreshControls(){
    const ps=document.getElementById('pdrProject'), ms=document.getElementById('pdrMonth'); if(!ps||!ms)return;
    ps.innerHTML='<option value="">كل المشاريع</option>'+projects.map(p=>`<option value="${escapeAttr(p.id)}">${escapeHtml(p.name||'—')}</option>`).join('');
    ps.value=projects.some(p=>p.id===pdrState.project)?pdrState.project:'';
    const months=payrollAvailableMonths(), cur=currentMonthStr();
    ms.innerHTML=months.length?months.map(m=>`<option value="${escapeAttr(m)}">${escapeHtml(monthLabel(m))}</option>`).join(''):'<option value="">لا توجد أشهر متاحة</option>';
    ms.value=months.includes(pdrState.month)?pdrState.month:(months.includes(cur)?cur:(months[0]||''));
    pdrState.project=ps.value; pdrState.month=ms.value;
  }
  // الفرق: صفر = مطابق ✓ | موجب = زيادة ⚠ | سالب = ناقص ⚠
  function atdPill(diff,kind){
    const d=Math.round((Number(diff)||0)*100)/100, tol=kind==='money'?0.5:0.005, txt=v=>kind==='money'?money(v):`${fmt(v)} يوم`;
    if(Math.abs(d)<=tol) return '<span class="pdr-pill pdr-ok">✓ مطابق</span>';
    return d>0?`<span class="pdr-pill pdr-down">⚠ زيادة ${txt(Math.abs(d))}</span>`:`<span class="pdr-pill pdr-up">⚠ ناقص ${txt(Math.abs(d))}</span>`;
  }
  // نافذة تشغيل المشروع داخل الشهر: من «بداية المشروع» إلى «توقف المشروع» إن وُجدا، وإلا كل أيام الشهر
  function projActiveCols(p,cols){
    const s=String(p&&p.startDate||'').slice(0,10), t=String(p&&p.stopDate||'').slice(0,10);
    return cols.filter(c=>(!s||c.iso>=s)&&(!t||c.iso<=t));
  }
  // عدد الأفراد المطلوب = كمية بند الفئة في «تكاليف المشروع» (وليس العقد/الإيرادات)؛ وإن لم يوجد بند تكلفة نرجع للعدد المسجل
  function projCostQty(p,k){
    const cv=(p&&p.costItems&&Array.isArray(p.costItems[k]))?p.costItems[k]:[];
    const q=cv.reduce((a,r)=>a+(Number(r.quantity)||0),0);
    return q>0?q:projectRoleCapacity(p,k);
  }
  function atdCompute(p,ym){
    const cols=monthCols(ym), today=todayISO(), periodOpen=cols.length>0&&cols[cols.length-1].iso>today;
    const MDP=payMonthDaysFor(cols);                                   // أيام الشهر الفعلية: 28 / 29 / 30 / 31
    const monthSoFar=periodOpen?cols.filter(c=>c.iso<=today):cols;     // الشهر الجاري يُحسب حتى اليوم فقط
    const actCols=projActiveCols(p,monthSoFar);                        // أيام تشغيل المشروع فعليًا داخل الشهر
    const periodDays=actCols.length;                                   // الحد الأقصى لأي حارس في هذا المشروع
    const from=actCols.length?actCols[0].iso:'', to=actCols.length?actCols[actCols.length-1].iso:'';
    const partial=!!(p.startDate||p.stopDate)&&periodDays<monthSoFar.length;
    const isoSet=new Set(cols.map(c=>c.iso));
    const mk=(k,label,cap,budget,hasCost)=>({k,label,cap,budget,hasCost,emps:[],covDays:0,covAmt:0,covPaid:0,covDue:0});
    const roles={};
    ATD_ROLES.forEach(k=>{
      const cv=(p.costItems&&Array.isArray(p.costItems[k]))?p.costItems[k]:[], pf=projQtyFactor(p,k,actCols.length?actCols:cols);
      const monthly=cv.reduce((a,r)=>a+(Number(r.quantity)||0)*(Number(r.unit)||0),0)*pf.factor;
      roles[k]=mk(k,roleCapacityLabels[k],pf.avg!=null?pf.avg:projCostQty(p,k),r2(MDP?monthly*periodDays/MDP:0),cv.length>0);
    });
    roles.other=mk('other','وظائف أخرى / غير محددة',0,0,false);
    employees.filter(e=>sameProjectName(e.project,p.name)).forEach(e=>{
      if(!employeeInPayrollMonth(e,ym)) return;
      const k=roleCapacityKey(e.jobtitle), b=(k&&roles[k])?roles[k]:roles.other;
      const st=payrollStatementForCols(e,cols), sm=st.sum||{};
      const absent=(sm['غ']||0)+(sm['ش']||0);
      const real=Math.min(periodDays,Math.max(0,(st.workDays||0)-absent));   // أقصى حد لأي حارس = أيام تشغيل المشروع في الشهر
      const held=!!st.held, bk=(payrollRecords&&payrollRecords[ym]&&payrollRecords[ym][e.id]||{}).bank;
      const paid=!!(bk&&bk.paidAt&&!bk.returned), net=Number(st.net)||0;
      // الرواتب الفعلية = صافي ما تم صرفه فعلًا من كشف البنك (بعد الخصومات)؛ وما لم يُصرف بعد = مستحق (الصافي المرحّل أو المحسوب)
      const paidAmt=paid?r2(Number(bk.total)||0):0;
      const dueAmt=(!paid&&!held&&!st.notStarted&&net>0)?r2((bk&&Number(bk.total))?Number(bk.total):net):0;
      b.emps.push({e,st,real,absent,held,paid,earned:paid?paidAmt:dueAmt,paidAmt,dueAmt});
    });
    // التغطيات داخل هذا المشروع: يوم تغطية = يوم دوام فعلي في المشروع، وتكلفتها تُحسب على المشروع المُغطّى
    (coverage||[]).forEach(c=>{
      const d=String(c.date||'').slice(0,10); if(!isoSet.has(d)||(periodOpen&&d>today)) return;
      if(!sameProjectName(c.location||c.project||'',p.name)) return;
      const ab=c.absentId?employees.find(x=>String(x.id)===String(c.absentId)):null, k=(ab&&roleCapacityKey(ab.jobtitle))||'guards', b=roles[k]||roles.guards;
      b.covDays++;   // التغطيات تدخل في أيام الدوام فقط؛ مبلغها «في الرواتب» داخل صافي راتب الحارس المغطّي
    });
    const list=[...ATD_ROLES,'other'].map(k=>{
      const r=roles[k];
      r.expDays=r2(r.cap*periodDays);
      r.actDays=r2(r.emps.reduce((a,x)=>a+x.real,0)+r.covDays);
      r.activeN=r.emps.filter(x=>x.real>0).length;
      r.paidEmp=r2(r.emps.reduce((a,x)=>a+x.paidAmt,0));
      r.dueEmp=r2(r.emps.reduce((a,x)=>a+x.dueAmt,0));
      r.actMoney=r2(r.paidEmp);      // المصروف فعليًا (صافي كشف البنك)
      r.dueMoney=r2(r.dueEmp);        // المستحق ولم يُصرف (صافي)
      return r;
    });
    const main=list.filter(r=>r.k!=='other');
    const tot={guardsCap:r2(roles.guards.cap+roles.guardsFemale.cap),guardsAct:roles.guards.activeN+roles.guardsFemale.activeN,supCap:roles.supervisors.cap,supAct:roles.supervisors.activeN,
      expDays:r2(main.reduce((a,r)=>a+r.expDays,0)),actDays:r2(main.reduce((a,r)=>a+r.actDays,0)),budget:r2(main.reduce((a,r)=>a+r.budget,0)),
      actMoney:r2(main.reduce((a,r)=>a+r.actMoney,0)),dueMoney:r2(main.reduce((a,r)=>a+r.dueMoney,0)),
      covPaid:r2(main.reduce((a,r)=>a+r.covPaid,0)),covDue:r2(main.reduce((a,r)=>a+r.covDue,0)),
      hasBudget:main.some(r=>r.hasCost),covDays:main.reduce((a,r)=>a+r.covDays,0)};
    const hasData=list.some(r=>(periodDays>0&&(r.cap>0||r.budget>0))||r.emps.length||r.covDays);
    return {p,ym,cols,periodOpen,periodDays,monthDays:MDP,from,to,partial,list,tot,hasData,other:roles.other};
  }
  function atdPeriodNote(d){
    if(!d.partial) return '';
    if(!d.periodDays) return 'المشروع غير فعّال في هذا الشهر';
    return `من ${fmtDMY(d.from)} إلى ${fmtDMY(d.to)} (${fmt(d.periodDays)} يوم)`;
  }
  function atdSummaryHtml(ds,fin){
    const th=a=>'<tr>'+a.map(x=>`<th>${x}</th>`).join('')+'</tr>';
    const rows=ds.map(d=>{ const t=d.tot, note=atdPeriodNote(d);
      return `<tr class="atd-row" data-atd-project="${escapeAttr(d.p.id)}" title="اضغط لعرض تفاصيل المشروع"><td><b>${escapeHtml(d.p.name||'—')}</b>${note?`<small class="atd-sub">${escapeHtml(note)}</small>`:''}</td>`
        +`<td class="mono">${fmt(t.guardsCap)}<small class="atd-sub">فعلي: ${fmt(t.guardsAct)}</small></td><td class="mono">${fmt(t.supCap)}<small class="atd-sub">فعلي: ${fmt(t.supAct)}</small></td>`
        +`<td class="mono">${fmt(t.expDays)}</td><td class="mono">${fmt(t.actDays)}</td><td>${atdPill(t.actDays-t.expDays,'days')}</td>`
        +(fin?(t.hasBudget?`<td class="mono">${money(t.budget)}</td><td class="mono">${money(t.actMoney)}</td><td class="mono">${money(t.dueMoney)}</td><td>${atdPill(t.actMoney-t.budget,'money')}</td>`:`<td class="mono">—</td><td class="mono">${money(t.actMoney)}</td><td class="mono">${money(t.dueMoney)}</td><td><span class="pdr-pill">لا توجد ميزانية</span></td>`):'')+`</tr>`; }).join('');
    const sum=k=>ds.reduce((a,d)=>a+d.tot[k],0), hb=ds.some(d=>d.tot.hasBudget);
    const foot=`<tr class="pj-bd-total"><td>الإجمالي (${ds.length} مشروع)</td><td class="mono">${fmt(sum('guardsCap'))}</td><td class="mono">${fmt(sum('supCap'))}</td><td class="mono">${fmt(sum('expDays'))}</td><td class="mono">${fmt(sum('actDays'))}</td><td>${atdPill(sum('actDays')-sum('expDays'),'days')}</td>`
      +(fin?`<td class="mono">${hb?money(sum('budget')):'—'}</td><td class="mono">${money(sum('actMoney'))}</td><td class="mono">${money(sum('dueMoney'))}</td><td>${hb?atdPill(sum('actMoney')-sum('budget'),'money'):'—'}</td>`:'')+`</tr>`;
    const head=th(['المشروع','عدد الحراس (التكاليف)','عدد المشرفين (التكاليف)','أيام الدوام المطلوبة','أيام الدوام الفعلية','الدوام']
      .concat(fin?['الميزانية المطلوبة للرواتب','الرواتب المصروفة فعليًا (صافي كشف البنك)','رواتب مستحقة (لم تُصرف)','المالية']:[]));
    return `<div class="table-wrap"><table class="payroll-table pdr-table atd-table"><thead>${head}</thead><tbody>${rows||`<tr><td colspan="${fin?10:6}" class="empty-note">لا توجد مشاريع بها حراس أو مشرفون لهذا الشهر.</td></tr>`}${rows?foot:''}</tbody></table></div>`;
  }
  function atdDetailHtml(d,fin){
    const t=d.tot, p=d.p, note=atdPeriodNote(d);
    let h=`<div class="pdr-project"><div class="pdr-project-head"><h3>${escapeHtml(p.name||'—')}</h3><span class="pill pill-gray">${escapeHtml(p.region||'')}</span><span class="pill pill-gray">${escapeHtml(monthLabel(d.ym))} — ${fmt(d.monthDays)} يوم</span><span class="pill pill-gray">${fmt(d.periodDays)} يوم تشغيل${d.periodOpen?' (الفترة الجارية)':''}</span>${note?`<span class="pill pill-amber">${escapeHtml(note)}</span>`:''}</div>`;
    h+=`<div class="pdr-cards"><div class="pdr-card"><span>أيام الدوام المطلوبة</span><b>${fmt(t.expDays)} يوم</b></div><div class="pdr-card"><span>أيام الدوام الفعلية</span><b>${fmt(t.actDays)} يوم</b></div><div class="pdr-card"><span>الدوام</span><b>${atdPill(t.actDays-t.expDays,'days')}</b></div>`
      +(fin?`<div class="pdr-card"><span>الميزانية المطلوبة للرواتب</span><b>${t.hasBudget?money(t.budget):'—'}</b></div><div class="pdr-card"><span>المصروف فعليًا (صافي كشف البنك)</span><b>${money(t.actMoney)}</b></div><div class="pdr-card"><span>رواتب مستحقة (لم تُصرف)</span><b>${money(t.dueMoney)}</b></div><div class="pdr-card"><span>المالية</span><b>${t.hasBudget?atdPill(t.actMoney-t.budget,'money'):'—'}</b></div>`:'')+`</div>`;
    const roleRows=d.list.filter(r=>r.cap>0||r.emps.length||r.covDays||r.budget>0);
    h+=`<div class="pj-bd-title">١) الدوام: المطلوب حسب التكاليف مقابل الفعلي</div><div class="table-wrap"><table class="payroll-table pdr-table atd-table"><thead><tr><th>الفئة</th><th>العدد حسب التكاليف</th><th>عدد من داموا فعليًا</th><th>أيام الدوام المطلوبة</th><th>أيام الموظفين</th><th>أيام التغطيات</th><th>إجمالي الأيام الفعلية</th><th>الفرق</th></tr></thead><tbody>${
      roleRows.map(r=>`<tr><td>${escapeHtml(r.label)}</td><td class="mono">${fmt(r.cap)}</td><td class="mono">${fmt(r.activeN)}</td><td class="mono">${fmt(r.expDays)}</td><td class="mono">${fmt(r.actDays-r.covDays)}</td><td class="mono">${fmt(r.covDays)}</td><td class="mono">${fmt(r.actDays)}</td><td>${r.k==='other'?'—':atdPill(r.actDays-r.expDays,'days')}</td></tr>`).join('')||'<tr><td colspan="8" class="empty-note">لا توجد بيانات.</td></tr>'
    }<tr class="pj-bd-total"><td>الإجمالي</td><td class="mono">${fmt(t.guardsCap+t.supCap+d.list.find(r=>r.k==='managers').cap)}</td><td class="mono">${fmt(d.list.filter(r=>r.k!=='other').reduce((a,r)=>a+r.activeN,0))}</td><td class="mono">${fmt(t.expDays)}</td><td class="mono">${fmt(t.actDays-t.covDays)}</td><td class="mono">${fmt(t.covDays)}</td><td class="mono">${fmt(t.actDays)}</td><td>${atdPill(t.actDays-t.expDays,'days')}</td></tr></tbody></table></div>`;
    if(fin){
      const mainRows=d.list.filter(r=>r.k!=='other'), sumF=k=>r2(mainRows.reduce((a,r)=>a+(Number(r[k])||0),0));
      h+=`<div class="pj-bd-title">٢) المالية: الميزانية المطلوبة للرواتب مقابل المصروف فعليًا من كشف البنك</div><div class="table-wrap"><table class="payroll-table pdr-table atd-table"><thead><tr><th>الفئة</th><th>الميزانية المطلوبة</th><th>المصروف فعليًا (صافي كشف البنك)</th><th>رواتب مستحقة (لم تُصرف)</th><th>الفرق (المصروف مقابل الميزانية)</th></tr></thead><tbody>${
        roleRows.map(r=>`<tr><td>${escapeHtml(r.label)}</td><td class="mono">${r.hasCost?money(r.budget):'—'}</td><td class="mono">${money(r.actMoney)}</td><td class="mono">${money(r.dueMoney)}</td><td>${(r.k==='other'||!r.hasCost)?'—':atdPill(r.actMoney-r.budget,'money')}</td></tr>`).join('')||'<tr><td colspan="5" class="empty-note">لا توجد بيانات.</td></tr>'
      }<tr class="pj-bd-total"><td>الإجمالي</td><td class="mono">${t.hasBudget?money(t.budget):'—'}</td><td class="mono">${money(t.actMoney)}</td><td class="mono">${money(t.dueMoney)}</td><td>${t.hasBudget?atdPill(t.actMoney-t.budget,'money'):'—'}</td></tr></tbody></table></div>`;
      h+=`<div class="empty-note" style="text-align:right;margin-top:6px">«المصروف فعليًا» = صافي الرواتب (بعد الخصومات) لمن تم «صرفه» في كشف البنك فقط. «المستحق» = صافي راتب من لم يُصرف بعد (مرحّل أو غير مرحّل). الراتب الموقوف (إيقاف الإدارة / تغيب) والمرتد لا يدخل في المصروف. مبلغ التغطيات «في الرواتب» داخل صافي راتب الحارس المغطّي.</div>`;
    } else h+=`<div class="empty-note">ليست لديك صلاحية عرض البيانات المالية.</div>`;
    // تفصيل الموظفين
    const er=[]; d.list.forEach(r=>r.emps.forEach(x=>er.push({r,x})));
    h+=`<div class="pj-bd-title">${fin?'٣':'٢'}) تفصيل الموظفين</div><div class="table-wrap"><table class="payroll-table pdr-table atd-table"><thead><tr><th>الاسم</th><th>الوظيفة</th><th>أيام الدوام الفعلية</th><th>أيام الغياب</th>${fin?'<th>صافي الراتب</th><th>حالة الصرف</th>':''}<th>ملاحظة</th></tr></thead><tbody>${
      er.map(({r,x})=>`<tr><td>${escapeHtml(x.e.fullname||'—')}</td><td>${escapeHtml(x.e.jobtitle||r.label)}</td><td class="mono">${fmt(x.real)}</td><td class="mono">${fmt(x.absent)}</td>${fin?`<td class="mono">${x.held?'—':money(x.earned)}</td><td>${x.held?'—':(x.paid?'<span class="pdr-pill pdr-ok">تم الصرف</span>':'<span class="pdr-pill pdr-up">مستحق — لم يُصرف</span>')}</td>`:''}<td>${x.held?'راتب موقوف':(x.real<d.periodDays?'دوام جزئي (مباشرة/إيقاف/مخالصة/إجازة/غياب)':'')}</td></tr>`).join('')||`<tr><td colspan="${fin?7:5}" class="empty-note">لا يوجد موظفون على هذا المشروع في هذا الشهر.</td></tr>`
    }</tbody></table></div></div>`;
    return h;
  }
  function renderDutyReport(){
    const out=document.getElementById('pdrOutput'); if(!out)return;
    pdrRefreshControls();
    const ym=pdrState.month;
    if(!ym){out.innerHTML='<div class="empty-note">لا يوجد شهر حضور متاح لإعداد التقرير.</div>';return;}
    const fin=pdrCanFinance();
    if(pdrState.project){
      const p=projects.find(x=>x.id===pdrState.project);
      out.innerHTML=p?atdDetailHtml(atdCompute(p,ym),fin):'<div class="empty-note">المشروع غير موجود.</div>'; return;
    }
    const ds=projects.map(p=>atdCompute(p,ym)).filter(d=>d.hasData);
    out.innerHTML=atdSummaryHtml(ds,fin)+'<div class="empty-note" style="text-align:right;margin-top:6px">اضغط على أي مشروع لعرض تفاصيله (الفئات + الموظفين). الدوام المطلوب = عدد الحراس/المشرفين في تكاليف المشروع × أيام تشغيل المشروع في الشهر (الحد الأقصى = أيام الشهر الفعلية 28/29/30/31، أو من «بداية المشروع» إلى «توقف المشروع» إن وُجدا)، والفعلي = أيام الموظفين + أيام التغطيات. الرواتب الفعلية = المصروف فقط، والمستحق غير المصروف في عمود مستقل.</div>';
  }
  document.getElementById('pdrProject')?.addEventListener('change',e=>{pdrState.project=e.target.value;renderDutyReport();});
  document.getElementById('pdrMonth')?.addEventListener('change',e=>{pdrState.month=e.target.value;renderDutyReport();});
  document.getElementById('pdrOutput')?.addEventListener('click',e=>{ const tr=e.target.closest('[data-atd-project]'); if(!tr) return; pdrState.project=tr.dataset.atdProject; renderDutyReport(); });
  document.getElementById('pdrPrintBtn')?.addEventListener('click',()=>{
    const out=document.getElementById('pdrOutput'); if(!out||!out.innerHTML.trim())return;
    const w=window.open('','_blank'); if(!w){showToast('اسمح بفتح النوافذ المنبثقة للطباعة');return;}
    w.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>تقارير الدوام — ${escapeHtml(monthLabel(pdrState.month))}</title><style>body{font-family:Tahoma,Arial,sans-serif;padding:16px;color:#111}h3{margin:18px 0 8px}table{width:100%;border-collapse:collapse;margin:6px 0 14px;font-size:12px}th,td{border:1px solid #bbb;padding:5px 7px;text-align:center}th{background:#e8edf5}.pdr-pill{display:inline-block;padding:2px 8px;border-radius:999px;font-weight:700}.pdr-ok{background:#e6f6ec;color:#146c2e}.pdr-up{background:#fff1d6;color:#9a5b00}.pdr-down{background:#fde7e7;color:#b42318}.pdr-cards{display:flex;gap:8px;flex-wrap:wrap}.pdr-card{border:1px solid #ccc;border-radius:8px;padding:6px 10px}.pdr-card span{display:block;font-size:11px}.pj-bd-title{font-weight:700;margin-top:12px}.atd-sub{display:block;font-size:10px;opacity:.7}@page{size:A4 landscape;margin:8mm}</style></head><body><h2>تقارير الدوام — ${escapeHtml(monthLabel(pdrState.month))}</h2>${out.innerHTML}</body></html>`);
    w.document.close(); setTimeout(()=>w.print(),400);
  });

  /* ===== المخزون: بدل الأمن (وارد / منصرف / حساب المورد / حساب الحراس) + الخصم التلقائي في الرواتب ===== */
  const INV_METHODS={payroll:'خصم من الراتب',cash:'كاش',transfer:'حوالة بنكية'};
  const invUi={tab:'sup',supplier:'',outAmountDirty:false,formProject:'',outProject:'',outMonth:'',availNote:'',bkProject:'',bkSel:new Set(),bkQ:''};
  const invNum=n=>(Number(n)||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
  function invData(){
    if(!inventory||typeof inventory!=='object'||Array.isArray(inventory)) inventory={};
    ['suppliers','receipts','issues','payments','items'].forEach(k=>{ if(!Array.isArray(inventory[k])) inventory[k]=[]; });
    if(!inventory.settings||typeof inventory.settings!=='object') inventory.settings={};
    return inventory;
  }
  function invAddMonth(ym,k){ const [y,m]=String(ym).split('-').map(Number); const t=y*12+(m-1)+k; return `${Math.floor(t/12)}-${String((t%12)+1).padStart(2,'0')}`; }
  // أقساط الخصم من الراتب: [{ym,amount}] — آخر قسط يأخذ باقي القسمة
  function invInstallments(x){
    const n=Math.max(1,Math.floor(Number(x.inst)||1)), total=Number(x.amount)||0, each=r2(total/n), out=[];
    for(let i=0;i<n;i++) out.push({ym:invAddMonth(x.month,i),amount:i===n-1?r2(total-each*(n-1)):each});
    return out;
  }
  // مبلغ خصم المخزون على موظف في شهر مسير معيّن (يُضاف تلقائيًا إلى خانة «البدلة» في الرواتب)
  function invPayrollDeduction(empId,ym){
    const d=inventory; if(!d||!Array.isArray(d.issues)||!d.issues.length) return 0; let t=0;
    d.issues.forEach(x=>{ if(x.method!=='payroll'||String(x.empId)!==String(empId)||!/^\d{4}-\d{2}$/.test(x.month||'')) return; invInstallments(x).forEach(i=>{ if(i.ym===ym) t+=i.amount; }); });
    return r2(t);
  }
  function invStock(){
    const d=invData(), m={}, get=k=>(m[k]=m[k]||{item:k,inQty:0,outQty:0,cost:0});
    d.receipts.forEach(r=>{ const o=get(r.item); o.inQty+=Number(r.qty)||0; o.cost+=Number(r.sub)||0; });
    d.issues.forEach(x=>{ (x.parts||[{name:x.item,qty:1}]).forEach(p=>{ get(p.name).outQty+=(Number(x.qty)||0)*p.qty; }); });
    return Object.values(m).map(o=>{ const avg=o.inQty?o.cost/o.inQty:0; return {...o,bal:o.inQty-o.outQty,avg:r2(avg),value:r2((o.inQty-o.outQty)*avg)}; });
  }
  function invBalance(item){ const k=invItemDef(item); if(k&&k.parts) return Math.max(0,Math.min(...k.parts.map(p=>Math.floor(invBalance(p.name)/p.qty)))); const s=invStock().find(x=>x.item===item); return s?s.bal:0; }
  function invNextNo(prefix,list){ let mx=0; list.forEach(x=>{ const n=parseInt(String(x.no||'').replace(/\D/g,''),10); if(n>mx) mx=n; }); return prefix+String(mx+1).padStart(4,'0'); }
  function invEmpLabel(e){ return `${e.fullname||''}${e.empcode?' — '+e.empcode:''}`; }
  function invNormName(s){
    return String(s||'').replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u0640\u064B-\u065F]/g,'').replace(/[\s\u00A0]+/g,' ').trim().replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه');
  }
  function invResolveEmp(txt){
    const t=invNormName(txt); if(!t) return null;
    const hit=employees.find(e=>invNormName(invEmpLabel(e))===t)||employees.find(e=>invNormName(e.fullname)===t)||employees.find(e=>e.empcode&&invNormName(e.empcode)===t);
    if(hit) return hit;
    const parts=t.split('—'); if(parts.length>1){ const c=parts[parts.length-1].trim(); const byCode=employees.find(e=>e.empcode&&invNormName(e.empcode)===c); if(byCode) return byCode; }
    const part=employees.filter(e=>invNormName(e.fullname).includes(t));
    return part.length===1?part[0]:null;
  }
  // أوامر الصرف السابقة لموظف (من استلم بدلة قبل كده)
  function invIssuesOf(empId){ return invData().issues.filter(x=>String(x.empId)===String(empId)); }
  function invIssueProject(x){ const e=employees.find(z=>String(z.id)===String(x.empId)); return String((e&&e.project)||x.project||'').trim(); }
  // قائمة الأسماء: الحراس المتاحين فقط (على رأس العمل ولم يستلموا بدلة من قبل) — ويمكن تصفيتها بالمشروع
  function invFillEmpList(){
    const d=invData(), td=todayISO();
    let pool=employees.filter(isGuardEmployee); if(!pool.length) pool=employees.slice();
    const projs=[...new Set(pool.map(e=>String(e.project||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
    if(!projs.includes(invUi.formProject)) invUi.formProject='';
    const ps=document.getElementById('invOutProjSel');
    if(ps){ ps.innerHTML='<option value="">كل المشاريع</option>'+projs.map(p=>`<option value="${escapeAttr(p)}">${escapeHtml(p)}</option>`).join(''); ps.value=invUi.formProject; }
    const taken=new Set(d.issues.map(x=>String(x.empId)));
    const list=pool.filter(e=>!actBulkStoppedOn(e,td)&&(!invUi.formProject||String(e.project||'').trim()===invUi.formProject));
    const avail=list.filter(e=>!taken.has(String(e.id))).sort((a,b)=>String(a.fullname||'').localeCompare(String(b.fullname||''),'ar'));
    invUi.empAvail=avail; { const m=document.getElementById('invOutEmpMenu'); if(m&&!m.hidden) invEmpMenuRender(); }
    invUi.availNote=`الحراس المتاحين للصرف: ${avail.length} — استلموا بدلة سابقًا (غير ظاهرين بالقائمة): ${list.length-avail.length}`;
    invOutEmpCheck();
  }
  function invPrevIssuesText(prev){ return prev.map(x=>`${x.no} — ${fmtDMY(x.date)} — ${x.qty} ${x.item}`).join('\n'); }
  // تنبيه فوري تحت خانة الحارس لو كتب اسم حارس استلم بدلة قبل كده
  function invOutEmpCheck(){
    const el=document.getElementById('invOutWarn'), inp=document.getElementById('invOutEmp'); if(!el||!inp) return;
    const emp=invResolveEmp(inp.value);
    if(emp){ const prev=invIssuesOf(emp.id); if(prev.length){ el.style.color='#b45309'; el.textContent=`⚠ ${emp.fullname||'الحارس'} استلم بدلة سابقًا (${prev.map(x=>x.no+' بتاريخ '+fmtDMY(x.date)).join('، ')}) — سيُطلب تأكيدك عند الحفظ`; return; } }
    el.style.color=''; el.textContent=invUi.availNote||'';
  }
  function invSupplierByName(name,create){
    const d=invData(), n=String(name||'').trim(); if(!n) return null;
    let s=d.suppliers.find(x=>x.name===n);
    if(!s&&create){ s={id:'s'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),name:n}; d.suppliers.push(s); }
    return s||null;
  }
  function invCanWrite(){ if(!pdrCanFinance()){ showToast('المخزون يحتاج صلاحية المالية'); return false; } return true; }
  function invGuardAccounts(){
    const d=invData(), cur=currentMonthStr(), m={};
    d.issues.forEach(x=>{
      const g=m[x.empId]=m[x.empId]||{empId:x.empId,name:x.empName||'',code:'',project:x.project||'',qty:0,due:0,cashed:0,deducted:0};
      g.qty+=Number(x.qty)||0; g.due+=Number(x.amount)||0;
      if(x.method==='payroll') invInstallments(x).forEach(i=>{ if(i.ym<=cur) g.deducted+=i.amount; }); else g.cashed+=Number(x.amount)||0;
    });
    return Object.values(m).map(g=>{ const e=employees.find(z=>String(z.id)===String(g.empId)); if(e){ g.name=e.fullname||g.name; g.code=e.empcode||''; g.project=e.project||g.project; } g.remain=r2(g.due-g.cashed-g.deducted); return g; });
  }
  function invSupplierBalance(sid){
    const d=invData(); const inv=d.receipts.filter(r=>r.supplierId===sid).reduce((a,r)=>a+(Number(r.total)||0),0), paid=d.payments.filter(p=>p.supplierId===sid).reduce((a,p)=>a+(Number(p.amount)||0),0);
    return {inv:r2(inv),paid:r2(paid),bal:r2(inv-paid)};
  }
  function invTabShow(tab){
    invUi.tab=tab;
    document.querySelectorAll('.inv-tab').forEach(b=>b.classList.toggle('active',b.dataset.invTab===tab));
    ['sup','supplier','items','in','out','acc'].forEach(t=>{ const p=document.getElementById('invP-'+t); if(p) p.style.display=(t===tab)?'':'none'; });
  }
  function renderInventory(){
    const d=invData();
    document.getElementById('invSupplierList').innerHTML=d.suppliers.map(s=>`<option value="${escapeAttr(s.name)}">`).join('');
    document.getElementById('invItemList').innerHTML=[...new Set(d.receipts.map(r=>r.item))].map(x=>`<option value="${escapeAttr(x)}">`).join('');
    document.getElementById('invEmpList').innerHTML=employees.map(e=>`<option value="${escapeAttr(invEmpLabel(e))}">`).join('');
    invFillEmpList();
    const dp=document.getElementById('invDefPrice'); if(dp&&document.activeElement!==dp) dp.value=Number(d.settings.defaultPrice)>=0&&d.settings.defaultPrice!=null?d.settings.defaultPrice:200;
    ['invInDate','invOutDate','invPayDate'].forEach(id=>{ const el=document.getElementById(id); if(el&&!el.value) el.value=todayISO(); });
    const om=document.getElementById('invOutMonth'); if(om&&!om.value) om.value=currentMonthStr();
    invRenderStock(); invRenderIn(); invRenderOut(); invBulkRender(); invRenderSupplier(); invRenderGuards(); invRenderRcv(); invRenderDefs(); invApplyPrice('invOutItem','invDefPrice'); invSizeFill('invInItem','invInSize'); invSizeFill('invOutItem','invOutSize'); invTabShow(invUi.tab);
  }
  function invRenderStock(){
    const d=invData(), st=invStock(), g=invGuardAccounts();
    const bal=st.reduce((a,x)=>a+x.bal,0), val=st.reduce((a,x)=>a+x.value,0);
    const purchases=d.receipts.reduce((a,r)=>a+(Number(r.total)||0),0), paid=d.payments.reduce((a,p)=>a+(Number(p.amount)||0),0);
    const guardRemain=g.reduce((a,x)=>a+Math.max(0,x.remain),0);
    document.getElementById('invCards').innerHTML=`<div class="main"><small>الرصيد الحالي (قطعة)</small><b>${bal}</b></div><div><small>قيمة المخزون (بدون ضريبة)</small><b>${invNum(val)}</b></div><div><small>إجمالي المشتريات (شامل الضريبة)</small><b>${invNum(purchases)}</b></div><div><small>المستحق للموردين</small><b>${invNum(purchases-paid)}</b></div><div><small>متبقي خصمه من الحراس</small><b>${invNum(guardRemain)}</b></div>`;
    document.getElementById('invStockBody').innerHTML=st.length?st.map(x=>`<tr><td>${escapeHtml(x.item)}${invSizeText(x.item)}</td><td>${x.inQty}</td><td>${x.outQty}</td><td><b>${x.bal}</b></td><td dir="ltr">${invNum(x.avg)}</td><td dir="ltr">${invNum(x.value)}</td></tr>`).join(''):'<tr><td colspan="6" class="empty-note">لا يوجد مخزون بعد — سجّل أول فاتورة وارد من تبويب «الوارد».</td></tr>';
  }
  function invRenderIn(){
    const d=invData();
    const rows=[...d.receipts].sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(b.no).localeCompare(String(a.no)));
    document.getElementById('invInBody').innerHTML=rows.length?rows.map(r=>{ const s=d.suppliers.find(x=>x.id===r.supplierId); return `<tr><td>${escapeHtml(r.no)}</td><td>${escapeHtml(fmtDMY(r.date))}</td><td>${escapeHtml(s?s.name:'—')}</td><td>${escapeHtml(r.invoiceNo||'')}</td><td>${escapeHtml(r.item+(r.size?' - '+r.size:''))}</td><td>${r.qty}</td><td dir="ltr">${invNum(r.unitPrice)}</td><td dir="ltr">${invNum(r.sub)}</td><td dir="ltr">${invNum(r.vat)}</td><td dir="ltr"><b>${invNum(r.total)}</b></td><td><button type="button" class="btn btn-sm" data-inv-del-in="${escapeAttr(r.id)}">حذف</button></td></tr>`; }).join(''):'<tr><td colspan="11" class="empty-note">لا يوجد وارد.</td></tr>';
  }
  function invOutDetails(x){
    if(x.method==='payroll'){
      const ins=invInstallments(x), paid=ins.filter(i=>payIsPaid(i.ym,x.empId)).length;
      const first=monthLabel(ins[0].ym), txt=ins.length>1?`${ins.length} أقساط من ${first}`:`خصم ${first}`;
      return `${escapeHtml(txt)}${paid?` · <b class="bk-paid-tag">🔒 ${paid}/${ins.length} مصروف</b>`:''}`;
    }
    return x.method==='transfer'&&x.ref?`مرجع: ${escapeHtml(x.ref)}`:'محصّل';
  }
  function invRenderOut(){
    const d=invData(), q=(document.getElementById('invOutSearch')?.value||'').trim().toLowerCase();
    const sel=document.getElementById('invOutItem'), prev=sel.value, st=invStock();
    sel.innerHTML=invOptions(invNames());
    if(invNames().includes(prev)) sel.value=prev;
    invUpdateAvail();
    const fp=document.getElementById('invOutFProject'), fm=document.getElementById('invOutFMonth');
    const projList=[...new Set(d.issues.map(invIssueProject).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
    const monList=[...new Set(d.issues.map(x=>String(x.date||'').slice(0,7)).filter(m=>/^\d{4}-\d{2}$/.test(m)))].sort().reverse();
    if(!projList.includes(invUi.outProject)) invUi.outProject=''; if(!monList.includes(invUi.outMonth)) invUi.outMonth='';
    if(fp){ fp.innerHTML='<option value="">كل المشاريع</option>'+projList.map(p=>`<option value="${escapeAttr(p)}">${escapeHtml(p)}</option>`).join(''); fp.value=invUi.outProject; }
    if(fm){ fm.innerHTML='<option value="">كل الشهور</option>'+monList.map(m=>`<option value="${escapeAttr(m)}">${escapeHtml(monthLabel(m))}</option>`).join(''); fm.value=invUi.outMonth; }
    const rows=[...d.issues].filter(x=>{ const e=employees.find(z=>String(z.id)===String(x.empId)); const nm=(e?e.fullname:x.empName)||''; if(invUi.outProject&&invIssueProject(x)!==invUi.outProject) return false; if(invUi.outMonth&&String(x.date||'').slice(0,7)!==invUi.outMonth) return false; return !q||[nm,e&&e.empcode,x.no].some(v=>String(v||'').toLowerCase().includes(q)); }).sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(b.no).localeCompare(String(a.no)));
    document.getElementById('invOutBody').innerHTML=rows.length?rows.map(x=>{ const e=employees.find(z=>String(z.id)===String(x.empId)); return `<tr><td>${escapeHtml(x.no)}</td><td>${escapeHtml(fmtDMY(x.date))}</td><td>${escapeHtml((e?e.fullname:x.empName)||'—')}<small class="pay-code">${escapeHtml(e&&e.empcode||'')}</small></td><td>${escapeHtml(invIssueProject(x)||'—')}</td><td>${escapeHtml(x.item+(x.size?' - '+x.size:''))}</td><td>${x.qty}</td><td dir="ltr"><b>${invNum(x.amount)}</b></td><td>${escapeHtml(INV_METHODS[x.method]||x.method)}</td><td>${invOutDetails(x)}</td><td><button type="button" class="btn btn-sm" data-inv-print="${escapeAttr(x.id)}">طباعة</button> <button type="button" class="btn btn-sm" data-inv-rcv="${escapeAttr(x.id)}">أمر استلام</button> <button type="button" class="btn btn-sm" data-inv-del-out="${escapeAttr(x.id)}">إلغاء الأمر</button></td></tr>`; }).join(''):'<tr><td colspan="10" class="empty-note">لا توجد أوامر صرف.</td></tr>';
    const sm=document.getElementById('invOutSummary'); if(sm) sm.textContent=`${rows.length} أمر صرف · ${rows.reduce((a,x)=>a+(Number(x.qty)||0),0)} قطعة · إجمالي ${invNum(rows.reduce((a,x)=>a+(Number(x.amount)||0),0))} ر.س`;
  }
  function invUpdateAvail(){
    const it=document.getElementById('invOutItem')?.value, el=document.getElementById('invOutAvail'); if(!el) return;
    el.textContent=it?`المتاح في المخزون: ${invBalance(it)}`:'';
  }
  function invAutoAmount(){
    if(invUi.outAmountDirty) return;
    const p=Number(document.getElementById('invDefPrice').value)||0, q=Number(document.getElementById('invOutQty').value)||0;
    document.getElementById('invOutAmount').value=r2(p*q);
  }
  function invRenderSupplier(){
    const d=invData(), sel=document.getElementById('invSupSel');
    sel.innerHTML=d.suppliers.length?d.suppliers.map(s=>`<option value="${escapeAttr(s.id)}">${escapeHtml(s.name)}</option>`).join(''):'<option value="">لا يوجد موردون</option>';
    if(!d.suppliers.some(s=>s.id===invUi.supplier)) invUi.supplier=d.suppliers[0]?d.suppliers[0].id:'';
    sel.value=invUi.supplier;
    const b=invSupplierBalance(invUi.supplier);
    document.getElementById('invSupCards').innerHTML=`<div><small>إجمالي الفواتير (شامل الضريبة)</small><b>${invNum(b.inv)}</b></div><div><small>المدفوع</small><b>${invNum(b.paid)}</b></div><div class="main"><small>الرصيد المستحق للمورد</small><b>${invNum(b.bal)}</b></div>`;
    const lines=[];
    d.receipts.filter(r=>r.supplierId===invUi.supplier).forEach(r=>lines.push({date:r.date,at:r.no,txt:`فاتورة وارد — ${r.qty} ${r.item}`,ref:r.invoiceNo||r.no,dr:Number(r.total)||0,cr:0}));
    d.payments.filter(p=>p.supplierId===invUi.supplier).forEach(p=>lines.push({date:p.date,at:p.id,txt:`دفعة (${p.method||''})`,ref:p.ref||'',cr:Number(p.amount)||0,dr:0,payId:p.id}));
    lines.sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.at).localeCompare(String(b.at)));
    let run=0;
    document.getElementById('invSupBody').innerHTML=lines.length?lines.map(l=>{ run=r2(run+l.dr-l.cr); return `<tr><td>${escapeHtml(fmtDMY(l.date))}</td><td>${escapeHtml(l.txt)}</td><td>${escapeHtml(l.ref)}</td><td dir="ltr">${l.dr?invNum(l.dr):''}</td><td dir="ltr">${l.cr?invNum(l.cr):''}</td><td dir="ltr"><b>${invNum(run)}</b></td><td>${l.payId?`<button type="button" class="btn btn-sm" data-inv-del-pay="${escapeAttr(l.payId)}">حذف</button>`:''}</td></tr>`; }).join(''):'<tr><td colspan="7" class="empty-note">لا توجد حركات لهذا المورد.</td></tr>';
  }
  function invRenderGuards(){
    const q=(document.getElementById('invGuardSearch')?.value||'').trim().toLowerCase();
    const rows=invGuardAccounts().filter(g=>!q||[g.name,g.code].some(v=>String(v||'').toLowerCase().includes(q))).sort((a,b)=>b.remain-a.remain||String(a.name).localeCompare(String(b.name),'ar'));
    document.getElementById('invGuardBody').innerHTML=rows.length?rows.map((g,i)=>`<tr><td>${i+1}</td><td>${escapeHtml(g.name||'—')}</td><td>${escapeHtml(g.code)}</td><td>${escapeHtml(g.project||'—')}</td><td>${g.qty}</td><td dir="ltr">${invNum(g.due)}</td><td dir="ltr">${invNum(g.cashed)}</td><td dir="ltr">${invNum(g.deducted)}</td><td dir="ltr"><b>${invNum(g.remain)}</b></td></tr>`).join(''):'<tr><td colspan="9" class="empty-note">لا توجد أوامر صرف بعد.</td></tr>';
  }
  function invOrderBlock(x){
    const e=employees.find(z=>String(z.id)===String(x.empId))||{};
    const detail=x.method==='payroll'?`${invInstallments(x).map(i=>`${monthLabel(i.ym)}: ${invNum(i.amount)} ر.س`).join(' — ')}`:(x.method==='transfer'&&x.ref?`مرجع الحوالة: ${x.ref}`:'');
    return `<section class="ord"><h2>${escapeHtml(settings.company||'')}</h2><h3>أمر صرف بدلة أمن — ${escapeHtml(x.no)}</h3><table><tr><th>التاريخ</th><td>${escapeHtml(fmtDMY(x.date))}</td></tr><tr><th>اسم الحارس</th><td>${escapeHtml(e.fullname||x.empName||'')}</td></tr><tr><th>الرقم الوظيفي</th><td>${escapeHtml(e.empcode||'')}</td></tr><tr><th>رقم الهوية</th><td>${escapeHtml(e.idnum||'')}</td></tr><tr><th>المشروع</th><td>${escapeHtml(e.project||x.project||'')}</td></tr><tr><th>الصنف / الكمية</th><td>${escapeHtml(x.item)} — ${x.qty}</td></tr><tr><th>المبلغ على الحارس</th><td>${invNum(x.amount)} ر.س</td></tr><tr><th>طريقة السداد</th><td>${escapeHtml(INV_METHODS[x.method]||'')}${detail?'<br>'+escapeHtml(detail):''}</td></tr>${x.notes?`<tr><th>ملاحظات</th><td>${escapeHtml(x.notes)}</td></tr>`:''}</table><p>أقر أنا الموقع أدناه باستلام الصنف المذكور، وأوافق على السداد حسب الطريقة الموضحة أعلاه.</p><div class="sig"><div>توقيع الحارس</div><div>أمين المخزن</div><div>المدير المالي</div></div></section>`;
  }
  function invPrintOrders(list,title){
    if(!list||!list.length) return;
    const w=window.open('','_blank'); if(!w){ showToast('اسمح بالنوافذ المنبثقة للطباعة'); return; }
    w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${escapeHtml(title||'أوامر صرف')}</title><style>body{font-family:Tahoma,Arial,sans-serif;margin:24px;color:#111}h2,h3{text-align:center;margin:4px}table{width:100%;border-collapse:collapse;margin:14px 0;font-size:14px}th,td{border:1px solid #888;padding:8px;text-align:right}th{background:#eef2f8;width:28%}.sig{display:flex;justify-content:space-between;margin-top:60px}.sig div{width:30%;text-align:center;border-top:1px solid #111;padding-top:6px}@page{size:A4;margin:12mm}.ord{page-break-after:always;break-after:page}.ord:last-child{page-break-after:auto;break-after:auto}</style></head><body>${list.map(invOrderBlock).join('')}</body></html>`);
    w.document.close(); w.focus(); setTimeout(()=>{ try{w.print();}catch(_){} },300);
  }
  function invPrintOrder(id){
    const x=invData().issues.find(z=>z.id===id); if(!x) return;
    invPrintOrders([x],`أمر صرف ${x.no}`);
  }
  // ===== أمر صرف جماعي: يُنشأ لكل حارس أمر مستقل =====
  function invBkPool(){ let pool=employees.filter(isGuardEmployee); if(!pool.length) pool=employees.slice(); return pool; }
  function invBkGuards(){
    const td=todayISO(), pj=invUi.bkProject; if(!pj) return [];
    return invBkPool().filter(e=>String(e.project||'').trim()===pj).sort((a,b)=>String(a.fullname||'').localeCompare(String(b.fullname||''),'ar'));
  }
  // حالة الحارس في تاريخ أمر الصرف: blocked = موقف/مستقيل/مخالصة (لا يمكن تحديده)
  function invGuardState(e,on){
    const date=on||document.getElementById('invBkDate')?.value||todayISO();
    const per=empStatusPeriods(e).filter(p=>(!p.from||stEff(p)<=date)&&(!p.to||p.to>=date));
    const labels=per.map(p=>EMP_STATUS_LIST.find(s=>s.k===p.k).label+empStatusRangeText(p));
    const paper=(Array.isArray(settlements)?settlements:[]).some(r=>r&&String(r.empId)===String(e.id)&&r.endISO&&date>String(r.endISO).slice(0,10));
    if(paper&&!per.some(p=>p.k==='settle')) labels.push('مخالصة');
    return {blocked:paper||actBulkStoppedOn(e,date),text:labels.join('، ')};
  }
  function invBkAmount(){
    const q=Number(document.getElementById('invBkQty').value)||0, p=Number(document.getElementById('invBkPrice').value)||0;
    document.getElementById('invBkAmount').value=invNum(r2(q*p));
  }
  function invBkCountUpdate(){
    const all=invBkGuards(), cnt=document.getElementById('invBkCount'), av=document.getElementById('invBkAvail'); if(!cnt||!av) return;
    const fresh=all.filter(e=>!invIssuesOf(e.id).length&&!invGuardState(e).blocked).length, n=invUi.bkSel.size;
    cnt.textContent=invUi.bkProject?`المحدد: ${n} من ${all.length} حارس في المشروع — لم يستلموا بدلة بعد: ${fresh}`:'';
    const it=document.getElementById('invBkItem').value, q=Math.floor(Number(document.getElementById('invBkQty').value))||0;
    av.textContent=it?`المتاح في المخزون: ${invBalance(it)} — المطلوب للمحدد: ${q*n}`:'';
    const bal=it?invBalance(it):0; av.style.color=(it&&q*n>bal)?'#b91c1c':'';
  }
  function invBulkRenderList(){
    const box=document.getElementById('invBkList'); if(!box) return;
    if(!invUi.bkProject){ box.innerHTML='<div class="empty-note" style="padding:12px">اختر المشروع لعرض الحراس.</div>'; invBkCountUpdate(); return; }
    const all=invBkGuards(), q=invNormName(invUi.bkQ||'');
    invUi.bkSel=new Set([...invUi.bkSel].filter(id=>all.some(e=>String(e.id)===id&&!invGuardState(e).blocked)));
    const shown=all.filter(e=>!q||[e.fullname,e.empcode].some(v=>invNormName(v).includes(q)));
    box.innerHTML=shown.length?`<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr))">`+shown.map(e=>{
      const prev=invIssuesOf(e.id), id=String(e.id), st=invGuardState(e);
      const tag=(t,col)=>`<small style="display:block;color:${col};font-weight:700">${escapeHtml(t)}</small>`;
      return `<label style="display:flex;align-items:center;gap:8px;padding:7px 10px;border-bottom:1px solid rgba(128,128,128,.25);cursor:${st.blocked?'not-allowed':'pointer'}"><input type="checkbox" data-inv-bk="${escapeAttr(id)}" ${invUi.bkSel.has(id)?'checked':''} ${st.blocked?'disabled':''}><span>${escapeHtml(e.fullname||'—')}${e.empcode?` <small>${escapeHtml(e.empcode)}</small>`:''}${prev.length?tag('✔ واخد بدلة: '+prev.map(x=>x.no+' ('+fmtDMY(x.date)+')').join('، '),'#d97706'):''}${st.text?tag('⛔ '+st.text,'#dc2626'):''}</span>${(()=>{ const z=invItemDef(document.getElementById('invBkItem').value)?.sizes||[], cur=invUi.bkSize?.[id]||''; return z.length&&!st.blocked?`<select data-inv-size="${escapeAttr(id)}" style="margin-inline-start:auto;width:auto"><option value="">المقاس</option>${z.map(v=>`<option ${v===cur?'selected':''}>${escapeHtml(v)}</option>`).join('')}</select>`:''; })()}</label>`;
    }).join('')+`</div>`:'<div class="empty-note" style="padding:12px">لا يوجد حراس مطابقين.</div>';
    invBkCountUpdate();
  }
  function invBulkRender(){
    const pj=document.getElementById('invBkProject'); if(!pj) return;
    const d=invData(), projs=[...new Set(invBkPool().map(e=>String(e.project||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
    if(!projs.includes(invUi.bkProject)){ invUi.bkProject=''; invUi.bkSel=new Set(); }
    pj.innerHTML='<option value="">— اختر المشروع —</option>'+projs.map(p=>`<option value="${escapeAttr(p)}">${escapeHtml(p)}</option>`).join(''); pj.value=invUi.bkProject;
    const sel=document.getElementById('invBkItem'), prev=sel.value, st=invStock();
    sel.innerHTML=invOptions(invNames());
    if(invNames().includes(prev)) sel.value=prev;
    const dt=document.getElementById('invBkDate'); if(dt&&!dt.value) dt.value=todayISO();
    const mo=document.getElementById('invBkMonth'); if(mo&&!mo.value) mo.value=currentMonthStr();
    const pr=document.getElementById('invBkPrice'); if(pr&&pr.value==='') pr.value=invItemDef(sel.value)?.sell??d.settings.defaultPrice??200;
    invBkAmount(); invBulkRenderList();
  }
  document.getElementById('invBkDate')?.addEventListener('change',invBulkRenderList);
  document.getElementById('invBulkMode')?.addEventListener('change',ev=>{
    const on=ev.target.checked, el=id=>document.getElementById(id);
    el('invOutForm').style.display=on?'none':''; el('invBkForm').style.display=on?'':'none';
    if(on){ invUi.bkProject=invUi.formProject||invUi.bkProject; invBulkRender(); invApplyPrice('invBkItem','invBkPrice'); }
  });
  document.getElementById('invBkProject')?.addEventListener('change',e=>{ invUi.bkProject=e.target.value; invUi.bkSel=new Set(); invBulkRenderList(); });
  document.getElementById('invBkSearch')?.addEventListener('input',e=>{ invUi.bkQ=e.target.value; invBulkRenderList(); });
  document.getElementById('invBkItem')?.addEventListener('change',invBkCountUpdate);
  ['invBkQty','invBkPrice'].forEach(id=>document.getElementById(id)?.addEventListener('input',()=>{ invBkAmount(); invBkCountUpdate(); }));
  document.getElementById('invBkList')?.addEventListener('change',e=>{
    const sz=e.target.closest('[data-inv-size]'); if(sz){ (invUi.bkSize=invUi.bkSize||{})[sz.dataset.invSize]=sz.value; return; }
    const c=e.target.closest('[data-inv-bk]'); if(!c) return;
    if(c.checked) invUi.bkSel.add(c.dataset.invBk); else invUi.bkSel.delete(c.dataset.invBk);
    invBkCountUpdate();
  });
  document.getElementById('invBkAll')?.addEventListener('click',()=>{
    const q=invNormName(invUi.bkQ||'');
    invBkGuards().filter(e=>(!q||[e.fullname,e.empcode].some(v=>invNormName(v).includes(q)))&&!invIssuesOf(e.id).length&&!invGuardState(e).blocked).forEach(e=>invUi.bkSel.add(String(e.id)));
    invBulkRenderList();
  });
  document.getElementById('invBkNone')?.addEventListener('click',()=>{ invUi.bkSel=new Set(); invBulkRenderList(); });
  document.getElementById('invBkMethod')?.addEventListener('change',()=>{
    const m=document.getElementById('invBkMethod').value;
    document.querySelectorAll('#invBkForm .inv-bk-pay').forEach(el=>el.style.display=m==='payroll'?'':'none');
    document.querySelectorAll('#invBkForm .inv-bk-tr').forEach(el=>el.style.display=m==='transfer'?'':'none');
  });
  document.getElementById('invBkForm')?.addEventListener('submit',ev=>{
    ev.preventDefault(); if(!invCanWrite()) return;
    const d=invData(), g=id=>document.getElementById(id).value;
    let list=[...invUi.bkSel].map(id=>employees.find(e=>String(e.id)===id)).filter(Boolean);
    if(!list.length){ showToast('حدد حارسًا واحدًا على الأقل'); return; }
    const item=g('invBkItem'), qty=Math.floor(Number(g('invBkQty'))), method=g('invBkMethod'), date=g('invBkDate');
    if(!date){ showToast('اختر التاريخ'); return; }
    if(!item){ showToast('لا يوجد صنف في المخزون — سجّل وارد أولًا'); return; }
    if(!(qty>0)){ showToast('الكمية غير صحيحة'); return; }
    if(g('invBkPrice')===''||!(Number(g('invBkPrice'))>=0)){ showToast('اكتب سعر الوحدة'); return; }
    const amount=r2(Number(g('invBkPrice'))*qty);
    let month='',inst=1;
    if(method==='payroll'){
      month=g('invBkMonth'); inst=Math.max(1,Math.min(24,Math.floor(Number(g('invBkInst'))||1)));
      if(!/^\d{4}-\d{2}$/.test(month)){ showToast('اختر شهر بداية الخصم'); return; }
      const probe={month,inst,amount}, locked=list.filter(e=>invInstallments(probe).some(i=>payIsPaid(i.ym,e.id)));
      if(locked.length){
        if(!confirm(`⚠ تم صرف راتب ${locked.length} حارس عن شهر من أشهر الخصم:\n${locked.map(e=>e.fullname||'').join('\n')}\n\nموافق = تخطّيهم وحفظ الباقي، إلغاء = الرجوع لتغيير الشهر.`)) return;
        list=list.filter(e=>!locked.includes(e));
        if(!list.length){ showToast('لا يوجد حراس متبقين للحفظ'); return; }
      }
    }
    if(qty*list.length>invBalance(item)){ showToast(`الرصيد المتاح (${invBalance(item)}) أقل من المطلوب (${qty*list.length}) لعدد ${list.length} حارس`); return; }
    const again=list.filter(e=>invIssuesOf(e.id).length);
    if(again.length&&!confirm(`⚠ تنبيه: ${again.length} حارس استلموا بدلة سابقًا:\n${again.map(e=>e.fullname||'').join('\n')}\n\nهل تريد صرف بدلة أخرى لهم؟ (إلغاء = الرجوع لإلغاء تحديدهم)`)) return;
    const notes=g('invBkNotes').trim(), ref=g('invBkRef').trim(), created=[];
    list.forEach((emp,idx)=>{
      const issue={size:invUi.bkSize?.[emp.id]||'',id:'i'+Date.now().toString(36)+idx.toString(36)+Math.random().toString(36).slice(2,5),no:invNextNo('ص-',d.issues),date,empId:emp.id,empName:emp.fullname||'',project:emp.project||'',item,qty,amount,method,notes};
      if(method==='payroll'){ issue.month=month; issue.inst=inst; } else if(method==='transfer') issue.ref=ref;
      { const k=invItemDef(issue.item); if(k&&k.parts) issue.parts=k.parts.map(p=>({...p})); } d.issues.push(issue); created.push(issue);
    });
    persistCloud(`تم حفظ ${created.length} أمر صرف`+(method==='payroll'?' — ستظهر خصوماتها في مسير الرواتب':''));
    invUi.bkSel=new Set(); document.getElementById('invBkNotes').value=''; document.getElementById('invBkRef').value='';
    renderInventory(); try{ renderReports(); }catch(_){}
    if(document.getElementById('invBkPrint').checked) invPrintOrders(created,`أوامر صرف (${created.length})`);
  });
  function invRecalcInForm(){
    const q=Number(document.getElementById('invInQty').value)||0, p=Number(document.getElementById('invInPrice').value)||0, v=Number(document.getElementById('invInVatRate').value)||0;
    const sub=r2(q*p), vat=r2(sub*v/100);
    document.getElementById('invInSub').value=invNum(sub); document.getElementById('invInVat').value=invNum(vat); document.getElementById('invInTotal').value=invNum(sub+vat);
  }
  document.querySelectorAll('.inv-tab').forEach(b=>b.addEventListener('click',()=>{ invTabShow(b.dataset.invTab); invNavMark(); }));
  ['invInQty','invInPrice','invInVatRate'].forEach(id=>document.getElementById(id)?.addEventListener('input',invRecalcInForm));
  document.getElementById('invInForm')?.addEventListener('submit',ev=>{
    ev.preventDefault(); if(!invCanWrite()) return;
    const d=invData(), g=id=>document.getElementById(id).value;
    const supName=g('invInSupplier').trim(), item=g('invInItem').trim(), qty=Math.floor(Number(g('invInQty'))), price=Number(g('invInPrice')), rate=Number(g('invInVatRate'))||0;
    if(!supName){ showToast('اكتب اسم المورد'); return; }
    if(!item){ showToast('اكتب اسم الصنف'); return; }
    if(!(qty>0)){ showToast('الكمية غير صحيحة'); return; }
    if(!(price>=0)||g('invInPrice')===''){ showToast('اكتب سعر الوحدة'); return; }
    const sub=r2(qty*price), vat=r2(sub*rate/100), s=invSupplierByName(supName,true);
    d.receipts.push({size:g('invInSize'),id:'r'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),no:invNextNo('و-',d.receipts),date:g('invInDate'),supplierId:s.id,invoiceNo:g('invInNo').trim(),item,qty,unitPrice:price,vatRate:rate,sub,vat,total:r2(sub+vat),notes:g('invInNotes').trim()});
    persistCloud('تم حفظ الوارد'); ev.target.reset(); document.getElementById('invInDate').value=todayISO(); document.getElementById('invInItem').value=item; document.getElementById('invInVatRate').value=rate; invRecalcInForm();
    invUi.supplier=s.id; renderInventory();
  });
  document.getElementById('invInBody')?.addEventListener('click',e=>{
    const b=e.target.closest('[data-inv-del-in]'); if(!b||!invCanWrite()) return;
    const d=invData(), r=d.receipts.find(x=>x.id===b.dataset.invDelIn); if(!r) return;
    const after=invBalance(r.item)-(Number(r.qty)||0);
    if(after<0){ showToast('لا يمكن حذف هذا الوارد: الرصيد سيصبح بالسالب (يوجد أوامر صرف مرتبطة)'); return; }
    if(!confirm(`حذف وارد ${r.no} (${r.qty} ${r.item})؟`)) return;
    d.receipts=d.receipts.filter(x=>x.id!==r.id); persistCloud('تم حذف الوارد'); renderInventory();
  });
  document.getElementById('invDefPrice')?.addEventListener('input',invAutoAmount);
  document.getElementById('invOutQty')?.addEventListener('input',invAutoAmount);
  document.getElementById('invOutAmount')?.addEventListener('input',()=>{ invUi.outAmountDirty=true; });
  document.getElementById('invOutItem')?.addEventListener('change',invUpdateAvail);
  document.getElementById('invOutSearch')?.addEventListener('input',()=>{ invRenderOut(); });
  document.getElementById('invOutFProject')?.addEventListener('change',e=>{ invUi.outProject=e.target.value; invRenderOut(); });
  document.getElementById('invOutFMonth')?.addEventListener('change',e=>{ invUi.outMonth=e.target.value; invRenderOut(); });
  document.getElementById('invOutProjSel')?.addEventListener('change',e=>{ invUi.formProject=e.target.value; document.getElementById('invOutEmp').value=''; invFillEmpList(); });
  ['input','change'].forEach(ev=>document.getElementById('invOutEmp')?.addEventListener(ev,invOutEmpCheck));
  // قائمة الحراس المتاحين (مخصصة بألوان الثيم بدل قائمة المتصفح)
  function invEmpMenuRender(){
    const menu=document.getElementById('invOutEmpMenu'), inp=document.getElementById('invOutEmp'); if(!menu||!inp) return;
    const q=invNormName(inp.value), items=(invUi.empAvail||[]).filter(e=>!q||[invEmpLabel(e),e.project].some(v=>invNormName(v).includes(q))).slice(0,80);
    menu.innerHTML=items.length?items.map(e=>`<button type="button" class="inv-combo-item" data-emp="${escapeAttr(String(e.id))}"><b>${escapeHtml(invEmpLabel(e))}</b><small>${escapeHtml(e.project||'بدون مشروع')}</small></button>`).join(''):'<div class="inv-combo-empty">لا يوجد حراس متاحين مطابقين</div>';
  }
  function invEmpMenuOpen(){ const m=document.getElementById('invOutEmpMenu'); if(!m) return; invEmpMenuRender(); m.hidden=false; }
  function invEmpPick(id){
    const emp=employees.find(e=>String(e.id)===String(id)), inp=document.getElementById('invOutEmp'); if(!emp||!inp) return;
    inp.value=invEmpLabel(emp); document.getElementById('invOutEmpMenu').hidden=true; invOutEmpCheck();
  }
  (function(){
    const inp=document.getElementById('invOutEmp'), menu=document.getElementById('invOutEmpMenu'); if(!inp||!menu) return;
    inp.addEventListener('focus',invEmpMenuOpen);
    inp.addEventListener('click',()=>{ if(menu.hidden) invEmpMenuOpen(); });
    inp.addEventListener('input',invEmpMenuOpen);
    inp.addEventListener('keydown',ev=>{
      const its=[...menu.querySelectorAll('.inv-combo-item')];
      if(ev.key==='ArrowDown'||ev.key==='ArrowUp'){
        ev.preventDefault(); if(menu.hidden) invEmpMenuOpen();
        const cur=its.findIndex(x=>x.classList.contains('active')), n=its.length; if(!n) return;
        const nx=ev.key==='ArrowDown'?(cur+1)%n:(cur<=0?n-1:cur-1);
        its.forEach(x=>x.classList.remove('active')); its[nx].classList.add('active'); its[nx].scrollIntoView({block:'nearest'});
      } else if(ev.key==='Enter'){
        const a=menu.querySelector('.inv-combo-item.active'); if(a&&!menu.hidden){ ev.preventDefault(); invEmpPick(a.dataset.emp); }
      } else if(ev.key==='Escape'||ev.key==='Tab'){ menu.hidden=true; }
    });
    menu.addEventListener('mousedown',ev=>{ const b=ev.target.closest('[data-emp]'); if(!b) return; ev.preventDefault(); invEmpPick(b.dataset.emp); });
    document.addEventListener('click',ev=>{ if(!ev.target.closest('.inv-combo')) menu.hidden=true; });
  })();
  document.getElementById('invRcvOpenOrder')?.addEventListener('click',()=>{ const v=document.getElementById('invRcvOrder').value; if(!v){ showToast('اختر أمر صرف أولًا'); return; } invRcvOpen(v); });
  document.getElementById('invRcvOpenEmp')?.addEventListener('click',()=>{ const v=document.getElementById('invRcvEmp').value.trim(); if(!v){ showToast('اكتب اسم الحارس أو كوده'); return; } invRcvOpen('',v); });
  document.getElementById('invRcvOpenBlank')?.addEventListener('click',()=>invRcvOpen('',''));
  document.getElementById('invGuardSearch')?.addEventListener('input',()=>{ invRenderGuards(); });
  document.getElementById('invOutMethod')?.addEventListener('change',()=>{
    const m=document.getElementById('invOutMethod').value;
    document.querySelectorAll('#invOutForm .inv-pay-only').forEach(el=>el.style.display=m==='payroll'?'':'none');
    document.querySelectorAll('#invOutForm .inv-tr-only').forEach(el=>el.style.display=m==='transfer'?'':'none');
  });
  document.getElementById('invOutForm')?.addEventListener('submit',ev=>{
    ev.preventDefault(); if(!invCanWrite()) return;
    const d=invData(), g=id=>document.getElementById(id).value;
    const emp=invResolveEmp(g('invOutEmp')); if(!emp){ showToast('اختر الحارس من القائمة (الاسم أو الكود)'); return; }
    const prevIss=invIssuesOf(emp.id);
    if(prevIss.length&&!confirm(`⚠ تنبيه: ${emp.fullname||'هذا الحارس'} استلم بدلة سابقًا:\n${invPrevIssuesText(prevIss)}\n\nهل تريد صرف بدلة أخرى له؟`)) return;
    const item=g('invOutItem'), qty=Math.floor(Number(g('invOutQty'))), amount=r2(Number(g('invOutAmount'))), method=g('invOutMethod');
    if(!item){ showToast('لا يوجد صنف في المخزون — سجّل وارد أولًا'); return; }
    if(!(qty>0)){ showToast('الكمية غير صحيحة'); return; }
    if(qty>invBalance(item)){ showToast(`الرصيد المتاح (${invBalance(item)}) أقل من الكمية المطلوبة`); return; }
    if(!(amount>=0)||g('invOutAmount')===''){ showToast('اكتب المبلغ على الحارس'); return; }
    const issue={size:g('invOutSize'),id:'i'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),no:invNextNo('ص-',d.issues),date:g('invOutDate'),empId:emp.id,empName:emp.fullname||'',project:emp.project||'',item,qty,amount,method,notes:g('invOutNotes').trim()};
    if(method==='payroll'){
      issue.month=g('invOutMonth'); issue.inst=Math.max(1,Math.min(24,Math.floor(Number(g('invOutInst'))||1)));
      if(!/^\d{4}-\d{2}$/.test(issue.month)){ showToast('اختر شهر بداية الخصم'); return; }
      const locked=invInstallments(issue).find(i=>payIsPaid(i.ym,emp.id));
      if(locked){ showToast(`تم صرف راتب ${emp.fullname||'الحارس'} عن ${monthLabel(locked.ym)} — اختر شهرًا آخر أو ألغِ الصرف من كشف البنك`); return; }
    } else if(method==='transfer') issue.ref=g('invOutRef').trim();
    { const k=invItemDef(issue.item); if(k&&k.parts) issue.parts=k.parts.map(p=>({...p})); } d.issues.push(issue); persistCloud('تم حفظ أمر الصرف'+(method==='payroll'?' — سيظهر خصمه في مسير الرواتب':''));
    ev.target.reset(); invUi.outAmountDirty=false; document.getElementById('invOutDate').value=todayISO(); document.getElementById('invOutMonth').value=currentMonthStr(); document.getElementById('invDefPrice').value=d.settings.defaultPrice!=null?d.settings.defaultPrice:200;
    document.getElementById('invOutMethod').dispatchEvent(new Event('change')); invAutoAmount();
    renderInventory(); try{ renderReports(); }catch(_){}
  });
  document.getElementById('invOutBody')?.addEventListener('click',e=>{
    const rc=e.target.closest('[data-inv-rcv]'); if(rc){ invRcvOpen(rc.dataset.invRcv); return; }
    const p=e.target.closest('[data-inv-print]'); if(p){ invPrintOrder(p.dataset.invPrint); return; }
    const b=e.target.closest('[data-inv-del-out]'); if(!b||!invCanWrite()) return;
    const d=invData(), x=d.issues.find(z=>z.id===b.dataset.invDelOut); if(!x) return;
    if(x.method==='payroll'){ const locked=invInstallments(x).find(i=>payIsPaid(i.ym,x.empId)); if(locked){ showToast(`تم صرف راتب هذا الحارس عن ${monthLabel(locked.ym)} — ألغِ الصرف من كشف البنك أولًا`); return; } }
    if(!confirm(`إلغاء أمر الصرف ${x.no}؟ سيرجع الصنف للمخزون ويُلغى خصمه من الرواتب.`)) return;
    d.issues=d.issues.filter(z=>z.id!==x.id); persistCloud('تم إلغاء أمر الصرف'); renderInventory(); try{ renderReports(); }catch(_){}
  });
  document.getElementById('invSupSel')?.addEventListener('change',e=>{ invUi.supplier=e.target.value; invRenderSupplier(); });
  document.getElementById('invPayForm')?.addEventListener('submit',ev=>{
    ev.preventDefault(); if(!invCanWrite()) return;
    const d=invData(), g=id=>document.getElementById(id).value, amt=r2(Number(g('invPayAmount')));
    if(!invUi.supplier){ showToast('لا يوجد مورد — سجّل وارد أولًا'); return; }
    if(!(amt>0)){ showToast('اكتب مبلغ الدفعة'); return; }
    d.payments.push({id:'p'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),date:g('invPayDate'),supplierId:invUi.supplier,amount:amt,method:g('invPayMethod'),ref:g('invPayRef').trim(),notes:g('invPayNotes').trim()});
    persistCloud('تم حفظ الدفعة'); ev.target.reset(); document.getElementById('invPayDate').value=todayISO(); renderInventory();
  });
  document.getElementById('invSupBody')?.addEventListener('click',e=>{
    const b=e.target.closest('[data-inv-del-pay]'); if(!b||!invCanWrite()) return;
    if(!confirm('حذف هذه الدفعة؟')) return;
    const d=invData(); d.payments=d.payments.filter(p=>p.id!==b.dataset.invDelPay); persistCloud('تم حذف الدفعة'); renderInventory();
  });

  /* ===== تعريف الموردين والعناصر ===== */
  const invEl=id=>document.getElementById(id), invUid=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  const INV_SUP={isName:'name',isVat:'vat',isCr:'cr',isContact:'contact',isPhone:'phone',isEmail:'email',isBank:'bank',isIban:'iban',isAddr:'addr',isNotes:'notes'};
  let invSupEdit='';
  function invItemDef(n){ return invData().items.find(x=>x.name===n)||null; }
  function invNames(){ return [...new Set([...invData().items.map(x=>x.name),...invStock().map(x=>x.item)])]; }
  function invBaseNames(){ return invNames().filter(n=>!invItemDef(n)?.parts); }
  function invOptions(list){ return list.length?list.map(n=>`<option value="${escapeAttr(n)}">${escapeHtml(n)} (المتاح ${invBalance(n)})</option>`).join(''):'<option value="">عرّف العنصر أولًا</option>'; }
  function invApplyPrice(sel,target){
    const n=invEl(sel).value, k=invItemDef(n), d=invData();
    invEl(target).value=k&&k.sell!=null?k.sell:(d.settings.defaultPrice??200);
    if(sel==='invOutItem'){ const s=invStock().find(x=>x.item===n), cost=k?.parts?k.parts.reduce((a,p)=>a+p.qty*(invStock().find(x=>x.item===p.name)?.avg||0),0):(s?.avg||k?.buy||0); invEl('invCostNote').textContent=`سعر تكلفة البدلة: ${invNum(cost)} ر.س`; invAutoAmount(); }
    else { invBkAmount(); invBkCountUpdate(); }
  }
  function invItemRow(){ invEl('itRows').insertAdjacentHTML('beforeend','<div class="field-grid it-row"><div class="field"><label>العنصر</label><input class="n" placeholder="مثال: جاكيت"></div><div class="field"><label>التكلفة عليّا</label><input class="b" type="number" min="0" step=".01"></div><div class="field"><label>التكلفة على الحارس</label><input class="s" type="number" min="0" step=".01"></div><div class="field"><label>المقاسات (اختياري)</label><input class="z" placeholder="S, M, L, XL"></div></div>'); }
  function invSeedItems(){
    const d=invData(); if(d.settings.seeded) return;
    ['بدلة أمن','كاب','شعار','بنطلون'].forEach((name,i)=>{ if(!invItemDef(name)) d.items.push({id:'t-def'+i,name,buy:0,sell:null,sizes:[]}); });
    d.settings.seeded=true;
  }
  function invSizeFill(itemSel,sizeSel){
    const s=invEl(sizeSel), list=invItemDef(invEl(itemSel).value)?.sizes||[], prev=s.value;
    s.innerHTML='<option value="">بدون مقاس</option>'+list.map(z=>`<option>${escapeHtml(z)}</option>`).join(''); if(list.includes(prev)) s.value=prev;
    s.closest('.field').style.display=list.length?'':'none';
  }
  // رصيد كل مقاس (للحركات المسجلة بمقاس فقط)
  function invSizeText(item){
    const d=invData(), m={};
    d.receipts.forEach(r=>{ if(r.item===item&&r.size) m[r.size]=(m[r.size]||0)+(Number(r.qty)||0); });
    d.issues.forEach(x=>{ if(x.item===item&&x.size) m[x.size]=(m[x.size]||0)-(Number(x.qty)||0); });
    const t=Object.entries(m).map(([k,v])=>`${k}: ${v}`).join(' · ');
    return t?`<small style="display:block;opacity:.75">${escapeHtml(t)}</small>`:'';
  }
  function invKitRow(){ invEl('kitRows').insertAdjacentHTML('beforeend',`<div class="field-grid kit-row"><div class="field"><label>المكوّن</label><select class="n">${invOptions(invBaseNames())}</select></div><div class="field"><label>الكمية</label><input class="q" type="number" min="1" step="1" value="1"></div></div>`); }
  function invRenderDefs(){
    invSeedItems(); const d=invData(), esc=v=>escapeHtml(String(v??'')), btn=(a,id,t)=>`<button type="button" class="btn btn-sm" data-${a}="${escapeAttr(id)}">${t}</button>`;
    invEl('isBody').innerHTML=d.suppliers.map(s=>`<tr>${['name','vat','cr','contact','phone','iban'].map(f=>`<td>${esc(s[f])}</td>`).join('')}<td>${btn('es',s.id,'تعديل')} ${btn('ds',s.id,'حذف')}</td></tr>`).join('');
    invEl('invSupAll').innerHTML=d.suppliers.map(s=>{ const b=invSupplierBalance(s.id); return `<tr><td>${esc(s.name)}</td><td>${invNum(b.inv)}</td><td>${invNum(b.paid)}</td><td><b>${invNum(b.bal)}</b></td></tr>`; }).join('');
    invEl('itBody').innerHTML=d.items.map(x=>`<tr><td>${esc(x.name)}</td><td>${x.parts?'—':invNum(x.buy)}</td><td>${x.sell==null?'—':invNum(x.sell)}</td><td>${esc((x.parts||[]).map(p=>p.qty+' × '+p.name).join(' + '))}</td><td>${esc((x.sizes||[]).join('، '))}</td><td>${x.parts?'':btn('ei',x.id,'تعديل')} ${btn('di',x.id,'حذف')}</td></tr>`).join('');
    const sup=invEl('invInSupplier'), ps=sup.value; sup.innerHTML='<option value="">— اختر المورد —</option>'+d.suppliers.map(s=>`<option>${esc(s.name)}</option>`).join(''); sup.value=ps;
    const it=invEl('invInItem'), pi=it.value; it.innerHTML=invOptions(invBaseNames()); if(invBaseNames().includes(pi)) it.value=pi;
    if(!invEl('itRows').children.length) invItemRow();
    if(!invEl('kitRows').children.length) invKitRow();
  }
  invEl('invSupForm')?.addEventListener('submit',ev=>{
    ev.preventDefault(); if(!invCanWrite()) return; const d=invData(), o={};
    Object.entries(INV_SUP).forEach(([id,f])=>o[f]=invEl(id).value.trim());
    if(!o.name) return;
    if(d.suppliers.some(s=>s.name===o.name&&s.id!==invSupEdit)){ showToast('المورد معرّف من قبل'); return; }
    const cur=d.suppliers.find(s=>s.id===invSupEdit); if(cur) Object.assign(cur,o); else d.suppliers.push({id:invUid('s'),...o});
    invSupEdit=''; ev.target.reset(); persistCloud('تم حفظ المورد'); renderInventory();
  });
  invEl('isBody')?.addEventListener('click',e=>{
    const d=invData(), {es,ds}=e.target.dataset;
    if(es){ const s=d.suppliers.find(x=>x.id===es); invSupEdit=es; Object.entries(INV_SUP).forEach(([id,f])=>invEl(id).value=s[f]||''); invEl('isName').focus(); }
    if(ds&&invCanWrite()){ if([...d.receipts,...d.payments].some(x=>x.supplierId===ds)){ showToast('لا يمكن حذف مورد عليه حركات'); return; } if(!confirm('حذف المورد؟')) return; d.suppliers=d.suppliers.filter(x=>x.id!==ds); persistCloud('تم الحذف'); renderInventory(); }
  });
  invEl('itAdd')?.addEventListener('click',invItemRow);
  invEl('kitAdd')?.addEventListener('click',invKitRow);
  invEl('invItForm')?.addEventListener('submit',ev=>{
    ev.preventDefault(); if(!invCanWrite()) return; const d=invData(); let n=0;
    ev.target.querySelectorAll('.it-row').forEach(r=>{ const v=c=>r.querySelector('.'+c).value.trim(), name=v('n'); if(!name) return;
      const o={name,buy:Number(v('b'))||0,sell:v('s')===''?null:Number(v('s')),sizes:[...new Set(v('z').split(/[,،]/).map(z=>z.trim()).filter(Boolean))]}, cur=invItemDef(name);
      if(cur?.parts) return; if(cur) Object.assign(cur,o); else d.items.push({id:invUid('t'),...o}); n++; });
    if(!n){ showToast('اكتب اسم عنصر واحد على الأقل'); return; }
    invEl('itRows').innerHTML=''; invEl('kitRows').innerHTML=''; persistCloud(`تم حفظ ${n} عنصر`); renderInventory();
  });
  invEl('invKitForm')?.addEventListener('submit',ev=>{
    ev.preventDefault(); if(!invCanWrite()) return; const d=invData(), name=invEl('kitName').value.trim(), m={};
    ev.target.querySelectorAll('.kit-row').forEach(r=>{ const p=r.querySelector('.n').value, q=Math.floor(Number(r.querySelector('.q').value)); if(p&&q>0) m[p]=(m[p]||0)+q; });
    const parts=Object.entries(m).map(([name,qty])=>({name,qty}));
    if(!name||!parts.length){ showToast('اكتب اسم المجموعة ومكوناتها'); return; }
    if(invNames().includes(name)){ showToast('الاسم مستخدم من قبل'); return; }
    d.items.push({id:invUid('t'),name,sell:Number(invEl('kitSell').value)||0,parts}); ev.target.reset(); invEl('kitRows').innerHTML=''; persistCloud('تم حفظ المجموعة'); renderInventory();
  });
  invEl('itBody')?.addEventListener('click',e=>{
    const ei=e.target.dataset.ei;
    if(ei){ const x=invData().items.find(z=>z.id===ei); invEl('itRows').innerHTML=''; invItemRow(); const r=invEl('itRows').firstChild, set=(c,v)=>r.querySelector('.'+c).value=v??''; set('n',x.name); r.querySelector('.n').readOnly=true; set('b',x.buy); set('s',x.sell); set('z',(x.sizes||[]).join(', ')); r.scrollIntoView({block:'center'}); return; }
    const id=e.target.dataset.di; if(!id||!invCanWrite()) return; const d=invData(), x=d.items.find(z=>z.id===id);
    if(d.receipts.some(r=>r.item===x.name)||d.issues.some(i=>i.item===x.name)||d.items.some(k=>k.parts?.some(p=>p.name===x.name))){ showToast('العنصر مستخدم في حركات أو مجموعات'); return; }
    if(!confirm('حذف العنصر؟')) return; d.items=d.items.filter(z=>z.id!==id); invEl('kitRows').innerHTML=''; persistCloud('تم الحذف'); renderInventory();
  });
  invEl('invOutItem')?.addEventListener('change',()=>{ invUi.outAmountDirty=false; invApplyPrice('invOutItem','invDefPrice'); });
  invEl('invBkItem')?.addEventListener('change',()=>(invUi.bkSize={},invBulkRenderList(),0)||invApplyPrice('invBkItem','invBkPrice'));
  invEl('invInItem')?.addEventListener('change',e=>{ const k=invItemDef(e.target.value); if(k?.buy){ invEl('invInPrice').value=k.buy; invRecalcInForm(); } });
  invEl('invInItem')?.addEventListener('change',()=>invSizeFill('invInItem','invInSize'));
  invEl('invOutItem')?.addEventListener('change',()=>invSizeFill('invOutItem','invOutSize'));
  document.querySelectorAll('[data-inv-go]').forEach(a=>a.addEventListener('click',()=>setTimeout(()=>{ invTabShow(a.dataset.invGo); invNavMark(); },0)));
  function invNavMark(){ document.querySelectorAll('[data-inv-go]').forEach(a=>a.classList.toggle('active',a.dataset.invGo===invUi.tab)); }

/* ===== تقرير التفاويض (الحراس أصحاب التفويض البنكي) ===== */
  const delRepState={q:'',project:''};
  function delegationRows(){
    const rows=[];
    (employees||[]).forEach(e=>{
      const old=e.bankAccountType==='تفويض بنكي'||!!String(e.delegate_name||'').trim();
      if(!old && !employeeIbanList(e).some(x=>x.type==='تفويض بنكي')) return;
      const list=employeeIbanList(e), base={guard:e.fullname||'',delegate:e.delegate_name||'',did:e.delegate_id||'',project:e.project||''};
      if(!list.length){ rows.push({...base,iban:'',bank:'',code:''}); return; }
      list.filter(x=>x.type?x.type==='تفويض بنكي':old).forEach(x=>{ const info=ibanBankInfo(String(x.iban||'').replace(/\s/g,'')); rows.push({...base,...(x.type?{delegate:x.delegate_name,did:x.delegate_id}:{}),iban:x.iban||'',bank:x.bankname||info.bankname||'',code:x.bankcode||info.bankcode||''}); });
    });
    return rows;
  }
  function delegationFiltered(){
    const q=delRepState.q.trim().toLowerCase(), pr=delRepState.project;
    return delegationRows().filter(r=>(!pr||r.project===pr)&&(!q||[r.guard,r.delegate,r.did,r.iban].some(v=>String(v||'').toLowerCase().includes(q))));
  }
  function delegationTableRows(rows){
    return rows.map((r,i)=>`<tr><td>${i+1}</td><td>${escapeHtml(r.guard)}</td><td>${escapeHtml(r.delegate)}</td><td dir="ltr">${escapeHtml(r.did)}</td><td dir="ltr" class="mono">${escapeHtml(r.iban)}</td><td>${escapeHtml(r.bank)}</td><td dir="ltr">${escapeHtml(r.code)}</td></tr>`).join('');
  }
  function renderDelegationsReport(){
    const body=document.getElementById('delRepBody'); if(!body) return;
    const all=delegationRows(), psel=document.getElementById('delRepProject'), qin=document.getElementById('delRepSearch');
    const projs=[...new Set(all.map(r=>r.project).filter(Boolean))].sort();
    if(!projs.includes(delRepState.project)) delRepState.project='';
    psel.innerHTML='<option value="">كل المشاريع</option>'+projs.map(x=>`<option value="${escapeAttr(x)}">${escapeHtml(x)}</option>`).join(''); psel.value=delRepState.project;
    if(qin&&qin.value!==delRepState.q) qin.value=delRepState.q;
    const rows=delegationFiltered();
    const cnt=document.getElementById('delRepCount'); if(cnt) cnt.textContent=`${rows.length} من ${all.length} سجل`;
    body.innerHTML=rows.length?delegationTableRows(rows):'<tr><td colspan="7" class="empty-note">لا توجد تفاويش بنكية. اختر «تفويض بنكي» في تبويب البنك بملف الموظف وأدخل بيانات المفوض.</td></tr>';
  }
  document.getElementById('delRepProject')?.addEventListener('change',e=>{ delRepState.project=e.target.value; renderDelegationsReport(); });
  document.getElementById('delRepSearch')?.addEventListener('input',e=>{ delRepState.q=e.target.value; const pos=e.target.selectionStart; renderDelegationsReport(); const el=document.getElementById('delRepSearch'); if(el){ el.focus(); try{el.setSelectionRange(pos,pos);}catch(_){} } });
  document.getElementById('delRepPrintBtn')?.addEventListener('click',()=>{
    const rows=delegationFiltered(); if(!rows.length){ showToast('لا توجد بيانات للطباعة'); return; }
    const w=window.open('','_blank'); if(!w){ showToast('اسمح بالنوافذ المنبثقة للطباعة'); return; }
    w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>التفاويض</title><style>body{font-family:Tahoma,Arial,sans-serif;margin:14px;color:#111}h2{text-align:center}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #bbb;padding:5px 6px;text-align:center}th{background:#dce6f5}@page{size:A4 landscape;margin:8mm}</style></head><body><h2>التفاويض</h2><table><thead><tr><th>م</th><th>اسم الحارس</th><th>اسم المفوض</th><th>هوية المفوض</th><th>آيبان المفوض</th><th>اسم البنك</th><th>كود البنك</th></tr></thead><tbody>${delegationTableRows(rows)}</tbody></table></body></html>`);
    w.document.close(); w.focus(); setTimeout(()=>{ try{w.print();}catch(_){} },300);
  });

  /* ===== تقرير الأرباح والخسائر (لكل مشروع) =====
     الإيرادات = فواتير المبيعات (أو أوامر البيع) حسب فترة التوريد + إدخال يدوي
     الرواتب المنصرفة = المرحَّلة التي تم صرفها من كشف البنك
     الرواتب المستحقة = غير المصروفة (غير مرحّلة أو مرحّلة لم تُصرف) ولا يوجد عليها إيقاف
     المشغلون = إدخال يدوي | المجمل = الإيرادات − (المنصرفة + المستحقة + المشغلون) */
  const pnlState={month:null,project:'',src:'invoice',vat:'ex',hide:false};
  const pnlNum=n=>(Number(n)||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
  const PNL_NONE='— بدون مشروع —';
  function pnlInvMonth(i){ const d=String((i&&(i.supply||i.date))||''); return /^\d{4}-\d{2}/.test(d)?d.slice(0,7):''; }
  function pnlInvProject(i){
    const p=i.projectId&&(projects||[]).find(x=>String(x.id)===String(i.projectId));
    return (p&&p.name)||String((i.customer&&i.customer.name)||'').trim()||PNL_NONE;
  }
  function pnlMonths(){
    const set=new Set(payrollAvailableMonths());
    (invoices||[]).forEach(i=>{ const m=pnlInvMonth(i); if(m) set.add(m); });
    Object.keys(pnl||{}).forEach(m=>{ if(/^\d{4}-\d{2}$/.test(m)) set.add(m); });
    return [...set].sort().reverse();
  }
  function pnlCompute(){
    const ym=pnlState.month||'', map=new Map();
    const row=name=>{ name=String(name||'').trim()||PNL_NONE; if(!map.has(name)) map.set(name,{name,inv:0,man:0,paid:0,due:0,ops:0}); return map.get(name); };
    (projects||[]).forEach(p=>{ if(p&&p.name) row(p.name); });
    // الإيرادات من الفواتير / أوامر البيع
    const calc=window.HRSales&&window.HRSales._calc;
    (invoices||[]).forEach(i=>{
      const k=i.kind||'invoice'; if(pnlState.src!=='both'&&k!==pnlState.src) return;
      if(ym&&pnlInvMonth(i)!==ym) return;
      if(!calc) return; const T=calc(i); row(pnlInvProject(i)).inv+=(pnlState.vat==='inc'?T.net:T.total);
    });
    // الرواتب
    const months=ym?[ym]:payrollAvailableMonths();
    months.forEach(m=>{
      const rec=(payrollRecords&&payrollRecords[m])||{}, cols=monthCols(m);
      Object.keys(rec).forEach(id=>{
        const b=rec[id]&&rec[id].bank; if(!b||!b.paidAt||b.returned) return;
        const e=employees.find(x=>String(x.id)===String(id)); row(e&&e.project).paid+=Number(b.total)||0;
      });
      payrollEmployees().filter(e=>employeeInPayrollMonth(e,m)).forEach(e=>{
        const r=rec[e.id]; if(r&&r.bank&&r.bank.paidAt&&!r.bank.returned) return;
        const p=payrollStatementForCols(e,cols); if(!p||p.held||p.notStarted) return;
        const net=Number(p.net)||0; if(net<=0) return;
        row(e.project).due+=(r&&r.bank&&Number(r.bank.total))?Number(r.bank.total):net;
      });
    });
    // الإدخال اليدوي (الإيراد اليدوي + المشغلون)
    (ym?[ym]:Object.keys(pnl||{}).filter(m=>/^\d{4}-\d{2}$/.test(m))).forEach(m=>{
      const mm=(pnl&&pnl[m])||{}; Object.keys(mm).forEach(nm=>{ const o=mm[nm]||{}, r=row(nm); r.man+=Number(o.rev)||0; r.ops+=Number(o.ops)||0; });
    });
    let rows=[...map.values()].map(r=>{ r.rev=r2(r.inv+r.man); r.cost=r2(r.paid+r.due+r.ops); r.gross=r2(r.rev-r.cost); return r; });
    const projSel=pnlState.project;
    if(projSel) rows=rows.filter(r=>r.name===projSel);
    if(pnlState.hide) rows=rows.filter(r=>r.inv||r.man||r.paid||r.due||r.ops);
    rows.sort((a,b)=>String(a.name).localeCompare(String(b.name),'ar'));
    const tot={inv:0,man:0,rev:0,paid:0,due:0,ops:0,gross:0}; rows.forEach(r=>Object.keys(tot).forEach(k=>{ tot[k]+=r[k]; })); Object.keys(tot).forEach(k=>{ tot[k]=r2(tot[k]); });
    return {rows,tot,ym};
  }
  function pnlMsg(ym){
    const src={invoice:'فواتير المبيعات',order:'أوامر البيع',both:'الفواتير + أوامر البيع'}[pnlState.src], vat=pnlState.vat==='inc'?'شامل الضريبة':'قبل الضريبة';
    return `${ym?'شهر '+monthLabel(ym):'كل الشهور'} — الإيرادات من: ${src} (${vat})`;
  }
  function pnlGrossCls(v){ return v<0?'pnl-neg':(v>0?'pnl-pos':''); }
  function pnlFill(d){
    const out=document.getElementById('pnlOutput'); if(!out) return;
    d.rows.forEach(r=>{
      const tr=out.querySelector(`tr[data-pnl-row="${CSS.escape(r.name)}"]`); if(!tr) return;
      const set=(k,v)=>{ const c=tr.querySelector(`[data-pnl-c="${k}"]`); if(c) c.textContent=pnlNum(v); };
      set('inv',r.inv); set('rev',r.rev); set('paid',r.paid); set('due',r.due); set('gross',r.gross);
      const g=tr.querySelector('[data-pnl-c="gross"]'); if(g) g.className='mono pnl-gross '+pnlGrossCls(r.gross);
    });
    const T=out.querySelector('tfoot'); if(T){
      ['inv','man','rev','paid','due','ops','gross'].forEach(k=>{ const c=T.querySelector(`[data-pnl-t="${k}"]`); if(c) c.textContent=pnlNum(d.tot[k]); });
      const g=T.querySelector('[data-pnl-t="gross"]'); if(g) g.className='mono pnl-gross '+pnlGrossCls(d.tot.gross);
    }
    const cards=out.querySelector('.pnl-cards'); if(cards) cards.innerHTML=pnlCardsHtml(d);
  }
  function pnlCardsHtml(d){
    const t=d.tot, c=(l,v,cls)=>`<div${cls?` class="${cls}"`:''}><small>${l}</small><b>${pnlNum(v)}</b></div>`;
    return c('إجمالي الإيرادات',t.rev)+c('الرواتب المنصرفة',t.paid)+c('الرواتب المستحقة',t.due)+c('المشغلون',t.ops)+`<div class="main ${pnlGrossCls(t.gross)}"><small>المجمل (${t.gross<0?'خسارة':'ربح'})</small><b>${pnlNum(t.gross)}</b></div>`;
  }
  function pnlTableHtml(d,edit){
    const ym=d.ym, ed=edit&&!!ym&&pdrCanFinance();
    const mm=(ym&&pnl&&pnl[ym])||{};
    const inp=(r,f)=>ed?`<input type="number" step="0.01" min="0" data-pnl-in="${f}" data-pnl-proj="${escapeAttr(r.name)}" value="${Number((mm[r.name]||{})[f])||''}" placeholder="0">`:pnlNum(f==='rev'?r.man:r.ops);
    const body=d.rows.map(r=>`<tr data-pnl-row="${escapeAttr(r.name)}"><td class="pnl-name">${escapeHtml(r.name)}</td>
      <td class="mono" data-pnl-c="inv">${pnlNum(r.inv)}</td><td class="pnl-in">${inp(r,'rev')}</td><td class="mono pnl-tot" data-pnl-c="rev">${pnlNum(r.rev)}</td>
      <td class="mono" data-pnl-c="paid">${pnlNum(r.paid)}</td><td class="mono" data-pnl-c="due">${pnlNum(r.due)}</td><td class="pnl-in">${inp(r,'ops')}</td>
      <td class="mono pnl-gross ${pnlGrossCls(r.gross)}" data-pnl-c="gross">${pnlNum(r.gross)}</td></tr>`).join('')||'<tr><td colspan="8" class="empty-note">لا توجد مشاريع مطابقة.</td></tr>';
    const t=d.tot;
    return `<table class="pnl-table"><thead><tr><th rowspan="2" class="pnl-name">اسم المشروع</th><th colspan="3">الإيرادات</th><th rowspan="2">الرواتب المنصرفة<small>مرحّلة + تم صرفها</small></th><th rowspan="2">الرواتب المستحقة<small>لم تُصرف بعد</small></th><th rowspan="2">المشغلون<small>إدخال يدوي</small></th><th rowspan="2">المجمل<small>الإيرادات − التكاليف</small></th></tr>
      <tr><th>من الفواتير</th><th>إدخال يدوي</th><th>إجمالي الإيرادات</th></tr></thead><tbody>${body}</tbody>
      <tfoot><tr><td class="pnl-name">الإجمالي — ${d.rows.length} مشروع</td><td class="mono" data-pnl-t="inv">${pnlNum(t.inv)}</td><td class="mono" data-pnl-t="man">${pnlNum(t.man)}</td><td class="mono" data-pnl-t="rev">${pnlNum(t.rev)}</td><td class="mono" data-pnl-t="paid">${pnlNum(t.paid)}</td><td class="mono" data-pnl-t="due">${pnlNum(t.due)}</td><td class="mono" data-pnl-t="ops">${pnlNum(t.ops)}</td><td class="mono pnl-gross ${pnlGrossCls(t.gross)}" data-pnl-t="gross">${pnlNum(t.gross)}</td></tr></tfoot></table>`;
  }
  function renderPnlReport(){
    const out=document.getElementById('pnlOutput'); if(!out) return;
    const months=pnlMonths();
    if(pnlState.month===null) pnlState.month=payrollAvailableMonths()[0]||months[0]||'';
    const msel=document.getElementById('pnlMonth'), psel=document.getElementById('pnlProject');
    msel.innerHTML='<option value="">كل الشهور</option>'+months.map(m=>`<option value="${escapeAttr(m)}">${escapeHtml(monthLabel(m))}</option>`).join(''); msel.value=pnlState.month;
    const names=[...new Set([...(projects||[]).map(p=>p&&p.name).filter(Boolean),...employees.map(e=>e.project).filter(Boolean),...(invoices||[]).map(pnlInvProject)])].sort((a,b)=>String(a).localeCompare(String(b),'ar'));
    if(pnlState.project&&!names.includes(pnlState.project)) pnlState.project='';
    psel.innerHTML='<option value="">كل المشاريع</option>'+names.map(x=>`<option value="${escapeAttr(x)}">${escapeHtml(x)}</option>`).join(''); psel.value=pnlState.project;
    document.getElementById('pnlSrc').value=pnlState.src; document.getElementById('pnlVat').value=pnlState.vat; document.getElementById('pnlHide').checked=!!pnlState.hide;
    const d=pnlCompute();
    document.getElementById('pnlCount').textContent=`${d.rows.length} مشروع`;
    out.innerHTML=`<div class="bank-summary pnl-cards">${pnlCardsHtml(d)}</div><div class="table-wrap">${pnlTableHtml(d,true)}</div>
      <div class="payroll-info-note">${escapeHtml(pnlMsg(d.ym))}. الإيرادات تُنسب للشهر حسب «فترة التوريد» في الفاتورة (وإن لم تُحدَّد فتاريخ الفاتورة). الرواتب المستحقة تشمل المرحَّلة التي لم تُصرف، ولا تشمل الموظفين الموقوفة رواتبهم.${d.ym?'':' الإدخال اليدوي متاح عند اختيار شهر واحد.'}</div>`;
  }
  ['pnlMonth','pnlProject','pnlSrc','pnlVat','pnlHide'].forEach(id=>{ document.getElementById(id)?.addEventListener('change',e=>{
    const t=e.target; if(id==='pnlMonth') pnlState.month=t.value; else if(id==='pnlProject') pnlState.project=t.value; else if(id==='pnlSrc') pnlState.src=t.value; else if(id==='pnlVat') pnlState.vat=t.value; else pnlState.hide=t.checked;
    renderPnlReport();
  }); });
  document.getElementById('pnlOutput')?.addEventListener('change',e=>{
    const el=e.target.closest('[data-pnl-in]'); if(!el) return;
    const ym=pnlState.month; if(!ym||!pdrCanFinance()) return;
    const nm=el.dataset.pnlProj, f=el.dataset.pnlIn, v=Math.max(0,Number(el.value)||0);
    if(!pnl[ym]) pnl[ym]={}; const o=pnl[ym][nm]=Object.assign({rev:0,ops:0},pnl[ym][nm]||{}); o[f]=v;
    if(!o.rev&&!o.ops){ delete pnl[ym][nm]; if(!Object.keys(pnl[ym]).length) delete pnl[ym]; }
    persistCloud('تم حفظ الإدخال اليدوي'); pnlFill(pnlCompute());
  });
  document.getElementById('pnlPrintBtn')?.addEventListener('click',()=>{
    const d=pnlCompute(); if(!d.rows.length){ showToast('لا توجد بيانات للطباعة'); return; }
    const w=window.open('','_blank'); if(!w){ showToast('اسمح بالنوافذ المنبثقة للطباعة'); return; }
    w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>تقرير الأرباح والخسائر</title><style>body{font-family:Tahoma,Arial,sans-serif;margin:14px;color:#111}h2{text-align:center;margin:0 0 4px}p{text-align:center;margin:0 0 10px;font-size:12px;color:#333}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #888;padding:6px 8px;text-align:center}th{background:#dce6f5}th small{display:block;font-weight:400;font-size:10px;color:#444}td.pnl-name,th.pnl-name{text-align:right}tfoot td{background:#eef2f7;font-weight:800}.pnl-neg{color:#b42318;font-weight:800}.pnl-pos{color:#146b54;font-weight:800}@page{size:A4 landscape;margin:8mm}</style></head><body><h2>تقرير الأرباح والخسائر</h2><p>${escapeHtml(pnlMsg(d.ym))} — تاريخ الطباعة: ${fmtDMY(todayISO())}</p>${pnlTableHtml(d,false)}</body></html>`);
    w.document.close(); w.focus(); setTimeout(()=>{ try{w.print();}catch(_){} },300);
  });

  /* ===== ملخص الشهور: الإيرادات − (الرواتب المنصرفة + المصاريف) − الالتزامات =====
     البنود اليدوية تُحفظ داخل pnl._summary (مفتاح لا يتعارض مع مفاتيح الشهور) فتُزامن مع بيانات المالية. */
  const sumState={month:'',collected:false,vat:'inc',open:{},client:'',revYm:'',salProj:'',salYm:'',off:{}};
  const sumItems=()=>(pnl&&pnl._summary&&Array.isArray(pnl._summary.items))?pnl._summary.items.map(x=>x.type==='exp'?{...x,type:'ops'}:x):[];
  function sumRevenue(detail){ // {شهر:{full,got}} — detail: سطر لكل عميل وشهر — الفاتورة تُغني عن أمر البيع لنفس العميل والشهر
    const calc=window.HRSales&&window.HRSales._calc, cust=new Map(), out={};
    if(calc) (invoices||[]).forEach(i=>{
      const k=i.kind||'invoice', ym=pnlInvMonth(i); if(k!=='invoice'&&k!=='order') return;
      const name=pnlInvProject(i); if(!cust.has(name)) cust.set(name,{});
      const m=cust.get(name), key=ym||DAG_NODATE, c=m[key]||(m[key]={invoice:[0,0,0],order:[0,0,0]}), T=calc(i);
      c[k][0]+=T.net; c[k][1]+=T.total; c[k][2]++;
    });
    const add=(ym,full,got)=>{ const o=out[ym]||(out[ym]={full:0,got:0}); o.full+=full; o.got+=got; };
    cust.forEach((m,name)=>{
      const list=Object.keys(m).sort().map(ym=>{ const v=m[ym].invoice[2]?m[ym].invoice:m[ym].order; return {ym,due:v[0],ex:v[1]}; });
      const al=dagAllocate(list,(arPay&&arPay[name])||[]).rows;
      list.forEach((x,i)=>{ if(x.ym===DAG_NODATE) return; const f=sumState.vat==='inc'?x.due:x.ex, got=r2(al[i].exp+al[i].auto); const g=x.due>0?f*Math.min(1,got/x.due):0; add(x.ym,f,g); if(detail) detail.push({name,ym:x.ym,full:r2(f),got:r2(g),rem:r2(f-g)}); });
    });
    Object.keys(pnl||{}).filter(m=>/^\d{4}-\d{2}$/.test(m)).forEach(m=>Object.entries(pnl[m]||{}).forEach(([name,o])=>{ const v=Number(o.rev)||0; add(m,v,0); if(detail&&v) detail.push({name,ym:m,full:r2(v),got:0,rem:0,manual:true}); }));
    return out;
  }
  function sumPaidRows(){ // الرواتب المنصرفة فعلًا: سطر لكل مشروع وشهر
    const map={};
    Object.keys(payrollRecords||{}).forEach(ym=>Object.entries(payrollRecords[ym]||{}).forEach(([id,r])=>{
      const b=r&&r.bank; if(!b||!b.paidAt||b.returned) return;
      const e=employees.find(x=>String(x.id)===String(id)), name=(e&&e.project)||PNL_NONE, o=map[name+'|'+ym]||(map[name+'|'+ym]={name,ym,v:0,n:0});
      o.v+=Number(b.total)||0; o.n++;
    }));
    return Object.values(map);
  }
  const sumItemsFor=(type,ym)=>sumItems().filter(x=>x.type===type&&(x.repeat?(x.ym<=ym&&(!x.end||ym<=x.end)):x.ym===ym));
  function sumCompute(){
    const rev=sumRevenue(), paid={}, now=currentMonthStr();
    sumPaidRows().forEach(x=>{ paid[x.ym]=(paid[x.ym]||0)+x.v; });
    const set=new Set([...Object.keys(rev),...Object.keys(paid),...payrollAvailableMonths(),now]);
    sumItems().forEach(x=>{ set.add(x.ym); if(x.repeat){ let [y,m]=x.ym.split('-').map(Number); for(let n=0;n<240;n++){ const k=y+'-'+String(m).padStart(2,'0'); if(k>now||(x.end&&k>x.end)) break; set.add(k); if(++m>12){m=1;y++;} } } });
    return [...set].filter(m=>/^\d{4}-\d{2}$/.test(m)).sort().map(ym=>{
      const o={ym,rev:r2((rev[ym]||{})[sumState.collected?'got':'full']||0),sal:r2(paid[ym]||0)};
      SUM_TYPES.forEach(([t])=>{ o[t]=r2(sumItemsFor(t,ym).reduce((a,x)=>a+(Number(x.amount)||0),0)); });
      o.net=r2(o.rev-SUM_COSTS.reduce((a,[k])=>a+(sumState.off[k]?0:o[k]),0)); return o;
    });
  }
  const SUM_TYPES=[['admin','رواتب الإدارة'],['ops','المصاريف التشغيلية'],['ga','المصاريف الإدارية والعمومية'],['obl','الالتزامات']];
  const SUM_COSTS=[['sal','الرواتب المنصرفة'],...SUM_TYPES];
  const sumOpts=(all,values,sel,label)=>`<option value="">${all}</option>`+values.map(v=>`<option value="${escapeAttr(v)}"${v===sel?' selected':''}>${escapeHtml(label(v))}</option>`).join('');
  const sumBox=(key,title,head,body)=>`<details class="sum-rev" data-sec="${key}"${sumState.open[key]?' open':''}><summary><b>${title}</b>${head}</summary>${body}</details>`;
  const sumTable=(heads,body)=>`<div class="table-wrap"><table class="pnl-table"><thead><tr>${heads.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${body||`<tr><td colspan="${heads.length}" class="empty-note">لا توجد بيانات.</td></tr>`}</tbody></table></div>`;
  function sumSalaryBlock(){
    const d=sumPaidRows(), uniq=k=>[...new Set(d.map(x=>x[k]))];
    const names=uniq('name').sort((a,b)=>a.localeCompare(b,'ar')), months=uniq('ym').sort();
    if(sumState.salProj&&!names.includes(sumState.salProj)) sumState.salProj='';
    if(sumState.salYm&&!months.includes(sumState.salYm)) months.push(sumState.salYm);
    const list=d.filter(x=>(!sumState.salProj||x.name===sumState.salProj)&&(!sumState.salYm||x.ym===sumState.salYm)).sort((a,b)=>a.ym.localeCompare(b.ym));
    const tot=a=>pnlNum(r2(a.reduce((t,x)=>t+x.v,0)));
    const body=names.map(n=>{ const rows=list.filter(x=>x.name===n); if(!rows.length) return '';
      return `<tr class="sum-client"><td class="pnl-name">${escapeHtml(n)}</td><td></td><td class="mono">${tot(rows)}</td></tr>`+rows.map(x=>`<tr><td class="sum-month">${escapeHtml(monthLabel(x.ym))}</td><td>${x.n}</td><td class="mono">${pnlNum(x.v)}</td></tr>`).join('');
    }).join('');
    return sumBox('sal','1- الرواتب المنصرفة',`<span>الإجمالي: <b class="mono">${tot(list)}</b></span>`,
      `<div class="sum-filters"><div class="payroll-filter-group"><label>المشروع</label><select data-sum-pick="salProj">${sumOpts('كل المشاريع',names,sumState.salProj,v=>v)}</select></div>
      <div class="payroll-filter-group"><label>الشهر</label><select data-sum-pick="salYm">${sumOpts('كل الشهور',months,sumState.salYm,monthLabel)}</select></div></div>`
      +sumTable(['المشروع / الشهر','عدد الموظفين','المنصرف'],body));
  }
  function sumManualBlock(type,title,rows,can){
    const ym=sumState.month;
    const body=rows.map(r=>{ const items=sumItemsFor(type,r.ym); if(!items.length) return '';
      return `<tr class="sum-client"><td class="pnl-name">${escapeHtml(monthLabel(r.ym))}</td><td class="mono">${pnlNum(r[type])}</td><td></td></tr>`+items.map(x=>`<tr><td class="sum-month">${escapeHtml(x.name)}${x.repeat?' (شهري)':''}</td><td class="mono">${pnlNum(x.amount)}</td><td>${can?`<button type="button" class="btn" data-sum-del="${escapeAttr(x.id)}">حذف</button>`:''}</td></tr>`).join('');
    }).join('');
    const form=can?`<div class="sum-form"><input data-f="name" placeholder="اسم البند"><input data-f="amount" type="number" min="0" step="0.01" placeholder="المبلغ">
      <label>الشهر <input data-f="ym" type="month" value="${ym||currentMonthStr()}"></label>
      <label><input data-f="repeat" type="checkbox"> يتكرر كل شهر</label><label>حتى شهر (اختياري) <input data-f="end" type="month"></label>
      <button type="button" class="btn" data-sum-add>إضافة</button></div>`:'';
    return sumBox(type,title,`<span>الإجمالي: <b class="mono">${pnlNum(r2(rows.reduce((a,r)=>a+r[type],0)))}</b></span>`,`<div data-sum-form="${type}">${form}${sumTable(['الشهر / البند','المبلغ',''],body)}</div>`);
  }
  function sumFinalBlock(rows){
    const tot=k=>r2(rows.reduce((a,r)=>a+r[k],0)), cls=v=>v<0?'pnl-neg':(v>0?'pnl-pos':'');
    const on=SUM_COSTS.filter(([k])=>!sumState.off[k]);
    const head=`<span>الإيرادات: <b class="mono">${pnlNum(tot('rev'))}</b></span>`+on.map(([k,l])=>`<span>− ${l}: <b class="mono">${pnlNum(tot(k))}</b></span>`).join('')+`<span>= الربح: <b class="mono ${cls(tot('net'))}">${pnlNum(tot('net'))}</b></span>`;
    const picks=`<div class="sum-filters"><b>يتخصم من الربح:</b>${SUM_COSTS.map(([k,l])=>`<label><input type="checkbox" data-sum-inc="${k}"${sumState.off[k]?'':' checked'}> ${l}</label>`).join('')}</div>`;
    const body=rows.map(r=>`<tr><td class="pnl-name">${escapeHtml(monthLabel(r.ym))}</td><td class="mono">${pnlNum(r.rev)}</td>${on.map(([k])=>`<td class="mono">${pnlNum(r[k])}</td>`).join('')}<td class="mono pnl-gross ${cls(r.net)}">${pnlNum(r.net)}</td></tr>`).join('');
    return picks+sumBox('final','الملخص النهائي',head,sumTable(['الشهر','الإيرادات',...on.map(x=>x[1]),'الربح'],body));
  }
  function sumRevenueBlock(){
    const d=[]; sumRevenue(d);
    const uniq=k=>[...new Set(d.map(x=>x[k]))];
    const names=uniq('name').sort((a,b)=>a.localeCompare(b,'ar')), months=uniq('ym').sort();
    if(sumState.client&&!names.includes(sumState.client)) sumState.client='';
    if(sumState.revYm&&!months.includes(sumState.revYm)) months.push(sumState.revYm);
    const list=d.filter(x=>(!sumState.client||x.name===sumState.client)&&(!sumState.revYm||x.ym===sumState.revYm)&&(!sumState.collected||x.got>0));
    const cols=sumState.collected?[['got','المحصل']]:[['full','إجمالي الإيراد'],['got','المحصل'],['rem','المتبقي']];
    const total=(rows,k)=>pnlNum(r2(rows.reduce((t,x)=>t+x[k],0)));
    const cells=rows=>cols.map(([k])=>`<td class="mono">${total(rows,k)}</td>`).join('');
    const body=names.map(n=>{
      const rows=list.filter(x=>x.name===n).sort((a,b)=>a.ym.localeCompare(b.ym)); if(!rows.length) return '';
      return `<tr class="sum-client"><td class="pnl-name">${escapeHtml(n)}</td>${cells(rows)}</tr>`+rows.map(x=>`<tr><td class="sum-month">${escapeHtml(monthLabel(x.ym))}${x.manual?' (إدخال يدوي)':''}</td>${cells([x])}</tr>`).join('');
    }).join('');
    const opts=(all,values,sel,label)=>`<option value="">${all}</option>`+values.map(v=>`<option value="${escapeAttr(v)}"${v===sel?' selected':''}>${escapeHtml(label(v))}</option>`).join('');
    return `<details class="sum-rev" data-sec="rev"${sumState.open.rev?' open':''}><summary><b>الإيرادات</b>${cols.map(([k,l])=>`<span>${l}: <b class="mono">${total(list,k)}</b></span>`).join('')}</summary>
      <div class="sum-filters"><div class="payroll-filter-group"><label>العميل</label><select data-sum-pick="client">${opts('كل العملاء',names,sumState.client,v=>v)}</select></div>
      <div class="payroll-filter-group"><label>الشهر</label><select data-sum-pick="revYm">${opts('كل الشهور',months,sumState.revYm,monthLabel)}</select></div></div>
      <div class="table-wrap"><table class="pnl-table"><thead><tr><th>العميل / الشهر</th>${cols.map(c=>`<th>${c[1]}</th>`).join('')}</tr></thead>
      <tbody>${body||`<tr><td colspan="${cols.length+1}" class="empty-note">لا توجد إيرادات مطابقة.</td></tr>`}</tbody></table></div></details>`;
  }
  function renderMonthsSummary(){
    const out=document.getElementById('sumOutput'); if(!out) return;
    const all=sumCompute(), ym=sumState.month, rows=ym?all.filter(r=>r.ym===ym):all, can=pdrCanFinance();
    const sel=document.getElementById('sumMonth'); sel.innerHTML=sumOpts('كل الشهور',all.map(r=>r.ym),ym,monthLabel);
    const man=([t,l],i)=>sumManualBlock(t,i<3?`${i+2}- ${l}`:l,rows,can);
    out.innerHTML=`<h3>الإيرادات</h3>${sumRevenueBlock()}<h3>المصاريف</h3>${sumSalaryBlock()}${SUM_TYPES.slice(0,3).map(man).join('')}
      <h3>الالتزامات</h3>${man(SUM_TYPES[3],3)}<h3>الربح</h3>${sumFinalBlock(rows)}`;
  }
  const sumSave=(items,msg)=>{ pnl._summary={items}; persistCloud(msg); renderMonthsSummary(); };
  ['sumMonth','sumCollected','sumVat'].forEach(id=>document.getElementById(id)?.addEventListener('change',e=>{
    if(id==='sumMonth') sumState.month=sumState.revYm=sumState.salYm=e.target.value; else if(id==='sumVat') sumState.vat=e.target.value; else sumState.collected=e.target.checked;
    renderMonthsSummary();
  }));
  document.getElementById('sumOutput')?.addEventListener('change',e=>{
    const inc=e.target.dataset.sumInc; if(inc){ sumState.off[inc]=!e.target.checked; renderMonthsSummary(); return; }
    const k=e.target.dataset.sumPick; if(k){ sumState[k]=e.target.value; renderMonthsSummary(); }
  });
  document.getElementById('sumOutput')?.addEventListener('toggle',e=>{ if(e.target.matches('.sum-rev')) sumState.open[e.target.dataset.sec]=e.target.open; },true);
  document.getElementById('sumOutput')?.addEventListener('click',e=>{
    if(!pdrCanFinance()) return;
    const del=e.target.closest('[data-sum-del]');
    if(del){ if(confirm('حذف البند من كل الشهور التي يظهر فيها؟')) sumSave(sumItems().filter(x=>x.id!==del.dataset.sumDel),'تم حذف البند'); return; }
    if(!e.target.closest('[data-sum-add]')) return;
    const box=e.target.closest('[data-sum-form]'), f=k=>box.querySelector(`[data-f="${k}"]`);
    const name=f('name').value.trim(), amount=r2(Number(f('amount').value)), ym=f('ym').value, repeat=f('repeat').checked, end=repeat?f('end').value:'';
    if(!name||!(amount>0)||!ym){ showToast('اكتب الاسم والمبلغ والشهر'); return; }
    if(end&&end<ym){ showToast('شهر النهاية قبل شهر البداية'); return; }
    sumSave([...sumItems(),{id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),type:box.dataset.sumForm,name,amount,ym,repeat,end}],'تم حفظ البند');
  });

  /* ===== أعمار المديونيات للعملاء =====
     لكل عميل وكل شهر: إن وُجدت فاتورة مبيعات لنفس العميل في نفس الشهر تُحتسب الفاتورة فقط، وإلا يُحتسب أمر البيع.
     (لا يوجد ربط مباشر بين الأمر والفاتورة، فالمطابقة بالعميل + شهر فترة التوريد.)
     المسدد = دفعات تُدخل يدويًا | المتبقي = المستحق − المسدد | أقدم شهر متبقي: يُطبَّق المسدد على الأقدم أولًا. */
  const dagState={q:'',hide:false}; const DAG_NODATE='nodate';
  function dagMonthLabel(m){ return m===DAG_NODATE?'بدون تاريخ':monthLabel(m); }
  /* توزيع الدفعات على الشهور: الدفعة التي حُدّد لها «تخص شهر» تُخصم من فاتورة/أمر ذلك الشهر أولًا،
     وما بلا شهر (أو زاد عن مستحق شهره) يُوزَّع على الأقدم فالأحدث. */
  function dagAllocate(list,pays){
    const rows=list.map(x=>({ym:x.ym,due:r2(x.due),exp:0,auto:0,remain:r2(x.due)})), by={}; rows.forEach(r=>{ by[r.ym]=r; });
    let pool=0;
    (pays||[]).forEach(p=>{
      let a=r2(p.amount); const r=p.forYm&&by[p.forYm];
      if(r){ const use=r2(Math.min(a,Math.max(0,r.remain))); r.exp=r2(r.exp+use); r.remain=r2(r.remain-use); a=r2(a-use); }
      pool=r2(pool+a);
    });
    rows.forEach(r=>{ if(pool<=0.005||r.remain<=0.005) return; const use=r2(Math.min(pool,r.remain)); r.auto=r2(r.auto+use); r.remain=r2(r.remain-use); pool=r2(pool-use); });
    return {rows,over:pool>0.005?pool:0};
  }
  function dagCompute(all){
    const calc=window.HRSales&&window.HRSales._calc, cust=new Map(), months=new Set();
    const get=n=>{ if(!cust.has(n)) cust.set(n,{name:n,m:{}}); return cust.get(n); };
    (invoices||[]).forEach(i=>{
      const k=i.kind||'invoice'; if((k!=='invoice'&&k!=='order')||!calc) return;
      const c=get(pnlInvProject(i)), ym=pnlInvMonth(i)||DAG_NODATE, cell=c.m[ym]||(c.m[ym]={inv:0,ord:0,nInv:0,nOrd:0}), net=calc(i).net;
      if(k==='invoice'){ cell.inv+=net; cell.nInv++; } else { cell.ord+=net; cell.nOrd++; }
      months.add(ym);
    });
    Object.keys(arPay||{}).forEach(n=>{ if((arPay[n]||[]).length) get(n); });
    const cols=[...months].sort((a,b)=>a===DAG_NODATE?1:b===DAG_NODATE?-1:a.localeCompare(b));
    const nowYm=currentMonthStr();
    let rows=[...cust.values()].map(c=>{
      const cells={}; let total=0;
      cols.forEach(ym=>{ const x=c.m[ym]; if(!x){ cells[ym]=null; return; } const useInv=x.nInv>0, amt=r2(useInv?x.inv:x.ord); cells[ym]={amt,type:useInv?'inv':'ord'}; total+=amt; });
      total=r2(total);
      const pays=Array.isArray(arPay[c.name])?arPay[c.name]:[], paid=r2(pays.reduce((s,p)=>s+(Number(p.amount)||0),0)), rem=r2(total-paid);
      // أقدم شهر متبقي (بعد توزيع الدفعات حسب «تخص شهر» ثم الأقدم أولًا)
      const al=dagAllocate(cols.filter(ym=>cells[ym]).map(ym=>({ym,due:cells[ym].amt})),pays), firstOpen=al.rows.find(x=>x.remain>0.005), oldest=firstOpen?firstOpen.ym:'';
      let age=''; if(oldest&&oldest!==DAG_NODATE&&rem>0.005){ const [y1,m1]=oldest.split('-').map(Number), [y2,m2]=nowYm.split('-').map(Number); age=Math.max(0,(y2-y1)*12+(m2-m1)); }
      return {name:c.name,cells,total,paid,rem,pays,oldest:rem>0.005?oldest:'',age};
    });
    const q=dagState.q.trim().toLowerCase();
    if(q&&!all) rows=rows.filter(r=>r.name.toLowerCase().includes(q));
    if(dagState.hide&&!all) rows=rows.filter(r=>r.rem>0.005);
    rows.sort((a,b)=>b.rem-a.rem||String(a.name).localeCompare(String(b.name),'ar'));
    const tot={total:0,paid:0,rem:0,cols:{}}; cols.forEach(m=>{ tot.cols[m]=0; });
    rows.forEach(r=>{ tot.total+=r.total; tot.paid+=r.paid; tot.rem+=r.rem; cols.forEach(m=>{ if(r.cells[m]) tot.cols[m]+=r.cells[m].amt; }); });
    tot.total=r2(tot.total); tot.paid=r2(tot.paid); tot.rem=r2(tot.rem); cols.forEach(m=>{ tot.cols[m]=r2(tot.cols[m]); });
    return {rows,cols,tot,debtors:rows.filter(r=>r.rem>0.005).length};
  }
  function dagTableHtml(d,edit){
    const head=`<tr><th class="pnl-name">العميل</th>${d.cols.map(m=>`<th>${escapeHtml(dagMonthLabel(m))}</th>`).join('')}<th>إجمالي المستحق</th><th>المسدد</th><th>المتبقي</th><th>أقدم شهر متبقي</th><th>العمر (شهر)</th>${edit?'<th class="no-print">الدفعات</th>':''}</tr>`;
    const span=d.cols.length+6+(edit?1:0);
    const body=d.rows.map(r=>{
      const cells=d.cols.map(m=>{ const c=r.cells[m]; return c?`<td class="mono">${pnlNum(c.amt)}<small class="dag-tag ${c.type}">${c.type==='inv'?'فاتورة':'أمر بيع'}</small></td>`:'<td class="dag-empty">—</td>'; }).join('');
      return `<tr><td class="pnl-name${edit?' dag-name-link':''}"${edit?` data-dag-detail="${escapeAttr(r.name)}" title="دبل كليك لعرض تفاصيل المشروع"`:''}>${escapeHtml(r.name)}</td>${cells}<td class="mono pnl-tot">${pnlNum(r.total)}</td><td class="mono">${pnlNum(r.paid)}</td><td class="mono pnl-gross ${r.rem>0.005?'pnl-neg':(r.rem<-0.005?'pnl-pos':'')}">${pnlNum(r.rem)}</td><td>${r.oldest?escapeHtml(dagMonthLabel(r.oldest)):'—'}</td><td>${r.age===''?'—':r.age}</td>${edit?`<td class="no-print"><button type="button" class="btn btn-sm" data-dag-open="${escapeAttr(r.name)}">دفعات (${r.pays.length})</button> <button type="button" class="btn btn-sm" data-dag-det-btn="${escapeAttr(r.name)}">تفاصيل</button></td>`:''}</tr>`;
    }).join('')||`<tr><td colspan="${span}" class="empty-note">لا توجد مديونيات مطابقة.</td></tr>`;
    const t=d.tot, foot=`<tr><td class="pnl-name">الإجمالي — ${d.rows.length} عميل</td>${d.cols.map(m=>`<td class="mono">${pnlNum(t.cols[m])}</td>`).join('')}<td class="mono">${pnlNum(t.total)}</td><td class="mono">${pnlNum(t.paid)}</td><td class="mono pnl-gross ${t.rem>0.005?'pnl-neg':''}">${pnlNum(t.rem)}</td><td></td><td></td>${edit?'<td class="no-print"></td>':''}</tr>`;
    return `<table class="pnl-table dag-table"><thead>${head}</thead><tbody>${body}</tbody><tfoot>${foot}</tfoot></table>`;
  }
  /* ===== تنبيهات المبيعات: مشروع بلا أمر بيع/فاتورة لشهر حلّ موعد إصداره =====
     الإعدادات محفوظة في settings.salesAlerts: day = يوم الاستحقاق من كل شهر | off = مشاريع موقوفة | skip = تنبيهات متجاهَلة */
  function dagAlertCfg(){
    const s=(settings.salesAlerts&&typeof settings.salesAlerts==='object')?settings.salesAlerts:(settings.salesAlerts={});
    const day=Math.round(Number(s.day)); s.day=(day>=1&&day<=31)?day:28;
    if(!s.off||typeof s.off!=='object') s.off={};
    if(!s.skip||typeof s.skip!=='object') s.skip={};
    return s;
  }
  function dagAlertsCompute(){
    const cfg=dagAlertCfg(), today=todayISO(), nowYm=today.slice(0,7), key=n=>normalizeCapacityText(n);
    const ymAdd=(ym,n)=>{ const y=+ym.slice(0,4), m=+ym.slice(5,7), d=new Date(y,m-1+n,1); return d.getFullYear()+'-'+pad2(d.getMonth()+1); };
    const dueOf=ym=>{ const y=+ym.slice(0,4), m=+ym.slice(5,7), last=new Date(y,m,0).getDate(); return ym+'-'+pad2(Math.min(cfg.day,last)); };
    const docs=new Map();
    (invoices||[]).forEach(i=>{
      const k=i.kind||'invoice'; if(k!=='invoice'&&k!=='order') return;
      const ym=pnlInvMonth(i); if(!ym) return;
      const n=key(pnlInvProject(i)); if(!docs.has(n)) docs.set(n,new Set()); docs.get(n).add(ym);
    });
    const lastDue=today>=dueOf(nowYm)?nowYm:ymAdd(nowYm,-1), floor=ymAdd(lastDue,-11);
    const list=[];
    (projects||[]).forEach(p=>{
      const name=String(p.name||'').trim(); if(!name||p.salesStopped||cfg.off[name]) return;
      const set=docs.get(key(name))||new Set(), first=[...set].sort()[0];
      let start=first||lastDue; if(start<floor) start=floor;
      for(let ym=start; ym<=lastDue; ym=ymAdd(ym,1)){
        if(set.has(ym)||cfg.skip[name+'|'+ym]) continue;
        const due=dueOf(ym), days=Math.round((Date.parse(today)-Date.parse(due))/86400000);
        list.push({name,ym,due,days});
      }
    });
    list.sort((a,b)=>b.days-a.days||String(a.name).localeCompare(String(b.name),'ar'));
    return list;
  }
  const DAG_AL_OPEN_KEY='hr_dag_alerts_open';
  function dagAlertsOpen(){ try{ return localStorage.getItem(DAG_AL_OPEN_KEY)!=='0'; }catch(e){ return true; } }
  function dagAlertsToggle(card){
    if(!card) return;
    const open=!card.classList.contains('open');
    card.classList.toggle('open',open);
    const h=card.querySelector('[data-dag-al-toggle]'); if(h){ h.setAttribute('aria-expanded',String(open)); const t=h.querySelector('.dag-al-hint'); if(t) t.textContent=open?'اضغط للطي':'اضغط للعرض'; }
    try{ localStorage.setItem(DAG_AL_OPEN_KEY,open?'1':'0'); }catch(e){}
  }
  function dagAlertsHtml(){
    const cfg=dagAlertCfg(), list=dagAlertsCompute(), can=pdrCanFinance();
    const offNames=[...new Set([...(projects||[]).filter(p=>p.salesStopped&&p.name).map(p=>String(p.name).trim()),...Object.keys(cfg.off).filter(n=>cfg.off[n])])], skipN=Object.keys(cfg.skip).filter(k=>cfg.skip[k]).length;
    const rows=list.map(a=>`<tr><td class="pnl-name">${escapeHtml(a.name)}</td><td><b>${escapeHtml(monthLabel(a.ym))}</b></td><td class="mono">${escapeHtml(fmtDMY(a.due))}</td><td class="${a.days>0?'pnl-neg':''}">${a.days>0?'متأخر '+a.days+' يوم':'مستحق اليوم'}</td><td class="dag-al-act"><button type="button" class="btn btn-sm btn-primary" data-dag-al-so="1" data-n="${escapeAttr(a.name)}" data-ym="${a.ym}">إنشاء أمر بيع</button><button type="button" class="btn btn-sm btn-primary" data-dag-al-inv="1" data-n="${escapeAttr(a.name)}" data-ym="${a.ym}">إنشاء فاتورة مبيعات</button>${can?`<button type="button" class="btn btn-sm" data-dag-al-skip="1" data-n="${escapeAttr(a.name)}" data-ym="${a.ym}" title="إخفاء هذا التنبيه">تجاهل</button><button type="button" class="btn btn-sm" data-dag-al-off="${escapeAttr(a.name)}" title="إيقاف تنبيهات هذا المشروع (مشروع منتهي)">إيقاف المشروع</button>`:''}</td></tr>`).join('');
    const foot=(offNames.length||skipN)&&can?`<div class="dag-al-foot">${offNames.length?`<span>مشاريع موقوفة التنبيه: ${offNames.map(n=>`<button type="button" class="btn btn-sm" data-dag-al-on="${escapeAttr(n)}">${escapeHtml(n)} ✕</button>`).join(' ')}</span>`:''}${skipN?`<button type="button" class="btn btn-sm" data-dag-al-unskip="1">إظهار التنبيهات المتجاهَلة (${skipN})</button>`:''}</div>`:'';
    const open=dagAlertsOpen();
    return `<div class="card dag-alerts${list.length?' has':''}${open?' open':''}"><div class="dag-al-head" role="button" tabindex="0" data-dag-al-toggle aria-expanded="${open}"><span class="dag-al-chev">▾</span><h3>🔔 التنبيهات</h3><span class="pill ${list.length?'pill-red':'pill-gray'}">${list.length}</span><span class="dag-al-hint">${open?'اضغط للطي':'اضغط للعرض'}</span></div><div class="dag-al-body"><div class="dag-al-dayrow"><span class="dag-al-day"><label for="dagAlertDay">يوم الاستحقاق من كل شهر</label><input type="number" id="dagAlertDay" min="1" max="31" value="${cfg.day}"${can?'':' disabled'}></span></div>${list.length?`<div class="table-wrap"><table class="pnl-table dag-al-table"><thead><tr><th class="pnl-name">المشروع</th><th>الشهر المستحق</th><th>موعد الإصدار</th><th>التأخير</th><th>إجراء</th></tr></thead><tbody>${rows}</tbody></table></div>`:'<div class="empty-note">لا توجد تنبيهات — كل مشروع له أمر بيع أو فاتورة مبيعات عن الأشهر التي حلّ موعدها.</div>'}${foot}</div></div>`;
  }
  function dagUpdateBadge(){
    const b=document.getElementById('dagNavBadge'); if(!b) return;
    let n=0; try{ n=pdrCanFinance()?dagAlertsCompute().length:0; }catch(e){}
    b.textContent=n; b.hidden=!n;
  }
  setTimeout(dagUpdateBadge,3000); setInterval(dagUpdateBadge,30000);
  function renderDebtAging(){
    const out=document.getElementById('dagOutput'); if(!out) return;
    const d=dagCompute(), t=d.tot, c=(l,v,cls)=>`<div${cls?` class="${cls}"`:''}><small>${l}</small><b>${pnlNum(v)}</b></div>`;
    document.getElementById('dagCount').textContent=`${d.rows.length} عميل — مدين ${d.debtors}`;
    out.innerHTML=dagAlertsHtml()+`<div class="bank-summary pnl-cards">${c('إجمالي المستحق (شامل الضريبة)',t.total)}${c('المسدد',t.paid)}<div class="main ${t.rem>0.005?'pnl-neg':'pnl-pos'}"><small>المتبقي على العملاء</small><b>${pnlNum(t.rem)}</b></div></div><div class="table-wrap">${dagTableHtml(d,true)}</div>
      <div class="payroll-info-note">لكل عميل وشهر: إن وُجدت فاتورة مبيعات لنفس العميل في نفس الشهر تُحتسب الفاتورة فقط ولا يُحتسب أمر البيع. الشهر حسب «فترة التوريد» (وإلا تاريخ المستند). المبالغ شاملة الضريبة. «أقدم شهر متبقي» يُحسب بتطبيق المسدد على الأقدم أولًا. لتسجيل أو تعديل الدفعات اضغط زر «الدفعات» بالأعلى ثم «حفظ». لعرض تفاصيل أي مشروع (الأوامر والدفعات بالشهر) اضغط دبل كليك على اسمه أو زر «تفاصيل» — ومنها الطباعة والتنزيل PDF وExcel.</div>`;

    dagUpdateBadge();
  }
  document.getElementById('dagSearch')?.addEventListener('input',e=>{ dagState.q=e.target.value; renderDebtAging(); });
  document.getElementById('dagHide')?.addEventListener('change',e=>{ dagState.hide=e.target.checked; renderDebtAging(); });
  /* ===== نافذة الدفعات: كل التعديلات على مسودة، ولا تُثبَّت إلا عند الضغط على «حفظ» ===== */
  let dagDraft=null, dagDraftCust='', dagDirty=false, dagTotals={}, dagMonthsOf={};
  const dagEl=id=>document.getElementById(id);
  const dagClone=o=>JSON.parse(JSON.stringify(o||{}));
  const dagNewId=()=>'pay'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
  const dagDraftPaid=n=>r2((dagDraft[n]||[]).reduce((s,p)=>s+(Number(p.amount)||0),0));
  function dagSetDirty(v){ dagDirty=!!v; const el=dagEl('dagPayDirty'); if(el) el.textContent=dagDirty?'● تغييرات غير محفوظة':''; }
  function dagPaySummary(){
    const n=dagDraftCust, total=dagTotals[n]||0, paid=dagDraftPaid(n), rem=r2(total-paid), box=dagEl('dagPaySum'); if(!box) return;
    box.innerHTML=`<div><small>إجمالي المستحق</small><b>${pnlNum(total)}</b></div><div><small>المسدد (بعد التعديل)</small><b>${pnlNum(paid)}</b></div><div class="${rem>0.005?'pnl-neg':(rem<-0.005?'pnl-pos':'')}"><small>المتبقي</small><b>${pnlNum(rem)}</b></div>`;
  }
  function dagForYmOptions(cust,sel){
    const ms=(dagMonthsOf[cust]||[]).slice(); if(sel&&!ms.includes(sel)) ms.push(sel);
    return '<option value="">تلقائي (الأقدم أولًا)</option>'+ms.map(m=>`<option value="${escapeAttr(m)}"${m===sel?' selected':''}>عن شهر ${escapeHtml(dagMonthLabel(m))}</option>`).join('');
  }
  function dagPayRows(){
    const list=dagDraft[dagDraftCust]||[], body=dagEl('dagPayBody'); if(!body) return;
    body.innerHTML=list.length?list.map((p,i)=>`<tr data-i="${i}"><td>${i+1}</td><td><input type="date" data-f="date" value="${escapeAttr(p.date||'')}"></td><td><select data-f="forYm" title="الشهر الذي تخصه هذه الدفعة">${dagForYmOptions(dagDraftCust,p.forYm)}</select></td><td><input type="number" step="0.01" min="0" data-f="amount" value="${p.amount===''||p.amount==null?'':escapeAttr(p.amount)}" placeholder="0.00"></td><td><input type="text" data-f="note" value="${escapeAttr(p.note||'')}" placeholder="ملاحظة (اختياري)"></td><td><button type="button" class="btn btn-sm btn-danger" data-del="${i}">حذف</button></td></tr>`).join(''):'<tr><td colspan="6" class="empty-note">لا توجد دفعات مسجلة لهذا العميل — اضغط «إضافة دفعة»</td></tr>';
    dagPaySummary();
  }
  function dagOpenPay(name){
    if(!pdrCanFinance()){ showToast('الدفعات تحتاج صلاحية المالية'); return; }
    const rows=dagCompute(true).rows; if(!rows.length){ showToast('لا يوجد عملاء لتسجيل دفعات'); return; }
    dagDraft=dagClone(arPay); dagTotals={}; dagMonthsOf={};
    rows.forEach(r=>{ dagMonthsOf[r.name]=Object.keys(r.cells).filter(m=>r.cells[m]); dagTotals[r.name]=r.total; if(!Array.isArray(dagDraft[r.name])) dagDraft[r.name]=[]; });
    Object.keys(dagDraft).forEach(n=>{ if(!Array.isArray(dagDraft[n])) dagDraft[n]=[]; dagDraft[n].sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))); });
    dagDraftCust=name&&dagTotals.hasOwnProperty(name)?name:rows[0].name;
    dagEl('dagPaySel').innerHTML=rows.map(r=>`<option value="${escapeAttr(r.name)}">${escapeHtml(r.name)} — المتبقي ${pnlNum(r.rem)}</option>`).join('');
    dagEl('dagPaySel').value=dagDraftCust;
    dagSetDirty(false); dagPayRows();
    dagEl('dagPayOverlay').classList.add('open');
  }
  function dagClosePay(force){
    if(!force&&dagDirty&&!confirm('توجد تغييرات غير محفوظة. هل تريد تجاهلها وإغلاق النافذة؟')) return;
    dagEl('dagPayOverlay').classList.remove('open'); dagDraft=null; dagSetDirty(false);
  }
  async function dagSavePay(){
    if(!dagDraft) return;
    if(!pdrCanFinance()){ showToast('حفظ الدفعات يحتاج صلاحية المالية'); return; }
    const out={};
    for(const n of Object.keys(dagDraft)){
      const list=[];
      for(const p of (dagDraft[n]||[])){
        const raw=String(p.amount==null?'':p.amount).trim(), note=String(p.note||'').trim();
        if(raw===''&&!note) continue;                       // سطر فارغ يُتجاهل
        const amt=Number(raw);
        if(raw===''||!(amt>0)){ dagDraftCust=n; dagEl('dagPaySel').value=n; dagPayRows(); showToast('اكتب مبلغًا صحيحًا أكبر من صفر لكل دفعة (العميل: '+n+')'); return; }
        list.push({id:p.id||dagNewId(),date:p.date||todayISO(),forYm:p.forYm||'',amount:r2(amt),note});
      }
      list.sort((a,b)=>String(a.date).localeCompare(String(b.date)));
      if(list.length) out[n]=list;
    }
    arPay=out;
    const btn=dagEl('dagPaySave'); if(btn) btn.disabled=true;
    try{ await saveCloudNow(); showToast('تم حفظ الدفعات'); }
    catch(err){ console.error(err); showToast('تم الحفظ محليًا، وتعذر مزامنة الدفعات مع قاعدة البيانات'); }
    finally{ if(btn) btn.disabled=false; }
    dagClosePay(true); renderDebtAging();
  }
  dagEl('dagPaymentsBtn')?.addEventListener('click',()=>dagOpenPay(''));
  dagEl('dagOutput')?.addEventListener('click',e=>{ const b=e.target.closest('[data-dag-open]'); if(b) dagOpenPay(b.dataset.dagOpen); });
  dagEl('dagPaySel')?.addEventListener('change',e=>{ dagDraftCust=e.target.value; dagPayRows(); });
  dagEl('dagPayBody')?.addEventListener('input',e=>{
    const inp=e.target.closest('[data-f]'), tr=e.target.closest('tr[data-i]'); if(!inp||!tr||!dagDraft) return;
    const p=(dagDraft[dagDraftCust]||[])[Number(tr.dataset.i)]; if(!p) return;
    p[inp.dataset.f]=inp.value; dagSetDirty(true); dagPaySummary();
  });
  dagEl('dagPayBody')?.addEventListener('click',e=>{
    const d=e.target.closest('[data-del]'); if(!d||!dagDraft) return;
    (dagDraft[dagDraftCust]||[]).splice(Number(d.dataset.del),1); dagSetDirty(true); dagPayRows();
  });
  dagEl('dagPayAdd')?.addEventListener('click',()=>{
    if(!dagDraft) return;
    (dagDraft[dagDraftCust]=dagDraft[dagDraftCust]||[]).push({id:dagNewId(),date:todayISO(),amount:'',note:''});
    dagSetDirty(true); dagPayRows();
    const last=[...document.querySelectorAll('#dagPayBody [data-f="amount"]')].pop(); if(last) last.focus();
  });
  dagEl('dagPaySave')?.addEventListener('click',dagSavePay);
  dagEl('dagPayCancel')?.addEventListener('click',()=>dagClosePay(false));
  dagEl('dagPayClose')?.addEventListener('click',()=>dagClosePay(false));
  dagEl('dagPayOverlay')?.addEventListener('mousedown',e=>{ if(e.target===dagEl('dagPayOverlay')) dagClosePay(false); });
  /* ===== طي/فرد قسم التنبيهات ===== */
  document.getElementById('dagOutput')?.addEventListener('click',e=>{ const t=e.target.closest('[data-dag-al-toggle]'); if(t) dagAlertsToggle(t.closest('.dag-alerts')); });
  document.getElementById('dagOutput')?.addEventListener('keydown',e=>{ if(e.key!=='Enter'&&e.key!==' ') return; const t=e.target.closest('[data-dag-al-toggle]'); if(!t) return; e.preventDefault(); dagAlertsToggle(t.closest('.dag-alerts')); });
  /* ===== أزرار التنبيهات ===== */
  document.getElementById('dagOutput')?.addEventListener('click',e=>{
    const so=e.target.closest('[data-dag-al-so]'), iv=e.target.closest('[data-dag-al-inv]'), sk=e.target.closest('[data-dag-al-skip]'),
          off=e.target.closest('[data-dag-al-off]'), on=e.target.closest('[data-dag-al-on]'), un=e.target.closest('[data-dag-al-unskip]');
    if(so||iv){
      const b=so||iv, name=b.dataset.n, ym=b.dataset.ym;
      if(!window.HRSales){ showToast('وحدة المبيعات غير متاحة'); return; }
      switchView(so?'salesorder':'sales');
      if(so) window.HRSales.startOrder(name,ym); else window.HRSales.startInvoice(name,ym);
      return;
    }
    if(!(sk||off||on||un)) return;
    if(!pdrCanFinance()){ showToast('تعديل التنبيهات يحتاج صلاحية المالية'); return; }
    const cfg=dagAlertCfg();
    if(sk){ cfg.skip[sk.dataset.n+'|'+sk.dataset.ym]=true; persistCloud('تم تجاهل التنبيه'); }
    else if(off){ const n=off.dataset.dagAlOff; if(!confirm('إيقاف المشروع «'+n+'»؟ لن تظهر له تنبيهات أوامر البيع والفواتير (ويمكن تفعيله من صفحة المشاريع).')) return; const pj=(projects||[]).find(x=>String(x.name||'').trim()===n); if(pj) pj.salesStopped=true; else cfg.off[n]=true; persistCloud('تم إيقاف المشروع'); }
    else if(on){ const n=on.dataset.dagAlOn; delete cfg.off[n]; (projects||[]).forEach(x=>{ if(String(x.name||'').trim()===n) delete x.salesStopped; }); persistCloud('تم تفعيل المشروع من جديد'); }
    else if(un){ cfg.skip={}; persistCloud('تمت إعادة إظهار التنبيهات المتجاهَلة'); }
    renderDebtAging();
  });
  document.getElementById('dagOutput')?.addEventListener('change',e=>{
    if(e.target.id!=='dagAlertDay') return;
    if(!pdrCanFinance()){ showToast('تعديل التنبيهات يحتاج صلاحية المالية'); return; }
    const v=Math.round(Number(e.target.value));
    if(!(v>=1&&v<=31)){ showToast('اكتب يومًا من 1 إلى 31'); e.target.value=dagAlertCfg().day; return; }
    dagAlertCfg().day=v; persistCloud('تم حفظ يوم الاستحقاق'); renderDebtAging();
  });
  document.getElementById('dagPrintBtn')?.addEventListener('click',()=>{
    const d=dagCompute(); if(!d.rows.length){ showToast('لا توجد بيانات للطباعة'); return; }
    const w=window.open('','_blank'); if(!w){ showToast('اسمح بالنوافذ المنبثقة للطباعة'); return; }
    w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>أعمار المديونيات للعملاء</title><style>body{font-family:Tahoma,Arial,sans-serif;margin:14px;color:#111}h2{text-align:center;margin:0 0 4px}p{text-align:center;margin:0 0 10px;font-size:12px;color:#333}table{width:100%;border-collapse:collapse;font-size:11px}th,td{border:1px solid #888;padding:5px 6px;text-align:center}th{background:#dce6f5}td.pnl-name,th.pnl-name{text-align:right}tfoot td{background:#eef2f7;font-weight:800}.dag-tag{display:block;font-size:9px;color:#555}.pnl-neg{color:#b42318;font-weight:800}.pnl-pos{color:#146b54;font-weight:800}@page{size:A4 landscape;margin:8mm}</style></head><body><h2>أعمار المديونيات للعملاء</h2><p>المستحق شامل الضريبة — تاريخ الطباعة: ${fmtDMY(todayISO())}</p>${dagTableHtml(d,false)}</body></html>`);
    w.document.close(); w.focus(); setTimeout(()=>{ try{w.print();}catch(_){} },300);
  });


  /* ===== صفحة تفاصيل المشروع (دبل كليك على اسم المشروع في أعمار المديونيات) =====
     الأوامر/الفواتير بالشهر + الدفعات بالشهر + كشف شهري تراكمي — للطباعة وPDF وExcel.
     نفس قاعدة dagCompute: في الشهر الذي توجد فيه فاتورة تُحتسب الفواتير فقط وتُعرض أوامر البيع «غير محتسبة». */
  function dagDetail(name){
    const calc=window.HRSales&&window.HRSales._calc, docs=[];
    (invoices||[]).forEach(i=>{
      const k=i.kind||'invoice'; if((k!=='invoice'&&k!=='order')||!calc) return;
      if(pnlInvProject(i)!==name) return;
      const T=calc(i);
      docs.push({kind:k,no:i.no||'',date:i.date||'',supply:i.supply||'',supplyEnd:i.supplyEnd||'',ym:pnlInvMonth(i)||DAG_NODATE,total:r2(T.total),vat:r2(T.vat),net:r2(T.net)});
    });
    const byM={}; docs.forEach(d=>{ (byM[d.ym]=byM[d.ym]||[]).push(d); });
    const ordM=(a,b)=>a===DAG_NODATE?1:b===DAG_NODATE?-1:a.localeCompare(b);
    const dueMonths=Object.keys(byM).sort(ordM).map(ym=>{
      const list=byM[ym].slice().sort((a,b)=>(a.kind===b.kind?0:(a.kind==='invoice'?-1:1))||String(a.date).localeCompare(String(b.date))||String(a.no).localeCompare(String(b.no)));
      const hasInv=list.some(d=>d.kind==='invoice');
      list.forEach(d=>{ d.counted=hasInv?d.kind==='invoice':true; });
      return {ym,docs:list,due:r2(list.filter(d=>d.counted).reduce((s,d)=>s+d.net,0))};
    });
    const pays=(Array.isArray(arPay[name])?arPay[name]:[]).map(p=>({date:p.date||'',amount:r2(p.amount),note:p.note||'',forYm:p.forYm||''}))
      .sort((a,b)=>String(a.date).localeCompare(String(b.date)));
    /* الدفعات مجمّعة حسب الشهر الذي تخصه (لا حسب تاريخ السداد)؛ ما بلا شهر في مجموعة «تلقائي» */
    const gBy={}; pays.forEach(p=>{ const k=p.forYm||'auto'; (gBy[k]=gBy[k]||[]).push(p); });
    const payMonths=Object.keys(gBy).filter(k=>k!=='auto').sort(ordM).concat(gBy.auto?['auto']:[]).map(k=>({ym:k,auto:k==='auto',pays:gBy[k],paid:r2(gBy[k].reduce((s,p)=>s+p.amount,0))}));
    const al=dagAllocate(dueMonths.map(m=>({ym:m.ym,due:m.due})),pays);
    let cum=0; const stmt=al.rows.map(r=>{ cum=r2(cum+r.remain); return {ym:r.ym,due:r.due,paid:r2(r.exp+r.auto),bal:r.remain,cum}; });
    if(al.over){ cum=r2(cum-al.over); stmt.push({ym:'over',due:0,paid:al.over,bal:r2(-al.over),cum}); }
    const totalDue=r2(dueMonths.reduce((s,x)=>s+x.due,0)), totalPaid=r2(pays.reduce((s,p)=>s+p.amount,0));
    return {name,dueMonths,payMonths,stmt,totalDue,totalPaid,rem:r2(totalDue-totalPaid)};
  }
  const dagStLabel=ym=>ym==='over'?'دفعات زائدة عن المستحق':dagMonthLabel(ym);
  const dagPayGroupLabel=m=>m.auto?'غير محدد الشهر (تُسدَّد على الأقدم أولًا)':'عن شهر '+dagMonthLabel(m.ym);
  const DAG_D_CSS=`<style>.dagd{font-family:Tahoma,Arial,sans-serif;color:#111;direction:rtl;background:#fff;padding:6px 4px}.dagd h2{text-align:center;margin:0 0 4px;font-size:18px}.dagd .sub{text-align:center;font-size:12px;color:#444;margin:0 0 10px}.dagd .sum{display:flex;gap:8px;margin:0 0 12px}.dagd .sum div{flex:1;border:1px solid #888;border-radius:6px;padding:6px 10px;text-align:center;background:#f3f6fa}.dagd .sum small{display:block;font-size:11px;color:#444;font-weight:700}.dagd .sum b{font-size:15px;font-family:Arial,sans-serif;direction:ltr;unicode-bidi:embed}.dagd table{width:100%;border-collapse:collapse;font-size:11.5px;margin:0 0 14px}.dagd th,.dagd td{border:1px solid #888;padding:5px 6px;text-align:center;color:#111}.dagd th{background:#dce6f5}.dagd th.sec{background:#1f3a5f;color:#fff;text-align:right;font-size:13px}.dagd tr.m td{background:#eef2f7;font-weight:800;text-align:right}.dagd tr.off td{color:#888;background:#fafafa}.dagd tfoot td{background:#eef2f7;font-weight:800}.dagd .neg{color:#b42318!important;font-weight:800}.dagd .pos{color:#146b54!important;font-weight:800}.dagd .tx{text-align:right}.dagd .mono{font-family:Arial,sans-serif;direction:ltr;unicode-bidi:embed;white-space:nowrap}.dagd .inv{color:#146b54;font-weight:700}.dagd .ord{color:#a15c00;font-weight:700}.dagd .empty{color:#777;padding:10px}</style>`;
  function dagDetailHtml(D){
    const n=pnlNum, E=escapeHtml, cls=v=>v>0.005?'neg':(v<-0.005?'pos':'');
    const per=d=>d.supply?(fmtDMY(d.supply)+(d.supplyEnd?' → '+fmtDMY(d.supplyEnd):'')):'—';
    const docRows=D.dueMonths.map(m=>`<tr class="m"><td colspan="9">${E(dagMonthLabel(m.ym))} — المستحق لهذا الشهر: <span class="mono">${n(m.due)}</span></td></tr>`+m.docs.map(d=>`<tr${d.counted?'':' class="off"'}><td class="tx">${E(dagMonthLabel(m.ym))}</td><td class="${d.kind==='invoice'?'inv':'ord'}">${d.kind==='invoice'?'فاتورة':'أمر بيع'}</td><td class="mono">${E(d.no)}</td><td class="mono">${d.date?fmtDMY(d.date):'—'}</td><td class="mono">${per(d)}</td><td class="mono">${n(d.total)}</td><td class="mono">${n(d.vat)}</td><td class="mono">${n(d.net)}</td><td>${d.counted?'محتسب':'غير محتسب (حلّت محله فاتورة)'}</td></tr>`).join('')).join('')||'<tr><td colspan="9" class="empty">لا توجد أوامر بيع أو فواتير لهذا المشروع.</td></tr>';
    const payRows=D.payMonths.map(m=>`<tr class="m"><td colspan="4">${E(dagPayGroupLabel(m))} — الإجمالي: <span class="mono">${n(m.paid)}</span></td></tr>`+m.pays.map((p,i)=>`<tr><td>${i+1}</td><td class="mono">${p.date?fmtDMY(p.date):'—'}</td><td class="mono">${n(p.amount)}</td><td class="tx">${E(p.note||'—')}</td></tr>`).join('')).join('')||'<tr><td colspan="4" class="empty">لا توجد دفعات مسجلة لهذا المشروع.</td></tr>';
    const stRows=D.stmt.map(s=>`<tr><td class="tx">${E(dagStLabel(s.ym))}</td><td class="mono">${n(s.due)}</td><td class="mono">${n(s.paid)}</td><td class="mono ${cls(s.bal)}">${n(s.bal)}</td><td class="mono ${cls(s.cum)}">${n(s.cum)}</td></tr>`).join('')||'<tr><td colspan="5" class="empty">لا توجد حركة.</td></tr>';
    return `${DAG_D_CSS}<div class="dagd"><h2>تفاصيل المشروع: ${E(D.name)}</h2><div class="sub">أعمار المديونيات — المبالغ شاملة الضريبة — تاريخ الطباعة: ${fmtDMY(todayISO())}</div>
<div class="sum"><div><small>إجمالي المستحق</small><b>${n(D.totalDue)}</b></div><div><small>المسدد</small><b>${n(D.totalPaid)}</b></div><div><small>المتبقي</small><b class="${cls(D.rem)}">${n(D.rem)}</b></div></div>
<table><thead><tr data-keep="1"><th class="sec" colspan="9">أولًا: الأوامر والفواتير بالشهر</th></tr><tr data-keep="1"><th>الشهر</th><th>النوع</th><th>الرقم</th><th>التاريخ</th><th>فترة التوريد</th><th>قبل الضريبة</th><th>الضريبة</th><th>الإجمالي</th><th>الحالة</th></tr></thead><tbody>${docRows}</tbody><tfoot><tr><td colspan="7" class="tx">إجمالي المستحق (المحتسب فقط)</td><td class="mono">${n(D.totalDue)}</td><td></td></tr></tfoot></table>
<table><thead><tr data-keep="1"><th class="sec" colspan="4">ثانيًا: الدفعات حسب الشهر الذي تخصه</th></tr><tr data-keep="1"><th>#</th><th>تاريخ السداد</th><th>المبلغ</th><th>ملاحظة</th></tr></thead><tbody>${payRows}</tbody><tfoot><tr><td colspan="2" class="tx">إجمالي المسدد</td><td class="mono">${n(D.totalPaid)}</td><td></td></tr></tfoot></table>
<table><thead><tr data-keep="1"><th class="sec" colspan="5">ثالثًا: الكشف الشهري (المستحق والمسدد عن كل شهر)</th></tr><tr data-keep="1"><th>الشهر</th><th>المستحق</th><th>المسدد عن الشهر</th><th>المتبقي للشهر</th><th>الرصيد التراكمي</th></tr></thead><tbody>${stRows}</tbody><tfoot><tr><td class="tx">الإجمالي</td><td class="mono">${n(D.totalDue)}</td><td class="mono">${n(D.totalPaid)}</td><td class="mono ${cls(D.rem)}">${n(D.rem)}</td><td></td></tr></tfoot></table></div>`;
  }
  function dagDetailFileBase(D){ return ('تفاصيل_مديونية_'+D.name+'_'+todayISO()).replace(/[\\\/:*?"<>|\s]+/g,'_'); }
  /* ---- Excel: ثلاث أوراق (الأوامر والفواتير / الدفعات / الكشف الشهري) ---- */
  function dagXlsxFiles(sheets){
    const esc=t=>String(t==null?'':t).replace(/[<>&"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]));
    const colName=n=>{ let s=''; n++; while(n>0){ const r=(n-1)%26; s=String.fromCharCode(65+r)+s; n=Math.floor((n-1)/26); } return s; };
    const sc=(r,c,t,st)=>`<c r="${colName(c)}${r}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${esc(t)}</t></is></c>`;
    const nc=(r,c,v,st)=>`<c r="${colName(c)}${r}" s="${st}"><v>${Number(v)||0}</v></c>`;
    const blank=(r,c,st)=>`<c r="${colName(c)}${r}" s="${st}"/>`;
    const files={}; const ns='http://schemas.openxmlformats.org/';
    sheets.forEach((S,si)=>{
      const N=S.headers.length, merges=[`A1:${colName(N-1)}1`], xr=[];
      xr.push(`<row r="1" ht="26" customHeight="1">${sc(1,0,S.title,1)}${Array.from({length:N-1},(_,i)=>blank(1,i+1,1)).join('')}</row>`);
      xr.push(`<row r="2" ht="22" customHeight="1">${S.headers.map((h,i)=>sc(2,i,h,2)).join('')}</row>`);
      let r=3;
      S.rows.forEach(row=>{ xr.push(`<row r="${r}">${row.map((c,i)=>c.t==='n'?nc(r,i,c.v,5):sc(r,i,c.v,c.t==='c'?4:3)).join('')}</row>`); r++; });
      if(S.total){
        xr.push(`<row r="${r}">${S.total.map((c,i)=>c.t==='n'?nc(r,i,c.v,7):(c.t==='b'?blank(r,i,6):sc(r,i,c.v,6))).join('')}</row>`);
        if(S.totalMerge) merges.push(`A${r}:${colName(S.totalMerge-1)}${r}`);
      }
      const cols=S.widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('');
      files[`xl/worksheets/sheet${si+1}.xml`]=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="${ns}spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${xr.join('')}</sheetData><mergeCells count="${merges.length}">${merges.map(x=>`<mergeCell ref="${x}"/>`).join('')}</mergeCells><pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
    });
    const bd='<border><left style="thin"><color rgb="FF6B7780"/></left><right style="thin"><color rgb="FF6B7780"/></right><top style="thin"><color rgb="FF6B7780"/></top><bottom style="thin"><color rgb="FF6B7780"/></bottom><diagonal/></border>';
    const xf=(num,font,fill,border,h,wrap)=>`<xf numFmtId="${num}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${h}" vertical="center"${wrap?' wrapText="1"':''}/></xf>`;
    files['xl/styles.xml']=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="${ns}spreadsheetml/2006/main"><fonts count="3"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font><font><b/><sz val="14"/><name val="Arial"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9E2EC"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEEF3F4"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>${bd}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="8">${xf(0,0,0,0,'center')}${xf(0,2,0,0,'center')}${xf(0,1,2,1,'center',1)}${xf(0,0,0,1,'right')}${xf(49,0,0,1,'center')}${xf(4,0,0,1,'center')}${xf(0,1,3,1,'center')}${xf(4,1,3,1,'center')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    files['[Content_Types].xml']=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`;
    files['_rels/.rels']=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${ns}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
    files['xl/workbook.xml']=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${ns}spreadsheetml/2006/main" xmlns:r="${ns}officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${sheets.map((S,i)=>`<sheet name="${esc(S.name)}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`;
    files['xl/_rels/workbook.xml.rels']=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ns}package/2006/relationships">${sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="${ns}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length+1}" Type="${ns}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
    return files;
  }
  function dagDetailSheets(D){
    const T=v=>({t:'t',v}), C=v=>({t:'c',v}), Nn=v=>({t:'n',v});
    const per=d=>d.supply?(fmtDMY(d.supply)+(d.supplyEnd?' → '+fmtDMY(d.supplyEnd):'')):'—';
    const docRows=[]; D.dueMonths.forEach(m=>m.docs.forEach(d=>docRows.push([T(dagMonthLabel(m.ym)),C(d.kind==='invoice'?'فاتورة':'أمر بيع'),C(d.no),C(d.date?fmtDMY(d.date):'—'),C(per(d)),Nn(d.total),Nn(d.vat),Nn(d.net),T(d.counted?'محتسب':'غير محتسب (حلّت محله فاتورة)')])));
    const payRows=[]; D.payMonths.forEach(m=>m.pays.forEach(p=>payRows.push([T(m.auto?'غير محدد (الأقدم أولًا)':dagMonthLabel(m.ym)),C(p.date?fmtDMY(p.date):'—'),Nn(p.amount),T(p.note||'')])));
    return [
      {name:'الأوامر والفواتير',title:'تفاصيل المشروع: '+D.name+' — الأوامر والفواتير بالشهر',headers:['الشهر','النوع','الرقم','التاريخ','فترة التوريد','قبل الضريبة','الضريبة','الإجمالي','الحالة'],widths:[16,11,14,12,24,14,12,14,30],rows:docRows,total:[T('إجمالي المستحق (المحتسب فقط)'),{t:'b'},{t:'b'},{t:'b'},{t:'b'},{t:'b'},{t:'b'},Nn(D.totalDue),{t:'b'}],totalMerge:7},
      {name:'الدفعات',title:'تفاصيل المشروع: '+D.name+' — الدفعات حسب الشهر الذي تخصه',headers:['تخص شهر','تاريخ السداد','المبلغ','ملاحظة'],widths:[22,14,16,40],rows:payRows,total:[T('إجمالي المسدد'),{t:'b'},Nn(D.totalPaid),{t:'b'}],totalMerge:2},
      {name:'الكشف الشهري',title:'تفاصيل المشروع: '+D.name+' — الكشف الشهري',headers:['الشهر','المستحق','المسدد عن الشهر','المتبقي للشهر','الرصيد التراكمي'],widths:[24,16,18,16,18],rows:D.stmt.map(s=>[T(dagStLabel(s.ym)),Nn(s.due),Nn(s.paid),Nn(s.bal),Nn(s.cum)]),total:[T('الإجمالي'),Nn(D.totalDue),Nn(D.totalPaid),Nn(D.rem),{t:'b'}]}
    ];
  }
  async function dagDetailExcel(name){
    if(!window.JSZip){ showToast('مكتبة Excel غير محمّلة — تحقق من الاتصال بالإنترنت'); return; }
    const D=dagDetail(name), files=dagXlsxFiles(dagDetailSheets(D)), zip=new JSZip();
    ['[Content_Types].xml','_rels/.rels'].concat(Object.keys(files).filter(k=>k!=='[Content_Types].xml'&&k!=='_rels/.rels')).forEach(k=>zip.file(k,files[k]));
    const blob=await zip.generateAsync({type:'blob',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    ppDownloadBlob(blob,dagDetailFileBase(D)+'.xlsx');
  }
  /* ---- طباعة (iframe بدون نوافذ منبثقة) ---- */
  function dagDetailPrint(name){
    const D=dagDetail(name), f=document.createElement('iframe');
    f.style.cssText='position:fixed;left:-10000px;top:0;width:900px;height:700px;border:0;'; document.body.appendChild(f);
    const d=f.contentDocument; d.open();
    d.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${escapeHtml(dagDetailFileBase(D))}</title><style>@page{size:A4 portrait;margin:10mm}body{margin:0}.dagd tr{page-break-inside:avoid}.dagd thead{display:table-header-group}.dagd tfoot{display:table-row-group}</style></head><body>${dagDetailHtml(D)}</body></html>`);
    d.close();
    setTimeout(()=>{ try{ f.contentWindow.focus(); f.contentWindow.print(); }catch(e){ console.error(e); showToast('تعذرت الطباعة'); } setTimeout(()=>f.remove(),60000); },400);
  }
  /* ---- PDF (A4 طولي، لا يقطع صفًا بين صفحتين) ---- */
  async function dagDetailPdf(name){
    if(!window.html2canvas||!(window.jspdf&&window.jspdf.jsPDF)){ showToast('مكتبة PDF غير محمّلة — تحقق من الاتصال بالإنترنت'); return; }
    const D=dagDetail(name), W=794, SC=2, MX=10, MY=10;
    const host=document.createElement('div'); host.style.cssText=`position:fixed;left:-20000px;top:0;width:${W}px;background:#fff;`; host.innerHTML=dagDetailHtml(D); document.body.appendChild(host);
    try{
      const canvas=await html2canvas(host,{scale:SC,backgroundColor:'#ffffff',useCORS:true});
      const top0=host.getBoundingClientRect().top, totalH=host.getBoundingClientRect().height;
      const rows=[...host.querySelectorAll('tr')].map(tr=>{ const r=tr.getBoundingClientRect(); return {t:r.top-top0,b:r.bottom-top0,keep:!!tr.closest('thead')||tr.classList.contains('m')}; });
      const mmPerPx=(210-2*MX)/W, availH=(297-2*MY)/mmPerPx;
      const pdf=new window.jspdf.jsPDF({orientation:'portrait',unit:'mm',format:'a4'});
      let y0=0, first=true;
      const put=(y1)=>{
        const h=Math.max(1,y1-y0), c=document.createElement('canvas'); c.width=canvas.width; c.height=Math.ceil(h*SC);
        const x=c.getContext('2d'); x.fillStyle='#fff'; x.fillRect(0,0,c.width,c.height); x.drawImage(canvas,0,Math.round(y0*SC),canvas.width,Math.ceil(h*SC),0,0,canvas.width,Math.ceil(h*SC));
        if(!first) pdf.addPage(); first=false;
        pdf.addImage(c.toDataURL('image/jpeg',0.93),'JPEG',MX,MY,210-2*MX,h*mmPerPx);
      };
      while(totalH-y0>availH){
        let j=-1; for(let k=0;k<rows.length;k++){ if(rows[k].t<y0-0.5) continue; if(rows[k].b-y0<=availH && !rows[k].keep) j=k; if(rows[k].b-y0>availH) break; }
        let cut=j>=0?rows[j].b+1:y0+availH;
        if(cut<=y0+20) cut=y0+availH;
        put(cut); y0=cut;
      }
      put(totalH);
      pdf.save(dagDetailFileBase(D)+'.pdf');
    }catch(err){ console.error(err); showToast('تعذر إنشاء ملف PDF'); }
    finally{ host.remove(); }
  }
  /* ---- النافذة التفصيلية ---- */
  let dagDetailName='';
  function dagDetailEnsure(){
    let ov=document.getElementById('dagDetailOverlay'); if(ov) return ov;
    ov=document.createElement('div'); ov.className='overlay'; ov.id='dagDetailOverlay'; ov.style.cssText='justify-content:center;align-items:center;padding:12px';
    ov.innerHTML=`<div class="card" role="dialog" aria-modal="true" style="width:min(1000px,100%);max-height:94vh;display:flex;flex-direction:column;gap:10px;padding:14px 16px;overflow:hidden"><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><h3 style="margin:0;font-size:16px;flex:1 1 200px">تفاصيل المشروع</h3><button type="button" class="btn" id="dagDetPrint">🖨 طباعة</button><button type="button" class="btn" id="dagDetPdf">⬇ PDF</button><button type="button" class="btn" id="dagDetXlsx">⬇ Excel</button><button type="button" class="btn icon-btn btn-ghost" id="dagDetClose" aria-label="إغلاق">✕</button></div><div id="dagDetBody" style="overflow:auto;border:1px solid var(--border);border-radius:8px;background:#fff"></div></div>`;
    document.body.appendChild(ov);
    ov.addEventListener('mousedown',e=>{ if(e.target===ov) dagDetailClose(); });
    ov.querySelector('#dagDetClose').addEventListener('click',dagDetailClose);
    ov.querySelector('#dagDetPrint').addEventListener('click',()=>dagDetailPrint(dagDetailName));
    ov.querySelector('#dagDetPdf').addEventListener('click',()=>dagDetailPdf(dagDetailName));
    ov.querySelector('#dagDetXlsx').addEventListener('click',()=>dagDetailExcel(dagDetailName));
    document.addEventListener('keydown',e=>{ if(e.key==='Escape'&&ov.classList.contains('open')) dagDetailClose(); });
    return ov;
  }
  function dagDetailClose(){ document.getElementById('dagDetailOverlay')?.classList.remove('open'); }
  function dagDetailOpen(name){
    if(!pdrCanFinance()){ showToast('تفاصيل المديونية تحتاج صلاحية المالية'); return; }
    dagDetailName=name; const ov=dagDetailEnsure();
    ov.querySelector('#dagDetBody').innerHTML=dagDetailHtml(dagDetail(name));
    ov.classList.add('open');
  }
  document.getElementById('dagOutput')?.addEventListener('dblclick',e=>{
    const c=e.target.closest('[data-dag-detail]'); if(!c) return;
    try{ window.getSelection&&window.getSelection().removeAllRanges(); }catch(_){}
    dagDetailOpen(c.dataset.dagDetail);
  });
  document.getElementById('dagOutput')?.addEventListener('click',e=>{ const b=e.target.closest('[data-dag-det-btn]'); if(b) dagDetailOpen(b.dataset.dagDetBtn); });

  function renderReports(){
    const projectMode=window.currentReport==='projects', employeeMode=window.currentReport==='employees', coverageMode=window.currentReport==='coverage', card=document.querySelector('#view-reports .full-page-data-card'), panel=document.getElementById('projectReportsPanel'), employeePanel=document.getElementById('employeeReportsPanel'), covPanel=document.getElementById('coverageReportsPanel'), bankMode=window.currentReport==='bank', bankPanel=document.getElementById('bankReportsPanel'), delMode=window.currentReport==='delegations', delPanel=document.getElementById('delegationsReportPanel'), pnlMode=window.currentReport==='pnl', pnlPanel=document.getElementById('pnlReportPanel');
    if(covPanel)covPanel.style.display=coverageMode?'':'none';
    if(delPanel)delPanel.style.display=delMode?'':'none';
    if(pnlPanel)pnlPanel.style.display=pnlMode?'':'none';
    const sumMode=window.currentReport==='months', sumPanel=document.getElementById('monthsSummaryPanel'); if(sumPanel)sumPanel.style.display=sumMode?'':'none';
    if(sumMode){ ['payrollRecalcBtn','payrollPreviewAllBtn','payrollBankAllBtn','payrollBankSelBtn','printReportBtn','payPostMenu','paySelBar'].forEach(id=>{ const b=document.getElementById(id); if(b)b.style.display='none'; }); [card,document.getElementById('projectReportPanel'),document.getElementById('employeeReportPanel'),covPanel,delPanel,bankPanel].forEach(x=>{ if(x)x.style.display='none'; }); if(panel)panel.style.display='none'; if(employeePanel)employeePanel.style.display='none'; try{ renderMonthsSummary(); }catch(err){ console.error(err); } return; }
    if(bankPanel)bankPanel.style.display=bankMode?'':'none';   // كل تقرير في تبويبه فقط: لا يبقى كشف البنك ظاهرًا في تقارير الموظفين/المشاريع
    // أزرار الشريط العلوي خاصة بمسير الرواتب فقط
    ['payrollRecalcBtn','payrollPreviewAllBtn','payrollBankAllBtn','payrollBankSelBtn','printReportBtn','payPostMenu'].forEach(id=>{ const b=document.getElementById(id); if(b) b.style.display=(projectMode||employeeMode||coverageMode||bankMode||delMode||pnlMode)?'none':''; });
    if(card)card.style.display=(projectMode||employeeMode||coverageMode||bankMode||delMode||pnlMode)?'none':'';
    { const sb=document.getElementById('paySelBar'); if(sb&&(projectMode||employeeMode||coverageMode||bankMode||delMode||pnlMode)) sb.style.display='none'; }
    if(panel)panel.style.display=projectMode?'':'none';
    if(employeePanel)employeePanel.style.display=employeeMode?'':'none';
    if(projectMode){try{renderDutyReport();}catch(err){console.error(err);}return;}
    if(employeeMode){renderEmployeeReports();return;}
    if(bankPanel)bankPanel.style.display=bankMode?'':'none';
    if(coverageMode){renderCoverageReport();return;}
    if(bankMode){renderBankReport();return;}
    if(delMode){renderDelegationsReport();return;}
    if(pnlMode){ try{ renderPnlReport(); }catch(err){ console.error(err); } return; }
    refreshPayrollMonthOptions();refreshPayrollFilters();
    try{
      const dg=document.getElementById('payrollDiag');
      if(dg){
        const withSal=employees.filter(e=>(Number(e.basicsalary)||0)>0).length, withStart=employees.filter(e=>attStartDateFor(e.id)).length;
        const fin=(window.HRAuth&&window.HRAuth.canFinance&&window.HRAuth.canFinance())?'نعم':'لا';
        dg.textContent=`تشخيص: عدد الموظفين ${employees.length} | عندهم راتب أساسي ${withSal} | عندهم تاريخ مباشرة ${withStart} | الشهور المتاحة ${payrollAvailableMonths().length} | صلاحية المالية: ${fin} | إصدار الإصلاح: 2`;
      }
    }catch(err){ console.error(err); }
    const ym=document.getElementById('payrollMonth')?.value,body=document.getElementById('reportTableBody'); if(!body)return;
    if(!ym){document.getElementById('payrollCount').textContent='0 موظف';body.innerHTML='<tr><td colspan="27" class="empty-note">لا يوجد شهر حضور وانصراف متاح لإعداد مسير رواتب.</td></tr>';return;}
    const q=(document.getElementById('payrollSearch')?.value||'').trim().toLowerCase(), pf=document.getElementById('payrollProjectFilter')?.value||'',rf=document.getElementById('payrollRegionFilter')?.value||'';
    const baseList=payrollEmployees().filter(e=>employeeInPayrollMonth(e,ym)&&(!q||[e.fullname,e.empcode].some(v=>String(v||'').toLowerCase().includes(q)))&&payPPOk(e,ym,pf,rf));
    let baseStmts; relPayScope=pf; try{ baseStmts=baseList.map(e=>payrollStatementForCols(e,monthCols(ym))); } finally { relPayScope=''; }
    const dState=baseList.map(e=>payDisbState(ym,e.id)), dSel=document.getElementById('payrollDisbFilter')?.value||'';
    const keepIdx=baseList.map((e,i)=>payDisbMatch(dSel,dState[i]));
    const list=baseList.filter((e,i)=>keepIdx[i]), stmts=baseStmts.filter((s0,i)=>keepIdx[i]);
    try{ payDisbRefreshUi(baseList,baseStmts,dState); }catch(err){ console.error(err); }
    { const np=list.filter(e=>payIsPosted(ym,e.id)).length; document.getElementById('payrollCount').textContent=`${list.length} موظف — مرحّل ${np} | غير مرحّل ${list.length-np}`; }
    body.innerHTML=list.flatMap((e,i)=>payDisplayParts(e,monthCols(ym),stmts[i],pf).map(part=>({e,i,part}))).map(({e,i,part})=>{
      const p=part.p,a=p.adjustment||{};
      const red=v=>Number(v)>0?' style="color:#b42318;font-weight:700"':'';
      return `<tr data-pay-row="${escapeAttr(e.id)}"${p.held?' class="pay-held"':''}>
      <td class="mono g1 st1">${i+1}</td><td class="g1 st2"><label class="pay-sel"><input type="checkbox" data-pay-sel="${escapeAttr(e.id)}" ${paySelected.has(String(e.id))?'checked':''}></label><b>${escapeHtml(e.fullname||'—')}</b><small class="pay-code">${escapeHtml(e.empcode||'')}</small></td><td class="g1">${escapeHtml(part.label||'—')}</td><td class="g1">${escapeHtml(e.jobtitle||'—')}</td>
      <td class="mono g2">${fmt(p.day)}</td><td class="mono g2">${fmt(p.basic)}</td><td class="mono g2">${fmt(p.housing)}</td><td class="mono g2">${fmt(p.transport)}</td><td class="mono g2">${fmt(p.otherAllow)}</td><td class="mono g2 tot">${fmt(p.monthlyGross)}</td>
      <td class="mono g2">${fmt(p.overtime)}</td><td class="mono g2">${fmt(p.appAdd)}</td><td class="mono g2">${fmt(p.covAdd)}</td><td class="pay-input-cell g2">${part.main?`<input type="number" min="0" step=".01" data-pay-field="bonus" data-emp="${escapeAttr(e.id)}" value="${Number(a.bonus)||0}" ${hrSourceReadOnly&&String(hrSourceEmployeeId)===String(e.id)?'disabled':''}>`:'—'}</td><td class="mono g2 tot">${fmt(p.totalEarned)}</td>
      <td class="mono g3" ${red(p.nonWorkDed)}>${fmt(p.nonWorkDed)}${p.nonWorkDays?`<small class="pay-red-note">${p.nonWorkDays} يوم</small>`:''}</td><td class="mono g3">${fmt(p.gosi)}</td>
      <td class="mono g3" ${red(p.absence)}>${fmt(p.absence)}${p.absenceDays?`<small class="pay-red-note">${p.absenceDays} يوم</small>`:''}</td><td class="mono g3">${fmt(p.penalty)}</td><td class="mono g3">${fmt(p.withdrawal)}</td>
      <td class="pay-input-cell g3">${part.main?`<input type="number" min="0" step=".01" data-pay-field="uniform" data-emp="${escapeAttr(e.id)}" value="${Number(a.uniform)||0}" ${hrSourceReadOnly&&String(hrSourceEmployeeId)===String(e.id)?'disabled':''}>`:'—'}${Number(p.uniformInv)>0?`<small class="pay-status-note posted">+ ${fmt(p.uniformInv)} من المخزون</small>`:''}</td>
      <td class="pay-input-cell g3">${part.main?`<input type="number" min="0" step=".01" data-pay-field="newspaper" data-emp="${escapeAttr(e.id)}" value="${Number(a.newspaper)||0}" ${hrSourceReadOnly&&String(hrSourceEmployeeId)===String(e.id)?'disabled':''}>`:'—'}</td>
      <td class="pay-input-cell g3">${part.main?`<input type="number" min="0" step=".01" data-pay-field="advance" data-emp="${escapeAttr(e.id)}" value="${Number(a.advance)||0}" ${hrSourceReadOnly&&String(hrSourceEmployeeId)===String(e.id)?'disabled':''}>`:'—'}</td>
      <td class="pay-input-cell g3">${part.main?`<input type="number" min="0" step=".01" data-pay-field="other" data-emp="${escapeAttr(e.id)}" value="${Number(a.other)||0}" ${hrSourceReadOnly&&String(hrSourceEmployeeId)===String(e.id)?'disabled':''}>`:'—'}</td>
      <td class="mono g3 tot" ${red(p.deduction)}>${fmt(p.deduction)}</td><td class="mono g4 tot" style="font-weight:700;color:var(--teal)">${fmt(p.net)}</td>
      <td class="g5"><div class="pay-badges">${(()=>{ const st=payDisbState(p.ym,e.id), m={paid:['ok','🔒 تم الصرف'],posted:['info','✓ مرحّل للبنك'],returned:['bad','⚠ مرتد'],none:['mute','○ غير مرحّل']}[st]; return `<span class="pay-badge ${m[0]}">${m[1]}</span><span class="pay-badge ${p.held?'bad':p.statusText?'warn':'ok'}">${escapeHtml(p.statusText||'على رأس العمل')}</span>`; })()}</div></td>
      </tr>`;
    }).join('')||'<tr><td colspan="27" class="empty-note">لا يوجد موظفون مطابقون.</td></tr>';
    { const ymL=document.getElementById('payrollMonth')?.value; body.querySelectorAll('tr[data-pay-row]').forEach(tr=>{ if(payPaidLock(ymL,tr.dataset.payRow)){ tr.classList.add('pay-paid'); tr.querySelectorAll('[data-pay-field]').forEach(el=>{ el.disabled=true; el.title='تم الصرف — ألغِ الصرف من كشف البنك للتعديل'; }); } }); }
    body.querySelectorAll('[data-pay-field]').forEach(el=>el.addEventListener('change',()=>updatePayrollField(el.dataset.emp,el.dataset.payField,el.value)));
    body.querySelectorAll('[data-pay-sel]').forEach(cb=>cb.addEventListener('change',()=>{ cb.checked?paySelected.add(cb.dataset.paySel):paySelected.delete(cb.dataset.paySel); body.querySelectorAll('[data-pay-sel]').forEach(o=>{ if(o.dataset.paySel===cb.dataset.paySel) o.checked=cb.checked; }); paySelRefresh(); }));
    try{ renderPayrollTotals(list,stmts); }catch(err){ console.error(err); }
    paySelRefresh();
    payPinApply();
  }
  /* تثبيت رأس الجدول: الجدول يأخذ تمريره الخاص ويبقى صفّا العناوين في الأعلى */
  let payPinned=false; try{ payPinned=localStorage.getItem('pay_pin_head')==='1'; }catch(_){}
  function payPinApply(){
    const tbl=document.querySelector('.payroll-statement-table'), btn=document.getElementById('payPinBtn'); if(!tbl||!btn) return;
    tbl.parentElement.classList.toggle('pay-pinned',payPinned);
    const first=tbl.tHead&&tbl.tHead.rows[0]; if(first&&first.offsetHeight) tbl.style.setProperty('--pay-head1',first.offsetHeight+'px');
    btn.classList.toggle('btn-primary',payPinned); btn.setAttribute('aria-pressed',String(payPinned));
    btn.textContent=payPinned?'📌 إلغاء تثبيت الرأس':'📌 تثبيت رأس الجدول';
  }
  document.getElementById('payPinBtn')?.addEventListener('click',()=>{
    payPinned=!payPinned; try{ localStorage.setItem('pay_pin_head',payPinned?'1':'0'); }catch(_){}
    payPinApply();
    if(payPinned) document.querySelector('.payroll-statement-table')?.parentElement.scrollIntoView({behavior:'smooth',block:'start'});
  });
  let attPinned=false; try{ attPinned=localStorage.getItem('att_pin_head')==='1'; }catch(_){}
  function attPinApply(){
    const wrap=document.querySelector('#view-attendance .att-table')?.parentElement, btn=document.getElementById('attPinBtn'); if(!wrap||!btn) return;
    wrap.classList.toggle('att-pinned',attPinned);
    btn.classList.toggle('btn-primary',attPinned); btn.setAttribute('aria-pressed',String(attPinned));
    btn.textContent=attPinned?'📌 إلغاء تثبيت الرأس':'📌 تثبيت رأس الجدول';
  }
  document.getElementById('attPinBtn')?.addEventListener('click',()=>{
    attPinned=!attPinned; try{ localStorage.setItem('att_pin_head',attPinned?'1':'0'); }catch(_){}
    attPinApply();
    if(attPinned) document.querySelector('#view-attendance .att-table')?.parentElement.scrollIntoView({behavior:'smooth',block:'start'});
  });
  attPinApply();
  let bankPinned=false; try{ bankPinned=localStorage.getItem('bank_pin_head')==='1'; }catch(_){}
  function bankPinApply(){
    const btn=document.getElementById('bankPinBtn'); if(!btn) return;
    document.querySelector('#bankOutput .table-wrap')?.classList.toggle('pay-pinned',bankPinned);
    btn.classList.toggle('btn-primary',bankPinned); btn.setAttribute('aria-pressed',String(bankPinned));
    btn.textContent=bankPinned?'📌 إلغاء تثبيت الرأس':'📌 تثبيت رأس الجدول';
  }
  document.getElementById('bankPinBtn')?.addEventListener('click',()=>{
    bankPinned=!bankPinned; try{ localStorage.setItem('bank_pin_head',bankPinned?'1':'0'); }catch(_){}
    bankPinApply();
    if(bankPinned) document.querySelector('#bankOutput .table-wrap')?.scrollIntoView({behavior:'smooth',block:'start'});
  });
  /* إجماليات شاشة المسير: تتغير مع كل الفلاتر (الشهر/المشروع/المنطقة/البحث/حالة الترحيل) */
  function renderPayrollTotals(list,stmts){
    const foot=document.getElementById('reportTableFoot'), bar=document.getElementById('payTotalsBar');
    if(!list.length){ if(foot) foot.innerHTML=''; if(bar) bar.innerHTML=''; return; }
    const rows=list.map((e,i)=>({i:i+1,p:stmts[i]})), cg=ppColGroups();
    const all=ppSumCols(rows,()=>true), held=ppSumCols(rows,r=>r.p.held), act=ppSumCols(rows,r=>!r.p.held), hc=rows.filter(r=>r.p.held).length;
    const ix=h=>PP_COLS.findIndex(c=>c.h===h), IE=ix('إجمالي الراتب'), ID=ix('إجمالي الخصومات'), IN=ix('صافي الراتب');
    const cells=arr=>PP_COLS.slice(5).map((c,i)=>`<td class="mono g${cg[i+5]}${c.tot?' tot':''}">${arr[i+5]==null?'':ppNf(arr[i+5])}</td>`).join('');
    const tr=(label,arr,cls)=>`<tr class="pay-foot-row ${cls}"><td colspan="5" class="pay-foot-label">${label}</td>${cells(arr)}</tr>`;
    if(foot) foot.innerHTML=tr(`الإجمالي — ${rows.length} موظف`,all,'pay-foot-all')+(hc?tr(`منهم موقوف (${hc})`,held,'pay-foot-held')+tr('الإجمالي بعد استبعاد الموقوفين',act,'pay-foot-net'):'');
    if(bar){
      const ym=document.getElementById('payrollMonth')?.value, np=list.filter(e=>payIsPosted(ym,e.id)).length;
      const card=(label,val,cls='',sub='')=>`<div class="pay-stat ${cls}"><small>${label}</small><b>${val}</b>${sub?`<em>${sub}</em>`:''}</div>`;
      bar.innerHTML=card('عدد الموظفين',rows.length,'first',`مرحّل ${np} · غير مرحّل ${rows.length-np}`)+card('إجمالي المستحقات',ppNf(all[IE]),'main')+card('إجمالي الخصومات',ppNf(all[ID]),'ded')+card('صافي الرواتب',ppNf(all[IN]),'net')+(hc?card(`إجمالي الموقوفين (${hc})`,ppNf(held[IE]),'held')+card('الصافي بدون الموقوفين',ppNf(act[IN])):'');
    }
  }
  document.getElementById('payDisbSummary')?.addEventListener('click',ev=>{ const c=ev.target.closest('[data-disb]'); const sel=document.getElementById('payrollDisbFilter'); if(!c||!sel) return; sel.value=sel.value===c.dataset.disb?'':c.dataset.disb; renderReports(); });
  const payrollMonth=document.getElementById('payrollMonth'); if(payrollMonth)payrollMonth.addEventListener('change',renderReports);
  ['payrollSearch','payrollProjectFilter','payrollRegionFilter','payrollPostFilter','payrollStatusFilter','payrollDisbFilter'].forEach(id=>{document.getElementById(id)?.addEventListener('input',renderReports);document.getElementById(id)?.addEventListener('change',renderReports);});
  document.getElementById('payrollPreviewAllBtn')?.addEventListener('click',()=>{
    const ym=document.getElementById('payrollMonth')?.value;if(!ym){showToast('لا يوجد شهر حضور وانصراف متاح');return;}
    const q=(document.getElementById('payrollSearch')?.value||'').trim().toLowerCase(),pf=document.getElementById('payrollProjectFilter')?.value||'',rf=document.getElementById('payrollRegionFilter')?.value||'';
    const list=payrollEmployees().filter(e=>employeeInPayrollMonth(e,ym)&&(!q||[e.fullname,e.empcode].some(v=>String(v||'').toLowerCase().includes(q)))&&payProjOk(e,ym,pf)&&(!rf||String(e.region||'')===rf)&&payPostOk(e,ym)&&payStatusOk(e,ym)&&payDisbOk(e,ym));
    openPayrollPreview({list,cols:monthCols(ym),single:false});
  });
  document.getElementById('payrollRecalcBtn')?.addEventListener('click',()=>{
    const ym=document.getElementById('payrollMonth')?.value; if(!ym){showToast('لا يوجد شهر محدد');return;}
    if(ym>=currentMonthStr()){showToast('الشهر الجاري يُحسب تلقائيًا ولا يحتاج إعادة احتساب');return;}
    if(!confirm('سيتم إعادة احتساب مسير '+monthLabel(ym)+' بالرواتب والبيانات الحالية لكل الموظفين، وتحل محل النسخة المثبتة. هل تريد المتابعة؟')) return;
    const n=payUnfreezeMonth(ym); renderReports(); persistCloud(n?'تمت إعادة احتساب المسير وتثبيته من جديد':'لا توجد نسخة مثبتة لهذا الشهر');
  });
  document.getElementById('printReportBtn')?.addEventListener('click',()=>{
    const ym=document.getElementById('payrollMonth')?.value;
    if(!ym){showToast('لا يوجد شهر حضور وانصراف متاح');return;}
    const q=(document.getElementById('payrollSearch')?.value||'').trim().toLowerCase(),pf=document.getElementById('payrollProjectFilter')?.value||'',rf=document.getElementById('payrollRegionFilter')?.value||'';
    const list=payrollEmployees().filter(e=>employeeInPayrollMonth(e,ym)&&(!q||[e.fullname,e.empcode].some(v=>String(v||'').toLowerCase().includes(q)))&&payProjOk(e,ym,pf)&&(!rf||String(e.region||'')===rf)&&payPostOk(e,ym)&&payStatusOk(e,ym)&&payDisbOk(e,ym));
    if(!list.length){showToast('لا يوجد موظفون مطابقون للطباعة');return;}
    const model=buildPayrollModel(list,monthCols(ym),false);
    ppPrint(model);
  });

  /* ===== حالة الترحيل: فلتر + إلغاء ترحيل الكل / موظفين معينين ===== */
  function payIsPosted(ym,id){ const r=payrollRecords&&payrollRecords[ym]&&payrollRecords[ym][id]; return !!(r&&r.bank); }
  // فلتر حالة الموظف في المسير: الحالات التي تمس شهر المسير (نفس منطق عمود الملاحظات)؛ لا حالة = على رأس العمل
  function payStatusKeys(e,ym){
    const cols=monthCols(ym), a=cols.length?cols[0].iso:'', b=cols.length?cols[cols.length-1].iso:'';
    return empStatusPeriods(e).filter(p=>(!a||!p.to||p.to>=a) && (!p.from||!b||stEff(p)<=b)).map(p=>p.k);
  }
  function payStatusOk(e,ym){
    const f=document.getElementById('payrollStatusFilter')?.value||''; if(!f) return true;
    const ks=payStatusKeys(e,ym); return f==='__duty'?!ks.length:ks.includes(f);
  }
  function refreshPayrollStatusFilter(){
    const sel=document.getElementById('payrollStatusFilter'); if(!sel||sel.dataset.ready) return;
    sel.innerHTML='<option value="">كل الحالات</option><option value="__duty">على رأس العمل</option>'+EMP_STATUS_LIST.map(x=>`<option value="${escapeAttr(x.k)}">${escapeHtml(x.label)}</option>`).join('');
    sel.dataset.ready='1';
  }
  /* حالة الصرف لكل موظف في الشهر: paid = تم الصرف | returned = مرتد | posted = مرحّل للبنك ولم يُصرف | none = غير مرحّل */
  function payDisbState(ym,id){
    const r=payrollRecords&&payrollRecords[ym]&&payrollRecords[ym][id], b=r&&r.bank;
    if(!b) return 'none';
    if(b.returned) return 'returned';
    return b.paidAt?'paid':'posted';
  }
  function payDisbMatch(f,st){
    if(!f) return true;
    if(f==='unpaid') return st!=='paid';   // «لسه»: كل من لم يُصرف راتبه (غير مرحّل / مرحّل ولم يُصرف / مرتد)
    return st===f;
  }
  function payDisbOk(e,ym){ return payDisbMatch(document.getElementById('payrollDisbFilter')?.value||'',payDisbState(ym,e.id)); }
  // نفس فلاتر المسير بدون فلتر الصرف (تُستخدم لحساب عدد/مبلغ كل حالة)
  function payPPOk(e,ym,pf,rf){ return payProjOk(e,ym,pf)&&(!rf||String(e.region||'')===rf)&&payPostOk(e,ym)&&payStatusOk(e,ym); }
  function payDisbRefreshUi(base,stmts,dState){
    const sel=document.getElementById('payrollDisbFilter'); if(!sel) return;
    const n={paid:0,posted:0,returned:0,none:0}, amt={paid:0,posted:0,returned:0,none:0};
    base.forEach((e,i)=>{ const k=dState[i]; n[k]++; amt[k]+=Number(stmts[i]&&stmts[i].net)||0; });
    const unpaidN=n.posted+n.returned+n.none, unpaidA=amt.posted+amt.returned+amt.none, cur=sel.value;
    const f=v=>(Math.round(v*100)/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
    sel.innerHTML=`<option value="">الكل (${base.length})</option><option value="paid">✔ تم الصرف (${n.paid})</option><option value="unpaid">⏳ لم يُصرف بعد (${unpaidN})</option><option value="posted">↳ مرحّل للبنك ولم يُصرف (${n.posted})</option><option value="none">↳ غير مرحّل (${n.none})</option><option value="returned">↳ مرتد (${n.returned})</option>`;
    sel.value=['paid','unpaid','posted','none','returned'].includes(cur)?cur:'';
    const box=document.getElementById('payDisbSummary');
    const chip=(k,label,num,v)=>`<div class="pay-stat pay-disb-chip ${k}" data-disb="${k}" title="اضغط للفلترة"><small>${label}</small><b>${f(v)}</b><em>${num} موظف</em></div>`;
    if(box) box.innerHTML=chip('paid','✔ تم الصرف',n.paid,amt.paid)+chip('unpaid','⏳ لم يُصرف',unpaidN,unpaidA);
  }
  function payPostOk(e,ym){
    const f=document.getElementById('payrollPostFilter')?.value||''; if(!f) return true;
    const posted=payIsPosted(ym,e.id); return f==='posted'?posted:!posted;
  }
  function payrollUnpost(list,ym,label){
    if(!pdrCanFinance()){ showToast('إلغاء الترحيل يحتاج صلاحية المالية'); return; }
    const paidN=list.filter(e=>payIsPaid(ym,e.id)).length;
    const targets=list.filter(e=>payIsPosted(ym,e.id)&&!payIsPaid(ym,e.id));
    if(!targets.length){ showToast(paidN?'الموظفون المعروضون تم صرفهم — ألغِ الصرف من كشف البنك أولًا':'لا يوجد موظفون مرحّلون ضمن الاختيار الحالي'); return; }
    if(paidN) showToast(`تم تجاهل ${paidN} موظف تم صرفهم`);
    if(!confirm(`إلغاء ترحيل ${targets.length} موظف ${label||''} من كشف البنك لشهر ${monthLabel(ym)}؟\nسيرجعون لقائمة «غير المرحّلين» ويختفون من صفحة كشف البنك.`)) return;
    targets.forEach(e=>{ const rec=payrollRecords[ym][e.id]; if(rec) delete rec.bank; });
    persistCloud(`تم إلغاء ترحيل ${targets.length} موظف`);
    showToast(`تم إلغاء ترحيل ${targets.length} موظف`);
    try{ renderReports(); }catch(_){}
    try{ renderBankReport(); }catch(_){}
  }
  /* ===== ترحيل الرواتب على كشف البنك (Excel) ===== */
  function payrollFilteredList(ym){
    const q=(document.getElementById('payrollSearch')?.value||'').trim().toLowerCase(),pf=document.getElementById('payrollProjectFilter')?.value||'',rf=document.getElementById('payrollRegionFilter')?.value||'';
    return payrollEmployees().filter(e=>employeeInPayrollMonth(e,ym)&&(!q||[e.fullname,e.empcode].some(v=>String(v||'').toLowerCase().includes(q)))&&payProjOk(e,ym,pf)&&(!rf||String(e.region||'')===rf)&&payPostOk(e,ym)&&payStatusOk(e,ym)&&payDisbOk(e,ym));
  }
  function paySelRefresh(){
    const tbl=document.querySelector('.payroll-statement-table'); if(tbl) tbl.classList.toggle('pay-select-mode',paySelMode);
    const bar=document.getElementById('paySelBar'); if(bar) bar.style.display=paySelMode?'':'none';
    const n=document.getElementById('paySelCount'); if(n) n.textContent=String(paySelected.size);
    const all=document.getElementById('paySelAll'), boxes=[...document.querySelectorAll('#reportTableBody [data-pay-sel]')];
    if(all){ all.checked=boxes.length>0&&boxes.every(b=>b.checked); all.indeterminate=boxes.some(b=>b.checked)&&!boxes.every(b=>b.checked); }
    const btn=document.getElementById('payrollBankSelBtn'); if(btn) btn.classList.toggle('btn-primary',paySelMode);
  }
  const BANK_HEADERS=['اسم الموظف','المشروع','الايبان البنكي','رمز البنك','اسم البنك','الهوية','الراتب الأساسي','البدلات','صافي الراتب'];
  // يبني ملفات xlsx (نص XML) لكشف البنك — منفصل عن التحميل ليسهل اختباره
  function bankSheetFiles(rows,title){
    const esc=t=>String(t==null?'':t).replace(/[<>&"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]));
    const colName=n=>{ let s=''; n++; while(n>0){ const r=(n-1)%26; s=String.fromCharCode(65+r)+s; n=Math.floor((n-1)/26); } return s; };
    const N=BANK_HEADERS.length, merges=[`A1:${colName(N-1)}1`], widths=[30,24,32,11,24,15,16,14,16];
    const sc=(r,c,t,st)=>`<c r="${colName(c)}${r}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${esc(t)}</t></is></c>`;
    const nc=(r,c,v,st)=>`<c r="${colName(c)}${r}" s="${st}"><v>${Number(v)||0}</v></c>`;
    const blank=(r,c,st)=>`<c r="${colName(c)}${r}" s="${st}"/>`;
    const xr=[];
    xr.push(`<row r="1" ht="26" customHeight="1">${sc(1,0,title,1)}${Array.from({length:N-1},(_,i)=>blank(1,i+1,1)).join('')}</row>`);
    xr.push(`<row r="2" ht="22" customHeight="1">${BANK_HEADERS.map((h,i)=>sc(2,i,h,2)).join('')}</row>`);
    let r=3; const tot={basic:0,allow:0,net:0};
    rows.forEach(x=>{
      xr.push(`<row r="${r}">${sc(r,0,x.name,3)}${sc(r,1,x.project,3)}${sc(r,2,x.iban,4)}${sc(r,3,x.bankcode,4)}${sc(r,4,x.bankname,4)}${sc(r,5,x.idnum,4)}${nc(r,6,x.basic,5)}${nc(r,7,x.allow,5)}${nc(r,8,x.net,5)}</row>`);
      tot.basic+=Number(x.basic)||0; tot.allow+=Number(x.allow)||0; tot.net+=Number(x.net)||0; r++;
    });
    xr.push(`<row r="${r}">${sc(r,0,'الإجمالي',6)}${[1,2,3,4,5].map(i=>blank(r,i,6)).join('')}${nc(r,6,tot.basic,7)}${nc(r,7,tot.allow,7)}${nc(r,8,tot.net,7)}</row>`); merges.push(`A${r}:F${r}`);
    const cols=widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('');
    const sheet=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${xr.join('')}</sheetData><mergeCells count="${merges.length}">${merges.map(x=>`<mergeCell ref="${x}"/>`).join('')}</mergeCells><pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
    const bd='<border><left style="thin"><color rgb="FF6B7780"/></left><right style="thin"><color rgb="FF6B7780"/></right><top style="thin"><color rgb="FF6B7780"/></top><bottom style="thin"><color rgb="FF6B7780"/></bottom><diagonal/></border>';
    const xf=(num,font,fill,border,h,wrap)=>`<xf numFmtId="${num}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${h}" vertical="center"${wrap?' wrapText="1"':''}/></xf>`;
    const styles=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="3"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font><font><b/><sz val="14"/><name val="Arial"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9E2EC"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEEF3F4"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>${bd}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="8">${xf(0,0,0,0,'center')}${xf(0,2,0,0,'center')}${xf(0,1,2,1,'center',1)}${xf(0,0,0,1,'right')}${xf(49,0,0,1,'center')}${xf(4,0,0,1,'center')}${xf(0,1,3,1,'center')}${xf(4,1,3,1,'center')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    return {
      '[Content_Types].xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
      '_rels/.rels':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      'xl/workbook.xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets><sheet name="كشف البنك" sheetId="1" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
      'xl/styles.xml':styles,'xl/worksheets/sheet1.xml':sheet
    };
  }
  /* ===== ملف دفع الرواتب لمصرف الراجحي (ARB WPS Payroll Payments File) ===== */
  function rajhiSheetFiles(rows){
    const base=bankSheetFiles([],'');
    const esc=t=>String(t==null?'':t).replace(/[<>&"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]));
    const colName=n=>{ let s=''; n++; while(n>0){ const r=(n-1)%26; s=String.fromCharCode(65+r)+s; n=Math.floor((n-1)/26); } return s; };
    const H=[['Employee IBAN','أيبان الموظف'],['Employee Name','إسم الموظف'],['Employee Number','الرقم الوظيفي'],['ID Number','رقم الهوية'],['Total Salary','الراتب الإجمالي'],['Basic Salary','الراتب الأساسي'],['Housing Allowance','بدل السكن'],['Other Earnings','بدلات أخرى'],['Deductions','الخصومات'],['Employee Remarks','ملاحظات الموظف'],['Employee Job Title','الوظيفة'],['Project','المشروع']];
    const N=H.length, widths=[30,30,18,16,20,20,22,18,16,20,22,30];
    const sc=(r,c,t,st)=>`<c r="${colName(c)}${r}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${esc(t)}</t></is></c>`;
    const nc=(r,c,v,st)=>`<c r="${colName(c)}${r}" s="${st}"><v>${Number(v)||0}</v></c>`;
    const blank=(r,c,st)=>`<c r="${colName(c)}${r}" s="${st}"/>`;
    const xr=[];
    xr.push(`<row r="1" ht="64" customHeight="1">${sc(1,0,'ARB WPS Payroll Payments File\nملف دفع الرواتب لمصرف الراجحي',1)}${Array.from({length:N-1},(_,i)=>blank(1,i+1,1)).join('')}</row>`);
    xr.push(`<row r="2" ht="46" customHeight="1">${H.map((h,i)=>sc(2,i,h[0]+'\n'+h[1],2)).join('')}</row>`);
    let r=3;
    rows.forEach((x,i)=>{
      const no=String(x.empno||'').trim()||String(i+1);
      xr.push(`<row r="${r}" ht="18" customHeight="1">${sc(r,0,x.iban||'',3)}${sc(r,1,x.name||'',4)}${/^\d+$/.test(no)?nc(r,2,no,8):sc(r,2,no,8)}${sc(r,3,x.idnum||'',8)}${nc(r,4,x.total,6)}${nc(r,5,x.basic,5)}${nc(r,6,x.housing,5)}${nc(r,7,x.other,5)}${nc(r,8,x.ded,5)}${sc(r,9,x.remarks||'إيداع راتب',4)}${sc(r,10,x.job||'',4)}${sc(r,11,x.project||'',4)}</row>`);
      r++;
    });
    const cols=widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('');
    const sheet=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"><pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${xr.join('')}</sheetData><mergeCells count="1"><mergeCell ref="A1:${colName(N-1)}1"/></mergeCells><pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
    const bd='<border><left style="thin"><color rgb="FFBFBFBF"/></left><right style="thin"><color rgb="FFBFBFBF"/></right><top style="thin"><color rgb="FFBFBFBF"/></top><bottom style="thin"><color rgb="FFBFBFBF"/></bottom><diagonal/></border>';
    const xf=(num,font,fill,border,h,wrap)=>`<xf numFmtId="${num}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${h}" vertical="center"${wrap?' wrapText="1"':''}/></xf>`;
    const fill=c=>`<fill><patternFill patternType="solid"><fgColor rgb="${c}"/><bgColor indexed="64"/></patternFill></fill>`;
    const styles=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;SAR &quot;#,##0.00"/></numFmts><fonts count="3"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font><font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fill('FF0A3FCC')}${fill('FFDCE6F5')}${fill('FFD9D9D9')}</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>${bd}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="9">${xf(0,0,0,0,'general')}${xf(0,2,2,0,'center',1)}${xf(0,1,3,1,'left',1)}${xf(0,0,0,1,'left')}${xf(0,0,0,1,'right')}${xf(164,0,0,1,'right')}${xf(164,1,4,1,'right')}${xf(0,0,0,0,'center')}${xf(0,0,0,1,'right')}</cellXfs></styleSheet>`;
    return {...base,'xl/styles.xml':styles,'xl/worksheets/sheet1.xml':sheet};
  }
  async function bankDownloadRows(rows,fileName){
    { const bad=rows.filter(x=>x.stale); if(bad.length){ alert('لم يتم التنزيل — أعد ترحيل هؤلاء أولًا:\n'+[...new Set(bad.map(x=>`${x.guard||x.name}: ${x.stale}`))].join('\n')); return false; } }
    if(!window.JSZip){ showToast('مكتبة Excel غير محمّلة — تحقق من الاتصال بالإنترنت'); return false; }
    const files=rajhiSheetFiles(rows), zip=new JSZip();
    Object.keys(files).forEach(k=>zip.file(k,files[k]));
    const blob=await zip.generateAsync({type:'blob',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    ppDownloadBlob(blob,fileName); return true;
  }
  async function payrollBankExport(list,ym,opts){
    opts=opts||{};
    if(!pdrCanFinance()){ showToast('ترحيل الرواتب يحتاج صلاحية المالية'); return; }
    { const before=list.length; list=list.filter(e=>!payIsPaid(ym,e.id)); if(before!==list.length) showToast(`تم استبعاد ${before-list.length} موظف تم صرفهم`); if(!list.length) return; }
    const cols=monthCols(ym); let held=0, zero=0, noIban=0; const posted=[];
    list.forEach(e=>{
      const p=payrollStatementForCols(e,cols);
      if(p.held){ held++; return; }          // الراتب الموقوف (إيقاف الإدارة / تغيب) لا يُرحّل أبدًا — إلا بعد إلغاء الحالة
      if(!(p.net>0)){ zero++; return; }      // لا يُرحّل صافي صفر أو سالب
      if(!String(e.iban||'').replace(/\s+/g,'')) noIban++;
      const basic=Number(p.basic)||0, housing=Number(p.housing)||0;
      posted.push({id:e.id,parts:bankPartsFor(e,cols,p),name:e.fullname||'',total:p.net,basic,housing,other:r2((Number(p.totalEarned)||0)-basic-housing),ded:Number(p.deduction)||0});
    });
    if(!posted.length){ showToast(held?`لا يمكن ترحيل راتب ${held} موظف لأن عليه حالة موقوفة (إيقاف الإدارة / تغيب) — ألغِ الحالة من ملف الموظف أولًا`:'لا يوجد موظفون لهم صافي راتب لترحيلهم'); return; }
    // تسجيل الترحيل في النظام: يظهر هؤلاء فقط في صفحة «كشف البنك»
    const at=new Date().toISOString();
    if(!payrollRecords[ym]) payrollRecords[ym]={};
    posted.forEach(x=>{ payrollRecords[ym][x.id]={...payrollAdjustmentFor(ym,x.id),bank:{at,name:x.name,total:x.total,basic:x.basic,housing:x.housing,other:x.other,ded:x.ded,...(x.parts?{parts:x.parts}:{})}}; });
    persistCloud('');
    // الترحيل يسجّل الموظفين في «كشف البنك» فقط — لا ينزّل Excel تلقائيًا؛ التنزيل من زر «تنزيل Excel» في صفحة كشف البنك
    const notes=[]; if(held) notes.push(`${held} راتب موقوف لم يُرحّل`); if(zero) notes.push(`${zero} بصافي صفر لم يُرحّل`); if(noIban) notes.push(`${noIban} بدون آيبان`);
    showToast(`تم ترحيل ${posted.length} موظف — تجدهم في «كشف البنك» (التنزيل من زر Excel هناك)`+(notes.length?` — (${notes.join('، ')})`:''));
    try{ renderReports(); }catch(_){}
  }
  /* ===== صفحة كشف البنك: المرحَّلون فقط + فلاتر + إجمالي متغير ===== */
  const bankState={month:'',q:'',project:'',region:'',paid:'',batch:'',merge:false};   // paid: ''=الكل | 'paid'=تم الصرف | 'unpaid'=مرحّل ولم يُصرف
  const bankSel={mode:'',ids:new Set()};   // mode: ''|'pay'|'unpay'
  const bankNum=n=>'SAR '+(Number(n)||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
  function bankMonths(){ return Object.keys(payrollRecords||{}).filter(ym=>/^\d{4}-\d{2}$/.test(ym)&&Object.values(payrollRecords[ym]||{}).some(r=>r&&r.bank)).sort().reverse(); }
  function bankPartsFor(e,cols,p){
    const split=reliefSplit(e,cols,p); if(!split) return null;
    return split.map(x=>({project:x.project,total:x.p.net,basic:0,housing:0,other:x.p.totalEarned,ded:x.p.deduction}));
  }
  // المرحَّل سابقًا بدون تفصيل يُقسَّم من التغطيات بشرط أن يطابق مجموعه المبلغ المرحَّل
  function bankExpandRow(row,e,b,ym){
    let parts=b.parts;
    if(!parts && isReliefEmp(e)){ const cols=monthCols(ym); parts=bankPartsFor(e,cols,payrollStatementForCols(e,cols)); }
    if(!parts||!parts.length||Math.abs(parts.reduce((t,x)=>t+(Number(x.total)||0),0)-(Number(b.total)||0))>0.05) return [row];
    return parts.map(x=>({...row,...x,split:true,region:(projects.find(p=>sameProjectName(p?.name,x.project))?.region)||row.region}));
  }
  // المرحَّل الذي لم يُصرف: هل ما زال مطابقًا للمسير الحالي؟ (يرجع سبب الاختلاف أو '')
  function bankStaleReason(ym,id,b){
    if(!b||b.paidAt) return '';
    const e=employees.find(x=>String(x.id)===String(id)); if(!e) return 'الموظف غير موجود';
    const p=payrollStatementForCols(e,monthCols(ym));
    if(p.held) return 'راتبه موقوف حاليًا';
    if(Math.abs((Number(p.net)||0)-(Number(b.total)||0))>0.01) return `المسير الحالي ${r2(p.net)} والمرحَّل ${r2(b.total)}`;
    return '';
  }
  function bankPostedRows(ym){
    const m=(payrollRecords&&payrollRecords[ym])||{}, out=[];
    Object.keys(m).forEach(id=>{
      const b=m[id]&&m[id].bank; if(!b) return;
      const e=employees.find(x=>String(x.id)===String(id))||{};
      const guardName=e.fullname||b.name||'', dlg=!!(e.bankAccountType==='تفويض بنكي'||String(e.delegate_name||'').trim()), dName=String(e.delegate_name||'').trim(), dId=String(e.delegate_id||'').trim();
      out.push(...bankExpandRow({stale:bankStaleReason(ym,id,b),id,guard:guardName,delegated:dlg,name:(dlg&&dName)?dName:guardName,iban:String(e.iban||'').replace(/\s+/g,'').toUpperCase(),empno:e.empcode||'',idnum:(dlg&&dId)?dId:(e.idnum||''),dept:e.dept||'',job:e.jobtitle||'',project:e.project||'',region:e.region||'',total:b.total,basic:b.basic,housing:b.housing,other:b.other,ded:b.ded,at:b.at||'',paid:!!b.paidAt,paidAt:b.paidAt||'',returned:!!b.returned,retAt:(b.returned&&b.returned.at)||'',retReason:(b.returned&&b.returned.reason)||'',batch:b.batch||(b.paidAt?1:0),retCount:(b.log||[]).filter(l=>l&&l.t==='return').length,remarks:'إيداع راتب'},e,b,ym));
    });
    return out.sort((a,b)=>String(a.empno).localeCompare(String(b.empno),'ar',{numeric:true})||String(a.name).localeCompare(String(b.name),'ar'));
  }
  function bankPaidMatch(x){ const f=bankState.paid; return !f||(f==='paid'?(x.paid&&!x.returned):f==='unpaid'?!x.paid:f==='returned'?x.returned:f==='pending'?(!x.paid||x.returned):true); }
  function bankBatchMatch(x){ const f=bankState.batch; if(!f) return true; if(f==='__none') return !x.paid; return !!x.paid && String(x.batch||1)===f; }
  function bankBatchCell(x){ if(x.mergedN){ return x.batchAll?escapeHtml(x.batchAll):'—'; } return x.paid?escapeHtml(String(x.batch||1)):'—'; }
  function bankStatusHtml(x){
    if(x.partial&&!x.returned) return `<b class="bk-ret-tag" style="color:#b54708">جزئي</b><br><small>${x.partial}</small>`;
    if(x.stale) return `<b class="bk-ret-tag">⚠ أعد الترحيل</b><br><small>${escapeHtml(x.stale)}</small>`;
    const rc=x.retCount?`<br><small class="bk-ret-count">ارتد ${x.retCount} مرة</small>`:'';
    if(x.returned) return `<b class="bk-ret-tag">⚠ مرتد</b><br>${escapeHtml(fmtDMY(String(x.retAt).slice(0,10)))}${x.retReason?`<br><small>${escapeHtml(x.retReason)}</small>`:''}${rc}`;
    if(x.paid) return `<b class="bk-paid-tag">✓ تم الصرف</b> <small>(دفعة ${x.batch||1})</small><br>${escapeHtml(fmtDMY(String(x.paidAt).slice(0,10)))}${rc}`;
    return '—'+rc;
  }
  function bankActionsHtml(x){
    if(x.mergedN) return '<small class="bk-small">مجمّع</small>';
    const id=escapeAttr(x.id), unpay=`<button type="button" class="btn btn-sm" data-bank-unpay="${id}" title="يفتح التعديل على مسير الموظف من جديد">إلغاء الصرف</button>`;
    if(x.returned) return `<button type="button" class="btn btn-sm btn-primary" data-bank-repay="${id}" title="تسجيل إعادة صرف الراتب في دفعة جديدة">تم إعادة الصرف</button> ${unpay}`;
    if(x.paid) return `<button type="button" class="btn btn-sm" data-bank-return="${id}" title="البنك رفض/أرجع هذا الراتب">مرتد</button> ${unpay}`;
    return `<button type="button" class="btn btn-sm" data-bank-unpost="${id}" title="يرجع الموظف لقائمة غير المرحّلين">إلغاء الترحيل</button>`;
  }
  function bankFilteredRows(){
    const q=bankState.q.trim().toLowerCase();
    return bankPostedRows(bankState.month).filter(x=>(!bankState.project||x.project===bankState.project)&&(!bankState.region||x.region===bankState.region)&&bankPaidMatch(x)&&bankBatchMatch(x)&&(!q||[x.name,x.guard,x.iban,x.idnum,x.empno].some(v=>String(v||'').toLowerCase().includes(q))));
  }
  // تجميع الأسماء/الآيبانات: كل من يشترك في آيبان أو اسم المستفيد يُجمع في سطر واحد (المبالغ مجمّعة)
  function bankMergeRows(rows){
    const par=rows.map((_,i)=>i), find=i=>par[i]===i?i:(par[i]=find(par[i]));
    const un=(a,b)=>{ a=find(a); b=find(b); if(a!==b) par[b]=a; };
    const nk=v=>normalizeArabicSearch(String(v||'')).replace(/\s+/g,' ').trim();
    const byKey=new Map();
    rows.forEach((x,i)=>{
      [x.iban?'i:'+x.iban:'', nk(x.name)?'n:'+nk(x.name):''].filter(Boolean).forEach(k=>{
        if(byKey.has(k)) un(byKey.get(k),i); else byKey.set(k,i);
      });
    });
    const groups=new Map(); rows.forEach((x,i)=>{ const r=find(i); if(!groups.has(r)) groups.set(r,[]); groups.get(r).push(x); });
    const uniq=a=>[...new Set(a.filter(v=>String(v||'').trim()!==''))];
    return [...groups.values()].map(g=>{
      if(g.length===1) return g[0];
      const f=g[0], paidN=g.filter(x=>x.paid&&!x.returned).length, retN=g.filter(x=>x.returned).length;
      const sum=k=>r2(g.reduce((t,x)=>t+(Number(x[k])||0),0));
      const batches=uniq(g.filter(x=>x.paid).map(x=>String(x.batch||1))).sort((a,b)=>Number(a)-Number(b));
      return {...f, stale:uniq(g.map(x=>x.stale)).join('، '),
        id:uniq(g.map(x=>x.id)).join(','), ids:uniq(g.map(x=>x.id)), mergedN:g.length, delegated:false,
        guard:uniq(g.map(x=>x.guard)).join('، '), name:f.name, iban:uniq(g.map(x=>x.iban))[0]||'',
        empnoAll:uniq(g.map(x=>x.empno)).join('، '), idnum:uniq(g.map(x=>x.idnum))[0]||'',
        job:uniq(g.map(x=>x.job)).join('، '), project:uniq(g.map(x=>x.project)).join('، '), region:uniq(g.map(x=>x.region)).join('، '),
        total:sum('total'), basic:sum('basic'), housing:sum('housing'), other:sum('other'), ded:sum('ded'),
        paid:g.every(x=>x.paid), paidAt:g.map(x=>x.paidAt).filter(Boolean).sort().pop()||'', returned:retN>0,
        retAt:(g.find(x=>x.returned)||{}).retAt||'', retReason:(g.find(x=>x.returned)||{}).retReason||'',
        batch:batches[batches.length-1]||'', batchAll:batches.join('، '), retCount:g.reduce((t,x)=>t+(Number(x.retCount)||0),0),
        partial:(paidN>0&&paidN<g.length&&!retN)?`${paidN} من ${g.length} مصروف`:''
      };
    });
  }
  function bankDisplayRows(){ const raw=bankFilteredRows(); return bankState.merge?bankMergeRows(raw):raw; }
  function bankTotals(rows){ const t={total:0,basic:0,housing:0,other:0,ded:0}; rows.forEach(x=>{ Object.keys(t).forEach(k=>{ t[k]+=Number(x[k])||0; }); }); Object.keys(t).forEach(k=>{ t[k]=r2(t[k]); }); return t; }
  function bankSheetHtml(rows,forPrint){
    const t=bankTotals(rows), act=!forPrint&&pdrCanFinance(), selOn=act&&!!bankSel.mode;
    const heads=[['Employee IBAN','أيبان الموظف'],['Employee Name','إسم الموظف'],['Employee Number','الرقم الوظيفي'],['ID Number','رقم الهوية'],['Total Salary','الراتب الإجمالي'],['Basic Salary','الراتب الأساسي'],['Housing Allowance','بدل السكن'],['Other Earnings','بدلات أخرى'],['Deductions','الخصومات'],['Employee Remarks','ملاحظات الموظف'],['Employee Job Title','الوظيفة']];
    const body=rows.map((x,i)=>{ const paid=!!x.paid, elig=bankEligible(x); return `<tr${x.returned?' class="bk-returned"':paid?' class="bk-paid"':''}>${selOn?(elig?`<td class="no-print"><input type="checkbox" data-bank-sel="${escapeAttr(x.id)}" ${bankSel.ids.has(String(x.id))?'checked':''}></td>`:'<td class="no-print"></td>'):''}<td class="bk-ltr">${x.iban?escapeHtml(x.iban):'<span class="bk-warn">بدون آيبان</span>'}</td><td class="bk-name">${escapeHtml(x.name||'—')}${x.delegated&&x.guard&&x.guard!==x.name?`<br><small class="bk-small">تفويض عن: ${escapeHtml(x.guard)}</small>`:''}${x.mergedN?`<br><small class="bk-small">مجمّع من ${x.mergedN}: ${escapeHtml(x.guard)}</small>`:''}</td><td class="bk-num">${escapeHtml(x.empnoAll||x.empno||String(i+1))}</td><td class="bk-num">${escapeHtml(x.idnum||'')}</td><td class="bk-num bk-total">${bankNum(x.total)}</td><td class="bk-num">${bankNum(x.basic)}</td><td class="bk-num">${bankNum(x.housing)}</td><td class="bk-num">${bankNum(x.other)}</td><td class="bk-num">${bankNum(x.ded)}</td><td>${escapeHtml(x.remarks)}</td><td>${escapeHtml(x.job||'')}</td><td class="bk-small">${x.at?escapeHtml(fmtDMY(String(x.at).slice(0,10))):''}</td><td class="bk-small">${bankStatusHtml(x)}</td><td class="bk-num">${bankBatchCell(x)}</td><td>${escapeHtml(x.project||'—')}</td>${act?`<td class="no-print">${bankActionsHtml(x)}</td>`:''}</tr>`}).join('');
    return `<div class="bank-sheet"><div class="bank-banner"><b>ARB WPS Payroll Payments File</b><span>ملف دفع الرواتب لمصرف الراجحي</span></div>
      <div class="table-wrap"><table class="bank-table"><thead><tr>${selOn?'<th class="no-print"></th>':''}${heads.map(h=>`<th${h[0]==='Total Salary'?' class="bk-total-head"':''}><b>${h[0]}</b><span>${h[1]}</span></th>`).join('')}<th><b>Posted</b><span>تاريخ الترحيل</span></th><th><b>Payment</b><span>حالة الصرف</span></th><th><b>Batch</b><span>الدفعة</span></th><th><b>Project</b><span>المشروع</span></th>${act?'<th class="no-print"></th>':''}</tr></thead>
      <tbody>${body||`<tr><td colspan="${(act?16:15)+(selOn?1:0)}" class="empty-note">لا يوجد موظفون مرحّلون مطابقون للفلاتر.</td></tr>`}</tbody>
      <tfoot><tr class="bank-foot"><td colspan="${4+(selOn?1:0)}">الإجمالي — ${rows.length} ${bankState.merge?'سطر (مجمّع)':'موظف'}</td><td class="bk-num bk-total">${bankNum(t.total)}</td><td class="bk-num">${bankNum(t.basic)}</td><td class="bk-num">${bankNum(t.housing)}</td><td class="bk-num">${bankNum(t.other)}</td><td class="bk-num">${bankNum(t.ded)}</td><td colspan="${act?7:6}"></td></tr></tfoot></table></div></div>`;
  }
  function renderBankReport(){
    const out=document.getElementById('bankOutput'); if(!out) return;
    const msel=document.getElementById('bankMonth'), psel=document.getElementById('bankProject'), rsel=document.getElementById('bankRegion'), qin=document.getElementById('bankSearch');
    const months=bankMonths();
    if(!months.includes(bankState.month)) bankState.month=months[0]||'';
    msel.innerHTML=months.length?months.map(m=>`<option value="${escapeAttr(m)}">${escapeHtml(monthLabel(m))}</option>`).join(''):'<option value="">لا يوجد ترحيل</option>';
    msel.value=bankState.month;
    const all=bankPostedRows(bankState.month);
    const projs=[...new Set(all.map(x=>x.project).filter(Boolean))].sort(), regs=[...new Set(all.map(x=>x.region).filter(Boolean))].sort();
    if(!projs.includes(bankState.project)) bankState.project=''; if(!regs.includes(bankState.region)) bankState.region='';
    psel.innerHTML='<option value="">كل المشاريع</option>'+projs.map(x=>`<option value="${escapeAttr(x)}">${escapeHtml(x)}</option>`).join(''); psel.value=bankState.project;
    rsel.innerHTML='<option value="">كل المناطق</option>'+regs.map(x=>`<option value="${escapeAttr(x)}">${escapeHtml(x)}</option>`).join(''); rsel.value=bankState.region;
    if(qin&&qin.value!==bankState.q) qin.value=bankState.q;
    { const ps=document.getElementById('bankPaidFilter'); if(ps&&ps.value!==bankState.paid) ps.value=bankState.paid; }
    { const bs=document.getElementById('bankBatchFilter');
      if(bs){
        const bm=new Map(); all.forEach(x=>{ if(x.paid){ const k=String(x.batch||1); const o=bm.get(k)||{n:0,at:'',ids:new Set()}; o.ids.add(x.id); o.n=o.ids.size; if(!o.at||String(x.paidAt)<o.at) o.at=String(x.paidAt||''); bm.set(k,o); } });
        const ks=[...bm.keys()].sort((a,b)=>Number(a)-Number(b));
        if(bankState.batch&&bankState.batch!=='__none'&&!bm.has(bankState.batch)) bankState.batch='';
        bs.innerHTML='<option value="">كل الدفعات</option>'+ks.map(k=>`<option value="${escapeAttr(k)}">دفعة ${escapeHtml(k)}${bm.get(k).at?' — '+escapeHtml(fmtDMY(bm.get(k).at.slice(0,10))):''} (${bm.get(k).n})</option>`).join('')+'<option value="__none">غير مصروف (بدون دفعة)</option>';
        bs.value=bankState.batch;
      }
      const mb=document.getElementById('bankMergeBtn');
      if(mb){ mb.textContent='تجميع المتشابه: '+(bankState.merge?'مفعّل':'معطّل'); mb.classList.toggle('btn-primary',bankState.merge); }
    }
    const rawRows=bankFilteredRows(), t=bankTotals(rawRows), rows=bankState.merge?bankMergeRows(rawRows):rawRows;
    { const vis=new Set(rawRows.map(x=>String(x.id))); [...bankSel.ids].forEach(id=>{ if(!vis.has(id)) bankSel.ids.delete(id); }); }
    const bSum=a=>r2(a.reduce((q,x)=>q+(Number(x.total)||0),0)), bOk=rawRows.filter(x=>x.paid&&!x.returned), bRt=rawRows.filter(x=>x.returned), bUn=rawRows.filter(x=>!x.paid);
    const nEmp=a=>new Set(a.map(x=>x.id)).size;
    const cnt=document.getElementById('bankCount'); if(cnt) cnt.textContent=bankState.merge?`${rows.length} سطر مجمّع (${nEmp(rawRows)} موظف من ${nEmp(all)})`:`${nEmp(rows)} من ${nEmp(all)} موظف`;
    if(!months.length){ { const st=document.getElementById('bankStats'); if(st) st.innerHTML=''; } out.innerHTML='<div class="empty-note">لا توجد رواتب مرحّلة بعد. من «تقارير الرواتب» اضغط «ترحيل الرواتب كلها» أو «ترحيل موظفين معينين» وستظهر هنا.</div>'; return; }
    const card=(label,val,cls='',sub='')=>`<div class="pay-stat ${cls}"><small title="${label}">${label}</small><b>${val}</b>${sub?`<em>${sub}</em>`:''}</div>`;
    const stats=document.getElementById('bankStats');
    if(stats) stats.innerHTML=card('عدد الموظفين',nEmp(rawRows),'',bankState.merge?`${rows.length} سطر مجمّع`:`من ${nEmp(all)}`)+card('إجمالي الرواتب',bankNum(t.total),'main')+card('الأساسي',bankNum(t.basic))+card('بدل السكن',bankNum(t.housing))+card('بدلات أخرى',bankNum(t.other))+card('الخصومات',bankNum(t.ded),'ded')+card('✔ مصروف فعلًا',bankNum(bSum(bOk)),'paid',`${nEmp(bOk)} موظف`)+card('⚠ مرتد',bankNum(bSum(bRt)),bRt.length?'ret':'',`${nEmp(bRt)} موظف`)+card('⏳ لم يُصرف',bankNum(bSum(bUn)),'unpaid',`${nEmp(bUn)} موظف`);
    out.innerHTML=bankSheetHtml(rows,false);
    bankPinApply();
    bankSelRefresh();
  }
  /* ===== الصرف على دفعات + الارتداد (المرتد يبقى مسيره مقفولًا حتى إعادة الصرف أو إلغاء الصرف) ===== */
  function bankEligible(x){ const m=bankSel.mode; return m==='pay'?(!x.paid||x.returned):m==='unpay'?!!x.paid:m==='return'?(!!x.paid&&!x.returned):m==='export'; }
  const BANK_SEL_TEXT={pay:'اختر الموظفين لتسجيل «تم الصرف» (يشمل إعادة صرف المرتدين)',unpay:'اختر الموظفين لإلغاء الصرف',return:'اختر الموظفين الذين ارتد راتبهم من البنك',export:'اختر الموظفين لتنزيل ملف Excel لهم فقط'};
  function bankSelRefresh(){
    const bar=document.getElementById('bankSelBar'); if(!bar) return;
    bar.style.display=bankSel.mode?'':'none';
    const tx=document.getElementById('bankSelText'); if(tx) tx.textContent=BANK_SEL_TEXT[bankSel.mode]||'';
    const n=document.getElementById('bankSelCount'); if(n) n.textContent=String(bankSel.ids.size);
  }
  function bankLog(b,t,extra){ (b.log=b.log||[]).push({t,at:new Date().toISOString(),...(extra||{})}); }
  function bankNextBatch(ym){
    let mx=0; Object.values((payrollRecords&&payrollRecords[ym])||{}).forEach(r=>{ const b=r&&r.bank; if(!b) return; if(b.paidAt) mx=Math.max(mx,Number(b.batch)||1); (b.log||[]).forEach(l=>{ mx=Math.max(mx,Number(l&&l.batch)||0); }); });
    return mx+1;
  }
  function bankSetPaid(ids,paid){
    if(!pdrCanFinance()){ showToast('الصرف يحتاج صلاحية المالية'); return 0; }
    const ym=bankState.month, m=(payrollRecords&&payrollRecords[ym])||{}; let n=0; const at=new Date().toISOString(), batch=paid?bankNextBatch(ym):0;
    const skipped=paid?[...new Set(ids)].filter(id=>m[id]&&bankStaleReason(ym,id,m[id].bank)):[];
    if(skipped.length){ alert(`لم يُسجَّل صرف ${skipped.length} موظف لأن المبلغ المرحَّل لم يعد مطابقًا للمسير:\n`+skipped.map(id=>`${m[id].bank.name}: ${bankStaleReason(ym,id,m[id].bank)}`).join('\n')+'\nأعد ترحيلهم من تقارير الرواتب.'); ids=ids.filter(id=>!skipped.includes(id)); }
    ids.forEach(id=>{
      const rec=m[id]; if(!rec||!rec.bank) return;
      if(paid){
        if(rec.bank.paidAt&&!rec.bank.returned) return;
        if(!rec.bank.paidAt){
          // نثبّت أرقام المسير قبل أول صرف حتى لا تتغير بعده
          try{ const e=employees.find(x=>String(x.id)===String(id)), cols=monthCols(ym);
            if(e&&!rec.snap){ const a=payrollAdjustmentFor(ym,id), st=payrollComputeStatement(e,cols); payStoreSnap(ym,id,st,payInputsFingerprint(e,cols,a)); }
          }catch(err){ console.error(err); }
        }
        delete rec.bank.returned; rec.bank.paidAt=at; rec.bank.batch=batch; bankLog(rec.bank,'pay',{batch}); n++;
      } else { if(rec.bank.paidAt){ delete rec.bank.paidAt; delete rec.bank.returned; delete rec.bank.batch; bankLog(rec.bank,'unpay'); n++; } }
    });
    if(n) persistCloud(paid?`تم تسجيل صرف ${n} موظف (دفعة ${batch})`:`تم إلغاء صرف ${n} موظف`);
    return n;
  }
  function bankSetReturned(ids,reason){
    if(!pdrCanFinance()){ showToast('تسجيل الارتداد يحتاج صلاحية المالية'); return 0; }
    const ym=bankState.month, m=(payrollRecords&&payrollRecords[ym])||{}; let n=0; const at=new Date().toISOString();
    ids.forEach(id=>{
      const rec=m[id]; if(!rec||!rec.bank||!rec.bank.paidAt||rec.bank.returned) return;
      rec.bank.returned={at,reason:String(reason||'').trim()}; bankLog(rec.bank,'return',{reason:String(reason||'').trim(),batch:rec.bank.batch||1}); n++;
    });
    if(n) persistCloud(`تم تسجيل ارتداد ${n} موظف`);
    return n;
  }
  function bankAskReason(){ const r=prompt('سبب الارتداد (مثال: ايبان غير صحيح / حساب مقفول / الاسم لا يطابق الحساب):',''); return r===null?null:r; }
  function bankPayAll(paid){
    const rows=bankFilteredRows().filter(x=>paid?!x.paid:x.paid);
    if(!rows.length){ showToast(paid?'لا يوجد موظفون غير مصروفين ضمن المعروض (المرتدون من «تم صرف موظفين معينين»)':'لا يوجد موظفون مصروفون ضمن المعروض'); return; }
    const msg=paid?`تأكيد «تم الصرف» لـ ${rows.length} موظف عن ${monthLabel(bankState.month)} (دفعة رقم ${bankNextBatch(bankState.month)})؟\nبعد الصرف لا يمكن تعديل مسير هؤلاء (حضور/جزاءات/مكافآت/خصومات/إعادة احتساب) إلا بعد «إلغاء الصرف» من هنا.`:`إلغاء صرف ${rows.length} موظف عن ${monthLabel(bankState.month)}؟\nسيصبح مسيرهم قابلًا للتعديل من جديد.`;
    if(!confirm(msg)) return;
    const n=bankSetPaid(rows.map(x=>x.id),paid); showToast(paid?`تم تسجيل صرف ${n} موظف`:`تم إلغاء صرف ${n} موظف`); renderBankReport();
  }
  function bankStartSel(mode){
    if(!pdrCanFinance()){ showToast('هذه العملية تحتاج صلاحية المالية'); return; }
    if(bankState.merge){ showToast('أوقف «تجميع الأسماء/الآيبانات» أولًا لاختيار موظفين بعينهم'); return; }
    bankSel.mode=(bankSel.mode===mode)?'':mode; bankSel.ids.clear(); renderBankReport();
  }
  document.getElementById('bankPayAllBtn')?.addEventListener('click',()=>bankPayAll(true));
  document.getElementById('bankUnpayAllBtn')?.addEventListener('click',()=>bankPayAll(false));
  document.getElementById('bankPaySelBtn')?.addEventListener('click',()=>bankStartSel('pay'));
  document.getElementById('bankUnpaySelBtn')?.addEventListener('click',()=>bankStartSel('unpay'));
  document.getElementById('bankReturnSelBtn')?.addEventListener('click',()=>bankStartSel('return'));
  document.getElementById('bankExportSelBtn')?.addEventListener('click',()=>bankStartSel('export'));
  document.getElementById('bankSelCancelBtn')?.addEventListener('click',()=>{ bankSel.mode=''; bankSel.ids.clear(); renderBankReport(); });
  document.getElementById('bankSelAllBtn')?.addEventListener('click',()=>{
    const rows=bankFilteredRows().filter(bankEligible);
    const all=rows.length&&rows.every(x=>bankSel.ids.has(String(x.id))); bankSel.ids.clear(); if(!all) rows.forEach(x=>bankSel.ids.add(String(x.id))); renderBankReport();
  });
  document.getElementById('bankSelConfirmBtn')?.addEventListener('click',async()=>{
    if(!bankSel.ids.size){ showToast('حدّد موظفًا واحدًا على الأقل'); return; }
    const mode=bankSel.mode, ids=[...bankSel.ids];
    if(mode==='export'){
      const rows=bankFilteredRows().filter(x=>bankSel.ids.has(String(x.id)));
      if(!rows.length){ showToast('لا توجد بيانات لتنزيلها'); return; }
      await bankDownloadRows(rows,`ملف_دفع_الرواتب_الراجحي_${monthLabel(bankState.month).replace(/\s+/g,'_')}_محدد.xlsx`);
      showToast(`تم تنزيل ${rows.length} موظف`); bankSel.mode=''; bankSel.ids.clear(); renderBankReport(); return;
    }
    if(mode==='return'){
      const reason=bankAskReason(); if(reason===null) return;
      const n=bankSetReturned(ids,reason); bankSel.mode=''; bankSel.ids.clear(); showToast(`تم تسجيل ارتداد ${n} موظف — مسيرهم يبقى مقفولًا حتى إعادة الصرف`); renderBankReport(); return;
    }
    const paid=mode==='pay';
    const msg=paid?`تأكيد «تم الصرف» لـ ${ids.length} موظف (دفعة رقم ${bankNextBatch(bankState.month)})؟ بعد الصرف لا يمكن تعديل مسيرهم إلا بعد «إلغاء الصرف».`:`إلغاء صرف ${ids.length} موظف؟ سيصبح مسيرهم قابلًا للتعديل من جديد.`;
    if(!confirm(msg)) return;
    const n=bankSetPaid(ids,paid); bankSel.mode=''; bankSel.ids.clear(); showToast(paid?`تم تسجيل صرف ${n} موظف`:`تم إلغاء صرف ${n} موظف`); renderBankReport();
  });
  document.getElementById('bankOutput')?.addEventListener('click',e=>{
    const rt=e.target.closest('[data-bank-return]'), rp=e.target.closest('[data-bank-repay]'); if(!rt&&!rp) return;
    if(!pdrCanFinance()){ showToast('هذه العملية تحتاج صلاحية المالية'); return; }
    const id=rt?rt.dataset.bankReturn:rp.dataset.bankRepay, rec=payrollRecords[bankState.month]&&payrollRecords[bankState.month][id]; if(!rec||!rec.bank) return;
    const nm=rec.bank.name||'الموظف';
    if(rt){ const reason=bankAskReason(); if(reason===null) return; bankSetReturned([id],reason); showToast(`تم تسجيل ارتداد راتب ${nm}`); }
    else { if(!confirm(`تأكيد إعادة صرف راتب ${nm} عن ${monthLabel(bankState.month)} في دفعة رقم ${bankNextBatch(bankState.month)}؟`)) return; bankSetPaid([id],true); showToast(`تم تسجيل إعادة صرف ${nm}`); }
    renderBankReport();
  });
  document.getElementById('bankOutput')?.addEventListener('change',e=>{
    const c=e.target.closest('[data-bank-sel]'); if(!c) return;
    c.checked?bankSel.ids.add(c.dataset.bankSel):bankSel.ids.delete(c.dataset.bankSel); bankSelRefresh();
  });
  document.getElementById('bankOutput')?.addEventListener('click',e=>{
    const b=e.target.closest('[data-bank-unpay]'); if(!b) return;
    if(!pdrCanFinance()){ showToast('إلغاء الصرف يحتاج صلاحية المالية'); return; }
    const id=b.dataset.bankUnpay, rec=payrollRecords[bankState.month]&&payrollRecords[bankState.month][id]; if(!rec||!rec.bank) return;
    if(!confirm(`إلغاء صرف ${rec.bank.name||'الموظف'} عن ${monthLabel(bankState.month)}؟ سيصبح مسيره قابلًا للتعديل من جديد.`)) return;
    bankSetPaid([id],false); showToast('تم إلغاء الصرف'); renderBankReport();
  });
  document.getElementById('bankMonth')?.addEventListener('change',e=>{ bankState.month=e.target.value; bankSel.ids.clear(); renderBankReport(); });
  document.getElementById('bankProject')?.addEventListener('change',e=>{ bankState.project=e.target.value; renderBankReport(); });
  document.getElementById('bankRegion')?.addEventListener('change',e=>{ bankState.region=e.target.value; renderBankReport(); });
  document.getElementById('bankPaidFilter')?.addEventListener('change',e=>{ bankState.paid=e.target.value; renderBankReport(); });
  document.getElementById('bankBatchFilter')?.addEventListener('change',e=>{ bankState.batch=e.target.value; renderBankReport(); });
  document.getElementById('bankMergeBtn')?.addEventListener('click',()=>{ bankState.merge=!bankState.merge; if(bankState.merge){ bankSel.mode=''; bankSel.ids.clear(); } renderBankReport(); });
  document.getElementById('bankSearch')?.addEventListener('input',e=>{ bankState.q=e.target.value; const pos=e.target.selectionStart; renderBankReport(); const el=document.getElementById('bankSearch'); if(el){ el.focus(); try{el.setSelectionRange(pos,pos);}catch(_){} } });
  document.getElementById('bankDownloadBtn')?.addEventListener('click',async()=>{
    if(!pdrCanFinance()){ showToast('تنزيل كشف البنك يحتاج صلاحية المالية'); return; }
    const rows=bankDisplayRows(); if(!rows.length){ showToast('لا توجد بيانات لتنزيلها'); return; }
    const filtered=bankState.project||bankState.region||bankState.paid||bankState.batch||bankState.merge||bankState.q.trim();
    await bankDownloadRows(rows,`ملف_دفع_الرواتب_الراجحي_${monthLabel(bankState.month).replace(/\s+/g,'_')}${filtered?'_مفلتر':''}.xlsx`);
    showToast(`تم تنزيل ${rows.length} موظف`);
  });
  document.getElementById('bankPrintBtn')?.addEventListener('click',()=>{
    const rows=bankDisplayRows(); if(!rows.length){ showToast('لا توجد بيانات للطباعة'); return; }
    if(rows.some(x=>x.stale)){ alert('لا يمكن الطباعة: يوجد موظفون يلزم إعادة ترحيلهم (مُعلَّمون ⚠ في الكشف).'); return; }
    const w=window.open('','_blank'); if(!w){ showToast('اسمح بالنوافذ المنبثقة للطباعة'); return; }
    w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>كشف البنك — ${escapeHtml(monthLabel(bankState.month))}</title><style>body{font-family:Arial,Tahoma,sans-serif;margin:14px;color:#111}.bank-banner{background:#0a3fcc;color:#fff;text-align:center;padding:12px;font-size:16px}.bank-banner b,.bank-banner span{display:block}table{width:100%;border-collapse:collapse;font-size:11px;margin-top:0}th,td{border:1px solid #bbb;padding:5px 6px;text-align:center}th{background:#dce6f5}th b,th span{display:block}.bk-total{background:#e6e6e6;font-weight:700}.bank-foot td{font-weight:700;background:#f2f4f8}.no-print{display:none}@page{size:A4 landscape;margin:8mm}</style></head><body>${bankSheetHtml(rows,true)}</body></html>`);
    w.document.close(); w.focus(); setTimeout(()=>{ try{w.print();}catch(_){} },300);
  });
  // PDF مباشر: صفحات A4 بالعرض، 22 موظفًا في الصفحة، والإجمالي في آخر صفحة
  document.getElementById('bankPdfBtn')?.addEventListener('click',async()=>{
    if(!pdrCanFinance()){ showToast('تنزيل كشف البنك يحتاج صلاحية المالية'); return; }
    const rows=bankDisplayRows(); if(!rows.length){ showToast('لا توجد بيانات لتنزيلها'); return; }
    if(bankDisplayRows().some(x=>x.stale)){ alert('لا يمكن التنزيل: يوجد موظفون يلزم إعادة ترحيلهم (مُعلَّمون ⚠ في الكشف).'); return; }
    if(!window.html2canvas||!(window.jspdf&&window.jspdf.jsPDF)){ showToast('مكتبة PDF غير محمّلة — تحقق من الاتصال بالإنترنت'); return; }
    const month=monthLabel(bankState.month), btn=document.getElementById('bankPdfBtn');
    const host=document.createElement('div'); host.id='bankPdfHost'; host.dir='rtl';
    document.body.appendChild(host); btn.disabled=true; showToast('جارٍ تجهيز ملف PDF…');
    try{
      const full=document.createElement('div'); full.innerHTML=bankSheetHtml(rows,true);
      const pdf=new window.jspdf.jsPDF({orientation:'landscape',unit:'mm',format:'a4'}), per=22, pages=Math.ceil(rows.length/per);
      for(let p=0;p<pages;p++){
        const page=full.cloneNode(true);
        page.querySelectorAll('tbody tr').forEach((tr,i)=>{ if(i<p*per||i>=(p+1)*per) tr.remove(); });
        if(p<pages-1) page.querySelector('tfoot')?.remove();
        host.innerHTML=page.innerHTML;
        const canvas=await html2canvas(host,{scale:2,backgroundColor:'#ffffff'});
        let w=281, ht=canvas.height*w/canvas.width; if(ht>194){ w=w*194/ht; ht=194; }
        if(p) pdf.addPage();
        pdf.addImage(canvas.toDataURL('image/jpeg',0.92),'JPEG',(297-w)/2,8,w,ht);
      }
      pdf.save(`كشف_البنك_${month.replace(/\s+/g,'_')}.pdf`);
    }catch(err){ console.error(err); showToast('تعذر إنشاء PDF'); }
    finally{ host.remove(); btn.disabled=false; }
  });
  document.getElementById('bankOutput')?.addEventListener('click',e=>{
    const b=e.target.closest('[data-bank-unpost]'); if(!b) return;
    if(!pdrCanFinance()){ showToast('إلغاء الترحيل يحتاج صلاحية المالية'); return; }
    const id=b.dataset.bankUnpost, rec=payrollRecords[bankState.month]&&payrollRecords[bankState.month][id]; if(!rec||!rec.bank) return;
    if(rec.bank.paidAt){ showToast('تم الصرف — اضغط «إلغاء الصرف» أولًا'); return; }
    const nm=rec.bank.name||'الموظف';
    if(!confirm(`إلغاء ترحيل ${nm} من كشف البنك لشهر ${monthLabel(bankState.month)}؟`)) return;
    delete rec.bank; persistCloud(`تم إلغاء ترحيل ${nm}`); renderBankReport();
  });
  // قائمة «ترحيل الرواتب»: تُغلق بعد اختيار أمر أو بالضغط خارجها أو بزر Esc
  document.addEventListener('click',ev=>{ document.querySelectorAll('#view-reports .pay-menu[open]').forEach(m=>{ if(!m.contains(ev.target)||ev.target.closest('.pay-menu-item')) m.open=false; }); });
  document.addEventListener('keydown',ev=>{ if(ev.key==='Escape') document.querySelectorAll('#view-reports .pay-menu[open]').forEach(m=>{ m.open=false; }); });
  document.getElementById('payrollBankAllBtn')?.addEventListener('click',()=>{
    const ym=document.getElementById('payrollMonth')?.value; if(!ym){ showToast('لا يوجد شهر مسير متاح'); return; }
    const list=payrollFilteredList(ym); if(!list.length){ showToast('لا يوجد موظفون مطابقون للترحيل'); return; }
    payrollBankExport(list,ym,{skipHeld:true});
  });
  document.getElementById('payrollBankSelBtn')?.addEventListener('click',()=>{ paySelMode=!paySelMode; if(!paySelMode) paySelected.clear(); document.querySelectorAll('#reportTableBody [data-pay-sel]').forEach(b=>{ b.checked=paySelected.has(b.dataset.paySel); }); paySelRefresh(); });
  document.getElementById('payrollUnpostAllBtn')?.addEventListener('click',()=>{
    const ym=document.getElementById('payrollMonth')?.value; if(!ym){ showToast('لا يوجد شهر مسير متاح'); return; }
    payrollUnpost(payrollFilteredList(ym),ym,'(كل المعروضين)');
  });
  document.getElementById('payrollUnpostSelBtn')?.addEventListener('click',()=>{ document.getElementById('payrollBankSelBtn')?.click(); });
  document.getElementById('paySelUnpostBtn')?.addEventListener('click',()=>{
    const ym=document.getElementById('payrollMonth')?.value; if(!ym){ showToast('لا يوجد شهر مسير متاح'); return; }
    const list=payrollFilteredList(ym).filter(e=>paySelected.has(String(e.id)));
    if(!list.length){ showToast('حدّد موظفًا واحدًا على الأقل من الخانات بجانب الأسماء'); return; }
    payrollUnpost(list,ym,'محددين');
  });
  document.getElementById('paySelCancelBtn')?.addEventListener('click',()=>{ paySelMode=false; paySelected.clear(); document.querySelectorAll('#reportTableBody [data-pay-sel]').forEach(b=>{ b.checked=false; }); paySelRefresh(); });
  document.getElementById('paySelAll')?.addEventListener('change',ev=>{ document.querySelectorAll('#reportTableBody [data-pay-sel]').forEach(b=>{ b.checked=ev.target.checked; ev.target.checked?paySelected.add(b.dataset.paySel):paySelected.delete(b.dataset.paySel); }); paySelRefresh(); });
  document.getElementById('paySelExportBtn')?.addEventListener('click',()=>{
    const ym=document.getElementById('payrollMonth')?.value; if(!ym){ showToast('لا يوجد شهر مسير متاح'); return; }
    const list=payrollFilteredList(ym).filter(e=>paySelected.has(String(e.id)));
    if(!list.length){ showToast('حدّد موظفًا واحدًا على الأقل من الخانات بجانب الأسماء'); return; }
    payrollBankExport(list,ym,{selected:true});
  });
  /* ===== شاشة ترقيات الموظفين والمشاريع ===== */
  function promoEligible(e){ try{ return employeeContractStatus(e)==='ساري' && employeeCommencementStatus(e)==='مباشر'; }catch(_){ return false; } }
  function promoDiffPill(d){ d=Math.round((Number(d)||0)*100)/100; if(!d) return '<span class="pdr-pill pdr-ok">بدون تغيير</span>'; return d>0?`<span class="pdr-pill pdr-up">زيادة ${fmt(Math.abs(d))}</span>`:`<span class="pdr-pill pdr-down">نقص ${fmt(Math.abs(d))}</span>`; }
  function promoSalaryNums(e){ return {basic:Number(e.basicsalary)||0,housing:Number(e.housing)||0,transport:Number(e.transport)||0,otherallow:Number(e.otherallow)||0}; }
  function promoUpdateTotal(){
    const g=id=>Number(document.getElementById(id)?.value)||0, t=document.getElementById('promoTotalShow');
    if(t) t.value=fmt(r2(g('promoBasic')+g('promoHousing')+g('promoTransport')+g('promoOther')));
  }
  function promoFillFromEmp(empId){
    const e=employees.find(x=>String(x.id)===String(empId)), s=e?promoSalaryNums(e):{basic:'',housing:'',transport:'',otherallow:''};
    document.getElementById('promoBasic').value=s.basic; document.getElementById('promoHousing').value=s.housing;
    document.getElementById('promoTransport').value=s.transport; document.getElementById('promoOther').value=s.otherallow;
    promoUpdateTotal();
  }
  function renderEmployeePromotions(){
    const empBody=document.getElementById('promoEmpBody'), body=document.getElementById('promoBody'), sel=document.getElementById('promoEmp'); if(!empBody||!body||!sel) return;
    const fin=pdrCanFinance(), note=document.getElementById('promoNote'); if(note) note.style.display=fin?'none':'';
    const q=String(document.getElementById('promoSearch')?.value||'').trim().toLowerCase();
    const all=employees.filter(promoEligible).slice().sort((a,b)=>String(a.project||'').localeCompare(String(b.project||''),'ar')||String(a.fullname||'').localeCompare(String(b.fullname||''),'ar'));
    const list=q?all.filter(e=>[e.empcode,e.fullname,e.project].some(v=>String(v||'').toLowerCase().includes(q))):all;
    const old=sel.value;
    sel.innerHTML='<option value="">اختر الموظف</option>'+all.map(e=>`<option value="${escapeAttr(e.id)}">${escapeHtml(e.fullname||'—')}${e.empcode?' — '+escapeHtml(e.empcode):''}${e.project?' — '+escapeHtml(e.project):''}</option>`).join('');
    if(all.some(e=>String(e.id)===old)) sel.value=old;
    empBody.innerHTML=list.map((e,i)=>{ const h=empSalaryHist(e), last=h.length>=2?h[h.length-1]:null;
      return `<tr><td class="mono">${i+1}</td><td class="mono">${escapeHtml(e.empcode||'')}</td><td><b>${escapeHtml(e.fullname||'—')}</b></td><td>${escapeHtml(e.project||'—')}</td><td class="mono">${fmt(empSalaryTotal(promoSalaryNums(e)&&{basic:e.basicsalary,housing:e.housing,transport:e.transport,otherallow:e.otherallow}))}</td><td class="mono">${last?escapeHtml(fmtDMY(last.from)):'—'}</td><td>${fin?`<button type="button" class="btn btn-sm" data-promo-pick="${escapeAttr(e.id)}">تعديل الراتب</button>`:''}</td></tr>`; }).join('')
      ||'<tr><td colspan="7" class="empty-note">لا يوجد موظفون لديهم عقد ومباشرة حالياً.</td></tr>';
    const rows=[];
    employees.forEach(e=>{ const h=empSalaryHist(e); for(let i=1;i<h.length;i++) rows.push({e,prev:h[i-1],cur:h[i]}); });
    rows.sort((a,b)=>String(b.cur.from||'').localeCompare(String(a.cur.from||'')));
    body.innerHTML=rows.map((r,i)=>{ const p=empSalaryTotal(r.prev), c=empSalaryTotal(r.cur);
      return `<tr><td class="mono">${i+1}</td><td><b>${escapeHtml(r.e.fullname||'—')}</b><small class="pay-code">${escapeHtml(r.e.empcode||'')}</small></td><td>${escapeHtml(r.e.project||'—')}</td><td class="mono">${fmt(p)}</td><td class="mono" style="font-weight:700">${fmt(c)}</td><td>${promoDiffPill(c-p)}</td><td class="mono">${escapeHtml(fmtDMY(r.cur.from))}</td><td>${escapeHtml(r.cur.note||'')}</td><td>${fin?`<button type="button" class="btn btn-sm" data-promo-del="${escapeAttr(r.e.id)}" data-promo-from="${escapeAttr(r.cur.from)}">حذف</button>`:''}</td></tr>`; }).join('')
      ||'<tr><td colspan="9" class="empty-note">لا توجد تعديلات رواتب مسجلة حالياً.</td></tr>';
  }
  function promoApplyLatest(e,h){
    const last=h[h.length-1]; e.basicsalary=last.basic; e.housing=last.housing; e.transport=last.transport; e.otherallow=last.otherallow;
    e.lastwage=empSalaryTotal(last);
  }
  function empPromoAdd(empId,sal,from,note){
    if(!pdrCanFinance()) return 'تسجيل الترقيات يحتاج صلاحية المالية';
    const e=employees.find(x=>String(x.id)===String(empId)); if(!e) return 'اختر الموظف';
    if(!promoEligible(e)) return 'هذا الموظف ليس لديه عقد ومباشرة';
    if(!(sal.basic>0)) return 'اكتب الراتب الأساسي الجديد';
    if(!/^\d{4}-\d{2}-\d{2}$/.test(String(from||''))) return 'اختر تاريخ بداية الراتب الجديد';
    let h=empSalaryHist(e);
    if(!h.length) h=[{from:'',...promoSalaryNums(e),at:''}];   // الراتب الأصلي قبل أول تعديل
    if(h.some(x=>String(x.from||'')===from)) return 'يوجد راتب مسجل لهذا الموظف بنفس التاريخ';
    h=[...h,{from,basic:sal.basic,housing:sal.housing,transport:sal.transport,otherallow:sal.otherallow,at:new Date().toISOString(),note:String(note||'').trim()}].sort((a,b)=>String(a.from||'').localeCompare(String(b.from||'')));
    e.salaryHistory=h; promoApplyLatest(e,h);
    payDropSnaps(e.id,from.slice(0,7));
    persistCloud(`تم تسجيل الراتب الجديد للموظف ${e.fullname||''} من ${fmtDMY(from)}`);
    try{ renderReports(); }catch(_){}
    try{ renderEmployeeTable(); }catch(_){}
    return '';
  }
  /* ---- المشاريع: عدد الأفراد من تاريخ (capacityHistory) ---- */
  function projCapHist(p,k){ return (Array.isArray(p?.capacityHistory)?p.capacityHistory:[]).filter(x=>x&&x.role===k).slice().sort((a,b)=>String(a.from||'').localeCompare(String(b.from||''))); }
  function projQtyAt(p,k,iso){ const h=projCapHist(p,k); if(h.length<2) return null; let pick=null; h.forEach(x=>{ if(!x.from||x.from<=iso) pick=x; }); return Number((pick||h[0]).qty)||0; }
  function projQtyFactor(p,k,cols){
    const h=projCapHist(p,k); if(h.length<2||!cols||!cols.length) return {factor:1,avg:null};
    const base=Number(h[0].qty)||0; let sum=0; cols.forEach(c=>{ sum+=projQtyAt(p,k,c.iso); });
    const avg=sum/cols.length; return {factor:base>0?avg/base:1,avg:Math.round(avg*100)/100};
  }
  function renderProjectPromotions(){
    const ps=document.getElementById('promoProj'), rs=document.getElementById('promoRole'), body=document.getElementById('promoProjBody'); if(!ps||!rs||!body) return;
    const fin=pdrCanFinance(), oldP=ps.value, oldR=rs.value;
    ps.innerHTML='<option value="">اختر المشروع</option>'+projects.slice().sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),'ar')).map(p=>`<option value="${escapeAttr(p.id)}">${escapeHtml(p.name||'—')}</option>`).join('');
    if(projects.some(p=>String(p.id)===oldP)) ps.value=oldP;
    rs.innerHTML=Object.keys(roleCapacityLabels).map(k=>`<option value="${k}">${roleCapacityLabels[k]}</option>`).join('');
    if(roleCapacityLabels[oldR]) rs.value=oldR;
    promoShowCurrentQty();
    const rows=[];
    projects.forEach(p=>{ Object.keys(roleCapacityLabels).forEach(k=>{ const h=projCapHist(p,k); for(let i=1;i<h.length;i++) rows.push({p,k,prev:h[i-1],cur:h[i]}); }); });
    rows.sort((a,b)=>String(b.cur.from||'').localeCompare(String(a.cur.from||'')));
    body.innerHTML=rows.map((r,i)=>`<tr><td class="mono">${i+1}</td><td><b>${escapeHtml(r.p.name||'—')}</b></td><td>${roleCapacityLabels[r.k]}</td><td class="mono">${fmt(r.prev.qty)}</td><td class="mono" style="font-weight:700">${fmt(r.cur.qty)}</td><td>${promoDiffPill((Number(r.cur.qty)||0)-(Number(r.prev.qty)||0))}</td><td class="mono">${escapeHtml(fmtDMY(r.cur.from))}</td><td>${escapeHtml(r.cur.note||'')}</td><td>${fin?`<button type="button" class="btn btn-sm" data-projpromo-del="${escapeAttr(r.p.id)}" data-projpromo-role="${r.k}" data-projpromo-from="${escapeAttr(r.cur.from)}">حذف</button>`:''}</td></tr>`).join('')
      ||'<tr><td colspan="9" class="empty-note">لا توجد تعديلات أعداد مسجلة حالياً.</td></tr>';
  }
  function promoShowCurrentQty(){
    const p=projects.find(x=>String(x.id)===String(document.getElementById('promoProj')?.value)), k=document.getElementById('promoRole')?.value, el=document.getElementById('promoCur');
    if(el) el.value=(p&&k)?fmt(projectRoleCapacity(p,k)):'';
  }
  function projPromoAdd(projId,role,qty,from,note){
    if(!pdrCanFinance()) return 'تسجيل الترقيات يحتاج صلاحية المالية';
    const p=projects.find(x=>String(x.id)===String(projId)); if(!p) return 'اختر المشروع';
    if(!roleCapacityLabels[role]) return 'اختر الفئة';
    if(!(qty>=0)||!Number.isFinite(qty)) return 'اكتب العدد الجديد';
    if(!/^\d{4}-\d{2}-\d{2}$/.test(String(from||''))) return 'اختر تاريخ بداية العدد الجديد';
    let h=projCapHist(p,role);
    if(!h.length) h=[{role,from:'',qty:projectRoleCapacity(p,role),at:''}];   // العدد الأصلي قبل أول تعديل
    if(h.some(x=>String(x.from||'')===from)) return 'يوجد تعديل مسجل لهذه الفئة بنفس التاريخ';
    h=[...h,{role,from,qty:Math.round(qty),at:new Date().toISOString(),note:String(note||'').trim()}].sort((a,b)=>String(a.from||'').localeCompare(String(b.from||'')));
    p.capacityHistory=[...(Array.isArray(p.capacityHistory)?p.capacityHistory:[]).filter(x=>x&&x.role!==role),...h];
    p[role]=h[h.length-1].qty;
    persistCloud(`تم تسجيل العدد الجديد (${roleCapacityLabels[role]}) لمشروع ${p.name||''} من ${fmtDMY(from)}`);
    try{ renderProjects(); renderProjectCapacity(); }catch(_){}
    return '';
  }
  ['promoBasic','promoHousing','promoTransport','promoOther'].forEach(id=>document.getElementById(id)?.addEventListener('input',promoUpdateTotal));
  document.getElementById('promoEmp')?.addEventListener('change',ev=>promoFillFromEmp(ev.target.value));
  document.getElementById('promoSearch')?.addEventListener('input',()=>renderEmployeePromotions());
  ['promoProj','promoRole'].forEach(id=>document.getElementById(id)?.addEventListener('change',promoShowCurrentQty));
  document.getElementById('promoEmpBody')?.addEventListener('click',ev=>{
    const b=ev.target.closest('[data-promo-pick]'); if(!b) return;
    const sel=document.getElementById('promoEmp'); sel.value=b.dataset.promoPick; promoFillFromEmp(sel.value);
    sel.scrollIntoView({behavior:'smooth',block:'center'}); document.getElementById('promoBasic')?.focus();
  });
  document.getElementById('promoAddBtn')?.addEventListener('click',()=>{
    const g=id=>Number(document.getElementById(id)?.value)||0;
    const err=empPromoAdd(document.getElementById('promoEmp')?.value,{basic:g('promoBasic'),housing:g('promoHousing'),transport:g('promoTransport'),otherallow:g('promoOther')},document.getElementById('promoDate')?.value||'',document.getElementById('promoNoteText')?.value||'');
    if(err){ showToast(err); return; }
    ['promoDate','promoNoteText'].forEach(id=>{ const el=document.getElementById(id); if(el) el.value=''; });
    renderEmployeePromotions();
  });
  document.getElementById('promoBody')?.addEventListener('click',ev=>{
    const b=ev.target.closest('[data-promo-del]'); if(!b) return;
    if(!pdrCanFinance()){ showToast('حذف الترقية يحتاج صلاحية المالية'); return; }
    const e=employees.find(x=>String(x.id)===String(b.dataset.promoDel)), from=b.dataset.promoFrom; if(!e) return;
    if(!confirm(`حذف الراتب الجديد للموظف ${e.fullname||''} الذي يبدأ من ${fmtDMY(from)}؟ سيرجع الحساب للراتب السابق من هذا التاريخ.`)) return;
    const h=empSalaryHist(e).filter(x=>String(x.from||'')!==from);
    e.salaryHistory=h.length>=2?h:[]; if(h.length) promoApplyLatest(e,h);
    payDropSnaps(e.id,String(from).slice(0,7));
    persistCloud('تم حذف الترقية'); try{ renderReports(); }catch(_){} renderEmployeePromotions();
  });
  document.getElementById('promoProjAddBtn')?.addEventListener('click',()=>{
    const qRaw=document.getElementById('promoQty')?.value;
    const err=projPromoAdd(document.getElementById('promoProj')?.value,document.getElementById('promoRole')?.value,qRaw===''?NaN:Number(qRaw),document.getElementById('promoProjDate')?.value||'',document.getElementById('promoProjNote')?.value||'');
    if(err){ showToast(err); return; }
    ['promoQty','promoProjDate','promoProjNote'].forEach(id=>{ const el=document.getElementById(id); if(el) el.value=''; });
    renderProjectPromotions();
  });
  document.getElementById('promoProjBody')?.addEventListener('click',ev=>{
    const b=ev.target.closest('[data-projpromo-del]'); if(!b) return;
    if(!pdrCanFinance()){ showToast('حذف التعديل يحتاج صلاحية المالية'); return; }
    const p=projects.find(x=>String(x.id)===String(b.dataset.projpromoDel)), role=b.dataset.projpromoRole, from=b.dataset.projpromoFrom; if(!p) return;
    if(!confirm(`حذف تعديل ${roleCapacityLabels[role]||''} في مشروع ${p.name||''} الذي يبدأ من ${fmtDMY(from)}؟`)) return;
    const h=projCapHist(p,role).filter(x=>String(x.from||'')!==from), others=(p.capacityHistory||[]).filter(x=>x&&x.role!==role);
    if(h.length>=2){ p.capacityHistory=[...others,...h]; p[role]=h[h.length-1].qty; }
    else { p.capacityHistory=others; if(h.length) p[role]=h[0].qty; }
    persistCloud('تم حذف التعديل'); try{ renderProjects(); renderProjectCapacity(); }catch(_){} renderProjectPromotions();
  });
  /* ===== export / import ===== */
  document.getElementById('exportBtn')?.addEventListener('click', ()=>{
    const headers = ['الرقم الوظيفي','الاسم الكامل','رقم الهوية','القسم','المسمى الوظيفي','حالة العقد','الراتب الأساسي','بدل السكن','بدل المواصلات','بدلات أخرى','الخصومات','صافي الراتب','رقم الآيبان','البنك','الهاتف','البريد الإلكتروني'];
    const rows = employees.map(e=>[e.empcode,e.fullname,e.idnum,e.dept,e.jobtitle,employeeContractStatus(e),e.basicsalary,e.housing,e.transport,e.otherallow,(Number(e.otherded)||0),netSalary(e),e.iban,e.bankname,e.phone,e.email]);
    let csv = '\uFEFF' + headers.join(',') + '\n' + rows.map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], {type:'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'employees_export.csv';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('تم تصدير الملف بصيغة CSV');
  });
  document.getElementById('importBtnNav')?.addEventListener('click', ()=>document.getElementById('importFile')?.click());
  document.getElementById('importFile')?.addEventListener('change', (ev)=>{
    const file = ev.target.files[0];
    if(!file) return;
    const reader = new FileReader();
    reader.onload = ()=>{
      try{
        const data = JSON.parse(reader.result);
        if(Array.isArray(data)){
          employees = data;
          saveEmployees();
          showToast('تم استيراد البيانات بنجاح');
          switchView('employees');
        }else{ showToast('صيغة الملف غير صحيحة'); }
      }catch(e){ showToast('تعذّر قراءة الملف'); }
    };
    reader.readAsText(file);
    ev.target.value = '';
  });

  function escapeHtml(s){
    return String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function escapeAttr(s){ return escapeHtml(s); }

  /* ===== attendance ===== */
  function daysInMonth(ym){
    const [y,m] = ym.split('-').map(Number);
    return new Date(y, m, 0).getDate();
  }
  function currentMonthStr(){
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0');
  }
  const ATT_MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  const ATT_CODE_LABELS = {'':'—','ح':'حضور','غ':'غياب','ش':'انكشاف','ج':'جزاء','راحة':'راحة','ط':'تغطية','ض':'إضافي','س':'انسحاب','جمع':'جمع','عيد':'عيد','ق':'تطبيق','-':'لم يحضر (بدون غياب)','إجازة':'إجازة سنوية','مرضية':'إجازة مرضية'};
  function monthLabel(ym){
    if(!ym) return '';
    const [y,m] = ym.split('-').map(Number);
    return `${ATT_MONTHS[(m||1)-1]} ${y}`;
  }
  // الحضور التلقائي الناتج عن المباشرة: يبدأ من تاريخ المباشرة،
  // ويُملأ كـ «ح» في الأيام التي لا يوجد لها تعديل يدوي. لا نكتب
  // هذه القيم تلقائياً داخل البيانات حتى تظل تعديلات المستخدم محفوظة كاستثناءات.
  function commencementForEmployee(empId){
    const e = employees.find(x=>x.id===empId);
    const project = String(e?.project||'').trim();
    const matches = commencements.filter(c=>String(c.empId||'')===String(empId) && (!project || !String(c.project||'').trim() || String(c.project||'').trim()===project) && c.startDate);
    if(!matches.length) return null;
    return pickLatestCommencement(matches);
  }
  // قاعدة النظام: بداية الحضور والرواتب = تاريخ المباشرة فقط، ويشترط وجود عقد ومباشرة.
  // لا يُستخدم تاريخ بداية العقد ولا تاريخ بدء العمل المكتوب في بيانات الموظف.
  function attStartDateFor(empId){
    const e = employees.find(x=>String(x.id)===String(empId));
    if(!e || !employeeContractInfo(e.id).contract) return '';
    const c = commencementForEmployee(empId);
    const start = String(c?.startDate || '').slice(0,10);
    return /^\d{4}-\d{2}-\d{2}$/.test(start) ? start : '';
  }
  function employeeEligibleForHR(e){ return !!e && !!employeeContractInfo(e.id).contract && !!commencementForEmployee(e.id); }
  function payrollEmployees(){ return employees.filter(employeeEligibleForHR); }
  // إجراء مسجل في تبويب إجراءات الموظفين لهذا اليوم؟ (انسحاب => س ، غيره => ج)
  function attActionCodeFor(empId, dateStr){
    const hit = (penalties||[]).filter(p=>String(p.empId)===String(empId) && String(p.date||'').slice(0,10)===dateStr);
    if(!hit.length) return '';
    const last = hit[hit.length-1];
    if(last.code && ATT_CODES.includes(last.code)) return last.code;
    return /انسحاب/.test(String(last.type||'')) ? 'س' : 'ج';
  }
  // التعديل اليدوي مقدَّم على الإجراءات: الخانة يدوية إذا كانت محفوظة في الحضور وتختلف عمّا يحسبه النظام تلقائيًا (من الإجراءات/التغطيات)
  function attManualAt(ym, empId, day){
    const raw=(attendance[ym] && attendance[ym][empId]) ? attendance[ym][empId][day] : undefined;
    if(raw===undefined || raw==='') return false;
    const used=attCodeAt(ym, empId, day);
    return used===raw && raw!==(attSystemCode(ym, empId, day)||'');
  }
  // ما يضعه النظام تلقائيًا في الخانة بدون أي تعديل يدوي: رمز الحالة (مخالصة/إيقاف/استقالة/إجازة...) إن وُجد، وإلا الإجراءات/التغطيات/الحضور الافتراضي
  function attSystemCode(ym, empId, day){
    const so=attStatusOverride(empId,`${ym}-${String(day).padStart(2,'0')}`,undefined);
    return so || autoAttendanceCode(ym, empId, day) || '';
  }
  function attUndoBtnHtml(cols, empId, isoSet){
    const isos=cols.filter(c=>(!isoSet||isoSet.has(c.iso)) && attManualAt(c.ym, empId, c.d)).map(c=>c.iso);
    return isos.length?`<button type="button" class="btn btn-sm att-undo-manual" data-emp="${escapeAttr(empId)}" data-isos="${escapeAttr(isos.join(','))}" title="مسح التعديلات اليدوية في هذا السطر والرجوع لما في الإجراءات والتغطيات">↺<span>تراجع عن اليدوي (${isos.length})</span></button>`:'';
  }
  function attManualCount(cols, empId){ let n=0; cols.forEach(c=>{ if(attManualAt(c.ym, empId, c.d)) n++; }); return n; }
  // الافتراضي: من تاريخ المباشرة حتى اليوم = ح ، إلا إذا وُجد إجراء في ذلك اليوم
  // التغطيات تُقرأ مباشرة من سجل التغطية: المغطّي = «ط» ، الغائب = الحالة المختارة (غ/...) — حتى لو لم تُخزَّن الخانة. الشهر المصروف راتبه لا يتأثر.
  function covIndex(){
    if(covIdxCache && covIdxSrc===coverage && covIdxLen===(coverage||[]).length) return covIdxCache;
    const m=new Map();
    (coverage||[]).forEach(c=>{
      const d=String((c&&c.date)||'').slice(0,10); if(!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
      const gid=covGuardAttId(c); if(gid){ const k=String(gid)+'|'+d, o=m.get(k)||{}; o.g='ط'; m.set(k,o); }
      const sc=covStatusCode(c.status); if(c.absentId && sc){ const k=String(c.absentId)+'|'+d, o=m.get(k)||{}; o.a=sc; m.set(k,o); }
    });
    covIdxCache=m; covIdxSrc=coverage; covIdxLen=(coverage||[]).length;
    return m;
  }
  function covDerivedAt(empId, dateStr){
    /* التغطيات تظهر في الحضور حتى بعد الصرف (مبالغ الشهر المصروف مثبّتة في نسخة المسير) */
    return covIndex().get(String(empId)+'|'+dateStr)||null;
  }
  function autoAttendanceCode(ym, empId, day){
    { const pe=employees.find(x=>String(x.id)===String(empId)); if(pe&&!isReliefEmp(pe)&&projectClosedOn(pe.project,`${ym}-${String(day).padStart(2,'0')}`)) return ''; }
    const dateStr = `${ym}-${String(day).padStart(2,'0')}`;
    const cv = covDerivedAt(empId, dateStr)||{}, cvG=cv.g||'', cvA=cv.a||'';
    { const er=employees.find(x=>String(x.id)===String(empId)); if(isReliefEmp(er)) return attActionCodeFor(empId,dateStr) || cvA || cvG || ''; }
    const start = attStartDateFor(empId);
    if(!start) return cvG;
    const t = new Date();
    const todayStr = `${t.getFullYear()}-${String(t.getMonth()+1).padStart(2,'0')}-${String(t.getDate()).padStart(2,'0')}`;
    if(dateStr < start || dateStr > todayStr) return cvG;
    return attActionCodeFor(empId, dateStr) || cvA || cvG || 'ح';
  }
  function effectiveAttendanceRecord(ym, empId){
    const raw = (attendance[ym] && attendance[ym][empId]) || {};
    const rec = {...raw};
    const nDays = daysInMonth(ym);
    const startD = attStartDateFor(empId);
    for(let d=1; d<=nDays; d++){
      // بلا عقد/مباشرة أو قبل تاريخ المباشرة: لا يُحتسب إلا يوم التغطية (ط)
      if(rec[d] && rec[d]!=='ط' && (!startD || `${ym}-${String(d).padStart(2,'0')}`<startD)) delete rec[d];
      if(rec[d]==='ح' && attIsFutureDay(ym,d)) delete rec[d];
      if(!Object.prototype.hasOwnProperty.call(rec,d) || rec[d]==='') {
        const auto = autoAttendanceCode(ym,empId,d);
        if(auto) rec[d]=auto;
      }
      { const so=attStatusOverride(empId,`${ym}-${String(d).padStart(2,'0')}`,rec[d]); if(so) rec[d]=so; }
    }
    return rec;
  }
  function attSummaryFor(ym, empId){
    const rec = effectiveAttendanceRecord(ym, empId);
    const counts = {'ح':0,'-':0,'غ':0,'ش':0,'ج':0,'راحة':0,'ط':0,'ض':0,'س':0,'جمع':0,'عيد':0,'ق':0,'إجازة':0,'مرضية':0};
    Object.values(rec).forEach(code=>{ if(Object.prototype.hasOwnProperty.call(counts,code)) counts[code]++; });
    return counts;
  }
  /* ===== فترة الحضور: شهر كامل / شهر مخصص ===== */
  const attState = {mode:'month', from:'', to:'', calDate:''};
  function pad2(n){ return String(n).padStart(2,'0'); }
  function todayISO(){ const t=new Date(); return `${t.getFullYear()}-${pad2(t.getMonth()+1)}-${pad2(t.getDate())}`; }
  function addDaysISO(iso, n){ const d=new Date(iso+'T00:00:00'); d.setDate(d.getDate()+n); return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`; }
  function fmtDMY(iso){ const [y,m,d]=String(iso).split('-'); return `${d}/${m}/${y}`; }
  // نهاية دورة الراتب: نفس اليوم في الشهر التالي ناقص يوم (مثال: 20/08 ← 19/09)
  function nextCycleEndISO(from){
    const [y,m,d]=from.split('-').map(Number);
    let ny=y, nm=m+1; if(nm>12){ nm=1; ny++; }
    const nd=Math.min(d, daysInMonth(`${ny}-${pad2(nm)}`));
    return addDaysISO(`${ny}-${pad2(nm)}-${pad2(nd)}`, -1);
  }
  function attColumns(){
    const cols=[];
    if(attState.mode==='custom' && attState.from && attState.to && attState.from<=attState.to){
      let cur=attState.from, guard=0;
      while(cur<=attState.to && guard++<93){ cols.push({ym:cur.slice(0,7), d:Number(cur.slice(8,10)), iso:cur}); cur=addDaysISO(cur,1); }
      return cols;
    }
    const ym=document.getElementById('attMonth').value||currentMonthStr();
    for(let d=1; d<=daysInMonth(ym); d++) cols.push({ym, d, iso:`${ym}-${pad2(d)}`});
    return cols;
  }
  // «ح» المخزّنة لأيام لم تأتِ بعد (من الحفظ القديم لكامل الشهر) لا تُحتسب
  function attIsFutureDay(ym, day){ return `${ym}-${String(day).padStart(2,'0')}` > todayISO(); }
  function attCodeAt(ym, empId, day){
    let raw = (attendance[ym] && attendance[ym][empId]) ? attendance[ym][empId][day] : undefined;
    if(raw==='ح' && attIsFutureDay(ym,day)) raw = undefined;
    if(raw!==undefined && raw!=='' && raw!=='ط'){ const st=attStartDateFor(empId); if(!st || `${ym}-${String(day).padStart(2,'0')}`<st) raw=undefined; }
    { const so=attStatusOverride(empId,`${ym}-${String(day).padStart(2,'0')}`,raw); if(so) return so; }
    if(raw!==undefined && raw!=='') return raw;
    return autoAttendanceCode(ym, empId, day);
  }
  // عدد ورديات التغطية («ط») في اليوم: سجلات التغطية، وإن لم توجد فإجراءات «ط»
  function attShiftsOn(empId, iso){
    const id=String(empId);
    const n=(coverage||[]).filter(c=>String(covGuardAttId(c)||'')===id && String(c.date||'').slice(0,10)===iso).length;
    return n || (penalties||[]).filter(p=>String(p.empId)===id && penRecCode(p)==='ط' && String(p.date||'').slice(0,10)===iso).length;
  }
  function attExtraShifts(cols, empId){ let x=0; cols.forEach(c=>{ if(attCodeAt(c.ym,empId,c.d)==='ط') x+=Math.max(0,attShiftsOn(empId,c.iso)-1); }); return x; }
  function attSummaryForCols(cols, empId){
    const counts = {'ح':0,'-':0,'غ':0,'ش':0,'ج':0,'راحة':0,'ط':0,'ض':0,'س':0,'جمع':0,'عيد':0,'ق':0,'إجازة':0,'مرضية':0};
    cols.forEach(c=>{ const code=attCodeAt(c.ym, empId, c.d); if(Object.prototype.hasOwnProperty.call(counts,code)) counts[code]++; });
    counts['ط']+=attExtraShifts(cols,empId);
    return counts;
  }
  function initAttendanceMonthControls(){
    const hidden=document.getElementById('attMonth'), cal=document.getElementById('attMonthResult'), select=document.getElementById('attMonthSelect');
    const modeSel=document.getElementById('attPeriodMode'), fromEl=document.getElementById('attFromDate'), toEl=document.getElementById('attToDate');
    const wrap=document.querySelector('.attendance-filters');
    if(!hidden||!cal||!select||!modeSel||!fromEl||!toEl||!wrap) return;
    const today=todayISO(), curYm=today.slice(0,7), curYear=Number(curYm.slice(0,4)), curMonth=Number(curYm.slice(5,7));
    if(!hidden.value) hidden.value=curYm;
    if(hidden.value>curYm) hidden.value=curYm;          // لا نعرض شهراً لم يأتِ بعد
    const [year, month]=hidden.value.split('-').map(Number);
    wrap.classList.toggle('mode-custom', attState.mode==='custom');
    modeSel.value=attState.mode;
    // تقويم كامل (الشهر - نتيجة)
    cal.max=today;
    cal.value=(attState.calDate && attState.calDate.slice(0,7)===hidden.value) ? attState.calDate : (hidden.value===curYm ? today : hidden.value+'-01');
    // قائمة أسماء الأشهر (حتى الشهر الحالي فقط)
    const maxM = year<curYear ? 12 : curMonth;
    select.innerHTML=ATT_MONTHS.slice(0,maxM).map((name,i)=>`<option value="${i+1}">${name}</option>`).join('');
    select.value=String(Math.min(month,maxM));
    // شهر مخصص
    fromEl.max=today; toEl.max=today; fromEl.value=attState.from||''; toEl.value=attState.to||'';

    modeSel.onchange=()=>{
      attState.mode=modeSel.value;
      if(attState.mode==='custom' && (!attState.from || !attState.to)){
        const from=hidden.value+'-01', end=nextCycleEndISO(from);
        attState.from=from; attState.to=end>today?today:end;
      }
      renderAttendance();
    };
    cal.onchange=()=>{ if(!cal.value) return; let v=cal.value; if(v>today) v=today; attState.calDate=v; hidden.value=v.slice(0,7); renderAttendance(); };
    select.onchange=()=>{ hidden.value=`${year}-${pad2(Number(select.value))}`; attState.calDate=''; renderAttendance(); };
    fromEl.onchange=()=>{
      let v=fromEl.value; if(!v) return; if(v>today) v=today;
      attState.from=v; const end=nextCycleEndISO(v); attState.to=end>today?today:end;   // تعبئة تلقائية لنهاية الدورة
      renderAttendance();
    };
    toEl.onchange=()=>{
      let v=toEl.value; if(!v) return; if(v>today) v=today;
      if(attState.from && v<attState.from) attState.from=v;
      if(attState.from && v>addDaysISO(attState.from,92)){ v=addDaysISO(attState.from,92); showToast('الحد الأقصى للفترة 93 يوماً'); }
      attState.to=v; renderAttendance();
    };
  }
  function refreshAttendanceFilters(){
    const region=document.getElementById('attRegionFilter'), project=document.getElementById('attProjectFilter');
    if(!region || !project) return;
    const rv=region.value, pv=project.value;
    const covG=covManualGuardEntries();
    const regionsList=Array.from(new Set(attBaseList().map(e=>e.region).filter(Boolean))).sort();
    const projectsList=Array.from(new Set(attBaseList().map(e=>e.project).filter(Boolean))).sort();
    region.innerHTML='<option value="">كل المناطق</option>'+regionsList.map(v=>`<option value="${escapeAttr(v)}">${escapeHtml(v)}</option>`).join('');
    project.innerHTML='<option value="">كل المشاريع</option><option value="__relief__">بديل راحات</option>'+projectsList.map(v=>`<option value="${escapeAttr(v)}">${escapeHtml(v)}</option>`).join('');
    region.value=rv; project.value=pv;
    const es=document.getElementById('attEmpStatusFilter');
    if(es && !es.dataset.ready){ es.innerHTML='<option value="">كل الحالات</option><option value="__duty">على رأس العمل</option>'+EMP_STATUS_LIST.map(x=>`<option value="${escapeAttr(x.k)}">${escapeHtml(x.label)}</option>`).join(''); es.dataset.ready='1'; }
  }
  function attIcon(name){
    const icons={
      edit:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>',
      range:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 11h18"/></svg>',
      doc:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>',
      save:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l4 4L19 6"/></svg>'
    }; return icons[name]||'';
  }
  // عمود الحالة: يُربط لاحقاً بحالة الحضور من تبويب إجراءات الموظفين
  function attStatusFor(ym, empId){ return '—'; }
  function closeAttendanceMenus(){ document.querySelectorAll('.att-edit-menu.open').forEach(m=>m.classList.remove('open')); }

  /* ===== بديل الراحات: توزيع أيامه على المشاريع =====
     كل يوم له رمز يُنسب للمشروع المسجل عليه الإجراء في «إجراءات الموظفين»، وإن لم يوجد فللمشروع المسجل في «التغطيات» */
  const REL_NOPROJ='بدون مشروع محدد';
  function reliefProjDaysFor(e, cols){
    const out=new Map(), id=String(e?.id||''); if(!id) return out;
    const canon=n=>{ const p=projects.find(x=>sameProjectName(x?.name,n)); return p?String(p.name).trim():String(n).trim(); };
    (cols||[]).forEach(c=>{
      const code=attCodeAt(c.ym,id,c.d)||''; if(!code || code==='-') return;
      let proj='';
      const acts=(penalties||[]).filter(p=>String(p.empId)===id && String(p.date||'').slice(0,10)===c.iso && String(p.project||'').trim());
      if(acts.length) proj=canon(acts[acts.length-1].project);
      if(!proj){ const cv=(coverage||[]).filter(x=>(String(covGuardAttId(x)||'')===id || String(x.absentId||'')===id) && String(x.date||'').slice(0,10)===c.iso && String(x.location||'').trim()); if(cv.length) proj=canon(cv[cv.length-1].location); }
      if(!proj) proj=REL_NOPROJ;
      if(!out.has(proj)) out.set(proj,new Set());
      out.get(proj).add(c.iso);
    });
    return out;
  }
  function relRowCode(r,c){ return r.__relDays.has(c.iso) ? (attCodeAt(c.ym,r.id,c.d)||'') : ''; }
  function relRowSum(r,cols){
    const counts={'ح':0,'-':0,'غ':0,'ش':0,'ج':0,'راحة':0,'ط':0,'ض':0,'س':0,'جمع':0,'عيد':0,'ق':0,'إجازة':0,'مرضية':0};
    cols.forEach(c=>{ const k=relRowCode(r,c); if(Object.prototype.hasOwnProperty.call(counts,k)) counts[k]++; if(k==='ط') counts['ط']+=Math.max(0,attShiftsOn(r.id,c.iso)-1); });
    return counts;
  }
  function relRowWork(r,cols){ let n=0; cols.forEach(c=>{ const k=relRowCode(r,c); if(k && k!=='-' && k!=='إجازة') n++; if(k==='ط') n+=Math.max(0,attShiftsOn(r.id,c.iso)-1); }); return n; }
  // سبب عدم أهلية الموظف لمسير الرواتب (للرسائل)
  function hrMissingText(e){ if(!e) return 'غير مضاف كموظف'; const a=[]; if(!employeeContractInfo(e.id).contract) a.push('بلا عقد'); if(!commencementForEmployee(e.id)) a.push('بلا مباشرة'); return a.join(' و') || ''; }
  // تشخيص: لماذا لا يظهر موظف يطابق البحث في كشف الحضور؟
  function attWhyHidden(e, cols, projectQ, regionQ, statusQ){
    const id=String(e.id), first=cols[0]?.iso||'', last=cols[cols.length-1]?.iso||'';
    if(cols.length && empStoppedForCols(e,cols)) return 'عليه حالة (إيقاف / استقالة / تغيب / مخالصة) تاريخها قبل الفترة المعروضة.';
    const acts=(penalties||[]).filter(p=>String(p.empId)===id).map(p=>({d:String(p.date||'').slice(0,10),pr:p.project||'',c:penRecCode(p)}));
    const covs=(coverage||[]).filter(c=>String(covGuardAttId(c)||'')===id||String(c.absentId||'')===id).map(c=>({d:String(c.date||'').slice(0,10),pr:c.location||'',c:String(c.absentId||'')===id?'غائب':'ط'}));
    const all=[...acts,...covs].sort((a,b)=>b.d.localeCompare(a.d));
    const inP=all.filter(x=>x.d>=first&&x.d<=last);
    const listTxt=xs=>xs.slice(0,6).map(x=>`${fmtDMY(x.d)} (${x.c}${x.pr?' — '+x.pr:''})`).join('، ');
    const dup=employees.filter(x=>String(x.fullname||'').trim()===String(e.fullname||'').trim()).length;
    const dupTxt=dup>1?` — تنبيه: يوجد ${dup} سجلات موظفين بنفس الاسم، وقد يكون الإجراء مسجلًا على سجل آخر.`:'';
    if(isReliefEmp(e)){
      if(!all.length) return 'بديل راحات بدون أي إجراء أو تغطية مسجلة عليه.'+dupTxt;
      if(!inP.length) return `بديل راحات: لا توجد له أيام داخل الفترة المعروضة. آخر ما سُجل عليه: ${listTxt(all)}`+dupTxt;
      return `بديل راحات له أيام في الفترة (${listTxt(inP)}) لكنها خارج الفلتر المختار (المشروع / المنطقة / الحالة).`+dupTxt;
    }
    const miss=hrMissingText(e);
    if(miss) return `غير مضاف على الحضور والرواتب: ${miss}. أضف له عقدًا ومباشرة.`+dupTxt;
    if(cols.length && !attHasDuty(e,cols)) return 'لا يوجد له أي يوم دوام أو تغطية في الفترة المعروضة.'+dupTxt;
    if(projectQ==='__relief__') return 'ليس بديل راحات (المسمى الوظيفي: '+(e.jobtitle||'—')+').';
    if(projectQ && String(e.project||'')!==projectQ) return `مشروعه «${e.project||'—'}» وليس المشروع المختار.`+dupTxt;
    if(regionQ && String(e.region||'')!==regionQ) return `منطقته «${e.region||'—'}» وليست المنطقة المختارة.`;
    if(document.getElementById('attEmpStatusFilter')?.value) return 'حالته لا تطابق فلتر «حالة الموظف» المختار.';
    if(statusQ) return 'لا يطابق فلتر الحالة المختار.';
    return 'غير معروف.'+dupTxt;
  }
  // حالات الموظف (مخالصة/إيقاف/استقالة/إجازة...) التي تقع داخل الفترة المعروضة
  function attEmpStatusKeys(e,cols){
    if(!e||!cols||!cols.length) return [];
    const a=cols[0].iso, b=cols[cols.length-1].iso, per=empStatusPeriods(e);
    if(!per.some(p=>p.k==='settle')){
      const rs=(Array.isArray(settlements)?settlements:[]).filter(r=>r&&String(r.empId)===String(e.id)&&r.endISO).sort((x,y)=>String(y.savedAt||'').localeCompare(String(x.savedAt||'')));
      if(rs.length) per.push({k:'settle',from:String(rs[0].endISO).slice(0,10),to:''});
    }
    const ks=per.filter(p=>(!p.to||p.to>=a) && (!p.from||(p.k==='settle'?p.from:stEff(p))<=b)).map(p=>p.k);
    return ks.filter((k,i)=>ks.indexOf(k)===i);
  }
  function attEmpStatusMatch(e,cols,f){
    if(!f) return true;
    const ks=attEmpStatusKeys(e,cols);
    return f==='__duty'?!ks.length:ks.includes(f);
  }
  function attEmpStatusText(e,cols){
    if(!e||e.isCov||e.isRel||e.__relDays) return '—';
    const ks=attEmpStatusKeys(e,cols);
    return ks.length?ks.map(k=>(EMP_STATUS_LIST.find(x=>x.k===k)||{}).label||k).join('، '):'على رأس العمل';
  }
  function attHasDuty(e,cols){ return !cols.length || cols.some(c=>{ const k=attCodeAt(c.ym,e.id,c.d); return !!k && k!=='-'; }); }
  // يوم مسجل في «حراس الدعم»: يُعرض «دعم» بدل «ط» (الرمز المخزّن يبقى «ط» فلا تتغير الحسابات)
  function attLabel(empId,iso,code){
    if(code!=='ط') return code;
    const sup=(coverage||[]).some(r=>covIsSupport(r)&&String(covGuardAttId(r)||'')===String(empId)&&String(r.date||'').slice(0,10)===iso);
    return sup?'دعم':code;
  }
  // مصدر رمز «ط» في يوم معيّن: تغطيات / دعم / إجراءات / مخزّن في الحضور نفسه
  function attTaSource(empId,c){
    const id=String(empId), day=x=>String(x||'').slice(0,10)===c.iso, src=[];
    (coverage||[]).filter(r=>String(covGuardAttId(r)||'')===id && day(r.date)).forEach(r=>{
      const ab=r.absentName||(employees.find(x=>String(x.id)===String(r.absentId))||{}).fullname||'';
      src.push(`من تبويب ${covIsSupport(r)?'الدعم':'التغطيات'}${r.location?' — '+r.location:''}${ab?' — بدل '+ab:''}`);
    });
    (penalties||[]).filter(p=>String(p.empId)===id && day(p.date) && penRecCode(p)==='ط').forEach(p=>src.push(`من إجراءات الموظفين${p.type?' — '+p.type:''}${p.project?' — '+p.project:''}`));
    const raw=attendance[c.ym]?.[empId]?.[c.d];
    if(!src.length && raw==='ط') src.push('مخزّنة في كشف الحضور نفسه بدون أي تغطية أو إجراء (إدخال يدوي، أو بقايا سجل اتمسح)');
    return src.join(' + ')||'مصدر غير معروف';
  }
  // سبب ظهور الاسم في الكشف (يظهر عند البحث عنه)
  function attWhyShown(e,cols){
    const id=String(e.id), first=cols[0]?.iso||'', last=cols[cols.length-1]?.iso||'', out=[];
    const covs=(coverage||[]).filter(c=>String(covGuardAttId(c)||'')===id && String(c.date||'').slice(0,10)>=first && String(c.date||'').slice(0,10)<=last);
    const manual=cols.filter(c=>attManualAt(c.ym,e.id,c.d)).length;
    const start=attStartDateFor(e.id);
    const autoH=cols.filter(c=>attCodeAt(c.ym,e.id,c.d)==='ح' && !attManualAt(c.ym,e.id,c.d)).length;
    if(start && autoH) out.push(`${autoH} يوم «ح» تلقائي لأن له عقدًا ومباشرة بتاريخ ${fmtDMY(start)} ولا توجد حالة توقفه`);
    if(covs.length) out.push(`${covs.length} تغطية مسجلة: ${covs.slice(0,6).map(c=>`${fmtDMY(String(c.date).slice(0,10))}${c.location?' — '+c.location:''}`).join('، ')}`);
    if(manual) out.push(`${manual} يوم مُدخل يدويًا`);
    cols.filter(c=>attCodeAt(c.ym,e.id,c.d)==='ط').slice(0,10).forEach(c=>out.push(`«ط» يوم ${fmtDMY(c.iso)}: ${attTaSource(e.id,c)}`));
    return out.join(' | ')||'له رموز من الإجراءات المسجلة عليه في هذه الفترة';
  }
  function attFilteredList(){
    const searchQ=(document.getElementById('attSearch')?.value||'').trim().toLowerCase();
    const regionQ=document.getElementById('attRegionFilter')?.value||'';
    const projectQ=document.getElementById('attProjectFilter')?.value||'';
    const statusQ=document.getElementById('attStatusFilter')?.value||'';
    const empStQ=document.getElementById('attEmpStatusFilter')?.value||'';
    const statusCols=statusQ?attColumns():null, endCols=attColumns();
    const baseAll=attBaseList();
    const main=baseAll.filter(e=>{
      if(isReliefEmp(e)) return false;   // بديل الراحات يُعرض أسفل بصف لكل مشروع داوم فيه
      if(empStoppedForCols(e,endCols)) return false;   // انتهى عمله قبل هذه الفترة (إيقاف/استقالة/تغيب)
      if(!attHasDuty(e,endCols)) return false;   // لا يوجد له أي يوم مسجل في الفترة المعروضة
      const name=String(e.fullname||'').toLowerCase(), code=String(e.empcode||'').toLowerCase();
      if(!((!searchQ || name.includes(searchQ) || code.includes(searchQ)) &&
             (!regionQ || String(e.region||'')===regionQ) &&
             (!projectQ || (!isReliefEmp(e) && String(e.project||'')===projectQ)))) return false;
      if(empStQ && !attEmpStatusMatch(e,endCols,empStQ)) return false;
      if(statusQ){
        const sm=attSummaryForCols(statusCols, e.id);
        // «دوام» = أي يوم عمل فعلي (حضور أو تغطية أو إضافي)
        if(statusQ==='دوام') return (sm['ح']+sm['ط']+sm['ض'])>0;
        return (sm[statusQ]||0)>0;
      }
      return true;
    });
    // الحارس المغطّي من مشروع آخر يظهر في كشف المشروع الذي غطّاه (للأيام التي غطّى فيها فقط، للعرض فقط)
    if(projectQ && projectQ!=='__relief__' && endCols.length){
      const first=endCols[0].iso, last=endCols[endCols.length-1].iso, days=new Map();
      (coverage||[]).forEach(c=>{
        const d=String(c.date||'').slice(0,10);
        if(!sameProjectName(c.location,projectQ) || d<first || d>last) return;
        const gid=String(covGuardAttId(c)||''); if(!gid) return;
        if(!days.has(gid)) days.set(gid,new Set()); days.get(gid).add(d);
      });
      (penalties||[]).forEach(pn=>{
        const d=String(pn.date||'').slice(0,10);
        if(penRecCode(pn)!=='ط' || !sameProjectName(pn.project,projectQ) || d<first || d>last) return;
        const gid=String(pn.empId||''); if(!gid) return;
        if(!days.has(gid)) days.set(gid,new Set()); days.get(gid).add(d);
      });
      const have=new Set(main.map(x=>String(x.id)));
      baseAll.forEach(e=>{
        const id=String(e.id); if(have.has(id) || !days.has(id) || isReliefEmp(e)) return;
        const name=String(e.fullname||'').toLowerCase(), code=String(e.empcode||'').toLowerCase();
        if(searchQ && !(name.includes(searchQ)||code.includes(searchQ))) return;
        if(regionQ && String(e.region||'')!==regionQ) return;
        const gd=days.get(id);
        if(statusQ && statusQ!=='ط' && statusQ!=='دوام') return;
        if(empStQ && !attEmpStatusMatch(e,endCols,empStQ)) return;
        main.push({...e,isCov:true,covProject:String(projectQ).trim(),covLabel:'تغطية في هذا المشروع — من مشروع '+(e.project||'—'),__guestDays:gd});
      });
    }
    // بدلاء الراحات: صف لكل مشروع داوم فيه خلال الفترة (حسب الإجراء أو التغطية المسجلة في كل يوم)
    const relPf=projectQ==='__relief__'?'':projectQ;
    employees.filter(isReliefEmp).forEach(e=>{
      if(endCols.length && empStoppedForCols(e,endCols)) return;
      const name=String(e.fullname||'').toLowerCase(), code=String(e.empcode||'').toLowerCase();
      if(searchQ && !(name.includes(searchQ)||code.includes(searchQ))) return;
      if(empStQ && !attEmpStatusMatch(e,endCols,empStQ)) return;
      reliefProjDaysFor(e,endCols).forEach((days,proj)=>{
        if(relPf && !sameProjectName(proj,relPf)) return;
        const reg=(projects.find(p=>sameProjectName(p?.name,proj))?.region)||e.region||'';
        if(regionQ && reg!==regionQ) return;
        const row={...e,region:reg,isRel:true,__relProj:proj,__relDays:days};
        if(statusQ){ const sm=relRowSum(row,endCols); if(statusQ==='دوام'){ if(!((sm['ح']+sm['ط']+sm['ض'])>0)) return; } else if(!((sm[statusQ]||0)>0)) return; }
        main.push(row);
      });
    });
    return main;
  }
  function renderAttendance(){
    const monthInput = document.getElementById('attMonth');
    if(!monthInput.value) monthInput.value = currentMonthStr();
    initAttendanceMonthControls();
    refreshAttendanceFilters();
    const cols = attColumns();
    const isCustom = attState.mode==='custom';
    const resEl = document.getElementById('attPeriodResult');
    if(resEl && cols.length) resEl.textContent = `الفترة المعروضة: ${fmtDMY(cols[0].iso)} ← ${fmtDMY(cols[cols.length-1].iso)} (${cols.length} يوم)`;
    const searchQ=(document.getElementById('attSearch')?.value||'').trim().toLowerCase();
    const regionQ=document.getElementById('attRegionFilter')?.value||'';
    const projectQ=document.getElementById('attProjectFilter')?.value||'';
    const head = document.getElementById('attHeadRow');
    let headHtml = '<th class="name-col">الحارس</th><th>المنطقة</th><th>المشروع</th>';
    cols.forEach(c=>{
      const fri = new Date(c.iso+'T00:00:00').getDay()===5;
      headHtml += `<th class="att-day-th${fri?' att-fri':''}"><span class="att-th-date">${c.d}/${Number(c.ym.slice(5))}</span>${fri?'<span class="att-th-fri">جمع</span>':''}</th>`;
    });
    headHtml += '<th>دوام</th><th>حضور</th><th>غياب</th><th>تغطية</th><th>جزاء</th><th>راحات</th><th>إضافي</th><th>انسحاب</th><th>جمع</th><th>الحالة</th><th>الإجراءات</th>';
    head.innerHTML = headHtml;

    const list = attFilteredList();
    const body = document.getElementById('attBody');
    let diagHtml='';
    if(searchQ){
      const shown=new Set(list.map(x=>String(x.id)));
      const statusQd=document.getElementById('attStatusFilter')?.value||'';
      const miss=employees.filter(e=>!shown.has(String(e.id)) && (String(e.fullname||'').toLowerCase().includes(searchQ)||String(e.empcode||'').toLowerCase().includes(searchQ))).slice(0,10);
      diagHtml=miss.map(e=>`<tr class="att-diag-row"><td colspan="60">ⓘ <b>${escapeHtml(e.fullname||'')}</b>${e.empcode?` (${escapeHtml(e.empcode)})`:''} غير ظاهر: ${escapeHtml(attWhyHidden(e,cols,projectQ,regionQ,statusQd))}</td></tr>`).join('');
      diagHtml+=list.filter(x=>!x.isRel).slice(0,10).map(e=>`<tr class="att-diag-row"><td colspan="60">ⓘ <b>${escapeHtml(e.fullname||'')}</b> ظاهر بسبب: ${escapeHtml(attWhyShown(e,cols))}</td></tr>`).join('');
    }
    if(list.length===0){ body.innerHTML = (diagHtml||'<tr><td colspan="60" class="empty-note">لا توجد نتائج مطابقة.</td></tr>'); return; }
    const anchorYm = cols.length ? cols[0].ym : currentMonthStr();
    body.innerHTML = list.map(e=>{
      const gdays=e.__guestDays||null;
      const rel=e.__relDays?e:null;
      const sum = rel ? relRowSum(rel,cols) : (gdays ? {'ح':0,'غ':0,'ط':gdays.size,'ج':0,'راحة':0,'ض':0,'س':0,'جمع':0} : attSummaryForCols(cols, e.id));
      let cells = `<td class="name-col">${escapeHtml(e.fullname)}${rel?'<span class="att-cov-badge">بديل راحات</span>':''}${e.isCov?`<span class="att-cov-badge">${escapeHtml(e.covLabel||'تغطيات — ليس موظفاً مضافاً')}</span>`:''}${e.empcode?`<small class="att-emp-code mono">${escapeHtml(e.empcode)}</small>`:''}</td>
        <td>${escapeHtml(e.region||'—')}</td>
        <td>${escapeHtml(rel?rel.__relProj:((e.__guestDays&&e.covProject)?e.covProject:(isReliefEmp(e)?'بديل راحات — متنقل':(e.project||'—'))))}</td>`;
      cols.forEach(c=>{
        const code = rel ? relRowCode(rel,c) : (gdays ? (gdays.has(c.iso)?'ط':'') : (attCodeAt(c.ym, e.id, c.d) || ''));
        const opts = ATT_CODES.map(k=>`<option value="${k}" title="${ATT_CODE_LABELS[k]||''}" ${k===code?'selected':''}>${attLabel(e.id,c.iso,k)||'—'}</option>`).join('');
        const man = (rel ? rel.__relDays.has(c.iso) : (!gdays && !e.isCov)) && attManualAt(c.ym, e.id, c.d);
        const autoC = man ? (attSystemCode(c.ym, e.id, c.d)||'—') : '';
        cells += `<td${man?' class="att-manual-td"':''}><select class="att-select code-${code}${man?' att-manual':''}" data-emp="${e.id}" data-ym="${c.ym}" data-day="${c.d}" ${code==='ط'?`title="${escapeAttr(attTaSource(e.id,c))}"`:(man?`title="تعديل يدوي — التلقائي من الإجراءات: ${escapeAttr(autoC)}"`:'')} disabled>${opts}</select>${code==='ط'&&attShiftsOn(e.id,c.iso)>1?`<small class="att-cov-badge">×${attShiftsOn(e.id,c.iso)}</small>`:''}${(()=>{ const n=code!=='ط'?penalties.filter(p=>String(p.empId)===String(e.id)&&String(p.date||'').slice(0,10)===c.iso&&penRecCode(p)===code).length:0; return n>1?`<small class="att-cov-badge">×${n}</small>`:''; })()}</td>`;
      });
      cells += `<td class="sum-col" data-sum="work" data-emp="${e.id}">${rel?relRowWork(rel,cols):(gdays?gdays.size:attWorkDays(cols, e.id))}</td>
        <td class="sum-col" data-sum="ح" data-emp="${e.id}">${sum['ح']}</td>
        <td class="sum-col" data-sum="غ" data-emp="${e.id}">${sum['غ']}</td>
        <td class="sum-col" data-sum="ط" data-emp="${e.id}">${sum['ط']}</td>
        <td class="sum-col" data-sum="ج" data-emp="${e.id}">${sum['ج']}</td>
        <td class="sum-col" data-sum="راحة" data-emp="${e.id}">${sum['راحة']}</td>
        <td class="sum-col" data-sum="ض" data-emp="${e.id}">${sum['ض']}</td>
        <td class="sum-col" data-sum="س" data-emp="${e.id}">${sum['س']}</td>
        <td class="sum-col" data-sum="جمع" data-emp="${e.id}">${sum['جمع']}</td>`;
      cells += `<td class="status-col" data-status-emp="${e.id}">${escapeHtml(attEmpStatusText(e,cols))}</td>`;
      if(rel){ cells += `<td class="act-col"><div class="att-actions"><span class="pill pill-gray" title="أيام بديل الراحات تُسجَّل من «إجراءات الموظفين» أو «التغطيات» على المشروع">من الإجراءات</span>${attUndoBtnHtml(cols, e.id, rel.__relDays)}</div></td>`; return `<tr data-att-rel="${escapeAttr(e.id)}" class="att-cov-row">${cells}</tr>`; }
      if(e.isCov){ cells += `<td class="act-col"><span class="pill pill-gray">تغطيات</span></td>`; return `<tr data-att-cov="${escapeAttr(e.id)}" class="att-cov-row">${cells}</tr>`; }
      cells += `<td class="act-col"><div class="att-actions">
        <button type="button" class="btn btn-sm att-daily-edit" data-emp="${e.id}" title="تعديل يومي" ${hrSourceReadOnly&&String(hrSourceEmployeeId)===String(e.id)?'disabled':''}>${attIcon('edit')}<span>تعديل</span></button>
        <button type="button" class="btn btn-sm btn-primary att-save-btn" data-emp="${e.id}" title="حفظ" disabled ${hrSourceReadOnly&&String(hrSourceEmployeeId)===String(e.id)?'disabled':''}>${attIcon('save')}<span>حفظ</span></button>
        <button type="button" class="btn btn-sm att-payroll-btn" data-emp="${e.id}" title="معاينة كشف الحضور">${attIcon('doc')}<span>معاينة</span></button>
        ${attUndoBtnHtml(cols, e.id, null)}
      </div></td>`;
      return `<tr data-att-row="${e.id}">${cells}</tr>`;
    }).join('') + diagHtml;

    body.querySelectorAll('.att-select').forEach(sel=>sel.addEventListener('change',()=>{ sel.className='att-select code-'+sel.value; }));
    body.querySelectorAll('.att-payroll-btn').forEach(btn=>btn.addEventListener('click', ()=>{
      const emp=employees.find(x=>String(x.id)===String(btn.dataset.emp)); if(!emp) return;
      openAttendanceSheet({list:[emp], cols, single:true});
    }));
    body.querySelectorAll('.att-undo-manual').forEach(btn=>btn.addEventListener('click', ()=>{
      const empId=btn.dataset.emp; if(hrSourceReadOnly&&String(hrSourceEmployeeId)===String(empId)) return;
      const emp=employees.find(x=>String(x.id)===String(empId));
      const isoSet=new Set(String(btn.dataset.isos||'').split(',').filter(Boolean));
      const days=cols.filter(c=>isoSet.has(c.iso) && attManualAt(c.ym, empId, c.d));
      if(!days.length) return;
      if(!confirm(`مسح ${days.length} تعديل يدوي للحارس ${emp?.fullname||''} في الفترة المعروضة والرجوع لما هو مسجل في الإجراءات والتغطيات؟`)) return;
      let locked=false, n=0;
      days.forEach(c=>{
        if(payPaidLock(c.ym, empId)){ locked=true; return; }
        if(attendance[c.ym] && attendance[c.ym][empId]){ delete attendance[c.ym][empId][c.d]; n++; }
      });
      if(n) saveAttendance();
      renderAttendance();
      if(locked) payPaidLockToast(); else showToast('تم التراجع عن التعديلات اليدوية');
    }));
    body.querySelectorAll('.att-daily-edit').forEach(btn=>btn.addEventListener('click', ()=>{
      const row=body.querySelector(`tr[data-att-row="${btn.dataset.emp}"]`); if(!row) return;
      row.querySelectorAll('.att-select').forEach(sel=>sel.disabled=false);
      row.querySelector('.att-save-btn').disabled=false;
    }));
    body.querySelectorAll('.att-save-btn').forEach(btn=>btn.addEventListener('click', ()=>{
      const row=body.querySelector(`tr[data-att-row="${btn.dataset.emp}"]`); if(!row) return;
      const empId=btn.dataset.emp; let lockedAtt=false;
    if([...row.querySelectorAll('.att-select')].some(s=>!s.disabled&&s.value!==(attCodeAt(s.dataset.ym,empId,s.dataset.day)||'')) && !confirm('التعديل اليدوي سيلغي أي إجراء أو خصم سابق في هذه الأيام. متابعة؟')) return;
      row.querySelectorAll('.att-select').forEach(sel=>{
        if(sel.disabled) return;
        const ymx=sel.dataset.ym, day=sel.dataset.day, code=sel.value;
        if(payPaidLock(ymx,empId)){ try{ sel.value=attCodeAt(ymx,empId,day)||''; }catch(_){} sel.disabled=true; lockedAtt=true; return; }
        attendance[ymx]=attendance[ymx]||{}; attendance[ymx][empId]=attendance[ymx][empId]||{};
        if(code && code!==attSystemCode(ymx,empId,day)) attendance[ymx][empId][day]=code; else delete attendance[ymx][empId][day];
        sel.disabled=true;
      });
      saveAttendance(); btn.disabled=true;
      const sums=attSummaryForCols(cols, empId); sums.work=attWorkDays(cols, empId);
      row.querySelectorAll('.sum-col').forEach(cell=>{ cell.textContent=sums[cell.dataset.sum]||0; });
      if(lockedAtt) payPaidLockToast(); else showToast('تم حفظ الحضور للموظف');
    }));
  }
  /* ===== تحديث الحضور التلقائي يومياً ===== */
  // «ح» تُحسب تلقائياً من تاريخ المباشرة حتى اليوم فقط؛ لذلك نُعيد رسم الكشف عند تغيّر التاريخ
  // (حتى لو ظلت الصفحة مفتوحة بعد منتصف الليل) وعند العودة للتبويب/النافذة.
  let attLastDay=todayISO();
  function attDailyTick(){
    const now=todayISO(); if(now===attLastDay) return;
    if(document.querySelector('#attBody .att-select:not([disabled])')) return;   // لا نقاطع تعديلاً جارياً
    const prevYm=attLastDay.slice(0,7); attLastDay=now;
    const hidden=document.getElementById('attMonth');
    if(hidden && attState.mode!=='custom' && !attState.calDate && hidden.value===prevYm) hidden.value=now.slice(0,7);   // انتقل للشهر الجديد إن كنت تعرض الشهر الحالي
    if(currentView==='attendance') renderAttendance();
    try{ if(currentView==='dashboard'||currentView==='reports') switchView(currentView); }catch(e){}
  }
  setInterval(attDailyTick, 60000);
  document.addEventListener('visibilitychange', ()=>{ if(!document.hidden) attDailyTick(); });
  window.addEventListener('focus', attDailyTick);
  document.getElementById('attPayrollAllBtn')?.addEventListener('click', ()=>openAttendanceSheet({list:attFilteredList(), cols:attColumns(), single:false}));
  document.getElementById('attMonth').addEventListener('change', renderAttendance);
  document.getElementById('attSearch').addEventListener('input', renderAttendance);
  document.getElementById('attRegionFilter').addEventListener('change', renderAttendance);
  document.getElementById('attProjectFilter').addEventListener('change', renderAttendance);
  document.getElementById('attEmpStatusFilter')?.addEventListener('change', renderAttendance);
  document.getElementById('attExportBtn')?.addEventListener('click', ()=>{
    const cols=attColumns();
    const headers=['الموظف','الكود','المنطقة','المشروع',...cols.map(c=>`${c.d}/${Number(c.ym.slice(5))}`),'دوام','حضور','غياب','تغطية','جزاء','راحات','إضافي','انسحاب','جمع'];
    const rows=employees.map(e=>{const s=attSummaryForCols(cols,e.id);return [e.fullname,e.empcode,e.region,e.project,...cols.map(c=>attLabel(e.id,c.iso,attCodeAt(c.ym,e.id,c.d)||'')),attWorkDays(cols,e.id),s['ح'],s['غ'],s['ط'],s['ج'],s['راحة'],s['ض'],s['س'],s['جمع']];});
    downloadCsv(cols.length?`attendance_${cols[0].iso}_${cols[cols.length-1].iso}.csv`:'attendance.csv',headers,rows);
  });

  /* ===== معاينة المسير (شاشة + طباعة + PDF + Excel) ===== */
  const PP_CSS = `
  .pp-paper{background:#fff;color:#111;direction:rtl;box-sizing:border-box;padding:16px 18px;font-family:'JF Flat Regular','JF Flat','Segoe UI',Tahoma,Arial,sans-serif;}
  .pp-paper.pay-paper{padding:16px 18px;font-family:'JF Flat Regular','JF Flat','Segoe UI',Tahoma,Arial,sans-serif;direction:rtl;color:#111;background:#fff}
  .pay-paper .pay-head{display:flex;align-items:flex-end;justify-content:space-between;gap:18px;border-bottom:2.5px solid #1f4e5a;padding-bottom:8px;margin-bottom:10px}
  .pay-paper .pay-title{font-size:23px;font-weight:800;color:#1f4e5a;white-space:nowrap;line-height:1.35}
  .pay-paper .pay-meta{display:flex;flex-wrap:wrap;gap:4px 18px;justify-content:flex-start;align-items:center;font-size:11.5px;color:#222;line-height:1.6}
  .pay-paper .pay-meta span{white-space:nowrap}
  .pay-paper .pay-table{width:100%;min-width:0;table-layout:auto;border-collapse:collapse;font-size:9px}
  .pay-paper .pay-table th,.pay-paper .pay-table td{border:1px solid #6b7780;padding:4px 5px;text-align:center;white-space:nowrap;overflow:visible;overflow-wrap:normal;word-break:keep-all;font-family:inherit;line-height:1.25;color:#111;background:#fff}
  .pay-paper .pay-table thead{display:table-header-group}
  .pay-paper .pay-table tr{page-break-inside:avoid}
  .pay-paper .pay-table thead tr.g th{background:#dfe9ed;color:#111;font-size:9px;font-weight:800;padding:5px 2px}
  .pay-paper .pay-table thead tr:not(.g) th{background:#dfe9ed;color:#111;font-size:8.5px;font-weight:800;line-height:1.25;padding:5px 2px}
  .pay-paper .pay-table tbody td{font-size:9px;height:24px}
  .pay-paper .pay-table tbody td.s{text-align:right;padding:4px 6px;font-weight:700;font-size:9.5px;white-space:nowrap;overflow-wrap:normal;word-break:keep-all;line-height:1.35}
  .pay-paper .pay-table tbody td.ptot,.pay-paper .pay-table tfoot td{background:#f1f5f6;font-weight:800}
  .pay-paper .pay-table tbody td.net{font-weight:800}
  .pay-paper .pay-table tfoot td{font-size:9px;padding:5px 2px}
  .pay-paper .pay-footnote{border-top:1px solid #6b7780;margin-top:8px;padding:7px 4px 0;font-size:10px;color:#333}
  .pay-paper .pay-signatures{display:flex;justify-content:space-around;gap:30px;margin-top:18px;font-size:11.5px;font-weight:700;text-align:center}
  .pay-paper .pay-signatures>div{flex:1}
  .pay-paper .pay-signatures i{display:block;margin:34px 16px 0;border-top:1px solid #444}
  .pp-title{font-size:17px;font-weight:800;text-align:center;margin:0;color:#0b2444}
  .pp-sub{font-size:10px;text-align:center;color:#333;margin:3px 0 8px}
  .pp-table{width:100%;table-layout:fixed;border-collapse:collapse;font-size:7.2px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .pp-table th,.pp-table td{border:1px solid #3d6aa3;padding:3px 3px;text-align:center;white-space:nowrap;overflow-wrap:normal;color:#fff;line-height:1.25;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .pp-table thead{display:table-header-group}
  .pp-table tr{page-break-inside:avoid}
  .pp-table .pg1{--g:#2c6db8;--h:#1f5596;--hl:#2b68b0;--b:#12335e;--t:#1c4a80}
  .pp-table .pg2{--g:#245ea6;--h:#194a86;--hl:#2360a0;--b:#0f2c53;--t:#18406f}
  .pp-table .pg3{--g:#1c4f8f;--h:#143f75;--hl:#1d5089;--b:#0c2444;--t:#15355e}
  .pp-table .pg4{--g:#174580;--h:#10366a;--hl:#184880;--b:#0a2140;--t:#143a68}
  .pp-table .pg5{--g:#133a6b;--h:#0d2d57;--hl:#0d2d57;--b:#081b36;--t:#081b36}
  .pp-table thead tr.g th{background:var(--g);font-size:9px;font-weight:800;padding:4px 1px}
  .pp-table thead tr:not(.g) th{background:var(--h);font-weight:700}
  .pp-table thead tr:not(.g) th.ptot{background:var(--hl)}
  .pp-table tbody td{background:var(--b);font-weight:600}
  .pp-table tbody td.ptot{background:var(--t);font-weight:800}
  .pp-table td.s{text-align:right;padding:3px 4px}
  .pp-table td.b{font-weight:700}
  .pp-table td.net{font-weight:800}
  .pp-table td.pg3{color:#ff6b6b;font-weight:700}
  .pp-table tfoot td{background:var(--t);font-weight:800;font-size:7.6px}
  .pp-table tfoot td[colspan]{background:#1c4a80;color:#fff}`;
  const ATT_SHEET_CSS = `
  .as-paper{color:#111 !important;background:#fff !important}
  .as-paper .as-head{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;border-bottom:2.5px solid #1f4e5a;padding-bottom:8px;margin-bottom:10px}
  .as-paper .as-title{font-size:23px;font-weight:800;color:#1f4e5a;white-space:nowrap}
  .as-paper .as-meta{display:flex;flex-wrap:wrap;gap:4px 20px;font-size:11.5px;color:#222;justify-content:flex-end}
  .as-paper .as-meta b{color:#1f4e5a}
  .as-paper .as-table{width:100%;min-width:0;border-collapse:collapse;table-layout:auto;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .as-paper .as-table th,.as-paper .as-table td{border:1px solid #6b7780;padding:4px 2px !important;text-align:center;overflow:visible;white-space:nowrap;font-size:9px !important;color:#111 !important;background:#fff;background-image:none !important;font-family:inherit}
  .as-paper .as-table thead{display:table-header-group}
  .as-paper .as-table tr{page-break-inside:avoid}
  .as-paper .as-table thead th{background:#dfe9ed !important;font-weight:800;font-size:8.5px !important;white-space:normal;line-height:1.25;padding:5px 1px !important}
  .as-paper .as-table tbody td{height:24px}
  .as-paper .as-table td.s{text-align:right;padding:4px 6px !important;font-weight:700;font-size:10px !important;white-space:nowrap}
  .as-paper .as-table td.j{font-weight:400;font-size:8px !important;color:#333 !important}
  .as-paper .as-table td.d{font-size:9px !important;font-weight:700}
  .as-paper .as-table td.sum{background:#f1f5f6 !important;font-weight:800;font-size:10.5px !important}
  .as-paper .as-table td.h{color:#146B54 !important}
  .as-paper .as-table td.a{background:#f8d9d5 !important;color:#a3261a !important}
  .as-paper .as-table td.p{background:#f6e0da !important;color:#8a3a22 !important}
  .as-paper .as-table td.w{background:#f2e2ee !important;color:#8e3a78 !important}
  .as-paper .as-table td.r{background:#fbf0d3 !important;color:#7a5c14 !important;font-size:7.5px !important}
  .as-paper .as-table td.c{background:#e3eaf5 !important;color:#2f5fa8 !important}
  .as-paper .as-table td.o{background:#ece8f8 !important;color:#5a3e9e !important}
  .as-paper .as-table td.e{background:#dcf3ee !important;color:#146b54 !important}
  .as-paper .as-table tr.as-grp td{background:#c9d9df !important;font-weight:800;font-size:11px !important;text-align:right;padding:5px 8px !important}
  .as-paper .as-table tr.as-tot td{background:#e6edf0 !important;font-weight:800;font-size:10.5px !important}
  .as-paper .as-table tr.as-leg td{text-align:right;border:none;border-top:1px solid #6b7780;padding:8px 4px 2px !important;font-size:10px !important;color:#333 !important;white-space:normal;background:#fff !important}
  .as-paper .as-table tr.as-sign td{border:none;padding:14px 4px 4px !important;background:#fff !important}
  .as-sig{display:flex;justify-content:space-around;gap:30px;font-size:11.5px;font-weight:700}
  .as-sig div{flex:1;text-align:center}
  .as-sig i{display:block;margin:34px 16px 0;border-top:1px solid #444}`;
  const ACT_SHEET_CSS = `
  .ac-paper{color:#111 !important;background:#fff !important;padding:28px 34px !important;font-size:13px;line-height:1.5}
  .ac-paper .ac-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;border-bottom:3px solid #1f4e5a;padding-bottom:10px;margin-bottom:14px}
  .ac-paper .ac-co{font-weight:800;font-size:14px;color:#1f4e5a;max-width:32%}
  .ac-paper .ac-title{font-weight:800;font-size:24px;color:#1f4e5a;text-align:center;flex:1}
  .ac-paper .ac-date{font-size:12px;text-align:left;min-width:32%;color:#222}
  .ac-paper .ac-band{background:#dfe9ed;border:1px solid #6b7780;padding:8px 12px;font-weight:800;font-size:15px;margin-bottom:-1px}
  .ac-paper .ac-grid{display:grid;grid-template-columns:1fr 1fr;border-top:1px solid #6b7780;border-right:1px solid #6b7780;margin-bottom:22px}
  .ac-paper .ac-cell{border-left:1px solid #6b7780;border-bottom:1px solid #6b7780;padding:8px 12px;min-height:44px}
  .ac-paper .ac-cell.full{grid-column:1 / -1}
  .ac-paper .ac-cell span{display:block;font-size:11px;color:#4a5a62;margin-bottom:2px}
  .ac-paper .ac-cell b{font-size:14px;font-weight:700;color:#111}
  .ac-paper .ac-cell.big b{font-size:17px;color:#a3261a}
  .ac-paper .ac-cell.notes{min-height:96px}
  .ac-paper .ac-sign{display:flex;gap:26px;margin-top:46px}
  .ac-paper .ac-sign div{flex:1;text-align:center;font-weight:700;font-size:13px}
  .ac-paper .ac-sign i{display:block;margin-top:44px;border-top:1px solid #444}`;
  const AS_CLS={'ح':'h','غ':'a','ج':'p','س':'w','راحة':'r','ط':'c','ض':'o','عيد':'e'};
  const AS_SUMS=[['الدوام',null],['حضور','ح'],['غياب','غ'],['تغطية','ط'],['جزاء','ج'],['راحات','راحة'],['إضافي','ض'],['انسحاب','س'],['جمع','جمع']];
  const PP_GROUPS=[['بيانات الموظف',4],['المستحقات (ريال)',11],['الخصومات (ريال)',10],['الصافي',1],['الإجراء الداخلي',1]];
  const PP_COLS=[
    {h:'م',k:r=>r.i,t:'i'},{h:'الاسم',k:r=>r.name,t:'s',w:25},{h:'المشروع',k:r=>r.location,t:'s',w:24},{h:'الوظيفة',k:r=>r.job,t:'s',w:16},
    {h:'اليوم',k:r=>r.p.day,t:'n'},{h:'الأساسي',k:r=>r.p.basic,t:'n',sum:1},{h:'بدل السكن',k:r=>r.p.housing,t:'n',sum:1},{h:'بدل المواصلات',k:r=>r.p.transport,t:'n',sum:1},{h:'بدلات أخرى',k:r=>r.p.otherAllow,t:'n',sum:1},
    {h:'الأجر الأخير',k:r=>r.p.monthlyGross,t:'n',sum:1,b:1,tot:1},{h:'إضافي',k:r=>r.p.overtime,t:'n',sum:1},{h:'تطبيق',k:r=>r.p.appAdd,t:'n',sum:1},{h:'تغطيات',k:r=>r.p.covAdd,t:'n',sum:1},{h:'مكافآت',k:r=>r.p.bonus,t:'n',sum:1},{h:'إجمالي الراتب',k:r=>r.p.totalEarned,t:'n',sum:1,b:1,tot:1},
    {h:'خصم عدم دوام',k:r=>r.p.nonWorkDed,t:'n',sum:1},{h:'تأمينات اجتماعية',k:r=>r.p.gosi,t:'n',sum:1},{h:'غيابات',k:r=>r.p.absence,t:'n',sum:1},{h:'جزاءات',k:r=>r.p.penalty,t:'n',sum:1},{h:'انسحاب',k:r=>r.p.withdrawal,t:'n',sum:1},
    {h:'البدلة',k:r=>r.p.uniform,t:'n',sum:1},{h:'الصحيفة',k:r=>r.p.newspaper,t:'n',sum:1},{h:'سلف',k:r=>r.p.advance,t:'n',sum:1},{h:'أخرى',k:r=>r.p.other,t:'n',sum:1},{h:'إجمالي الخصومات',k:r=>r.p.deduction,t:'n',sum:1,b:1,tot:1},{h:'صافي الراتب',k:r=>r.p.net,t:'n',sum:1,b:1,net:1,tot:1},
    {h:'إجراء داخلي',k:r=>[r.p.statusText,r.p.adjustment?.internalAction].filter(Boolean).join(' — '),t:'s',w:22}
  ];
  function ppNf(n){return(Math.round((Number(n)||0)*100)/100).toLocaleString('en-US',{minimumFractionDigits:0,maximumFractionDigits:2});}
  function ppFmt(col,v){return col.t==='n'?ppNf(v):(col.t==='i'?String(Number(v)||0):String(v==null?'':v));}
  // مجاميع أعمدة المسير حسب شرط: الكل / الموقوفين / غير الموقوفين
  function ppSumCols(rows,pred){ return PP_COLS.map(c=>c.sum?r2(rows.reduce((a,r)=>a+(pred(r)?(Number(c.k(r))||0):0),0)):null); }
  function buildPayrollModel(list,cols,single){
    const first=cols[0],last=cols[cols.length-1],isMonth=first.d===1&&first.ym===last.ym&&cols.length===daysInMonth(first.ym),periodLabel=isMonth?`شهر ${monthLabel(first.ym)}`:`الفترة من ${fmtDMY(first.iso)} إلى ${fmtDMY(last.iso)}`;
    const pfNow=document.getElementById('payrollProjectFilter')?.value||'',projs=pfNow?[pfNow]:[...new Set(list.map(e=>e.project).filter(Boolean))],scope=single?`الموظف: ${list[0].fullname||''}`:(projs.length===1?`المشروع: ${projs[0]}`:'كل المشاريع');
    const rows=list.flatMap((e,i)=>payDisplayParts(e,cols,payrollStatementForCols(e,cols),pfNow).map(x=>({i:i+1,name:e.fullname||'',location:x.label,job:e.jobtitle||'',p:x.p,empId:String(e.id)})));
    const totals=ppSumCols(rows,()=>true), heldTotals=ppSumCols(rows,r=>r.p.held), activeTotals=ppSumCols(rows,r=>!r.p.held), heldCount=new Set(rows.filter(r=>r.p.held).map(r=>r.empId)).size, empCount=new Set(rows.map(r=>r.empId)).size;
    const title=`${single?'مسير راتب':'مسير رواتب'} ${periodLabel}`,sub=`${scope} — من ${fmtDMY(first.iso)} إلى ${fmtDMY(last.iso)} — أساس الحساب ${payMonthDaysFor(cols)} يوم${single?'':` — عدد الموظفين: ${empCount}`} — تاريخ الإعداد: ${fmtDMY(todayISO())}`;
    const fileBase=`مسير_${single?(list[0].fullname||'موظف'):(projs.length===1?projs[0]:'كل_المشاريع')}_${isMonth?monthLabel(first.ym):fmtDMY(first.iso)+'_'+fmtDMY(last.iso)}`.replace(/[\\/:*?"<>|]/g,'-').replace(/\s+/g,'_');
    return {title,sub,rows,empCount,totals,heldTotals,activeTotals,heldCount,single,fileBase,cls:'pay-paper',monthDays:payMonthDaysFor(cols)};
  }
  // رقم مجموعة اللون لكل عمود (تدرج لوني حسب أقسام الجدول)
  function ppColGroups(){ const g=[]; PP_GROUPS.forEach(([t,n],gi)=>{ for(let k=0;k<n;k++) g.push(gi+1); }); return g; }
  function ppColgroup(){
    const n=PP_COLS.length, w=PP_COLS.map((c,i)=>i===0?1.8:i===1?14:i===2?13:i===3?7:i===n-1?7:(c.tot?3.6:3.0)), s=w.reduce((a,b)=>a+b,0);
    return '<colgroup>'+w.map(x=>`<col style="width:${(x/s*100).toFixed(3)}%">`).join('')+'</colgroup>';
  }
  function ppPaperHTML(m){
    const cg=ppColGroups();
    const meta=String(m.sub||'').split(' — ').map(x=>`<span>${escapeHtml(x)}</span>`).join('');
    let h=`<div class="pay-head"><div class="pay-title">${escapeHtml(m.title)}</div><div class="pay-meta">${meta}</div></div><table class="pp-table pay-table"><thead><tr class="g">`;
    PP_GROUPS.forEach(([t,n],gi)=>{ h+=`<th class="pg${gi+1}" colspan="${n}">${escapeHtml(t)}</th>`; });
    h+='</tr><tr>'+PP_COLS.map((c,i)=>`<th class="pg${cg[i]}${c.tot?' ptot':''}">${escapeHtml(c.h)}</th>`).join('')+'</tr></thead><tbody>';
    m.rows.forEach(r=>{ h+='<tr>'+PP_COLS.map((c,i)=>`<td class="pg${cg[i]} ${c.t==='s'?'s ':''}${c.b?'b ':''}${c.tot?'ptot ':''}${c.net?'net':''}">${escapeHtml(ppFmt(c,c.k(r)))}</td>`).join('')+'</tr>'; });
    if(!m.single){
      const footRow=(label,arr)=>`<tr><td colspan="5">${escapeHtml(label)}</td>`+PP_COLS.slice(5).map((c,i)=>`<td class="pg${cg[i+5]}${c.tot?' ptot':''}">${arr[i+5]==null?'':escapeHtml(ppFmt(c,arr[i+5]))}</td>`).join('')+'</tr>';
      h+='</tbody><tfoot>'+footRow(`الإجمالي — ${m.empCount} موظف`,m.totals)+(m.heldCount?footRow(`منهم موقوف (${m.heldCount})`,m.heldTotals)+footRow('الإجمالي بعد استبعاد الموقوفين',m.activeTotals):'')+'</tfoot>';
    } else h+='</tbody>';
    h+=`</table><div class="pay-footnote"><b>ملاحظات:</b> جميع المبالغ بالريال السعودي — أساس احتساب الشهر ${m.monthDays||''} يومًا (أيام الشهر الفعلية).${!m.single&&m.heldCount?`<br>الرواتب الموقوفة (${m.heldCount} موظف) تظهر في سطر الموظف وتدخل في «الإجمالي»، ولا تُرحَّل ولا تُصرف؛ والصف الأخير يبيّن الإجمالي بعد استبعادها.`:''}</div><div class="pay-signatures"><div>إعداد<i></i></div><div>مراجعة<i></i></div><div>اعتماد<i></i></div></div>`;
    return h;
  }
  function ppHTML(m){ return m.html ? m.html() : ppPaperHTML(m); }
  /* يقيس العرض الطبيعي للجدول (أسماء كاملة وأرقام كاملة على سطر واحد) ويضبط عرض الورقة عليه؛ إن زاد عن الصفحة يُصغَّر ليناسبها */
  function ppNaturalWidth(paper){
    paper.style.zoom=''; paper.style.width='max-content';
    return Math.ceil(Math.max(paper.scrollWidth,paper.getBoundingClientRect().width));
  }
  function ppSizePaper(paper,baseW){
    if(!paper||!paper.querySelector('table')) return baseW;
    const W=Math.max(baseW,ppNaturalWidth(paper));
    paper.style.width=W+'px'; paper.dataset.w=W; return W;
  }
  function ppDownloadBlob(blob,name){
    const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name; document.body.appendChild(a); a.click();
    setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },1500);
  }
  function ppPrint(m){
    const f=document.createElement('iframe'); f.style.cssText='position:fixed;left:-10000px;top:0;width:1200px;height:800px;border:0;';
    document.body.appendChild(f);
    const d=f.contentDocument; d.open();
    d.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${escapeHtml(m.title)}</title><style>${PP_CSS}${m.css||''} @page{size:${m.page||'A4 landscape'};margin:6mm} html,body{margin:0;background:#fff}</style></head><body><div class="pp-paper ${m.cls||''}">${ppHTML(m)}</div></body></html>`);
    d.close();
    setTimeout(()=>{
      try{
        const paper=d.querySelector('.pp-paper');
        if(paper&&paper.querySelector('table')){
          const land=!/portrait/i.test(m.page||'A4 landscape'), target=Math.floor(((land?297:210)-12)/25.4*96);
          const w=ppNaturalWidth(paper);
          if(w>target){ paper.style.width=w+'px'; paper.style.zoom=(target/w).toFixed(4); } else paper.style.width=target+'px';
        }
      }catch(e){}
      try{ f.contentWindow.focus(); f.contentWindow.print(); }catch(e){} setTimeout(()=>f.remove(),3000); },450);
  }
  async function ppDownloadPdf(m){
    if(!window.html2canvas || !(window.jspdf&&window.jspdf.jsPDF)){ showToast('مكتبة PDF غير محمّلة — تحقق من الاتصال بالإنترنت'); return; }
    let PAGE_W=1123, PAGE_H=794, M=14; const SC=2;
    const host=document.createElement('div'); host.className='pp-paper '+(m.cls||'');
    host.style.cssText=`position:fixed;left:-20000px;top:0;width:${PAGE_W}px;`; host.innerHTML=ppHTML(m); document.body.appendChild(host);
    PAGE_W=ppSizePaper(host,PAGE_W); PAGE_H=Math.round(PAGE_W*794/1123); M=14*PAGE_W/1123;
    try{
      const canvas=await html2canvas(host,{scale:SC,backgroundColor:'#ffffff',useCORS:true});
      const top0=host.getBoundingClientRect().top, rel=el=>{const r=el.getBoundingClientRect(); return {t:r.top-top0,b:r.bottom-top0};};
      const th=rel(host.querySelector('thead')), hh=th.b-th.t;
      const rows=[...host.querySelectorAll('tbody tr, tfoot tr')].map(rel);
      const pdf=new window.jspdf.jsPDF({orientation:'landscape',unit:'mm',format:'a4'});
      const put=(parts,first)=>{
        const H=parts.reduce((a,p)=>a+p.h,0), c=document.createElement('canvas'); c.width=canvas.width; c.height=Math.ceil(H*SC);
        const x=c.getContext('2d'); x.fillStyle='#fff'; x.fillRect(0,0,c.width,c.height);
        let y=0; parts.forEach(p=>{ x.drawImage(canvas,0,p.srcY*SC,canvas.width,p.h*SC,0,y*SC,canvas.width,p.h*SC); y+=p.h; });
        if(!first) pdf.addPage();
        pdf.addImage(c.toDataURL('image/jpeg',0.93),'JPEG',0,0,297,(H/PAGE_W)*297);
      };
      let i=0, first=true;
      while(i<rows.length){
        let j=i;
        if(first){ while(j+1<rows.length && rows[j+1].b<=PAGE_H-M) j++; put([{srcY:0,h:rows[j].b+1}],true); first=false; }
        else { while(j+1<rows.length && (rows[j+1].b-rows[i].t)+hh<=PAGE_H-2*M) j++; put([{srcY:th.t,h:hh},{srcY:rows[i].t,h:rows[j].b-rows[i].t+1}],false); }
        i=j+1;
      }
      if(first) put([{srcY:0,h:th.b+1}],true);
      pdf.save(m.fileBase+'.pdf');
    }catch(err){ console.error(err); showToast('تعذر إنشاء ملف PDF'); }
    finally{ host.remove(); }
  }
  async function ppDownloadXlsx(m){
    if(!window.JSZip){ showToast('مكتبة Excel غير محمّلة — تحقق من الاتصال بالإنترنت'); return; }
    const esc=t=>String(t==null?'':t).replace(/[<>&"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]));
    const colName=n=>{ let s=''; n++; while(n>0){ const r=(n-1)%26; s=String.fromCharCode(65+r)+s; n=Math.floor((n-1)/26); } return s; };
    const N=PP_COLS.length, rowsXml=[], merges=[];
    const sc=(r,c,t,st)=>`<c r="${colName(c)}${r}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${esc(t)}</t></is></c>`;
    const nc=(r,c,v,st)=>`<c r="${colName(c)}${r}" s="${st}"><v>${Number(v)||0}</v></c>`;
    const blank=(r,c,st)=>`<c r="${colName(c)}${r}" s="${st}"/>`;
    rowsXml.push(`<row r="1" ht="26" customHeight="1">${sc(1,0,m.title,1)}</row>`); merges.push(`A1:${colName(N-1)}1`);
    rowsXml.push(`<row r="2">${sc(2,0,m.sub,2)}</row>`); merges.push(`A2:${colName(N-1)}2`);
    let c0=0, g=''; PP_GROUPS.forEach(([t,n])=>{ g+=sc(3,c0,t,3); for(let k=1;k<n;k++) g+=blank(3,c0+k,3); if(n>1) merges.push(`${colName(c0)}3:${colName(c0+n-1)}3`); c0+=n; });
    rowsXml.push(`<row r="3" ht="20" customHeight="1">${g}</row>`);
    rowsXml.push(`<row r="4" ht="20" customHeight="1">${PP_COLS.map((c,i)=>sc(4,i,c.h,4)).join('')}</row>`);
    let r=5;
    m.rows.forEach(row=>{
      rowsXml.push(`<row r="${r}">${PP_COLS.map((c,i)=>{ const v=c.k(row); return c.t==='s'||c.t==='c' ? sc(r,i,v,5) : nc(r,i,v,c.t==='n'?7:6); }).join('')}</row>`); r++;
    });
    if(!m.single){
      const feet=[[`الإجمالي — ${m.empCount} موظف`,m.totals]]; if(m.heldCount){ feet.push([`منهم موقوف (${m.heldCount})`,m.heldTotals]); feet.push(['الإجمالي بعد استبعاد الموقوفين',m.activeTotals]); }
      feet.forEach(([lab,arr])=>{
        let t=sc(r,0,lab,8); for(let k=1;k<5;k++) t+=blank(r,k,8); merges.push(`A${r}:E${r}`);
        PP_COLS.forEach((c,i)=>{ if(i<5) return; t+= arr[i]==null ? blank(r,i,8) : nc(r,i,arr[i],c.t==='n'?10:9); });
        rowsXml.push(`<row r="${r}">${t}</row>`); r++;
      });
    }
    const colsXml=PP_COLS.map((c,i)=>`<col min="${i+1}" max="${i+1}" width="${c.w||(c.t==='n'?11:8)}" customWidth="1"/>`).join('');
    const sheet=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${colsXml}</cols><sheetData>${rowsXml.join('')}</sheetData><mergeCells count="${merges.length}">${merges.map(x=>`<mergeCell ref="${x}"/>`).join('')}</mergeCells><pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
    const bd='<border><left style="thin"><color rgb="FF6B7780"/></left><right style="thin"><color rgb="FF6B7780"/></right><top style="thin"><color rgb="FF6B7780"/></top><bottom style="thin"><color rgb="FF6B7780"/></bottom><diagonal/></border>';
    const xf=(num,font,fill,border,h,wrap)=>`<xf numFmtId="${num}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${h}" vertical="center"${wrap?' wrapText="1"':''}/></xf>`;
    const styles=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="3"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font><font><b/><sz val="14"/><name val="Arial"/></font></fonts><fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFC9D9DF"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE6EDF0"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEEF3F4"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>${bd}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="11">${xf(0,0,0,0,'center')}${xf(0,2,0,0,'center')}${xf(0,0,0,0,'center')}${xf(0,1,2,1,'center')}${xf(0,1,3,1,'center',1)}${xf(0,0,0,1,'right')}${xf(1,0,0,1,'center')}${xf(4,0,0,1,'center')}${xf(0,1,4,1,'center')}${xf(1,1,4,1,'center')}${xf(4,1,4,1,'center')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    const zip=new JSZip();
    zip.file('[Content_Types].xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
    zip.file('_rels/.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
    zip.file('xl/workbook.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets><sheet name="المسير" sheetId="1" r:id="rId1"/></sheets></workbook>');
    zip.file('xl/_rels/workbook.xml.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
    zip.file('xl/styles.xml',styles); zip.file('xl/worksheets/sheet1.xml',sheet);
    const blob=await zip.generateAsync({type:'blob',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    ppDownloadBlob(blob,m.fileBase+'.xlsx');
  }
  function closePayrollPreview(){
    document.getElementById('ppOverlay')?.remove(); document.removeEventListener('keydown',ppEsc);
    if(window.__ppResize){ window.removeEventListener('resize',window.__ppResize); document.removeEventListener('fullscreenchange',window.__ppResize); window.__ppResize=null; }
    try{ if(document.fullscreenElement) document.exitFullscreen(); }catch(e){}
  }
  /* ===== معاينة كشف الحضور والانصراف (للطباعة) ===== */
  function buildAttendanceSheetModel(list, cols, single){
    const first=cols[0], last=cols[cols.length-1];
    const isMonth = first.d===1 && first.ym===last.ym && cols.length===daysInMonth(first.ym);
    const periodLabel = isMonth ? `شهر ${monthLabel(first.ym)}` : `الفترة من ${fmtDMY(first.iso)} إلى ${fmtDMY(last.iso)}`;
    const effProj=e=>e.__relDays?e.__relProj:((e.__guestDays&&e.covProject)?e.covProject:(isReliefEmp(e)?'بديل راحات — متنقل':(e.project||'')));
    const sorted=[...list].sort((a,b)=>String(effProj(a)).localeCompare(String(effProj(b)),'ar') || String(a.fullname||'').localeCompare(String(b.fullname||''),'ar'));
    const projs=[...new Set(sorted.map(e=>effProj(e)).filter(Boolean))];
    const regions=[...new Set(sorted.map(e=>e.region).filter(Boolean))];
    const rows=sorted.map(e=>{ if(e.__relDays) return {e, project:effProj(e), sum:relRowSum(e,cols), work:relRowWork(e,cols), codes:cols.map(c=>relRowCode(e,c))}; const gd=e.__guestDays||null; return {e, project:effProj(e), sum:gd?{'ح':0,'غ':0,'ط':gd.size,'ج':0,'راحة':0,'ض':0,'س':0,'جمع':0}:attSummaryForCols(cols,e.id), work:gd?gd.size:attWorkDays(cols,e.id), codes:cols.map(c=>gd?(gd.has(c.iso)?'ط':''):(attCodeAt(c.ym,e.id,c.d)||''))}; });
    const meta=[['الفترة',`${fmtDMY(first.iso)} ← ${fmtDMY(last.iso)} (${cols.length} يوم)`]];
    if(single){ meta.unshift(['الحارس',`${sorted[0].fullname||''}${sorted[0].empcode?` (${sorted[0].empcode})`:''}`]); }
    meta.push(['المشروع', projs.length===1?projs[0]:(projs.length?'كل المشاريع':'—')]);
    if(regions.length===1) meta.push(['المنطقة',regions[0]]);
    if(!single) meta.push(['عدد الحراس',String(rows.length)]);
    meta.push(['تاريخ الإعداد',fmtDMY(todayISO())]);
    const fileBase=`كشف_حضور_${single?(sorted[0].fullname||'حارس'):(projs.length===1?projs[0]:'كل_المشاريع')}_${isMonth?monthLabel(first.ym):fmtDMY(first.iso)+'_'+fmtDMY(last.iso)}`.replace(/[\\/:*?"<>|]/g,'-').replace(/\s+/g,'_');
    const m={title:`كشف الحضور والانصراف — ${periodLabel}`, meta, rows, cols, single, multiProj:projs.length>1, fileBase, css:ATT_SHEET_CSS, cls:'as-paper', fit:true};
    m.html=()=>attSheetHTML(m);
    return m;
  }
  function attSheetHTML(m){
    const nd=m.cols.length, span=4+nd+AS_SUMS.length;
    const cross=m.cols.some(c=>c.ym!==m.cols[0].ym);
    let h=`<div class="as-head"><div class="as-title">${escapeHtml(m.title)}</div><div class="as-meta">${m.meta.map(([k,v])=>`<span><b>${escapeHtml(k)}:</b> ${escapeHtml(v)}</span>`).join('')}</div></div>`;
    h+=`<table class="as-table"><colgroup><col style="width:22px"><col><col><col>${m.cols.map(()=>'<col style="width:18px">').join('')}${AS_SUMS.map(()=>'<col style="width:34px">').join('')}</colgroup>`;
    h+='<thead><tr><th>م</th><th>اسم الحارس</th><th>الكود</th><th>الوظيفة</th>'
      + m.cols.map(c=>`<th>${c.d}${cross?`<br><span style="font-weight:400;font-size:7px">${c.ym.slice(5)}</span>`:''}</th>`).join('')
      + AS_SUMS.map(([t])=>`<th>${t}</th>`).join('')+'</tr></thead><tbody>';
    let lastProj=null, n=0; const totals=AS_SUMS.map(()=>0);
    const projCount={}; m.rows.forEach(r=>{ projCount[r.project]=(projCount[r.project]||0)+1; });
    m.rows.forEach(r=>{
      if(m.multiProj && r.project!==lastProj){ lastProj=r.project; n=0; h+=`<tr class="as-grp"><td colspan="${span}">المشروع: ${escapeHtml(r.project||'—')} — عدد الحراس: ${projCount[r.project]}</td></tr>`; }
      n++;
      h+=`<tr><td>${n}</td><td class="s">${escapeHtml(r.e.fullname||'')}</td><td>${escapeHtml(r.e.empcode||'')}</td><td class="s j">${escapeHtml(r.e.jobtitle||'')}</td>`
        + r.codes.map((k,j)=>`<td class="d ${AS_CLS[k]||''}">${escapeHtml(attLabel(r.e.id,m.cols[j].iso,k))}</td>`).join('')
        + AS_SUMS.map(([t,k],i)=>{ const v=k===null?r.work:(r.sum[k]||0); totals[i]+=v; return `<td class="sum">${v}</td>`; }).join('')+'</tr>';
    });
    if(!m.single) h+=`<tr class="as-tot"><td colspan="${4+nd}">الإجمالي</td>${totals.map(v=>`<td>${v}</td>`).join('')}</tr>`;
    h+=`<tr class="as-leg"><td colspan="${span}"><b>دليل الرموز:</b> ح = حضور &nbsp;|&nbsp; غ = غياب &nbsp;|&nbsp; ش = انكشاف &nbsp;|&nbsp; ج = جزاء &nbsp;|&nbsp; راحة &nbsp;|&nbsp; ط = تغطية &nbsp;|&nbsp; ض = إضافي &nbsp;|&nbsp; س = انسحاب &nbsp;|&nbsp; جمع &nbsp;|&nbsp; عيد &nbsp;|&nbsp; ق = تطبيق</td></tr>`;
    h+=`<tr class="as-sign"><td colspan="${span}"><div class="as-sig"><div>إعداد<i></i></div><div>مراجعة<i></i></div><div>اعتماد<i></i></div></div></td></tr>`;
    return h+'</tbody></table>';
  }
  function ensurePpStyle(){
    if(document.getElementById('ppStyle')) return;
    const st=document.createElement('style'); st.id='ppStyle';
    st.textContent=PP_CSS+ATT_SHEET_CSS+ACT_SHEET_CSS+`
    .pp-overlay{position:fixed;top:0;right:0;bottom:0;left:0;width:100vw;height:100vh;z-index:99999;background:#cfd8dc;display:flex;flex-direction:column;}
    .pp-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px 14px;background:var(--surface,#fff);border-bottom:1px solid var(--border,#ddd);}
    .pp-bar .pp-name{font-weight:800;margin-inline-end:auto;font-size:14px;}
    .pp-body{flex:1;overflow:auto;padding:8px;}
    .pp-body .pp-paper{width:1123px;margin:0 auto;box-shadow:0 8px 30px rgba(0,0,0,.35);border-radius:4px;}`;
    document.head.appendChild(st);
  }
  function ppFit(ov){
    const body=ov.querySelector('.pp-body'), paper=ov.querySelector('.pp-paper'); if(!body||!paper) return;
    const W=Number(paper.dataset.w)||1123;
    paper.style.zoom=Math.min(2.4,Math.max(.2,(body.clientWidth-16)/W));
  }
  function openAttendanceSheet({list, cols, single}){
    if(!list||!list.length){ showToast('لا يوجد موظفون لعرض الكشف'); return; }
    if(!cols||!cols.length){ showToast('حدد فترة صحيحة أولاً'); return; }
    ensurePpStyle(); closePayrollPreview();
    const m=buildAttendanceSheetModel(list, cols, !!single);
    const ov=document.createElement('div'); ov.className='pp-overlay'; ov.id='ppOverlay';
    ov.innerHTML=`<div class="pp-bar"><span class="pp-name">${escapeHtml(m.title)}</span>
      <button class="btn btn-sm btn-primary" data-pp="print">طباعة</button>
      <button class="btn btn-sm" data-pp="pdf">تنزيل PDF</button>
      <button class="btn btn-sm" data-pp="full">ملء الشاشة</button>
      <button class="btn btn-sm" data-pp="close">إغلاق</button></div>
      <div class="pp-body"><div class="pp-paper as-paper">${m.html()}</div></div>`;
    document.body.appendChild(ov);
    ppSizePaper(ov.querySelector('.pp-paper'),1123);
    ov.querySelector('[data-pp="print"]').onclick=()=>ppPrint(m);
    ov.querySelector('[data-pp="pdf"]').onclick=()=>ppDownloadPdf(m);
    ov.querySelector('[data-pp="close"]').onclick=closePayrollPreview;
    ov.querySelector('[data-pp="full"]').onclick=()=>{
      try{ if(document.fullscreenElement) document.exitFullscreen(); else (ov.requestFullscreen||ov.webkitRequestFullscreen).call(ov); }catch(e){}
    };
    window.__ppResize=()=>ppFit(ov); window.addEventListener('resize',window.__ppResize); document.addEventListener('fullscreenchange',window.__ppResize);
    ppFit(ov);
    document.addEventListener('keydown',ppEsc);
  }
  function ppEsc(ev){ if(ev.key==='Escape') closePayrollPreview(); }
  function openPayrollPreview({list, cols, single}){
    if(!list||!list.length){ showToast('لا يوجد موظفون لعرض المسير'); return; }
    if(!cols||!cols.length){ showToast('حدد فترة صحيحة أولاً'); return; }
    ensurePpStyle();
    closePayrollPreview();
    const m=buildPayrollModel(list, cols, !!single);
    const ov=document.createElement('div'); ov.className='pp-overlay'; ov.id='ppOverlay';
    ov.innerHTML=`<div class="pp-bar"><span class="pp-name">${escapeHtml(m.title)}</span>
      <button class="btn btn-sm btn-primary" data-pp="print">طباعة</button>
      <button class="btn btn-sm" data-pp="pdf">تنزيل PDF</button>
      <button class="btn btn-sm" data-pp="xlsx">تنزيل Excel</button>
      <button class="btn btn-sm" data-pp="full">ملء الشاشة</button>
      <button class="btn btn-sm" data-pp="close">إغلاق</button></div>
      <div class="pp-body"><div class="pp-paper ${m.cls||''}">${ppPaperHTML(m)}</div></div>`;
    document.body.appendChild(ov);
    ppSizePaper(ov.querySelector('.pp-paper'),1123);
    ov.querySelector('[data-pp="print"]').onclick=()=>ppPrint(m);
    ov.querySelector('[data-pp="pdf"]').onclick=()=>ppDownloadPdf(m);
    ov.querySelector('[data-pp="xlsx"]').onclick=()=>ppDownloadXlsx(m);
    ov.querySelector('[data-pp="close"]').onclick=closePayrollPreview;
    ov.querySelector('[data-pp="full"]').onclick=()=>{
      try{ if(document.fullscreenElement) document.exitFullscreen(); else (ov.requestFullscreen||ov.webkitRequestFullscreen).call(ov); }catch(e){}
    };
    // المسير يملأ عرض الشاشة كاملًا ويُعاد ضبطه عند تغيير الحجم أو ملء الشاشة
    window.__ppResize=()=>ppFit(ov); window.addEventListener('resize',window.__ppResize); document.addEventListener('fullscreenchange',window.__ppResize);
    ppFit(ov);
    document.addEventListener('keydown',ppEsc);
  }

  /* ===== penalties ===== */
  function refreshEmpSelect(selectEl, placeholder){
    selectEl.innerHTML = (placeholder ? `<option value="">${placeholder}</option>` : '') +
      employees.map(e=>`<option value="${e.id}">${escapeHtml(e.fullname)}</option>`).join('');
  }
  /* ===== إجراءات الموظفين: مشروع ← حارس ← إجراء من لائحة المشروع ===== */
  const actState={daysManual:false, amountManual:false};
  let actEditId=null; const penSel=new Set(); let penVisible=[];   // تعديل إجراء + تحديد الإجراءات للطباعة
  const $a=id=>document.getElementById(id);
  const ACT_OTHER='__other';
  function penaltyCodeForName(name){ return /انسحاب/.test(name) ? 'س' : (/غياب/.test(name) ? 'غ' : 'ج'); }
  function actProjectNames(){
    return [...new Set([...projects.map(p=>p.name),...employees.map(e=>e.project)].map(x=>String(x||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
  }
  function actEmp(){ return employees.find(e=>String(e.id)===String($a('p_emp')?.value)); }
  function actTypeName(){ const v=$a('p_type')?.value||''; return v===ACT_OTHER ? '' : v; }
  function actTypeText(){ const v=$a('p_type')?.value||''; return v===ACT_OTHER ? ($a('p_typeOther')?.value.trim()||'') : v; }
  function actRefreshProjects(){
    const sel=$a('p_project'); if(!sel) return;
    const cur=sel.value;
    const list=actProjectNames();
    sel.innerHTML='<option value="">اختر المشروع</option>'+list.map(n=>`<option value="${escapeAttr(n)}">${escapeHtml(n)}</option>`).join('');
    sel.value=cur;
  }
  function actRefreshEmps(){
    const sel=$a('p_emp'); if(!sel) return;
    const proj=$a('p_project')?.value||'', cur=sel.value;
    if(!proj){ sel.innerHTML='<option value="">اختر المشروع أولاً</option>'; return; }
    const all=employees.filter(e=>String(e.project||'')===proj || isReliefEmp(e));
    const list=all;
    sel.innerHTML=(all.length?'<option value="">اختر الحارس</option>':'<option value="">لا يوجد حراس مضافون على هذا المشروع</option>')
      + list.map(e=>`<option value="${escapeAttr(e.id)}">${escapeHtml(e.fullname||'')}${e.empcode?` — ${escapeHtml(e.empcode)}`:''}${isReliefEmp(e)?' — بديل راحات':''}</option>`).join('');
    sel.value=cur;
  }
  function actRefreshTypes(){
    const sel=$a('p_type'); if(!sel) return;
    const proj=$a('p_project')?.value||'', cur=sel.value;
    const list=proj?policyForProjectName(proj):[];
    sel.innerHTML='<option value="">اختر الإجراء</option>'+list.map(x=>`<option value="${escapeAttr(x.name)}">${escapeHtml(x.name)}</option>`).join('')+`<option value="${ACT_OTHER}">أخرى (يدوي)</option>`;
    sel.value=[...sel.options].some(o=>o.value===cur)?cur:'';
  }
  function actRenderPolicyPanel(){
    const box=$a('actPolicyPanel'); if(!box) return;
    const proj=$a('p_project')?.value||'';
    if(!proj){ box.innerHTML='<div class="act-policy-head">لائحة الجزاءات والخصومات<small>اختر المشروع لعرض لائحته</small></div>'; return; }
    const cur=actTypeName();
    box.innerHTML=`<div class="act-policy-head">${escapeHtml(proj)}<small>لائحة الجزاءات والخصومات</small></div>`
      + policyForProjectName(proj).map((x,i)=>`<div class="act-policy-row${x.name===cur?' active':''}" data-i="${i}"><span>${escapeHtml(x.name)}</span><b>${x.fixed?escapeHtml(ppNf(x.amount))+' ريال':escapeHtml(policyDaysText(x))}</b></div>`).join('');
  }
  function actSyncButtons(){
    const isOther=($a('p_type')?.value||'')===ACT_OTHER;
    const d=$a('p_daysPlus'), m=$a('p_amountPlus');
    if(d){ const on=actState.daysManual||isOther; d.classList.toggle('on',on); d.textContent=on&&!isOther?'−':'+'; d.disabled=isOther; d.title=on?'العودة لعدد الأيام من اللائحة':'تحديد عدد الأيام يدويًا'; }
    if(m){ m.classList.toggle('on',actState.amountManual); m.textContent=actState.amountManual?'−':'+'; m.title=actState.amountManual?'العودة للحساب من اللائحة':'تحديد المبلغ يدويًا'; }
    const other=$a('p_typeOtherWrap'); if(other) other.style.display=isOther?'':'none';
    { const c=$a('p_code')?.value||'', isAdd=ACT_ADD_CODES.includes(c), dl=$a('p_daysLbl'), ml=$a('p_amountLbl');
      if(dl) dl.textContent=isAdd?'عدد الأيام':'عدد أيام الخصم';
      if(ml) ml.textContent=isAdd?(c==='ض'?'قيمة الإضافي (ريال) — تُضاف للراتب':'قيمة التطبيق (ريال) — تُضاف للراتب'):'قيمة الخصم (ريال)'; }
  }
  function actFormRec(){
    const isOther=($a('p_type')?.value||'')===ACT_OTHER;
    const dEdit=actState.daysManual||isOther;
    const rec={project:$a('p_project')?.value||'', date:$a('p_date')?.value||'', code:$a('p_code')?.value||'ج', type:actTypeText(), days:$a('p_days')?.value||'', notes:$a('p_notes')?.value||'', manualDays:dEdit};
    if(actState.amountManual && $a('p_amount')?.value!=='') rec.manualAmount=Number($a('p_amount').value)||0;
    return rec;
  }
  function actionCalc(emp, rec){
    const code=rec.code||'ج', isDed=['غ','س','ج'].includes(code);
    const day=empDayRateOn(emp,rec.date);
    if(ACT_ADD_CODES.includes(code)){
      const man=rec.manualAmount!=null && rec.manualAmount!=='', hasD0=rec.days!=='' && rec.days!=null, d0=hasD0?(Number(rec.days)||0):1;
      const amt0=man ? (Number(rec.manualAmount)||0) : d0*day*actAddFactor(code);
      return {days:d0, amount:r2(amt0), item:null, isDed:false, isAdd:true,
        source: man ? 'مبلغ محدد يدويًا (يُضاف للراتب)' : (code==='ض' ? `إضافي: ${d0} يوم × أجر اليوم × ${OVERTIME_FACTOR} من راتب المشروع (يُضاف للراتب)` : `تطبيق: ${d0} يوم × أجر اليوم من راتب المشروع (يُضاف للراتب)`)};
    }
    const item=policyItemByName(policyForProjectName(rec.project||emp?.project), rec.type);
    let days, amount, source;
    const hasD=rec.days!=='' && rec.days!=null;
    if(rec.manualAmount!=null && rec.manualAmount!==''){ amount=Number(rec.manualAmount)||0; days=hasD?Number(rec.days):''; source='مبلغ محدد يدويًا'; }
    else if(rec.manualDays || !item){ days=hasD?(Number(rec.days)||0):(rec.id?1:0); amount=days*day; source=item?'عدد أيام محدد يدويًا':'تحديد يدوي'; }
    else { days=item.fixed?'':policyEffDays(item); amount=policyAmount(item,day); source='لائحة الجزاءات والخصومات لمشروع '+(rec.project||emp?.project||''); }
    return {days, amount:isDed?Math.round(amount*100)/100:0, item, source, isDed};
  }
  function actUpdateCalc(){
    const emp=actEmp(), proj=$a('p_project')?.value||'';
    const isOther=($a('p_type')?.value||'')===ACT_OTHER;
    const daysEl=$a('p_days'), amtEl=$a('p_amount'); if(!daysEl||!amtEl) return;
    const name=actTypeName();
    const item=name?policyItemByName(policyForProjectName(proj),name):null;
    const dEdit=actState.daysManual||isOther;
    const codeNow=$a('p_code')?.value||'ج', isAdd=ACT_ADD_CODES.includes(codeNow);
    daysEl.readOnly=!dEdit;
    if(!dEdit) daysEl.value=isAdd?'1':(item?(item.fixed?'':String(policyEffDays(item))):'');
    amtEl.readOnly=!actState.amountManual;
    if(!actState.amountManual){
      const code=$a('p_code')?.value||'ج', isDed=['غ','س','ج'].includes(code);
      const day=empDayRateOn(emp,$a('p_date')?.value);
      let amt=0; if(item && !dEdit) amt=policyAmount(item,day); else amt=(Number(daysEl.value)||0)*day;
      if(isAdd){ amt=(daysEl.value===''?1:(Number(daysEl.value)||0))*day*actAddFactor(code); amtEl.value=emp?String(Math.round(amt*100)/100):''; }
      else amtEl.value=(isDed && emp && (item||dEdit)) ? String(Math.round(amt*100)/100) : '';
    }
    const note=$a('p_calcNote');
    if(note){
      note.textContent = !proj ? '' : (actState.amountManual ? 'المبلغ محدد يدويًا' : (isAdd ? (codeNow==='ض' ? `إضافي: المبلغ = الأيام × أجر اليوم × ${OVERTIME_FACTOR} من راتب المشروع — يُضاف للراتب` : 'تطبيق: المبلغ = الأيام × أجر اليوم من راتب المشروع — يُضاف للراتب') : dEdit ? 'عدد الأيام محدد يدويًا — المبلغ = الأيام × أجر اليوم' : (item ? 'محسوب من لائحة مشروع '+proj : 'اختر الإجراء لتحديد أيام الخصم')))+(emp?` — أجر اليوم ${r2(empDayRateOn(emp,$a('p_date')?.value))} ريال (الراتب الإجمالي ÷ ${daysInMonth(String($a('p_date')?.value||currentMonthStr()).slice(0,7))} يوم)`:'');
    }
    actSyncButtons(); actRenderPolicyPanel(); if(typeof actBulkRender==='function') actBulkRender();
  }
  function actSyncEmpSearch(){ const es=$a('p_empSearch'); if(es){ const emp=actEmp(); es.value=emp?(emp.fullname||''):''; } }
  function actOnProject(){ const ps=$a('p_projSearch'); if(ps) ps.value=$a('p_project')?.value||''; actRefreshEmps(); actRefreshTypes(); actUpdateCalc(); actSyncEmpSearch(); }
  function actOnType(){
    const name=actTypeName();
    if(name) $a('p_code').value=penaltyCodeForName(name);
    actState.daysManual=false; actUpdateCalc();
  }
  function actResetForm(keep){
    ['p_date','p_notes','p_typeOther'].forEach(id=>{ const el=$a(id); if(el) el.value=''; });
    if($a('p_type')) $a('p_type').value=''; if($a('p_code')) $a('p_code').value='ج'; if($a('p_days')) $a('p_days').value=''; if($a('p_amount')) $a('p_amount').value='';
    actState.daysManual=false; actState.amountManual=false; actUpdateCalc();
  }

  /* ===== إجراء مجمع: نفس الإجراء لعدة حراس في مشروع واحد — يُسجَّل إجراء مستقل لكل حارس برقم دفعة واحد ===== */
  const actBulk={sel:new Set(), amt:{}, proj:''};
  function actBulkOn(){ return !!$a('p_bulk')?.checked; }
  function actBulkStoppedOn(e,date){
    if(e&&!isReliefEmp(e)&&projectClosedOn(e.project,date)) return true;
    if(!date) return false;
    return empStatusPeriods(e).some(p=>['stop','resign','settle'].includes(p.k) && p.from && stEff(p)<=date);
  }
  function actBulkEmps(){
    const proj=$a('p_project')?.value||'', date=$a('p_date')?.value||'';
    if(!proj) return [];
    return employees.filter(e=>String(e.project||'')===proj && !isReliefEmp(e) && !actBulkStoppedOn(e,date))
      .sort((a,b)=>String(a.fullname||'').localeCompare(String(b.fullname||''),'ar'));
  }
  function actBulkRecFor(emp, rec){
    const r={...rec}; const ov=actBulk.amt[String(emp.id)];
    if(ov!==undefined && ov!=='') r.manualAmount=Number(ov)||0;
    return r;
  }
  function actBulkAmount(emp, rec){
    const c=actionCalc(emp, actBulkRecFor(emp,rec));
    return {calc:c, amount:c.isAdd?c.amount:(c.isDed?c.amount:0)};
  }
  function actBulkSyncMode(){
    const on=actBulkOn();
    ['p_empSearch','p_emp'].forEach(id=>{ const f=$a(id)?.closest('.field'); if(f) f.style.display=on?'none':''; });
    const w=$a('p_bulkWrap'); if(w) w.hidden=!on;
    const emp=$a('p_emp'); if(emp) emp.required=!on;
    const b=$a('p_submitBtn'); if(b) b.textContent=on?'حفظ الإجراء المجمع':'إضافة إجراء';
    const v=$a('viewActionBtn'); if(v) v.style.display=on?'none':'';
    if(on) actBulkRender();
  }
  function actBulkRender(){
    const box=$a('p_bulkBox'); if(!box||!actBulkOn()) return;
    const proj=$a('p_project')?.value||'';
    if(proj!==actBulk.proj){ actBulk.sel.clear(); actBulk.amt={}; actBulk.proj=proj; }
    if(!proj){ box.innerHTML='<div class="act-calc-note">اختر المشروع لعرض حراسه.</div>'; return; }
    const list=actBulkEmps(), date=$a('p_date')?.value||'', rec=actFormRec();
    const ids=new Set(list.map(e=>String(e.id))); [...actBulk.sel].forEach(id=>{ if(!ids.has(id)) actBulk.sel.delete(id); });
    const qRaw=$a('p_bulkSearch')?.value||'', q=normalizeArabicSearch(qRaw);
    let total=0;
    const rows=list.map(e=>{
      const id=String(e.id), sel=actBulk.sel.has(id);
      const locked=!!date && payPaidLock(date.slice(0,7),e.id);
      const dup=!!date && (penalties||[]).some(p=>String(p.empId)===id && String(p.date||'').slice(0,10)===date);
      const {calc,amount}=actBulkAmount(e,rec);
      if(sel && !locked) total+=Number(amount)||0;
      const ov=actBulk.amt[id];
      const hide=q && !normalizeArabicSearch([e.fullname,e.empcode].join(' ')).includes(q);
      const warn=locked?'راتب الشهر مصروف — سيُستبعد':(dup?'له إجراء في نفس اليوم':'');
      return `<tr class="${sel?'is-sel':''}${locked?' is-off':''}" data-bulk-row="${escapeAttr(id)}"${hide?' style="display:none"':''}>
        <td><input type="checkbox" data-bulk-ck="${escapeAttr(id)}"${sel?' checked':''}${locked?' disabled':''}></td>
        <td><b>${escapeHtml(e.fullname||'')}</b></td><td class="mono">${escapeHtml(e.empcode||'—')}</td>
        <td class="mono">${escapeHtml(fmt(r2(empDayRateOn(e,date))))}</td>
        <td class="mono">${escapeHtml(String(calc.days===''||calc.days==null?'—':calc.days))}</td>
        <td><input type="number" min="0" step="0.01" data-bulk-amt="${escapeAttr(id)}" value="${ov!==undefined?escapeAttr(String(ov)):''}" placeholder="${escapeAttr(String(amount||0))}" title="اتركه فارغًا للحساب التلقائي، أو اكتب مبلغًا لهذا الحارس فقط"></td>
        <td class="act-bulk-warn">${escapeHtml(warn)}</td></tr>`;
    }).join('');
    const nSel=list.filter(e=>actBulk.sel.has(String(e.id))).length;
    box.innerHTML=`<div class="act-bulk-bar"><input type="search" id="p_bulkSearch" placeholder="بحث بالاسم أو الرقم الوظيفي" value="${escapeAttr(qRaw)}"><button type="button" class="btn btn-sm" data-bulk-all="1">تحديد الكل</button><button type="button" class="btn btn-sm" data-bulk-all="0">إلغاء الكل</button><span class="act-bulk-count">المحدد ${nSel} من ${list.length}</span></div>
      ${list.length?`<div class="act-bulk-scroll"><table class="act-bulk-table"><thead><tr><th></th><th>الحارس</th><th>الرقم</th><th>أجر اليوم</th><th>الأيام</th><th>المبلغ (ريال)</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="act-bulk-total">إجمالي المبالغ للمحددين: ${escapeHtml(fmt(r2(total)))} ريال</div>
      <small class="act-calc-note">المبلغ يُحسب لكل حارس حسب راتبه. لتعديل مبلغ حارس واحد اكتبه في خانته، واتركها فارغة للحساب التلقائي. المخالَص/الموقوف/المستقيل قبل التاريخ لا يظهر.</small>`
      :'<div class="act-calc-note">لا يوجد حراس على هذا المشروع في هذا التاريخ.</div>'}`;
  }
  $a('p_bulk')?.addEventListener('change', actBulkSyncMode);
  $a('p_date')?.addEventListener('change', ()=>{ if(actBulkOn()) actBulkRender(); });
  $a('p_bulkBox')?.addEventListener('click', ev=>{
    const all=ev.target.closest('[data-bulk-all]'); if(!all) return;
    const date=$a('p_date')?.value||'', q=normalizeArabicSearch($a('p_bulkSearch')?.value||'');
    actBulkEmps().forEach(e=>{
      if(q && !normalizeArabicSearch([e.fullname,e.empcode].join(' ')).includes(q)) return;
      if(all.dataset.bulkAll==='1'){ if(!(date && payPaidLock(date.slice(0,7),e.id))) actBulk.sel.add(String(e.id)); } else actBulk.sel.delete(String(e.id));
    });
    actBulkRender();
  });
  $a('p_bulkBox')?.addEventListener('change', ev=>{
    const ck=ev.target.closest('[data-bulk-ck]');
    if(ck){ if(ck.checked) actBulk.sel.add(ck.dataset.bulkCk); else actBulk.sel.delete(ck.dataset.bulkCk); actBulkRender(); return; }
    const am=ev.target.closest('[data-bulk-amt]');
    if(am){ if(am.value==='') delete actBulk.amt[am.dataset.bulkAmt]; else { actBulk.amt[am.dataset.bulkAmt]=am.value; actBulk.sel.add(am.dataset.bulkAmt); } actBulkRender(); }
  });
  $a('p_bulkBox')?.addEventListener('input', ev=>{
    if(ev.target.id!=='p_bulkSearch') return;
    const q=normalizeArabicSearch(ev.target.value||'');
    $a('p_bulkBox').querySelectorAll('tr[data-bulk-row]').forEach(tr=>{
      const e=employees.find(x=>String(x.id)===tr.dataset.bulkRow);
      tr.style.display=(!q || normalizeArabicSearch([e?.fullname,e?.empcode].join(' ')).includes(q))?'':'none';
    });
  });
  function actBulkSubmit(){
    const rec=actFormRec();
    if(!employeeEligibleForHR(emp)){ showToast('لا يمكن عمل إجراء: الموظف بدون عقد ومباشرة'); return; }
    if(actBulkStoppedOn(emp,rec.date)){ showToast('لا يمكن عمل إجراء: الموظف متوقف في هذا التاريخ'); return; }
if(projectClosedOn(rec.project,rec.date)){ showToast('المشروع منتهي في هذا التاريخ'); return; }
    if(!rec.project){ showToast('اختر المشروع'); return; }
    if(!rec.date){ showToast('اختر التاريخ'); return; }
    if(!rec.type) rec.type=ATT_CODE_LABELS[rec.code]||'';
    const list=actBulkEmps().filter(e=>actBulk.sel.has(String(e.id)));
    if(!list.length){ showToast('حدد حارسًا واحدًا على الأقل'); return; }
    const ym=rec.date.slice(0,7);
    const ok=list.filter(e=>!payPaidLock(ym,e.id)), locked=list.length-ok.length;
    if(!ok.length){ payPaidLockToast(); return; }
    const bad=ok.filter(e=>{ const r=actBulkRecFor(e,rec);
      if(ACT_ADD_CODES.includes(r.code)) return r.manualAmount==null && !(Number(r.days)>0);
      if(['غ','س','ج'].includes(r.code)) return r.manualAmount==null && !(Number(r.days)>0) && !(policyItemByName(policyForProjectName(r.project),r.type)?.fixed && !r.manualDays);
      return false; });
    if(bad.length){ showToast(ACT_ADD_CODES.includes(rec.code)?'حدد عدد الأيام أو المبلغ':'حدد عدد أيام الخصم أو المبلغ'); return; }
    const dups=ok.filter(e=>(penalties||[]).some(p=>String(p.empId)===String(e.id) && String(p.date||'').slice(0,10)===rec.date));
    if(!confirm(`تسجيل «${rec.type}» بتاريخ ${fmtDMY(rec.date)} لعدد ${ok.length} حارس في مشروع ${rec.project}؟`+(dups.length?`\n\nتنبيه: ${dups.length} منهم لهم إجراء مسجل في نفس اليوم:\n${dups.map(e=>e.fullname||'').join('، ')}`:'')+(locked?`\n\nسيُستبعد ${locked} حارس لأن راتب الشهر مصروف.`:''))) return;
    const batchId='b'+Date.now(), stamp=Date.now();
    ok.forEach((emp,i)=>{
      const r=actBulkRecFor(emp,rec);
      const out={id:'p'+stamp+'_'+i, empId:emp.id, project:r.project, date:r.date, code:r.code, type:r.type, days:r.days, notes:r.notes, batchId};
      if(r.manualDays) out.manualDays=true;
      if(r.manualAmount!=null) out.manualAmount=r.manualAmount;
      out.minuteNo=actMinuteNo(out,emp,true);
      penalties.push(out);
    });
    savePenalties();
    actBulk.sel.clear(); actBulk.amt={};
    renderPenalties();
    showToast(`تم تسجيل الإجراء لعدد ${ok.length} حارس`+(locked?` — استُبعد ${locked} (راتب مصروف)`:'')+' — اختر المشروع التالي إن أردت');
  }
  $a('p_project')?.addEventListener('change', actOnProject);
  $a('p_emp')?.addEventListener('change', ()=>{ actSyncEmpSearch(); actUpdateCalc(); });
  $a('p_type')?.addEventListener('change', actOnType);
  $a('p_code')?.addEventListener('change', ()=>{
    if(ACT_ADD_CODES.includes($a('p_code').value)){ if($a('p_type')) $a('p_type').value=''; if($a('p_typeOther')) $a('p_typeOther').value=''; actState.daysManual=false; }
    actUpdateCalc();
  });
  $a('p_days')?.addEventListener('input', actUpdateCalc);
  $a('p_amount')?.addEventListener('change', ()=>{ if(actBulkOn()) actBulkRender(); });
  $a('p_daysPlus')?.addEventListener('click', ()=>{ actState.daysManual=!actState.daysManual; actUpdateCalc(); if(actState.daysManual) $a('p_days').focus(); });
  $a('p_amountPlus')?.addEventListener('click', ()=>{ actState.amountManual=!actState.amountManual; if(!actState.amountManual) $a('p_amount').value=''; actUpdateCalc(); if(actState.amountManual) $a('p_amount').focus(); });
  $a('actPolicyPanel')?.addEventListener('click', ev=>{
    const row=ev.target.closest('.act-policy-row'); if(!row) return;
    const item=policyForProjectName($a('p_project').value)[Number(row.dataset.i)]; if(!item) return;
    $a('p_type').value=item.name; actOnType();
  });

  /* ===== عرض الإجراء (نموذج جاهز للطباعة) ===== */
  function buildActionSheetModel(emp, rec){
    const calc=actionCalc(emp, rec);
    const proj=rec.project||emp.project||'';
    const codeTxt=penCodeText(rec.code?rec:{...rec,code:'ج'});
    const daysTxt = calc.item && !rec.manualDays && !(rec.manualAmount!=null&&rec.manualAmount!=='') ? policyDaysText(calc.item) : (calc.days===''||calc.days==null ? '—' : String(calc.days)+' يوم');
    const amtTxt = (calc.isDed||calc.isAdd) ? ppNf(calc.amount)+' ريال' : '—';
    const cells=[
      ['اسم الحارس',emp.fullname||'—'],['الرقم الوظيفي',emp.empcode||'—'],
      ['الوظيفة',emp.jobtitle||'—'],['رقم الهوية',emp.idnum||'—'],
      ['المنطقة',emp.region||'—'],['تاريخ الإجراء',rec.date?fmtDMY(rec.date):'—'],
      ['نوع الإجراء',codeTxt],[calc.isAdd?'عدد الأيام':'أيام الخصم',daysTxt],
    ];
    const m={title:'نموذج إجراء موظف', page:'A4 portrait', paperW:794, css:ACT_SHEET_CSS, cls:'ac-paper',
      fileBase:`اجراء_${emp.fullname||'حارس'}_${rec.date||todayISO()}`.replace(/[\\/:*?"<>|]/g,'-').replace(/\s+/g,'_')};
    m.pdf=ppDownloadActionPdf;
    m.html=()=>`<div class="ac-head"><div class="ac-co">${escapeHtml(settings.company||'')}</div><div class="ac-title">نموذج إجراء موظف</div><div class="ac-date">تاريخ الإصدار: ${fmtDMY(todayISO())}</div></div>
      <div class="ac-band">المشروع: ${escapeHtml(proj||'—')}</div>
      <div class="ac-grid">${cells.map(([k,v])=>`<div class="ac-cell"><span>${escapeHtml(k)}</span><b>${escapeHtml(v)}</b></div>`).join('')}
        <div class="ac-cell full"><span>المخالفة / سبب الإجراء</span><b>${escapeHtml(rec.type||'—')}</b></div>
        <div class="ac-cell full big"><span>${calc.isAdd?'قيمة الإضافة (تُضاف للراتب)':'قيمة الخصم'}</span><b>${escapeHtml(amtTxt)}</b></div>
        <div class="ac-cell full"><span>أساس الحساب</span><b>${escapeHtml((calc.isDed||calc.isAdd)?calc.source:'إجراء لا يترتب عليه خصم')}</b></div>
        <div class="ac-cell full notes"><span>ملاحظات</span><b>${escapeHtml(rec.notes||'')}</b></div></div>
      <div class="ac-sign"><div>الحارس<i></i></div><div>مدير المشروع<i></i></div><div>الموارد البشرية<i></i></div></div>`;
    return m;
  }
  async function ppDownloadActionPdf(m){
    if(!window.html2canvas || !(window.jspdf&&window.jspdf.jsPDF)){ showToast('مكتبة PDF غير محمّلة — تحقق من الاتصال بالإنترنت'); return; }
    const host=document.createElement('div'); host.className='pp-paper '+(m.cls||'');
    host.style.cssText='position:fixed;left:-20000px;top:0;width:794px;'; host.innerHTML=m.html(); document.body.appendChild(host);
    try{
      const canvas=await html2canvas(host,{scale:2,backgroundColor:'#ffffff',useCORS:true});
      const pdf=new window.jspdf.jsPDF({orientation:'portrait',unit:'mm',format:'a4'});
      const mar=8, maxW=210-2*mar, maxH=297-2*mar;
      let w=maxW, h=canvas.height*w/canvas.width; if(h>maxH){ h=maxH; w=canvas.width*h/canvas.height; }
      pdf.addImage(canvas.toDataURL('image/jpeg',0.95),'JPEG',(210-w)/2,mar,w,h);
      pdf.save(m.fileBase+'.pdf');
    }catch(err){ console.error(err); showToast('تعذر إنشاء ملف PDF'); }
    finally{ host.remove(); }
  }
  /* رقم محضر الإجراء: رمز المنطقة_السنة-الشهر_تسلسل (مثال MAK_2026-10_00001) — تسلسل مستقل لإجراءات الموظفين، ويُحفظ مع الإجراء */
  function actMinuteNo(rec, emp, store){
    if(rec.minuteNo) return rec.minuteNo;
    const pr=projects.find(x=>String(x.name||'')===String(rec.project||emp?.project||''));
    const region=(pr&&pr.region)||emp?.region||'';
    const ym=(String(rec.date||'').slice(0,7)||todayISO().slice(0,7));
    const prefix=regionCode(region)+'_'+ym+'_';
    let max=0; (penalties||[]).forEach(x=>{ const t=String(x.minuteNo||''); if(t.startsWith(prefix)){ const m=t.slice(prefix.length).match(/^(\d{5})$/); if(m) max=Math.max(max,Number(m[1])); } });
    const no=prefix+String(max+1).padStart(5,'0');
    if(store) rec.minuteNo=no;
    return no;
  }
  function actionSheetPage(emp, rec, no){
    const calc=actionCalc(emp, rec);
    const proj=rec.project||emp.project||'';
    const pr=projects.find(x=>String(x.name||'')===String(proj));
    const region=(pr&&pr.region)||emp.region||'';
    const code=(rec.code&&ATT_CODES.includes(rec.code))?rec.code:(/انسحاب/.test(String(rec.type||''))?'س':'ج');
    const typeName=ATT_CODE_LABELS[code]||code;
    const daysTxt = calc.item && !rec.manualDays && !(rec.manualAmount!=null&&rec.manualAmount!=='') ? policyDaysText(calc.item) : (calc.days===''||calc.days==null ? '—' : String(calc.days)+' يوم');
    const amtTxt = (calc.isDed||calc.isAdd) ? ppNf(calc.amount)+' ريال' : '—';
    const d=String(rec.date||'').slice(0,10), dateTxt=d?`${covWeekday(d)} ${fmtDMY(d)}`:'';
    const day=empDayRateOn(emp,rec.date);
    const t1=`<table class="doc-mini-table"><tbody>
      <tr><th>رقم المحضر</th><td>${blank(no)}</td><th>تاريخ الإجراء</th><td>${blank(dateTxt)}</td></tr>
      <tr><th>اسم المشروع / الموقع</th><td>${blank(proj)}</td><th>المنطقة</th><td>${blank(region)}</td></tr></tbody></table>`;
    const t2=`<table class="doc-mini-table"><tbody>
      <tr><th>اسم الحارس</th><td><b>${blank(emp.fullname)}</b></td><th>الرقم الوظيفي</th><td>${blank(emp.empcode)}</td></tr>
      <tr><th>رقم الهوية / الإقامة</th><td>${blank(emp.idnum)}</td><th>الجنسية</th><td>${blank(emp.nationality)}</td></tr>
      <tr><th>المسمى الوظيفي</th><td>${blank(emp.jobtitle)}</td><th>الأجر اليومي (ريال)</th><td>${day?escapeHtml(ppNf(day)):blank('')}</td></tr></tbody></table>`;
    const t3=`<table class="doc-mini-table"><tbody>
      <tr><th>نوع الإجراء</th><td>${blank(typeName)}</td><th>${calc.isAdd?'عدد الأيام':'أيام الخصم'}</th><td>${blank(daysTxt==='—'?'':daysTxt)}</td></tr>
      <tr><th>المخالفة / سبب الإجراء</th><td colspan="3">${blank(rec.type)}</td></tr>
      <tr><th>أساس الحساب</th><td colspan="3">${escapeHtml((calc.isDed||calc.isAdd)?calc.source:'إجراء لا يترتب عليه خصم')}</td></tr>
      <tr><th>${calc.isAdd?'قيمة الإضافة (تُضاف للراتب)':'قيمة الخصم'}</th><td colspan="3"><b>${escapeHtml(amtTxt)}</b></td></tr></tbody></table>`;
    const box=(title,name)=>`<div class="cov-sign"><b>${title}</b><span>الاسم: ${name?`<u>${escapeHtml(name)}</u>`:'..............................'}</span><span>التوقيع: ..............................</span><span>التاريخ: ..............................</span></div>`;
    const sign=`<div class="cov-sign-row">${box('الحارس',emp.fullname)}${box('مدير المشروع','')}${box('الموارد البشرية','')}</div>`;
    const body=`<p>تقرر اتخاذ الإجراء الموضحة بياناته أدناه بحق الحارس${emp.fullname?` <b>${escapeHtml(emp.fullname)}</b>`:''}${proj?` في مشروع / موقع <b>${escapeHtml(proj)}</b>`:''}${dateTxt?` بتاريخ <b>${escapeHtml(dateTxt)}</b>`:''}، وفق البيانات التالية:</p>
      <h3 class="cov-h">بيانات الإجراء</h3>${t1}
      <h3 class="cov-h">بيانات الحارس</h3>${t2}
      <h3 class="cov-h">بيانات المخالفة والخصم</h3>${t3}
      <p class="cov-notes"><b>ملاحظات:</b> ${blank(rec.notes)}</p>
      <p>يقر الموقعون أدناه بصحة البيانات الواردة في هذا المحضر، وعليه جرى التوقيع.</p>
      ${sign}`;
    return covPageShell('محضر مخالفة / إجراء موظف',body);
  }
  function openActionSheet(emp, rec){
    closePayrollPreview();
    // إجراء محفوظ: يُثبَّت رقمه ويُحفظ، وإجراء غير محفوظ (معاينة): يُعرض الرقم المتوقع دون حجزه
    const orig=rec.id?penalties.find(x=>x.id===rec.id):null;
    let no;
    if(orig){ const had=!!orig.minuteNo; no=actMinuteNo(orig,emp,true); if(!had) savePenalties(); }
    else no=actMinuteNo(rec,emp,false);
    covMinFile=('محضر_اجراء_'+(emp.fullname||'حارس')+'_'+no).replace(/[\\/:*?"<>|]/g,'-').replace(/\s+/g,'_');
    covMinOpen(actionSheetPage(emp,rec,no),1,'محضر إجراء موظف — '+(emp.fullname||''));
  }
  $a('viewActionBtn')?.addEventListener('click', ()=>{
    const emp=actEmp();
    if(!$a('p_project').value){ showToast('اختر المشروع أولاً'); return; }
    if(!emp){ showToast('اختر الحارس أولاً'); return; }
    if(!actTypeText() && !($a('p_code').value)){ showToast('اختر الإجراء'); return; }
    openActionSheet(emp, actFormRec());
  });
  function penCodeText(p){
    const c = (p.code && ATT_CODES.includes(p.code)) ? p.code : (/انسحاب/.test(String(p.type||'')) ? 'س' : 'ج');
    const w = ATT_CODE_LABELS[c]||'';
    return w===c ? c : `${c} — ${w}`;
  }

  /* ===== بحث تلقائي (اقتراحات أسفل خانة البحث) في إجراءات الموظفين ===== */
  function actAutocomplete(inputId, getItems, onPick){
    const input=$a(inputId); if(!input || input._acReady) return; input._acReady=true;
    const wrap=input.parentElement; if(wrap) wrap.style.position='relative';
    const box=document.createElement('div'); box.className='act-suggest'; box.style.display='none'; wrap.appendChild(box);
    let items=[], active=-1;
    const hide=()=>{ box.style.display='none'; active=-1; };
    const paint=()=>{ [...box.querySelectorAll('.act-suggest-item')].forEach((el,i)=>el.classList.toggle('active',i===active)); };
    const pick=i=>{ const it=items[i]; if(!it) return; hide(); onPick(it); };
    const render=()=>{
      const q=input.value.trim().toLowerCase();
      if(!q){ hide(); return; }
      const all=getItems().filter(it=>it.hay.toLowerCase().includes(q));
      all.sort((a,b)=>(b.hay.toLowerCase().startsWith(q)?1:0)-(a.hay.toLowerCase().startsWith(q)?1:0));
      items=all.slice(0,40); active=-1;
      box.innerHTML=items.length?items.map((it,i)=>`<div class="act-suggest-item" data-i="${i}">${escapeHtml(it.label)}</div>`).join(''):'<div class="act-suggest-empty">لا توجد نتائج مطابقة</div>';
      box.style.display='';
    };
    input.addEventListener('input',render);
    input.addEventListener('focus',render);
    input.addEventListener('blur',()=>setTimeout(hide,160));
    input.addEventListener('keydown',ev=>{
      if(box.style.display==='none') return;
      if(ev.key==='ArrowDown'){ ev.preventDefault(); active=Math.min(items.length-1,active+1); paint(); }
      else if(ev.key==='ArrowUp'){ ev.preventDefault(); active=Math.max(0,active-1); paint(); }
      else if(ev.key==='Enter'){ if(active>=0){ ev.preventDefault(); pick(active); } else if(items.length===1){ ev.preventDefault(); pick(0); } }
      else if(ev.key==='Escape'){ hide(); }
    });
    box.addEventListener('mousedown',ev=>{ const el=ev.target.closest('.act-suggest-item'); if(!el) return; ev.preventDefault(); pick(Number(el.dataset.i)); });
  }
  actAutocomplete('p_projSearch', ()=>actProjectNames().map(n=>({label:n, hay:n, value:n})), it=>{
    const sel=$a('p_project'); if(!sel) return;
    if(![...sel.options].some(o=>o.value===it.value)) actRefreshProjects();
    sel.value=it.value; actOnProject();
  });
  actAutocomplete('p_empSearch', ()=>{
    const proj=$a('p_project')?.value||'';
    return employees.filter(e=>!proj || String(e.project||'')===proj).map(e=>({
      label:`${e.fullname||''}${e.empcode?` — ${e.empcode}`:''}${!proj&&e.project?` (${e.project})`:''}`,
      hay:`${e.fullname||''} ${e.empcode||''}`, value:e.id, project:e.project||''
    }));
  }, it=>{
    const ps=$a('p_project'); if(!ps) return;
    if(it.project && ps.value!==it.project){
      if(![...ps.options].some(o=>o.value===it.project)) actRefreshProjects();
      ps.value=it.project; actOnProject();
    }
    const es=$a('p_emp'); if(es){ es.value=it.value; }
    actSyncEmpSearch(); actUpdateCalc();
  });

  /* ===== قائمة كليك يمين على الموظف ===== */
  function empCtxClose(){ document.getElementById('empCtxMenu')?.remove(); }
  function empCtxAlert(msg){ showToast('⚠ تنبيه: '+msg); try{ alert('تنبيه: '+msg); }catch(_){} }
  function empCtxGo(view, after){ expandParentGroup(view); switchView(view); if(after) setTimeout(after,80); }
  const EMP_CTX = {
    // عقد الموظف: لو له عقد يفتح معاينته مباشرة، وإلا يروح لإنشاء عقد له
    contract(e){
      const c=employeeContractInfo(e.id).contract;
      if(c){ expandParentGroup('contracts'); openContractForEdit(e.id, c.id); setTimeout(()=>document.getElementById('contractSheet')?.scrollIntoView({behavior:'smooth',block:'start'}),120); return; }
      empCtxGo('contracts', ()=>{ const sel=document.getElementById('contract_emp'); if(sel){ sel.value=e.id; sel.dispatchEvent(new Event('change')); } });
    },
    // مباشرة الموظف: نفس المنطق
    comm(e){
      const r=employeeCommencementInfo(e);
      if(r){ openCommencementForRecord(r.id); return; }
      empCtxGo('commencements', ()=>{
        applyCommReadOnly(false);
        const ps=document.getElementById('comm_project'), es=document.getElementById('comm_employee');
        if(ps){ ps.value=e.project||''; ps.dispatchEvent(new Event('change')); }
        setTimeout(()=>{ if(es){ es.value=e.id; es.dispatchEvent(new Event('change')); } },60);
      });
    },
    profile(e){ openProfile(e.id); },
    addProject(e){ openAddProjectDialog(e); },
    project(e){
      const p=projects.find(x=>sameProjectName(x.name,e.project));
      if(!e.project){ empCtxAlert('الموظف غير مسجل على مشروع'); return; }
      if(!p){ empCtxAlert('لا يوجد مشروع محفوظ باسم «'+e.project+'»'); return; }
      showProjectView(p);
    },
    makeAction(e){
      empCtxGo('actions', ()=>{
        renderPenalties();
        const ps=$a('p_project'); if(ps){ if(e.project && ![...ps.options].some(o=>o.value===e.project)) actRefreshProjects(); ps.value=e.project||''; actOnProject(); }
        const es=$a('p_emp'); if(es){ es.value=e.id; }
        actSyncEmpSearch(); actUpdateCalc();
      });
    },
    previewAtt(e){
      if(!employeeEligibleForHR(e)){ empCtxAlert('لا يوجد حضور وانصراف لهذا الموظف: لا يوجد له عقد أو مباشرة (يظهر فقط ضمن التغطيات)'); return; }
      renderAttendance();
      openAttendanceSheet({list:[e], cols:attColumns(), single:true});
    },
    previewPayroll(e){
      if(!employeeEligibleForHR(e)){ empCtxAlert('لا يوجد مسير رواتب لهذا الموظف: لا يوجد له عقد أو مباشرة'); return; }
      const months=payrollAvailableMonths(), sel=document.getElementById('payrollMonth')?.value;
      const ym=months.includes(sel)?sel:months[0];
      if(!ym){ empCtxAlert('لا يوجد شهر حضور وانصراف متاح لإعداد مسير الرواتب'); return; }
      openPayrollPreview({list:[e], cols:monthCols(ym), single:true});
    }
  };
  function empCtxShow(x, y, e){
    empCtxClose();
    const hasContract=!!employeeContractInfo(e.id).contract;
    const hasComm=!!employeeCommencementInfo(e);
    const items=[
      {k:'contract', t:hasContract?'عقد الموظف (معاينة)':'عقد الموظف (عمل عقد)'},
      {k:'comm', t:hasComm?'مباشرة الموظف (معاينة)':'مباشرة الموظف (عمل مباشرة)'},
      {k:'profile', t:'عرض بيانات الموظف'},
      {k:'project', t:'عرض مشروع الموظف'},
      {k:'addProject', t:'إضافة على مشروع آخر'},
      {k:'makeAction', t:'عمل إجراء'},
      {k:'previewAtt', t:'معاينة الحضور والانصراف'},
      {k:'previewPayroll', t:'معاينة مسير الرواتب'}
    ];
    const m=document.createElement('div'); m.id='empCtxMenu'; m.className='emp-ctx-menu'; m.setAttribute('dir','rtl');
    m.innerHTML=`<div class="emp-ctx-head">${escapeHtml(e.fullname||'الموظف')}</div>`+items.map(i=>`<button type="button" class="emp-ctx-item" data-k="${i.k}">${escapeHtml(i.t)}</button>`).join('');
    document.body.appendChild(m);
    const w=m.offsetWidth, hgt=m.offsetHeight;
    m.style.left=Math.max(6,Math.min(x, window.innerWidth-w-6))+'px';
    m.style.top=Math.max(6,Math.min(y, window.innerHeight-hgt-6))+'px';
    m.addEventListener('click',ev=>{
      const b=ev.target.closest('.emp-ctx-item'); if(!b) return;
      empCtxClose(); EMP_CTX[b.dataset.k]?.(e);
    });
  }
  document.addEventListener('contextmenu', ev=>{
    const tr=ev.target.closest?.('#allEmployeesTableBody tr[data-id], #empTableBody tr[data-id], #attBody tr[data-att-row], #penaltyTableBody tr[data-emp], #reportTableBody tr[data-pay-row]');
    if(!tr) return;
    const id=tr.dataset.id||tr.dataset.attRow||tr.dataset.emp||tr.dataset.payRow;
    const emp=employees.find(x=>String(x.id)===String(id)); if(!emp) return;
    ev.preventDefault(); empCtxShow(ev.clientX, ev.clientY, emp);
  });
  document.addEventListener('click', ev=>{ if(!ev.target.closest?.('#empCtxMenu')) empCtxClose(); });
  document.addEventListener('keydown', ev=>{ if(ev.key==='Escape') empCtxClose(); });
  window.addEventListener('scroll', empCtxClose, true);
  window.addEventListener('resize', empCtxClose);

  /* ===== تعديل إجراء موجود (يُحمَّل في نفس النموذج ويُحفظ مكانه) ===== */
  function actEditUi(on){
    const b=$a('p_submitBtn'), c=$a('p_cancelEditBtn');
    if(b) b.textContent=on?'حفظ التعديل':(actBulkOn()?'حفظ الإجراء المجمع':'إضافة إجراء');
    if(c) c.hidden=!on;
    $a('penaltyForm')?.classList.toggle('is-editing',!!on);
  }
  function actEditCancel(){ actEditId=null; actEditUi(false); actResetForm(); }
  function actEnsureOption(sel,val,label){ if(sel && val!=='' && ![...sel.options].some(o=>o.value===String(val))){ const o=document.createElement('option'); o.value=String(val); o.textContent=label||String(val); sel.appendChild(o); } }
  function actEditLoad(p){
    const emp=employees.find(e=>String(e.id)===String(p.empId));
    if(!emp){ showToast('الموظف غير موجود'); return; }
    if(payPaidLock(String(p.date||'').slice(0,7),p.empId)){ payPaidLockToast(); return; }
    if($a('p_bulk')?.checked){ $a('p_bulk').checked=false; actBulkSyncMode(); }
    actEditId=p.id;
    const proj=p.project||emp.project||'';
    actRefreshProjects(); actEnsureOption($a('p_project'),proj,proj); $a('p_project').value=proj;
    actOnProject();
    actEnsureOption($a('p_emp'),emp.id,(emp.fullname||'')+(emp.empcode?' — '+emp.empcode:'')); $a('p_emp').value=String(emp.id);
    $a('p_date').value=String(p.date||'').slice(0,10);
    const ts=$a('p_type'), tv=String(p.type||'');
    if(tv && [...ts.options].some(o=>o.value===tv)){ ts.value=tv; if($a('p_typeOther')) $a('p_typeOther').value=''; }
    else if(tv){ ts.value=ACT_OTHER; if($a('p_typeOther')) $a('p_typeOther').value=tv; }
    else { ts.value=''; if($a('p_typeOther')) $a('p_typeOther').value=''; }
    $a('p_code').value=penRecCode(p);
    actState.daysManual=!!p.manualDays;
    actState.amountManual=(p.manualAmount!=null && p.manualAmount!=='');
    $a('p_days').value=(p.days==null?'':String(p.days));
    actUpdateCalc();
    if(actState.amountManual) $a('p_amount').value=String(p.manualAmount);
    $a('p_notes').value=p.notes||'';
    actSyncEmpSearch(); actSyncButtons();
    actEditUi(true);
    $a('penaltyForm')?.scrollIntoView({behavior:'smooth',block:'start'});
    showToast('تعديل الإجراء — عدّل البيانات ثم اضغط «حفظ التعديل»');
  }
  $a('p_cancelEditBtn')?.addEventListener('click',actEditCancel);
  $a('p_bulk')?.addEventListener('change',()=>{ if(actBulkOn() && actEditId) actEditCancel(); });

  /* ===== طباعة أكثر من إجراء: كل إجراء في صفحة، أو كلها في كشف واحد ===== */
  function penSelRefresh(){
    const n=penSel.size, c=$a('penSelCount'); if(c) c.textContent=n+' محدد';
    const head=$a('penSelHead');
    if(head){ const vis=penVisible.filter(id=>penSel.has(id)).length; head.checked=penVisible.length>0 && vis===penVisible.length; head.indeterminate=vis>0 && vis<penVisible.length; }
    ['penPrintSep','penPrintOne'].forEach(id=>{ const b=$a(id); if(b) b.disabled=!n; });
  }
  function penSelRecs(){
    return [...penSel].map(id=>penalties.find(x=>String(x.id)===String(id))).filter(Boolean)
      .sort((a,b)=>String(a.date||'').localeCompare(String(b.date||'')) || String((employees.find(e=>e.id===a.empId)||{}).fullname||'').localeCompare(String((employees.find(e=>e.id===b.empId)||{}).fullname||''),'ar'));
  }
  function penPrintSeparate(){
    const recs=penSelRecs(); if(!recs.length){ showToast('حدّد إجراءً واحداً على الأقل'); return; }
    closePayrollPreview();
    let changed=false; const pages=[]; let skipped=0;
    recs.forEach(p=>{
      const emp=employees.find(e=>e.id===p.empId); if(!emp){ skipped++; return; }
      const had=!!p.minuteNo, no=actMinuteNo(p,emp,true); if(!had) changed=true;
      pages.push(actionSheetPage(emp,{...p,project:p.project||emp.project},no));
    });
    if(changed) savePenalties();
    if(!pages.length){ showToast('لا يوجد موظفون للإجراءات المحددة'); return; }
    covMinFile='محاضر_اجراءات_'+todayISO();
    covMinOpen(pages.join(''),pages.length,'محاضر إجراءات موظفين ('+pages.length+')');
    if(skipped) showToast('تم تجاهل '+skipped+' إجراء لموظف محذوف');
  }
  function penSummaryPages(recs){
    const rows=recs.map((p,i)=>{
      const emp=employees.find(e=>e.id===p.empId)||{fullname:'موظف محذوف'};
      const rec={...p,project:p.project||emp.project};
      const calc=emp.id?actionCalc(emp,rec):{days:'',amount:0,item:null,isDed:false,isAdd:false};
      const manual=(p.manualAmount!=null&&p.manualAmount!=='')||p.manualDays;
      const daysTxt=(calc.item&&!manual)?policyDaysText(calc.item):(calc.days===''||calc.days==null?'—':String(calc.days)+' يوم');
      const amt=(calc.isDed||calc.isAdd)?calc.amount:0;
      return {i:i+1,emp,p,calc,daysTxt,amt,
        tr:`<tr><td>${i+1}</td><td class="s"><b>${escapeHtml(emp.fullname||'')}</b>${emp.empcode?`<br><small>${escapeHtml(emp.empcode)}</small>`:''}</td><td class="s">${escapeHtml(rec.project||'—')}</td><td class="d">${p.date?escapeHtml(fmtDMY(String(p.date).slice(0,10))):''}</td><td>${escapeHtml(penCodeText(p))}</td><td class="s">${escapeHtml(p.type||'')}</td><td>${escapeHtml(daysTxt)}</td><td class="d">${amt?(calc.isAdd?'+ ':'')+escapeHtml(ppNf(amt)):'—'}</td><td class="s">${escapeHtml(p.notes||'')}</td></tr>`};
    });
    const ded=rows.filter(r=>r.calc.isDed).reduce((a,r)=>a+r.amt,0), add=rows.filter(r=>r.calc.isAdd).reduce((a,r)=>a+r.amt,0);
    const PER=16, chunks=[]; for(let i=0;i<rows.length;i+=PER) chunks.push(rows.slice(i,i+PER));
    const head='<thead><tr><th>م</th><th>الموظف</th><th>المشروع</th><th>التاريخ</th><th>الإجراء</th><th>السبب</th><th>الأيام</th><th>المبلغ (ريال)</th><th>ملاحظات</th></tr></thead>';
    const box=t=>`<div class="cov-sign"><b>${t}</b><span>الاسم: ..............................</span><span>التوقيع: ..............................</span><span>التاريخ: ..............................</span></div>`;
    return chunks.map((ch,ci)=>{
      const last=ci===chunks.length-1;
      const foot=last?`<tfoot><tr><td colspan="7" class="s"><b>إجمالي الخصومات</b></td><td colspan="2" class="d"><b>${escapeHtml(ppNf(ded))} ريال</b></td></tr>${add?`<tr><td colspan="7" class="s"><b>إجمالي الإضافات</b></td><td colspan="2" class="d"><b>+ ${escapeHtml(ppNf(add))} ريال</b></td></tr>`:''}</tfoot>`:'';
      const body=`<p>كشف بالإجراءات المتخذة بحق الموظفين الموضحة بياناتهم أدناه (${rows.length} إجراء)${chunks.length>1?` — صفحة ${ci+1} من ${chunks.length}`:''}.</p>
        <table class="doc-mini-table pen-sum">${head}<tbody>${ch.map(r=>r.tr).join('')}</tbody>${foot}</table>
        ${last?`<p>يقر الموقعون أدناه بصحة البيانات الواردة في هذا الكشف، وعليه جرى التوقيع.</p><div class="cov-sign-row">${box('إعداد')}${box('مدير المشروع')}${box('الموارد البشرية')}</div>`:''}`;
      return covPageShell('كشف إجراءات موظفين',body);
    });
  }
  function penPrintOnePage(){
    const recs=penSelRecs(); if(!recs.length){ showToast('حدّد إجراءً واحداً على الأقل'); return; }
    closePayrollPreview();
    const pages=penSummaryPages(recs);
    covMinFile='كشف_اجراءات_'+todayISO();
    covMinOpen(pages.join(''),pages.length,'كشف إجراءات موظفين ('+recs.length+' إجراء)');
  }
  $a('penPrintSep')?.addEventListener('click',penPrintSeparate);
  $a('penPrintOne')?.addEventListener('click',penPrintOnePage);
  $a('penSelAll')?.addEventListener('click',()=>{ penVisible.forEach(id=>penSel.add(id)); renderPenalties(); });
  $a('penSelNone')?.addEventListener('click',()=>{ penSel.clear(); renderPenalties(); });
  $a('penSelHead')?.addEventListener('change',ev=>{ penVisible.forEach(id=>{ if(ev.target.checked) penSel.add(id); else penSel.delete(id); }); renderPenalties(); });
  $a('penaltyTableBody')?.addEventListener('change',ev=>{
    const cb=ev.target.closest('input[data-pen-sel]'); if(!cb) return;
    const id=String(cb.dataset.penSel); if(cb.checked) penSel.add(id); else penSel.delete(id);
    cb.closest('tr')?.classList.toggle('is-sel',cb.checked); penSelRefresh();
  });
  document.getElementById('penFilterMonth')?.addEventListener('change',()=>renderPenalties());
  document.getElementById('penFilterProject')?.addEventListener('change',()=>renderPenalties());
  ['penFilterStatus','penFilterType'].forEach(id=>document.getElementById(id)?.addEventListener('change',()=>renderPenalties()));
  document.getElementById('penFilterSearch')?.addEventListener('input',()=>renderPenalties());
  function renderPenalties(){
    if($a('p_project')){ actRefreshProjects(); actRefreshEmps(); actRefreshTypes(); actUpdateCalc(); }
    const body = document.getElementById('penaltyTableBody');
    // فلاتر الشهر والمشروع (القيم المتاحة من الإجراءات المسجلة نفسها)
    const fmSel=document.getElementById('penFilterMonth'), fpSel=document.getElementById('penFilterProject');
    const penProj=p=>String(p.project||employees.find(e=>e.id===p.empId)?.project||'').trim();
    if(fmSel&&fpSel){
      const mv=fmSel.value, pv=fpSel.value;
      const months=[...new Set(penalties.map(p=>String(p.date||'').slice(0,7)).filter(m=>/^\d{4}-\d{2}$/.test(m)))].sort().reverse();
      const projs=[...new Set(penalties.map(penProj).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
      fmSel.innerHTML='<option value="">كل الأشهر</option>'+months.map(m=>`<option value="${escapeAttr(m)}">${escapeHtml(monthLabel(m))}</option>`).join('');
      fpSel.innerHTML='<option value="">كل المشاريع</option>'+projs.map(x=>`<option value="${escapeAttr(x)}">${escapeHtml(x)}</option>`).join('');
      fmSel.value=months.includes(mv)?mv:''; fpSel.value=projs.includes(pv)?pv:'';
    }
    { const stSel=document.getElementById('penFilterStatus'), tySel=document.getElementById('penFilterType');
      if(stSel&&tySel){
        const sv=stSel.value, tv=tySel.value;
        const codes=ATT_CODES.filter(k=>penalties.some(p=>penRecCode(p)===k));
        const types=[...new Set(penalties.map(p=>String(p.type||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
        stSel.innerHTML='<option value="">كل الحالات</option>'+codes.map(k=>`<option value="${escapeAttr(k)}">${escapeHtml(ATT_CODE_LABELS[k]&&ATT_CODE_LABELS[k]!==k?k+' = '+ATT_CODE_LABELS[k]:k)}</option>`).join('');
        tySel.innerHTML='<option value="">كل الأسباب</option>'+types.map(x=>`<option value="${escapeAttr(x)}">${escapeHtml(x)}</option>`).join('');
        stSel.value=codes.includes(sv)?sv:''; tySel.value=types.includes(tv)?tv:'';
      } }
    const fM=fmSel?.value||'', fP=fpSel?.value||'', fS=document.getElementById('penFilterStatus')?.value||'', fT=document.getElementById('penFilterType')?.value||'';
    const fQ=normalizeArabicSearch(document.getElementById('penFilterSearch')?.value||'');
    const sorted = penalties.filter(p=>{
      if(fM&&String(p.date||'').slice(0,7)!==fM) return false;
      if(fP&&penProj(p)!==fP) return false;
      const emp=employees.find(e=>e.id===p.empId);
      if(fQ && !normalizeArabicSearch([emp?.fullname,emp?.empcode].join(' ')).includes(fQ)) return false;
      if(fS && penRecCode(p)!==fS) return false;
      if(fT && String(p.type||'').trim()!==fT) return false;
      return true;
    }).sort((a,b)=>(b.date||'').localeCompare(a.date||''));
    { const c=document.getElementById('penFilterCount'); if(c) c.textContent=(fM||fP||fS||fT||fQ)?`${sorted.length} من ${penalties.length} إجراء`:`${sorted.length} إجراء`; }
    body.innerHTML = sorted.map(p=>{
      const emp = employees.find(e=>e.id===p.empId);
      const pcode = penRecCode(p);
      const recInfo = emp ? recordPolicyAmount(emp, p, pcode, empDayRateOn(emp,p.date), policyForProjectName(p.project||emp.project)) : {amount:0,item:null};
      const penAmount = (emp && ['غ','س','ج'].includes(pcode)) ? recInfo.amount : 0;
      const addAmt = (emp && ACT_ADD_CODES.includes(pcode)) ? recordAddAmount(p, pcode, empDayRateOn(emp,p.date)) : 0;
      const manual = (p.manualAmount!=null && p.manualAmount!=='') || p.manualDays;
      const daysText = (!manual && recInfo.item) ? policyDaysText(recInfo.item) : (p.days??'');
      return `<tr data-emp="${escapeAttr(p.empId)}"${penSel.has(String(p.id))?' class="is-sel"':''}>
        <td class="pen-ck"><input type="checkbox" data-pen-sel="${escapeAttr(p.id)}"${penSel.has(String(p.id))?' checked':''} title="تحديد للطباعة"></td>
        <td>${escapeHtml(emp ? emp.fullname : 'موظف محذوف')}</td>
        <td>${escapeHtml(p.project||emp?.project||'—')}</td>
        <td class="mono pen-date">${escapeHtml(p.date?fmtDMY(String(p.date).slice(0,10)):'')}</td>
        <td><b>${escapeHtml(penCodeText(p))}</b>${p.batchId?'<span class="pill-batch" title="ضمن إجراء مجمع">مجمع</span>':''}</td>
        <td>${escapeHtml(p.type||'')}</td>
        <td class="mono">${escapeHtml(String(daysText))}${manual?' <small>(يدوي)</small>':''}</td>
        <td class="mono">${penAmount?escapeHtml(fmt(penAmount)):(addAmt?`<span style="color:#067647;font-weight:700">+ ${escapeHtml(fmt(addAmt))}</span>`:'—')}</td>
        <td>${escapeHtml(p.notes||'')}</td>
        <td style="white-space:nowrap"><button class="btn btn-sm btn-ghost" data-edit="${p.id}" title="تعديل الإجراء">تعديل</button> <button class="btn btn-sm btn-ghost" data-show="${p.id}" title="عرض الإجراء">عرض</button> <button class="btn icon-btn btn-ghost btn-danger" data-del="${p.id}" title="حذف">✕</button>${p.batchId?` <button class="btn btn-sm btn-ghost btn-danger" data-delbatch="${escapeAttr(p.batchId)}" title="حذف كل إجراءات هذه الدفعة المجمعة">حذف الدفعة</button>`:''}</td>
      </tr>`;
    }).join('') || '<tr><td colspan="10" class="empty-note">'+((fM||fP||fS||fT||fQ)?'لا توجد إجراءات مطابقة للفلتر.':'لا توجد جزاءات مسجلة.')+'</td></tr>';
    penVisible=sorted.map(p=>String(p.id)); penSelRefresh();
    body.querySelectorAll('[data-edit]').forEach(btn=>btn.addEventListener('click',()=>{
      const p=penalties.find(x=>x.id===btn.dataset.edit); if(p) actEditLoad(p);
    }));
    body.querySelectorAll('[data-show]').forEach(btn=>btn.addEventListener('click',()=>{
      const p=penalties.find(x=>x.id===btn.dataset.show); const emp=p&&employees.find(e=>e.id===p.empId);
      if(!emp){ showToast('الموظف غير موجود'); return; }
      openActionSheet(emp,{...p, project:p.project||emp.project});
    }));
    body.querySelectorAll('[data-del]').forEach(btn=>{
      btn.addEventListener('click', ()=>{
        { const pp=penalties.find(x=>x.id===btn.dataset.del); if(pp&&payPaidLock(String(pp.date||'').slice(0,7),pp.empId)){ payPaidLockToast(); return; } }
        if(confirm('هل تريد حذف هذا الجزاء؟')){
          penalties = penalties.filter(p=>p.id!==btn.dataset.del);
          savePenalties(); renderPenalties();
        }
      });
    });
    body.querySelectorAll('[data-delbatch]').forEach(btn=>btn.addEventListener('click', ()=>{
      const bid=btn.dataset.delbatch, all=penalties.filter(x=>x.batchId===bid);
      const keep=all.filter(x=>payPaidLock(String(x.date||'').slice(0,7),x.empId));
      const del=all.length-keep.length;
      if(!del){ payPaidLockToast(); return; }
      if(!confirm(`حذف ${del} إجراء من هذه الدفعة المجمعة؟`+(keep.length?`\n(${keep.length} لن تُحذف لأن راتب شهرها مصروف)`:''))) return;
      const keepIds=new Set(keep.map(x=>x.id));
      penalties=penalties.filter(x=>x.batchId!==bid || keepIds.has(x.id));
      savePenalties(); renderPenalties(); showToast(`تم حذف ${del} إجراء`);
    }));
  }
  document.getElementById('penaltyForm').addEventListener('submit', (ev)=>{
    ev.preventDefault();
    if(actBulkOn()){ actBulkSubmit(); return; }
    const emp=actEmp();
    if(!$a('p_project').value){ showToast('اختر المشروع'); return; }
    if(!emp){ showToast('اختر الموظف'); return; }
    const rec=actFormRec();
    if(payPaidLock(String(rec.date||'').slice(0,7),emp.id)){ payPaidLockToast(); return; }
    if(!rec.type) rec.type=ATT_CODE_LABELS[rec.code]||'';
    if(ACT_ADD_CODES.includes(rec.code) && rec.manualAmount==null && !(Number(rec.days)>0)){ showToast('حدد عدد الأيام أو المبلغ'); return; }
    if(['غ','س','ج'].includes(rec.code) && rec.manualAmount==null && !(Number(rec.days)>0) && !(policyItemByName(policyForProjectName(rec.project),rec.type)?.fixed && !rec.manualDays)){
      showToast('حدد عدد أيام الخصم أو المبلغ'); return;
    }
    if(actEditId){
      const idx=penalties.findIndex(x=>x.id===actEditId);
      if(idx>=0){
        const orig=penalties[idx];
        if(payPaidLock(String(orig.date||'').slice(0,7),orig.empId)){ payPaidLockToast(); return; }
        const upd={...orig, empId:emp.id, project:rec.project, date:rec.date, code:rec.code, type:rec.type, days:rec.days, notes:rec.notes};
        if(rec.manualDays) upd.manualDays=true; else delete upd.manualDays;
        if(rec.manualAmount!=null) upd.manualAmount=rec.manualAmount; else delete upd.manualAmount;
        penalties[idx]=upd; savePenalties();
        actEditCancel(); renderPenalties(); showToast('تم تعديل الإجراء');
        return;
      }
      actEditId=null; actEditUi(false);
    }
    const out={id:'p'+Date.now(), empId:emp.id, project:rec.project, date:rec.date, code:rec.code, type:rec.type, days:rec.days, notes:rec.notes};
    if(rec.manualDays) out.manualDays=true;
    if(rec.manualAmount!=null) out.manualAmount=rec.manualAmount;
    out.minuteNo=actMinuteNo(out,emp,true);   // رقم المحضر التسلسلي
    penalties.push(out);
    savePenalties();
    actResetForm();
    renderPenalties();
    showToast(ACT_ADD_CODES.includes(rec.code)?'تم تسجيل الإجراء — المبلغ سيُضاف للراتب':'تم تسجيل الجزاء');
  });
  function renderAttendanceAndPenalties(){ renderAttendance(); renderPenalties(); }

  /* ===== coverage ===== */
  const SA_BANKS = {
    '01':'البنك المركزي السعودي','05':'مصرف الإنماء','10':'البنك الأهلي السعودي','15':'بنك البلاد','20':'بنك الرياض','30':'البنك العربي الوطني','36':'بنك D360','40':'مجموعة سامبا المالية (رمز سابق)','45':'البنك السعودي الأول (SAB)','50':'البنك السعودي الأول (رمز سابق)','55':'البنك السعودي الفرنسي','60':'بنك الجزيرة','65':'البنك السعودي للاستثمار','71':'بنك البحرين الوطني','72':'بنك قطر الوطني','75':'بنك الكويت الوطني','76':'بنك مسقط','78':'بنك إس تي سي','79':'المصرف الأهلي العراقي','80':'مصرف الراجحي','81':'دويتشه بنك','82':'بنك باكستان','83':'بنك الدولة الهندي','84':'بنك زراعات التركي','85':'بي إن بي باريبا','86':'جي بي مورغان تشيس','87':'البنك الصناعي والتجاري الصيني','88':'بنك ميتسوبيشي UFJ','89':'كريدي سويس','90':'بنك الخليج الدولي','91':'ستاندرد تشارترد','92':'بنك صحار الدولي','93':'بنك فيجن','95':'بنك الإمارات دبي الوطني'
  };
  const DEFAULT_COV_SHIFTS=['الأولى','الثانية','الثالثة'];
  function coverageShifts(){
    const a=Array.isArray(settings?.coverageShifts)?settings.coverageShifts:[];
    return [...new Set([...DEFAULT_COV_SHIFTS,...a.map(x=>String(x||'').trim()).filter(Boolean)])];
  }
  function saveCoverageSettings(){ persistCloud(); }
  function renderCoverageGuardOptions(selected=''){
    const el=document.getElementById('c_guard'); if(!el)return;
    const manual=(coverage||[]).filter(c=>c.guardType==='manual'&&c.guardName).map(c=>({id:c.guardId||('manual:'+c.guardName),name:c.guardName}));
    const map=new Map();
    employees.forEach(e=>{ if(e?.id && e?.fullname) map.set(e.id,e.fullname); });
    manual.forEach(x=>{ if(!map.has(x.id)) map.set(x.id,x.name); });
    el.innerHTML='<option value="">اختر الحارس</option>'+[...map.entries()].map(([id,name])=>`<option value="${escapeAttr(id)}">${escapeHtml(name)}</option>`).join('');
    if(selected!==undefined)el.value=selected;
  }
  function renderCoverageAbsentOptions(selected=''){
    const el=document.getElementById('c_absent'); if(!el)return;
    const loc=String(document.getElementById('c_location')?.value||'').trim();
    // عند اختيار المشروع: حراس/موظفو هذا المشروع فقط (مع إبقاء المختار سابقاً عند التعديل)
    // بدلاء الراحات (بدون مشروع ثابت) يظهرون مع أي مشروع يُختار
    const list=employees.filter(e=>e?.id&&e?.fullname&&(!loc||String(e.project||'').trim()===loc||isReliefEmp(e)||String(e.id)===String(selected)))
      .sort((a,b)=>(isReliefEmp(a)-isReliefEmp(b))||String(a.fullname||'').localeCompare(String(b.fullname||''),'ar'));
    el.innerHTML=`<option value="">${loc&&!list.length?'لا يوجد حراس على هذا المشروع':'اختر الحارس الغائب'}</option>`+list.map(e=>`<option value="${escapeAttr(e.id)}">${escapeHtml(e.fullname)}${e.empcode?` — ${escapeHtml(e.empcode)}`:''}${isReliefEmp(e)?' — بديل راحات':''}</option>`).join('');
    el.value=selected||'';
  }
  /* حالات التغطية = نفس رموز الحضور والانصراف */
  const COV_STATUS_CODES=['ح','غ','ش','ج','راحة','ط','ض','س','جمع','عيد','ق'];
  function covStatusLabel(k){ const l=ATT_CODE_LABELS[k]||k; return l===k?k:`${k} = ${l}`; }
  function covStatusCode(status){
    const v=String(status||'').trim();
    if(COV_STATUS_CODES.includes(v)) return v;
    const found=COV_STATUS_CODES.find(k=>ATT_CODE_LABELS[k]===v);   // سجلات قديمة مخزنة كنص (غياب، انسحاب، راحة)
    return found||'';
  }
  function covStatusText(status){ const k=covStatusCode(status); return k?covStatusLabel(k):String(status||''); }
  function renderCoverageStatusOptions(){
    const sel=document.getElementById('c_status'), fil=document.getElementById('covFilterStatus');
    if(sel && !sel.dataset.ready){
      sel.innerHTML=COV_STATUS_CODES.map(k=>`<option value="${escapeAttr(k)}"${k==='غ'?' selected':''}>${escapeHtml(covStatusLabel(k))}</option>`).join('');
      sel.dataset.ready='1';
    }
    if(fil && !fil.dataset.ready){
      fil.innerHTML='<option value="">كل حالات التغطية</option>'+COV_STATUS_CODES.map(k=>`<option value="${escapeAttr(k)}">${escapeHtml(covStatusLabel(k))}</option>`).join('');
      fil.dataset.ready='1';
    }
  }
  renderCoverageStatusOptions();
  /* تسميع حالة التغطية في الحضور والانصراف (للحارس الغائب في نفس اليوم) */
  function covSafe(v){ return String(v||'').trim().replace(/[^\p{L}\p{N}]+/gu,'_'); }
  // معرّف الحارس القائم بالتغطية داخل الحضور: الموظف المضاف = معرّفه، وغير المضاف = معرّف خاص باسمه والمشروع
  function covGuardAttId(rec){
    if(!rec) return '';
    return rec.guardType==='manual' ? `covg_${covSafe(rec.guardName)}_${covSafe(rec.location)}` : (rec.guardId||'');
  }
  // حراس التغطيات غير المضافين كموظفين: يظهرون في الحضور والانصراف للمشروع مع إيضاح أنهم «تغطيات»
  function covManualGuardEntries(){
    const map=new Map();
    (coverage||[]).forEach(c=>{
      if(c.guardType!=='manual'||!c.guardName) return;
      const id=covGuardAttId(c), loc=String(c.location||'').trim();
      if(!map.has(id)){ const p=projects.find(x=>String(x?.name||'')===loc); map.set(id,{id,fullname:c.guardName,empcode:'',region:p?.region||'',project:loc,jobtitle:'تغطيات — غير موظف مضاف',isCov:true}); }
    });
    return [...map.values()];
  }
  // موظف مضاف بلا عقد أو مباشرة: يظهر في الحضور فقط إن كانت له تغطيات، ويُعرض كـ «تغطيات» بلا حضور ولا راتب
  function covEmployeeOnlyEntries(){
    const seen=new Map();
    (coverage||[]).forEach(c=>{
      if(c.guardType==='manual'||!c.guardId) return;
      const e=employees.find(x=>String(x.id)===String(c.guardId));
      if(!e||employeeEligibleForHR(e)||seen.has(e.id)) return;
      const loc=String(c.location||'').trim();
      seen.set(e.id,{id:e.id,fullname:e.fullname,empcode:e.empcode,region:e.region||'',project:loc||e.project||'',jobtitle:e.jobtitle||'',isCov:true,covLabel:'تغطيات'});
    });
    return [...seen.values()];
  }
  function attBaseList(){ return [...payrollEmployees(), ...covEmployeeOnlyEntries(), ...covManualGuardEntries()]; }
  function covDayKey(rec){
    const d=String(rec?.date||'').slice(0,10);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
    return {ym:d.slice(0,7), day:Number(d.slice(8,10))};
  }
  function covSetCell(empId, k, code){
    if(!empId||!k||!code) return false;
    if(payPaidLock(k.ym,empId)) return false;   // راتب هذا الشهر مصروف ومقفول
    attendance[k.ym]=attendance[k.ym]||{}; attendance[k.ym][empId]=attendance[k.ym][empId]||{};
    if(code && code!==attSystemCode(k.ym,empId,k.day)) attendance[k.ym][empId][k.day]=code; else delete attendance[k.ym][empId][k.day];
    return true;
  }
  function covClearCell(empId, k, code){
    if(!empId||!k||!code) return;
    const cell=attendance[k.ym]?.[empId];
    if(cell && cell[k.day]===code) delete cell[k.day];
  }
  function covClearAttendance(rec){
    const k=covDayKey(rec); if(!k) return;
    covClearCell(rec.absentId, k, covStatusCode(rec.status));   // الحارس الغائب
    covClearCell(covGuardAttId(rec), k, 'ط');                    // الحارس المغطّي
  }
  function covApplyAttendance(rec){
    const k=covDayKey(rec); if(!k) return;
    const absent=covSetCell(rec.absentId, k, covStatusCode(rec.status));      // الغائب: الحالة المختارة
    const guard=covSetCell(covGuardAttId(rec), k, 'ط');                       // المغطّي: تغطية في يوم التغطية
    return {absent,guard};
  }
  function renderCoverageShiftOptions(selected=''){
    const el=document.getElementById('c_shift'); if(!el)return;
    el.innerHTML=coverageShifts().map(x=>`<option value="${escapeAttr(x)}">${escapeHtml(x)}</option>`).join('');
    el.value=selected&&coverageShifts().includes(selected)?selected:(coverageShifts()[0]||'');
  }
  function renderCoverageLocationOptions(selected=''){
    const el=document.getElementById('c_location'); if(!el)return;
    const names=[...new Set(projects.map(p=>String(p?.name||'').trim()).filter(Boolean))];
    el.innerHTML='<option value="">اختر الموقع / المشروع</option>'+names.map(x=>`<option value="${escapeAttr(x)}">${escapeHtml(x)}</option>`).join('');
    el.value=names.includes(selected)?selected:'';
  }
  function projectGuardSalary(projectName){
    const p=projects.find(x=>String(x?.name||'')===String(projectName||'')) || (projectName?projects.find(x=>sameProjectName(x?.name,projectName)):null);
    if(!p)return 0;
    const rows=Array.isArray(p.costItems?.guards)?p.costItems.guards:[];
    const row=rows.find(x=>Number(x?.unit)>0)||rows[0];
    return Number(row?.unit ?? p.costGuard ?? p.guardBasic ?? 0)||0;
  }
  function updateCoverageAmount(force=false){
    const amountEl=document.getElementById('c_amount'), loc=document.getElementById('c_location'), hint=document.getElementById('covAmountHint');
    if(!amountEl||!loc)return;
    if(amountEl.dataset.manual==='1'&&!force)return;
    const covD=document.getElementById('c_date')?.value||todayISO(), MD=daysInMonth(covD.slice(0,7)), salary=projectGuardSalary(loc.value), daily=salary/MD;
    amountEl.value=salary?daily.toFixed(2):'';
    if(hint)hint.textContent=salary?`راتب الحارس في المشروع: ${fmt(salary)} ريال ÷ ${MD} = ${daily.toFixed(2)} ريال لليوم.`:'اختر المشروع ليتم احتساب اليومية من راتب الحارس في المشروع ÷ أيام الشهر.';
  }
  function updateCoverageBank(){
    const el=document.getElementById('c_iban'); if(!el)return;
    let v=String(el.value||'').toUpperCase().replace(/\s+/g,'');
    if(v && !v.startsWith('SA')) v='SA'+v.replace(/[^0-9]/g,'');
    v=v.slice(0,24); el.value=v;
    const bankCode=v.length>=6?v.slice(4,6):'';
    document.getElementById('c_bank').value=SA_BANKS[bankCode]||'';
    document.getElementById('c_account').value=v.length===24?v.slice(-18):'';
  }
  /* ===== المخالفة (من لائحة المشروع) والسداد في التغطيات ===== */
  const COV_DED_CODES=['غ','س','ج'];
  function covPayLabel(c){ return c&&c.paystatus==='payroll'?'في الرواتب':(c&&c.paystatus==='cash'?'كاش':(c&&c.paystatus==='transfer'?'حوالة':'—')); }
  // بند اللائحة المطبّق على الغائب + قيمة الخصم (القيمة تظهر لمن لديه صلاحية المالية فقط)
  function covPenaltyInfo(c){
    const code=covStatusCode(c.status);
    if(!COV_DED_CODES.includes(code)) return {text:'—',sub:'بدون خصم'};
    const nm=c.penaltyType||policyDefaultNameForCode(code), item=nm?policyItemByName(policyForProjectName(c.location),nm):null;
    if(!item) return {text:nm||'يوم واحد (افتراضي)',sub:''};
    const emp=employees.find(x=>String(x.id)===String(c.absentId)), rate=emp?empDayRateOn(emp,c.date):0;
    return {text:item.name, sub:policyDaysText(item)+((payCanFreeze()&&rate>0)?` = ${fmt(policyAmount(item,rate))} ريال`:'')};
  }
  function renderCoveragePenaltyOptions(selected='',useDefault=false){
    const el=document.getElementById('c_penalty'); if(!el)return;
    const loc=String(document.getElementById('c_location')?.value||'').trim(), code=covStatusCode(document.getElementById('c_status')?.value);
    if(!loc){ el.innerHTML='<option value="">اختر المشروع أولاً</option>'; el.disabled=true; updateCoveragePenaltyHint(); return; }
    const list=policyForProjectName(loc);
    el.innerHTML='<option value="">— بدون تحديد —</option>'+list.map(x=>`<option value="${escapeAttr(x.name)}">${escapeHtml(x.name)} — ${escapeHtml(policyDaysText(x))}</option>`).join('');
    let v=selected||'';
    if(!v && useDefault){ const dn=policyDefaultNameForCode(code); if(dn && policyItemByName(list,dn)) v=policyItemByName(list,dn).name; }
    if(v && ![...el.options].some(o=>o.value===v)){ const o=document.createElement('option'); o.value=v; o.textContent=v+' (غير موجودة في اللائحة الحالية)'; el.appendChild(o); }
    el.disabled=!COV_DED_CODES.includes(code);
    el.value=el.disabled?'':v;
    updateCoveragePenaltyHint();
  }
  function updateCoveragePenaltyHint(){
    const h=document.getElementById('covPenaltyHint'); if(!h)return;
    const loc=String(document.getElementById('c_location')?.value||'').trim(), code=covStatusCode(document.getElementById('c_status')?.value), name=document.getElementById('c_penalty')?.value||'';
    if(!loc){ h.textContent='اختر المشروع لعرض لائحة الجزاءات والخصومات الخاصة به.'; return; }
    if(!COV_DED_CODES.includes(code)){ h.textContent='هذه الحالة لا يترتب عليها خصم على الحارس الغائب.'; return; }
    const item=name?policyItemByName(policyForProjectName(loc),name):null;
    if(!item){ h.textContent='لم تُحدد مخالفة: يُطبّق الخصم الافتراضي حسب الحالة.'; return; }
    const emp=employees.find(x=>String(x.id)===String(document.getElementById('c_absent')?.value)), rate=emp?empDayRateOn(emp,document.getElementById('c_date')?.value):0;
    h.textContent='الخصم على الغائب من راتبه: '+policyDaysText(item)+((payCanFreeze()&&rate>0)?` × ${rate.toFixed(2)} = ${fmt(policyAmount(item,rate))} ريال`:'');
  }
  function updateCoveragePayHint(){
    const h=document.getElementById('covPayHint'); if(!h)return;
    const pay=document.getElementById('c_pay')?.value, gid=document.getElementById('c_guard')?.value, emp=employees.find(x=>String(x.id)===String(gid)), d=document.getElementById('c_date')?.value||'';
    if(pay==='transfer'){ h.textContent='حوالة بنكية: لا تنزل في رواتب الحارس المغطّي، وتُسجَّل في الحضور والانصراف («ط») فقط، ويُخصم يوم الغائب من راتبه.'; return; }
    if(pay==='cash'){ h.textContent='كاش: لا تنزل في رواتب الحارس المغطّي، وتُسجَّل في الحضور والانصراف («ط») فقط، ويُخصم يوم الغائب من راتبه.'; return; }
    if(gid && (!emp || !employeeEligibleForHR(emp))){ h.textContent=`⚠ الحارس المغطّي غير مضاف على مسير الرواتب (${hrMissingText(emp)}) — أضف له عقدًا ومباشرة${emp&&isReliefEmp(emp)?' (في المباشرة اختر «بديل راحات (متنقل — بدون مشروع)»)':''}، أو اختر «كاش» أو «حوالة».`; return; }
    h.textContent='في الرواتب: تُضاف للحارس المغطّي مع رواتب '+(d?monthLabel(d.slice(0,7)):'آخر الشهر')+'، ويُخصم يوم الغائب من راتبه.';
  }
  function resetCoverageForm(){
    const f=document.getElementById('coverageForm'); if(!f)return;
    f.reset(); document.getElementById('c_id').value='';
    document.getElementById('c_amount').dataset.manual='';
    document.getElementById('c_delegate_holder').style.display='none';
    document.getElementById('c_holder').value='';
    renderCoverageGuardOptions(''); renderCoverageAbsentOptions(''); renderCoverageShiftOptions(''); renderCoverageLocationOptions('');
    document.getElementById('c_date').value=new Date().toISOString().slice(0,10);
    updateCoverageAmount(true); updateCoverageBank();
    document.getElementById('c_pay').value='payroll'; renderCoveragePenaltyOptions('',true); updateCoveragePayHint();
  }
  function openCoverageManualGuard(){
    const name=prompt('اكتب اسم الحارس رباعي الاسم'); if(!name)return;
    const parts=name.trim().split(/\s+/).filter(Boolean);
    if(parts.length<4){showToast('يجب إدخال الاسم رباعي');return;}
    const id='manual:'+Date.now();
    const el=document.getElementById('c_guard');
    renderCoverageGuardOptions('');
    const opt=document.createElement('option'); opt.value=id; opt.textContent=name.trim(); el.appendChild(opt); el.value=id;
    el.dataset.manualName=name.trim();
    document.getElementById('c_holder').value=name.trim();
  }
  function addCoverageShift(){
    const name=prompt('اكتب اسم الوردية الجديدة'); if(!name)return;
    const value=name.trim(); if(!value)return;
    settings.coverageShifts=coverageShifts().concat(value).filter((x,i,a)=>a.indexOf(x)===i);
    saveCoverageSettings(); renderCoverageShiftOptions(value); showToast('تمت إضافة الوردية');
  }
  // فلاتر التغطيات الجديدة (شهر/مشروع/اسم/حالة الموظف القائم بالتغطية) — تُطبَّق على العرض والمحضر والتصدير
  function covPassFilters(c){
    const g=id=>document.getElementById(id)?.value||'';
    const fM=g('covFilterMonth'), fP=g('covFilterProject'), fT=g('covFilterType'), fPay=g('covFilterPay'), fQ=normalizeArabicSearch(g('covFilterSearch'));
    const ym=String(c.date||'').slice(0,7);
    if(fM&&ym!==fM) return false;
    if(fP&&String(c.location||'').trim()!==fP) return false;
    if(fQ && !normalizeArabicSearch([c.guardName,c.absentName,c.absent].join(' ')).includes(fQ)) return false;
    if(fT && String(c.penaltyType||'').trim()!==fT) return false;
    if(fPay && String(c.paystatus||'')!==fPay) return false;   // السداد: cash كاش / payroll مع الرواتب / transfer حوالة
    return true;
  }
  function renderCoverageFilterOptions(){
    const fm=document.getElementById('covFilterMonth'), fp=document.getElementById('covFilterProject'), ft=document.getElementById('covFilterType'); if(!fm||!fp||!ft) return;
    const mv=fm.value, pv=fp.value, base=coverage.filter(c=>!covIsSupport(c));
    const months=[...new Set(base.map(c=>String(c.date||'').slice(0,7)).filter(m=>/^\d{4}-\d{2}$/.test(m)))].sort().reverse();
    const projs=[...new Set(base.map(c=>String(c.location||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
    fm.innerHTML='<option value="">كل الأشهر</option>'+months.map(m=>`<option value="${escapeAttr(m)}">${escapeHtml(monthLabel(m))}</option>`).join('');
    fp.innerHTML='<option value="">كل المشاريع</option>'+projs.map(x=>`<option value="${escapeAttr(x)}">${escapeHtml(x)}</option>`).join('');
    fm.value=months.includes(mv)?mv:''; fp.value=projs.includes(pv)?pv:'';
    const tv=ft.value, types=[...new Set(base.map(c=>String(c.penaltyType||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
    ft.innerHTML='<option value="">كل الأسباب</option>'+types.map(x=>`<option value="${escapeAttr(x)}">${escapeHtml(x)}</option>`).join('');
    ft.value=types.includes(tv)?tv:'';
  }
  function renderCoverage(){
    renderCoverageFilterOptions();
    renderCoverageGuardOptions(document.getElementById('c_guard')?.value||'');
    renderCoverageAbsentOptions(document.getElementById('c_absent')?.value||'');
    renderCoverageShiftOptions(document.getElementById('c_shift')?.value||'');
    renderCoverageLocationOptions(document.getElementById('c_location')?.value||'');
    const fs=document.getElementById('covFilterStatus').value;
    let list=[...coverage].filter(c=>!covIsSupport(c)).sort((a,b)=>(b.date||'').localeCompare(a.date||''));
    if(fs)list=list.filter(c=>covStatusCode(c.status)===fs);
    list=list.filter(covPassFilters);
    const body=document.getElementById('covTableBody');
    body.innerHTML=list.map(c=>`<tr><td>${escapeHtml(c.guardName||'')}</td><td>${escapeHtml(c.shift||'')}</td><td>${escapeHtml(c.location||'')}</td><td class="mono">${escapeHtml(c.date||'')}</td><td>${escapeHtml(covAbsentText(c))}</td><td>${escapeHtml(covStatusText(c.status))}</td>${(()=>{const pi=covPenaltyInfo(c);return `<td>${escapeHtml(pi.text)}${pi.sub?`<small class="cov-sub">${escapeHtml(pi.sub)}</small>`:''}</td>`;})()}<td class="mono">${fmt(c.amount)}</td><td><span class="pill ${c.paystatus==='payroll'?'pill-gray':'pill-amber'}">${covPayLabel(c)}</span></td><td>${escapeHtml(c.holder||'')}</td><td>${escapeHtml(c.bank||'')}</td><td class="mono">${escapeHtml(c.accountno||'')}</td><td class="no-print"><div class="cov-actions"><button class="btn btn-sm" data-cov-minute="${c.id}" title="محضر تغطية جاهز للطباعة">محضر</button> <button class="btn btn-sm" data-cov-edit="${c.id}">تعديل</button> <button class="btn icon-btn btn-ghost btn-danger" data-del="${c.id}" title="حذف">✕</button></div></td></tr>`).join('')||'<tr><td colspan="13" class="empty-note">لا توجد تغطيات مسجلة.</td></tr>';
    document.getElementById('covTotal').textContent=fmt(list.reduce((sum,c)=>sum+(Number(c.amount)||0),0));
    body.querySelectorAll('[data-del]').forEach(btn=>btn.onclick=()=>{if(confirm('هل تريد حذف سجل التغطية هذا؟')){const old=coverage.find(c=>c.id===btn.dataset.del); if(old) covClearAttendance(old); coverage=coverage.filter(c=>c.id!==btn.dataset.del);saveCoverage();renderCoverage();}});
    body.querySelectorAll('[data-cov-edit]').forEach(btn=>btn.onclick=()=>loadCoverageForEdit(btn.dataset.covEdit));
    body.querySelectorAll('[data-cov-minute]').forEach(btn=>btn.onclick=()=>covOpenMinutes([coverage.find(x=>x.id===btn.dataset.covMinute)].filter(Boolean),'single'));
    renderSupport();
  }
  function loadCoverageForEdit(id){
    const c=coverage.find(x=>x.id===id); if(!c)return;
    document.getElementById('c_id').value=c.id;
    renderCoverageGuardOptions(c.guardId||'');
    if(c.guardType==='manual')document.getElementById('c_guard').dataset.manualName=c.guardName||'';
    renderCoverageShiftOptions(c.shift||''); renderCoverageLocationOptions(c.location||''); renderCoverageAbsentOptions(c.absentId||'');
    document.getElementById('c_date').value=c.date||''; { const st=document.getElementById('c_status'), k=covStatusCode(c.status); if(!k && c.status && ![...st.options].some(o=>o.value===c.status)){ const o=document.createElement('option'); o.value=c.status; o.textContent=c.status; st.appendChild(o); } st.value=k||c.status||'غ'; }
    document.getElementById('c_pay').value=c.paystatus||'cash'; renderCoveragePenaltyOptions(c.penaltyType||'',false); updateCoveragePayHint();
    document.getElementById('c_amount').value=c.amount??''; document.getElementById('c_amount').dataset.manual=c.amountManual?'1':'';
    document.getElementById('c_holder').value=c.guardName||''; document.getElementById('c_delegate').checked=!!c.delegated;
    document.getElementById('c_delegate_holder').value=c.delegateHolder||''; document.getElementById('c_delegate_holder').style.display=c.delegated?'block':'none';
    document.getElementById('c_iban').value=c.iban||''; updateCoverageBank(); document.getElementById('c_notes').value=c.notes||'';
    updateCoverageAmount(false); window.scrollTo({top:0,behavior:'smooth'}); showToast('تم فتح التغطية للتعديل');
  }
  document.getElementById('covFilterStatus').addEventListener('change',renderCoverage);
  ['covFilterMonth','covFilterProject','covFilterType','covFilterPay'].forEach(id=>document.getElementById(id)?.addEventListener('change',renderCoverage));
  document.getElementById('covFilterSearch')?.addEventListener('input',renderCoverage);
  document.getElementById('c_location').addEventListener('change',()=>{renderCoveragePenaltyOptions('',true);});
  document.getElementById('c_status').addEventListener('change',()=>renderCoveragePenaltyOptions('',true));
  document.getElementById('c_penalty').addEventListener('change',updateCoveragePenaltyHint);
  document.getElementById('c_absent').addEventListener('change',updateCoveragePenaltyHint);
  document.getElementById('c_date').addEventListener('change',()=>{updateCoverageAmount(false);updateCoveragePenaltyHint();updateCoveragePayHint();});
  document.getElementById('c_pay').addEventListener('change',updateCoveragePayHint);
  document.getElementById('c_guard').addEventListener('change',updateCoveragePayHint);
  document.getElementById('c_location').addEventListener('change',()=>{document.getElementById('c_amount').dataset.manual='';updateCoverageAmount(true);renderCoverageAbsentOptions('');});
  document.getElementById('c_amount').addEventListener('input',()=>document.getElementById('c_amount').dataset.manual='1');
  document.getElementById('c_iban').addEventListener('input',updateCoverageBank);
  document.getElementById('c_delegate').addEventListener('change',function(){const show=this.checked;document.getElementById('c_delegate_holder').style.display=show?'block':'none';if(show)document.getElementById('c_delegate_holder').focus();});
  document.getElementById('c_guard').addEventListener('change',function(){const id=this.value;const e=employees.find(x=>x.id===id);document.getElementById('c_holder').value=e?.fullname||this.dataset.manualName||'';});
  document.getElementById('covAddGuardBtn').addEventListener('click',openCoverageManualGuard);
  document.getElementById('covAddShiftBtn').addEventListener('click',addCoverageShift);
  document.getElementById('covOtherAmountBtn').addEventListener('click',()=>{document.getElementById('c_amount').dataset.manual='1';document.getElementById('c_amount').value='';document.getElementById('c_amount').focus();showToast('اكتب المبلغ الذي تريده');});
  document.getElementById('covResetBtn').addEventListener('click',resetCoverageForm);
  document.getElementById('covNewBtn').addEventListener('click',resetCoverageForm);
  document.getElementById('covSaveNewBtn').addEventListener('click',()=>{document.getElementById('coverageForm').dataset.saveNew='1';document.getElementById('coverageForm').requestSubmit();});
  document.getElementById('coverageForm').addEventListener('submit',(ev)=>{
    ev.preventDefault();
    const guardEl=document.getElementById('c_guard'), guardId=guardEl.value, employee=employees.find(e=>e.id===guardId), manualName=guardEl.dataset.manualName||'';
    if(!employee&&!manualName){showToast('اختر الحارس أو استخدم زر إضافة حارس');return;}
    const absentId=document.getElementById('c_absent').value, absent=employees.find(e=>e.id===absentId);
    if(!absent){showToast('الحارس الغائب يجب أن يكون مضافًا مسبقًا في الموظفين');return;}
    const location=document.getElementById('c_location').value, salary=projectGuardSalary(location);
    if(projectClosedOn(location,document.getElementById('c_date').value)){showToast('المشروع منتهي في هذا التاريخ');return;}
const amount=Number(document.getElementById('c_amount').value)||0;
    if(!amount){showToast('يرجى إدخال المستحق أو اختيار المشروع لاحتسابه تلقائيًا');return;}
    const paystatus=document.getElementById('c_pay').value||'payroll', penaltyType=document.getElementById('c_penalty').value||'';
    if(paystatus==='payroll'){
      if(!employee||!employeeEligibleForHR(employee)){showToast(`⚠ الحارس المغطّي غير مضاف على مسير الرواتب (${hrMissingText(employee)}) — أضف له عقدًا ومباشرة، أو اختر السداد «كاش» أو «حوالة»`);return;}
      if(payPaidLock(String(document.getElementById('c_date').value||'').slice(0,7),employee.id)){showToast('⚠ تم صرف راتب الحارس المغطّي عن هذا الشهر — اختر «كاش» أو ألغِ الصرف من كشف البنك أولاً');return;}
    }
    { const d=String(document.getElementById('c_date').value||'').slice(0,10), cid=document.getElementById('c_id').value, gid=String(employee?.id||guardId);
      if(coverage.filter(c=>c.id!==cid&&String(covGuardAttId(c)||'')===gid&&String(c.date||'').slice(0,10)===d).length>=2){ showToast('الحد الأقصى تغطيتين للحارس في اليوم الواحد'); return; } }
    const delegated=document.getElementById('c_delegate').checked, delegateHolder=document.getElementById('c_delegate_holder').value.trim();
    if(delegated&&!delegateHolder){showToast('اكتب اسم صاحب الحساب عند تفعيل التفويض');return;}
    const data={id:document.getElementById('c_id').value||'c'+Date.now(),guardId:employee?.id||guardId,guardName:employee?.fullname||manualName,guardType:employee?'employee':'manual',shift:document.getElementById('c_shift').value,location,date:document.getElementById('c_date').value,absentId,absentName:absent.fullname,status:document.getElementById('c_status').value,penaltyType,paystatus,amount,amountManual:document.getElementById('c_amount').dataset.manual==='1',projectGuardSalary:salary,holder:delegated?delegateHolder:(employee?.fullname||manualName),delegated,delegateHolder,iban:document.getElementById('c_iban').value.toUpperCase(),bank:document.getElementById('c_bank').value,accountno:document.getElementById('c_account').value,notes:document.getElementById('c_notes').value};
    const idx=coverage.findIndex(x=>x.id===data.id);
    if(idx>=0) covClearAttendance(coverage[idx]);          // إزالة تسميع السجل القديم لو تغيّر اليوم/الحارس/الحالة
    if(idx>=0 && coverage[idx].minuteNo) data.minuteNo=coverage[idx].minuteNo;   // رقم المحضر ثابت عند التعديل
    if(idx>=0)coverage[idx]=data; else coverage.push(data);
    const attRes=covApplyAttendance(data)||{};
    saveCoverage(); renderCoverage(); const makeNew=document.getElementById('coverageForm').dataset.saveNew==='1'; delete document.getElementById('coverageForm').dataset.saveNew; showToast((idx>=0?'تم تحديث التغطية':'تم حفظ التغطية')+' — وسُجّل في الحضور والانصراف بتاريخ '+fmtDMY(data.date)+': «'+covStatusText(data.status)+'» للغائب و«ط» للمغطّي'+(attRes.absent===false||attRes.guard===false?' ⚠ لم يُسجَّل في الحضور: '+[attRes.absent===false?'الغائب':'',attRes.guard===false?'المغطّي':''].filter(Boolean).join(' و')+' (راتب الشهر مصروف — ألغِ الصرف من كشف البنك أولاً)':'')); if(makeNew)resetCoverageForm();
  });
  document.getElementById('covExportBtn').addEventListener('click',()=>{
    const headers=['اسم الحارس القائم بالتغطية','الوردية','الموقع','التاريخ','الحارس الغائب','الحالة','المخالفة / الخصم على الغائب','المستحق','السداد','اسم صاحب الحساب','الآيبان','البنك','رقم الحساب','ملاحظات'];
    const rows=coverage.filter(covPassFilters).map(c=>[c.guardName,c.shift,c.location,c.date,c.absentName,covStatusText(c.status),(()=>{const pi=covPenaltyInfo(c);return pi.text+(pi.sub?' — '+pi.sub:'');})(),c.amount,covPayLabel(c),c.holder,c.iban,c.bank,c.accountno,c.notes]); downloadCsv('coverage_export.csv',headers,rows);
  });
  resetCoverageForm();

  /* ===== محضر التغطيات (جاهز للطباعة) =====
     يُبنى من بيانات التغطية المدخلة: اسم المغطّي، الحارس الغائب، حالة الغياب، المشروع، الوردية، التاريخ،
     المستحق وبيانات الحساب (لمن لديه صلاحية المالية)، مع خانات توقيع الموظف والمشرف المسؤول والإدارة. */
  /* رقم المحضر التسلسلي: رمز المنطقة_السنة-الشهر_تسلسل (مثال MAK_2026-10_00001) — يُحفظ مع التغطية فلا يتغير */
  let covMinDirty=false;
  function covRegionOf(c){
    const pr=projects.find(x=>String(x.name||'')===String(c.location||''));
    return (pr&&pr.region)||covPerson(c.absentId,c.absentName||c.absent).region||covPerson(c.guardId,c.guardName).region||'';
  }
  function covMinuteNo(c){
    if(c.minuteNo) return c.minuteNo;
    const ym=(String(c.date||'').slice(0,7)||todayISO().slice(0,7));
    const prefix=regionCode(covRegionOf(c))+'_'+ym+'_';
    let max=0; (coverage||[]).forEach(x=>{ const t=String(x.minuteNo||''); if(t.startsWith(prefix)){ const m=t.slice(prefix.length).match(/^(\d{5})$/); if(m) max=Math.max(max,Number(m[1])); } });
    c.minuteNo=prefix+String(max+1).padStart(5,'0'); covMinDirty=true;
    return c.minuteNo;
  }
  function covStatusName(status){ const k=covStatusCode(status); return k?(ATT_CODE_LABELS[k]||k):String(status||''); }
  const COV_NO_CODE='حارس أمن تغطيات';
  function covWeekday(iso){ try{ return new Date(iso+'T00:00:00').toLocaleDateString('ar-SA',{weekday:'long'}); }catch(_){ return ''; } }
  function covPerson(id,name){
    const e=employees.find(x=>id && String(x.id)===String(id)) || employees.find(x=>name && String(x.fullname||'').trim()===String(name).trim()) || null;
    return {name:(e&&e.fullname)||name||'', code:e?.empcode||'', idnum:e?.idnum||'', job:e?.jobtitle||'', project:e?.project||'', region:e?.region||''};
  }
  function covSignBlock(guardName){
    const box=(title,name)=>`<div class="cov-sign"><b>${title}</b><span>الاسم: ${name?`<u>${escapeHtml(name)}</u>`:'..............................'}</span><span>التوقيع: ..............................</span><span>التاريخ: ..............................</span></div>`;
    return `<div class="cov-sign-row">${box('الموظف (المغطّي)',guardName)}${box('المشرف المسؤول','')}${box('الإدارة','')}</div>`;
  }
  function covPageShell(title,body){
    return `<div class="fj-doc-page cov-page"><div class="fj-doc-content"><h2 class="fj-doc-title">${title}</h2>${body}</div></div>`;
  }
  // محضر مفصّل لتغطية واحدة (صفحة كاملة)
  function covMinutePage(c){
    const fin=pdrCanFinance();
    const g=covPerson(c.guardId,c.guardName), a=covPerson(c.absentId,c.absentName||c.absent);
    const proj=c.location||a.project||g.project||'';
    const pr=projects.find(x=>String(x.name||'')===String(proj));
    const region=(pr&&pr.region)||a.region||'';
    const d=String(c.date||'').slice(0,10), dateTxt=d?`${covWeekday(d)} ${fmtDMY(d)}`:'';
    const holder=(c.holder||c.guardName||'')+(c.delegated?' (تفويض)':'');
    const t1=`<table class="doc-mini-table"><tbody>
      <tr><th>رقم المحضر</th><td>${blank(covMinuteNo(c))}</td><th>تاريخ التغطية</th><td>${blank(dateTxt)}</td></tr>
      <tr><th>اسم المشروع / الموقع</th><td>${blank(proj)}</td><th>المنطقة</th><td>${blank(region)}</td></tr>
      <tr><th>الوردية</th><td>${blank(c.shift)}</td><th>حالة الغياب</th><td>${blank(covStatusName(c.status))}</td></tr></tbody></table>`;
    const t2=`<table class="doc-mini-table cov-parties"><thead><tr><th style="width:22%"></th><th class="cov-dark">الحارس المغطّي (القائم بالتغطية)</th><th class="cov-dark">الحارس الغائب (الذي تمت تغطيته)</th></tr></thead><tbody>
      <tr><th>الاسم</th><td><b>${blank(g.name)}</b></td><td><b>${blank(a.name)}</b></td></tr>
      <tr><th>الرقم الوظيفي</th><td>${escapeHtml(g.code||COV_NO_CODE)}</td><td>${escapeHtml(a.code||COV_NO_CODE)}</td></tr>
      <tr><th>رقم الهوية / الإقامة</th><td>${blank(g.idnum)}</td><td>${blank(a.idnum)}</td></tr>
      <tr><th>المسمى الوظيفي</th><td>${blank(g.job)}</td><td>${blank(a.job)}</td></tr>
      <tr><th>الحالة في يوم التغطية</th><td>${escapeHtml(covStatusName('ط'))}</td><td>${blank(covStatusName(c.status))}</td></tr></tbody></table>`;
    const t3=fin?`<h3 class="cov-h">المستحق وبيانات الحساب</h3><table class="doc-mini-table"><tbody>
      <tr><th>المستحق (ريال)</th><td>${blank(c.amount?docNum(c.amount):'')}</td><th>اسم صاحب الحساب</th><td>${blank(holder)}</td></tr>
      <tr><th>البنك</th><td>${blank(c.bank)}</td><th>رقم الحساب</th><td dir="ltr" style="text-align:right">${blank(c.accountno)}</td></tr>
      <tr><th>رقم الآيبان</th><td colspan="3" dir="ltr" style="text-align:center;font-weight:700;letter-spacing:1px">${c.iban?escapeHtml(c.iban):'<span class="blank">SA......................</span>'}</td></tr></tbody></table>`:'';
    const body=`<p>تمت تغطية الغياب الموضحة بياناته أدناه${proj?` في مشروع / موقع <b>${escapeHtml(proj)}</b>`:''}${dateTxt?` بتاريخ <b>${escapeHtml(dateTxt)}</b>`:''}، وفق البيانات التالية:</p>
      <h3 class="cov-h">بيانات التغطية</h3>${t1}
      <h3 class="cov-h">بيانات الأطراف</h3>${t2}
      ${t3}
      <p class="cov-notes"><b>ملاحظات:</b> ${blank(c.notes)}</p>
      <p>يقر الموقعون أدناه بصحة البيانات الواردة في هذا المحضر، وعليه جرى التوقيع.</p>
      ${covSignBlock(g.name)}`;
    return covPageShell('محضر تغطية',body);
  }
  // محضر مجمّع: جدول بكل التغطيات المعروضة، ثم التوقيعات في آخر صفحة
  function covMinuteTablePages(list){
    const fin=pdrCanFinance(), per=10, pages=Math.max(1,Math.ceil(list.length/per)), allSup=list.length>0&&list.every(covIsSupport);
    const out=[];
    for(let p=0;p<pages;p++){
      const chunk=list.slice(p*per,(p+1)*per), last=p===pages-1;
      const rows=chunk.map((c,i)=>{
        const d=String(c.date||'').slice(0,10);
        return `<tr><td>${p*per+i+1}</td><td class="mono">${escapeHtml(d?fmtDMY(d):'')}</td><td>${escapeHtml(c.guardName||'')}</td><td>${escapeHtml(covAbsentText(c))}</td><td>${escapeHtml(covStatusName(c.status))}${c.penaltyType&&COV_DED_CODES.includes(covStatusCode(c.status))?`<br><small>${escapeHtml(c.penaltyType)}</small>`:''}</td><td>${escapeHtml(c.location||'')}</td><td>${escapeHtml(c.shift||'')}</td>${fin?`<td class="mono">${c.amount?docNum(c.amount):''}${c.paystatus?`<br><small>${covPayLabel(c)}</small>`:''}</td>`:''}<td>${escapeHtml(c.notes||'')}</td></tr>`;
      }).join('');
      const total=fin?`<tr><th colspan="7">إجمالي المستحقات</th><td class="mono"><b>${docNum(list.reduce((t,c)=>t+(Number(c.amount)||0),0))}</b></td><td></td></tr>`:'';
      const dates=list.map(c=>String(c.date||'').slice(0,10)).filter(Boolean).sort();
      const period=dates.length?(dates[0]===dates[dates.length-1]?`بتاريخ ${fmtDMY(dates[0])}`:`عن الفترة من ${fmtDMY(dates[0])} إلى ${fmtDMY(dates[dates.length-1])}`):'';
      const body=`<p>${allSup?`تم تكليف حراس الدعم المؤقتين الموضحة بياناتهم أدناه ${escapeHtml(period)} (عدد أيام الدعم ${list.length})، وفق التفاصيل التالية:`:`تمت التغطيات الموضحة أدناه ${escapeHtml(period)} (عددها ${list.length}) لسد غياب الحراس، وفق التفاصيل التالية:`}</p>
        <table class="doc-mini-table doc-grid-table cov-list"><thead><tr><th style="width:5%">م</th><th style="width:${fin?12:13}%">التاريخ</th><th style="width:${fin?16:18}%">اسم المغطّي</th><th style="width:${fin?16:18}%">اسم الحارس الغائب</th><th style="width:${fin?10:11}%">حالة الغياب</th><th style="width:${fin?12:13}%">اسم المشروع</th><th style="width:${fin?7:8}%">الوردية</th>${fin?'<th style="width:9%">المستحق</th>':''}<th>ملاحظات</th></tr></thead><tbody>${rows}${last?total:''}</tbody></table>
        ${last?`<p>يقر الموقعون أدناه بصحة التغطيات المذكورة أعلاه.</p>${covSignBlock('')}`:''}
        <div class="cov-pageno">صفحة ${p+1} من ${pages}</div>`;
      out.push(covPageShell(allSup?'محضر حراس الدعم المؤقتين':'محضر تغطيات',body));
    }
    return out.join('');
  }
  let covMinSaved=null;
  function covMinClose(){
    document.getElementById('covMinutesModal')?.remove();
    document.body.classList.remove('cov-min-open');
    if(covMinSaved){
      const st=document.getElementById('dynamicPrintOrientation'); if(st) st.textContent=covMinSaved.orient;
      if(covMinSaved.landscape) document.body.classList.add('print-landscape-coverage');
      covMinSaved=null;
    }
    document.removeEventListener('keydown',covMinKey);
  }
  function covMinKey(ev){ if(ev.key==='Escape') covMinClose(); }
  function covMinOpen(pagesHtml,count,barTitle){
    covMinClose();
    const m=document.createElement('div'); m.id='covMinutesModal';
    m.innerHTML=`<div class="cov-min-bar no-print"><b>${escapeHtml(barTitle||'محضر التغطيات')}</b><span class="pill pill-gray">${count} صفحة</span><div class="cov-min-actions"><button type="button" class="btn btn-primary" id="covMinPrint">طباعة</button><button type="button" class="btn" id="covMinWord">تنزيل Word</button><button type="button" class="btn" id="covMinPdf">تنزيل PDF</button><button type="button" class="btn" id="covMinClose">إغلاق</button></div></div><div class="cov-min-pages">${pagesHtml}</div>`;
    document.body.appendChild(m);
    const st0=document.getElementById('dynamicPrintOrientation');
    covMinSaved={orient:st0?st0.textContent:'', landscape:document.body.classList.contains('print-landscape-coverage')};
    document.body.classList.add('cov-min-open'); document.body.classList.remove('print-landscape-coverage');
    let st=st0; if(!st){ st=document.createElement('style'); st.id='dynamicPrintOrientation'; document.head.appendChild(st); }
    st.textContent='@media print { @page { size: A4 portrait !important; margin: 0 !important; } }';
    m.querySelector('#covMinPrint').onclick=()=>window.print();
    m.querySelector('#covMinWord').onclick=covMinDownloadWord;
    m.querySelector('#covMinPdf').onclick=covMinDownloadPdf;
    m.querySelector('#covMinClose').onclick=covMinClose;
    document.addEventListener('keydown',covMinKey);
    m.scrollTop=0;
  }
  let covMinFile='محضر_تغطية';
  function covDownloadBlob(blob,name){ const url=URL.createObjectURL(blob), a=document.createElement('a'); a.href=url; a.download=name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),4000); }
  // ملف Word قابل للتعديل (HTML بصيغة Word): نفس المحتوى، هوامش علوية/سفلية تناسب الورق الرسمي
  function covMinDownloadWord(){
    const pages=[...document.querySelectorAll('#covMinutesModal .fj-doc-page')];
    if(!pages.length){ showToast('لا يوجد محضر'); return; }
    const parts=pages.map((pg,i)=>{
      const c=pg.querySelector('.fj-doc-content').cloneNode(true);
      c.querySelectorAll('.cov-sign-row').forEach(row=>{
        const boxes=[...row.querySelectorAll('.cov-sign')];
        const t=document.createElement('table'); t.className='sg'; t.setAttribute('dir','rtl');
        t.innerHTML='<tr>'+boxes.map(b=>'<td>'+[...b.children].map(x=>x.tagName==='B'?'<p style="text-align:center"><b>'+x.innerHTML+'</b></p>':'<p>'+x.innerHTML+'</p>').join('')+'</td>').join('')+'</tr>';
        row.replaceWith(t);
      });
      c.querySelectorAll('.pol-seal').forEach(x=>x.replaceWith(Object.assign(document.createElement('span'),{textContent:'التوقيع والختم: ..............................'})));
      c.querySelectorAll('[style]').forEach(el=>{ if(!/^(TABLE|TH|TD|COL)$/.test(el.tagName)) el.removeAttribute('style'); });
      return `<div dir="rtl" style="${i<pages.length-1?'page-break-after:always;':''}">${c.innerHTML}</div>`;
    }).join('');
    const css=`@page Section1{size:21cm 29.7cm;margin:4cm 1.8cm 2.2cm 1.8cm;mso-page-orientation:portrait}div.Section1{page:Section1}
      body{font-family:Arial,Tahoma,sans-serif;font-size:12pt;direction:rtl}
      h2.fj-doc-title{text-align:center;font-size:18pt;text-decoration:underline;margin:0 0 8pt}
      h3.cov-h{font-size:13pt;margin:8pt 0 2pt}
      p{margin:0 0 6pt;line-height:1.6}
      table{border-collapse:collapse;width:100%;direction:rtl;margin:4pt 0 8pt}
      table.doc-mini-table th,table.doc-mini-table td{border:1px solid #333;padding:3pt 5pt;font-size:11pt;text-align:right}
      table.doc-mini-table th{background:#dde3ee}
      table.doc-mini-table th.cov-dark{background:#000;color:#fff}
      table.doc-grid-table td,table.doc-grid-table th{text-align:center;font-size:10pt}
      table.sg{margin-top:14pt}table.sg td{border:1px solid #333;width:33%;padding:5pt 7pt;vertical-align:top;font-size:11pt}
      .blank{border-bottom:1px dotted #555}.cov-pageno{text-align:center;font-size:10pt;color:#444}`;
    const doc=`<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>${covMinFile}</title><!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom><w:BiDi/></w:WordDocument></xml><![endif]--><style>${css}</style></head><body dir="rtl"><div class="Section1">${parts}</div></body></html>`;
    covDownloadBlob(new Blob(['\ufeff',doc],{type:'application/msword;charset=utf-8'}),covMinFile+'.doc');
    showToast('تم تنزيل ملف Word');
  }
  // ملف PDF: كل صفحة من المحضر كصورة A4 (بنفس ورق الشركة)
  async function covMinDownloadPdf(){
    if(!window.html2canvas || !(window.jspdf&&window.jspdf.jsPDF)){ showToast('مكتبة PDF غير محمّلة — تحقق من الاتصال بالإنترنت'); return; }
    const pages=[...document.querySelectorAll('#covMinutesModal .fj-doc-page')]; if(!pages.length) return;
    const btn=document.getElementById('covMinPdf'); if(btn){ btn.disabled=true; btn.textContent='جارِ إنشاء PDF...'; }
    try{
      const pdf=new window.jspdf.jsPDF({orientation:'portrait',unit:'mm',format:'a4'});
      for(let i=0;i<pages.length;i++){
        const canvas=await html2canvas(pages[i],{scale:2,backgroundColor:'#ffffff',useCORS:true});
        if(i) pdf.addPage();
        pdf.addImage(canvas.toDataURL('image/jpeg',0.93),'JPEG',0,0,210,297);
      }
      pdf.save(covMinFile+'.pdf'); showToast('تم تنزيل ملف PDF');
    }catch(err){ console.error(err); showToast('تعذر إنشاء ملف PDF'); }
    finally{ if(btn){ btn.disabled=false; btn.textContent='تنزيل PDF'; } }
  }
  /* ===== نموذج استلام بدلة أمن: ورق الشركة (كليشة + لوجو) · طباعة · Word حقيقي (.docx) · PDF · قابل للتعديل ===== */
  function invRcvPage(x,e,sup){
    e=e||{}; const v=t=>escapeHtml(String(t==null?'':t)), dots='....................';
    const nm=e.fullname||(x&&x.empName)||'', proj=e.project||(x&&x.project)||'';
    const items=x?[[x.item,x.qty,x.size]]:[]; while(items.length<4) items.push(['','']);
    const rows=items.map((r,i)=>`<tr><td>${i+1}</td><td>${v(r[0])}</td><td>${v(r[1])}</td><td>${v(r[2])}</td><td></td></tr>`).join('');
    const td=t=>`<td style="height:8mm">${v(t)}</td>`;
    const info=`<table class="doc-mini-table"><tbody>
      <tr><th style="width:17%">اسم الحارس</th>${td(nm)}<th style="width:17%">الرقم الوظيفي</th>${td(e.empcode)}</tr>
      <tr><th>رقم الهوية / الإقامة</th>${td(e.idnum)}<th>الوظيفة</th>${td(e.jobtitle)}</tr>
      <tr><th>المشروع / الموقع</th>${td(proj)}<th>صلاحية الأمر</th>${td('')}</tr></tbody></table>`;
    const box=(t,n,l3)=>`<div class="cov-sign"><b>${t}</b><span>الاسم: ${n?`<u>${v(n)}</u>`:'..............................'}</span><span>التوقيع: ..............................</span><span>${l3||'التاريخ'}: ..............................</span></div>`;
    const body=`<p>رقم الأمر: <b>${x?v(x.no):dots}</b> &nbsp;&nbsp;&nbsp; التاريخ: <b>${v(fmtDMY(x?x.date:todayISO()))}</b></p>
      <p><b>السادة / ${v(sup||'درع الجزيرة للخياطة')}</b> &nbsp; المحترمين</p>
      <p>تحية طيبة وبعد،</p>
      <p>نفيدكم بأن الحارس الموضحة بياناته أدناه مخوّل باستلام الأصناف الموضحة في هذا الأمر من مقركم، لذا نأمل التكرم بتسليمها له.</p>
      <h3 class="cov-h">بيانات الحارس</h3>${info}
      <h3 class="cov-h">الأصناف المطلوب تسليمها</h3>
      <table class="doc-mini-table doc-grid-table"><thead><tr><th style="width:6%">م</th><th>الصنف</th><th style="width:12%">الكمية</th><th style="width:16%">المقاس</th><th style="width:26%">ملاحظات</th></tr></thead><tbody>${rows}</tbody></table>
      <p>يرجى أخذ توقيع الحارس بالاستلام أدناه، والاحتفاظ بنسخة من هذا الأمر كمستند للتسليم.</p>
      <h3 class="cov-h">إقرار الحارس بالاستلام</h3>
      <p>أقر أنا الموقع أدناه باستلام الأصناف الموضحة أعلاه من المورد بحالة سليمة وكاملة.</p>
      <div class="cov-sign-row">${box('المستلم (الحارس)',nm)}${box('المورد (المُسلِّم)','','الختم')}${box('اعتماد الشركة','')}</div>`;
    return covPageShell('أمر استلام بدلة أمن',body);
  }
  function invRcvOpen(id,empTxt){
    let x=null,e=null;
    if(id){ x=invData().issues.find(z=>z.id===id); if(!x) return; e=employees.find(z=>String(z.id)===String(x.empId))||null; }
    else if(empTxt){ e=invResolveEmp(empTxt); if(!e){ showToast('اختر الحارس من القائمة (الاسم أو الكود)'); return; } }
    covMinFile='أمر_استلام_بدلة'+(x?'_'+x.no:(e&&e.empcode?'_'+e.empcode:''));
    covMinOpen(invRcvPage(x,e),1,'أمر استلام بدلة — اضغط على أي نص لتعديله');
    const m=document.getElementById('covMinutesModal');
    m.querySelectorAll('.fj-doc-content').forEach(c=>{ c.contentEditable='true'; c.spellcheck=false; });
    m.querySelector('#covMinWord').onclick=invRcvWord;
  }
  // Word حقيقي: الكليشة واللوجو كصورة خلف النص في ترويسة المستند، والمحتوى (بعد تعديلك) فقرات وجداول قابلة للتحرير
  async function invRcvWord(){
    if(!window.JSZip){ showToast('مكتبة Word غير محمّلة — تحقق من الاتصال بالإنترنت'); return; }
    const roots=[...document.querySelectorAll('#covMinutesModal .fj-doc-content')]; if(!roots.length) return;
    const X=t=>String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const rn=(t,o)=>{ o=o||{}; const z=o.sz||24; return `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${o.b?'<w:b/><w:bCs/>':''}${o.u?'<w:u w:val="single"/>':''}<w:sz w:val="${z}"/><w:szCs w:val="${z}"/><w:rtl/></w:rPr><w:t xml:space="preserve">${X(t)}</w:t></w:r>`; };
    const sp=()=>'<w:p><w:pPr><w:bidi/><w:spacing w:before="0" w:after="0" w:line="120" w:lineRule="exact"/></w:pPr></w:p>';
    const par=(runs,o)=>{ o=o||{}; return `<w:p><w:pPr><w:bidi/><w:spacing w:before="${o.bf||0}" w:after="${o.af==null?100:o.af}" w:line="276" w:lineRule="auto"/><w:jc w:val="${o.jc||'left'}"/></w:pPr>${runs}</w:p>`; };
    const inl=(n,o)=>{ let r=''; n.childNodes.forEach(c=>{ if(c.nodeType===3){ if(c.nodeValue.trim()||/\S/.test(c.nodeValue)) r+=rn(c.nodeValue.replace(/\u00a0/g,' '),o); } else if(c.nodeType===1){ if(c.tagName==='BR') r+='<w:r><w:br/></w:r>'; else r+=inl(c,Object.assign({},o,/^(B|STRONG)$/.test(c.tagName)?{b:1}:{},c.tagName==='U'?{u:1}:{})); } }); return r; };
    const tc=(inner,w,shade)=>`<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${shade?'<w:shd w:val="clear" w:color="auto" w:fill="DDE3EE"/>':''}<w:vAlign w:val="center"/></w:tcPr>${inner||par('')}</w:tc>`;
    const tbl=(rowsXml,grid)=>`<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:bidiVisual/><w:tblBorders>${['top','left','bottom','right','insideH','insideV'].map(b=>`<w:${b} w:val="single" w:sz="6" w:space="0" w:color="333333"/>`).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${grid.map(g=>`<w:gridCol w:w="${g}"/>`).join('')}</w:tblGrid>${rowsXml}</w:tbl>`+sp();
    const TW=9360;
    const body=n=>{ let o=''; n.childNodes.forEach(c=>{ if(c.nodeType!==1) return;
      if(c.tagName==='H2') o+=par(inl(c,{b:1,u:1,sz:36}),{jc:'center',af:160});
      else if(c.tagName==='H3') o+=par(inl(c,{b:1,sz:26}),{bf:120,af:40});
      else if(c.tagName==='P') o+=par(inl(c));
      else if(c.tagName==='TABLE'){ const trs=[...c.querySelectorAll('tr')], nc=Math.max(...trs.map(r=>r.children.length));
        const ws=[...(trs[0]||{children:[]}).children].map(t=>{ const m=/width:\s*(\d+)%/.exec(t.getAttribute('style')||''); return m?+m[1]:0; }); const fixed=ws.reduce((a,b)=>a+b,0), free=ws.filter(w=>!w).length;
        const grid=ws.map(w=>Math.round(TW*(w||(100-fixed)/Math.max(free,1))/100));
        o+=tbl(trs.map(r=>`<w:tr>${[...r.children].map((t,i)=>tc(par(inl(t,t.tagName==='TH'?{b:1,sz:22}:{sz:22}),{jc:t.tagName==='TH'||c.classList.contains('doc-grid-table')?'center':'left',af:0}),grid[i]||Math.round(TW/nc),t.tagName==='TH')).join('')}</w:tr>`).join(''),grid.length?grid:Array(nc).fill(Math.round(TW/nc))); }
      else if(c.classList.contains('cov-sign-row')){ const bs=[...c.querySelectorAll('.cov-sign')], w=Math.round(TW/bs.length);
        o+=sp()+tbl(`<w:tr><w:trPr><w:cantSplit/></w:trPr>${bs.map(b=>tc([...b.children].map(k=>k.tagName==='B'?par(inl(k,{b:1,sz:22}),{jc:'center',af:80}):par(inl(k,{sz:22}),{af:80})).join(''),w)).join('')}</w:tr>`,bs.map(()=>w)); }
      else o+=body(c); }); return o; };
    try{
      const bgRes=await fetch('assets/contract-bg.jpg'); if(!bgRes.ok) throw new Error('letterhead not found'); const img=await bgRes.arrayBuffer();
      const NS='xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
      const W=7560000,H=10692000;
      const header=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NS}><w:p><w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="0" behindDoc="1" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent cx="${W}" cy="${H}"/><wp:wrapNone/><wp:docPr id="1" name="letterhead"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="bg.jpg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${W}" cy="${H}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r></w:p></w:hdr>`;
      const doc=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${roots.map(body).join('<w:p><w:r><w:br w:type="page"/></w:r></w:p>')}<w:sectPr><w:headerReference w:type="default" r:id="rId1"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="2300" w:right="1021" w:bottom="1300" w:left="1021" w:header="0" w:footer="0" w:gutter="0"/><w:bidi/></w:sectPr></w:body></w:document>`;
      const R='http://schemas.openxmlformats.org/officeDocument/2006/relationships', zip=new JSZip();
      zip.file('[Content_Types].xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>');
      zip.file('_rels/.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`);
      zip.file('word/document.xml',doc); zip.file('word/header1.xml',header);
      zip.file('word/_rels/document.xml.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/header" Target="header1.xml"/></Relationships>`);
      zip.file('word/_rels/header1.xml.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/image" Target="media/bg.jpg"/></Relationships>`);
      zip.file('word/media/bg.jpg',img);
      const blob=await zip.generateAsync({type:'blob',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
      covDownloadBlob(blob,covMinFile+'.docx'); showToast('تم تنزيل ملف Word (قابل للتعديل)');
    }catch(err){ console.error(err); showToast('تعذر إنشاء ملف Word'); }
  }
  const rcvSel=new Set();
  function rcvShown(){
    const pj=invEl('rcvProject').value, q=invNormName(invEl('rcvSearch').value);
    return pj?invBkPool().filter(e=>String(e.project||'').trim()===pj&&(!q||[e.fullname,e.empcode].some(v=>invNormName(v).includes(q)))).sort((a,b)=>String(a.fullname||'').localeCompare(String(b.fullname||''),'ar')):[];
  }
  function rcvList(){
    const tag=(t,c)=>`<small style="display:block;color:${c};font-weight:700">${escapeHtml(t)}</small>`;
    invEl('rcvList').innerHTML=rcvShown().map(e=>{
      const id=String(e.id), st=invGuardState(e,todayISO()), prev=invIssuesOf(e.id); if(st.blocked) rcvSel.delete(id);
      return `<label style="display:flex;gap:8px;align-items:center;padding:7px 10px;border-bottom:1px solid var(--border)"><input type="checkbox" data-rcv="${escapeAttr(id)}" ${rcvSel.has(id)?'checked':''} ${st.blocked?'disabled':''}><span>${escapeHtml(e.fullname||'—')} <small>${escapeHtml(e.empcode||'')}</small>${prev.length?tag('✔ واخد بدلة: '+prev.map(x=>x.no+' ('+fmtDMY(x.date)+')').join('، '),'#d97706'):''}${st.text?tag('⛔ '+st.text,'#dc2626'):''}</span></label>`;
    }).join('')||'<div class="empty-note" style="padding:12px">اختر المشروع لعرض الحراس.</div>';
    invEl('rcvCount').textContent=`المحدد: ${rcvSel.size}`;
  }
  function rcvFill(){
    const pj=invEl('rcvProject'), p=pj.value, it=invEl('rcvItem'), i=it.value;
    pj.innerHTML='<option value="">— اختر المشروع —</option>'+[...new Set(invBkPool().map(e=>String(e.project||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar')).map(x=>`<option>${escapeHtml(x)}</option>`).join(''); pj.value=p;
    it.innerHTML='<option value="">— فارغ —</option>'+invNames().map(n=>`<option>${escapeHtml(n)}</option>`).join(''); it.value=i;
    rcvList();
  }
  invEl('invRcvMode')?.addEventListener('change',e=>{ const on=e.target.checked; invEl('invRcvBulk').style.display=on?'':'none'; invEl('invRcvSingle').style.display=on?'none':''; if(on) rcvFill(); });
  invEl('rcvProject')?.addEventListener('change',()=>{ rcvSel.clear(); rcvList(); });
  invEl('rcvSearch')?.addEventListener('input',rcvList);
  invEl('rcvList')?.addEventListener('change',e=>{ const id=e.target.dataset.rcv; if(!id) return; e.target.checked?rcvSel.add(id):rcvSel.delete(id); invEl('rcvCount').textContent=`المحدد: ${rcvSel.size}`; });
  invEl('rcvAll')?.addEventListener('click',()=>{ rcvShown().filter(e=>!invGuardState(e,todayISO()).blocked).forEach(e=>rcvSel.add(String(e.id))); rcvList(); });
  invEl('rcvNone')?.addEventListener('click',()=>{ rcvSel.clear(); rcvList(); });
  invEl('rcvOpen')?.addEventListener('click',()=>{
    const list=[...rcvSel].map(id=>employees.find(e=>String(e.id)===id)).filter(Boolean);
    if(!list.length){ showToast('حدد حارسًا واحدًا على الأقل'); return; }
    const item=invEl('rcvItem').value, qty=Number(invEl('rcvQty').value)||1;
    const pages=list.map(e=>{ const last=invIssuesOf(e.id).slice(-1)[0]; return invRcvPage(last||(item?{item,qty,no:'....................',date:todayISO()}:null),e); }).join('');
    covMinFile='أوامر_استلام_بدلة_'+list.length;
    covMinOpen(pages,list.length,'أوامر استلام بدلة — كل حارس في صفحة');
    const m=invEl('covMinutesModal');
    m.querySelectorAll('.fj-doc-content').forEach(c=>{ c.contentEditable='true'; c.spellcheck=false; });
    m.querySelector('#covMinWord').onclick=invRcvWord;
  });
  // طي/فتح كروت «المنصرف»: أمر الاستلام مفتوح، والباقي مطوي لحين الضغط على العنوان
  document.querySelectorAll('#invP-out > .section-card').forEach(card=>{
    const t=card.querySelector('h3'); if(!t) return;
    const set=shut=>{ card.classList.toggle('inv-shut',shut); t.setAttribute('aria-expanded',String(!shut)); };
    t.classList.add('inv-fold'); t.tabIndex=0; t.setAttribute('role','button');
    set(!t.textContent.includes('استلام'));
    t.addEventListener('click',()=>set(!card.classList.contains('inv-shut')));
    t.addEventListener('keydown',e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); t.click(); } });
  });
  function invRenderRcv(){
    if(invEl('invRcvMode')?.checked) rcvFill();
    const d=invData(), sel=document.getElementById('invRcvOrder'); if(!sel) return; const prev=sel.value;
    sel.innerHTML='<option value="">— اختر أمر صرف —</option>'+[...d.issues].sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(b.no).localeCompare(String(a.no))).map(x=>{ const e=employees.find(z=>String(z.id)===String(x.empId)); return `<option value="${escapeAttr(x.id)}">${escapeHtml(x.no)} — ${escapeHtml((e?e.fullname:x.empName)||'—')} — ${escapeHtml(x.item)} × ${x.qty}</option>`; }).join('');
    if(d.issues.some(x=>x.id===prev)) sel.value=prev;
  }
  // mode: 'single' = صفحة مفصّلة لكل تغطية ، 'table' = محضر مجمّع بجدول
  function covOpenMinutes(list,mode){
    if(!list||!list.length){ showToast('لا توجد تغطيات لإعداد المحضر'); return; }
    covMinDirty=false; list.forEach(covMinuteNo); if(covMinDirty){ covMinDirty=false; saveCoverage(); }   // ترقيم المحاضر وحفظ الأرقام
    covMinFile = mode==='table' ? 'محضر_تغطيات_'+todayISO() : (list.length===1 ? 'محضر_تغطية_'+covMinuteNo(list[0]) : 'محاضر_تغطية_'+todayISO());
    const seenSup=new Set();
    const html=mode==='table'?covMinuteTablePages(list):list.map(c=>{
      if(!covIsSupport(c)) return covMinutePage(c);
      if(seenSup.has(c.supportId)) return ''; seenSup.add(c.supportId);
      const d=supData(supRecs(c.supportId)); return d?supPage(d):'';
    }).join('');
    if(mode!=='table'&&list.length===1&&covIsSupport(list[0])) covMinFile='محضر_حارس_دعم_'+(list[0].minuteNo||todayISO());
    const pagesN=(html.match(/fj-doc-page/g)||[]).length;
    covMinOpen(html,pagesN);
    if(mode!=='table'&&pagesN===1&&list.length&&list.every(covIsSupport)) supMakeEditable();
  }
  /* ===== حراس الدعم المؤقتون (إضافي بدون حارس غائب، بدون عقد ولا مباشرة) =====
     كل يوم دعم = سجل في مصفوفة coverage بـ kind:'support' (وسِجلات الفترة الواحدة تجمعها supportId)، فيترحّل تلقائياً إلى:
       • الحضور والانصراف: «ط» للحارس في كل يوم دعم (ويُحتسب يوم دوام)
       • الرواتب: عند السداد «مع الرواتب» يُضاف مستحق كل يوم لراتب شهره (الموظف المباشر فقط)
       • حسابات المشروع: يدخل في أيام دوام المشروع (covDays) والتقارير وملف الموظف
     طرق السداد: كاش / حوالة بنكية / مع الرواتب. المحضر يوقّعه الحارس والإدارة (طباعة · Word · PDF). */
  const SUP_PAY_LABELS={cash:'كاش (نقداً)',transfer:'حوالة بنكية',payroll:'مع الرواتب'};
  function covIsSupport(c){ return !!c && c.kind==='support'; }
  function covAbsentText(c){ return covIsSupport(c)?'دعم إضافي (بدون غائب)':String((c&&(c.absentName||c.absent))||''); }
  function supRegionOf(proj){ const pr=projects.find(x=>String(x.name||'')===String(proj||'')); return (pr&&pr.region)||''; }
  function supNextNo(proj,date){
    const prefix='SUP_'+regionCode(supRegionOf(proj))+'_'+(String(date||'').slice(0,7)||todayISO().slice(0,7))+'_';
    let max=Number(settings&&settings.supSeq&&settings.supSeq[prefix])||0;
    (coverage||[]).forEach(c=>{ const t=String(c.minuteNo||''); if(t.startsWith(prefix)){ const m=t.slice(prefix.length).match(/^(\d{5})$/); if(m) max=Math.max(max,Number(m[1])); } });
    return {prefix,n:max+1,no:prefix+String(max+1).padStart(5,'0')};
  }
  function supReserveNo(info){
    if(!settings||typeof settings!=='object') settings={};
    if(!settings.supSeq||typeof settings.supSeq!=='object') settings.supSeq={};
    settings.supSeq[info.prefix]=Math.max(Number(settings.supSeq[info.prefix])||0,info.n);
  }
  function supDatesBetween(from,to){
    const out=[]; if(!from||!to) return out;
    const a=new Date(from+'T00:00:00'), b=new Date(to+'T00:00:00');
    if(isNaN(a)||isNaN(b)||b<a) return out;
    for(let i=0;a<=b&&i<93;i++){ out.push(`${a.getFullYear()}-${pad2(a.getMonth()+1)}-${pad2(a.getDate())}`); a.setDate(a.getDate()+1); }
    return out;
  }
  function supRecs(id){ return (coverage||[]).filter(c=>covIsSupport(c)&&c.supportId===id).sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))); }
  function supData(recs){
    const f=recs&&recs[0]; if(!f) return null;
    const e=employees.find(x=>String(x.id)===String(f.guardId));
    const total=r2(recs.reduce((t,c)=>t+(Number(c.amount)||0),0));
    const dates=recs.map(c=>String(c.date||'').slice(0,10));
    return {supportId:f.supportId,name:f.guardName||'',idnum:f.supIdnum||(e&&e.idnum)||'',nat:f.supNat||(e&&e.nationality)||'',phone:f.supPhone||(e&&e.phone)||'',
      empcode:(e&&e.empcode)||'',fromProject:f.supFromProject||'',project:f.location||'',shift:f.shift||'',from:dates[0],to:dates[dates.length-1],days:recs.length,
      date:f.supDate||dates[0],reason:f.supReason||'',pay:f.paystatus||'cash',rate:recs.length?r2(total/recs.length):0,total,
      months:[...new Set(dates.map(x=>x.slice(0,7)))],iban:f.iban||'',holder:f.delegated?(f.delegateHolder||''):(f.holder||''),bank:f.bank||'',account:f.accountno||'',notes:f.notes||'',no:f.minuteNo||''};
  }
  /* حفظ تسجيل دعم: سجل لكل يوم + ترحيل للحضور. editId = تعديل تسجيل سابق. يرجع {err} أو {supportId,no} */
  function supSave(f,editId){
    const dates=supDatesBetween(f.from,f.to);
    if(!dates.length) return {err:'تحقق من تاريخ بداية ونهاية الدعم'};
    const total=Number(f.total)||0;
    if(!total) return {err:'أدخل المستحق (أجر اليوم أو الإجمالي)'};
    const name=String(f.name||'').trim();
    const emp=employees.find(e=>String(e.fullname||'').trim()===name)||null;
    let guardId, guardType, guardName=name;
    if(emp){ guardId=emp.id; guardType='employee'; guardName=emp.fullname; }
    else{
      if(name.split(/\s+/).filter(Boolean).length<4) return {err:'الحارس غير المسجّل في الموظفين يجب كتابة اسمه رباعياً'};
      const prev=(coverage||[]).find(c=>c.guardType==='manual'&&String(c.guardName||'').trim()===name&&c.guardId);
      const sg=((settings&&settings.supGuards)||[]).find(x=>String(x.name||'').trim()===name); guardId=(sg&&sg.id)||(prev?prev.guardId:('manual:'+Date.now())); guardType='manual';
    }
    const others=(coverage||[]).filter(c=>!(editId&&covIsSupport(c)&&c.supportId===editId));
    const dup=dates.find(d=>others.some(c=>String(c.date||'').slice(0,10)===d&&(guardType==='employee'?String(c.guardId||'')===String(guardId):String(c.guardName||'').trim()===guardName)));
    if(dup) return {err:'الحارس مسجّل بالفعل في تغطية أو دعم بتاريخ '+fmtDMY(dup)};
    if(f.pay==='payroll'){
      if(!emp||!employeeEligibleForHR(emp)) return {err:'«مع الرواتب» يحتاج حارساً موظفاً لديه عقد ومباشرة — اختر كاش أو حوالة'};
      const lk=dates.find(d=>payPaidLock(d.slice(0,7),emp.id));
      if(lk) return {err:'تم صرف راتب هذا الحارس عن شهر '+monthLabel(lk.slice(0,7))+' — اختر كاش/حوالة أو ألغِ الصرف أولاً'};
    }
    const info=supNextNo(f.project,f.date);
    let minuteNo=f.no||info.no, reserve=!editId&&minuteNo===info.no, supportId=editId||('s'+Date.now());
    if(editId){
      const old=supRecs(editId);
      if(old[0]&&old[0].minuteNo) minuteNo=old[0].minuteNo;
      old.forEach(covClearAttendance);
      coverage=coverage.filter(c=>!(covIsSupport(c)&&c.supportId===editId));
    }
    const base=Math.floor(total/dates.length*100)/100, holder=(f.pay==='transfer'&&f.holder)?f.holder:guardName;
    dates.forEach((d,i)=>{
      const amt=i===dates.length-1?r2(total-base*(dates.length-1)):base;
      const rec={id:'c'+Date.now()+'_'+i+Math.random().toString(36).slice(2,5),kind:'support',supportId,
        guardId,guardName,guardType,shift:f.shift||'',location:f.project,date:d,absentId:'',absentName:'',status:'دعم',penaltyType:'',
        paystatus:f.pay,amount:amt,amountManual:true,projectGuardSalary:projectGuardSalary(f.project),holder,delegated:false,delegateHolder:'',
        iban:f.pay==='transfer'?String(f.iban||'').toUpperCase():'',bank:f.pay==='transfer'?(f.bank||''):'',accountno:f.pay==='transfer'?(f.account||''):'',
        notes:f.notes||'',minuteNo,supFrom:f.from,supTo:f.to,supDate:f.date,supReason:f.reason||'',supIdnum:f.idnum||'',supNat:f.nat||'',supPhone:f.phone||'',supFromProject:f.fromProject||''};
      coverage.push(rec); covApplyAttendance(rec);
    });
    if(reserve) supReserveNo(info);
    saveCoverage();
    return {supportId,no:minuteNo,days:dates.length};
  }
  function supDelete(id){
    const recs=supRecs(id); if(!recs.length) return;
    if(!confirm(`حذف تسجيل الدعم للحارس «${recs[0].guardName}» (${recs.length} يوم)؟ سيُزال من الحضور والرواتب أيضاً.`)) return;
    recs.forEach(covClearAttendance);
    coverage=coverage.filter(c=>!(covIsSupport(c)&&c.supportId===id));
    saveCoverage(); renderCoverage(); showToast('تم حذف تسجيل الدعم');
  }
  function supCloseForm(){ document.getElementById('supFormModal')?.remove(); document.removeEventListener('keydown',supFormKey); }
  function supFormKey(ev){ if(ev.key!=='Escape') return; const gm=document.getElementById('supGuardModal'); if(gm){ gm.remove(); return; } supCloseForm(); }
  /* حراس الدعم المضافون يدوياً (غير موظفين، بدون عقد أو مباشرة): يُحفظون في settings.supGuards ويظهرون في قائمة الاختيار */
  function supSavedGuards(){
    const out=[], seen=new Set(), push=x=>{ const n=String(x.name||'').trim(); if(!n||seen.has(n)) return; seen.add(n); out.push({id:x.id||'',name:n,idnum:x.idnum||'',nat:x.nat||'',phone:x.phone||''}); };
    ((settings&&settings.supGuards)||[]).forEach(push);
    (coverage||[]).filter(c=>c.guardType==='manual'&&c.guardName).forEach(c=>push({id:c.guardId,name:c.guardName,idnum:c.supIdnum,nat:c.supNat,phone:c.supPhone}));
    return out;
  }
  function supAddGuardDialog(onDone){
    document.getElementById('supGuardModal')?.remove();
    const m=document.createElement('div'); m.id='supGuardModal'; m.className='sup-overlay'; m.style.zIndex=9995;
    m.innerHTML=`<div class="sup-box" role="dialog" aria-modal="true" style="width:min(520px,100%)">
      <div class="sup-head"><h3>إضافة حارس دعم جديد</h3><button type="button" class="btn btn-sm" id="sg_x" title="إغلاق">✕</button></div>
      <p class="sup-hint">لحارس غير مسجّل في الموظفين — لا يحتاج عقداً ولا مباشرة. سيظهر في قائمة الاختيار في المرات القادمة.</p>
      <div class="field-grid">
        <div class="field full"><label>الاسم (رباعي)</label><input type="text" id="sg_name" autocomplete="off"></div>
        <div class="field"><label>رقم الهوية / الإقامة</label><input type="text" id="sg_idnum" class="mono" inputmode="numeric"></div>
        <div class="field"><label>الجنسية</label><input type="text" id="sg_nat"></div>
        <div class="field"><label>رقم الجوال</label><input type="tel" id="sg_phone" class="mono" inputmode="tel"></div>
      </div>
      <div class="sup-actions"><button type="button" class="btn btn-primary" id="sg_save">حفظ وإضافة للقائمة</button><button type="button" class="btn" id="sg_cancel">إلغاء</button></div>
    </div>`;
    document.body.appendChild(m);
    const g=id=>m.querySelector('#'+id), close=()=>m.remove();
    g('sg_x').onclick=close; g('sg_cancel').onclick=close;
    m.addEventListener('mousedown',ev=>{ if(ev.target===m) close(); });
    g('sg_save').onclick=()=>{
      const v=id=>String(g(id).value||'').trim().replace(/\s+/g,' ');
      const name=v('sg_name');
      if(name.split(' ').filter(Boolean).length<4){ showToast('اكتب اسم الحارس رباعياً'); g('sg_name').focus(); return; }
      if(employees.some(e=>String(e.fullname||'').trim()===name)){ showToast('هذا الاسم موجود بالفعل ضمن الموظفين — اخترْه من القائمة'); return; }
      if(supSavedGuards().some(x=>x.name===name)){ showToast('هذا الحارس مضاف بالفعل — اخترْه من القائمة'); return; }
      const rec={id:'manual:'+Date.now(),name,idnum:normalizeDigits(g('sg_idnum').value),nat:v('sg_nat'),phone:v('sg_phone')};
      if(!settings||typeof settings!=='object') settings={};
      if(!Array.isArray(settings.supGuards)) settings.supGuards=[];
      settings.supGuards.push(rec);
      persistCloud('تمت إضافة الحارس');
      close(); if(onDone) onDone(rec);
    };
    document.addEventListener('keydown',supFormKey);
    g('sg_name').focus();
  }
  function supOpenForm(editId,preset){
    supCloseForm();
    const edit=editId?supData(supRecs(editId)):null;
    if(editId&&!edit){ showToast('تعذر العثور على التسجيل'); return; }
    const P=edit||preset||{};
    const projNames=[...new Set(projects.map(p=>String(p?.name||'').trim()).filter(Boolean))];
    const emps=employees.filter(e=>e&&e.fullname), shifts=coverageShifts(), today=todayISO(); let saved=supSavedGuards();
    const m=document.createElement('div'); m.id='supFormModal'; m.className='sup-overlay';
    m.innerHTML=`<div class="sup-box" role="dialog" aria-modal="true">
      <div class="sup-head"><h3>${edit?'تعديل تسجيل حارس دعم':'تسجيل حارس دعم مؤقت'}</h3><button type="button" class="btn btn-sm" id="sup_x" title="إغلاق">✕</button></div>
      <p class="sup-hint">حارس إضافي لمدة مؤقتة (بدون عقد أو مباشرة). يُسجَّل لكل يوم دعم ويُرحَّل تلقائياً إلى الحضور والانصراف والرواتب وحسابات المشروع، ويُصدر له محضر رسمي يوقّعه الحارس والإدارة.</p>
      <div class="field-grid">
        <div class="field"><label>اسم الحارس</label><div class="sup-namerow"><select id="sup_name"></select><button type="button" class="btn btn-sm btn-primary" id="sup_addguard" title="إضافة حارس غير مسجّل (بدون عقد أو مباشرة)">+ إضافة حارس</button></div></div>
        <div class="field"><label>رقم الهوية / الإقامة</label><input type="text" id="sup_idnum" class="mono" inputmode="numeric"></div>
        <div class="field"><label>الجنسية</label><input type="text" id="sup_nat"></div>
        <div class="field"><label>رقم الجوال</label><input type="tel" id="sup_phone" class="mono" inputmode="tel"></div>
        <div class="field"><label>مشروع الدعم (موقع العمل)</label><select id="sup_project"><option value="">اختر المشروع</option>${projNames.map(x=>`<option value="${escapeAttr(x)}">${escapeHtml(x)}</option>`).join('')}</select></div>
        <div class="field"><label>مشروع الحارس الأصلي (اختياري)</label><input type="text" id="sup_fromproj" list="sup_projlist" autocomplete="off"><datalist id="sup_projlist">${projNames.map(x=>`<option value="${escapeAttr(x)}"></option>`).join('')}</datalist></div>
        <div class="field"><label>الوردية</label><select id="sup_shift"><option value="">—</option>${shifts.map(x=>`<option value="${escapeAttr(x)}">${escapeHtml(x)}</option>`).join('')}</select></div>
        <div class="field"><label>بداية الدعم</label><input type="date" id="sup_from" value="${today}"></div>
        <div class="field"><label>نهاية الدعم</label><input type="date" id="sup_to" value="${today}"></div>
        <div class="field"><label>عدد الأيام</label><input type="number" id="sup_days" readonly></div>
        <div class="field"><label>تاريخ المحضر</label><input type="date" id="sup_date" value="${today}"></div>
        <div class="field full"><label>سبب الدعم</label><input type="text" id="sup_reason" value="بناءً على طلب العميل لتعزيز الحراسة بشكل مؤقت"></div>
        <div class="field"><label>طريقة صرف المستحق</label><select id="sup_pay"><option value="cash">كاش</option><option value="transfer">حوالة بنكية</option><option value="payroll">مع الرواتب</option></select></div>
        <div class="field"><label>أجر اليوم (ريال)</label><input type="number" id="sup_rate" min="0" step="0.01"></div>
        <div class="field"><label>إجمالي المستحق (ريال)</label><input type="number" id="sup_total" min="0" step="0.01"></div>
        <div class="field full"><small class="field-note" id="sup_payhint"></small></div>
        <div class="field" data-sup-pay="transfer"><label>رقم الآيبان البنكي</label><input type="text" id="sup_iban" class="mono" maxlength="24" placeholder="SAxxxxxxxxxxxxxxxxxxxxxx"></div>
        <div class="field" data-sup-pay="transfer"><label>اسم صاحب الحساب</label><input type="text" id="sup_holder"></div>
        <div class="field" data-sup-pay="transfer"><label>البنك</label><input type="text" id="sup_bank" readonly></div>
        <div class="field" data-sup-pay="transfer"><label>رقم الحساب</label><input type="text" id="sup_account" class="mono" readonly></div>
        <div class="field full"><label>ملاحظات</label><input type="text" id="sup_notes"></div>
        <div class="field"><label>رقم المحضر</label><input type="text" id="sup_no" class="mono"></div>
      </div>
      <div class="sup-actions"><button type="button" class="btn btn-primary" id="sup_save">${edit?'حفظ التعديل':'حفظ التسجيل'}</button><button type="button" class="btn" id="sup_savemin">حفظ + عرض المحضر</button>${edit?'':'<button type="button" class="btn" id="sup_saveadd">حفظ وإضافة حارس آخر</button>'}<button type="button" class="btn" id="sup_cancel">إلغاء</button></div>
    </div>`;
    document.body.appendChild(m);
    const g=id=>m.querySelector('#'+id);
    const set=(id,v)=>{ if(v!=null&&v!=='') g(id).value=v; };
    let noInfo=null;
    function fillNames(sel){
      saved=supSavedGuards();
      const el=g('sup_name'), cur=sel!=null?sel:el.value;
      const names=new Set(emps.map(e=>String(e.fullname).trim()));
      const extra=(cur&&!names.has(cur)&&!saved.some(x=>x.name===cur))?[{name:cur}]:[];
      el.innerHTML='<option value="">اختر الحارس</option>'
        +'<optgroup label="الموظفون">'+emps.map(e=>`<option value="${escapeAttr(e.fullname)}">${escapeHtml(e.fullname)}</option>`).join('')+'</optgroup>'
        +((saved.length||extra.length)?'<optgroup label="حراس دعم مضافون (بدون عقد)">'+[...saved,...extra].map(x=>`<option value="${escapeAttr(x.name)}">${escapeHtml(x.name)}</option>`).join('')+'</optgroup>':'');
      el.value=cur||'';
    }
    function recalc(){
      const n=supDatesBetween(g('sup_from').value,g('sup_to').value).length;
      g('sup_days').value=n||'';
      const rate=Number(g('sup_rate').value)||0;
      if(g('sup_total').dataset.manual!=='1') g('sup_total').value=(rate&&n)?(rate*n).toFixed(2):'';
    }
    function refreshNo(){
      noInfo=supNextNo(g('sup_project').value,g('sup_date').value);
      if(g('sup_no').dataset.manual!=='1') g('sup_no').value=noInfo.no;
    }
    function payHint(){
      const p=g('sup_pay').value, nm=g('sup_name').value.trim(), e=emps.find(x=>String(x.fullname||'').trim()===nm), h=g('sup_payhint');
      m.querySelectorAll('[data-sup-pay]').forEach(el=>{ el.style.display=el.dataset.supPay===p?'':'none'; });
      if(p==='payroll') h.textContent=(!e||!employeeEligibleForHR(e))?'⚠ «مع الرواتب» يحتاج حارساً موظفاً لديه عقد ومباشرة (غير مضاف على مسير الرواتب حالياً) — اختر كاش أو حوالة.':'يُضاف مستحق كل يوم دعم إلى راتب الشهر الذي يقع فيه اليوم.';
      else if(p==='transfer') h.textContent='حوالة بنكية: لا تنزل في الرواتب، ويُسجَّل يوم الدعم في الحضور والانصراف («ط»).';
      else h.textContent='كاش: لا تنزل في الرواتب، ويُسجَّل يوم الدعم في الحضور والانصراف («ط») ويوقّع الحارس إقرار استلام في المحضر.';
    }
    function refreshBank(){
      const el=g('sup_iban'); let v=String(el.value||'').toUpperCase().replace(/\s+/g,'');
      if(v && !v.startsWith('SA')) v='SA'+v.replace(/[^0-9]/g,'');
      v=v.slice(0,24); el.value=v;
      g('sup_bank').value=v.length>=6?(SA_BANKS[v.slice(4,6)]||''):'';
      g('sup_account').value=v.length===24?v.slice(-18):'';
    }
    g('sup_rate').addEventListener('input',()=>{ g('sup_total').dataset.manual=''; recalc(); });
    g('sup_total').addEventListener('input',()=>{ g('sup_total').dataset.manual='1'; });
    g('sup_no').addEventListener('input',()=>{ g('sup_no').dataset.manual='1'; });
    g('sup_from').addEventListener('change',()=>{ if(g('sup_to').value<g('sup_from').value) g('sup_to').value=g('sup_from').value; g('sup_total').dataset.manual=''; recalc(); });
    g('sup_to').addEventListener('change',()=>{ g('sup_total').dataset.manual=''; recalc(); });
    g('sup_date').addEventListener('change',refreshNo);
    g('sup_pay').addEventListener('change',payHint);
    g('sup_iban').addEventListener('input',refreshBank);
    g('sup_project').addEventListener('change',()=>{
      const s=projectGuardSalary(g('sup_project').value);
      if(g('sup_rate').dataset.manual!=='1' && !edit) g('sup_rate').value=s?(s/daysInMonth((g('sup_from').value||todayISO()).slice(0,7))).toFixed(2):'';
      g('sup_total').dataset.manual=''; recalc(); refreshNo();
    });
    g('sup_rate').addEventListener('input',()=>{ g('sup_rate').dataset.manual='1'; });
    g('sup_name').addEventListener('change',()=>{
      const nm=g('sup_name').value.trim(), e=emps.find(x=>String(x.fullname||'').trim()===nm);
      payHint(); const sg=saved.find(x=>x.name===nm); if(sg&&!e){ if(sg.idnum) g('sup_idnum').value=sg.idnum; if(sg.nat) g('sup_nat').value=sg.nat; if(sg.phone) g('sup_phone').value=sg.phone; } if(!e) return;
      if(e.idnum) g('sup_idnum').value=e.idnum;
      if(e.nationality) g('sup_nat').value=e.nationality;
      if(e.phone) g('sup_phone').value=e.phone;
      if(e.project && !g('sup_fromproj').value) g('sup_fromproj').value=e.project;
      if(e.iban && !g('sup_iban').value){ g('sup_iban').value=e.iban; refreshBank(); if(!g('sup_holder').value) g('sup_holder').value=e.fullname; }
    });
    // تعبئة أولية (تعديل أو إضافة حارس آخر بنفس البيانات)
    fillNames(P.name||''); set('sup_idnum',P.idnum); set('sup_nat',P.nat); set('sup_phone',P.phone);
    if(P.project) g('sup_project').value=P.project; set('sup_fromproj',P.fromProject); if(P.shift) g('sup_shift').value=P.shift;
    set('sup_from',P.from); set('sup_to',P.to); set('sup_date',P.date); if(P.reason!=null&&P.reason!=='') g('sup_reason').value=P.reason;
    if(P.pay) g('sup_pay').value=P.pay;
    if(P.rate) { g('sup_rate').value=P.rate; g('sup_rate').dataset.manual='1'; }
    if(edit){ g('sup_total').value=P.total; g('sup_total').dataset.manual='1'; g('sup_no').value=P.no; g('sup_no').dataset.manual='1'; }
    set('sup_iban',P.iban); set('sup_holder',P.holder); set('sup_notes',P.notes);
    refreshBank(); if(!edit) recalc(); else { g('sup_days').value=supDatesBetween(g('sup_from').value,g('sup_to').value).length||''; }
    refreshNo(); payHint();
    const close=supCloseForm;
    g('sup_x').onclick=close; g('sup_cancel').onclick=close;
    m.addEventListener('mousedown',ev=>{ if(ev.target===m) close(); });
    document.addEventListener('keydown',supFormKey);
    function collect(){
      const v=id=>String(g(id).value||'').trim();
      return {name:v('sup_name'),idnum:v('sup_idnum'),nat:v('sup_nat'),phone:v('sup_phone'),project:v('sup_project'),fromProject:v('sup_fromproj'),shift:v('sup_shift'),
        from:v('sup_from'),to:v('sup_to'),date:v('sup_date')||today,reason:v('sup_reason'),pay:v('sup_pay')||'cash',rate:Number(g('sup_rate').value)||0,total:Number(g('sup_total').value)||0,
        iban:v('sup_iban'),holder:v('sup_holder'),bank:v('sup_bank'),account:v('sup_account'),notes:v('sup_notes'),no:v('sup_no')};
    }
    function doSave(after){
      const f=collect();
      if(!f.name){ showToast('اختر الحارس من القائمة أو أضف حارساً جديداً'); g('sup_name').focus(); return; }
      if(!f.project){ showToast('اختر مشروع الدعم'); g('sup_project').focus(); return; }
      const r=supSave(f,editId||null);
      if(r.err){ showToast(r.err); return; }
      close(); renderCoverage();
      showToast((edit?'تم تحديث تسجيل الدعم':'تم تسجيل الدعم')+` (${r.days} يوم) — ورُحِّل إلى الحضور والانصراف`+(f.pay==='payroll'?' والرواتب':''));
      if(after==='minute') supShowMinute(r.supportId);
      else if(after==='add') supOpenForm(null,{project:f.project,fromProject:'',shift:f.shift,from:f.from,to:f.to,date:f.date,reason:f.reason,pay:f.pay,rate:f.rate});
    }
    g('sup_save').onclick=()=>doSave('');
    g('sup_savemin').onclick=()=>doSave('minute');
    if(g('sup_saveadd')) g('sup_saveadd').onclick=()=>doSave('add');
    g('sup_addguard').onclick=()=>supAddGuardDialog(rec=>{
      fillNames(rec.name);
      g('sup_name').dispatchEvent(new Event('change'));
    });
    g('sup_name').focus();
  }
  function supPage(d){
    const v=t=>escapeHtml(String(t==null?'':t));
    const region=supRegionOf(d.project), mgr=(settings&&settings.manager)||'';
    const dt=iso=>iso?`${covWeekday(iso)} ${fmtDMY(iso)}`:'';
    const days=Number(d.days)||supDatesBetween(d.from,d.to).length;
    const payTxt=SUP_PAY_LABELS[d.pay]||SUP_PAY_LABELS.cash;
    const amt=d.total?docNum(d.total):'';
    const monthTxt=(d.months||[]).map(monthLabel).join('، ');
    const td=(t,extra)=>`<td${extra||''}>${blank(t)}</td>`;
    const t1=`<table class="doc-mini-table"><tbody>
      <tr><th style="width:18%">اسم الحارس</th><td style="width:32%"><b>${blank(d.name)}</b></td><th style="width:18%">رقم الهوية / الإقامة</th>${td(d.idnum,' style="width:32%" dir="ltr"')}</tr>
      <tr><th>الجنسية</th>${td(d.nat)}<th>رقم الجوال</th>${td(d.phone,' dir="ltr"')}</tr>
      <tr><th>الصفة</th><td>حارس أمن دعم (تكليف مؤقت)</td><th>الرقم الوظيفي</th><td>${d.empcode?v(d.empcode):'لا يوجد'}</td></tr></tbody></table>`;
    const t2=`<table class="doc-mini-table"><tbody>
      <tr><th style="width:18%">رقم المحضر</th>${td(d.no,' style="width:32%" dir="ltr"')}<th style="width:18%">تاريخ المحضر</th>${td(dt(d.date),' style="width:32%"')}</tr>
      <tr><th>مشروع الدعم / الموقع</th>${td(d.project)}<th>المنطقة</th>${td(region)}</tr>
      <tr><th>بداية الدعم</th>${td(dt(d.from))}<th>نهاية الدعم</th>${td(dt(d.to))}</tr>
      <tr><th>عدد أيام الدعم</th>${td(days?days+' '+(days<=10?'أيام':'يوماً'):'')}<th>الوردية</th>${td(d.shift)}</tr>
      ${d.fromProject?`<tr><th>مشروع الحارس الأصلي</th><td colspan="3">${v(d.fromProject)}</td></tr>`:''}
      <tr><th>سبب الدعم</th><td colspan="3">${blank(d.reason)}</td></tr></tbody></table>`;
    let payRows=`<tr><th style="width:18%">أجر اليوم (ريال)</th>${td(d.rate?docNum(d.rate):'',' style="width:32%"')}<th style="width:18%">إجمالي المستحق (ريال)</th><td style="width:32%"><b>${blank(amt)}</b></td></tr>
      <tr><th>طريقة الصرف</th><td><b>${v(payTxt)}</b></td>`;
    if(d.pay==='transfer') payRows+=`<th>اسم صاحب الحساب</th>${td(d.holder||d.name)}</tr>
      <tr><th>البنك</th>${td(d.bank)}<th>رقم الحساب</th>${td(d.account,' dir="ltr"')}</tr>
      <tr><th>رقم الآيبان</th><td colspan="3" dir="ltr" style="text-align:center;font-weight:700;letter-spacing:1px">${d.iban?v(d.iban):'<span class="blank">SA......................</span>'}</td></tr>`;
    else if(d.pay==='payroll') payRows+=`<th>يُصرف مع رواتب</th>${td(monthTxt)}</tr>`;
    else payRows+=`<th>الاستلام</th><td>نقداً بتوقيع المستلم</td></tr>`;
    if(d.notes) payRows+=`<tr><th>ملاحظات</th><td colspan="3">${v(d.notes)}</td></tr>`;
    const t3=`<table class="doc-mini-table"><tbody>${payRows}</tbody></table>`;
    const payClause = d.pay==='transfer'
      ? 'يُحوَّل المستحق إلى الحساب البنكي الموضح أعلاه، ويُعد إشعار الحوالة إثباتاً للسداد، ويتحمل الحارس صحة بيانات الحساب التي قدّمها.'
      : (d.pay==='payroll'
        ? `يُضاف المستحق إلى مسير الرواتب ويُصرف مع رواتب ${v(monthTxt||'..........')} بالطريقة المعتمدة لدى الشركة.`
        : 'يُسلَّم المستحق للحارس نقداً، ويُعد توقيعه على إقرار الاستلام أدناه إبراءً للذمة عن المبلغ المستلم.');
    const terms=[
      'التكليف مؤقت ومحدد بالمدة المذكورة أعلاه، وينتهي بانتهائها أو بانتهاء حاجة العميل إلى الدعم أيهما أقرب.',
      'لا يُعد هذا المحضر عقد عمل دائماً ولا مباشرة عمل، ولا يترتب عليه أي التزام بالتجديد أو الاستمرار بعد انتهاء مدة الدعم.',
      'يقتصر استحقاق الحارس على الأجر المحدد أعلاه عن الأيام التي عمل فيها فعلياً خلال فترة الدعم.',
      'يلتزم الحارس بتعليمات المشرف المسؤول وأنظمة الموقع والشركة، والحضور في المواعيد المحددة، وارتداء الزي الرسمي، وعدم ترك موقع العمل إلا بإذن.',
      payClause,
      'يقر الحارس بصحة بياناته الواردة في هذا المحضر، وبأنه اطلع عليه ووافق على ما ورد فيه.'
    ];
    const arNum=n=>String(n).replace(/\d/g,x=>'٠١٢٣٤٥٦٧٨٩'[x]);
    const termsHtml=terms.map((t,i)=>`<p class="sup-term">${arNum(i+1)}- ${t}</p>`).join('');
    const receipt=d.pay==='cash'?`<h3 class="cov-h">إقرار استلام المستحقات</h3>
      <p class="sup-term">أقر أنا الموقع أدناه باستلام مبلغ <b>${blank(amt)}</b> ريال نقداً مقابل فترة الدعم المذكورة، ولا أطالب الشركة بأي مبالغ أخرى عنها.<br>تاريخ الاستلام: ...................... &nbsp;&nbsp;&nbsp; التوقيع: ......................</p>`:'';
    const box=(title,name,l3)=>`<div class="cov-sign"><b>${title}</b><span>الاسم: ${name?`<u>${v(name)}</u>`:'..............................'}</span><span>التوقيع: ..............................</span><span>${l3||'التاريخ'}: ..............................</span></div>`;
    const body=`<p>إنه في يوم <b>${v(covWeekday(d.date))}</b> الموافق <b>${v(fmtDMY(d.date))}</b> تم تكليف الحارس الموضحة بياناته أدناه بالعمل <b>حارس دعم مؤقت (إضافي)</b> في مشروع / موقع <b>${v(d.project)}</b>${d.reason?'، '+v(d.reason):''}، وذلك للمدة المحددة أدناه، وفق البيانات والشروط التالية:</p>
      <h3 class="cov-h">أولاً: بيانات الحارس</h3>${t1}
      <h3 class="cov-h">ثانياً: بيانات التكليف</h3>${t2}
      <h3 class="cov-h">ثالثاً: المستحقات وطريقة الصرف</h3>${t3}
      <h3 class="cov-h">رابعاً: الشروط والإقرارات</h3>${termsHtml}
      ${receipt}
      <p class="sup-term">يقر الموقعون أدناه بصحة البيانات الواردة في هذا المحضر، وعليه جرى التوقيع.</p>
      <div class="cov-sign-row sup-sign">${box('الحارس (المكلَّف)',d.name)}${box('الإدارة',mgr,'الختم')}</div>`;
    return covPageShell('محضر تكليف حارس دعم مؤقت',body).replace('fj-doc-page cov-page','fj-doc-page cov-page sup-page');
  }
  // فتح محضر تسجيل دعم محفوظ (قابل للتعديل قبل الطباعة، Word حقيقي بورق الشركة)
  function supShowMinute(supportId){
    const d=supData(supRecs(supportId)); if(!d){ showToast('لا يوجد تسجيل دعم'); return; }
    covMinFile='محضر_حارس_دعم_'+(d.no||todayISO());
    covMinOpen(supPage(d),1,'محضر حارس دعم مؤقت — اضغط على أي نص لتعديله');
    supMakeEditable();
  }
  function supMakeEditable(){
    const m=document.getElementById('covMinutesModal'); if(!m) return;
    m.querySelectorAll('.fj-doc-content').forEach(c=>{ c.contentEditable='true'; c.spellcheck=false; });
    const w=m.querySelector('#covMinWord'); if(w) w.onclick=invRcvWord;
  }
  /* ===== قسم «حراس الدعم المؤقتين»: من المشروع الذي تم فيه الدعم، بأي تاريخ، وكم العدد ===== */
  function supFilterRecs(){
    const g=id=>document.getElementById(id)?.value||'';
    const pr=g('supFProject'), from=g('supFFrom'), to=g('supFTo'), q=g('supFSearch').trim().toLowerCase();
    return (coverage||[]).filter(c=>{
      if(!covIsSupport(c)) return false;
      const d=String(c.date||'').slice(0,10);
      if(pr && String(c.location||'').trim()!==pr) return false;
      if(from && d<from) return false;
      if(to && d>to) return false;
      if(q && ![c.guardName,c.location,c.supFromProject].some(x=>String(x||'').toLowerCase().includes(q))) return false;
      return true;
    });
  }
  function supGroupRows(recs){
    const map=new Map();
    recs.forEach(c=>{ const k=c.supportId||c.id; if(!map.has(k)) map.set(k,[]); map.get(k).push(c); });
    return [...map.entries()].map(([id,list])=>{
      list.sort((a,b)=>String(a.date||'').localeCompare(String(b.date||'')));
      const f=list[0];
      return {id,f,list,from:String(f.date||'').slice(0,10),to:String(list[list.length-1].date||'').slice(0,10),days:list.length,amount:r2(list.reduce((t,c)=>t+(Number(c.amount)||0),0))};
    }).sort((a,b)=>b.from.localeCompare(a.from));
  }

  /* ===== متابعة موظفين: مستندات كل حارس + نسبة الإنجاز ===== */
  const FOLLOWUP_COLS=[
    {k:'contract',label:'عقد',auto:e=>(contracts||[]).some(c=>c && c.empId===e.id) || !!fileEntryFor(e,'contractCopy')},
    {k:'commencement',label:'مباشرة',auto:e=>(commencements||[]).some(c=>c && c.empId===e.id && c.startDate) || !!fileEntryFor(e,'commencement')},
    {k:'tawakkalna',label:'هوية توكلنا'},
    {k:'iban',label:'ايبان بنكي',auto:e=>!!String(e.iban||'').trim() || !!fileEntryFor(e,'bankIban')},
    {k:'delegation',label:'مذكرة تفويض',onlyIf:e=>followupIsDelegated(e),auto:e=>!!fileEntryFor(e,'delegationMemo') || !!e.delegate_memo},
    {k:'gosi',label:'اقرار التأمينات الاجتماعية'},
    {k:'medical',label:'الكشف الطبي'},
    {k:'criminal',label:'صحيفة السوابق',auto:e=>!!fileEntryFor(e,'criminalRecord')},
    {k:'address',label:'العنوان الوطني',auto:e=>!!fileEntryFor(e,'nationalAddress')},
    {k:'photo',label:'صورة شخصية'},
    {k:'cv',label:'السي في',auto:e=>!!fileEntryFor(e,'cv')},
    {k:'kafala',label:'كفالة حضورية'},
    {k:'qualification',label:'المؤهل العملي'}
  ];
  const FOLLOWUP_REQ={contract:'عقد العمل',commencement:'مباشرة العمل',tawakkalna:'هوية توكلنا',iban:'الايبان البنكي',delegation:'مذكرة التفويض',gosi:'اقرار التأمينات الاجتماعية',medical:'الكشف الطبي',criminal:'صحيفة السوابق',address:'العنوان الوطني',photo:'صورة شخصية',cv:'السيرة الذاتية (CV)',kafala:'كفالة حضورية وغرم (مع صورة بطاقة أحوال الكفيل)',qualification:'المؤهل العملي'};
  let followupBound=false, followupRepId='', followupRepMode='one';
  const followupSel=new Set(); // الحراس المحددون (للتقرير فقط — لا يغيّر علامات المستندات)
  function followupIsDelegated(e){ return !!(e && (e.bankAccountType==='تفويض بنكي' || String(e.delegate_name||'').trim())); }
  // نفس الحارس في أكثر من مشروع = سجلات بنفس رقم الهوية
  function followupIdKey(e){ return String((e&&e.idnum)||'').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\s+/g,''); }
  function followupTwins(e){ const k=followupIdKey(e); return k ? (employees||[]).filter(x=>x && followupIdKey(x)===k) : [e]; }
  // قيمة السجل الواحد: ما اختاره المستخدم يدوياً إن وُجد، وإلا ما سُجّل تلقائياً في النظام
  function followupOwn(e,col){
    const fu=(e.followup && typeof e.followup==='object') ? e.followup : {};
    if(typeof fu[col.k]==='boolean') return {on:fu[col.k],auto:false};
    const a=col.auto ? !!col.auto(e) : false;
    return {on:a,auto:a};
  }
  // الخانة معلّمة لو معلّمة في أي مشروع لنفس الحارس
  function followupCell(e,col){
    if(col.onlyIf && !col.onlyIf(e)) return {na:true,on:false,auto:false};
    const own=followupOwn(e,col);
    if(own.on) return {na:false,on:true,auto:own.auto};
    const on=followupTwins(e).some(x=>followupOwn(x,col).on);
    return {na:false,on,auto:on};
  }
  function followupSet(e,key,val){
    followupTwins(e).forEach(x=>{ if(!x.followup || typeof x.followup!=='object') x.followup={}; x.followup[key]=val; });
  }
  function followupProgress(e){
    let done=0,total=0;
    FOLLOWUP_COLS.forEach(c=>{ const s=followupCell(e,c); if(s.na) return; total++; if(s.on) done++; });
    return {done,total,pct:total?Math.round(done*100/total):0};
  }
  function followupMissing(e){ return FOLLOWUP_COLS.filter(c=>{ const s=followupCell(e,c); return !s.na && !s.on; }).map(c=>FOLLOWUP_REQ[c.k]||c.label); }
  function followupSetRow(e,val){
    if(!e.followup || typeof e.followup!=='object') e.followup={};
    FOLLOWUP_COLS.forEach(c=>{ if(!followupCell(e,c).na) e.followup[c.k]=val; });
  }
  function normalizeArabicSearch(s){
    return String(s||'').toLowerCase().replace(/[\u064B-\u065F\u0640]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/\s+/g,' ').trim();
  }
  function followupFiltered(){
    const proj=document.getElementById('fuProject')?.value||'';
    const q=normalizeArabicSearch(document.getElementById('fuSearch')?.value||'');
    const stF=document.getElementById('fuStatus')?.value||'';
    return (employees||[]).filter(e=>{
      if(proj && !sameProjectName(e.project,proj)) return false;
      if(q && !normalizeArabicSearch([e.fullname,e.empcode].join(' ')).includes(q)) return false;
      if(stF){ const ks=empStatusPeriods(e).map(p=>p.k); if(stF==='__none'){ if(ks.length) return false; } else if(!ks.includes(stF)) return false; }
      return true;
    }).sort((a,b)=>String(a.fullname||'').localeCompare(String(b.fullname||''),'ar'));
  }
  const FU_ACK_CLAUSE='أقر أنا الموقع أدناه بأنني اطلعت على المستندات الناقصة الموضحة أعلاه، وأتعهد بإحضارها كاملة. وفي حال عدم إحضار جميع النواقص يحق للشركة الخصم من راتبي أو إيقاف صرف راتبي حتى استكمالها.';
  function followupReportText(e){
    const miss=followupMissing(e);
    const head=`طلب استكمال مستندات\nالاسم: ${e.fullname||''}\nرقم الهوية: ${e.idnum||''}\nالمشروع: ${e.project||''}\n`;
    return head+(miss.length?'المطلوب تزويد الإدارة بالمستندات التالية:\n'+miss.map((m,i)=>`${i+1}- ${m}`).join('\n')+'\n\nإقرار وتعهد: '+FU_ACK_CLAUSE+'\n\nاسم الحارس: ....................   التوقيع: ....................   التاريخ: ....................':'كل المستندات المطلوبة مكتملة.');
  }
  function followupShowReport(id){
    const e=employees.find(x=>x.id===id); if(!e) return;
    followupRepId=id; followupRepMode='one'; document.getElementById('fuDialog')?.classList.remove('fu-wide');
    const miss=followupMissing(e), pr=followupProgress(e);
    const box=document.getElementById('fuDialog'), modal=document.getElementById('fuModal'); if(!box||!modal) return;
    box.innerHTML=`<h3>طلب استكمال مستندات</h3>
      <div class="fu-rep-info"><div><span>الاسم</span><b>${escapeHtml(e.fullname||'—')}</b></div><div><span>رقم الهوية</span><b class="mono">${escapeHtml(e.idnum||'—')}</b></div><div><span>المشروع</span><b>${escapeHtml(e.project||'—')}</b></div><div><span>نسبة الاستكمال</span><b class="mono">${pr.pct}% (${pr.done}/${pr.total})</b></div></div>
      ${miss.length?`<p class="fu-rep-lead">المطلوب تزويد الإدارة بالمستندات التالية (${miss.length}):</p><ol class="fu-rep-list">${miss.map(m=>`<li>${escapeHtml(m)}</li>`).join('')}</ol><p class="fu-rep-lead" style="border:1px solid #f0b429;background:#fff8e6;padding:8px 10px;border-radius:8px;color:#7a4b00"><b>إقرار وتعهد:</b> ${escapeHtml(FU_ACK_CLAUSE)}</p>`:'<p class="fu-ok">كل المستندات المطلوبة مكتملة ✓</p>'}
      <div class="fu-rep-actions"><button type="button" class="btn btn-primary" data-fu-act="print">طباعة</button><button type="button" class="btn" data-fu-act="copy">نسخ النص</button><button type="button" class="btn" data-fu-act="close">إغلاق</button></div>`;
    modal.hidden=false; box.scrollTop=0;
  }
  // صفحة «إقرار بالنواقص» لحارس واحد (تُستخدم للطباعة الفردية والمجمعة)
  function followupAckPageHtml(e){
    const miss=followupMissing(e);
    return `<div class="pg"><h2>${miss.length?'إقرار بالنواقص وتعهد باستكمال المستندات':'طلب استكمال مستندات'}</h2><table class="i"><tr><th>الاسم</th><td>${escapeHtml(e.fullname||'')}</td><th>رقم الهوية</th><td>${escapeHtml(e.idnum||'')}</td></tr><tr><th>المشروع</th><td>${escapeHtml(e.project||'')}</td><th>الرقم الوظيفي</th><td>${escapeHtml(e.empcode||'')}</td></tr></table>${miss.length?'<p><b>المطلوب تزويد الإدارة بالمستندات التالية:</b></p><ol>'+miss.map(m=>'<li>'+escapeHtml(m)+'</li>').join('')+'</ol><div class="ack"><b>إقرار وتعهد:</b><br>'+escapeHtml(FU_ACK_CLAUSE)+'</div><table class="sg"><tr><td>اسم الحارس: ........................................</td><td>التوقيع: ............................</td><td>التاريخ: ......../......../............</td></tr></table>':'<p class="ok">كل المستندات المطلوبة مكتملة ✓</p>'}<div class="d">التاريخ: ${escapeHtml(fmtDMY(todayISO()))}</div></div>`;
  }
  function followupAckDocHtml(list){
    return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>إقرار بالنواقص</title><style>body{font-family:Tahoma,Arial,sans-serif;margin:24px;color:#111}h2{text-align:center;margin:0 0 18px}table.i{width:100%;border-collapse:collapse;margin-bottom:16px}table.i th,table.i td{border:1px solid #999;padding:7px 10px;text-align:start;font-size:14px}table.i th{background:#e6edf7;width:22%}ol{font-size:16px;line-height:2.1}.ack{border:1.5px solid #333;padding:10px 12px;font-size:15px;line-height:1.9;margin-top:14px}table.sg{width:100%;margin-top:34px;font-size:14px}table.sg td{padding:6px 4px}.ok{font-size:16px;color:#1b7a4b}.d{text-align:end;font-size:12px;color:#555;margin-top:30px}@page{size:A4 portrait;margin:14mm}.pg{page-break-after:always}.pg:last-child{page-break-after:auto}</style></head><body>${list.map(followupAckPageHtml).join('')}</body></html>`;
  }
  function followupPrintReport(){
    const e=employees.find(x=>x.id===followupRepId); if(!e) return;
    const miss=followupMissing(e);
    const w=window.open('','_blank'); if(!w){ showToast('اسمح بالنوافذ المنبثقة للطباعة'); return; }
    w.document.write(followupAckDocHtml([e]));
    w.document.close(); w.focus(); setTimeout(()=>{ try{w.print();}catch(_){} },300);
  }
  function followupTarget(){
    const shown=followupFiltered(), sel=shown.filter(e=>followupSel.has(String(e.id)));
    return {list:sel.length?sel:shown, selected:sel.length>0};
  }
  function followupAllRows(){
    return followupTarget().list.map(e=>({e,miss:followupMissing(e)})).filter(r=>r.miss.length);
  }
  function followupAllText(){
    const rows=followupAllRows();
    if(!rows.length) return 'تقرير النواقص: كل المستندات المطلوبة مكتملة.';
    return `تقرير نواقص مستندات الحراس (${rows.length} حارس)\n\n`+rows.map((r,i)=>`${i+1}- ${r.e.fullname||''}${r.e.project?' ('+r.e.project+')':''}\n   الناقص: ${r.miss.join('، ')}`).join('\n');
  }
  function followupShowAll(){
    const T=followupTarget(), rows=followupAllRows(), total=T.list.length;
    const box=document.getElementById('fuDialog'), modal=document.getElementById('fuModal'); if(!box||!modal) return;
    followupRepMode='all'; box.classList.add('fu-wide');
    box.innerHTML=`<h3>تقرير النواقص لجميع الحراس</h3>
      <div class="fu-rep-info"><div><span>${T.selected?'الحراس المحددون':'الحراس المعروضون'}</span><b class="mono">${total}</b></div><div><span>حراس لديهم نواقص</span><b class="mono">${rows.length}</b></div></div>
      ${rows.length?`<div class="fu-all-wrap"><table class="fu-all"><thead><tr><th>#</th><th>اسم الحارس</th><th>المشروع</th><th>عدد الناقص</th><th>المستندات الناقصة</th></tr></thead><tbody>${rows.map((r,i)=>`<tr><td class="mono">${i+1}</td><td class="fu-all-n"><b>${escapeHtml(r.e.fullname||'—')}</b></td><td>${escapeHtml(r.e.project||'—')}</td><td class="mono">${r.miss.length}</td><td class="fu-all-m">${r.miss.map(m=>`<span class="pill pill-gray">${escapeHtml(m)}</span>`).join(' ')}</td></tr>`).join('')}</tbody></table></div>`:'<p class="fu-ok">كل المستندات المطلوبة مكتملة لجميع الحراس المعروضين ✓</p>'}
      ${rows.length?`<p class="fu-rep-lead" style="border:1px solid #f0b429;background:#fff8e6;padding:8px 10px;border-radius:8px;color:#7a4b00"><b>إقرار وتعهد (يُطبع لكل حارس في صفحة مستقلة للتوقيع):</b> ${escapeHtml(FU_ACK_CLAUSE)}</p>`:''}
      <div class="fu-rep-actions"><button type="button" class="btn btn-primary" data-fu-act="print">طباعة التقرير</button>${rows.length?`<button type="button" class="btn btn-primary" data-fu-act="acks">طباعة إقرارات النواقص (${rows.length})</button>`:''}<button type="button" class="btn" data-fu-act="copy">نسخ النص</button><button type="button" class="btn" data-fu-act="close">إغلاق</button></div>`;
    modal.hidden=false; box.scrollTop=0;
  }
  function followupPrintAcks(){
    const list=followupAllRows().map(r=>r.e); if(!list.length){ showToast('لا توجد نواقص'); return; }
    const w=window.open('','_blank'); if(!w){ showToast('اسمح بالنوافذ المنبثقة للطباعة'); return; }
    w.document.write(followupAckDocHtml(list));
    w.document.close(); w.focus(); setTimeout(()=>{ try{w.print();}catch(_){} },300);
  }
  function followupPrintAll(){
    const rows=followupAllRows();
    const w=window.open('','_blank'); if(!w){ showToast('اسمح بالنوافذ المنبثقة للطباعة'); return; }
    const proj=document.getElementById('fuProject')?.value||'كل المشاريع';
    w.document.write(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>تقرير النواقص</title><style>body{font-family:Tahoma,Arial,sans-serif;margin:14px;color:#111}h2{text-align:center;margin:0 0 4px}.s{text-align:center;color:#555;font-size:12px;margin-bottom:12px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #999;padding:5px 7px;text-align:start;vertical-align:top}th{background:#e6edf7;text-align:center}td.c{text-align:center}tr{page-break-inside:avoid}.ok{text-align:center;font-size:15px;color:#1b7a4b}@page{size:A4 landscape;margin:8mm}</style></head><body><h2>تقرير نواقص مستندات الحراس</h2><div class="s">${escapeHtml(proj)} · عدد الحراس الناقصين: ${rows.length} · ${escapeHtml(fmtDMY(todayISO()))}</div>${rows.length?`<table><thead><tr><th>#</th><th>اسم الحارس</th><th>المشروع</th><th>عدد الناقص</th><th>المستندات الناقصة</th></tr></thead><tbody>${rows.map((r,i)=>`<tr><td class="c">${i+1}</td><td><b>${escapeHtml(r.e.fullname||'')}</b></td><td>${escapeHtml(r.e.project||'')}</td><td class="c">${r.miss.length}</td><td>${r.miss.map(m=>escapeHtml(m)).join('، ')}</td></tr>`).join('')}</tbody></table>`:'<p class="ok">كل المستندات المطلوبة مكتملة ✓</p>'}</body></html>`);
    w.document.close(); w.focus(); setTimeout(()=>{ try{w.print();}catch(_){} },300);
  }
  function followupBulk(val){
    const list=followupFiltered(); if(!list.length){ showToast('لا يوجد موظفون معروضون'); return; }
    list.forEach(e=>{ if(val) followupSel.add(String(e.id)); else followupSel.delete(String(e.id)); });
    renderFollowup();
  }
  /* ===== جداول الحضور: جدول أسبوعي لكل موقع (ورديات + راحات أسبوعية) ===== */
  const SCH_DAYS=['السبت','الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس','الجمعة'];
  const SCH_DEF_NAMES=['الأولى','الثانية','الثالثة'];
  let schBound=false, schProject='', schWeekISO='';
  function schWeekStart(iso){ const d=new Date(iso+'T00:00:00'); d.setDate(d.getDate()-((d.getDay()+1)%7)); return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`; }
  function schCfg(p){
    if(!schedules || typeof schedules!=='object' || Array.isArray(schedules)) schedules={};
    const c=schedules[p]=schedules[p]||{};
    if(!(Number(c.shifts)>=1 && Number(c.shifts)<=3)) c.shifts=2;
    c.shifts=Number(c.shifts);
    if(!Array.isArray(c.names)) c.names=[...SCH_DEF_NAMES];
    if(!Array.isArray(c.min)) c.min=[1,1,1];
    if(!c.base || typeof c.base!=='object') c.base={};
    if(!c.weeks || typeof c.weeks!=='object') c.weeks={};
    return c;
  }
  function schCols(ws){ return Array.from({length:7},(_,i)=>({iso:addDaysISO(ws,i)})); }
  function schGuards(p,cols){
    return (employees||[]).filter(e=>e && String(e.project||'').trim()===p && !empStoppedForCols(e,cols))
      .sort((a,b)=>String(a.fullname||'').localeCompare(String(b.fullname||''),'ar'));
  }
  function schClamp(cfg,v){ if(v==='R') return 'R'; const n=Math.min(Math.max(Number(v)||1,1),cfg.shifts); return String(n); }
  function schBaseOf(cfg,id){ const b=cfg.base[id]||{}; return {shift:Math.min(Math.max(Number(b.shift)||1,1),cfg.shifts), rest:(b.rest===0||Number(b.rest)>0)?Number(b.rest):-1}; }
  function schBaseCode(cfg,id,di){ const b=schBaseOf(cfg,id); return b.rest===di?'R':String(b.shift); }
  function schCode(cfg,id,ws,di){
    const o=cfg.weeks[ws] && cfg.weeks[ws][id] && cfg.weeks[ws][id][di];
    return o ? schClamp(cfg,o) : schBaseCode(cfg,id,di);
  }
  function schShiftName(cfg,s){ return String(cfg.names[s-1]||SCH_DEF_NAMES[s-1]||('وردية '+s)).trim(); }
  function schSave(){ persistCloud(''); }
  function renderSchedules(){
    const sel=document.getElementById('schProject'); if(!sel) return;
    const names=[...new Set((projects||[]).map(p=>String(p.name||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
    sel.innerHTML='<option value="">اختر الموقع</option>'+names.map(n=>`<option value="${escapeAttr(n)}">${escapeHtml(n)}</option>`).join('');
    if(schProject && !names.includes(schProject)) schProject='';
    sel.value=schProject;
    if(!schWeekISO) schWeekISO=schWeekStart(todayISO());
    document.getElementById('schWeek').value=schWeekISO;
    if(!schBound){
      schBound=true;
      document.getElementById('schProject').addEventListener('change',e=>{ schProject=e.target.value; renderSchedules(); });
      document.getElementById('schWeek').addEventListener('change',e=>{ if(e.target.value){ schWeekISO=schWeekStart(e.target.value); renderSchedules(); } });
      document.getElementById('schPrev').addEventListener('click',()=>{ schWeekISO=addDaysISO(schWeekISO,-7); renderSchedules(); });
      document.getElementById('schNext').addEventListener('click',()=>{ schWeekISO=addDaysISO(schWeekISO,7); renderSchedules(); });
      document.getElementById('schSettingsBtn').addEventListener('click',()=>{ if(!schProject){ showToast('اختر الموقع أولاً'); return; } const b=document.getElementById('schSettings'); b.hidden=!b.hidden; });
      document.getElementById('schPrint').addEventListener('click',()=>{ if(!schProject){ showToast('اختر الموقع أولاً'); return; } schPrint(); });
      document.getElementById('schClear').addEventListener('click',()=>{
        if(!schProject){ showToast('اختر الموقع أولاً'); return; }
        const cfg=schCfg(schProject); if(!cfg.weeks[schWeekISO]){ showToast('لا توجد تعديلات في هذا الأسبوع'); return; }
        delete cfg.weeks[schWeekISO]; schSave(); renderSchedules();
      });
      document.getElementById('schAuto').addEventListener('click',schAutoDistribute);
      document.getElementById('schSettings').addEventListener('change',ev=>{
        if(!schProject) return; const cfg=schCfg(schProject), t=ev.target;
        if(t.id==='schShifts'){ cfg.shifts=Number(t.value)||2; }
        else if(t.dataset.schName){ cfg.names[Number(t.dataset.schName)-1]=t.value.trim(); }
        else if(t.dataset.schMin){ cfg.min[Number(t.dataset.schMin)-1]=Math.max(0,Math.floor(Number(t.value)||0)); }
        else return;
        schSave(); renderSchedules();
      });
      document.getElementById('schBody').addEventListener('change',ev=>{
        const t=ev.target; if(!schProject || !t.dataset.emp) return;
        const cfg=schCfg(schProject), id=t.dataset.emp, ws=schWeekISO;
        if(t.classList.contains('sch-bshift')){ cfg.base[id]=cfg.base[id]||{}; cfg.base[id].shift=Number(t.value); }
        else if(t.classList.contains('sch-brest')){ cfg.base[id]=cfg.base[id]||{}; cfg.base[id].shift=schBaseOf(cfg,id).shift; cfg.base[id].rest=Number(t.value); }
        else if(t.classList.contains('sch-cell')){
          const di=Number(t.dataset.day);
          if(t.value===schBaseCode(cfg,id,di)){ if(cfg.weeks[ws]&&cfg.weeks[ws][id]){ delete cfg.weeks[ws][id][di]; if(!Object.keys(cfg.weeks[ws][id]).length) delete cfg.weeks[ws][id]; if(!Object.keys(cfg.weeks[ws]).length) delete cfg.weeks[ws]; } }
          else{ cfg.weeks[ws]=cfg.weeks[ws]||{}; cfg.weeks[ws][id]=cfg.weeks[ws][id]||{}; cfg.weeks[ws][id][di]=t.value; }
        } else return;
        schSave(); renderSchedules();
      });
    }
    const head=document.getElementById('schHead'), body=document.getElementById('schBody'), foot=document.getElementById('schFoot');
    const stats=document.getElementById('schStats'), settingsBox=document.getElementById('schSettings');
    const ws=schWeekISO, we=addDaysISO(ws,6);
    document.getElementById('schRange').textContent=`${fmtDMY(ws)} — ${fmtDMY(we)}`;
    if(!schProject){
      head.innerHTML=''; foot.innerHTML=''; stats.innerHTML=''; settingsBox.hidden=true; settingsBox.innerHTML='';
      document.getElementById('schPrintHead').textContent='';
      body.innerHTML='<tr><td class="sch-empty">اختر الموقع لعرض جدول الحضور الأسبوعي لحراسه.</td></tr>';
      return;
    }
    const cfg=schCfg(schProject), cols=schCols(ws), guards=schGuards(schProject,cols);
    document.getElementById('schPrintHead').textContent=`جدول حضور موقع ${schProject} — من ${fmtDMY(ws)} إلى ${fmtDMY(we)}`;
    // إعدادات الموقع
    const shiftBoxes=Array.from({length:cfg.shifts},(_,i)=>`<div class="sch-shiftbox"><div><label>اسم الوردية ${i+1}</label><input type="text" data-sch-name="${i+1}" value="${escapeAttr(schShiftName(cfg,i+1))}"></div><div><label>الحد الأدنى للحراس</label><input type="number" min="0" step="1" data-sch-min="${i+1}" value="${Number(cfg.min[i])||0}"></div></div>`).join('');
    settingsBox.innerHTML=`<div><label>عدد الورديات في اليوم</label><select id="schShifts">${[1,2,3].map(n=>`<option value="${n}"${cfg.shifts===n?' selected':''}>${n}</option>`).join('')}</select></div>${shiftBoxes}`;
    // الرأس
    head.innerHTML=`<tr><th class="sch-n">م</th><th class="sch-name">الحارس</th><th class="sch-base">الوردية الثابتة</th><th class="sch-base">الراحة الثابتة</th>${cols.map((c,i)=>`<th>${SCH_DAYS[i]}<small>${c.iso.slice(8,10)}/${c.iso.slice(5,7)}</small></th>`).join('')}<th class="sch-base">أيام العمل</th></tr>`;
    // الصفوف
    const counts=cols.map(()=>({R:0,1:0,2:0,3:0}));
    const optsShift=cur=>Array.from({length:cfg.shifts},(_,i)=>`<option value="${i+1}"${Number(cur)===i+1?' selected':''}>${escapeHtml(schShiftName(cfg,i+1))}</option>`).join('');
    const rows=guards.map((e,idx)=>{
      const b=schBaseOf(cfg,e.id), id=escapeAttr(e.id);
      let work=0;
      const cells=cols.map((c,di)=>{
        const code=schCode(cfg,e.id,ws,di), ovr=!!(cfg.weeks[ws]&&cfg.weeks[ws][e.id]&&cfg.weeks[ws][e.id][di]&&schClamp(cfg,cfg.weeks[ws][e.id][di])!==schBaseCode(cfg,e.id,di));
        counts[di][code]++; if(code!=='R') work++;
        return `<td><select class="sch-cell sch-c${code}${ovr?' is-ovr':''}" data-emp="${id}" data-day="${di}">${optsShift(code==='R'?0:code)}<option value="R"${code==='R'?' selected':''}>راحة</option></select></td>`;
      }).join('');
      return `<tr><td class="sch-n">${idx+1}</td><td class="sch-name"><b>${escapeHtml(e.fullname||'')}</b><small>${escapeHtml(e.empcode||'')}${e.jobtitle?' — '+escapeHtml(e.jobtitle):''}</small></td><td class="sch-base"><select class="sch-bshift" data-emp="${id}">${optsShift(b.shift)}</select></td><td class="sch-base"><select class="sch-brest" data-emp="${id}"><option value="-1"${b.rest<0?' selected':''}>بدون</option>${SCH_DAYS.map((d,i)=>`<option value="${i}"${b.rest===i?' selected':''}>${d}</option>`).join('')}</select></td>${cells}<td class="sch-base"><b>${work}</b></td></tr>`;
    });
    body.innerHTML=rows.length?rows.join(''):'<tr><td class="sch-empty" colspan="12">لا يوجد حراس مسجّلون على هذا الموقع في هذا الأسبوع.</td></tr>';
    // صفوف التغطية
    let short=0;
    const shiftRows=Array.from({length:cfg.shifts},(_,i)=>{
      const s=i+1, min=Math.max(0,Number(cfg.min[i])||0);
      return `<tr><td class="sch-flabel" colspan="4">${escapeHtml(schShiftName(cfg,s))} — الموجود / المطلوب</td>${cols.map((c,di)=>{ const n=counts[di][s]; const bad=n<min; if(bad) short++; return `<td class="${bad?'sch-bad':'sch-ok'}">${n} / ${min}</td>`; }).join('')}<td></td></tr>`;
    }).join('');
    foot.innerHTML=guards.length?`${shiftRows}<tr><td class="sch-flabel" colspan="4">في راحة</td>${cols.map((c,di)=>`<td>${counts[di].R}</td>`).join('')}<td></td></tr>`:'';
    stats.innerHTML=`<span class="pill pill-gray">عدد الحراس: <b>${guards.length}</b></span>${guards.length?`<span class="pill ${short?'pill-red':'pill-teal'}">${short?`نقص: <b>${short}</b> خانة`:'التغطية مكتملة'}</span>`:''}`;
  }
  /* ===== جداول الموقع: ورقة حضور وانصراف شهرية للطباعة (تُوقَّع يدوياً) + ملخص الدوامات والغيابات والتغطيات والراحات ===== */
  let ssBound=false, ssProject='', ssMonth='';
  const SS_WEEKDAYS=['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
  function ssGuests(p, cols, haveIds){
    const first=cols[0].iso, last=cols[cols.length-1].iso, days=new Map();
    (coverage||[]).forEach(c=>{
      const d=String(c.date||'').slice(0,10);
      if(!sameProjectName(c.location,p) || d<first || d>last) return;
      const gid=String(covGuardAttId(c)||''); if(!gid) return;
      if(!days.has(gid)) days.set(gid,new Set()); days.get(gid).add(d);
    });
    (penalties||[]).forEach(pn=>{
      const d=String(pn.date||'').slice(0,10);
      if(penRecCode(pn)!=='ط' || !sameProjectName(pn.project,p) || d<first || d>last) return;
      const gid=String(pn.empId||''); if(!gid) return;
      if(!days.has(gid)) days.set(gid,new Set()); days.get(gid).add(d);
    });
    const out=[];
    attBaseList().forEach(e=>{
      const id=String(e.id); if(haveIds.has(id) || !days.has(id) || isReliefEmp(e)) return;
      out.push({e,days:days.get(id).size});
    });
    return out;
  }
  const SS_MM=96/25.4;
  function ssDays(arr){ return arr.length?arr.join('، '):'—'; }
  function ssDetail(p, ym){
    const cols=monthCols(ym), first=cols[0].iso, last=cols[cols.length-1].iso;
    const nameSort=(a,b)=>String(a.fullname||'').localeCompare(String(b.fullname||''),'ar');
    const guards=attBaseList().filter(e=>e && !isReliefEmp(e) && String(e.project||'').trim()===p && !empStoppedForCols(e,cols)).sort(nameSort);
    const rows=guards.map(e=>{
      const abs=[], rest=[]; let duty=0, cover=0, other=0;
      cols.forEach(c=>{
        const code=attCodeAt(c.ym,e.id,c.d);
        if(code==='غ') abs.push(c.d); else if(code==='راحة') rest.push(c.d);
        else if(code==='ح'||code==='ط'||code==='ض') duty++;
        else if(code && code!=='-') other++;
        if(code==='ط') cover++;
      });
      return {e,duty,abs,rest,cover,other};
    });
    const guests=ssGuests(p,cols,new Set(guards.map(e=>String(e.id)))).map(g=>({e:g.e,duty:g.days,abs:[],rest:[],cover:g.days,other:0,guest:true}));
    const all=[...rows,...guests];
    const tot=all.reduce((t,r)=>({duty:t.duty+r.duty,abs:t.abs+r.abs.length,rest:t.rest+r.rest.length,cover:t.cover+r.cover,other:t.other+r.other}),{duty:0,abs:0,rest:0,cover:0,other:0});
    return {all,tot,guardsN:all.length};
  }
  function ssDateCell(iso){ const d=new Date(iso+'T00:00:00'); return `${pad2(d.getDate())}/${pad2(d.getMonth()+1)} <small>${SS_WEEKDAYS[d.getDay()]}</small>`; }
  function ssBlocks(p, ym){
    const D=ssDetail(p,ym), t=D.tot, B=[];
    B.push({html:`<div class="ss-kpi"><div><b>${D.guardsN}</b><span>عدد الحراس</span></div><div><b>${t.duty}</b><span>إجمالي الدوامات</span></div><div><b>${t.abs}</b><span>إجمالي الغيابات</span></div><div><b>${t.rest}</b><span>إجمالي الراحات</span></div><div><b>${t.cover}</b><span>إجمالي التغطيات</span></div></div>`});
    const gRows=D.all.map((r,i)=>`<tr><td>${i+1}</td><td class="ss-nm">${escapeHtml(r.e.fullname||'—')}${r.guest?`<span class="ss-sub">تغطية من مشروع ${escapeHtml(r.e.project||'—')}</span>`:''}</td><td>${r.duty}</td><td>${r.abs.length}</td><td class="ss-dd">${ssDays(r.abs)}</td><td>${r.rest.length}</td><td class="ss-dd">${ssDays(r.rest)}</td><td>${r.cover}</td><td>${r.other}</td></tr>`);
    if(D.all.length) gRows.push(`<tr class="ss-total"><td colspan="2">الإجمالي</td><td>${t.duty}</td><td>${t.abs}</td><td></td><td>${t.rest}</td><td></td><td>${t.cover}</td><td>${t.other}</td></tr>`);
    else gRows.push('<tr><td colspan="9">لا يوجد حراس على هذا الموقع في هذا الشهر</td></tr>');
    B.push({table:true,title:'تفاصيل الحراس: الدوامات والغيابات والراحات',cols:'<colgroup><col style="width:8mm"><col style="width:46mm"><col style="width:15mm"><col style="width:15mm"><col style="width:26mm"><col style="width:15mm"><col style="width:26mm"><col style="width:16mm"><col style="width:15mm"></colgroup>',head:'<tr><th>م</th><th>اسم الحارس</th><th>الدوامات</th><th>الغيابات</th><th>أيام الغياب</th><th>الراحات</th><th>أيام الراحة</th><th>التغطيات</th><th>أخرى</th></tr>',rows:gRows,cls:'ss-sum-table'});
    B.push({html:'<p class="ss-note">الدوام = حضور + تغطية + إضافي. «أخرى» = بقية الحالات المسجلة (إجازات وغيرها). الأرقام من سجلات الحضور في النظام حتى تاريخ الطباعة. جدول الراحات والتغطيات في الصفحة التالية يُعبّأ يدوياً من مشرف الموقع.</p>'});
    return B;
  }
  function ssPaginate(blocks){
    const meas=document.createElement('div'); meas.className='ss-measure';
    meas.innerHTML=blocks.map((b,i)=>b.table?`<table class="ss-table ${b.cls||''}" data-b="${i}">${b.cols}<tbody>${b.rows.join('')}</tbody></table>`:`<div data-b="${i}">${b.html}</div>`).join('');
    document.body.appendChild(meas);
    const hts=blocks.map((b,i)=>{ const el=meas.querySelector(`[data-b="${i}"]`); return b.table?[...el.querySelectorAll('tbody > tr')].map(tr=>tr.getBoundingClientRect().height):el.getBoundingClientRect().height; });
    meas.remove();
    const CAP=206*SS_MM, HEAD=9*SS_MM, THEAD=7*SS_MM, GAP=3*SS_MM;
    const pages=[[]]; let used=0;
    const newPage=()=>{ pages.push([]); used=0; };
    blocks.forEach((b,bi)=>{
      if(!b.table){ const h=hts[bi]; if(used>0 && used+h>CAP) newPage(); pages[pages.length-1].push({html:b.html}); used+=h+GAP; return; }
      let i=0, started=false; const rh=hts[bi];
      while(i<b.rows.length){
        if(used>0 && used+HEAD+THEAD+rh[i]>CAP) newPage();
        const seg=[]; let h=HEAD+THEAD;
        while(i<b.rows.length && (seg.length===0 || used+h+rh[i]<=CAP)){ seg.push(b.rows[i]); h+=rh[i]; i++; }
        pages[pages.length-1].push({b,rows:seg,cont:started}); used+=h+GAP; started=true;
      }
    });
    return pages;
  }
  function ssSummaryHtml(p, ym, code){
    const [y,m]=ym.split('-').map(Number), pages=ssPaginate(ssBlocks(p,ym));
    return pages.map((items,pi)=>`<div class="ss-wrap"><div class="ss-page"><div class="ss-inner">${ssHeaderHtml(p,code)}
      <div class="ss-titlebar"><span class="ss-title">التقرير الشهري: الدوامات والغيابات والتغطيات والراحات${pi?' (تابع)':''}</span><span class="ss-month">شهر ${ATT_MONTHS[m-1]} ${y} — صفحة ${pi+1} من ${pages.length}</span></div>
      ${items.map(it=>it.html?it.html:`<div class="ss-sec">${escapeHtml(it.b.title)}${it.cont?' (تابع)':''}</div><table class="ss-table ${it.b.cls||''}">${it.b.cols}<thead>${it.b.head}</thead><tbody>${it.rows.join('')}</tbody></table>`).join('')}
      ${ssSignHtml()}</div></div></div>`).join('');
  }
  function ssManualHtml(p, ym, code){
    const [y,m]=ym.split('-').map(Number);
    const rows=Array.from({length:22},(_,i)=>`<tr><td>${i+1}</td><td></td><td></td><td></td><td></td><td></td></tr>`).join('');
    return `<div class="ss-wrap"><div class="ss-page"><div class="ss-inner">${ssHeaderHtml(p,code)}
      <div class="ss-titlebar"><span class="ss-title">جدول الراحات والتغطيات</span><span class="ss-month">شهر ${ATT_MONTHS[m-1]} ${y}</span></div>
      <table class="ss-table ss-man-table"><colgroup><col style="width:9mm"><col style="width:26mm"><col style="width:48mm"><col style="width:48mm"><col style="width:26mm"><col style="width:25mm"></colgroup>
      <thead><tr><th>م</th><th>التاريخ</th><th>الحارس المغطّي</th><th>الحارس الغائب / الراحة (مكان المغطّي)</th><th>الحالة (غياب / راحة)</th><th>الوردية</th></tr></thead><tbody>${rows}</tbody></table>
      <table class="ss-table ss-tot-table"><thead><tr><th>مجموع الدوامات</th><th>مجموع الغيابات</th><th>مجموع الراحات</th><th>مجموع التغطيات</th></tr></thead><tbody><tr><td></td><td></td><td></td><td></td></tr></tbody></table>
      ${ssSignHtml()}</div></div></div>`;
  }
  function ssFit(){
    const st=document.getElementById('ssStage'); if(!st) return;
    const avail=Math.min(st.clientWidth, (document.documentElement.clientWidth||window.innerWidth||1000)-16)-4, pw=210*SS_MM;
    st.style.setProperty('--ss-zoom', avail>0?String(Math.min(1,Math.max(.25,avail/pw))):'1');
  }
  function ssHeaderHtml(p,code){
    return `<div class="ss-docname"><b>${escapeHtml(p)}</b>${code?`<span>${escapeHtml(code)}</span>`:''}</div>`;
  }
  function ssSignHtml(){ return '<div class="ss-sign"><div>اعتماد العميل</div><div>مشرف الموقع</div><div>مدير المالي</div></div>'; }
  // تعبئة تلقائية لورقة الحضور من سجلات الحضور والانصراف في النظام: حاضرون / غياب / راحة / تغطية لكل يوم (الأيام القادمة تبقى فارغة)
  function ssAutoDays(p, ym){
    const cols=monthCols(ym), today=todayISO(), out={}, base=attBaseList();
    const nameSort=(a,b)=>String(a.fullname||'').localeCompare(String(b.fullname||''),'ar');
    const guards=base.filter(e=>e && !isReliefEmp(e) && String(e.project||'').trim()===p && !empStoppedForCols(e,cols)).sort(nameSort);
    const byId=new Map(base.map(e=>[String(e.id),e]));
    const covAt=new Map(), guestAt=new Map();
    const addGuest=(d,gid)=>{ if(!gid) return; if(!guestAt.has(d)) guestAt.set(d,new Set()); guestAt.get(d).add(gid); };
    (coverage||[]).forEach(c=>{
      const d=String(c.date||'').slice(0,10), gid=String(covGuardAttId(c)||''); if(!d||!gid) return;
      covAt.set(d+'|'+gid,c.location);
      if(sameProjectName(c.location,p)) addGuest(d,gid);
    });
    (penalties||[]).forEach(pn=>{
      if(penRecCode(pn)!=='ط' || !sameProjectName(pn.project,p)) return;
      addGuest(String(pn.date||'').slice(0,10), String(pn.empId||''));
    });
    const own=new Set(guards.map(e=>String(e.id)));
    cols.forEach(c=>{
      const r=out[c.iso]={present:[],absent:[],rest:[],cover:[]};
      if(c.iso>today) return;
      guards.forEach(e=>{
        const code=attCodeAt(c.ym,e.id,c.d), nm=e.fullname||'—';
        if(code==='غ') r.absent.push(nm);
        else if(code==='راحة') r.rest.push(nm);
        else if(code==='ح'||code==='ض') r.present.push(nm);
        else if(code==='ط'){ const loc=covAt.get(c.iso+'|'+e.id); if(!(loc && !sameProjectName(loc,p))) r.present.push(nm); }
      });
      (guestAt.get(c.iso)||new Set()).forEach(gid=>{
        if(own.has(gid)) return;
        const e=byId.get(gid); if(!e) return;
        r.present.push(e.fullname||'—'); r.cover.push(e.fullname||'—');
      });
    });
    return out;
  }
  function ssTxt(list,prefix,max){
    if(!list.length) return '';
    return `${prefix?`<b>${prefix}</b> `:''}${list.slice(0,max).map(escapeHtml).join('، ')}${list.length>max?` +${list.length-max}`:''}`;
  }
  function ssShort(n){ return String(n).trim().split(/\s+/).slice(0,2).join(' '); }
  function ssClip(list,prefix,max){ const t=ssTxt(list,prefix,max); return t?`<div class="ss-cell-clip">${t}</div>`:''; }
  function ssSheetHtml(p, ym, code, auto){
    const [y,m]=ym.split('-').map(Number), n=daysInMonth(ym), info=auto?ssAutoDays(p,ym):null;
    const rows=Array.from({length:n},(_,i)=>{
      const d=i+1, wd=new Date(y,m-1,d).getDay(), r=info&&info[`${ym}-${pad2(d)}`];
      const mk=r&&r.present.length?'✓':'';
      const nt=r?[ssTxt(r.absent,'غياب:',2),ssTxt(r.rest,'راحة:',2),ssTxt(r.cover,'تغطية:',2)].filter(Boolean).join(' · '):'', notes=nt?`<div class="ss-cell-clip">${nt}</div>`:'';
      return `<tr${wd===5?' class="ss-fri"':''}><td class="ss-date">${pad2(d)}/${pad2(m)}<small>${SS_WEEKDAYS[wd]}</small></td><td class="ss-nmcell">${r?ssClip(r.present.length>2?r.present.map(ssShort):r.present,'',4):''}</td><td class="ss-mk">${mk}</td><td></td><td class="ss-mk">${mk}</td><td></td><td class="ss-nmcell ss-notes">${notes}</td></tr>`;
    }).join('');
    return `<div class="ss-wrap"><div class="ss-page"><div class="ss-inner">${ssHeaderHtml(p,code)}
      <div class="ss-titlebar"><span class="ss-title">حضور و انصراف</span><span class="ss-month">شهر ${ATT_MONTHS[m-1]} ${y}</span></div>
      <table class="ss-table ss-sheet-table"><colgroup><col style="width:30mm"><col style="width:44mm"><col style="width:20mm"><col style="width:20mm"><col style="width:20mm"><col style="width:20mm"><col style="width:28mm"></colgroup>
      <thead><tr><th>التاريخ</th><th>اسم</th><th>حضور</th><th>توقيع</th><th>انصراف</th><th>توقيع</th><th>الملاحظات</th></tr></thead><tbody>${rows}</tbody></table>
      ${ssSignHtml()}</div></div></div>`;
  }
  function renderSiteSheets(){
    const sel=document.getElementById('ssProject'); if(!sel) return;
    const names=[...new Set((projects||[]).map(p=>String(p.name||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
    sel.innerHTML='<option value="">اختر الموقع</option>'+names.map(n=>`<option value="${escapeAttr(n)}">${escapeHtml(n)}</option>`).join('');
    if(ssProject && !names.includes(ssProject)) ssProject='';
    sel.value=ssProject;
    if(!ssMonth) ssMonth=currentMonthStr();
    const mEl=document.getElementById('ssMonth'), cEl=document.getElementById('ssCode'), sumEl=document.getElementById('ssShowSummary');
    mEl.value=ssMonth;
    cEl.value=(ssProject && schedules && schedules[ssProject] && schedules[ssProject].sheetCode)||''; cEl.disabled=!ssProject;
    if(!ssBound){
      ssBound=true;
      sel.addEventListener('change',()=>{ ssProject=sel.value; renderSiteSheets(); });
      mEl.addEventListener('change',()=>{ if(mEl.value){ ssMonth=mEl.value; renderSiteSheets(); } });
      cEl.addEventListener('change',()=>{
        if(!ssProject) return;
        if(!schedules || typeof schedules!=='object' || Array.isArray(schedules)) schedules={};
        const c=schedules[ssProject]=schedules[ssProject]||{}; c.sheetCode=cEl.value.trim();
        persistCloud(''); renderSiteSheets();
      });
      sumEl.addEventListener('change',renderSiteSheets);
      document.getElementById('ssShowManual').addEventListener('change',renderSiteSheets);
      document.getElementById('ssAutoFill')?.addEventListener('change',renderSiteSheets);
      document.getElementById('ssPrint').addEventListener('click',ssPrint);
      window.addEventListener('resize',ssFit);
      if(window.ResizeObserver) new ResizeObserver(()=>ssFit()).observe(document.getElementById('ssStage'));
    }
    const stage=document.getElementById('ssStage');
    if(!ssProject){ stage.innerHTML='<div class="ss-empty">اختر الموقع والشهر لعرض ورقة الحضور والانصراف</div>'; return; }
    const code=(schedules&&schedules[ssProject]&&schedules[ssProject].sheetCode)||'';
    stage.innerHTML='';   // نقيس العرض المتاح وهو فارغ حتى لا تؤثر الورقة على القياس
    ssFit();
    stage.innerHTML=ssSheetHtml(ssProject,ssMonth,code,!!document.getElementById('ssAutoFill')?.checked)+(sumEl.checked?ssSummaryHtml(ssProject,ssMonth,code):'')+(document.getElementById('ssShowManual').checked?ssManualHtml(ssProject,ssMonth,code):'');
    requestAnimationFrame(ssFit);
  }
  function ssPrint(){
    if(!ssProject){ showToast('اختر الموقع أولاً'); return; }
    const id='ssPrintStyle'; document.getElementById(id)?.remove();
    const st=document.createElement('style'); st.id=id;
    st.textContent='@media print{ @page{size:A4 portrait;margin:0!important} html,body{background:#fff!important;margin:0!important;padding:0!important} body *{visibility:hidden!important} #ssStage,#ssStage *{visibility:visible!important} .sidebar,#view-sitesheets .topbar,#view-sitesheets .ss-filters,#view-sitesheets .fu-hint{display:none!important} body .main > section:not(#view-sitesheets){display:none!important} #view-sitesheets,#ssSection{display:block!important;position:static!important;background:#fff!important;box-shadow:none!important;border:0!important;padding:0!important;margin:0!important;width:auto!important;max-width:none!important;backdrop-filter:none!important} #ssStage{overflow:visible!important;padding:0!important} .ss-wrap{display:block!important;margin:0!important;width:210mm!important;height:296mm!important;overflow:visible!important;page-break-after:always;break-after:page} .ss-wrap:last-child{page-break-after:auto;break-after:auto} .ss-page{position:relative!important;top:auto!important;right:auto!important;margin:0!important;box-shadow:none!important;transform:none!important} body .main{margin:0!important;padding:0!important;width:auto!important} }';
    document.head.appendChild(st);
    const cleanup=()=>{ document.getElementById(id)?.remove(); window.removeEventListener('afterprint',cleanup); };
    window.addEventListener('afterprint',cleanup);
    window.print();
  }
  function schPrint(){
    const id='schPrintStyle'; document.getElementById(id)?.remove();
    const st=document.createElement('style'); st.id=id;
    st.textContent='@media print{ @page{size:A4 landscape;margin:8mm;} body *{visibility:hidden!important} #view-schedules,#view-schedules *{visibility:visible!important} #view-schedules{display:block!important;position:static!important;width:100%!important;max-width:none!important} #view-schedules .topbar,.sidebar{display:none!important} body .main > section:not(#view-schedules){display:none!important} #schSection{background:#fff!important;color:#000!important;box-shadow:none!important;border:0!important;padding:0!important;backdrop-filter:none!important} .sch-table{width:100%!important;min-width:0!important} #schSection .table-wrap{overflow:visible!important} html,body{background:#fff!important} .sch-table th,.sch-table td{background:#fff!important;color:#000!important;border-color:#777!important} .sch-table thead th,.sch-table tfoot td{background:#eef2f7!important} .sch-table select{color:#000!important;border:0!important;background:#fff!important} .sch-table select.sch-cell.sch-c1{background:#dbe7ff!important} .sch-table select.sch-cell.sch-c2{background:#fdecc8!important} .sch-table select.sch-cell.sch-c3{background:#e7dcfb!important} .sch-table select.sch-cell.sch-cR{background:#f8d4d4!important} .sch-table td.sch-bad{background:#f8d4d4!important;color:#b00020!important} .sch-table td.sch-ok{color:#14663f!important} }';
    document.head.appendChild(st);
    const cleanup=()=>{ document.getElementById(id)?.remove(); window.removeEventListener('afterprint',cleanup); };
    window.addEventListener('afterprint',cleanup);
    window.print();
  }
  function schAutoDistribute(){
    if(!schProject){ showToast('اختر الموقع أولاً'); return; }
    const cfg=schCfg(schProject), guards=schGuards(schProject,schCols(schWeekISO));
    if(!guards.length){ showToast('لا يوجد حراس على هذا الموقع'); return; }
    if(guards.some(e=>schBaseOf(cfg,e.id).rest>=0) && !confirm('سيُعاد توزيع الراحات الثابتة لكل حراس الموقع بالتساوي على أيام الأسبوع (ورديات الحراس المحددة سابقاً تبقى كما هي). هل تريد المتابعة؟')) return;
    let k=0;
    guards.forEach(e=>{ if(!cfg.base[e.id]){ cfg.base[e.id]={shift:(k%cfg.shifts)+1,rest:-1}; k++; } else cfg.base[e.id].shift=schBaseOf(cfg,e.id).shift; });
    for(let s=1;s<=cfg.shifts;s++){
      const grp=guards.filter(e=>schBaseOf(cfg,e.id).shift===s), n=grp.length;
      grp.forEach((e,i)=>{ cfg.base[e.id].rest=Math.floor(i*7/n)%7; });
    }
    schSave(); renderSchedules(); showToast('تم توزيع الراحات تلقائياً');
  }
  // ارتفاع شريط التبويبات المفتوحة الملتصق أعلى الشاشة: رؤوس الجداول المثبّتة تقف تحته لا خلفه
  { const bar=document.querySelector('.pj-tabs-wrap'); if(bar){ const set=()=>document.documentElement.style.setProperty('--tabs-h',bar.offsetHeight+'px'); set(); if(window.ResizeObserver) new ResizeObserver(set).observe(bar); } }
  /* تثبيت رأس جدول متابعة الموظفين أثناء النزول (الزرار 📌) — الاختيار يُحفظ في المتصفح */
  function fuApplyPin(){
    const on=localStorage.getItem('hrFuPin')!=='0';
    const sec=document.getElementById('fuSection'); if(!sec) return;
    sec.classList.toggle('fu-pinned',on);
    const b=document.getElementById('fuPin');
    if(b){ b.setAttribute('aria-pressed',on?'true':'false'); b.classList.toggle('btn-primary',on); b.textContent=on?'📌 رأس الجدول مثبّت':'📌 تثبيت رأس الجدول'; }
    // الـ sticky يتعطّل لو أي عنصر أب فيه overflow غير visible؛ نفكّه مؤقتاً أثناء التثبيت ونرجعه عند الإلغاء
    let el=document.getElementById('fuHead')?.closest('table');
    while(el && el!==document.documentElement){
      if(on){
        const cs=getComputedStyle(el);
        if((cs.overflowX!=='visible'||cs.overflowY!=='visible') && el!==document.body){ el.dataset.fuOv=el.style.overflow||'-'; el.style.overflow='visible'; }
      } else if(el.dataset.fuOv){ el.style.overflow=el.dataset.fuOv==='-'?'':el.dataset.fuOv; delete el.dataset.fuOv; }
      el=el.parentElement;
    }
  }
  function renderFollowup(){
    const body=document.getElementById('fuBody'), head=document.getElementById('fuHead'); if(!body||!head) return;
    const ps=document.getElementById('fuProject');
    if(ps){
      const old=ps.value;
      const names=[...new Set([...(projects||[]).map(p=>String(p.name||'').trim()),...(employees||[]).map(e=>String(e.project||'').trim())].filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
      ps.innerHTML='<option value="">كل المشاريع</option>'+names.map(n=>`<option value="${escapeAttr(n)}">${escapeHtml(n)}</option>`).join('');
      ps.value=names.includes(old)?old:'';
    }
    const ss=document.getElementById('fuStatus');
    if(ss && !ss.dataset.ready){ ss.dataset.ready='1'; ss.innerHTML='<option value="">كل الحالات</option><option value="__none">بدون حالة (نشط)</option>'+EMP_STATUS_LIST.map(x=>`<option value="${x.k}">${escapeHtml(x.label)}</option>`).join(''); }
    if(!followupBound){
      followupBound=true;
      document.getElementById('fuProject')?.addEventListener('change',renderFollowup);
      document.getElementById('fuSearch')?.addEventListener('input',renderFollowup);
      document.getElementById('fuStatus')?.addEventListener('change',renderFollowup);
      document.getElementById('fuSelectAll')?.addEventListener('click',()=>followupBulk(true));
      document.getElementById('fuClearAll')?.addEventListener('click',()=>followupBulk(false));
      document.getElementById('fuAllReport')?.addEventListener('click',followupShowAll);
      document.getElementById('fuPin')?.addEventListener('click',()=>{ localStorage.setItem('hrFuPin',localStorage.getItem('hrFuPin')==='0'?'1':'0'); fuApplyPin(); });
      body.addEventListener('change',ev=>{
        const rowCb=ev.target.closest('input[data-fu-row]');
        if(rowCb){
          const id=String(rowCb.dataset.fuRow); if(rowCb.checked) followupSel.add(id); else followupSel.delete(id);
          renderFollowup(); return;
        }
        const cb=ev.target.closest('input[data-fu-emp]'); if(!cb) return;
        const e=employees.find(x=>x.id===cb.dataset.fuEmp); if(!e) return;
        followupSet(e,cb.dataset.fuKey,cb.checked);
        persistCloud('');
        renderFollowup();
      });
      body.addEventListener('click',ev=>{
        const b=ev.target.closest('button[data-fu-report]'); if(b) followupShowReport(b.dataset.fuReport);
      });
      const modal=document.getElementById('fuModal');
      if(modal && modal.parentElement!==document.body) document.body.appendChild(modal); // خارج القسم المتحرك حتى تظهر النافذة في منتصف الشاشة الحالية دائمًا
      modal?.addEventListener('click',ev=>{
        if(ev.target===modal){ modal.hidden=true; return; }
        const act=ev.target.closest('[data-fu-act]')?.dataset.fuAct; if(!act) return;
        if(act==='close') modal.hidden=true;
        else if(act==='print') (followupRepMode==='all'?followupPrintAll():followupPrintReport());
        else if(act==='acks') followupPrintAcks();
        else if(act==='copy' && followupRepMode==='all'){ (navigator.clipboard?.writeText(followupAllText())||Promise.reject()).then(()=>showToast('تم نسخ التقرير')).catch(()=>showToast('تعذر النسخ')); }
        else if(act==='copy'){
          const e=employees.find(x=>x.id===followupRepId); if(!e) return;
          const t=followupReportText(e);
          (navigator.clipboard?.writeText(t)||Promise.reject()).then(()=>showToast('تم نسخ الطلب')).catch(()=>showToast('تعذر النسخ'));
        }
      });
    }
    head.innerHTML='<tr><th class="fu-ck" title="تحديد الحارس"></th><th class="fu-name">اسم الحارس</th>'+FOLLOWUP_COLS.map(c=>`<th>${escapeHtml(c.label)}</th>`).join('')+'<th class="fu-pct-th">نسبة الاستكمال</th><th class="fu-rep-th">التقرير</th></tr>';
    const list=followupFiltered();
    let sum=0, complete=0;
    body.innerHTML=list.map(e=>{
      const pr=followupProgress(e); sum+=pr.pct; if(pr.total && pr.done===pr.total) complete++;
      const st=[...new Set(empStatusPeriods(e).map(p=>p.k))].map(k=>EMP_STATUS_LIST.find(s=>s.k===k).label);
      const cells=FOLLOWUP_COLS.map(c=>{
        const s=followupCell(e,c);
        if(s.na) return '<td class="fu-na" title="غير مطلوبة: الحساب البنكي باسم الموظف نفسه">—</td>';
        return `<td><label class="fu-chk${s.auto?' is-auto':''}" title="${s.auto?'مسجّل تلقائياً من النظام':''}"><input type="checkbox" data-fu-emp="${escapeAttr(e.id)}" data-fu-key="${c.k}"${s.on?' checked':''}></label></td>`;
      }).join('');
      const cls=pr.pct>=100?'fu-done':(pr.pct>=50?'fu-mid':'fu-low');
      const sel=followupSel.has(String(e.id));
      return `<tr class="${sel?'is-sel':''}"><td class="fu-ck"><input type="checkbox" data-fu-row="${escapeAttr(e.id)}"${sel?' checked':''} title="تحديد الحارس"></td><td class="fu-name"><b>${escapeHtml(e.fullname||'—')}</b>${st.length?` <span class="pill pill-gray">${escapeHtml(st.join(' / '))}</span>`:''}<small>${escapeHtml(e.project||'بدون مشروع')}${e.empcode?' · <span class="mono">'+escapeHtml(e.empcode)+'</span>':''}</small></td>${cells}<td class="fu-pct ${cls}"><div class="fu-bar"><i style="width:${pr.pct}%"></i></div><b class="mono">${pr.pct}%</b><small class="mono">${pr.done}/${pr.total}</small></td><td><button type="button" class="btn btn-sm fu-rep-btn" data-fu-report="${escapeAttr(e.id)}">${pr.done<pr.total?'الناقص ('+(pr.total-pr.done)+')':'تقرير'}</button></td></tr>`;
    }).join('') || `<tr><td colspan="${FOLLOWUP_COLS.length+4}" class="fu-empty">لا يوجد موظفون مطابقون</td></tr>`;
    fuApplyPin();
    const stEl=document.getElementById('fuStats');
    const selN=list.filter(e=>followupSel.has(String(e.id))).length;
    const rb=document.getElementById('fuAllReport'); if(rb) rb.textContent=selN?`تقرير النواقص (المحدد: ${selN})`:'تقرير النواقص (الكل)';
    if(stEl) stEl.innerHTML=`<span class="pill pill-gray">عدد الحراس: <b>${list.length}</b></span>${selN?`<span class="pill pill-gray">المحدد: <b>${selN}</b></span>`:''}<span class="pill pill-gray">مكتمل 100%: <b>${complete}</b></span><span class="pill pill-gray">متوسط الاستكمال: <b>${list.length?Math.round(sum/list.length):0}%</b></span>`;
  }
  /* ===== طلبات الموظفين (ضمن الآلة الحاسبة): سلفة / إجازة / استئذان / نقل ===== */
  const REQ_TYPES={
    advance:{label:'سلفة موظف',title:'طلب سلفة',sub:'طلب سلفة من الشركة مع جدول الأقساط والخصم من الراتب',
      status:['قيد الدراسة','معتمدة','مرفوضة','مصروفة','مسددة بالكامل'],
      fields:[
        {k:'amount',l:'مبلغ السلفة (ريال)',t:'number'},
        {k:'installments',l:'عدد الأقساط (أشهر)',t:'number'},
        {k:'startMonth',l:'بداية الخصم (شهر)',t:'month'},
        {k:'reason',l:'سبب السلفة',t:'select',o:['ظرف طارئ','علاج','إيجار / سكن','تعليم','سداد التزامات','أخرى']},
        {k:'reasonText',l:'تفاصيل السبب',t:'text'},
        {k:'payMethod',l:'طريقة الصرف',t:'select',o:['تحويل بنكي','نقداً']}]},
    leave:{label:'طلب إجازة',title:'طلب إجازة',sub:'طلب إجازة موظف مع احتساب الأيام وتاريخ العودة',
      status:['قيد الدراسة','معتمد','مرفوض'],
      fields:[
        {k:'leaveType',l:'نوع الإجازة',t:'select',o:['سنوية','مرضية','بدون راتب','اضطرارية','زواج','وفاة','حج','أخرى']},
        {k:'from',l:'من تاريخ',t:'date'},
        {k:'to',l:'إلى تاريخ',t:'date'},
        {k:'replacement',l:'الموظف البديل (اختياري)',t:'emp'},
        {k:'phone',l:'جوال التواصل أثناء الإجازة',t:'tel'},
        {k:'reasonText',l:'السبب / ملاحظات',t:'text'}]},
    permit:{label:'طلب استئذان',title:'طلب استئذان',sub:'طلب استئذان خلال الدوام مع احتساب المدة',
      status:['قيد الدراسة','معتمد','مرفوض'],
      fields:[
        {k:'permitType',l:'نوع الاستئذان',t:'select',o:['ظرف شخصي','مراجعة جهة رسمية','موعد طبي','ظرف عائلي','أخرى']},
        {k:'fromTime',l:'من الساعة',t:'time'},
        {k:'toTime',l:'إلى الساعة',t:'time'},
        {k:'reasonText',l:'السبب',t:'text'}]},
    transfer:{label:'طلب نقل موظف',title:'طلب نقل موظف',sub:'نقل موظف من مشروعه الحالي إلى مشروع آخر',
      status:['قيد الدراسة','معتمد','مرفوض','تم التنفيذ'],
      fields:[
        {k:'toProject',l:'النقل إلى مشروع',t:'proj'},
        {k:'effective',l:'تاريخ سريان النقل',t:'date'},
        {k:'reasonText',l:'سبب النقل',t:'text'}]}
  };
  let reqDraft=null, reqBuiltType=null;
  const rqPad=n=>String(n).padStart(2,'0');
  const rqNum=v=>{ const n=parseFloat(v); return isFinite(n)?n:0; };
  function rqAddDays(iso,k){ const d=new Date(iso+'T00:00:00'); d.setDate(d.getDate()+k); return d.getFullYear()+'-'+rqPad(d.getMonth()+1)+'-'+rqPad(d.getDate()); }
  function rqDiffDays(a,b){ return Math.round((new Date(b+'T00:00:00')-new Date(a+'T00:00:00'))/86400000); }
  function rqAddMonths(ym,k){ let [y,m]=String(ym).split('-').map(Number); m+=k; y+=Math.floor((m-1)/12); m=((m-1)%12+12)%12+1; return y+'-'+rqPad(m); }
  function rqDay(iso){ try{ return iso?new Date(iso+'T00:00:00').toLocaleDateString('ar-SA-u-ca-gregory',{weekday:'long'}):''; }catch(_){ return ''; } }
  function rqType(){ const t=window.currentReq; return REQ_TYPES[t]?t:'advance'; }
  function rqNewDraft(type){
    const today=todayISO(), nextMonth=rqAddMonths(today.slice(0,7),1);
    const base={id:'',type,empId:'',date:today,status:'قيد الدراسة',notes:''};
    if(type==='advance') Object.assign(base,{amount:'',installments:'1',startMonth:nextMonth,reason:'ظرف طارئ',reasonText:'',payMethod:'تحويل بنكي'});
    if(type==='leave') Object.assign(base,{leaveType:'سنوية',from:'',to:'',replacement:'',phone:'',reasonText:''});
    if(type==='permit') Object.assign(base,{permitType:'ظرف شخصي',fromTime:'',toTime:'',reasonText:''});
    if(type==='transfer') Object.assign(base,{toProject:'',effective:'',reasonText:''});
    return base;
  }
  function rqEmp(d){
    const e=employees.find(x=>x.id===d.empId);
    return e||{fullname:d.empName||'',idnum:d.empIdnum||'',empcode:d.empCode||'',jobtitle:d.empJob||'',project:d.empProject||'',region:d.empRegion||''};
  }
  function rqGross(e){ return rqNum(e.basicsalary)+rqNum(e.housing)+rqNum(e.transport)+rqNum(e.otherallow); }
  // خطة السلفة: القسط الشهري وجدول الخصم (آخر قسط يستوعب فرق التقريب)
  function rqAdvPlan(d){
    const amount=Math.max(0,rqNum(d.amount)), n=Math.max(1,Math.floor(rqNum(d.installments))||1);
    const monthly=Math.round(amount/n*100)/100;
    const start=/^\d{4}-\d{2}$/.test(d.startMonth||'')?d.startMonth:rqAddMonths(todayISO().slice(0,7),1);
    const rows=[]; let left=amount;
    for(let i=0;i<n;i++){ const amt=(i===n-1)?Math.round(left*100)/100:monthly; left=Math.round((left-amt)*100)/100; rows.push({ym:rqAddMonths(start,i),amt,left}); }
    return {amount,n,monthly,start,end:rows.length?rows[rows.length-1].ym:start,rows};
  }
  // المتبقي من السلف القائمة (معتمدة/مصروفة) للموظف، بدون السلفة المفتوحة حالياً
  function rqOutstanding(empId,exceptId){
    const cur=todayISO().slice(0,7); let total=0, count=0;
    (empRequests||[]).filter(r=>r&&r.type==='advance'&&r.empId===empId&&r.id!==exceptId&&['معتمدة','مصروفة'].includes(r.status)).forEach(r=>{
      const p=rqAdvPlan(r); const paid=p.rows.filter(x=>x.ym<cur).reduce((s,x)=>s+x.amt,0);
      const rest=Math.max(0,Math.round((p.amount-paid)*100)/100); if(rest>0){ total+=rest; count++; }
    });
    return {total,count};
  }
  function rqLeaveCalc(d){
    if(!d.from||!d.to||d.to<d.from) return {days:0,ret:''};
    return {days:rqDiffDays(d.from,d.to)+1,ret:rqAddDays(d.to,1)};
  }
  function rqPermitCalc(d){
    if(!d.fromTime||!d.toTime) return {min:0,txt:''};
    const [a,b]=d.fromTime.split(':').map(Number), [c,e]=d.toTime.split(':').map(Number);
    const min=(c*60+e)-(a*60+b); if(min<=0) return {min:0,txt:''};
    const h=Math.floor(min/60), m=min%60; return {min,txt:(h?h+' ساعة':'')+(h&&m?' و ':'')+(m?m+' دقيقة':'')};
  }
  function rqStatusMark(d){
    const ok=['معتمدة','معتمد','مصروفة','مسددة بالكامل','تم التنفيذ'].includes(d.status), no=['مرفوضة','مرفوض'].includes(d.status);
    return `<tr><th style="width:22%">قرار الإدارة</th><td>${ok?'☑':'☐'} موافقة &nbsp;&nbsp;&nbsp; ${no?'☑':'☐'} رفض &nbsp;&nbsp;&nbsp; <span style="opacity:.8">(${escapeHtml(d.status||'')})</span></td></tr><tr><th>ملاحظات الإدارة</th><td>${d.notes?escapeHtml(d.notes):'&nbsp;'}</td></tr>`;
  }
  function rqBuildForm(){
    const type=rqType(), T=REQ_TYPES[type];
    const ctl=f=>{
      if(f.t==='select') return `<select data-k="${f.k}">${f.o.map(o=>`<option value="${escapeAttr(o)}">${escapeHtml(o)}</option>`).join('')}</select>`;
      if(f.t==='emp') return `<select data-k="${f.k}" data-emp-sel="1"></select>`;
      if(f.t==='proj'){ const names=[...new Set((projects||[]).map(p=>String(p.name||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar')); return `<select data-k="${f.k}"><option value="">— اختر المشروع —</option>${names.map(n=>`<option value="${escapeAttr(n)}">${escapeHtml(n)}</option>`).join('')}</select>`; }
      const ty=f.t==='number'?'number" min="0" step="0.01':f.t;
      return `<input type="${ty}" data-k="${f.k}">`;
    };
    document.getElementById('reqForm').innerHTML=
      `<div class="field"><label>الموظف</label><select data-k="empId" data-emp-sel="1"></select></div>`+
      `<div class="field"><label>تاريخ الطلب</label><input type="date" data-k="date"></div>`+
      T.fields.map(f=>`<div class="field"><label>${f.l}</label>${ctl(f)}</div>`).join('')+
      `<div class="field"><label>حالة الطلب</label><select data-k="status">${T.status.map(s=>`<option>${s}</option>`).join('')}</select></div>`+
      `<div class="field"><label>ملاحظات الإدارة</label><input type="text" data-k="notes"></div>`;
    document.querySelectorAll('#reqForm select[data-emp-sel]').forEach(el=>refreshEmpSelect(el, el.dataset.k==='empId'?'— اختر الموظف —':'— بدون —'));
    reqBuiltType=type;
  }
  function rqFillForm(){
    document.querySelectorAll('#reqForm [data-k]').forEach(el=>{ el.value=reqDraft[el.dataset.k]==null?'':reqDraft[el.dataset.k]; });
  }
  function rqInfo(){
    const box=document.getElementById('reqInfo'); if(!box) return;
    const d=reqDraft, e=rqEmp(d), rows=[];
    const row=(a,b,warn)=>rows.push(`<div class="${warn?'warn':''}"><span>${a}</span><b>${b}</b></div>`);
    if(d.empId){
      if(e.jobtitle) row('المسمى الوظيفي',escapeHtml(e.jobtitle));
      if(e.project) row('المشروع الحالي',escapeHtml(e.project));
    }
    if(d.type==='advance'){
      const p=rqAdvPlan(d), g=rqGross(e), out=d.empId?rqOutstanding(d.empId,d.id):{total:0,count:0};
      if(g>0) row('إجمالي الراتب',docNum(g)+' ريال');
      row('القسط الشهري',docNum(p.monthly)+' ريال');
      row('مدة الخصم',`${p.n} شهر (من ${escapeHtml(monthLabel(p.start))} إلى ${escapeHtml(monthLabel(p.end))})`);
      if(g>0 && p.amount>0){ const pct=p.monthly/g*100; row('القسط من الراتب',pct.toFixed(1)+'%',pct>25); }
      if(out.total>0) row('سلف قائمة على الموظف',docNum(out.total)+' ريال ('+out.count+')',true);
      if(g>0 && p.amount>g) row('تنبيه','مبلغ السلفة أكبر من إجمالي الراتب',true);
    }else if(d.type==='leave'){
      const c=rqLeaveCalc(d);
      row('عدد الأيام',c.days?c.days+' يوم':'—');
      row('تاريخ العودة',c.ret?fmtDMY(c.ret)+' ('+rqDay(c.ret)+')':'—');
      if(d.from&&d.to&&d.to<d.from) row('تنبيه','تاريخ النهاية قبل البداية',true);
    }else if(d.type==='permit'){
      const c=rqPermitCalc(d);
      row('مدة الاستئذان',c.txt||'—');
      if(d.fromTime&&d.toTime&&!c.min) row('تنبيه','وقت النهاية يجب أن يكون بعد البداية',true);
    }else if(d.type==='transfer'){
      if(d.toProject && e.project && String(d.toProject).trim()===String(e.project).trim()) row('تنبيه','المشروع الجديد هو نفسه المشروع الحالي',true);
    }
    box.innerHTML=rows.join('');
  }
  function rqSheetBody(d){
    const e=rqEmp(d), co=docCompany(), dt=d.date?fmtDMY(d.date):'';
    const dayLine=iso=>iso?`${fmtDMY(iso)} <small>(${escapeHtml(rqDay(iso))})</small>`:blank('');
    const cell=(a,b)=>`<th>${a}</th><td>${b}</td>`;
    const greet=`<p>السادة / ${blank(co)} المحترمين</p><p>السلام عليكم ورحمة الله وبركاته،</p>`;
    const T=REQ_TYPES[d.type];
    if(d.type==='advance'){
      const p=rqAdvPlan(d), g=rqGross(e), out=d.empId?rqOutstanding(d.empId,d.id):{total:0,count:0};
      const words=p.amount>0?`فقط ${arabicAmountWords(p.amount)} لا غير`:'';
      const reason=[d.reason,d.reasonText].filter(Boolean).join(' - ');
      const shown=p.rows.slice(0,12);
      const sched=p.amount>0?`<table class="doc-mini-table doc-grid-table"><thead><tr><th style="width:8%">م</th><th>شهر الخصم</th><th>القسط (ريال)</th><th>المتبقي بعد الخصم (ريال)</th></tr></thead><tbody>${shown.map((r,i)=>`<tr><td>${i+1}</td><td>${escapeHtml(monthLabel(r.ym))}</td><td>${docNum(r.amt)}</td><td>${docNum(r.left)}</td></tr>`).join('')}${p.rows.length>12?`<tr><td colspan="4">... وباقي الأقساط (${p.rows.length-12}) بنفس النمط حتى ${escapeHtml(monthLabel(p.end))}</td></tr>`:''}</tbody></table>`:'';
      return `${greet}
        <p>أتقدم أنا الموظف الموضحة بياناتي أدناه بطلب سلفة مالية بمبلغ <b>${p.amount>0?docNum(p.amount):'.........'}</b> ريال ${words?'('+escapeHtml(words)+')':''}${reason?' وذلك بسبب: '+escapeHtml(reason):''}.</p>
        ${docEmpTable(e,[['تاريخ الطلب',dt],['إجمالي الراتب',g>0?docNum(g)+' ريال':'']])}
        <table class="doc-mini-table"><tbody>
          <tr>${cell('مبلغ السلفة',p.amount>0?docNum(p.amount)+' ريال':blank(''))}${cell('عدد الأقساط',p.n+' شهر')}</tr>
          <tr>${cell('القسط الشهري',docNum(p.monthly)+' ريال')}${cell('طريقة الصرف',escapeHtml(d.payMethod||''))}</tr>
          <tr>${cell('بداية الخصم',escapeHtml(monthLabel(p.start)))}${cell('نهاية الخصم',escapeHtml(monthLabel(p.end)))}</tr>
          ${out.total>0?`<tr>${cell('سلف قائمة سابقة',docNum(out.total)+' ريال')}${cell('','')}</tr>`:''}
        </tbody></table>
        ${sched}
        <p>وأفوّض الشركة بخصم الأقساط المبينة أعلاه من راتبي الشهري، وفي حال انتهاء خدماتي لأي سبب قبل السداد الكامل يحق للشركة خصم المبلغ المتبقي من مستحقاتي النهائية، وهذا إقرار مني بذلك،،،</p>
        ${docSign(['اسم الموظف: '+escapeHtml(e.fullname||'.................'),'التوقيع','البصمة'])}
        <table class="doc-mini-table"><tbody>${rqStatusMark(d)}</tbody></table>
        ${docSign(['المدير المباشر','الموارد البشرية','الحسابات','المدير العام'])}`;
    }
    if(d.type==='leave'){
      const c=rqLeaveCalc(d), rep=employees.find(x=>x.id===d.replacement);
      return `${greet}
        <p>أرجو التكرم بالموافقة على منحي إجازة وفق البيانات الموضحة أدناه:</p>
        ${docEmpTable(e)}
        <table class="doc-mini-table"><tbody>
          <tr>${cell('تاريخ الطلب',dt)}${cell('نوع الإجازة',escapeHtml(d.leaveType||''))}</tr>
          <tr>${cell('من تاريخ',dayLine(d.from))}${cell('إلى تاريخ',dayLine(d.to))}</tr>
          <tr>${cell('عدد الأيام',c.days?c.days+' يوم':blank(''))}${cell('تاريخ العودة للعمل',dayLine(c.ret))}</tr>
          <tr>${cell('الموظف البديل',rep?escapeHtml(rep.fullname):blank(''))}${cell('جوال التواصل أثناء الإجازة',d.phone?escapeHtml(d.phone):blank(''))}</tr>
          <tr><th>السبب / ملاحظات</th><td colspan="3">${d.reasonText?escapeHtml(d.reasonText):'&nbsp;'}</td></tr>
        </tbody></table>
        <p>وتفضلوا بقبول فائق الاحترام والتقدير،،،</p>
        ${docSign(['اسم الموظف: '+escapeHtml(e.fullname||'.................'),'التوقيع'])}
        <table class="doc-mini-table"><tbody>${rqStatusMark(d)}</tbody></table>
        ${docSign(['المدير المباشر','الموارد البشرية','المدير العام'])}`;
    }
    if(d.type==='permit'){
      const c=rqPermitCalc(d);
      return `${greet}
        <p>أرجو التكرم بالموافقة على استئذاني خلال ساعات الدوام وفق البيانات الموضحة أدناه:</p>
        ${docEmpTable(e)}
        <table class="doc-mini-table"><tbody>
          <tr>${cell('تاريخ الاستئذان',dayLine(d.date))}${cell('نوع الاستئذان',escapeHtml(d.permitType||''))}</tr>
          <tr>${cell('من الساعة',d.fromTime?escapeHtml(d.fromTime):blank(''))}${cell('إلى الساعة',d.toTime?escapeHtml(d.toTime):blank(''))}</tr>
          <tr><th>مدة الاستئذان</th><td colspan="3">${c.txt?escapeHtml(c.txt):blank('')}</td></tr>
          <tr><th>السبب</th><td colspan="3">${d.reasonText?escapeHtml(d.reasonText):'&nbsp;'}</td></tr>
        </tbody></table>
        <p>وتفضلوا بقبول فائق الاحترام والتقدير،،،</p>
        ${docSign(['اسم الموظف: '+escapeHtml(e.fullname||'.................'),'التوقيع'])}
        <table class="doc-mini-table"><tbody>${rqStatusMark(d)}</tbody></table>
        ${docSign(['المدير المباشر','الموارد البشرية'])}`;
    }
    // transfer
    const toP=(projects||[]).find(x=>String(x.name||'').trim()===String(d.toProject||'').trim());
    return `${greet}
      <p>أرجو التكرم بالموافقة على نقل الموظف الموضحة بياناته أدناه وفق التفاصيل التالية:</p>
      ${docEmpTable(e)}
      <table class="doc-mini-table"><tbody>
        <tr>${cell('تاريخ الطلب',dt)}${cell('تاريخ سريان النقل',d.effective?dayLine(d.effective):blank(''))}</tr>
        <tr>${cell('المشروع الحالي',escapeHtml(e.project||''))||''}${cell('المنطقة الحالية',escapeHtml(e.region||''))}</tr>
        <tr>${cell('المشروع المنقول إليه',d.toProject?escapeHtml(d.toProject):blank(''))}${cell('المنطقة الجديدة',toP&&toP.region?escapeHtml(toP.region):blank(''))}</tr>
        <tr><th>سبب النقل</th><td colspan="3">${d.reasonText?escapeHtml(d.reasonText):'&nbsp;'}</td></tr>
      </tbody></table>
      <p>وتفضلوا بقبول فائق الاحترام والتقدير،،،</p>
      ${docSign(['اسم الموظف: '+escapeHtml(e.fullname||'.................'),'التوقيع'])}
      <table class="doc-mini-table"><tbody>${rqStatusMark(d)}</tbody></table>
      ${docSign(['مدير المشروع الحالي','مدير المشروع الجديد','الموارد البشرية','المدير العام'])}`;
  }
  function rqRenderSheet(){
    const sheet=document.getElementById('reqSheet'); if(!sheet||!reqDraft) return;
    sheet.innerHTML=docPage(REQ_TYPES[reqDraft.type].title, rqSheetBody(reqDraft), {noDate:true});
    fitReqPages();
  }
  function fitReqPages(){
    document.querySelectorAll('#reqSheet .fj-doc-page').forEach(pg=>{
      const c=pg.querySelector('.fj-doc-content'); if(!c) return;
      c.style.fontSize=''; c.style.lineHeight=''; c.style.paddingTop=''; c.style.paddingBottom='';
      const limit=pg.clientHeight; let fs=13.5, guard=0;
      while(c.scrollHeight>limit && fs>9 && guard++<40){
        fs-=0.25; c.style.fontSize=fs+'px'; c.style.lineHeight=(fs>11?1.75:1.6);
        if(fs<12.5){ c.style.paddingTop='38mm'; c.style.paddingBottom='20mm'; }
      }
    });
  }
  function rqSummary(r){
    if(r.type==='advance'){ const p=rqAdvPlan(r); return `${docNum(p.amount)} ريال · ${p.n} قسط`; }
    if(r.type==='leave'){ const c=rqLeaveCalc(r); return `${r.leaveType||''} · ${c.days||0} يوم`; }
    if(r.type==='permit'){ const c=rqPermitCalc(r); return `${r.permitType||''}${c.txt?' · '+c.txt:''}`; }
    return `إلى: ${r.toProject||'—'}`;
  }
  function rqRenderSaved(){
    const box=document.getElementById('reqSaved'); if(!box) return;
    const list=(empRequests||[]).filter(r=>r&&r.type===reqDraft.type).sort((a,b)=>String(b.savedAt||'').localeCompare(String(a.savedAt||''))).slice(0,40);
    box.innerHTML=list.length?list.map(r=>`<div class="req-row${r.id===reqDraft.id?' is-open':''}"><div><b>${escapeHtml(r.empName||'—')}</b><small>${r.date?escapeHtml(fmtDMY(r.date)):''} · ${escapeHtml(rqSummary(r))}</small></div><span class="pill pill-gray">${escapeHtml(r.status||'')}</span><button type="button" class="small-btn" data-rq-open="${escapeAttr(r.id)}">فتح</button><button type="button" class="small-btn" data-rq-del="${escapeAttr(r.id)}">حذف</button></div>`).join(''):'<div class="req-none">لا توجد طلبات محفوظة</div>';
  }
  function rqRefreshAll(){ rqInfo(); rqRenderSheet(); rqRenderSaved(); }
  function renderRequests(){
    const type=rqType(), T=REQ_TYPES[type];
    if(!reqDraft || reqDraft.type!==type) reqDraft=rqNewDraft(type);
    document.getElementById('reqTitle').textContent=T.title;
    document.getElementById('reqSub').textContent=T.sub;
    document.getElementById('reqTypes').innerHTML=Object.keys(REQ_TYPES).map(k=>`<button type="button" class="btn btn-sm${k===type?' btn-primary':''}" data-rq-type="${k}">${REQ_TYPES[k].label}</button>`).join('');
    rqBuildForm(); rqFillForm(); rqRefreshAll();
  }
  function rqValidate(d){
    if(!d.empId) return 'اختر الموظف أولاً';
    if(d.type==='advance'){ if(rqAdvPlan(d).amount<=0) return 'أدخل مبلغ السلفة'; if(rqNum(d.installments)<1) return 'عدد الأقساط يجب أن يكون 1 على الأقل'; }
    if(d.type==='leave'){ if(!d.from||!d.to) return 'حدد تاريخ بداية ونهاية الإجازة'; if(d.to<d.from) return 'تاريخ نهاية الإجازة قبل البداية'; }
    if(d.type==='permit'){ if(!rqPermitCalc(d).min) return 'حدد وقت البداية والنهاية بشكل صحيح'; }
    if(d.type==='transfer'){ if(!d.toProject) return 'اختر المشروع المنقول إليه'; }
    return '';
  }
  document.getElementById('reqForm')?.addEventListener('input',ev=>{
    const el=ev.target.closest('[data-k]'); if(!el||!reqDraft) return;
    reqDraft[el.dataset.k]=el.value; rqRefreshAll();
  });
  document.getElementById('reqForm')?.addEventListener('change',ev=>{
    const el=ev.target.closest('[data-k]'); if(!el||!reqDraft) return;
    reqDraft[el.dataset.k]=el.value; rqRefreshAll();
  });
  document.getElementById('reqTypes')?.addEventListener('click',ev=>{
    const b=ev.target.closest('[data-rq-type]'); if(!b) return;
    window.currentReq=b.dataset.rqType; reqDraft=null; switchView('requests');
  });
  document.getElementById('reqNew')?.addEventListener('click',()=>{ reqDraft=rqNewDraft(rqType()); rqFillForm(); rqRefreshAll(); });
  document.getElementById('reqPrintBtn')?.addEventListener('click',()=>window.print());
  document.getElementById('reqSave')?.addEventListener('click',()=>{
    const d=reqDraft; if(!d) return;
    const err=rqValidate(d); if(err){ showToast(err); return; }
    const e=employees.find(x=>x.id===d.empId)||{};
    const rec={...d, empName:e.fullname||'', empIdnum:e.idnum||'', empCode:e.empcode||'', empJob:e.jobtitle||'', empProject:e.project||'', empRegion:e.region||'', savedAt:new Date().toISOString()};
    const ex=d.id?empRequests.find(x=>x.id===d.id):null;
    if(ex) Object.assign(ex,rec); else { rec.id='rq'+Date.now().toString(36)+Math.random().toString(36).slice(2,5); empRequests.unshift(rec); }
    reqDraft={...rec};
    persistCloud('تم حفظ الطلب'); rqRefreshAll();
  });
  document.getElementById('reqSaved')?.addEventListener('click',ev=>{
    const o=ev.target.closest('[data-rq-open]'), x=ev.target.closest('[data-rq-del]');
    if(o){ const r=empRequests.find(z=>z.id===o.dataset.rqOpen); if(!r) return; reqDraft={...r}; rqFillForm(); rqRefreshAll(); }
    else if(x){
      const r=empRequests.find(z=>z.id===x.dataset.rqDel); if(!r) return;
      if(!confirm('حذف هذا الطلب نهائياً؟')) return;
      empRequests=empRequests.filter(z=>z.id!==r.id);
      if(reqDraft && reqDraft.id===r.id) reqDraft=rqNewDraft(rqType());
      persistCloud('تم حذف الطلب'); rqFillForm(); rqRefreshAll();
    }
  });

  function renderSupport(){
    const sec=document.getElementById('supSection'); if(!sec) return;
    const ps=document.getElementById('supFProject');
    if(ps){ const old=ps.value, names=[...new Set((coverage||[]).filter(covIsSupport).map(c=>String(c.location||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
      ps.innerHTML='<option value="">كل المشاريع</option>'+names.map(n=>`<option value="${escapeAttr(n)}">${escapeHtml(n)}</option>`).join(''); ps.value=names.includes(old)?old:''; }
    const fin=pdrCanFinance(), recs=supFilterRecs();
    // ملخص حسب (التاريخ + المشروع): عدد حراس الدعم
    const byDay=new Map();
    recs.forEach(c=>{ const d=String(c.date||'').slice(0,10), k=d+'|'+(c.location||''); const o=byDay.get(k)||{d,loc:c.location||'',names:[],amt:0}; o.names.push(c.guardName||''); o.amt+=Number(c.amount)||0; byDay.set(k,o); });
    const sumRows=[...byDay.values()].sort((a,b)=>b.d.localeCompare(a.d)||a.loc.localeCompare(b.loc,'ar'));
    const st=document.getElementById('supStats');
    if(st){ const guards=new Set(recs.map(c=>String(c.guardId||c.guardName))).size, tot=recs.reduce((t,c)=>t+(Number(c.amount)||0),0);
      st.innerHTML=`<span class="pill pill-gray">عدد الحراس: <b>${guards}</b></span><span class="pill pill-gray">أيام الدعم (حارس/يوم): <b>${recs.length}</b></span><span class="pill pill-gray">المشاريع: <b>${new Set(recs.map(c=>c.location)).size}</b></span>${fin?`<span class="pill pill-amber">إجمالي المستحقات: <b class="mono">${fmt(tot)}</b> ﷼</span>`:''}`; }
    const sh=document.getElementById('supSumHead'), sb=document.getElementById('supSumBody');
    if(sh) sh.innerHTML=`<tr><th>التاريخ</th><th>المشروع</th><th>عدد حراس الدعم</th><th>أسماء الحراس</th>${fin?'<th>المستحق</th>':''}</tr>`;
    if(sb) sb.innerHTML=sumRows.map(o=>`<tr><td class="mono">${escapeHtml(fmtDMY(o.d))} <small>${escapeHtml(covWeekday(o.d))}</small></td><td>${escapeHtml(o.loc)}</td><td><b>${o.names.length}</b></td><td>${escapeHtml(o.names.join('، '))}</td>${fin?`<td class="mono">${fmt(o.amt)}</td>`:''}</tr>`).join('')||`<tr><td colspan="${fin?5:4}" class="empty-note">لا توجد تسجيلات دعم مطابقة.</td></tr>`;
    const groups=supGroupRows(recs), dh=document.getElementById('supDetHead'), db=document.getElementById('supDetBody');
    if(dh) dh.innerHTML=`<tr><th>الحارس</th><th>مشروع الدعم</th><th>مشروع الحارس الأصلي</th><th>الوردية</th><th>من</th><th>إلى</th><th>الأيام</th><th>السداد</th>${fin?'<th>المستحق</th>':''}<th>رقم المحضر</th><th class="no-print"></th></tr>`;
    if(db) db.innerHTML=groups.map(r=>`<tr><td>${escapeHtml(r.f.guardName||'')}</td><td>${escapeHtml(r.f.location||'')}</td><td>${escapeHtml(r.f.supFromProject||'—')}</td><td>${escapeHtml(r.f.shift||'')}</td><td class="mono">${escapeHtml(fmtDMY(r.from))}</td><td class="mono">${escapeHtml(fmtDMY(r.to))}</td><td>${r.days}</td><td><span class="pill ${r.f.paystatus==='payroll'?'pill-gray':'pill-amber'}">${escapeHtml(covPayLabel(r.f))}</span></td>${fin?`<td class="mono">${fmt(r.amount)}</td>`:''}<td class="mono">${escapeHtml(r.f.minuteNo||'')}</td><td class="no-print"><div class="cov-actions"><button class="btn btn-sm" data-sup-minute="${escapeAttr(r.id)}">محضر</button> <button class="btn btn-sm" data-sup-edit="${escapeAttr(r.id)}">تعديل</button> <button class="btn icon-btn btn-ghost btn-danger" data-sup-del="${escapeAttr(r.id)}" title="حذف">✕</button></div></td></tr>`).join('')||`<tr><td colspan="${fin?11:10}" class="empty-note">لا توجد تسجيلات دعم.</td></tr>`;
    sec.querySelectorAll('[data-sup-minute]').forEach(b=>b.onclick=()=>supShowMinute(b.dataset.supMinute));
    sec.querySelectorAll('[data-sup-edit]').forEach(b=>b.onclick=()=>supOpenForm(b.dataset.supEdit));
    sec.querySelectorAll('[data-sup-del]').forEach(b=>b.onclick=()=>supDelete(b.dataset.supDel));
  }
  ['supFProject','supFFrom','supFTo','supFSearch'].forEach(id=>{ const el=document.getElementById(id); if(el){ el.addEventListener('input',renderSupport); el.addEventListener('change',renderSupport); } });
  document.getElementById('supMinuteBtn')?.addEventListener('click',()=>supOpenForm());
  document.getElementById('supNewBtn')?.addEventListener('click',()=>supOpenForm());
  document.getElementById('supExportBtn')?.addEventListener('click',()=>{
    const fin=pdrCanFinance(), rows=supGroupRows(supFilterRecs()).map(r=>[r.f.guardName,r.f.location,r.f.supFromProject||'',r.f.shift||'',r.from,r.to,r.days,covPayLabel(r.f),fin?r.amount:'',r.f.minuteNo||'',r.f.notes||'']);
    downloadCsv('support_guards.csv',['الحارس','مشروع الدعم','مشروع الحارس الأصلي','الوردية','من','إلى','الأيام','السداد','المستحق','رقم المحضر','ملاحظات'],rows);
  });
  document.getElementById('supAllMinuteBtn')?.addEventListener('click',()=>{
    const list=supFilterRecs().sort((a,b)=>String(a.date||'').localeCompare(String(b.date||'')));
    covOpenMinutes(list,'table');
  });
  /* ===== تقارير التغطيات ===== */
  function covReportList(){
    const g=id=>document.getElementById(id)?.value||'';
    const from=g('covRepFrom'), to=g('covRepTo'), pr=g('covRepProject'), st=g('covRepStatus'), q=g('covRepSearch').trim().toLowerCase();
    return (coverage||[]).filter(c=>{
      const d=String(c.date||'').slice(0,10);
      if(from && d<from) return false;
      if(to && d>to) return false;
      if(pr && String(c.location||'').trim()!==pr) return false;
      if(st==='__support'){ if(!covIsSupport(c)) return false; } else if(st && covStatusCode(c.status)!==st) return false;
      if(q && ![c.guardName,c.absentName,c.absent,c.location].some(v=>String(v||'').toLowerCase().includes(q))) return false;
      return true;
    }).sort((a,b)=>String(a.date||'').localeCompare(String(b.date||'')));
  }
  function renderCoverageReport(){
    const body=document.getElementById('covRepBody'); if(!body) return;
    const ps=document.getElementById('covRepProject'), ss=document.getElementById('covRepStatus');
    if(ps){ const old=ps.value, names=[...new Set((coverage||[]).map(c=>String(c.location||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
      ps.innerHTML='<option value="">كل المشاريع</option>'+names.map(n=>`<option value="${escapeAttr(n)}">${escapeHtml(n)}</option>`).join(''); ps.value=names.includes(old)?old:''; }
    if(ss && !ss.dataset.ready){ ss.innerHTML='<option value="">كل الحالات</option><option value="__support">دعم إضافي (حراس الدعم)</option>'+COV_STATUS_CODES.map(k=>`<option value="${escapeAttr(k)}">${escapeHtml(covStatusLabel(k))}</option>`).join(''); ss.dataset.ready='1'; }
    const fin=pdrCanFinance(), list=covReportList();
    document.getElementById('covRepCount').textContent=`${list.length} تغطية`;
    const th=document.getElementById('covRepAmountHead'); if(th) th.style.display=fin?'':'none';
    body.innerHTML=list.map((c,i)=>{ const d=String(c.date||'').slice(0,10);
      return `<tr><td class="mono">${i+1}</td><td class="mono">${escapeHtml(d?fmtDMY(d):'')}</td><td>${escapeHtml(c.guardName||'')}</td><td>${escapeHtml(covAbsentText(c))}</td><td>${escapeHtml(covStatusText(c.status))}</td><td>${escapeHtml(c.location||'')}</td><td>${escapeHtml(c.shift||'')}</td>${fin?`<td class="mono">${fmt(c.amount)}</td>`:''}<td><button type="button" class="btn btn-sm" data-cov-minute="${escapeAttr(c.id)}">محضر</button></td></tr>`; }).join('')||`<tr><td colspan="${fin?9:8}" class="empty-note">لا توجد تغطيات مطابقة.</td></tr>`;
    body.querySelectorAll('[data-cov-minute]').forEach(b=>b.onclick=()=>covOpenMinutes([coverage.find(x=>x.id===b.dataset.covMinute)].filter(Boolean),'single'));
  }
  ['covRepFrom','covRepTo','covRepProject','covRepStatus','covRepSearch'].forEach(id=>{ const el=document.getElementById(id); if(el){ el.addEventListener('input',renderCoverageReport); el.addEventListener('change',renderCoverageReport); } });
  document.getElementById('covRepTableBtn')?.addEventListener('click',()=>covOpenMinutes(covReportList(),'table'));
  document.getElementById('covRepSingleBtn')?.addEventListener('click',()=>covOpenMinutes(covReportList(),'single'));
  document.getElementById('covMinuteBtn')?.addEventListener('click',()=>{
    const fs=document.getElementById('covFilterStatus')?.value||'';
    const list=[...coverage].filter(c=>!covIsSupport(c)&&(!fs||covStatusCode(c.status)===fs)&&covPassFilters(c)).sort((a,b)=>String(a.date||'').localeCompare(String(b.date||'')));
    covOpenMinutes(list,'table');
  });

  function downloadCsv(filename, headers, rows){
    let csv = '\uFEFF' + headers.join(',') + '\n' + rows.map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], {type:'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  /* ===== project accounts / tender costing ===== */
  const paCountIds=['pa_guards','pa_supervisors','pa_patrols','pa_devices','pa_uniforms','pa_security_managers','pa_cones'];
  const paRoleDefs=[
    {key:'guards',label:'حراس الأمن',countId:'pa_guards'},
    {key:'supervisors',label:'المشرفون',countId:'pa_supervisors'},
    {key:'securityManagers',label:'مدراء الأمن',countId:'pa_security_managers'}
  ];
  function paVal(id){
    const raw=document.getElementById(id)?.value;
    if(raw===undefined || raw===null || raw==='') return 0;
    const normalized=String(raw).replace(/[٬,]/g,'').replace('٫','.').trim();
    return Number(normalized)||0;
  }
  function paMoney(n){return (Number(n)||0).toLocaleString('ar-SA',{maximumFractionDigits:2})+' ريال';}
  function syncProjectDuration(source){
    const daysEl=document.getElementById('pa_days'), monthsEl=document.getElementById('pa_months');
    if(!daysEl||!monthsEl) return;
    if(source==='days') monthsEl.value=(Math.max(0,Number(daysEl.value)||0)/30).toFixed(2).replace(/\.00$/,'');
    else daysEl.value=(Math.max(0,Number(monthsEl.value)||0)*30).toFixed(0);
    calculateProjectAccount();
  }
  /* ===== حاسبة مكافأة نهاية الخدمة والإجازات السنوية: مشروع ← موظف ← إدخالات ← النتيجة ===== */
  const hdState={project:'',empId:''};
  const hdEl=id=>document.getElementById(id);
  const hdMoney=n=>docNum(n)+' ريال';
  function renderHrDues(){
    const sel=hdEl('hd_project'); if(!sel) return;
    const cur=hdState.project;
    sel.innerHTML='<option value="">— اختر المشروع —</option>'+projects.map(p=>`<option value="${escapeHtml(p.name||'')}">${escapeHtml(p.name||'')}</option>`).join('');
    sel.value=projects.some(p=>String(p.name||'')===cur)?cur:''; hdState.project=sel.value;
    if(!employees.some(x=>x.id===hdState.empId)) hdState.empId='';
    hdRenderEmps(); hdCompute();
  }
  function hdRenderEmps(){
    const box=hdEl('hd_emps'); if(!box) return;
    if(!hdState.project){ box.innerHTML='<small>اختر المشروع أولاً لتظهر أسماء موظفيه.</small>'; return; }
    const q=String(hdEl('hd_search')?.value||'').trim().toLowerCase(), pn=String(hdState.project).trim();
    const list=employees.filter(e=>String(e.project||'').trim()===pn && (!q || [e.fullname,e.empcode,e.idnum].some(v=>String(v||'').toLowerCase().includes(q))));
    box.innerHTML=list.length?list.map(e=>`<button type="button" class="small-btn" data-hd-emp="${escapeHtml(e.id)}" style="display:block;width:100%;text-align:right;margin-bottom:4px;${e.id===hdState.empId?'outline:2px solid #2563eb;font-weight:700':''}">${escapeHtml(e.fullname||'')} <small>${escapeHtml([e.empcode,e.jobtitle].filter(Boolean).join(' — '))}</small></button>`).join(''):'<small>لا يوجد موظفون في هذا المشروع.</small>';
  }
  function hdPick(id){
    const e=employees.find(x=>x.id===id); if(!e) return;
    hdState.empId=id;
    const end=docSettleStatusDate(e)||todayISO(), start=attStartDateFor(id)||String(e.startdate||'').slice(0,10), sh=empSalaryAt(e,end);
    const set=(i,v)=>{ const el=hdEl(i); if(el) el.value=v; };
    set('hd_start',start); set('hd_end',end);
    set('hd_basic',sh?sh.basic:(e.basicsalary||0)); set('hd_housing',sh?sh.housing:(e.housing||0)); set('hd_transport',sh?sh.transport:(e.transport||0)); set('hd_other',sh?sh.otherallow:(e.otherallow||0));
    hdRenderEmps(); hdCompute();
  }
  function hdCompute(){
    const L=hdEl('hd_leave_res'), E=hdEl('hd_eos_res'), T=hdEl('hd_total_res'); if(!L||!E||!T) return;
    const e=employees.find(x=>x.id===hdState.empId), title=hdEl('hd_emp_title');
    const msg=t=>{ const h=`<small>${t}</small>`; L.innerHTML=h; E.innerHTML=h; T.innerHTML=h; };
    if(!e){ if(title) title.textContent='اختر الموظف لتظهر بياناته هنا (كلها قابلة للتعديل).'; msg('اختر المشروع ثم الموظف.'); return; }
    if(title) title.innerHTML=`الموظف: <b>${escapeHtml(e.fullname||'')}</b> — ${escapeHtml(e.project||'')}`;
    const start=hdEl('hd_start').value, end=hdEl('hd_end').value;
    if(!start||!end||end<start){ msg('<span style="color:#c0392b">أدخل تاريخ مباشرة وتاريخ نهاية خدمة صحيحين (النهاية بعد المباشرة).</span>'); return; }
    const n=i=>Number(hdEl(i).value)||0, wage=r2(n('hd_basic')+n('hd_housing')+n('hd_transport')+n('hd_other'));
    const days=Math.round((new Date(end+'T00:00:00')-new Date(start+'T00:00:00'))/86400000)+1, months=days/30, years=months/12, eligible=months>=12;
    const perYear=Number(hdEl('hd_leavedays').value)||21, leaveOn=hdEl('hd_leave_on').checked, eosOn=hdEl('hd_eos_on').checked;
    const daily=wage/30, accrued=hrLeaveAccrued(months,perYear), leaveAmt=leaveOn?r2(daily*accrued):0;
    const first=r2(0.5*Math.min(years,5)*wage), later=r2(Math.max(years-5,0)*wage), eos=(eosOn&&eligible)?r2(calcEOS(wage,years)):0;
    const cell=(a,b)=>`<div><span>${a}</span><b>${b}</b></div>`;
    const warn=eligible?'':'<p class="pa-help" style="color:#c0392b">مدة الخدمة أقل من 12 شهر — لا يستحق إجازة ولا مكافأة.</p>';
    const period=cell('مدة الخدمة (يوم)',days)+cell('الأشهر (الشهر = 30 يوم)',docNum(months))+cell('السنوات',docNum(years));
    L.innerHTML=`${warn}<div class="pa-results three-results">${period}${cell('الأجر الشهري الأخير',hdMoney(wage))}${cell('أجر اليوم (÷30)',hdMoney(daily))}${cell('الإجازة المستحقة (يوم)',docNum(accrued))}</div><div class="pa-results three-results">${cell('بدل الإجازات',leaveOn?hdMoney(leaveAmt):'غير محتسب')}</div>`;
    E.innerHTML=`${warn}<div class="pa-results three-results">${cell('مدة الخدمة (سنة)',docNum(years))}${cell('نصف شهر × أول 5 سنوات',hdMoney(eligible?first:0))}${cell('شهر كامل × ما بعد 5 سنوات',hdMoney(eligible?later:0))}</div><div class="pa-results three-results">${cell('مكافأة نهاية الخدمة',eosOn?hdMoney(eos):'غير محتسبة')}</div>`;
    T.innerHTML=`<div class="pa-results three-results">${cell('بدل الإجازات',hdMoney(leaveAmt))}${cell('مكافأة نهاية الخدمة',hdMoney(eos))}${cell('الإجمالي',hdMoney(r2(leaveAmt+eos)))}</div>`;
  }
  hdEl('hd_project')?.addEventListener('change',ev=>{ hdState.project=ev.target.value; hdState.empId=''; hdRenderEmps(); hdCompute(); });
  hdEl('hd_search')?.addEventListener('input',hdRenderEmps);
  hdEl('hd_emps')?.addEventListener('click',ev=>{ const b=ev.target.closest('[data-hd-emp]'); if(b) hdPick(b.dataset.hdEmp); });
  ['hd_start','hd_end','hd_basic','hd_housing','hd_transport','hd_other','hd_leavedays','hd_leave_on','hd_eos_on'].forEach(id=>{ const el=hdEl(id); if(el){ el.addEventListener('input',hdCompute); el.addEventListener('change',hdCompute); } });
  // استحقاق الإجازة السنوية (مشترك بين الآلة الحاسبة والمخالصة): لا يستحق قبل إتمام 12 شهر
  function hrLeaveAccrued(months, perYear){ return months>=12 ? (months/12)*(Number(perYear)||21) : 0; }
  function calcEOS(monthlyWage, years){
    if(years < 1) return 0;
    const first=Math.min(years,5)*0.5*monthlyWage;
    const later=Math.max(years-5,0)*monthlyWage;
    return first+later;
  }
  function paRoleCount(key){
    const d=paRoleDefs.find(x=>x.key===key); return d ? Math.max(0,Math.floor(paVal(d.countId))) : 0;
  }
  function paRoleField(role,key,def=0){
    const id=`pa_${role}_${key}`; let el=document.getElementById(id);
    if(!el){ el=document.createElement('input'); el.type='hidden'; el.id=id; el.value=def; document.body.appendChild(el); }
    return el;
  }
  function paRoleNum(role,key,def=0){ const el=document.getElementById(`pa_${role}_${key}`); return el ? (Number(el.value)||0) : def; }
  function renderProjectRolePanels(resetValues){
    const active=paRoleDefs.filter(r=>paRoleCount(r.key)>0);
    const ids=['pa_salary_roles','pa_gosi_roles','pa_leave_roles','pa_rest_roles','pa_medical_roles','pa_eos_roles'];
    const keptValues={};
    if(!resetValues) ids.forEach(cid=>document.querySelectorAll('#'+cid+' input').forEach(i=>{ if(i.id && !i.readOnly) keptValues[i.id]=i.value; }));
    ids.forEach(id=>{const el=document.getElementById(id);if(el)el.innerHTML='';});
    const roleSummary=document.getElementById('pa_role_summary');
    if(roleSummary){
      roleSummary.innerHTML=active.length?active.map(r=>`<span class="pill pill-blue">${r.label}: ${paRoleCount(r.key)}</span>`).join(' '):'<span class="pill pill-gray">لم تتم إضافة أفراد بعد</span>';
    }
    const salary=document.getElementById('pa_salary_roles');
    active.forEach(r=>{
      const basic=paRoleNum(r.key,'basic',r.key==='guards'?3000:0), hp=paRoleNum(r.key,'housing_pct',0), tp=paRoleNum(r.key,'transport_pct',0), op=paRoleNum(r.key,'other',0);
      const box=document.createElement('div'); box.className='pa-role-block'; box.innerHTML=`
        <div class="pa-role-title"><b>${r.label}</b><span>${paRoleCount(r.key)} فرد</span></div>
        <div class="field-grid">
          <div class="field"><label>الراتب الأساسي / شهر</label><input type="number" id="pa_${r.key}_basic" min="0" step="0.01" value="${basic}"></div>
          <div class="field"><label>بدل السكن %</label><input type="number" id="pa_${r.key}_housing_pct" min="0" step="0.01" value="${hp}"></div>
          <div class="field"><label>بدل المواصلات %</label><input type="number" id="pa_${r.key}_transport_pct" min="0" step="0.01" value="${tp}"></div>
          <div class="field"><label>البدلات الأخرى (مبلغ ريال / شهر)</label><input type="number" id="pa_${r.key}_other" min="0" step="0.01" placeholder="0" value="${op}"></div>
          <div class="field"><label>بدل السكن المحسوب / شهر</label><input id="pa_${r.key}_housing" readonly></div>
          <div class="field"><label>بدل المواصلات المحسوب / شهر</label><input id="pa_${r.key}_transport" readonly></div>
          <div class="field"><label>الأجر الأخير / شهر</label><input id="pa_${r.key}_finalwage" readonly></div>
        </div>
        <div class="pa-results three-results"><div><span>الفرد / شهر</span><b id="pa_${r.key}_salary_emp_month">0 ريال</b></div><div><span>جميع ${r.label} / شهر</span><b id="pa_${r.key}_salary_all_month">0 ريال</b></div><div><span>جميع ${r.label} / مدة المشروع</span><b id="pa_${r.key}_salary_total">0 ريال</b></div></div>`;
      salary.appendChild(box);
    });
    const renderRoleMetric=(containerId,kind)=>{
      const container=document.getElementById(containerId); if(!container)return;
      active.forEach(r=>{
        let html='';
        if(kind==='gosi') html=`<div class="pa-role-title"><b>${r.label}</b><span>${paRoleCount(r.key)} فرد</span></div><div class="pa-role-metric"><span>راتب خاضع للتأمينات / شهر</span><b id="pa_${r.key}_gosi_base_view">0 ريال</b><span>حصة الموظف / شهر</span><b id="pa_${r.key}_gosi_emp_view">0 ريال</b><span>حصة الشركة / شهر</span><b id="pa_${r.key}_gosi_company_view">0 ريال</b><span>إجمالي الشركة / مدة المشروع</span><b id="pa_${r.key}_gosi_total_view">0 ريال</b></div>`;
        if(kind==='leave') html=`<div class="pa-role-title"><b>${r.label}</b><span>${paRoleCount(r.key)} فرد</span></div><div class="pa-role-metric"><span>الأجر المستخدم للحساب</span><b id="pa_${r.key}_leave_wage_view">0 ريال</b><span>مخصص الفرد / مدة المشروع</span><b id="pa_${r.key}_leave_emp_view">0 ريال</b><span>إجمالي الفئة</span><b id="pa_${r.key}_leave_total_view">0 ريال</b></div>`;
        if(kind==='rest') html=`<div class="pa-role-title"><b>${r.label}</b><span>${paRoleCount(r.key)} فرد</span></div><div class="field-grid"><div class="field"><label>بديل الراحات / فرد / شهر</label><input type="number" id="pa_${r.key}_rest" min="0" step="0.01" value="0"></div><div class="field"><label>إجمالي الفئة / شهر</label><input id="pa_${r.key}_rest_total_month" readonly></div><div class="field"><label>إجمالي الفئة / مدة المشروع</label><input id="pa_${r.key}_rest_total" readonly></div></div>`;
        if(kind==='medical') html=`<div class="pa-role-title"><b>${r.label}</b><span>${paRoleCount(r.key)} فرد</span></div><div class="field-grid"><div class="field"><label>التأمين الطبي / فرد / سنة</label><input type="number" id="pa_${r.key}_medical" min="0" step="0.01" value="0"></div><div class="field"><label>إجمالي الفئة / شهر</label><input id="pa_${r.key}_medical_total_month" readonly></div><div class="field"><label>إجمالي الفئة / مدة المشروع</label><input id="pa_${r.key}_medical_total" readonly></div></div>`;
        if(kind==='eos') html=`<div class="pa-role-title"><b>${r.label}</b><span>${paRoleCount(r.key)} فرد</span></div><div class="pa-role-metric"><span>مدة الخدمة المحتسبة</span><b id="pa_${r.key}_eos_years_view">0</b><span>مخصص الفرد</span><b id="pa_${r.key}_eos_emp_view">0 ريال</b><span>إجمالي الفئة</span><b id="pa_${r.key}_eos_total_view">0 ريال</b></div>`;
        container.insertAdjacentHTML('beforeend',`<div class="pa-role-block">${html}</div>`);
      });
    };
    renderRoleMetric('pa_gosi_roles','gosi'); renderRoleMetric('pa_leave_roles','leave'); renderRoleMetric('pa_rest_roles','rest'); renderRoleMetric('pa_medical_roles','medical'); renderRoleMetric('pa_eos_roles','eos');
    Object.keys(keptValues).forEach(id=>{const el=document.getElementById(id); if(el && !el.readOnly) el.value=keptValues[id];});
    document.getElementById('pa_uniforms_view')?.setAttribute('value',String(paVal('pa_uniforms')));
    document.getElementById('pa_devices_view')?.setAttribute('value',String(paVal('pa_devices')));
    document.getElementById('pa_cones_view')?.setAttribute('value',String(paVal('pa_cones')));
    document.getElementById('pa_uniforms_view') && (document.getElementById('pa_uniforms_view').value=paVal('pa_uniforms'));
    document.getElementById('pa_devices_view') && (document.getElementById('pa_devices_view').value=paVal('pa_devices'));
    document.getElementById('pa_cones_view') && (document.getElementById('pa_cones_view').value=paVal('pa_cones'));
    calculateProjectAccount();
  }
  function roleData(key){
    const count=paRoleCount(key), basic=paRoleNum(key,'basic',0), housingPct=paRoleNum(key,'housing_pct',0), transportPct=paRoleNum(key,'transport_pct',0);
    const housing=basic*housingPct/100, transport=basic*transportPct/100, other=Math.max(0,paRoleNum(key,'other',0)), wage=basic+housing+transport+other;
    return {count,basic,housingPct,transportPct,housing,transport,other,wage};
  }
  function calculateProjectAccount(){
    const months=Math.max(0,paVal('pa_months')), days=Math.max(0,paVal('pa_days') || months*30), active=paRoleDefs.filter(r=>paRoleCount(r.key)>0);
    const totalHead=active.reduce((sum,r)=>sum+paRoleCount(r.key),0);
    const safeMonths=Math.max(months,1/30);
    const roles=active.map(r=>({def:r,data:roleData(r.key)}));
    const salaryTotal=roles.reduce((sum,x)=>sum+x.data.wage*x.data.count*months,0), salaryAllMonth=roles.reduce((sum,x)=>sum+x.data.wage*x.data.count,0);
    const gosiEnabled=!!document.getElementById('pa_gosi_enabled')?.checked, empGosiPct=paVal('pa_gosi_employee_pct'), companyGosiPct=paVal('pa_gosi_company_pct');
    let gosiTotal=0, employeeGosiTotal=0;
    roles.forEach(x=>{const base=x.data.basic+x.data.housing, emp=gosiEnabled?base*empGosiPct/100:0, comp=gosiEnabled?base*companyGosiPct/100:0, total=comp*x.data.count*months;gosiTotal+=total;employeeGosiTotal+=emp*x.data.count*months;const set=(id,v)=>{const el=document.getElementById(id);if(el)el.value=Number(v||0);};const text=(id,v)=>{const el=document.getElementById(id);if(el)el.textContent=paMoney(v);};set(`pa_${x.def.key}_housing`,x.data.housing);set(`pa_${x.def.key}_transport`,x.data.transport);set(`pa_${x.def.key}_finalwage`,x.data.wage);text(`pa_${x.def.key}_salary_emp_month`,x.data.wage);text(`pa_${x.def.key}_salary_all_month`,x.data.wage*x.data.count);text(`pa_${x.def.key}_salary_total`,x.data.wage*x.data.count*months);text(`pa_${x.def.key}_gosi_base_view`,base);text(`pa_${x.def.key}_gosi_emp_view`,emp);text(`pa_${x.def.key}_gosi_company_view`,comp);text(`pa_${x.def.key}_gosi_total_view`,total);});
    const leaveEnabled=!!document.getElementById('pa_leave_enabled')?.checked, leaveDays=paVal('pa_leave_days')||21, eligibleAnnual=months>=12, accruedLeave=hrLeaveAccrued(months,leaveDays);
    let leaveTotal=0;
    roles.forEach(x=>{const emp=leaveEnabled&&eligibleAnnual?x.data.wage/30*accruedLeave:0,total=emp*x.data.count;leaveTotal+=total;const text=(id,v)=>{const el=document.getElementById(id);if(el)el.textContent=paMoney(v);};text(`pa_${x.def.key}_leave_wage_view`,x.data.wage);text(`pa_${x.def.key}_leave_emp_view`,emp);text(`pa_${x.def.key}_leave_total_view`,total);});
    let restTotal=0, medicalTotal=0, eosTotal=0, years=months/12;
    roles.forEach(x=>{const restEmp=paRoleNum(x.def.key,'rest',0),restMonth=restEmp*x.data.count,restContract=restMonth*months;restTotal+=restContract;const rm=document.getElementById(`pa_${x.def.key}_rest_total_month`),rc=document.getElementById(`pa_${x.def.key}_rest_total`);if(rm)rm.value=restMonth.toFixed(2);if(rc)rc.value=restContract.toFixed(2);
      const medAnnual=paRoleNum(x.def.key,'medical',0),medMonth=medAnnual/12*x.data.count,medContract=medMonth*months;medicalTotal+=medContract;const mm=document.getElementById(`pa_${x.def.key}_medical_total_month`),mc=document.getElementById(`pa_${x.def.key}_medical_total`);if(mm)mm.value=medMonth.toFixed(2);if(mc)mc.value=medContract.toFixed(2);
      const eosEnabled=!!document.getElementById('pa_eos_enabled')?.checked,eosEmp=eosEnabled&&eligibleAnnual?calcEOS(x.data.wage,years):0,eosRoleTotal=eosEmp*x.data.count;eosTotal+=eosRoleTotal;const text=(id,v)=>{const el=document.getElementById(id);if(el)el.textContent=typeof v==='number'&&id.includes('years')?v.toFixed(2):paMoney(v);};text(`pa_${x.def.key}_eos_years_view`,years);text(`pa_${x.def.key}_eos_emp_view`,eosEmp);text(`pa_${x.def.key}_eos_total_view`,eosRoleTotal);
    });
    const securityTypes=[...document.querySelectorAll('#pa_security_types [data-type-row]')].map(row=>({name:row.querySelector('.pa-security-name')?.value?.trim()||'',price:Number(row.querySelector('.pa-security-price')?.value)||0,guards:Math.max(0,Number(row.querySelector('.pa-security-guards')?.value)||0),supervisors:Math.max(0,Number(row.querySelector('.pa-security-supervisors')?.value)||0),managers:Math.max(0,Number(row.querySelector('.pa-security-managers')?.value)||0)}));
    const securityUnitsTotal=securityTypes.reduce((sum,x)=>sum+x.guards*paRoleCount('guards')+x.supervisors*paRoleCount('supervisors')+x.managers*paRoleCount('securityManagers'),0),securityTotal=securityTypes.reduce((sum,x)=>sum+x.price*(x.guards*paRoleCount('guards')+x.supervisors*paRoleCount('supervisors')+x.managers*paRoleCount('securityManagers')),0);
    const commsTypes=[...document.querySelectorAll('#pa_comms_types [data-type-row]')].map(row=>({name:row.querySelector('.pa-comms-name')?.value?.trim()||'',price:Number(row.querySelector('.pa-comms-price')?.value)||0,guards:Math.max(0,Number(row.querySelector('.pa-comms-guards')?.value)||0),supervisors:Math.max(0,Number(row.querySelector('.pa-comms-supervisors')?.value)||0),managers:Math.max(0,Number(row.querySelector('.pa-comms-managers')?.value)||0)}));
    const commsUnitsTotal=commsTypes.reduce((sum,x)=>sum+x.guards*paRoleCount('guards')+x.supervisors*paRoleCount('supervisors')+x.managers*paRoleCount('securityManagers'),0),commsTotal=commsTypes.reduce((sum,x)=>sum+x.price*(x.guards*paRoleCount('guards')+x.supervisors*paRoleCount('supervisors')+x.managers*paRoleCount('securityManagers')),0);
    const patrolsCount=paVal('pa_patrols'),patrolPrice=paVal('pa_patrol_price'),patrolTotal=patrolsCount*patrolPrice*months;
    const conesCount=paVal('pa_cones'),conesPrice=paVal('pa_cones_price'),conesTotal=conesCount*conesPrice;
    const salaryReceivedTotal=salaryTotal-employeeGosiTotal;
    const cost=salaryReceivedTotal+gosiTotal+restTotal+medicalTotal+securityTotal+commsTotal+leaveTotal+eosTotal+patrolTotal+conesTotal;
    const profit=paVal('pa_profit'),offer=cost+profit;
    const set=(id,v)=>{const el=document.getElementById(id);if(el)el.value=Number(v||0);};const text=(id,v)=>{const el=document.getElementById(id);if(el)el.textContent=paMoney(v);};
    set('pa_days',days);set('pa_months',months);set('pa_headcount',totalHead);set('pa_salary_total',salaryTotal);set('pa_gosi_total',gosiTotal);set('pa_leave_accrued',accruedLeave);set('pa_leave_total',leaveTotal);set('pa_rest',restTotal/safeMonths);set('pa_rest_total',restTotal);set('pa_medical',totalHead?medicalTotal/safeMonths/totalHead:0);set('pa_medical_total',medicalTotal);set('pa_security_total',securityTotal);set('pa_comms_total',commsTotal);set('pa_eos_years',years);set('pa_eos_total',eosTotal);set('pa_patrols_view',patrolsCount);set('pa_patrols_total',patrolTotal);set('pa_cones_total',conesTotal);set('pa_uniforms_view',paVal('pa_uniforms'));set('pa_devices_view',paVal('pa_devices'));set('pa_cones_view',conesCount);
    text('pa_salary_all_month',salaryAllMonth);text('pa_salary_total_view',salaryTotal);text('pa_total_personnel',totalHead);text('pa_gosi_all_month',gosiTotal/safeMonths);text('pa_gosi_total_view',gosiTotal);text('pa_gosi_employee_total_view',employeeGosiTotal);text('pa_leave_all_month',leaveTotal/safeMonths);text('pa_leave_total_view',leaveTotal);text('pa_rest_all_month',restTotal/safeMonths);text('pa_rest_total_view',restTotal);text('pa_rest_personnel',totalHead);text('pa_medical_all_month',medicalTotal/safeMonths);text('pa_medical_total_view',medicalTotal);text('pa_medical_personnel',totalHead);text('pa_security_all_month',securityTotal/safeMonths);text('pa_security_total_view',securityTotal);text('pa_security_units_total_view',securityUnitsTotal);text('pa_comms_all_month',commsTotal/safeMonths);text('pa_comms_total_view',commsTotal);text('pa_comms_units_total_view',commsUnitsTotal);text('pa_eos_all_month',eosTotal/safeMonths);text('pa_eos_total_view',eosTotal);text('pa_patrols_all_month',patrolTotal/safeMonths);text('pa_patrols_total_view',patrolTotal);text('pa_patrols_count_view',patrolsCount);text('pa_cones_all_month',conesTotal/safeMonths);text('pa_cones_total_view',conesTotal);text('pa_cones_count_view',conesCount);
    document.getElementById('pa_cost_total').textContent=paMoney(cost);document.getElementById('pa_profit_total').textContent=paMoney(profit);document.getElementById('pa_offer_total').textContent=paMoney(offer);
    const guardsCount=paRoleCount('guards');
    const itemsSum=cost+employeeGosiTotal;
    const perGuard=v=>guardsCount?paMoney(v/guardsCount):'—';
    const sharePct=v=>itemsSum>0?((v/itemsSum*100).toLocaleString('ar-SA',{maximumFractionDigits:2})+'%'):'—';
    const trow=(label,countTxt,monthly,contract,cls)=>`<div class="tender-row${cls?' '+cls:''}"><span>${label}</span><b>${countTxt}</b><b>${paMoney(monthly)}</b><b>${paMoney(contract)}</b><b>${perGuard(monthly)}</b><b>${perGuard(contract)}</b><b>${sharePct(contract)}</b></div>`;
    const roleRows=roles.map(x=>trow(x.def.label,x.data.count,x.data.wage*x.data.count,x.data.wage*x.data.count*months)).join('');
    document.getElementById('pa_tender_table').innerHTML=`<div class="tender-row tender-head"><span>الفئة / البند</span><span>العدد</span><span>التكلفة / شهر</span><span>التكلفة / مدة المشروع</span><span>تكلفة الحارس الواحد / شهر</span><span>تكلفة الحارس الواحد / مدة العقد</span><span>نسبة البند من التكلفة</span></div>${roleRows}${trow('التأمينات وحصة الشركة','—',gosiTotal/safeMonths,gosiTotal)}${trow('الإجازات','—',leaveTotal/safeMonths,leaveTotal)}${trow('بديل الراحات','—',restTotal/safeMonths,restTotal)}${trow('التأمين الطبي','—',medicalTotal/safeMonths,medicalTotal)}${trow('البدل',securityUnitsTotal,securityTotal/safeMonths,securityTotal)}${trow('أجهزة الاتصالات',commsUnitsTotal,commsTotal/safeMonths,commsTotal)}${trow('الدوريات والسيارات',patrolsCount,patrolTotal/safeMonths,patrolTotal)}${trow('الأقماع والملحقات',conesCount,conesTotal/safeMonths,conesTotal)}${trow('نهاية الخدمة','—',eosTotal/safeMonths,eosTotal)}<div class="tender-row total"><span>إجمالي التكلفة</span><b>—</b><b>${paMoney(cost/safeMonths)}</b><b>${paMoney(cost)}</b><b>${perGuard(cost/safeMonths)}</b><b>${perGuard(cost)}</b><b>${itemsSum>0?(100).toLocaleString('ar-SA')+'%':'—'}</b></div>`;
    text('pa_final_emp_month',totalHead?cost/safeMonths/totalHead:0);text('pa_final_all_month',cost/safeMonths);text('pa_final_contract',cost);
    document.getElementById('pa_breakdown').innerHTML=`<div>رواتب: <b>${paMoney(salaryTotal)}</b></div><div>تأمينات الشركة: <b>${paMoney(gosiTotal)}</b></div><div>إجازات: <b>${paMoney(leaveTotal)}</b></div><div>بديل الراحات: <b>${paMoney(restTotal)}</b></div><div>تأمين طبي: <b>${paMoney(medicalTotal)}</b></div><div>بدل وأمن: <b>${paMoney(securityTotal)}</b></div><div>اتصالات: <b>${paMoney(commsTotal)}</b></div><div>دوريات وسيارات: <b>${paMoney(patrolTotal)}</b></div><div>أقماع وملحقات: <b>${paMoney(conesTotal)}</b></div><div>نهاية الخدمة: <b>${paMoney(eosTotal)}</b></div>`;
    return {days,months,head:totalHead,roles,salaryTotal,gosiTotal,employeeGosiTotal,leaveTotal,restTotal,medicalTotal,securityTypes,securityUnitsTotal,securityTotal,commsTypes,commsUnitsTotal,commsTotal,patrolsCount,patrolPrice,patrolTotal,conesCount,conesPrice,conesTotal,years,eosTotal,cost,profit,offer,salaryAllMonth};
  }
  function saveProjectAccountRecord(){
    const calc=calculateProjectAccount(); const name=document.getElementById('pa_name').value.trim();
    if(!name){showToast('اكتب اسم المشروع أولاً');return;}
    const record={id:'pa'+Date.now(),name,...calc,createdAt:new Date().toISOString()}; projectAccounts.push(record);saveProjectAccounts();showToast('تم حفظ حساب المشروع');
  }
  function resetProjectAccount(){
    ['pa_name'].forEach(id=>{const e=document.getElementById(id);if(e)e.value='';});
    document.getElementById('pa_days').value=30;document.getElementById('pa_months').value=1;document.getElementById('pa_profit').value=500;
    paCountIds.forEach(id=>{const e=document.getElementById(id);if(e)e.value=0;});
    ['pa_gosi_employee_pct','pa_gosi_company_pct','pa_cones_price','pa_patrol_price'].forEach(id=>{const e=document.getElementById(id);if(e)e.value=0;});
    document.getElementById('pa_leave_days').value='21';['pa_gosi_enabled','pa_leave_enabled','pa_eos_enabled'].forEach(id=>{const e=document.getElementById(id);if(e)e.checked=false;});
    renderProjectRolePanels(true);calculateProjectAccount();
  }
  function renderProjectAccount(){renderProjectRolePanels();}
  paCountIds.forEach(id=>document.getElementById(id)?.addEventListener('input',()=>{renderProjectRolePanels();}));
  ['pa_days','pa_months'].forEach(id=>document.getElementById(id)?.addEventListener('input',()=>syncProjectDuration(id==='pa_days'?'days':'months')));
  ['pa_name','pa_profit','pa_gosi_employee_pct','pa_gosi_company_pct','pa_leave_days','pa_cones_price','pa_patrol_price','pa_gosi_enabled','pa_leave_enabled','pa_eos_enabled'].forEach(id=>document.getElementById(id)?.addEventListener('input',calculateProjectAccount));
  ['pa_gosi_enabled','pa_leave_enabled','pa_eos_enabled','pa_leave_days'].forEach(id=>document.getElementById(id)?.addEventListener('change',calculateProjectAccount));
  document.getElementById('view-projectaccounts')?.addEventListener('input',ev=>{if(ev.target.matches('input,select') && ev.target.closest('#paLegacy')) calculateProjectAccount();});
  function bindProjectTypeInputs(){
    document.querySelectorAll('#pa_security_types input, #pa_comms_types input').forEach(el=>{if(!el.dataset.paBound){el.addEventListener('input',calculateProjectAccount);el.dataset.paBound='1';}});
    document.querySelectorAll('.remove-type').forEach(btn=>{if(!btn.dataset.paBound){btn.addEventListener('click',()=>{const row=btn.closest('[data-type-row]');if(row?.parentElement?.querySelectorAll('[data-type-row]').length>1)row.remove();else row.querySelectorAll('input').forEach((i,idx)=>{i.value=idx===0?'':idx===1?'0':'0'});calculateProjectAccount();bindProjectTypeInputs();});btn.dataset.paBound='1';}});
  }
  function addProjectType(containerId,kind){
    const box=document.getElementById(containerId);if(!box)return;const row=document.createElement('div');row.className='type-row pa-uniform-row';row.setAttribute('data-type-row','');const isSec=kind==='security';
    row.innerHTML=`<div class="field"><label>${isSec?'نوع البدل':'نوع الجهاز'}</label><input type="text" class="${isSec?'pa-security-name':'pa-comms-name'}" value="${isSec?'شتوي':'STC'}"></div><div class="field"><label>${isSec?'السعر / بدلة':'السعر / جهاز'}</label><input type="number" class="${isSec?'pa-security-price':'pa-comms-price'}" min="0" value="0" step="0.01"></div><div class="field"><label>حراس / فرد</label><input type="number" class="${isSec?'pa-security-guards':'pa-comms-guards'}" min="0" value="0" step="1"></div><div class="field"><label>مشرفون / فرد</label><input type="number" class="${isSec?'pa-security-supervisors':'pa-comms-supervisors'}" min="0" value="0" step="1"></div><div class="field"><label>مدراء أمن / فرد</label><input type="number" class="${isSec?'pa-security-managers':'pa-comms-managers'}" min="0" value="0" step="1"></div><button type="button" class="small-btn danger remove-type" title="حذف">×</button>`;
    box.appendChild(row);bindProjectTypeInputs();calculateProjectAccount();
  }
  document.getElementById('addSecurityTypeBtn')?.addEventListener('click',()=>addProjectType('pa_security_types','security'));
  document.getElementById('addCommsTypeBtn')?.addEventListener('click',()=>addProjectType('pa_comms_types','comms'));
  bindProjectTypeInputs();
  document.getElementById('resetProjectAccountBtn')?.addEventListener('click',resetProjectAccount);
  document.getElementById('printProjectAccountBtn')?.addEventListener('click',()=>window.print());
  document.getElementById('saveProjectAccountBtn')?.addEventListener('click',saveProjectAccountRecord);
  renderProjectRolePanels();

  /* ===== employee contracts ===== */
  function contractFor(empId, contractId){
    if(contractId) return contracts.find(c=>c.id===contractId && c.empId===empId)||{};
    return contracts.find(c=>c.empId===empId)||employeeContractInfo(empId).contract||{};
  }
  function contractDurationParts(start,end){
    if(!start || !end) return null;
    const s=new Date(start+'T00:00:00'), e=new Date(end+'T00:00:00');
    if(isNaN(s)||isNaN(e)||e<s) return null;
    let y=e.getFullYear()-s.getFullYear(), m=e.getMonth()-s.getMonth(), d=e.getDate()-s.getDate();
    if(d<0){ m--; const prev=new Date(e.getFullYear(),e.getMonth(),0); d+=prev.getDate(); }
    if(m<0){ y--; m+=12; }
    // Company contract rule: 30 days are treated as one full month.
    if(d>=30){ m++; d=0; }
    // If the calendar difference is one day short of a full month (e.g. 11 months + 30 days),
    // normalize it to the next whole month as required for contract duration.
    if(d===29){
      const monthStart=new Date(s.getFullYear()+y,s.getMonth()+m,s.getDate());
      if(!isNaN(monthStart) && e.getTime()-monthStart.getTime() >= 29*86400000){ m++; d=0; }
    }
    if(m>=12){ y+=Math.floor(m/12); m%=12; }
    return {y,m,d};
  }
  function contractDurationText(start,end){
    const parts=contractDurationParts(start,end);
    if(!parts) return '';
    const {y,m,d}=parts;
    const out=[];
    if(y) out.push(y===1?'سنة':y===2?'سنتان':`${y} سنوات`);
    if(m) out.push(m===1?'شهر':m===2?'شهران':`${m} أشهر`);
    if(d) out.push(d===1?'يوم':`${d} أيام`);
    return out.join(' و ') || 'يوم واحد';
  }
  function contractDurationMonths(start,end){
    const parts=contractDurationParts(start,end);
    if(!parts) return '';
    return parts.y*12+parts.m+(parts.d>=30?1:0);
  }
  function contractDataFromEmployee(e, contractId, useSaved=true){
    const c=(useSaved ? contractFor(e.id, contractId) : {});
    const start=c.start??e.startdate??'', end=c.end??e.contractend??'';
    const autoDuration=contractDurationText(start,end);
    const contractCode=c.contractCode || nextContractCode(e.region||'');
    return {empId:e.id,contractCode,duration:c.duration??e.contractduration??12,durationText:autoDuration||c.durationText||'',start,end,location:c.location??e.project??e.region??'',hours:c.hours??8,weekHours:c.weekHours??48,probation:c.probation??6,notice:c.notice??30,noticeComp:c.noticeComp??300,resignNotice:c.resignNotice??15,notes:c.notes??'',overtime:c.overtime??'يتم الاتفاق على قيمة العمل الإضافي كتابياً',salary:c.salary??(Number(e.basicsalary)||0),housing:c.housing??(Number(e.housing)||0),transport:c.transport??(Number(e.transport)||0),other:c.other??(Number(e.otherallow)||0),customHtml:c.customHtml||''};
  }
  const contractSource = {
    intro:`انه في يوم {{DAY_NAME}} بتاريخ {{START_HIJRI}} هـ الموافق: {{START_M}} م قد تم الاتفاق بين كل من :\nأ- شركة فخر الجزيرة للحراسات الأمنية سجل تجاري رقم (4031263286)، مكة، المملكة العربية السعودية ويمثلها في هذا العقد زهير سفر القثامي بصفته المدير العام جوال رقم (0537030099) والمشار اليها في هذا العقد الطرف الأول.\n\nب- السيد / {{FULLNAME}} رقم الهوية / {{IDNUM}} - عنوانه / {{ADDRESS}}\nرقم الجوال / {{PHONE}} والمشار اليه في الطرف الثاني.`,
    art1:`المادة الأولى : موضوع العقد:-\nيوافق الطرف الثاني على العمل لدى الطرف الأول وتحت إدارته وأشرافه أو إدارة من ينوب عنه في وفق شروط هذا العقد في وظيفة ( {{JOB}} ) أو أي وظيفة أخرى يتم تكليفه بها، ما لم تختلف اختلافًا جوهريًا عن مهامه الأصلية حسب حاجة العمل إذا رأى الطرف الأول تكليفه بأدائها ووافق الطرف الثاني على ذلك.`,
    art2:`المادة الثانية : مدة العقد -:\nمدة هذا العقد ( {{DURATION}} ) تبدأ اعتبارًا من تاريخ مباشرة العمل الموافق {{START_M}} م، وتنتهي بتاريخ {{END_DATE}} م، أو وفق ما يتفق عليه الطرفان، وتحتسب مدة العقد بالتقويم الميلادي.`,
    art3:`المادة الثالثة : مكان العمل:-\nاتفق الطرفان على حق الطرف الأول في تكليف الطرف الثاني بالعمل في المكان الذي يراه الطرف الأول مناسبًا ضمن حدود مقر أداء الطرف الأول لأعماله وللطرف الأول الحق بنقل الطرف الثاني من مقر عمل لآخر وفقًا لما تقتضيه مصلحة العمل طالما أن هذا النقل لا يترتب ضررًا جسيمًا على الطرف الثاني.`,
    art4:`المادة الرابعة : ساعات العمل-:\nعدد ساعات العمل اليومية هي {{HOURS}} ساعات فقط، وإجمالي ساعات العمل الأسبوعية {{WEEK_HOURS}} ساعة.`,
    art5:`المادة الخامسة : العمل الاضافي :-\nيستحق الطرف الثاني اجر اضافي وذلك عندما يسند اليه اعمال اضافية او يطلب منه ساعات عمل اضافية ويتم الاتفاق بين الطرفين على قيمة ذلك الاجر الاضافي كتابيًا ولا يحق للطرف الثاني الامتناع او رفض العمل الاضافي دون أي اعتراض على ذلك ويتم التعامل معه بناء على الالئحة الداخلية للشركة.\nيتم الاتفاق على قيمة العمل الإضافي كتابيًا`,
    art6:`المادة السادسة : فترة التجربة-:\nيعتبر الطرف الثاني تحت التجربة طوال مدة {{PROBATION}} أشهر الأولى لهذا العقد والتي تبدأ من تاريخ مباشرته الفعلية للعمل لدى الطرف الأول، فإذا ثبت عدم صلاحية الطرف الثاني خلال هذه الفترة فيحق للطرف الأول إنهاء خدمته دون إنذار أو مكافئة أو تعويض حسب بند وزارة العمل والعمال بالمملكة العربية السعودية (53).`,
    art7:`المادة السابعة : الأجر:-\nيدفع الطرف الأول للطرف الثاني مقابل عمله حسب كشف الحضور والانصراف المعتمد من قبل الطرف الأول.\nراتب شهري أساسي قدره ( {{SALARY}} ريال ) المبلغ كتابة ( {{SALARY_WORDS}} ).\nبدل سكن قدره ( {{HOUSING}} ريال ) المبلغ كتابة ( {{HOUSING_WORDS}} ).\nبدلات أخرى قدره ( {{OTHER}} ريال ) المبلغ كتابة ( {{OTHER_WORDS}} ).\nاجمالي الراتب ( {{TOTAL}} ريال ) المبلغ كتابة ( {{TOTAL_WORDS}} ) حسب بند وزارة العمل والعمال بالمملكة العربية السعودية (90).`,
    art8:`المادة الثامنة :انهاء العقد:-\n1- يحق لأي طرف من الطرفين انهاء هذا العقد بإرادته المنفردة بشرط اخطار الطرف الآخر كتابيًا قبل التاريخ المحدد للإنهاء بثلاثين يومًا، وفي حالة عدم التزام أي من الطرفين بالمدة المشار اليها يدفع الطرف المخل للطرف الآخر تعويضًا معادلًا بقيمة ({{NOTICE_COMP}}) ريال عن كل يوم لمدة الاخطار أو المتبقي منها حسب بند وزارة العمل والعمال بالمملكة العربية السعودية (74).\n2- ينتهي هذا العقد بانتهاء مدته أو بانتهاء المشروع أو عند طلب العميل من الطرف الأول استبعاد الطرف الثاني من المشروع، ويحق للطرف الأول أيضًا إنهاءه فورًا وبدون إشعار مسبق أو مكافأة أو تعويض في أي من الحالات الواردة حسب بند وزارة العمل والعمال بالمملكة العربية السعودية (80).\n3- يلتزم الطرف الأول بتعويض الطرف الثاني بأجر شهرين فقط عن هذا العقد في حال قيام الطرف الأول بإنهاء هذا العقد لأي سبب غير مشروع حسب بند وزارة العمل والعمال بالمملكة العربية السعودية (77).\n4- يلتزم الطرف الثاني في حال طلب الاستقالة أن يتم إشعار الطرف الأول في مدة أقصاها ({{RESIGN_NOTICE}}) يوم حتى يتم التعامل معه في إجراءات الاستقالة النظامية وفي حال عدم الالتزام والغياب قبل انتهى المدة يدفع الطرف الثاني تعويضًا للطرف الأول (300) ريال عن كل يوم غياب.`,
    art9:`المادة التاسعة : التزامات الطرف الثاني-:\n1- أن يباشر مهام وظيفته في المقر الذي يحدده الطرف الأول بما يعادل {{HOURS}} ساعات يوميًا وفي الأسبوع {{WEEK_HOURS}} ساعة وأن يتم منحه إجازة من كل أسبوع حسب بند وزارة العمل والعمال بالمملكة العربية السعودية (98).\n2- أن يلتزم بعدم العمل لدى أي جهة كانت خلال فترة عمله لدى الطرف الأول سواءً بأجر أو بدون أجر بما في ذلك الإجازات والعطل وبعد الدوام.\n3- أن يلتزم التزامًا تامًا بمواعيد العمل وفي حال الغياب المفاجئ بدون علم فإنه يحق لشركة فخر الجزيرة للحراسات الأمنية الخصم بما يعادل يومين من راتبي.\n4- أن يلتزم التزامًا تامًا بلبس الزي الرسمي المحدد لي في العمل وأن يكون نظيفًا ومرتبًا وفي حال عدم الالتزام يحق لشركة فخر الجزيرة للحراسات الأمنية الخصم بما يعادل يوم من راتبي.\n5- أن ألتزم التزامًا تامًا بعدم الانسحاب من الموقع وفي حال الانسحاب يخصم بما يعادل ثلاثة أيام من راتبي.\n6- في حال عدم التزامي بأي من لوائح ونظم العمل يطبق علي فورًا الالئحة الحسومات المعتمدة لدى شركة فخر الجزيرة للحراسات الأمنية.\n7- إذا لم أكمل مدة شهر بالشركة لا يحق لي المطالبة بأي راتب أو مستحقات وأقر بأنها فترة تدريبية حسب بند وزارة العمل والعمال بالمملكة العربية السعودية (53).\n8- إذا لم أكمل مدة {{PROBATION}} أشهر بالشركة لا يحق لي المطالبة بأي مستحقات وأقر بأنها فترة تجريبية حسب بند وزارة العمل والعمال بالمملكة العربية السعودية (53).\n9- في حالة رفضي من قبل العميل لأسباب منطقية يتم التعامل معي نظاميًا مثل الاستقالة الفورية ولا يحق لي بأي مستحقات.\n10- عندما يرد على الشركة خطاب من أي مشروع بوجود مخالفة خلال فترة استلامي فإنه لا مانع لدي من خصم كامل مبلغ المخالفة من استحقاقي ومرتباتي وليس لي الحق في الاعتراض.\n11- أن يلتزم بتنفيذ أية مهام أو أعمال يكلفه بها الطرف الأول في حالات الضرورة وفقًا لما تقتضيه مصلحة العمل.\n12- أن يلتزم بالمحافظة على ما في عهدته وأن يستخدمها في الأغراض المعدة لها ولأداء عمله الذي تتطلبه وظيفته.\n13- أن يبلغ فورًا الطرف الأول عن أي فعل أو تقصير ينتج عنه إلحاق ضرر أو خسارة مادية أو معنوية بالعمل.\n14- أن يحافظ على الأسرار الخاصة بالعمل وعدم إفشائها.\n15- أن يستخدم كل قدراته في تحسين وتطوير العمل.`,
    art10:`المادة العاشرة : أحكام عامة:-\n1- لا يترتب على هذا العقد أي التزامات على الطرف الأول في مواجهة من يعولهم الطرف الثاني.\n2- يعتبر عنوان الطرف الأول عنوانًا مشتركًا لكلا الطرفين ويحق للطرف الأول أن يسلم فيه جميع الإشعارات والإخطارات إلى الطرف الثاني يدًا أو وضعها على لوحة الإعلانات في مقر العمل.\n3- أي خلاف ينشأ بين طرفي العقد بسبب تنفيذه أو تفسيره يتم حله وديًا فإذا تعذر ذلك فيعرض النزاع على لجان العمل المختصة في مدينة مكة.\n4- تحتسب المدة في هذا العقد بالتقويم الميلادي.\n5- يقر الطرف الثاني بأنه لا توجد لديه أي أمراض مزمنة، وأن الوثائق المقدمة منه صحيحة ومكتملة، وفي حالة ظهور خلاف ذلك يحق للطرف الأول إنهاء هذا العقد.\n6- يلغي هذا العقد أي عقد أو اتفاق سابق بين الطرفين.\n7- كل ما لم يرد بشأنه نص في هذا العقد يطبق عليه نظام العمل والعمال المعمول به في المملكة العربية السعودية.\n8- الالتزام التام بأوقات الدوام الرسمي.\n9- يقر الطرف الثاني بأنه قد سبق له قبل التوقيع على هذا العقد الاطلاع على ما جاء في لائحة تنظيم العمل المعمول بها لدى الطرف الأول وأنه ملتزم بما جاء فيها.`,
    art11:`المادة الحادي عشر : نسخ العقد:\n1- تم تحرير العقد من نسختين.\nعلى ما ذكر تم تنظيم هذا العقد والله خير الشاهدين،،،`
  };
  /* تفقيط المبلغ بالحروف العربية (ريال / هللة). المبلغ صفر أو فارغ => نص فارغ */
  function arabicAmountWords(n){
    const num=Math.round((Number(n)||0)*100)/100;
    if(!(num>0) || num>=1e9) return num>=1e9?`${fmt(num)} ريال`:'';
    const ONES=['','واحد','اثنان','ثلاثة','أربعة','خمسة','ستة','سبعة','ثمانية','تسعة','عشرة','أحد عشر','اثنا عشر','ثلاثة عشر','أربعة عشر','خمسة عشر','ستة عشر','سبعة عشر','ثمانية عشر','تسعة عشر'];
    const TENS=['','','عشرون','ثلاثون','أربعون','خمسون','ستون','سبعون','ثمانون','تسعون'];
    const HUND=['','مائة','مائتان','ثلاثمائة','أربعمائة','خمسمائة','ستمائة','سبعمائة','ثمانمائة','تسعمائة'];
    const below=x=>{ const h=Math.floor(x/100), r=x%100, parts=[]; if(h) parts.push(HUND[h]); if(r){ if(r<20) parts.push(ONES[r]); else { const o=r%10,t=Math.floor(r/10); parts.push(o?`${ONES[o]} و${TENS[t]}`:TENS[t]); } } return parts.join(' و'); };
    const scaled=(g,one,two,few,many)=>{ if(g===1) return one; if(g===2) return two; const r=g%100; return `${below(g)} ${(r>=3&&r<=10)?few:many}`; };
    const intWords=x=>{
      const m=Math.floor(x/1e6), t=Math.floor((x%1e6)/1000), r=x%1000, parts=[];
      if(m) parts.push(scaled(m,'مليون','مليونان','ملايين','مليون'));
      if(t) parts.push(scaled(t,'ألف','ألفان','آلاف','ألف'));
      if(r) parts.push(below(r));
      return parts.join(' و');
    };
    const riyals=Math.floor(num), halalas=Math.round((num-riyals)*100);
    const out=[];
    if(riyals) out.push(riyals===1?'ريال واحد':riyals===2?'ريالان':`${intWords(riyals)} ريال`);
    if(halalas) out.push(halalas===1?'هللة واحدة':halalas===2?'هللتان':`${intWords(halalas)} هللة`);
    return out.join(' و');
  }
  function contractReplacements(e,c){
    const total=(Number(c.salary)||0)+(Number(c.housing)||0)+(Number(c.transport)||0)+(Number(c.other)||0);
    const words=arabicAmountWords;
    const dateVal=c.start||new Date().toISOString().slice(0,10);
    const d=new Date(dateVal+'T00:00:00');
    const arDate=isNaN(d)?dateVal:d.toLocaleDateString('ar-SA-u-ca-islamic',{day:'2-digit',month:'2-digit',year:'numeric'}).replace(/[\u200e\u200f\u061c]/g,'').replace(/\s*ه[ـ]?\s*$/,'').trim();
    const grDate=isNaN(d)?dateVal:d.toLocaleDateString('en-GB',{day:'2-digit',month:'2-digit',year:'numeric'});
    const dayName=isNaN(d)?'':d.toLocaleDateString('ar-SA',{weekday:'long'});
    return {
      '{{DATE}}':arDate,
      '{{DATE_M}}':grDate,
      '{{DAY_NAME}}':dayName,
      '{{START_HIJRI}}':arDate,
      '{{START_M}}':grDate,
      '{{END_DATE}}':c.end||'',
      '{{FULLNAME}}':e.fullname||'',
      '{{IDNUM}}':e.idnum||'',
      '{{ADDRESS}}':e.address||'',
      '{{PHONE}}':e.phone||'',
      '{{JOB}}':e.jobtitle||'',
      '{{DURATION}}':c.durationText||contractDurationText(c.start,c.end)||c.duration||'',
      '{{HOURS}}':c.hours||8,
      '{{WEEK_HOURS}}':c.weekHours||48,
      '{{PROBATION}}':c.probation||6,
      '{{NOTICE}}':c.notice||30,
      '{{NOTICE_COMP}}':fmt(c.noticeComp||300),
      '{{RESIGN_NOTICE}}':c.resignNotice||15,
      '{{START_DATE}}':c.start||'',
      '{{OVERTIME}}':c.overtime||'',
      '{{SALARY}}':fmt(c.salary),
      '{{SALARY_WORDS}}':words(c.salary),
      '{{HOUSING}}':fmt(c.housing),
      '{{HOUSING_WORDS}}':words(c.housing),
      '{{OTHER}}':fmt(c.other),
      '{{OTHER_WORDS}}':words(c.other),
      '{{TOTAL}}':fmt(total),
      '{{TOTAL_WORDS}}':words(total),
      '{{LOCATION}}':c.location||e.project||e.region||'',
      '{{START}}':c.start||'',
      '{{START_M}}':grDate,
      '{{EMPCODE}}':e.empcode||'',
      '{{CONTRACTCODE}}':c.contractCode||''
    };
  }
  function fillContractText(text,e,c){ const r=contractReplacements(e,c); const ltr=new Set(['{{IDNUM}}','{{PHONE}}']); return String(text||'').replace(/\{\{[A-Z_]+\}\}/g,m=>{ const v=escapeHtml(r[m]??m); return (ltr.has(m)&&r[m])?`<bdi dir="ltr">${v}</bdi>`:v; }).replace(/\s*المبلغ كتابة \(\s*\)/g,'').replace(/(^|\n)(?:-(\d{1,2})|(\d{1,2})-)(?=\s)/g,(m0,pre,a,b)=>`${pre}<span class="num-rtl" dir="rtl" style="display:inline-block;direction:rtl;unicode-bidi:isolate;white-space:nowrap">${a||b}-\u200F</span>`); }
  function editableBlock(title,key,text,e,c){ return `<section class="contract-edit-block" data-contract-key="${key}"><h3>${title}</h3><div class="contract-editable" contenteditable="true" spellcheck="false">${fillContractText(text,e,c).replace(/\n/g,'<br>')}</div></section>`; }
  const ART9_SPLIT_AT=9; /* البنود 1-8 في الصفحة الثانية والباقي في الثالثة */
  function splitArt9(){ const L=contractSource.art9.split('\n'); return [L.slice(0,ART9_SPLIT_AT).join('\n'),L.slice(ART9_SPLIT_AT).join('\n')]; }
  /* يصغّر الخط تلقائيًا عند الحاجة حتى لا يُقص أي نص من الصفحة (3 صفحات A4) */
  function fitContractPages(){
    const sheet=document.getElementById('contractSheet'); if(!sheet) return;
    sheet.querySelectorAll('.contract-page-content').forEach(el=>{
      el.style.removeProperty('--cfs');
      if(!el.clientHeight) return;
      let fs=12.8;
      while(el.scrollHeight>el.clientHeight+1 && fs>10){ fs=Math.round((fs-0.2)*10)/10; el.style.setProperty('--cfs',fs+'px'); }
    });
  }
  function buildContractHtml(e,c){
    const num=escapeHtml(c.contractCode||'');
    const block=(title,key,text,extraClass='')=>`<section class="contract-edit-block new-contract-block ${extraClass}" data-contract-key="${key}">${title?`<h3>${title}</h3>`:''}<div class="contract-editable" contenteditable="true" spellcheck="false">${fillContractText(text,e,c).replace(/\n/g,'<br>')}</div></section>`;
    const header=`<div class="new-contract-header"><div class="new-contract-number">رقم العقد: ${num}</div><div class="new-contract-title">عقد عمل</div></div>`;
    const p1=`<div class="contract-page new-contract-page page-1"><div class="contract-page-content">${header}${block('البيانات التمهيدية','intro',contractSource.intro)}${block('المادة الأولى','art1',contractSource.art1)}${block('المادة الثانية','art2',contractSource.art2)}${block('المادة الثالثة','art3',contractSource.art3)}${block('المادة الرابعة','art4',contractSource.art4)}${block('المادة الخامسة','art5',contractSource.art5)}${block('المادة السادسة','art6',contractSource.art6)}</div></div>`;
    const [art9a,art9b]=splitArt9();
    const p2=`<div class="contract-page new-contract-page page-2"><div class="contract-page-content">${block('المادة السابعة','art7',contractSource.art7)}${block('المادة الثامنة','art8',contractSource.art8)}${block('المادة التاسعة','art9',art9a)}</div></div>`;
    const p3=`<div class="contract-page new-contract-page page-3"><div class="contract-page-content">${block('','art9b',art9b)}${block('المادة العاشرة','art10',contractSource.art10)}${block('المادة الحادية عشرة','art11',contractSource.art11)}<div class="contract-signatures new-contract-signatures"><div>الطرف الأول<br>شركة فخر الجزيرة للحراسات الأمنية<br>التوقيع: ____________________</div><div>الطرف الثاني<br>${escapeHtml(e.fullname||'')}<br>التوقيع: ____________________<br>البصمة: ____________________</div></div></div></div>`;
    return p1+p2+p3;
  }
  function renderContracts(){
    refreshEmpSelect(document.getElementById('contract_emp'),'— اختر الموظف —');
    const id=document.getElementById('contract_emp').value;
    if(id){ if(currentContractId && contracts.some(c=>c.id===currentContractId && c.empId===id)) loadContractEmployee(id,currentContractId,!contractViewOnly); else if(newContractMode) loadContractEmployee(id,null); else openEmployeeContractDefault(id); } else document.getElementById('contractSheet').innerHTML='<p class="empty-note">اختر موظفاً تمت إضافته إلى البرنامج لعرض عقده.</p>';
  }
  function syncSavedContractDynamicFields(){
    const sheet=document.getElementById('contractSheet');
    const empId=document.getElementById('contract_emp')?.value;
    const e=employees.find(x=>x.id===empId);
    if(!sheet || !e) return '';
    const duration=updateContractDurationNote();
    const c={...contractDataFromEmployee(e),...currentContractForm()};
    const rebuildBlock=(key,source)=>{
      const el=sheet.querySelector(`.contract-edit-block[data-contract-key="${key}"] .contract-editable`);
      if(el) el.innerHTML=fillContractText(source,e,c).replace(/\n/g,'<br>');
    };
    // Dynamic contract fields must always reflect the current form values, even for previously saved contracts.
    rebuildBlock('art2',contractSource.art2);
    rebuildBlock('art4',contractSource.art4);
    rebuildBlock('art6',contractSource.art6);
    { const [a9,b9]=splitArt9(); rebuildBlock('art9',a9); rebuildBlock('art9b',b9); }
    return duration;
  }
  let contractViewOnly=false;
  const CONTRACT_FORM_IDS=['contract_start','contract_end','contract_location','contract_hours','contract_week_hours','contract_probation','contract_notice','contract_notice_comp','contract_resign_notice','contract_notes'];
  function applyContractReadOnly(ro,opts){
    contractViewOnly=!!ro;
    CONTRACT_FORM_IDS.forEach(id=>{ const el=document.getElementById(id); if(el) el.disabled=!!ro; });
    document.querySelectorAll('#contractSheet [contenteditable]').forEach(el=>el.setAttribute('contenteditable',ro?'false':'true'));
    const show=(id,on)=>{ const el=document.getElementById(id); if(el) el.style.display=on?'':'none'; };
    show('saveContractBtn',!ro); show('rebuildContractBtn',!ro); show('editContractBtn',!!ro);
    document.getElementById('contractSheet')?.classList.toggle('is-view-only',!!ro);
    const note=document.getElementById('contractSavedNote');
    if(note && !(opts&&opts.keepNote)) note.textContent= ro ? 'وضع المعاينة فقط — للتعديل اضغط «تعديل العقد».' : '';
  }
  // موظف له عقد محفوظ => معاينة آخر عقد له، وإلا عقد جديد
  function openEmployeeContractDefault(empId){
    const c=employeeContractInfo(empId).contract;
    if(c) loadContractEmployee(empId,c.id); else loadContractEmployee(empId,null);
  }
  function loadContractEmployee(empId, contractId, editMode){
    const e=employees.find(x=>x.id===empId); if(!e)return;
    currentContractId=contractId||null;
    newContractMode=!currentContractId;
    const c=contractDataFromEmployee(e,currentContractId,!newContractMode);
    document.getElementById('contract_code').value=c.contractCode||'';
    document.getElementById('contract_start').value=c.start||'';
    document.getElementById('contract_end').value=c.end||'';
    document.getElementById('contract_duration').value=contractDurationText(c.start,c.end)||c.durationText||'';
    updateContractDurationNote();
    document.getElementById('contract_location').value=c.location||'';
    document.getElementById('contract_hours').value=c.hours??8;
    document.getElementById('contract_week_hours').value=c.weekHours??48;
    document.getElementById('contract_probation').value=c.probation??6;
    document.getElementById('contract_notice').value=c.notice??30;
    document.getElementById('contract_notice_comp').value=c.noticeComp??300;
    document.getElementById('contract_resign_notice').value=c.resignNotice??15;
    document.getElementById('contract_notes').value=c.notes||'';
    // العقد المحفوظ يُعرض بنصه المحفوظ كما هو (بما فيه أي تعديل نصي)، والجديد من النموذج.
    const savedC=currentContractId?contracts.find(x=>x.id===currentContractId):null;
    if(savedC && savedC.customHtml && !contractHtmlMatchesEmployee(savedC.customHtml,e)){
      // النص المحفوظ يخص موظفاً آخر: نعيد بناء العقد من بيانات هذا الموظف ونثبّته.
      savedC.customHtml=buildContractHtml(e,c);
      try{ saveContracts(); }catch(_){}
      showToast('تم تصحيح نص العقد ليطابق بيانات الموظف — راجع التواريخ والموقع ثم احفظ');
    }
    document.getElementById('contractSheet').innerHTML=(savedC&&savedC.customHtml)?fixContractHtmlNumber(savedC.customHtml,savedC.contractCode):buildContractHtml(e,c);
    fitContractPages();
    applyContractReadOnly(!!currentContractId && !editMode);
  }
  function updateContractDurationNote(){
    const start=document.getElementById('contract_start')?.value||'', end=document.getElementById('contract_end')?.value||'';
    const text=contractDurationText(start,end);
    const field=document.getElementById('contract_duration'); if(field) field.value=text;
    const note=document.getElementById('contractDurationNote'); if(note) note.textContent=text ? `المدة المحسوبة تلقائياً: ${text}` : 'أدخل تاريخ البداية والنهاية ليتم حساب مدة العقد تلقائياً.';
    return text;
  }
  function currentContractForm(){ const start=document.getElementById('contract_start').value,end=document.getElementById('contract_end').value,durationText=contractDurationText(start,end); return {duration:contractDurationMonths(start,end)||document.getElementById('contract_duration').value,durationText,start,end,location:document.getElementById('contract_location').value,hours:document.getElementById('contract_hours').value,weekHours:document.getElementById('contract_week_hours').value,probation:document.getElementById('contract_probation').value,notice:document.getElementById('contract_notice').value,noticeComp:document.getElementById('contract_notice_comp').value,resignNotice:document.getElementById('contract_resign_notice').value,notes:document.getElementById('contract_notes').value}; }
  function renderContractSheet(){ const id=document.getElementById('contract_emp').value,e=employees.find(x=>x.id===id); if(!e)return; const c={...contractDataFromEmployee(e,currentContractId,!newContractMode),...currentContractForm()}; const codeVal=String(document.getElementById('contract_code')?.value||'').trim(); if(codeVal) c.contractCode=codeVal; document.getElementById('contractSheet').innerHTML=buildContractHtml(e,c); fitContractPages(); applyContractReadOnly(contractViewOnly,{keepNote:true}); }
  document.getElementById('newContractBtn')?.addEventListener('click',()=>{
    currentContractId=null;
    newContractMode=true;
    applyContractReadOnly(false);
    const sel=document.getElementById('contract_emp');
    if(sel) sel.value='';
    ['contract_code','contract_duration','contract_start','contract_end','contract_location','contract_notes'].forEach(id=>{const el=document.getElementById(id); if(el) el.value='';});
    document.getElementById('contract_hours').value=8;
    document.getElementById('contract_week_hours').value=48;
    document.getElementById('contract_probation').value=6;
    document.getElementById('contract_notice').value=30;
    document.getElementById('contract_notice_comp').value=300;
    document.getElementById('contract_resign_notice').value=15;
    updateContractDurationNote();
    document.getElementById('contractSheet').innerHTML='<p class="empty-note">اختر الموظف لإنشاء عقد جديد بنفس بيانات الموظف تلقائياً.</p>';
    document.getElementById('contract_emp')?.scrollIntoView({behavior:'smooth',block:'start'});
  });
  document.getElementById('contract_emp')?.addEventListener('change',e=>{
    if(!e.target.value){
      currentContractId=null; newContractMode=true;
      document.getElementById('contractSheet').innerHTML='<p class="empty-note">اختر الموظف لإنشاء عقد جديد.</p>';
      return;
    }
    if(newContractMode) loadContractEmployee(e.target.value,null);
    else openEmployeeContractDefault(e.target.value);
  });
  ['contract_start','contract_end','contract_location','contract_hours','contract_week_hours','contract_probation','contract_notice','contract_notice_comp','contract_resign_notice','contract_notes'].forEach(id=>document.getElementById(id)?.addEventListener('input',()=>{ if(id==='contract_start'||id==='contract_end') updateContractDurationNote(); renderContractSheet(); }));
  document.getElementById('rebuildContractBtn')?.addEventListener('click',renderContractSheet);
  document.getElementById('saveContractBtn')?.addEventListener('click',async()=>{
    const btn=document.getElementById('saveContractBtn'); if(btn?.disabled || contractViewOnly) return;
    const empId=document.getElementById('contract_emp').value,e=employees.find(x=>x.id===empId); if(!e){showToast('اختر الموظف أولاً');return;}
    const noteEl=document.getElementById('contractSavedNote');
    if(btn) btn.disabled=true;
    try{
      const existing=currentContractId ? contracts.find(c=>c.id===currentContractId) : null;
      const formCode=String(document.getElementById('contract_code')?.value||'').trim();
      const codeTaken=code=>contracts.some(c=>c.contractCode===code && c.id!==currentContractId);
      // رقم العقد: العقد المحفوظ يحتفظ برقمه دائماً. العقد الجديد يُحجز له رقم جديد من العدّاد الدائم (لا يتكرر أبداً).
      // وإن اختفى عقد محفوظ من القائمة بسبب مزامنة قديمة نعيد استخدام رقمه الظاهر (صدر سابقاً) بدل حرق رقم جديد.
      let contractCode;
      if(existing) contractCode=existing.contractCode || await reserveContractCode(e.region||'');
      else if(currentContractId && formCode && !codeTaken(formCode)) contractCode=formCode;
      else contractCode=await reserveContractCode(e.region||'');
      if(codeTaken(contractCode)) contractCode=await reserveContractCode(e.region||'');
      // المعرّف يُثبَّت قبل الحفظ السحابي: إعادة الضغط/المحاولة تحدّث نفس العقد ولا تُنشئ عقداً مكرراً ولا تحرق رقماً.
      const id=currentContractId||('ct'+Date.now()+Math.random().toString(36).slice(2,7));
      const codeEl=document.getElementById('contract_code');
      if(codeEl && codeEl.value!==contractCode){ codeEl.value=contractCode; currentContractId=id; renderContractSheet(); }
      if(!contractHtmlMatchesEmployee(document.getElementById('contractSheet').innerHTML,e)) renderContractSheet();
      const data={id,empId,contractCode,...currentContractForm(),customHtml:fixContractHtmlNumber(document.getElementById('contractSheet').innerHTML,contractCode),templateVersion:6,updatedAt:new Date().toISOString()};
      const i=contracts.findIndex(c=>c.id===id);
      if(i>=0) contracts[i]=data; else contracts.push(data);
      currentContractId=id; newContractMode=false;
      if(codeEl) codeEl.value=contractCode;
      // تاريخ المباشرة (بداية الحضور والرواتب) يأتي من شاشة المباشرة فقط — لا نكتب تاريخ بداية العقد فوقه.
      e.contractduration=data.duration;e.contractend=data.end; if(data.location && !isReliefEmp(e)) e.project=data.location;   // بديل الراحات يظل بدون مشروع
      await saveCloudNow();
      try{renderProjectCapacity(); renderProjects();}catch(_){}
      applyContractReadOnly(true,{keepNote:true});
      if(noteEl) noteEl.textContent='تم حفظ العقد رقم '+contractCode+' بنجاح. وضع المعاينة فقط — للتعديل اضغط «تعديل العقد».';
      showToast('تم حفظ العقد وتعديلاته بنجاح');
    }catch(err){
      console.error('Contract save failed:',err);
      if(noteEl) noteEl.textContent='لم يُحفظ العقد في قاعدة البيانات. تحقق من الاتصال ثم اضغط «حفظ العقد» مرة أخرى (لن يتكرر العقد ولن يضيع رقمه).';
      showToast('تعذر حفظ العقد في قاعدة البيانات — اضغط حفظ مرة أخرى');
    }finally{ if(btn) btn.disabled=false; }
  });
  // وضع المعاينة: عرض فقط. لا تعديل على العقد إلا بعد الضغط على زر «تعديل العقد».
  document.getElementById('editContractBtn')?.addEventListener('click',()=>{
    applyContractReadOnly(false);
    const note=document.getElementById('contractSavedNote'); if(note) note.textContent='وضع التعديل — لا تنسَ الضغط على «حفظ العقد» بعد التعديل.';
  });
  async function downloadContractPdf(){
    const sheet=document.getElementById('contractSheet');
    const pages=sheet?[...sheet.querySelectorAll('.new-contract-page')].slice(0,4):[];
    if(!pages.length){ showToast('اختر الموظف أولاً لعرض العقد'); return; }
    if(!window.html2canvas || !(window.jspdf&&window.jspdf.jsPDF)){ showToast('مكتبة PDF غير محمّلة — تحقق من الاتصال بالإنترنت'); return; }
    fitContractPages();
    showToast('جاري تجهيز ملف PDF…');
    try{
      const pdf=new window.jspdf.jsPDF({orientation:'portrait',unit:'mm',format:'a4'});
      for(let i=0;i<pages.length;i++){
        const canvas=await window.html2canvas(pages[i],{scale:2,useCORS:true,backgroundColor:'#ffffff',logging:false,scrollX:0,scrollY:-window.scrollY});
        if(i) pdf.addPage();
        pdf.addImage(canvas.toDataURL('image/jpeg',0.95),'JPEG',0,0,210,297);
      }
      const emp=employees.find(x=>x.id===document.getElementById('contract_emp')?.value);
      const safe=String(emp?.fullname||'موظف').replace(/[\\/:*?"<>|]+/g,' ').trim();
      pdf.save(`عقد-${safe}.pdf`);
      showToast('تم تنزيل العقد بصيغة PDF');
    }catch(err){ console.error(err); showToast('تعذر إنشاء ملف PDF'); }
  }
  function printContractSheet(){
    fitContractPages();
    const sheet=document.getElementById('contractSheet');
    if(!sheet || !sheet.querySelector('.new-contract-page')) return;
    const win=window.open('', '_blank', 'width=900,height=1200');
    if(!win) return;
    const pages=[...sheet.querySelectorAll('.new-contract-page')].slice(0,4).map(p=>{ const c=p.cloneNode(true); c.querySelectorAll('.contract-bg-image').forEach(img=>img.remove()); return c.outerHTML; }).join('');
    win.document.open();
    win.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>عقد عمل</title><style>
      @page{size:A4 portrait;margin:0!important;}
      *{box-sizing:border-box!important;}
      html,body{margin:0!important;padding:0!important;width:210mm!important;background:#fff!important;}
      body{direction:rtl;font-family:"JF Flat Regular","JF Flat","Segoe UI",Tahoma,sans-serif;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;}
      .contract-sheet{display:block!important;width:210mm!important;margin:0!important;padding:0!important;}
      .new-contract-page{display:block!important;position:relative!important;width:210mm!important;height:296.6mm!important;min-height:296.6mm!important;max-height:296.6mm!important;margin:0!important;padding:0!important;overflow:hidden!important;background:#fff url("${location.href.replace(/index\.html.*$/,'')}assets/contract-bg.jpg") center top / 100% 100% no-repeat!important;page-break-after:auto!important;break-after:auto!important;page-break-inside:avoid!important;break-inside:avoid!important;}
      .new-contract-page+.new-contract-page{page-break-before:always!important;break-before:page!important;}
      .contract-page-content{position:relative!important;z-index:2!important;width:210mm!important;height:296.6mm!important;max-height:296.6mm!important;overflow:hidden!important;padding:38mm 17mm 16mm!important;font-size:var(--cfs,12.8px)!important;line-height:1.5!important;font-weight:600!important;}
      .new-contract-page .contract-edit-block{display:block!important;margin:0 0 5px!important;padding:0!important;border:0!important;background:transparent!important;}
      .new-contract-page .contract-edit-block h3{margin:2px 0 1px!important;font-size:14.5px!important;line-height:1.2!important;font-weight:800!important;color:#111!important;}
      .new-contract-page .contract-editable{display:block!important;padding:0!important;margin:0!important;border:0!important;background:transparent!important;min-height:0!important;font-size:var(--cfs,12.8px)!important;line-height:1.5!important;font-weight:600!important;white-space:normal!important;}
      .new-contract-page .new-contract-header{display:block!important;position:relative!important;min-height:15mm!important;margin:0 0 2mm!important;}
      .new-contract-page .new-contract-title{font-size:24px!important;line-height:1.2!important;margin-top:1mm!important;text-align:center!important;}
      .new-contract-page .new-contract-number{font-size:13px!important;padding:1px 6px!important;}
      .new-contract-signatures{display:grid!important;grid-template-columns:1fr 1fr!important;gap:15mm!important;margin-top:6mm!important;text-align:center!important;line-height:1.7!important;}
      .new-contract-signatures>div{min-height:18mm!important;}
      @media print{html,body{width:210mm!important;margin:0!important;padding:0!important;overflow:visible!important}.new-contract-page{height:296.6mm!important;max-height:296.6mm!important}}
    </style></head><body><div class="contract-sheet">${pages}</div></body></html>`);
    win.document.close();
    const printNow=()=>{setTimeout(()=>{win.focus();win.print();},250);};
    const imgs=[...win.document.images];
    if(imgs.length){let left=imgs.length; const done=()=>{if(--left<=0)printNow();}; imgs.forEach(img=>{if(img.complete)done();else{img.onload=done;img.onerror=done;}}); setTimeout(printNow,1500);}else printNow();
  }
  document.getElementById('printContractBtn')?.addEventListener('click',printContractSheet);

  /* ===== all saved employee contracts ===== */
  function uniqueSorted(values){
    return [...new Set(values.filter(v=>String(v||'').trim()).map(v=>String(v).trim()))].sort((a,b)=>a.localeCompare(b,'ar'));
  }
  function fillAllContractsFilter(id, values, placeholder, keepValue){
    const el=document.getElementById(id); if(!el)return;
    const old=keepValue ?? el.value ?? '';
    el.innerHTML=`<option value="">${placeholder}</option>` + uniqueSorted(values).map(v=>`<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('');
    if([...el.options].some(o=>o.value===old)) el.value=old;
  }
  function renderAllContractsFilters(){
    const savedEmployees=contracts.map(c=>employees.find(e=>e.id===c.empId)).filter(Boolean);
    fillAllContractsFilter('allContractsRegion',savedEmployees.map(e=>e.region),'كل المناطق');
    fillAllContractsFilter('allContractsProject',savedEmployees.map(e=>e.project),'كل المشاريع');
    fillAllContractsFilter('allContractsDept',savedEmployees.map(e=>e.dept),'كل الأقسام');
  }
  function renderAllContracts(){
    renderAllContractsFilters();
    const region=document.getElementById('allContractsRegion')?.value||'';
    const project=document.getElementById('allContractsProject')?.value||'';
    const dept=document.getElementById('allContractsDept')?.value||'';
    const search=(document.getElementById('allContractsSearch')?.value||'').trim().toLowerCase();
    const rows=contracts.map(c=>({c,e:employees.find(x=>x.id===c.empId)})).filter(x=>x.e);
    const filtered=rows.filter(({c,e})=>{
      if(region && (e.region||'')!==region)return false;
      if(project && (e.project||c.location||'')!==project)return false;
      if(dept && (e.dept||'')!==dept)return false;
      if(search){
        const hay=[e.empcode,e.fullname,e.jobtitle,e.idnum,e.region,e.project,e.dept,c.location].join(' ').toLowerCase();
        if(!hay.includes(search))return false;
      }
      return true;
    });
    const body=document.getElementById('allContractsTableBody');
    const count=document.getElementById('allContractsCount');
    const empty=document.getElementById('allContractsEmpty');
    if(count)count.textContent=filtered.length;
    if(body)body.innerHTML=filtered.map(({c,e})=>{
      const location=e.project||c.location||'—';
      const duration=c.durationText||contractDurationText(c.start,c.end)||'—';
      return `<tr>
        <td class="mono">${escapeHtml(c.contractCode||'—')}</td>
        <td class="mono">${escapeHtml(e.empcode||'—')}</td>
        <td><b>${escapeHtml(e.fullname||'—')}</b></td>
        <td>${escapeHtml(e.region||'—')}</td>
        <td>${escapeHtml(location)}</td>
        <td>${escapeHtml(e.dept||'—')}</td>
        <td>${escapeHtml(e.jobtitle||'—')}</td>
        <td class="mono">${escapeHtml(c.start||'—')}</td>
        <td class="mono">${escapeHtml(c.end||'—')}</td>
        <td>${escapeHtml(duration)}</td>
        <td class="all-contract-actions">
          <button type="button" class="btn btn-sm all-contract-preview" data-emp-id="${escapeHtml(e.id)}" data-contract-id="${escapeHtml(c.id||'')}">معاينة</button>
          <button type="button" class="btn btn-primary btn-sm all-contract-edit" data-emp-id="${escapeHtml(e.id)}" data-contract-id="${escapeHtml(c.id||'')}">تعديل</button>
          <button type="button" class="btn btn-danger btn-sm all-contract-delete" data-contract-id="${escapeHtml(c.id||'')}" data-contract-code="${escapeHtml(c.contractCode||'')}">حذف</button>
        </td>
      </tr>`;
    }).join('');
    if(empty)empty.style.display=filtered.length?'none':'';
    if(body)body.querySelectorAll('.all-contract-edit').forEach(btn=>btn.addEventListener('click',()=>openContractForEdit(btn.dataset.empId,btn.dataset.contractId,true)));
    if(body)body.querySelectorAll('.all-contract-preview').forEach(btn=>btn.addEventListener('click',()=>openContractForEdit(btn.dataset.empId,btn.dataset.contractId,false)));
    if(body)body.querySelectorAll('.all-contract-delete').forEach(btn=>btn.addEventListener('click',()=>deleteSavedContract(btn.dataset.contractId,btn.dataset.contractCode)));
  }
  function deleteSavedContract(contractId,contractCode){
    if(!contractId) return;
    const target=contracts.find(c=>c.id===contractId);
    if(!target) return;
    const emp=employees.find(e=>e.id===target.empId);
    const employeeName=emp?.fullname || 'هذا الموظف';
    if(Object.keys(payrollRecords||{}).some(ym=>payIsPaid(ym,target.empId))){ showToast('لا يمكن حذف العقد: تم صرف راتب لهذا الموظف'); return; }
    const label=contractCode ? `العقد ${contractCode}` : 'هذا العقد';
    if(!window.confirm(`هل أنت متأكد من حذف ${label} للموظف ${employeeName}؟\n\nسيتم حذف العقد المحفوظ فقط ولن يتم حذف الموظف.`)) return;
    contracts=contracts.filter(c=>c.id!==contractId);
    if(currentContractId===contractId){
      currentContractId=null;
      newContractMode=true;
    }
    saveContracts();
    renderAllContracts();
    showToast('تم حذف العقد بنجاح');
  }
  // افتراضياً معاينة (عرض فقط). edit=true يفتح العقد قابلاً للتعديل مباشرة (زر «تعديل»).
  function openContractForEdit(empId,contractId,edit){
    switchView('contracts');
    const select=document.getElementById('contract_emp');
    if(select){
      select.value=empId;
      loadContractEmployee(empId,contractId,!!edit);
    }
    document.getElementById('contract_emp')?.scrollIntoView({behavior:'smooth',block:'start'});
  }
  ['allContractsRegion','allContractsProject','allContractsDept','allContractsSearch'].forEach(id=>{
    document.getElementById(id)?.addEventListener('input',renderAllContracts);
    document.getElementById(id)?.addEventListener('change',renderAllContracts);
  });

  /* ===== employee commencements ===== */
  // بديل راحات: غير مرتبط بمشروع، ويداوم في أي مشروع بأيام متقطعة عن طريق «إجراءات الموظفين» (ط)
  function isReliefEmp(e){ return /بدي?ل\s*(ال)?راح/.test(String(e?.jobtitle||'').trim()); }
  function isGuardEmployee(e){
    const job=String(e?.jobtitle||'').trim().toLowerCase();
    return /حارس|حارسة|guard|security guard/.test(job);
  }
  // كل موظفي الموقع (حراس ومشرفون ومدراء مشاريع وغيرهم) — الحراس أولاً ثم بقية المسميات
  function guardsForProject(projectName){
    const pn=String(projectName||'').trim();
    return employees.filter(e=>String(e.project||'').trim()===pn)
      .sort((x,y)=>(isGuardEmployee(y)-isGuardEmployee(x))||String(x.fullname||'').localeCompare(String(y.fullname||''),'ar'));
  }
  function contractForEmployeeProject(e, projectName){
    const pn=String(projectName||e?.project||'').trim();
    return contracts.filter(c=>c.empId===e?.id && String(c.location||e?.project||'').trim()===pn)
      .sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||''))[0] || employeeContractInfo(e?.id).contract || null;
  }
  function formatGregorianArabic(dateStr){
    if(!dateStr)return '';
    const d=new Date(dateStr+'T00:00:00');
    if(Number.isNaN(d.getTime()))return dateStr;
    return `${String(d.getDate()).padStart(2,'0')} / ${String(d.getMonth()+1).padStart(2,'0')} / ${d.getFullYear()}`;
  }
  function formatHijri(dateStr){
    if(!dateStr)return '';
    try{
      const d=new Date(dateStr+'T00:00:00');
      const parts=new Intl.DateTimeFormat('en-US-u-ca-islamic-umalqura',{day:'2-digit',month:'2-digit',year:'numeric'}).formatToParts(d);
      const day=parts.find(x=>x.type==='day')?.value||'';
      const month=parts.find(x=>x.type==='month')?.value||'';
      const year=parts.find(x=>x.type==='year')?.value||'';
      return `${day} / ${month} / ${year}`;
    }catch(e){return ''; }
  }
  let commViewOnly=false;
  function applyCommReadOnly(ro,opts){
    commViewOnly=!!ro;
    ['comm_project','comm_startdate','comm_other_type'].forEach(id=>{ const el=document.getElementById(id); if(el) el.disabled=!!ro; });
    const emp=document.getElementById('comm_employee'), pr=document.getElementById('comm_project'); if(emp) emp.disabled=!!ro || !(pr&&pr.value);
    document.querySelectorAll('.comm-type-check').forEach(x=>x.disabled=!!ro);
    const show=(id,on)=>{ const el=document.getElementById(id); if(el) el.style.display=on?'':'none'; };
    show('saveCommencementBtn',!ro); show('editCommencementBtn',!!ro);
    const note=document.getElementById('commSavedNote');
    if(note && !(opts&&opts.keepNote)) note.textContent= ro ? 'وضع المعاينة فقط — للتعديل اضغط «تعديل المباشرة».' : '';
  }
  function renderCommencementProjects(){
    const sel=document.getElementById('comm_project'); if(!sel)return;
    const cur=sel.value;
    sel.innerHTML='<option value="">اختر الموقع</option><option value="__relief__">بديل راحات (متنقل — بدون مشروع)</option>'+uniqueSorted(projects.map(p=>p.name)).map(v=>`<option value="${escapeAttr(v)}">${escapeHtml(v)}</option>`).join('');
    if(cur==='__relief__'||projects.some(p=>p.name===cur))sel.value=cur;
  }
  function renderCommencementEmployees(){
    const p=document.getElementById('comm_project'), sel=document.getElementById('comm_employee'); if(!p||!sel)return;
    const cur=sel.value, list=(p.value==='__relief__')?employees.filter(x=>isReliefEmp(x)):guardsForProject(p.value);
    sel.disabled=!p.value||commViewOnly;
    sel.innerHTML='<option value="">'+(p.value?'اختر الموظف':'اختر الموقع أولاً')+'</option>'+list.map(e=>{
      const c=contractForEmployeeProject(e,p.value==='__relief__'?'':p.value);
      return `<option value="${escapeAttr(e.id)}">${escapeHtml(e.fullname||'')} — ${escapeHtml(e.empcode||'')}${c?'':' — بدون عقد'}</option>`;
    }).join('');
    if(list.some(e=>e.id===cur))sel.value=cur;
    else { sel.value=''; renderCommencementEmployee(); }
  }
  function selectedCommTypes(){
    return [...document.querySelectorAll('.comm-type-check:checked')].map(x=>x.dataset.type).filter(Boolean);
  }
  function setPaperTypes(types){
    const map={'تعيين جديد':'paper_new','إعادة تعيين':'paper_reassign','عودة من الإجازة':'paper_vacation','أخرى':'paper_other'};
    Object.entries(map).forEach(([t,id])=>{const el=document.getElementById(id);if(el)el.checked=types.includes(t);});
  }
  function renderCommencementEmployee(){
    const id=document.getElementById('comm_employee')?.value||'';
    const projRaw=document.getElementById('comm_project')?.value||''; const project=projRaw==='__relief__'?'':projRaw;
    const e=employees.find(x=>x.id===id);
    const alert=document.getElementById('comm_contract_alert');
    if(alert){alert.style.display='none';alert.textContent='';alert.className='comm-alert';}
    if(!e){
      document.getElementById('comm_jobtitle').value='';
      document.getElementById('commPaperStatus').textContent='اختر الموقع والموظف لتعبئة النموذج';
      ['paper_name','paper_project','paper_job','paper_date_g','paper_date_h','paper_guard_line_name','paper_id','paper_guard_name'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
      setPaperTypes([]); return;
    }
    const c=contractForEmployeeProject(e,project);
    if(!c && alert){alert.style.display='block';alert.className='comm-alert danger';alert.textContent='تنبيه: هذا الموظف مسجل على الموقع المختار ولكن لا يوجد له عقد محفوظ على هذا الموقع. لا يمكن حفظ المباشرة قبل إنشاء العقد.';}
    document.getElementById('comm_jobtitle').value=e.jobtitle||'';
    const existing=commencements.find(x=>x.empId===e.id && String(x.project||'').trim()===String(project).trim());
    const date=document.getElementById('comm_startdate');
    if(date && !date.value) date.value=existing?.startDate||e.startdate||new Date().toISOString().slice(0,10);
    const types=existing?.types||[];
    document.querySelectorAll('.comm-type-check').forEach(x=>x.checked=types.includes(x.dataset.type));
    document.getElementById('comm_other_type').style.display=types.includes('أخرى')?'block':'none';
    document.getElementById('comm_other_type').value=existing?.otherType||'';
    const g=formatGregorianArabic(date?.value||'');
    const h=formatHijri(date?.value||'');
    const vals={paper_name:e.fullname||'',paper_project:project||'بديل راحات (متنقل)',paper_job:e.jobtitle||'',paper_date_g:g,paper_date_h:h,paper_guard_line_name:e.fullname||'',paper_id:e.idnum||'',paper_guard_name:e.fullname||''};
    Object.entries(vals).forEach(([k,v])=>{const el=document.getElementById(k);if(el)el.value=v;});
    setPaperTypes(types);
    document.getElementById('commPaperStatus').textContent=c?'تمت تعبئة النموذج تلقائياً من بيانات الموظف والعقد':'الموظف بدون عقد — النموذج للمعاينة فقط';
  }
  function renderCommencementPaper(){
    const d=document.getElementById('comm_startdate')?.value||'';
    const e=employees.find(x=>x.id===document.getElementById('comm_employee')?.value);
    const p=document.getElementById('comm_project')?.value||'';
    const vals={paper_name:e?.fullname||'',paper_project:(p==='__relief__'?'بديل راحات (متنقل)':p),paper_job:e?.jobtitle||'',paper_date_g:formatGregorianArabic(d),paper_date_h:formatHijri(d),paper_guard_line_name:e?.fullname||'',paper_id:e?.idnum||'',paper_guard_name:e?.fullname||''};
    Object.entries(vals).forEach(([k,v])=>{const el=document.getElementById(k);if(el)el.value=v;});
  }
  function renderCommencementList(){
    const search=(document.getElementById('commListSearch')?.value||'').trim().toLowerCase();
    const project=document.getElementById('commListProject')?.value||'';
    const ps=document.getElementById('commListProject');
    if(ps){const cur=ps.value;ps.innerHTML='<option value="">كل المواقع</option>'+uniqueSorted(projects.map(p=>p.name)).map(v=>`<option value="${escapeAttr(v)}">${escapeHtml(v)}</option>`).join('');if(uniqueSorted(projects.map(p=>p.name)).includes(cur))ps.value=cur;}
    const rows=[...commencements].filter(r=>{
      const hay=[r.employeeName,r.empcode,r.project,r.jobtitle].join(' ').toLowerCase();
      return (!search||hay.includes(search))&&(!project||String(r.project||'')===project);
    }).sort((a,b)=>(b.startDate||'').localeCompare(a.startDate||''));
    const body=document.getElementById('commencementListBody');if(!body)return;
    body.innerHTML=rows.map(r=>`<tr data-id="${escapeAttr(r.id)}"><td><b>${escapeHtml(r.employeeName||'—')}</b></td><td class="mono">${escapeHtml(r.empcode||'—')}</td><td>${escapeHtml(r.project||(isReliefEmp(r)?'بديل راحات (متنقل)':'—'))}</td><td>${escapeHtml(r.jobtitle||'—')}</td><td class="mono">${escapeHtml(r.startDate||'—')}</td><td>${escapeHtml((r.types||[]).join(' / ')||'—')}</td><td><button type="button" class="btn btn-sm comm-list-preview" data-id="${escapeAttr(r.id)}">معاينة</button></td></tr>`).join('')||'<tr><td colspan="7" class="empty-note">لا توجد مباشرات مطابقة للبحث.</td></tr>';
  }
  function renderCommencements(){
    renderCommencementProjects();
    renderCommencementEmployees();
    renderCommencementEmployee();
    applyCommReadOnly(commViewOnly,{keepNote:true});
  }
  function openCommencementForRecord(id){
    const r=commencements.find(x=>x.id===id);if(!r)return;
    expandParentGroup('commencements');switchView('commencements');
    setTimeout(()=>{
      const p=document.getElementById('comm_project'),e=document.getElementById('comm_employee');
      p.value=r.project||(isReliefEmp(r)?'__relief__':'');renderCommencementEmployees();e.value=r.empId;document.getElementById('comm_startdate').value=r.startDate||'';renderCommencementEmployee();
      applyCommReadOnly(true);
    },50);
  }
  document.getElementById('comm_project')?.addEventListener('change',()=>{document.getElementById('comm_startdate').value='';renderCommencementEmployees();renderCommencementEmployee();});
  document.getElementById('comm_employee')?.addEventListener('change',()=>{document.getElementById('comm_startdate').value='';renderCommencementEmployee();});
  document.getElementById('comm_startdate')?.addEventListener('change',renderCommencementPaper);
  document.querySelectorAll('.comm-type-check').forEach(ch=>ch.addEventListener('change',()=>{
    if(ch.checked)document.querySelectorAll('.comm-type-check').forEach(x=>{if(x!==ch)x.checked=false;});
    document.getElementById('comm_other_type').style.display=document.querySelector('.comm-type-check[data-type="أخرى"]')?.checked?'block':'none';
    setPaperTypes(selectedCommTypes());
  }));
  document.getElementById('resetCommencementBtn')?.addEventListener('click',()=>{document.getElementById('comm_project').value='';const e=document.getElementById('comm_employee');e.value='';e.disabled=true;e.innerHTML='<option value="">اختر الموقع أولاً</option>';document.getElementById('comm_startdate').value='';document.querySelectorAll('.comm-type-check').forEach(x=>x.checked=false);document.getElementById('comm_other_type').value='';document.getElementById('comm_other_type').style.display='none';applyCommReadOnly(false);renderCommencementEmployee();});
  document.getElementById('editCommencementBtn')?.addEventListener('click',()=>{ applyCommReadOnly(false); const n=document.getElementById('commSavedNote'); if(n) n.textContent='وضع التعديل — لا تنسَ الضغط على «حفظ المباشرة» بعد التعديل.'; });
  document.getElementById('saveCommencementBtn')?.addEventListener('click',()=>{
    if(commViewOnly) return;
    const empId=document.getElementById('comm_employee')?.value||'', projectRaw=document.getElementById('comm_project')?.value||'', project=projectRaw==='__relief__'?'':projectRaw, startDate=document.getElementById('comm_startdate')?.value||'';
    const e=employees.find(x=>x.id===empId);if(!projectRaw||!e){showToast('اختر الموقع والموظف أولاً');return;}
    const contract=contractForEmployeeProject(e,project);if(!contract){showToast('لا يمكن حفظ المباشرة: الموظف بدون عقد على الموقع المختار');return;}
    if(!startDate){showToast('اختر تاريخ المباشرة');return;}
    const types=selectedCommTypes();if(types.length!==1){showToast('اختر نوع المباشرة');return;}
    const existingIndex=commencements.findIndex(x=>x.empId===e.id && String(x.project||'').trim()===String(project).trim());
    const rec={id:existingIndex>=0?commencements[existingIndex].id:'cm'+Date.now()+Math.random().toString(36).slice(2,7),empId:e.id,employeeName:e.fullname||'',empcode:e.empcode||'',project,region:e.region||'',dept:e.dept||'',jobtitle:e.jobtitle||'',contractId:contract.id||'',contractCode:contract.contractCode||'',startDate,types,otherType:document.getElementById('comm_other_type')?.value||'',updatedAt:new Date().toISOString()};
    if(existingIndex>=0)commencements[existingIndex]=rec;else commencements.push(rec);
    { const pn=String(project).trim(); commencements=commencements.filter(x=>!(x && String(x.empId)===String(e.id) && String(x.project||'').trim()===pn && x.id!==rec.id)); } // منع تكرار مباشرة نفس الموظف/الموقع
    // تاريخ المباشرة هو بداية الحضور والرواتب: نحدّثه في ملف الموظف أيضاً
    e.startdate=startDate;
    saveCommencements();
    // الحضور «ح» يُحسب تلقائياً يومياً من تاريخ المباشرة حتى اليوم فقط (autoAttendanceCode)،
    // ولا تُكتب أيام مسبقة/مستقبلية داخل البيانات.
    saveAttendance();
    renderCommencementList();
    showToast(existingIndex>=0?'تم تحديث المباشرة والحضور التلقائي':'تم حفظ المباشرة والحضور التلقائي');
    applyCommReadOnly(true,{keepNote:true});
    { const n=document.getElementById('commSavedNote'); if(n) n.textContent='تم حفظ المباشرة. وضع المعاينة فقط — للتعديل اضغط «تعديل المباشرة».'; }
  });
  document.getElementById('openAllCommencementsBtn')?.addEventListener('click',()=>{expandParentGroup('commencements');switchView('commencement-list');});
  document.getElementById('backToCommencementBtn')?.addEventListener('click',()=>{expandParentGroup('commencements');switchView('commencements');});
  document.getElementById('commListSearch')?.addEventListener('input',renderCommencementList);
  document.getElementById('commListProject')?.addEventListener('change',renderCommencementList);
  document.getElementById('clearCommListFilters')?.addEventListener('click',()=>{document.getElementById('commListSearch').value='';document.getElementById('commListProject').value='';renderCommencementList();});
  document.getElementById('commencementListBody')?.addEventListener('click',e=>{const b=e.target.closest('.comm-list-preview');if(b)openCommencementForRecord(b.dataset.id);});

  function printCurrentCommencement(){
    const e=employees.find(x=>x.id===document.getElementById('comm_employee')?.value);
    if(!e){showToast('اختر الحارس أولاً قبل الطباعة.');return;}
    renderCommencementPaper();
    setTimeout(()=>window.print(),50);
  }
  async function exportCurrentCommencementPdf(){
    const e=employees.find(x=>x.id===document.getElementById('comm_employee')?.value);
    if(!e){showToast('اختر الحارس أولاً قبل إنشاء PDF.');return;}
    if(!window.html2canvas || !window.jspdf?.jsPDF){showToast('تعذر تجهيز PDF. أعد تحميل الصفحة وحاول مرة أخرى.');return;}
    renderCommencementPaper();
    const wrap=document.getElementById('commPaperWrap');
    if(!wrap)return;
    const btn=document.getElementById('pdfCommencementBtn');
    const old=btn?.textContent; if(btn){btn.disabled=true;btn.textContent='جارٍ التجهيز...';}
    try{
      const canvas=await window.html2canvas(wrap,{scale:2,useCORS:true,backgroundColor:'#fff',logging:false});
      const data=canvas.toDataURL('image/png',1);
      const pdf=new window.jspdf.jsPDF({orientation:'portrait',unit:'mm',format:'a4'});
      const pw=pdf.internal.pageSize.getWidth(), ph=pdf.internal.pageSize.getHeight();
      const ratio=Math.min(pw/canvas.width,ph/canvas.height);
      const w=canvas.width*ratio, h=canvas.height*ratio;
      pdf.addImage(data,'PNG',(pw-w)/2,(ph-h)/2,w,h,'COMMENCEMENT','FAST');
      const safe=(e.fullname||'موظف').replace(/[\\/:*?"<>|]+/g,' ').trim();
      pdf.save(`مباشرة-${safe||'موظف'}.pdf`);
    }catch(err){console.error(err);showToast('تعذر إنشاء ملف PDF. حاول مرة أخرى.');}
    finally{if(btn){btn.disabled=false;btn.textContent=old||'PDF';}}
  }
  document.getElementById('printCommencementBtn')?.addEventListener('click',printCurrentCommencement);
  document.getElementById('pdfCommencementBtn')?.addEventListener('click',exportCurrentCommencementPdf);

  /* ===== documents ===== */
  function loadSettingsIntoForm(){
    document.getElementById('s_company').value = settings.company||'';
    document.getElementById('s_cr').value = settings.cr||'';
    document.getElementById('s_manager').value = settings.manager||'';
    document.getElementById('s_managerphone').value = settings.managerphone||'';
  }
  ['s_company','s_cr','s_manager','s_managerphone'].forEach(id=>{
    document.getElementById(id).addEventListener('input', ()=>{
      settings = {
        company: document.getElementById('s_company').value,
        cr: document.getElementById('s_cr').value,
        manager: document.getElementById('s_manager').value,
        managerphone: document.getElementById('s_managerphone').value
      };
      saveSettings();
      renderDocSheet();
    });
  });
  document.querySelectorAll('.doc-type-btn').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      document.querySelectorAll('.doc-type-btn').forEach(b=>b.classList.remove('active'));
      btn.classList.add('active');
      currentDocType = btn.dataset.doc; if(currentDocType==='kafala') kafalaFillFromEmp();
      renderDocSheet();
    });
  });
  document.getElementById('doc_emp').addEventListener('change', ()=>{ docSettleOpenId=null; docSettleFrozen=null; docSettleLoad(); renderDocSheet(); });
  document.getElementById('printDocBtn').addEventListener('click', ()=>window.print());
  function blank(v){ return v ? escapeHtml(v) : '<span class="blank">.......................</span>'; }
  function renderDocuments(){
    refreshEmpSelect(document.getElementById('doc_emp'), '— اختر الموظف —');
    loadSettingsIntoForm();
    docSettleLoad();
    renderDocSheet();
  }
  /* ===== المستندات: ورق الشركة الرسمي (اللوجو + العلامة المائية) ===== */
  function docCompany(){ return settings.company || 'شركة فخر الجزيرة للحراسات الأمنية'; }
  function docManager(){ return settings.manager || 'زهير سفر القثامي'; }
  function docDateLine(){ const t=todayISO(); return `التاريخ: ${formatHijri(t)} هـ الموافق: ${formatGregorianArabic(t)} م`; }
  function docPage(title, body, opts={}){
    return `<div class="fj-doc-page"><div class="fj-doc-content"><h2 class="fj-doc-title">${title}</h2>${opts.noDate?'':`<div class="fj-doc-date">${docDateLine()}</div>`}${body}</div></div>`;
  }
  function docEmpTable(e, extra=[]){
    const rows=[['اسم الموظف',e.fullname],['رقم الهوية / الإقامة',e.idnum],['الرقم الوظيفي',e.empcode],['المسمى الوظيفي',e.jobtitle],['الموقع / المشروع',e.project||e.region],...extra];
    const cells=rows.map(r=>`<th>${r[0]}</th><td>${blank(r[1])}</td>`);
    let out=''; for(let i=0;i<cells.length;i+=2) out+=`<tr>${cells[i]}${cells[i+1]||'<th></th><td></td>'}</tr>`;
    return `<table class="doc-mini-table"><tbody>${out}</tbody></table>`;
  }
  function docSign(labels){ return `<div class="sign-row">${labels.map(l=>`<div>${l}<br>...........................</div>`).join('')}</div>`; }
  function docEmptyRows(n,cols,pre=[]){
    let h=''; for(let i=0;i<n;i++){ const r=pre[i]||[]; h+=`<tr><td>${i+1}</td>${Array.from({length:cols-1},(_,k)=>`<td>${r[k]!=null?escapeHtml(r[k]):'&nbsp;'}</td>`).join('')}</tr>`; }
    return h;
  }
  function docNum(n){ return (Number(n)||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}); }
  /* ===== عرض فني ومالي (نموذج شركة السعودية للخدمات الأرضية SGS): كل الحقول تُعدَّل من اللوحة الجانبية وتنعكس فوراً على الورقة ===== */
  const OF_LS='fj_offer_v2';
  const OF_METHODS_DEF=[
    'توفير أفراد أمن مؤهلين ومناسبين لطبيعة المنشأة للتعامل مع الحالات الطارئة وإجراءات الإخلاء والسلامة ومبادئ الإسعافات الأولية وفقا لطبيعة الموقع',
    'تعريف أفراد الأمن بمهام الموقع والتعليمات والإجراءات الأمنية والتنظيمية المعتمدة قبل المباشرة.',
    'تنظيم ومراقبة حركة الدخول والخروج والتعامل مع الموظفين والزوار والمراجعين وفقا لتعليمات وإجراءات المنشأة.',
    'الالتزام بالمظهر المهني وحسن التعامل والانضباط أثناء تأدية المهام الأمنية.'
  ];
  const OF_DUTIES_DEF=[
    'توفير البديل عند الغياب بما يضمن استمرارية التغطية الأمنية وعدم تأثر الخدمة بالموقع',
    'توفير الزي الرسمي والتجهيزات الأساسية اللازمة لأفراد الأمن وفقا لطبيعة العمل.',
    'الإشراف والمتابعة الميدانية المستمرة والتأكد من التزام أفراد الأمن بالمهام والتعليمات الأمنية والتنظيمية المعتمدة للموقع.',
    'متابعة الحالات والملاحظات الأمنية والتشغيلية والتنسيق مع ممثل المنشأة لمعالجتها وفق الإجراءات المتبعة.',
    'أي زيادة في ساعات العمل أو تغيير في طبيعة الخدمة أو إضافة متطلبات أو تجهيزات خاصة بالموقع يتم احتسابها بشكل مستقل وفقا لما يتم الاتفاق عليه.',
    'مدة صلاحية هذا العرض {validity} يوم من تاريخ إصداره، وتتم مباشرة الخدمة بعد اعتماد العرض واستكمال إجراءات التعاقد والتجهيز وتحديد تاريخ المباشرة.'
  ];
  const OF_ROWS_DEF=[
    {ar:'حارس أمن',en:'Security Guard',count:'1',hours:'8',price:'3600'},
    {ar:'مشرف أمن',en:'Security Supervisor',count:'1',hours:'8',price:'4000'},
    {ar:'دوريات أمنية',en:'Patrol Vehicle',count:'1',hours:'24',price:'4000'}
  ];
  const OF_DEF={
    of_client:'شركة السعودية للخدمات الأرضية (SGS)', of_date:'', of_number:'',
    of_company:'شركة فخر الجزيرة الذهبية للحراسات الأمنية', of_unified:'7028377153', of_license:'2611000042', of_licclass:'الأولى',
    of_vat:'15', of_validity:'30', of_phone:'0537030099', of_email:'info@fakar-security.com.sa',
    of_dept:'إدارة المبيعات والتسويق', of_slogan:'أمن موثوق... وحماية مستمرة',
    of_note:'الأسعار الموضحة أعلاه للفرد الواحد شهرياً.', of_digits:'ar',
    of_methods:OF_METHODS_DEF.join('\n'), of_duties:OF_DUTIES_DEF.join('\n')
  };
  const OF_TEXT_IDS=Object.keys(OF_DEF);
  function ofRowsEditor(rows){
    const box=document.getElementById('of_rows'); if(!box) return;
    const a=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
    box.innerHTML=rows.map((r,i)=>`<div class="of-row-ed" data-i="${i}">
      <div class="field"><label>البيان (عربي)</label><input type="text" data-k="ar" value="${a(r.ar)}"></div>
      <div class="field"><label>English</label><input type="text" dir="ltr" data-k="en" value="${a(r.en)}"></div>
      <div class="field"><label>العدد</label><input type="number" min="0" data-k="count" value="${a(r.count)}"></div>
      <div class="field"><label>ساعات العمل</label><input type="text" data-k="hours" value="${a(r.hours)}"></div>
      <div class="field"><label>التكلفة شهرياً للفرد</label><input type="number" min="0" step="0.01" data-k="price" value="${a(r.price)}"></div>
      <button type="button" class="small-btn of-del" data-del="${i}">🗑 حذف البند</button>
    </div>`).join('');
  }
  function ofRowsRead(){
    return [...document.querySelectorAll('#of_rows .of-row-ed')].map(r=>{
      const f=k=>r.querySelector('[data-k="'+k+'"]')?.value||'';
      return {ar:f('ar'),en:f('en'),count:f('count'),hours:f('hours'),price:f('price')};
    });
  }
  function ofState(){
    const g=id=>{ const el=document.getElementById(id); return el?el.value:(OF_DEF[id]||''); };
    return {
      client:g('of_client'), date:g('of_date'), number:g('of_number'), company:g('of_company'),
      unified:g('of_unified'), license:g('of_license'), licClass:g('of_licclass'), vat:g('of_vat'),
      validity:g('of_validity'), phone:g('of_phone'), email:g('of_email'), dept:g('of_dept'),
      slogan:g('of_slogan'), note:g('of_note'), digits:g('of_digits'),
      stamp:document.getElementById('of_stamp')?document.getElementById('of_stamp').checked:true,
      methods:g('of_methods'), duties:g('of_duties'), rows:ofRowsRead()
    };
  }
  function ofSave(){
    try{
      const S=ofState(), keep={};
      OF_TEXT_IDS.forEach(id=>{ if(id!=='of_date'&&id!=='of_number') keep[id]=(document.getElementById(id)||{}).value; });
      localStorage.setItem(OF_LS,JSON.stringify({f:keep,rows:S.rows,stamp:S.stamp}));
    }catch(err){}
  }
  function ofApply(saved){
    const f=Object.assign({},OF_DEF,(saved&&saved.f)||{});
    OF_TEXT_IDS.forEach(id=>{ const el=document.getElementById(id); if(el) el.value=f[id]==null?'':f[id]; });
    const st=document.getElementById('of_stamp'); if(st) st.checked=saved&&saved.stamp===false?false:true;
    ofRowsEditor(saved&&Array.isArray(saved.rows)&&saved.rows.length?saved.rows:OF_ROWS_DEF.map(r=>Object.assign({},r)));
  }
  function ofInit(){
    if(!document.getElementById('docOfferFields')) return;
    let saved=null; try{ saved=JSON.parse(localStorage.getItem(OF_LS)||'null'); }catch(err){ saved=null; }
    ofApply(saved);
    const df=document.getElementById('of_date'); if(df&&!df.value) df.value=todayISO();
    const box=document.getElementById('docOfferFields');
    const upd=()=>{ ofSave(); renderDocSheet(); };
    box.addEventListener('input',upd);
    box.addEventListener('change',upd);
    box.addEventListener('click',ev=>{
      const del=ev.target.closest('[data-del]');
      if(del){ const rows=ofRowsRead(); rows.splice(Number(del.dataset.del),1); ofRowsEditor(rows); upd(); return; }
      if(ev.target.closest('#of_addrow')){ const rows=ofRowsRead(); rows.push({ar:'',en:'',count:'1',hours:'8',price:''}); ofRowsEditor(rows); upd(); return; }
      if(ev.target.closest('#of_reset')){ if(!confirm('استرجاع كل بيانات العرض للقيم الافتراضية؟')) return; try{ localStorage.removeItem(OF_LS); }catch(err){} ofApply(null); const d=document.getElementById('of_date'); if(d) d.value=todayISO(); const n=document.getElementById('of_number'); if(n) n.value=''; renderDocSheet(); }
    });
  }
  /* بناء ورقة العرض: S = قيم الحقول (دالة نقية لا تقرأ الصفحة، فيسهل اختبارها) */
  function docOfferBuild(S){
    const ar=S.digits!=='en';
    const D=s=>ar?String(s).replace(/[0-9]/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]):String(s);
    const esc=escapeHtml;
    const N=n=>D(String(Math.round((Number(n)||0)*100)/100));
    const money=n=>(Number(n)||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
    const iso=/^\d{4}-\d{2}-\d{2}$/.test(S.date||'')?S.date:todayISO();
    const y=iso.slice(0,4), m=iso.slice(5,7), d=iso.slice(8,10);
    const dateTxt=D(y+'/'+m+'/'+d);
    const num=String(S.number||'').trim()||('MAK-'+y.slice(2)+'-'+m+'-'+d);
    const vatN=parseFloat(S.vat); const vr=Number.isFinite(vatN)&&vatN>=0?vatN:15;
    const hoursTxt=h=>{ const t=String(h==null?'':h).trim(); if(/^\d+(\.\d+)?$/.test(t)){ const n=Number(t); return D(t)+' '+(n>=3&&n<=10?'ساعات':'ساعة'); } return esc(D(t)); };
    const ltr=s=>'<span dir="ltr" style="unicode-bidi:isolate">'+esc(s)+'</span>';
    const co=esc(S.company||'');
    const rows=(S.rows||[]).filter(r=>String(r.ar||'').trim()||String(r.en||'').trim()||Number(r.price));
    const rowsHtml=rows.map((r,i)=>{
      const p=Number(r.price)||0, tax=Math.round(p*vr)/100, tot=Math.round((p+tax)*100)/100;
      const name=[String(r.ar||'').trim(),String(r.en||'').trim()].filter(Boolean).map(esc).join(' – ');
      const cnt=String(r.count==null?'':r.count).trim()===''?'':N(r.count);
      return `<tr><td>${D(i+1)}</td><td>${name}</td><td>${cnt}</td><td><b>${hoursTxt(r.hours)}</b></td><td>${money(p)}</td><td>${money(tax)}</td><td>${money(tot)}</td></tr>`;
    }).join('');
    // صفوف الإجمالي الشهري: (تكلفة الفرد × العدد) لكل البنود، والعدد الفارغ يُحسب ١
    const sub=Math.round(rows.reduce((t,r)=>t+(Number(r.price)||0)*(String(r.count==null?'':r.count).trim()===''?1:(Number(r.count)||0)),0)*100)/100;
    const subVat=Math.round(sub*vr)/100;
    const totRow=(label,v)=>`<tr class="of-total"><td colspan="6"><b>${label}</b></td><td><b>${money(v)}</b></td></tr>`;
    const totalsHtml=rows.length?totRow('الإجمالي الشهري قبل الضريبة',sub)+totRow('ضريبة القيمة المضافة ('+D(vr)+'%)',subVat)+totRow('الإجمالي الشهري شامل الضريبة',sub+subVat):'';
    const lines=s=>String(s||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    const li=(i,t)=>`<div class="of-li"><span class="of-n">${D(i)}.</span><span class="of-t">${t}</span></div>`;
    const methods=lines(S.methods).map((t,i)=>li(i+1,esc(t))).join('');
    const duties=lines(S.duties).map((t,i)=>li(i+1,esc(t).replace(/\{validity\}/g,D(String(S.validity||'30'))))).join('');
    return `<div class="fj-doc-page offer-page"><div class="fj-doc-content">
      <div class="of-meta"><div>التاريخ: ${dateTxt}</div><div>رقم العرض: ${ltr(num)}</div></div>
      <div class="of-to"><b>السادة/ ${esc(S.client||'')}</b><b>الموقرين</b></div>
      <p>السلام عليكم ورحمة الله وبركاته، تحية طيبة وبعد:</p>
      <p class="of-intro"><b>يسر ${co}، الرقم الوطني الموحد (${esc(S.unified||'')})، والمرخصة بمزاولة نشاط الحراسات الأمنية بموجب الترخيص رقم (${esc(S.license||'')}) من الفئة ${esc(S.licClass||'')}،</b> أن تتقدم لكم بعرضها لتقديم خدمات الحراسات الأمنية، واضعين خبراتنا وإمكانياتنا التشغيلية في خدمتكم، وحرصا منا على تقديم خدمات أمنية بمستوى عال من الكفاءة والانضباط، بما يتناسب مع طبيعة المنشأة ومتطلباتها الأمنية والتنظيمية.</p>
      <p class="of-intro">وتقوم منهجية الشركة في تقديم خدماتها على اختيار وتأهيل أفراد الأمن ورفع مستوى الجاهزية والانضباط، مع الإشراف والمتابعة المستمرة لضمان جودة الأداء واستمرارية الخدمة، وذلك من خلال:</p>
      <div class="of-list">${methods}</div>
      <div class="of-h">العرض المالي</div>
      <table class="of-table"><thead><tr><th style="width:5%">م</th><th style="width:27%">البيان</th><th style="width:7%">عدد</th><th style="width:13%">ساعات العمل</th><th style="width:14%">تكلفة الفرد شهريا</th><th style="width:9%">ضريبة</th><th style="width:25%">اجمالي تكلفة فرد شهري شامل الضريبة</th></tr></thead><tbody>${rowsHtml}${totalsHtml}</tbody></table>
      ${String(S.note||'').trim()?`<p class="of-note">${esc(S.note)}</p>`:''}
      <div class="of-h">التزاماتنا تجاه العميل</div>
      <div class="of-list">${duties}</div>
      <div class="of-h of-h2">ختاما</div>
      <p class="of-close">نتطلع في <b>${co}</b> إلى التعاون معكم وتقديم خدمات الحراسات الأمنية بمستوى مهني يواكب متطلبات منشأتكم، ويسعدنا التنسيق معكم لاستكمال إجراءات التعاقد والتجهيز والمباشرة وفقا للمتطلبات الأمنية والتنظيمية المعتمدة للموقع،</p>
      <p class="of-close"><b>وللتواصل والتنسيق: الجوال: (${ltr(S.phone||'')}) البريد الإلكتروني:(${ltr(S.email||'')})</b></p>
      <p class="of-close"><b>وتفضلوا بقبول خالص التحية والتقدير.</b></p>
      <div class="of-foot">
        <div class="of-foot-co"><b class="of-co">${co}</b><b class="of-slogan">${esc(S.slogan||'')}</b></div>
        <div class="of-foot-dept"><b>${esc(S.dept||'')}</b></div>
        ${S.stamp?'<img class="of-sig" src="assets/offer-signature.png" alt=""><img class="of-stamp" src="assets/offer-stamp.png" alt="">':''}
      </div>
    </div></div>`;
  }
  /* ===== المخالصة: الحساب بنفس قواعد «الآلة الحاسبة» (حاسبة الإجازات + مكافأة نهاية الخدمة) + حفظ ===== */
  const docSettle={};   // مسودة المدخلات لكل موظف: {date, leave, leaveDays, eosb, other, adv}
  let docSettleOpenId=null, docSettleFrozen=null;   // المخالصة المحفوظة المفتوحة + أرقامها المثبّتة
  function docSettleStatusDate(e){
    const per=empStatusPeriods(e), pick=k=>per.filter(p=>p.k===k&&p.from).map(p=>p.from).sort()[0]||'';
    return pick('settle')||pick('resign')||pick('stop')||'';
  }
  function docSettleSetFields(S){
    const set=(i,v)=>{ const el=document.getElementById(i); if(el) el.value=v; };
    set('ds_date',S.date||''); set('ds_leave',S.leave===false?'no':'yes'); set('ds_eosb',S.eosb===false?'no':'yes');
    set('ds_leavedays',String(S.leaveDays||21)); set('ds_other',S.other||''); set('ds_adv',S.adv||'');
  }
  function docSettleLoad(){
    const id=document.getElementById('doc_emp')?.value||'', e=employees.find(x=>x.id===id)||{};
    const draft=docSettle[id], saved=settlements.find(x=>x.empId===id);
    if(!draft && saved){   // موظف له مخالصة محفوظة: تُفتح تلقائياً
      docSettleSetFields(saved.S||{}); docSettleOpenId=saved.id; docSettleFrozen=saved.C?{...saved.C,empId:id}:null; return;
    }
    docSettleSetFields(draft||{date:docSettleStatusDate(e), leaveDays:Number(document.getElementById('pa_leave_days')?.value)||21});
  }
  function docSettleRead(e){
    const g=i=>document.getElementById(i)?.value||'';
    const S={date:g('ds_date'), leave:g('ds_leave')!=='no', leaveDays:Number(g('ds_leavedays'))||21, eosb:g('ds_eosb')!=='no', other:Number(g('ds_other'))||0, adv:Number(g('ds_adv'))||0};
    if(e&&e.id) docSettle[e.id]=S;
    return S;
  }
  function docSettleCalc(e,S){
    if(docSettleFrozen && e && docSettleFrozen.empId===e.id) return docSettleFrozen;   // مخالصة محفوظة: أرقامها ثابتة حتى «إعادة احتساب»
    const out={empId:e&&e.id,startISO:'',endISO:'',days:0,months:0,years:0,wage:0,unpaidMonths:[],unpaid:0,leaveDays:0,leaveAmt:0,eosbAmt:0,eligible:false,other:S.other,adv:S.adv,total:0,net:0};
    if(!e||!e.id) return out;
    const startISO=(attStartDateFor(e.id)||String(e.startdate||'').slice(0,10)), endISO=S.date||docSettleStatusDate(e);
    out.startISO=startISO; out.endISO=endISO;
    if(!startISO||!endISO||endISO<startISO) return out;
    out.days=Math.round((new Date(endISO+'T00:00:00')-new Date(startISO+'T00:00:00'))/86400000)+1;
    out.months=out.days/30; out.years=out.months/12;   // نفس الآلة الحاسبة: الشهر = 30 يوم
    out.eligible=out.months>=12;
    // الأجر الأخير = أساسي + سكن + مواصلات + بدلات أخرى (الراتب الساري عند تاريخ المخالصة)
    const sh=empSalaryAt(e,endISO);
    out.wage=sh?empSalaryTotal(sh):r2((Number(e.basicsalary)||0)+(Number(e.housing)||0)+(Number(e.transport)||0)+(Number(e.otherallow)||0));
    // 1) الرواتب المستحقة: كل شهر من المباشرة إلى المخالصة لم يُرحَّل في كشف البنك
    let y=Number(startISO.slice(0,4)), m=Number(startISO.slice(5,7)), guard=0;
    const lastYm=endISO.slice(0,7);
    while(`${y}-${String(m).padStart(2,'0')}`<=lastYm && guard++<240){
      const ym=`${y}-${String(m).padStart(2,'0')}`;
      if(!payIsPosted(ym,e.id)){
        let st=null; try{ st=payrollStatementForCols(e,monthCols(ym)); }catch(err){ st=null; }
        if(st && !st.notStarted){ out.unpaidMonths.push({ym,net:r2(st.net)}); out.unpaid=r2(out.unpaid+st.net); }
      }
      m++; if(m>12){m=1;y++;}
    }
    // 2) بدل الإجازة: نفس حاسبة الإجازات — (الأشهر/12 × أيام الإجازة السنوية) × (الأجر/30)، ولا يستحق قبل 12 شهر
    out.leaveDays=r2(hrLeaveAccrued(out.months,S.leaveDays));
    out.leaveAmt=S.leave?r2(out.wage/30*hrLeaveAccrued(out.months,S.leaveDays)):0;
    // 3) مكافأة نهاية الخدمة: نفس حاسبة نهاية الخدمة — calcEOS (نصف شهر لأول 5 سنوات ثم شهر كامل) ولا تستحق قبل 12 شهر
    out.eosbAmt=(S.eosb&&out.eligible)?r2(calcEOS(out.wage,out.years)):0;
    out.total=r2(out.unpaid+out.leaveAmt+out.eosbAmt+out.other);
    out.net=r2(out.total-out.adv);
    return out;
  }
  function docSettleInfo(e,C,S){
    const box=document.getElementById('docSettleInfo'); if(!box) return;
    if(!e||!e.id){ box.innerHTML='اختر الموظف أولاً'; return; }
    if(!C.startISO){ box.innerHTML='<span style="color:#c0392b">لا يوجد تاريخ مباشرة لهذا الموظف</span>'; return; }
    if(!C.endISO){ box.innerHTML='<span style="color:#c0392b">حدّد تاريخ المخالصة (أو أضف حالة «مخالصة» في ملف الموظف)</span>'; return; }
    const mm=C.unpaidMonths.length?C.unpaidMonths.map(m=>`${escapeHtml(monthLabel(m.ym))}: ${docNum(m.net)}`).join('<br>'):'لا توجد رواتب غير مرحّلة';
    const saved=docSettleFrozen&&docSettleFrozen.empId===e.id;
    box.innerHTML=`${saved?'<b style="color:#1e7e34">● مخالصة محفوظة — الأرقام مثبّتة</b><br>':''}مدة الخدمة: <b>${C.days}</b> يوم (${docNum(C.months)} شهر)${C.eligible?'':' — <span style="color:#c0392b">أقل من 12 شهر: لا إجازة ولا مكافأة</span>'}<br>الأجر الأخير: <b>${docNum(C.wage)}</b><br><u>رواتب غير مرحّلة:</u><br>${mm}`;
  }
  function docSettleListRender(){
    const box=document.getElementById('docSettleSaved'); if(!box) return;
    const list=(settlements||[]).slice().sort((a,b)=>String(b.savedAt||'').localeCompare(String(a.savedAt||'')));
    box.innerHTML=list.length?list.map(r=>`<div class="ds-saved-row${r.id===docSettleOpenId?' active':''}" style="display:flex;gap:6px;align-items:center;justify-content:space-between;padding:4px 0;border-bottom:1px solid #8883"><span>${escapeHtml(r.empName||'')}<br><small>${r.endISO?fmtDMY(r.endISO):''} — ${docNum(r.C&&r.C.net)} ريال</small></span><span><button type="button" class="small-btn" data-ds-open="${r.id}">فتح</button> <button type="button" class="small-btn danger" data-ds-del="${r.id}">حذف</button></span></div>`).join(''):'<small>لا توجد مخالصات محفوظة</small>';
  }
  /* ===== ربط المخالصة بتقرير الموظفين: المخالصة المحفوظة تضع حالة «مخالصة» في ملف الموظف تلقائياً، ومن ملفه يوجد زر يفتح ورقتها ===== */
  function settleSyncStatus(empId,endISO){
    const t=employees.find(x=>String(x.id)===String(empId)); if(!t||!endISO) return false;
    const all=empStatusPeriods(t), cur=all.filter(p=>p.k==='settle');
    if(cur.length===1 && cur[0].from===endISO) return false;
    t.statusPeriods=[...all.filter(p=>p.k!=='settle'),{k:'settle',from:endISO,to:''}]; t.statuses=[];
    return true;
  }
  function settleRefreshAfterStatus(){
    try{ renderProjectCapacity(); renderProjects(); }catch(_){}
    try{ renderAttendance(); }catch(_){} try{ renderReports(); }catch(_){} try{ renderEmployeeReports(); }catch(_){} try{ renderAllEmployees(); }catch(_){}
  }
  function openSettlementSheetFor(empId){
    document.getElementById('employeeProfileModal')?.remove(); document.body.classList.remove('employee-profile-open');
    expandParentGroup('documents'); switchView('documents');
    setTimeout(()=>{
      currentDocType='settlement';
      document.querySelectorAll('.doc-type-btn').forEach(b=>b.classList.toggle('active',b.dataset.doc==='settlement'));
      const sel=document.getElementById('doc_emp'); if(sel) sel.value=empId;
      docSettleOpenId=null; docSettleFrozen=null; docSettleLoad(); renderDocSheet();
      document.getElementById('docSheet')?.scrollIntoView({behavior:'smooth',block:'start'});
    },80);
  }
  function docSettleSave(){
    if(!payCanFreeze()){ showToast('حفظ المخالصة يحتاج صلاحية المالية'); return; }
    const id=document.getElementById('doc_emp')?.value||'', e=employees.find(x=>x.id===id);
    if(!e){ showToast('اختر الموظف أولاً'); return; }
    const S=docSettleRead(e), C=JSON.parse(JSON.stringify(docSettleCalc(e,S)));
    if(!C.startISO||!C.endISO||C.endISO<C.startISO){ showToast('حدّد تاريخ مخالصة صحيح بعد تاريخ المباشرة'); return; }
    const data={empId:e.id,empName:e.fullname||'',empCode:e.empcode||'',project:e.project||'',endISO:C.endISO,savedAt:new Date().toISOString(),S,C};
    let rec=docSettleOpenId?settlements.find(x=>x.id===docSettleOpenId&&x.empId===e.id):null;
    if(rec) Object.assign(rec,data); else { rec={id:'st'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),...data}; settlements.unshift(rec); }
    docSettleOpenId=rec.id; docSettleFrozen={...C,empId:e.id};
    const statusChanged=settleSyncStatus(e.id,C.endISO);   // يعلّم الموظف بحالة «مخالصة» في تقرير الموظفين (يتوقف الحضور والمسير من اليوم التالي لآخر يوم عمل)
    persistCloud(statusChanged?'تم حفظ المخالصة وتسجيل حالة «مخالصة» في ملف الموظف (تقرير الموظفين)':'تم حفظ المخالصة');
    if(statusChanged) settleRefreshAfterStatus();
    renderDocSheet();
  }
  function docSettleOpen(id){
    const r=settlements.find(x=>x.id===id); if(!r) return;
    const sel=document.getElementById('doc_emp'); if(sel) sel.value=r.empId;
    docSettleSetFields(r.S||{}); docSettle[r.empId]=r.S; docSettleOpenId=r.id; docSettleFrozen=r.C?{...r.C,empId:r.empId}:null;
    renderDocSheet();
  }
  function docSettleDelete(id){
    const r=settlements.find(x=>x.id===id); if(!r) return;
    if(!confirm('حذف مخالصة '+(r.empName||'')+'؟\nسيُزال أيضاً علامة «مخالصة» من ملف الموظف إن كانت بنفس التاريخ.')) return;
    settlements=settlements.filter(x=>x.id!==id);
    { const t=employees.find(x=>String(x.id)===String(r.empId)); const d=String(r.endISO||'').slice(0,10); if(t){ const all=empStatusPeriods(t); if(all.some(p=>p.k==='settle'&&p.from===d)){ t.statusPeriods=all.filter(p=>!(p.k==='settle'&&p.from===d)); t.statuses=[]; settleRefreshAfterStatus(); } } }
    if(docSettleOpenId===id){ docSettleOpenId=null; docSettleFrozen=null; }
    persistCloud('تم حذف المخالصة'); renderDocSheet();
  }
  ['ds_date','ds_leave','ds_leavedays','ds_eosb','ds_other','ds_adv'].forEach(id=>{ const el=document.getElementById(id); if(el){ const h=()=>{ docSettleFrozen=null; renderDocSheet(); }; el.addEventListener('input',h); el.addEventListener('change',h); } });
  document.getElementById('ds_save')?.addEventListener('click',docSettleSave);
  document.getElementById('ds_recalc')?.addEventListener('click',()=>{ docSettleFrozen=null; renderDocSheet(); });
  document.getElementById('docSettleSaved')?.addEventListener('click',ev=>{ const b=ev.target.closest('button'); if(!b) return; if(b.dataset.dsOpen) docSettleOpen(b.dataset.dsOpen); else if(b.dataset.dsDel) docSettleDelete(b.dataset.dsDel); });
  function renderDocSheet(){
    const empId = document.getElementById('doc_emp').value;
    const e = employees.find(x=>x.id===empId) || {};
    const co = docCompany();
    const sheet = document.getElementById('docSheet');
    const offerBox=document.getElementById('docOfferFields'); if(offerBox) offerBox.style.display=currentDocType==='offers'?'':'none'; const setBox=document.getElementById('docSettleFields'); if(setBox) setBox.style.display=currentDocType==='settlement'?'':'none'; const kfBox=document.getElementById('docKafalaFields'); if(kfBox) kfBox.style.display=currentDocType==='kafala'?'':'none';
    const T=currentDocType;
    let html='';
    if(T==='iban'){
      html=docPage('مذكرة تفويض آيبان بنكي',`
        <p>السادة / ${blank(co)} المحترمين</p>
        <p>السلام عليكم ورحمة الله وبركاته،</p>
        <p>أفوّضكم أنا الموظف الموضحة بياناتي أدناه بإيداع جميع مستحقاتي المالية (الرواتب والبدلات والمستحقات الأخرى) في الحساب البنكي المبيّن في هذه المذكرة، وأقر بأن بيانات الحساب صحيحة ومسؤوليتها عليّ، وأن الشركة غير مسؤولة عن أي تأخير أو خطأ ناتج عن عدم صحة بيانات الآيبان.</p>
        ${docEmpTable(e)}
        <table class="doc-mini-table"><tbody>
          <tr><th>اسم صاحب الحساب</th><td colspan="3" style="font-weight:700">${blank(e.bankAccountType==='تفويض بنكي' ? (e.delegate_name||'') : (e.fullname||''))}</td></tr>
          <tr><th>اسم البنك</th><td>${blank(e.bankname)}</td><th>رقم الحساب</th><td>${blank(e.accountno)}</td></tr>
          <tr><th>رقم الآيبان (IBAN)</th><td colspan="3" dir="ltr" style="text-align:center;font-weight:700;letter-spacing:1px">${e.iban?escapeHtml(e.iban):'<span class="blank">SA..............................</span>'}</td></tr>
        </tbody></table>
        <p><b>المرفقات:</b> صورة شهادة الآيبان من البنك — صورة الهوية الوطنية / الإقامة.</p>
        <p>وهذا إقرار مني بذلك،،،</p>
        ${docSign(['اسم الموظف: '+escapeHtml(e.fullname||'.................'),'التوقيع','البصمة'])}
        ${docSign(['الموارد البشرية','الحسابات'])}`);
    }else if(T==='fileundertaking'){
      html=docPage('إقرار وتعهد بإكمال ملف التوظيف',`
        <p>أقر وأتعهد أنا الموظف: ${blank(e.fullname)}، هوية رقم: ${blank(e.idnum)}، المسمى الوظيفي: ${blank(e.jobtitle)}، الموقع: ${blank(e.project||e.dept)}،</p>
        <p>بإكمال متطلبات ملف التوظيف الخاص بي خلال أسبوع من تاريخ توقيعي على هذا الإقرار، وفي حال عدم تجاوبي يحق للشركة إيقافي عن العمل وإنهاء خدماتي.</p>
        <p><b>المستندات المطلوبة:</b></p>
        <ol>
          <li>صورة الهوية الوطنية مع إحضار الأصل للمطابقة.</li>
          <li>صورتان شمسيتان 4×6.</li>
          <li>صورة من إثبات السكن (العنوان الوطني).</li>
          <li>شهادة خلو سوابق من أبشر.</li>
          <li>شهادة الآيبان البنكي.</li>
          <li>تعبئة الكفالة الحضورية من الكفيل مع صورة من هوية الكفيل.</li>
        </ol>
        ${docSign(['اسم الموظف: '+escapeHtml(e.fullname||'.................'),'التوقيع','البصمة'])}`);
    }else if(T==='kafala'){
      const g=id=>(document.getElementById(id)?.value||'').trim();
      const dt=id=>{ const v=g(id); return v?fmtDMY(v):''; };
      const c=v=>`<td>${v?escapeHtml(v):'&nbsp;'}</td>`;
      const hd=(...t)=>`<tr>${t.map(x=>`<th>${x}</th>`).join('')}</tr>`;
      const kfCo=settings.company||'شركة فخر الجزيرة الذهبية للحراسات الأمنية';
      html=docPage('كفالة حضورية وغرم',`
        <p style="font-weight:700;margin:2px 0 4px">أتعهـــد أنـــــا :</p>
        <table class="doc-mini-table doc-grid-table kf-table"><tbody>
          ${hd('الاســـــــم','الجنــسيـــة','هويــــة رقــــم')}<tr>${c(g('kg_name'))}${c(g('kg_nat'))}${c(g('kg_idno'))}</tr>
          ${hd('صــــادرة مــــــن','بتــــاريــــــخ','تاريـــــخ انتـهــائــهـــــــا')}<tr>${c(g('kg_idplace'))}${c(dt('kg_issue'))}${c(dt('kg_expiry'))}</tr>
          ${hd('المدينــــة','الشـــــــارع','الحــــــــي')}<tr>${c(g('kg_city'))}${c(g('kg_street'))}${c(g('kg_district'))}</tr>
          ${hd('رقم الهاتف','رقم الجوال','عنوان العمل')}<tr>${c(g('kg_phone'))}${c(g('kg_mobile'))}${c(g('kg_workaddr'))}</tr>
          ${hd('هاتف العمل','رقم جوال العمل','أخرى')}<tr>${c(g('kg_workphone'))}${c(g('kg_workmobile'))}${c(g('kg_other'))}</tr>
        </tbody></table>
        <table class="doc-mini-table doc-grid-table kf-table"><tbody>
          <tr><th style="width:22%">بكفالة السيد :</th>${c(g('kf_name'))}<th style="width:16%">الجنسية :</th>${c(g('kf_nat'))}</tr>
        </tbody></table>
        <table class="doc-mini-table doc-grid-table kf-table"><tbody>
          <tr><th style="width:30%">رقم بطاقة الأحوال</th>${c(g('kf_idno'))}</tr>
          <tr><th>مصدرها</th>${c(g('kf_idplace'))}</tr>
          <tr><th>تاريخ الإصدار</th>${c(dt('kf_issue'))}</tr>
          <tr><th>تاريخ الانتهاء</th>${c(dt('kf_expiry'))}</tr>
          <tr><th>وعنوانه هو (مدينة / الحي / شارع)</th>${c(g('kf_addr'))}</tr>
        </tbody></table>
        <p style="font-weight:700;line-height:1.9">والذي يرغب العمل ${escapeHtml(kfCo)} بأنه في حال تركه للعمل دون تسليم العهد المسلمة له أو تصفية الحقوق أو تسبب في أي التزامات أو أتلاف ممتلكات خاصة بالشركة أو بعملائها فسوف أحضره فورا في مدة أقصاها أسبوعين من تاريخ إبلاغي بذلك وفي حال عدم تمكني من إحضاره أقر بموافقتي علي تحمل جميع المبالغ المترتبة عليه وكذلك العهد والتزم وأتحمل أي اجراء قانوني يصدر بحقه من الجهات الرسمية .</p>
        ${docSign(['اسم الكفيل'+(g('kg_name')?'<br><b>'+escapeHtml(g('kg_name'))+'</b>':''),'التوقيع والبصمة','التاريخ'])}
        <p style="text-align:center;font-weight:800;text-decoration:underline;margin-top:14px">ملاحظة : يجب ارفاق صورة من بطاقة أحوال الكفيل</p>`,{noDate:true});
    }else if(T==='salarytransfer'){
      html=docPage('إقرار تحويل راتب',`
        <p>السادة: ${blank(co)} المحترمين</p>
        <p>السلام عليكم ورحمة الله وبركاته،</p>
        <p>أنا الموظف: ${blank(e.fullname)}، رقم الهوية: ${blank(e.idnum)}، الرقم الوظيفي: ${blank(e.empcode)}.</p>
        <p>نظراً لعدم إمكانية تحويل راتبي الشهري إلى حسابي الخاص، أرجو منكم إيداع راتبي في حساب السيد:</p>
        <table class="doc-mini-table"><tbody>
          <tr><th>الاسم</th><td>${blank(e.holder_name)}</td><th>رقم الهوية الوطنية</th><td>${blank('')}</td></tr>
          <tr><th>صلة القرابة</th><td>${blank('')}</td><th>اسم البنك</th><td>${blank('')}</td></tr>
          <tr><th>رقم الآيبان</th><td colspan="3" dir="ltr">${blank('')}</td></tr>
        </tbody></table>
        <p>مع تأكيدي بموافقة صاحب الحساب وعدم ممانعته على إيداع راتبي في حسابه، وأتحمّل كافة التبعات القانونية بالكامل في حال عدم صحة ذلك، وبهذا أُخلي مسؤولية ${blank(co)} من أي مساءلة بهذا الخصوص.</p>
        <p><b>المرفقات:</b> صورة من الحساب البنكي المراد التحويل إليه — صورة من هوية صاحب الحساب.</p>
        ${docSign(['اسم الموظف: '+escapeHtml(e.fullname||'.................'),'التوقيع','البصمة'])}
        ${docSign(['اعتماد مشرف الموقع','مدير العمليات'])}`);
    }else if(T==='offers'){
      html=docOfferBuild(ofState());
    }else if(T==='medical'){
      html=docPage('استمارة كشف طبي',`
        ${docEmpTable(e)}
        <table class="doc-mini-table"><tbody>
          <tr><th>ضغط الدم</th><td>&nbsp;</td><th>السكر</th><td>&nbsp;</td></tr>
          <tr><th>النظر</th><td>&nbsp;</td><th>السمع</th><td>&nbsp;</td></tr>
          <tr><th>الطول / الوزن</th><td>&nbsp;</td><th>أمراض مزمنة</th><td>&nbsp;</td></tr>
          <tr><th>ملاحظات الطبيب</th><td colspan="3">&nbsp;<br>&nbsp;</td></tr>
        </tbody></table>
        <p><b>نتيجة الكشف الطبي:</b></p>
        <p>وبناءً على نتائج الكشف والفحوصات الطبية الموضحة أعلاه، فقد تبيّن أن المذكور:</p>
        <p>☐ لائق طبياً للعمل &nbsp;&nbsp;&nbsp; ☐ لائق طبياً للعمل مع ملاحظات &nbsp;&nbsp;&nbsp; ☐ غير لائق طبياً للعمل</p>
        <p>هذا للاطلاع والإحاطة.. وتقبلوا خالص التحية وفائق التقدير.</p>
        ${docSign(['اسم الدكتور','التوقيع','الختم'])}`);
    }else if(T==='absences'){
      const acts=(penalties||[]).filter(x=>String(x.empId||'')===String(e.id)).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))).slice(0,6);
      const pre=acts.map(x=>[x.date?fmtDMY(String(x.date).slice(0,10)):'',x.type||'',x.days!=null?String(x.days):'',x.amount!=null&&x.amount!==''?String(x.amount):'',x.notes||'']);
      html=docPage('محضر غياب وخصم',`
        ${docEmpTable(e)}
        <table class="doc-mini-table doc-grid-table"><thead><tr><th style="width:7%">م</th><th>التاريخ</th><th>نوع المخالفة</th><th>الأيام</th><th>مبلغ الخصم</th><th>ملاحظات</th></tr></thead><tbody>${docEmptyRows(6,6,pre)}
        <tr><th colspan="3">الإجمالي</th><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td></tr></tbody></table>
        <p>تقرر الخصم من مستحقات الموظف المذكور وفق لائحة الجزاءات والخصومات المعتمدة، وذلك بعد ثبوت المخالفة الموضحة أعلاه.</p>
        <p>إقرار الموظف: اطلعت على المحضر أعلاه وأقر بصحة ما ورد فيه ☐ &nbsp; أعترض على ما ورد فيه ☐ &nbsp; السبب: ..............................................</p>
        ${docSign(['الموظف','المشرف المباشر','الموارد البشرية','المدير العام'])}`);
    }else if(T==='coverage'){
      const cov=(coverage||[]).filter(x=>e.id && (String(x.guardId||'')===String(e.id)||String(x.absentId||'')===String(e.id))).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))).slice(0,6);
      const pre=cov.map(x=>[x.date?fmtDMY(String(x.date).slice(0,10)):'',covAbsentText(x),x.guardName||'',x.location||x.project||'',x.notes||'']);
      html=docPage('محضر تغطية',`
        <p>الموقع / المشروع: ${blank(e.project||e.region)}</p>
        <p>تمت التغطيات الموضحة أدناه لسد غياب الحراس في الموقع المذكور وفق التفاصيل التالية:</p>
        <table class="doc-mini-table doc-grid-table"><thead><tr><th style="width:7%">م</th><th>التاريخ</th><th>اسم الغائب</th><th>اسم المغطّي</th><th>الموقع</th><th>ملاحظات</th></tr></thead><tbody>${docEmptyRows(8,6,pre)}</tbody></table>
        <p>أقر أنا الموقع أدناه بصحة التغطيات المذكورة أعلاه.</p>
        ${docSign(['المغطّي','مشرف الموقع','الموارد البشرية','المدير العام'])}`);
    }else if(T==='gosi'){
      html=docPage('إقرار بعدم التسجيل في التأمينات الاجتماعية',`
        <p>السادة / ${blank(co)} المحترمين</p>
        <p>السلام عليكم ورحمة الله وبركاته،</p>
        ${docEmpTable(e,[['الجنسية',e.nationality],['تاريخ الميلاد',e.dob]])}
        <p>أقر أنا الموظف الموضحة بياناتي أعلاه بما يلي:</p>
        <ol>
          <li>أن البيانات الشخصية والوظيفية المذكورة صحيحة، وأتحمل مسؤولية أي خطأ فيها.</li>
          <li>أنني غير مسجل في المؤسسة العامة للتأمينات الاجتماعية لدى أي جهة عمل أخرى، ولا يوجد لي اشتراك قائم في التأمينات الاجتماعية حتى تاريخ توقيعي على هذا الإقرار.</li>
          <li>أنني لا أرغب في التسجيل في المؤسسة العامة للتأمينات الاجتماعية، وأن عدم رغبتي هذه صادرة عن إرادتي الحرة.</li>
          <li>التزامي بإبلاغ الشركة فوراً عند أي تغيير في وضعي التأميني، وتحملي المسؤولية النظامية عن عدم صحة ما ورد في هذا الإقرار.</li>
        </ol>
        <p>وهذا إقرار مني بذلك،،،</p>
        ${docSign(['اسم الموظف: '+escapeHtml(e.fullname||'.................'),'التوقيع','البصمة'])}
        ${docSign(['الموارد البشرية','المدير العام'])}`);
    }else if(T==='settlement'){
      const S=docSettleRead(e), C=docSettleCalc(e,S);
      docSettleInfo(e,C,S); docSettleListRender();
      const rowsHtml=[
        ['الراتب المستحق عن آخر فترة عمل'+(C.unpaidMonths.length?` <small>(${C.unpaidMonths.map(m=>escapeHtml(monthLabel(m.ym))).join('، ')})</small>`:''), C.unpaid],
        ['بدل الإجازة السنوية المستحقة'+(S.leave?(C.eligible?` <small>(${docNum(C.leaveDays)} يوم)</small>`:' <small>(أقل من 12 شهر)</small>'):' <small>(لا يستحق)</small>'), C.leaveAmt],
        ['مكافأة نهاية الخدمة'+(S.eosb?(C.eligible?'':' <small>(أقل من 12 شهر)</small>'):' <small>(لا تستحق)</small>'), C.eosbAmt],
        ['مستحقات أخرى', C.other]
      ].map((r,i)=>`<tr><td>${i+1}</td><td style="text-align:right">${r[0]}</td><td>${docNum(r[1])}</td></tr>`).join('');
      const words=C.net>0?`فقط ${arabicAmountWords(C.net)} لا غير`:'فقط صفر ريال لا غير';
      html=docPage('مخالصة نهائية وإبراء ذمة',`
        <p>السادة / ${blank(co)} المحترمين</p>
        <p>السلام عليكم ورحمة الله وبركاته،</p>
        ${docEmpTable(e,[['تاريخ المباشرة',C.startISO?fmtDMY(C.startISO):''],['تاريخ المخالصة / آخر يوم عمل',C.endISO?fmtDMY(C.endISO):'']])}
        <p>أقر أنا الموظف الموضحة بياناتي أعلاه بأنني استلمت من ${blank(co)} كامل مستحقاتي المالية المترتبة على عملي لديها حتى تاريخ انتهاء علاقتي بها، وفق البيان التالي:</p>
        <table class="doc-mini-table doc-grid-table"><thead><tr><th style="width:7%">م</th><th>البند</th><th style="width:30%">المبلغ (ريال)</th></tr></thead><tbody>
          ${rowsHtml}
          <tr><th colspan="2">إجمالي المستحقات</th><td>${docNum(C.total)}</td></tr>
          <tr><th colspan="2">يخصم: سلف / عهد</th><td>${docNum(C.adv)}</td></tr>
          <tr><th colspan="2">صافي المبلغ المستلم</th><td><b>${docNum(C.net)}</b></td></tr>
        </tbody></table>
        <p>صافي المبلغ كتابةً: ${escapeHtml(words)}</p>
        <p>طريقة الاستلام: ☐ تحويل بنكي &nbsp;&nbsp; ☐ نقداً &nbsp;&nbsp; ☐ شيك رقم: ......................</p>
        <p>كما أقر بأنني سلّمت الشركة جميع ما كان بعهدتي من (الزي الرسمي — بطاقة التعريف — الأجهزة والمعدات — أي مستندات أو ممتلكات تخص الشركة أو العميل)، وأن ذمتي بريئة تجاهها.</p>
        <p>وبموجب هذه المخالصة أبرئ ذمة ${blank(co)} إبراءً تاماً شاملاً من أي حقوق أو مطالبات مالية أو عمالية ناشئة عن عملي لديها، ولا أملك حق المطالبة بأي مبلغ أو تعويض بعد تحويل المبلغ المستحق المذكور أعلاه على حسابي الشخصي الموضح في المذكرة ، وهذا إقرار مني بذلك،،،</p>
        <table class="doc-mini-table"><tbody><tr><th style="width:22%">رقم الآيبان (IBAN)</th><td dir="ltr" style="text-align:center;font-weight:700;letter-spacing:1px">${e.iban?escapeHtml(String(e.iban).replace(/\s+/g,'').toUpperCase().replace(/(.{4})/g,'$1 ').trim()):'<span class="blank">.......................................</span>'}</td>${e.bankname?`<th style="width:14%">البنك</th><td style="width:24%;text-align:center">${escapeHtml(e.bankname)}</td>`:''}</tr></tbody></table>
        ${docSign(['اسم الموظف: '+escapeHtml(e.fullname||'.................'),'التوقيع','البصمة'])}
        ${docSign(['الموارد البشرية','الحسابات','المدير العام'])}`);
    }
    sheet.innerHTML = html;
    fitDocPages();
  }
  /* احتواء محتوى كل ورقة داخل A4 كاملة: يُصغَّر الخط تدريجياً فقط عند الحاجة حتى لا يُقص شيء عند الطباعة */
  function fitDocPages(){
    document.querySelectorAll('#docSheet .fj-doc-page').forEach(pg=>{
      const c=pg.querySelector('.fj-doc-content'); if(!c) return;
      c.style.fontSize=''; c.style.lineHeight=''; c.style.paddingTop=''; c.style.paddingBottom='';
      const isOf=pg.classList.contains('offer-page'); const limit=pg.clientHeight; let fs=isOf?(parseFloat(getComputedStyle(c).fontSize)||14):13.5, guard=0;
      const ofOver=()=>{ const ft=pg.querySelector('.of-foot'); return !!ft && (ft.offsetTop+ft.offsetHeight)>(c.clientHeight-(parseFloat(getComputedStyle(c).paddingBottom)||0)+2); };
      while((isOf?ofOver():c.scrollHeight>limit) && fs>9 && guard++<40){
        fs-=0.25; c.style.fontSize=fs+'px'; c.style.lineHeight=(isOf?1.5:(fs>11?1.75:1.6));
        if(fs<12.5 && !isOf){ c.style.paddingTop='38mm'; c.style.paddingBottom='20mm'; }
      }
    });
  }
  /* ===== كفالة حضورية: تعبئة بيانات المكفول تلقائياً من الموظف المختار (أو إدخال يدوي لغير المسجل) ===== */
  const KF_EMP_IDS=['kf_name','kf_nat','kf_idno','kf_idplace','kf_issue','kf_expiry','kf_addr'];
  let kfLastKey=null;
  function kafalaFillFromEmp(force){
    const man=!!document.getElementById('kf_manual')?.checked;
    const id=document.getElementById('doc_emp')?.value||'';
    const key=(man?'manual':'emp:'+id);
    if(!force && key===kfLastKey) return;
    kfLastKey=key;
    const e=man?{}:(employees.find(x=>x.id===id)||{});
    const v={kf_name:e.fullname,kf_nat:e.nationality,kf_idno:e.idnum,kf_idplace:e.idplace,kf_issue:e.iddate_issue,kf_expiry:e.iddate_expiry,kf_addr:e.address};
    KF_EMP_IDS.forEach(k=>{ const el=document.getElementById(k); if(el) el.value=v[k]||''; });
  }
  document.getElementById('doc_emp')?.addEventListener('change',()=>{ if(currentDocType==='kafala'){ kafalaFillFromEmp(); renderDocSheet(); } });
  document.getElementById('kf_manual')?.addEventListener('change',()=>{ kafalaFillFromEmp(true); renderDocSheet(); });
  [...KF_EMP_IDS,'kg_name','kg_nat','kg_idno','kg_idplace','kg_issue','kg_expiry','kg_city','kg_street','kg_district','kg_phone','kg_mobile','kg_workaddr','kg_workphone','kg_workmobile','kg_other'].forEach(id=>document.getElementById(id)?.addEventListener('input',renderDocSheet));
  ofInit();

  function refreshEmployeeDependencies(){
    try{
      refreshRegionSelects();
      refreshEmployeeProjectSelect(document.getElementById('f_region')?.value||'');
      const dept=document.getElementById('f_dept')?.value||'';
      const job=document.getElementById('f_jobtitle')?.value||'';
      refreshDepartmentJobSelects(dept,job);
      renderDepartments?.();
      renderProjects?.();
    }catch(err){ console.error('Employee dependencies refresh failed:',err); }
  }

  async function initCloud(){
    const deadline=Date.now()+12000;
    while((!window.firebaseUserReady || !window.FB) && Date.now()<deadline){
      await new Promise(r=>setTimeout(r,50));
    }
    if(!window.firebaseUserReady || !window.FB) return;
    const user = await window.firebaseUserReady;
    if(!user) return;
    try{
      const localFallback = currentState();
      const cloudState = await window.FB.hydrateState(localFallback);
      // إذا كانت قاعدة Firestore موجودة لكنها بلا موظفين، لا نستبدل بيانات
      // المشروع المحلية/المبدئية بقائمة فارغة. نستخدم الموظفين الموجودين
      // بالفعل في المشروع ثم نحفظهم في Firestore ليظهروا لكل المستخدمين.
      const hasCloudEmployees = Array.isArray(cloudState?.employees) && cloudState.employees.length > 0;
      if(hasCloudEmployees){
        applyState(cloudState);
        persistLocal();
        refreshEmployeeDependencies();
      }else if(Array.isArray(localFallback.employees) && localFallback.employees.length > 0){
        applyState(localFallback);
        persistLocal();
        refreshEmployeeDependencies();
        try{ await window.FB.saveState(currentState()); }catch(saveErr){ console.error('Initial employee restore failed:',saveErr); }
      }else{
        applyState(cloudState || localFallback);
        persistLocal();
        refreshEmployeeDependencies();
      }
      covFixDivisor(); paidBaseline();
      window.FB.startRealtimeSync((state)=>{
        if(!state) return;
        // تجاهل أي snapshot يصل أثناء/بعد حفظ محلي مباشرة: قد يكون قديماً فيمسح العقد الذي حفظناه للتو.
        if(!forceOperationalReset && localWritesPending()) return;
        cloudApplying=true;
        try{
          // أثناء تنفيذ "بدء دورة بيانات جديدة" يجب قبول الحالة الفارغة
          // القادمة من Firestore وعدم استرجاع البيانات القديمة من الذاكرة المحلية.
          // في الحالات العادية فقط نحمي البيانات المحلية من snapshot فارغ قديم.
          if(!forceOperationalReset && Array.isArray(state.employees) && state.employees.length===0 && employees.length>0){
            const keepState=currentState();
            persistLocal();
            window.FB.saveState(keepState).catch(err=>console.error('Employee restore sync failed:',err));
            applyState(keepState);
            refreshEmployeeDependencies();
          }else{
            applyState(state);
            persistLocal();
            refreshEmployeeDependencies();
          }
          // لا نعيد بناء شاشة العقود أثناء التحرير حتى لا يُمسح النموذج المفتوح.
          if(currentView!=='contracts') switchView(currentView);
          if(currentView==='employees') renderEmployeeTable();
          renderAttendanceAndPenalties?.();
        } finally { cloudApplying=false; covFixDivisor(); paidBaseline(); }
      });
    }catch(err){
      console.error('Cloud initialization failed:',err);
      if(err && err.message==='MIGRATION_REQUIRED'){
        showToast('النظام قيد الترقية لحماية البيانات المالية. يجب أن يسجّل المدير دخوله أولاً ثم أعد المحاولة.');
        try{ await window.firebaseSignOut(); }catch(e){}
        return;
      }
      showToast('تعذر الاتصال بقاعدة البيانات السحابية');
      loadEmployees(); loadAux();
    }
  }

  /* ===== init ===== */
  applyTheme();
  loadEmployees();
  loadAux();
  // نعبّئ القوائم (المناطق/المشاريع/الأقسام) فوراً من البيانات المحلية قبل
  // انتظار Firebase، حتى لا تظهر قائمة "المنطقة" فارغة إذا كان الاتصال بطيئاً
  // أو تأخر تسجيل الدخول، مما كان يمنع حفظ الموظف بصمت.
  renderRegions();
  renderProjects();
  refreshRegionSelects();
  refreshEmployeeProjectSelect();
  await initCloud();
  covFixDivisor(); paidBaseline();
  renderRegions();
  renderProjects();
  refreshRegionSelects();
  refreshEmployeeProjectSelect();
  document.getElementById('p_date').value = new Date().toISOString().slice(0,10);
  document.getElementById('c_date').value = new Date().toISOString().slice(0,10);
  switchView('dashboard');
  renderPenalties();
})();
