// نظام الصلاحيات: يحدد أي التبويبات يستطيع المستخدم فتحها.
// الملف يُحمَّل قبل app.js، ويتم ضبط profile بعد تسجيل الدخول من firebase-init.js.
(function(){
  'use strict';
  const REPORTS = ['payroll','employees','projects','coverage','bank','delegations','pnl','months'];
  // شاشات ليس لها رابط في القائمة الجانبية وتتبع صلاحية شاشة أخرى
  // شاشات تعتمد كلياً على بيانات مالية: لا تُفتح إلا لمن لديه صلاحية المالية
  const FIN_ONLY = ['stmts','projectaccounts','reports:payroll','reports:bank','reports:delegations','reports:pnl','reports:months','debtaging','inventory','sales','salesorder','allinvoices','salesorderreport','invoicereport'];
  const ALIASES = { sitesheets:['sitesheets','followup'], support:['support','coverage'], employees:['add','all-employees'], allprojects:['projects'], 'commencement-list':['commencements'] };


  // ===== مستويات الصلاحيات التفصيلية =====
  // لكل تبويب: عرض (views) + إجراءات acts[tab] = ['add','edit','delete'].
  // مستخدم قديم بلا acts = كل الإجراءات على تبويباته (كما كان قبل التحديث).
  const ALL_ACTS = ['add','edit','delete'];
  // مناطق البيانات المالية: لكل منطقة مستوى: view | add | edit | full
  const FIN_AREAS = [
    { key:'salary',   label:'رواتب وبدلات الموظفين' },
    { key:'bank',     label:'الحسابات البنكية والآيبان والتفويضات' },
    { key:'prices',   label:'أسعار وتكاليف المشاريع' },
    { key:'covamt',   label:'مبالغ التغطيات وحراس الدعم' },
    { key:'payroll',  label:'مسيرات الرواتب والمخالصات والسلف' },
    { key:'accounts', label:'حسابات المشاريع والأرباح والخسائر' },
    { key:'invoices', label:'الفواتير وأوامر البيع ودفعات العملاء' },
    { key:'inventory',label:'المخزون والموردين' },
    { key:'ctexts',   label:'نصوص العقود (تحوي الراتب)' }
  ];
  const FIN_LEVELS = { view:[], add:['add'], edit:['add','edit'], full:['add','edit','delete'] };
  const EMP_BANK = ['bankname','iban','accountno','bankcode','bankAccountType','delegate_name','delegate_id','delegate_memo','holder_name','ibans','ibanHistory'];
  // قسم في finance -> منطقة
  const FIN_KEY_AREA = { projects:'prices', coverage:'covamt', contracts:'ctexts', payrollRecords:'payroll', settlements:'payroll', empRequests:'payroll',
    projectAccounts:'accounts', pnl:'accounts', invoices:'invoices', arPay:'invoices', inventory:'inventory' };
  // أي أقسام البيانات «يملكها» أي تبويب (الفحص الصارم فقط داخل التبويب المالك)
  const OWNERS = {
    employees:['add','all-employees','employees','followup','documents','employeepromotions'],
    projects:['projects','allprojects','projectpromotions'], regions:['regions'], departments:['departments'],
    contracts:['contracts','allcontracts'], commencements:['commencements','commencement-list'],
    coverage:['coverage','support'], attendance:['attendance'], penalties:['actions'],
    invoices:['sales','salesorder','allinvoices'], empRequests:['requests'], inventory:['inventory'],
    projectAccounts:['projectaccounts'], payrollRecords:['reports','attendance','projectaccounts'], pnl:['reports'],
    arPay:['debtaging'], schedules:['schedules','sitesheets'], settlements:['employeepromotions','requests']
  };
  const ACT_AR = { add:'إضافة', edit:'تعديل', delete:'حذف' };
  const jstr = v => { try{ return JSON.stringify(v === undefined ? null : v); }catch(e){ return String(Math.random()); } };
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const isEmpty = v => v == null || (Array.isArray(v) ? !v.length : (isObj(v) ? !Object.keys(v).length : v === ''));

  // يصنّف فرق قيمتين مالية إلى add/edit/delete (مستويان: قسم ← سجل)
  function classify(a, b, depth, out, area){
    if(jstr(a) === jstr(b)) return;
    if(isEmpty(a) && !isEmpty(b)){ out.push({ area, action:'add' }); return; }
    if(!isEmpty(a) && isEmpty(b)){ out.push({ area, action:'delete' }); return; }
    const byId = l => (Array.isArray(l) && l.every(x => isObj(x) && x.id != null)) ? Object.fromEntries(l.map(x => [String(x.id), x])) : null;
    const ia = byId(a), ib = byId(b);
    if(ia && ib){ new Set([...Object.keys(ia), ...Object.keys(ib)]).forEach(k => classify(ia[k], ib[k], depth + 1, out, area)); return; }
    if(isObj(a) && isObj(b) && depth < 2){ new Set([...Object.keys(a), ...Object.keys(b)]).forEach(k => classify(a[k], b[k], depth + 1, out, area)); return; }
    out.push({ area, action:'edit' });
  }

  const HRAuth = {
    profile: null,   // {role:'admin'|'user', views:[...], disabled, legacy}
    user: null,

    isAdmin(){ return !!this.profile && this.profile.role === 'admin'; },
    canFinance(){ const p = this.profile; return !!p && (p.role === 'admin' || p.finance === true || p.legacy === true); },

    // مفتاح الصلاحية لعنصر في القائمة (التقارير لكل نوع مفتاح مستقل)
    keyOf(el){
      const v = el.dataset.view;
      return v === 'reports' ? 'reports:' + (el.dataset.report || 'payroll') : v;
    },
    hasKey(key){
      if(this.isAdmin()) return true;
      if(!this.profile) return false;
      if(key === 'users' || key === 'auditlog') return false;
      if(FIN_ONLY.includes(key) && !this.canFinance()) return false;
      if(this.profile.legacy) return true; // قواعد Firestore لم تُنشر بعد: وصول كامل مؤقتاً
      return (this.profile.views || []).includes(key);
    },
    canView(view){
      if(view === 'users' || view === 'auditlog') return this.isAdmin();
      if(this.isAdmin()) return true;
      if(view === 'reports') return REPORTS.some(r => this.hasKey('reports:' + r));
      return (ALIASES[view] || [view]).some(k => this.hasKey(k));
    },
    canReport(r){ return this.hasKey('reports:' + r); },
    firstReport(){ return REPORTS.find(r => this.canReport(r)) || null; },
    firstAllowed(){
      for(const a of document.querySelectorAll('.navlink[data-view]')){
        if(a.dataset.view === 'users' || a.dataset.view === 'auditlog') continue;
        if(this.hasKey(this.keyOf(a))) return { view: a.dataset.view, report: a.dataset.report || null };
      }
      return null;
    },


    // ----- صلاحيات الإجراءات (إضافة/تعديل/حذف) لكل تبويب -----
    tabKeys(view){
      if(view === 'reports') return ['reports:' + (window.currentReport || 'payroll')];
      return ALIASES[view] || [view];
    },
    actsOf(key){
      if(this.isAdmin() || !this.profile || this.profile.legacy) return ALL_ACTS.slice();
      if(!this.profile.acts) return (this.profile.views || []).includes(key) ? ALL_ACTS.slice() : [];
      return Array.isArray(this.profile.acts[key]) ? this.profile.acts[key] : [];
    },
    viewActs(view){
      const set = new Set();
      this.tabKeys(view).forEach(k => this.actsOf(k).forEach(a => set.add(a)));
      return [...set];
    },
    can(action, view){
      if(this.isAdmin()) return true;
      return this.viewActs(view || (window.getCurrentView && window.getCurrentView()) || 'dashboard').includes(action);
    },
    // ----- مستويات المالية لكل منطقة -----
    finLevel(area){
      if(this.isAdmin() || !this.profile || this.profile.legacy || !this.profile.fin) return 'full';
      return FIN_LEVELS[this.profile.fin[area]] ? this.profile.fin[area] : 'view';
    },
    finActs(area){ return FIN_LEVELS[this.finLevel(area)]; },
    finAreas: FIN_AREAS, finLevels: FIN_LEVELS,

    // فروق البيانات المالية بين حالتين → [{area, action}]
    finDiff(before, after){
      const S = window.HRSplit; if(!S) return [];
      const fa = S.split(before).finance, fb = S.split(after).finance, out = [];
      const bankKeys = EMP_BANK;
      for(const k of new Set([...Object.keys(fa), ...Object.keys(fb)])){
        if(k === 'schema') continue;
        if(k === 'employees'){
          const A = fa.employees || {}, B = fb.employees || {};
          for(const id of new Set([...Object.keys(A), ...Object.keys(B)])){
            const x = A[id], y = B[id];
            if(jstr(x) === jstr(y)) continue;
            if(!x){ out.push({ area:'salary', action:'add' }); if(Object.keys(y).some(f => bankKeys.includes(f))) out.push({ area:'bank', action:'add' }); continue; }
            if(!y){ out.push({ area:'salary', action:'delete' }); if(Object.keys(x).some(f => bankKeys.includes(f))) out.push({ area:'bank', action:'delete' }); continue; }
            for(const f of new Set([...Object.keys(x), ...Object.keys(y)])){
              if(jstr(x[f]) === jstr(y[f])) continue;
              const area = bankKeys.includes(f) ? 'bank' : 'salary';
              out.push({ area, action: isEmpty(x[f]) ? 'add' : (isEmpty(y[f]) ? 'delete' : 'edit') });
            }
          }
          continue;
        }
        if(FIN_KEY_AREA[k]) classify(fa[k], fb[k], 0, out, FIN_KEY_AREA[k]);
      }
      return out;
    },

    // يفحص تغييراً على وشك الحفظ؛ يرجع نص الرفض أو null إن كان مسموحاً.
    // entries = ناتج diffState(before, after) من audit.js
    checkWrite(entries, before, after){
      if(!this.profile || this.isAdmin() || this.profile.legacy) return null;
      const view = (window.getCurrentView && window.getCurrentView()) || '';
      const acts = this.viewActs(view);
      const real = (entries || []).filter(e => e && e.section && e.section[0] !== '_');
      if(real.length){
        if(!acts.length) return 'هذه الشاشة للعرض فقط — لا تملك صلاحية إضافة أو تعديل أو حذف فيها، ولن يُحفظ هذا التغيير.';
        for(const e of real){
          const sec = String(e.section).split('.')[0];
          const owners = OWNERS[sec];
          if(owners && owners.includes(view) && !acts.includes(e.action)){
            return 'لا تملك صلاحية «' + ACT_AR[e.action] + '» في هذه الشاشة، ولن يُحفظ هذا التغيير.';
          }
        }
      }
      if(this.canFinance()){
        const fin = this.finDiff(before, after);
        for(const f of fin){
          if(!this.finActs(f.area).includes(f.action)){
            const a = FIN_AREAS.find(x => x.key === f.area);
            return 'لا تملك صلاحية «' + ACT_AR[f.action] + '» على البيانات المالية: ' + (a ? a.label : f.area) + '. ولن يُحفظ هذا التغيير.';
          }
        }
      }
      return null;
    },

    // إخفاء أزرار الإضافة/التعديل/الحذف في الشاشة الحالية لمن لا يملكها (تجميل؛ الحماية الفعلية عند الحفظ)
    sweepActions(){
      document.querySelectorAll('[data-hr-hid]').forEach(el => { el.style.display = ''; el.removeAttribute('data-hr-hid'); });
      document.getElementById('hrViewOnlyBar')?.remove();
      if(!this.profile || this.isAdmin() || this.profile.legacy) return;
      const view = (window.getCurrentView && window.getCurrentView()) || '';
      if(!view || view === 'users' || view === 'auditlog') return;
      const sec = document.getElementById('view-' + view); if(!sec) return;
      const acts = this.viewActs(view);
      const noAdd = !acts.includes('add'), noEdit = !acts.includes('edit'), noDel = !acts.includes('delete');
      if(noAdd && noEdit && noDel){
        const bar = document.createElement('div');
        bar.id = 'hrViewOnlyBar'; bar.className = 'hr-viewonly-bar';
        bar.textContent = 'وضع العرض فقط: لا تملك صلاحية إضافة أو تعديل أو حذف في هذه الشاشة.';
        sec.insertBefore(bar, sec.firstChild);
      }
      const attrNames = el => el.getAttributeNames().filter(n => n.startsWith('data-'));
      sec.querySelectorAll('button, a.btn, .btn').forEach(el => {
        if(el.closest('[data-keep-perm]')) return;
        const names = attrNames(el).join(' ');
        const txt = (el.textContent || '').trim();
        const isDel = /del|remove/i.test(names) || el.classList.contains('btn-danger') || /^(حذف|×|✕|🗑)/.test(txt);
        const isEdit = /edit/i.test(names) || /^(تعديل|✏)/.test(txt);
        const isAdd = /(^|-)add(-|$)/i.test(names) || /^(\+|إضافة|إضافه)/.test(txt);
        if((isDel && noDel) || (isEdit && !isDel && noEdit) || (isAdd && !isDel && !isEdit && noAdd)){
          el.style.display = 'none'; el.setAttribute('data-hr-hid', '1');
        }
      });
    },

    setSession(profile, user){
      this.profile = profile;
      this.user = user;
      this.apply();
      this.watchActions();
    },

    watchActions(){
      if(this._watching) return; this._watching = true;
      const self = this; let t = null;
      const run = () => { clearTimeout(t); t = setTimeout(() => { try{ self.sweepActions(); }catch(e){ console.error(e); } }, 90); };
      const main = document.querySelector('main');
      if(main) new MutationObserver(run).observe(main, { childList:true, subtree:true });
      document.addEventListener('click', run, true);
      run();
    },

    // إخفاء الروابط/الأزرار غير المسموحة + نقل المستخدم لأول شاشة مسموحة لو كان على شاشة ممنوعة
    apply(){
      if(!this.profile) return;
      const self = this;
      document.querySelectorAll('[data-view]').forEach(el => {
        if(el.classList.contains('nav-group-toggle')) return;
        const v = el.dataset.view;
        const ok = v === 'reports' ? self.hasKey(self.keyOf(el)) : self.canView(v);
        el.style.display = ok ? '' : 'none';
      });
      document.querySelectorAll('[data-quick-view]').forEach(el => {
        el.style.display = self.canView(el.dataset.quickView) ? '' : 'none';
      });
      document.querySelectorAll('.nav-group').forEach(g => {
        const any = [...g.querySelectorAll('.nav-child')].some(a => a.style.display !== 'none');
        g.style.display = any ? '' : 'none';
      });
      document.querySelectorAll('[data-admin-only]').forEach(el => {
        if(!self.isAdmin()) el.style.display = 'none';
      });

      const note = document.getElementById('noAccessNote');
      const first = this.firstAllowed();
      if(!first && !this.isAdmin()){
        document.querySelectorAll('main > section[id^="view-"]').forEach(s => s.style.display = 'none');
        if(!note){
          const d = document.createElement('div');
          d.id = 'noAccessNote'; d.className = 'card section-card';
          d.style.cssText = 'padding:28px;text-align:center;margin:24px';
          d.textContent = 'لا توجد شاشات مفعّلة لحسابك. تواصل مع مدير النظام لمنحك الصلاحيات.';
          document.querySelector('main')?.appendChild(d);
        }
        return;
      }
      if(note) note.remove();

      const visible = [...document.querySelectorAll('main > section[id^="view-"]')]
        .find(s => getComputedStyle(s).display !== 'none');
      const cur = visible ? visible.id.replace('view-', '') : 'dashboard';
      if(!this.canView(cur) && first && typeof window.switchView === 'function'){
        if(first.report) window.currentReport = first.report;
        try{ window.switchView(first.view); }catch(e){ console.error(e); }
      }
    }
  };
  window.HRAuth = HRAuth;
  window.HRAuth.FIN_AREAS = FIN_AREAS;
})();
