/* طباعة تبويب «كل الموظفين»: تطبع الصفوف الظاهرة بعد الفلاتر وبالأعمدة المختارة */
(function(){
  // ترتيب الأعمدة مطابق لأول 12 عمود في جدول كل الموظفين
  const COLS=['اسم الموظف','الرقم الوظيفي','رقم الهوية','الجنسية','الجوال','المنطقة','المشروع','الوظيفة','تاريخ المباشرة','حالة العقد','حالة المباشرة','حالة الموظف'];
  const KEY='empPrintCols';
  const $=id=>document.getElementById(id);
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

  function cellText(td,i){
    if(!td) return '—';
    if(i===0) return (td.querySelector('b')||td).textContent.trim();
    if(i===9 && td.querySelector('button')) return 'لا يوجد عقد ساري';
    if(i===10 && td.querySelector('button')) return 'غير مباشر';
    return td.textContent.trim();
  }
  const visibleRows=()=>[...document.querySelectorAll('#allEmployeesTableBody tr.all-employee-row')];

  function filtersText(){
    const out=[];
    const p=$('allEmployeesProjectFilter'), s=$('allEmployeesStatusFilter'), q=$('allEmployeesSearch');
    if(p&&p.value) out.push('المشروع: '+p.value);
    if(s&&s.value) out.push('الحالة: '+s.options[s.selectedIndex].text.replace(/\s*\(\d+\)$/,''));
    if(q&&q.value.trim()) out.push('بحث: '+q.value.trim());
    return out.join(' | ')||'كل الموظفين';
  }

  function doPrint(idx){
    const rows=visibleRows();
    const body=rows.map((tr,n)=>'<tr><td>'+(n+1)+'</td>'+idx.map(i=>'<td>'+esc(cellText(tr.cells[i],i))+'</td>').join('')+'</tr>').join('');
    const size=idx.length>5?'landscape':'portrait';
    const font=idx.length>9?9:11;
    const html='<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>تقرير الموظفين</title><style>'
      +'@page{size:A4 '+size+';margin:8mm}body{font-family:"JF Flat",Tahoma,Arial,sans-serif;color:#000;margin:0;font-size:'+font+'px}'
      +'h2{margin:0 0 4px;text-align:center}.info{display:flex;justify-content:space-between;margin-bottom:8px;gap:8px}'
      +'table{width:100%;border-collapse:collapse}th,td{border:1px solid #555;padding:4px;text-align:center}th{background:#eee}'
      +'thead{display:table-header-group}tr{break-inside:avoid}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}'
      +'</style></head><body><h2>تقرير الموظفين</h2><div class="info"><span>'+esc(filtersText())+'</span><span>العدد: '+rows.length
      +'</span><span>تاريخ الطباعة: '+new Date().toLocaleDateString('en-GB')+'</span></div><table><thead><tr><th>م</th>'
      +idx.map(i=>'<th>'+COLS[i]+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></body></html>';
    $('empPrintFrame')?.remove();
    const f=document.createElement('iframe'); f.id='empPrintFrame';
    f.style.cssText='position:fixed;width:0;height:0;border:0;left:0;bottom:0';
    f.onload=()=>{ f.contentWindow.focus(); f.contentWindow.print(); };
    f.srcdoc=html;
    document.body.appendChild(f);
  }

  function openDialog(){
    const count=visibleRows().length;
    if(!count){ alert('لا يوجد موظفين للطباعة حسب الفلاتر الحالية.'); return; }
    let saved=null;
    try{ saved=JSON.parse(localStorage.getItem(KEY)); }catch(_){}
    if(!Array.isArray(saved)) saved=COLS.map((_,i)=>i);
    const d=document.createElement('dialog');
    d.dir='rtl';
    d.style.cssText='border:0;border-radius:14px;padding:20px;width:min(440px,92vw);box-shadow:0 10px 40px rgba(0,0,0,.35)';
    d.innerHTML='<h3 style="margin:0 0 4px">إيه اللي يظهر في الطباعة؟</h3><p style="margin:0 0 12px">'+esc(filtersText())+' — '+count+' موظف</p>'
      +'<label style="display:flex;gap:8px;margin-bottom:10px;font-weight:bold"><input type="checkbox" data-all style="width:auto">تحديد الكل</label>'
      +'<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">'
      +COLS.map((c,i)=>'<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-col="'+i+'" style="width:auto"'+(saved.includes(i)?' checked':'')+'>'+c+'</label>').join('')
      +'</div><div style="display:flex;gap:8px;margin-top:16px"><button type="button" class="btn btn-primary" data-ok>طباعة</button><button type="button" class="btn" data-cancel>إلغاء</button></div>';
    document.body.appendChild(d);
    const all=d.querySelector('[data-all]'), boxes=[...d.querySelectorAll('[data-col]')], ok=d.querySelector('[data-ok]');
    const sync=()=>{ const n=boxes.filter(b=>b.checked).length; all.checked=n===boxes.length; all.indeterminate=n>0&&n<boxes.length; ok.disabled=!n; };
    all.onchange=()=>{ boxes.forEach(b=>b.checked=all.checked); sync(); };
    boxes.forEach(b=>b.onchange=sync);
    d.querySelector('[data-cancel]').onclick=()=>d.close();
    ok.onclick=()=>{
      const idx=boxes.filter(b=>b.checked).map(b=>Number(b.dataset.col));
      try{ localStorage.setItem(KEY,JSON.stringify(idx)); }catch(_){}
      d.close(); doPrint(idx);
    };
    d.addEventListener('close',()=>d.remove());
    sync(); d.showModal();
  }

  const actions=document.querySelector('#view-all-employees .topbar-actions');
  if(actions){
    const b=document.createElement('button');
    b.type='button'; b.className='btn no-print'; b.id='allEmpPrintBtn'; b.textContent='🖨 طباعة';
    b.onclick=openDialog; actions.prepend(b);
  }
})();
