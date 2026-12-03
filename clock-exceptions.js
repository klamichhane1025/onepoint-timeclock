(()=> {
'use strict';
const H=3600000, ms=v=>v?Date.parse(v):NaN, valid=Number.isFinite;
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,tz,day=false)=>{if(!valid(ms(v)))return '—';const options=day?{year:'numeric',month:'2-digit',day:'2-digit'}:{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'};try{return new Intl.DateTimeFormat('en-US',{...options,timeZone:tz||'America/Chicago'}).format(new Date(v))}catch{return new Intl.DateTimeFormat('en-US',{...options,timeZone:'UTC'}).format(new Date(v))}};
function scan(entries,stores,now=Date.now()){
 const byStore=new Map(stores.map(s=>[s.id,s])), unique=new Map();
 for(const x of entries||[])if(x.id&&!x.is_void&&byStore.has(x.store_id))unique.set(x.id,x);
 const result=new Map(),groups=new Map();
 function flag(x,label,level){let r=result.get(x.id);if(!r){r={entry:x,flags:[],level:0};result.set(x.id,r)}if(!r.flags.includes(label))r.flags.push(label);r.level=Math.max(r.level,level)}
 for(const x of unique.values()){
  const a=ms(x.actual_clock_in),b=ms(x.actual_clock_out),p=ms(x.payable_clock_in),q=ms(x.payable_clock_out),end=valid(b)?b:valid(q)?q:now,tz=x.timezone_snapshot||byStore.get(x.store_id).timezone;
  if(!valid(a)||a>now+5*60000)flag(x,'Invalid or future clock-in',3);
  if((valid(a)&&valid(b)&&b<a)||(valid(p)&&valid(q)&&q<p))flag(x,'Clock-out before clock-in',3);
  if(valid(a)&&valid(end)){const h=(end-a)/H;if(h>24)flag(x,'Shift over 24 hours',3);else if(h>14)flag(x,'Shift over 14 hours',2);
   if(h>=0&&fmt(x.actual_clock_in,tz,true)!==fmt(new Date(end).toISOString(),tz,true))flag(x,'Crosses midnight',2);
   if(!valid(b)&&!valid(q)&&h>14)flag(x,'Long open shift — missing clock-out',3);
  }
  if(x.missed_clock_out||(!valid(b)&&(valid(q)||x.system_closed_at)))flag(x,'System-generated clock-out',1);
  if(x.early_clock_out)flag(x,'Early clock-out',1);
  if(x.close_time_adjusted&&!x.missed_clock_out)flag(x,'Closing adjustment',1);
  if([a,b,p,q].every(valid)&&q-p>b-a+60000)flag(x,'Payable exceeds actual by over 1 minute',1);
  if(x.employee_id&&valid(a)&&end>a){if(!groups.has(x.employee_id))groups.set(x.employee_id,[]);groups.get(x.employee_id).push({x,a,end})}
 }
 for(const list of groups.values()){list.sort((a,b)=>a.a-b.a);let active=null;for(const r of list){if(active&&r.a<active.end){flag(r.x,'Overlapping shift',3);flag(active.x,'Overlapping shift',3)}if(!active||r.end>active.end)active=r}}
 return [...result.values()].sort((a,b)=>b.level-a.level||ms(b.entry.actual_clock_in)-ms(a.entry.actual_clock_in));
}
function forStore(entries,stores,store,days=35){const now=Date.now(),cutoff=now-days*86400000;return scan(entries,stores,now).filter(r=>r.entry.store_id===store.id&&(ms(r.entry.actual_clock_in)>=cutoff||(!r.entry.actual_clock_out&&!r.entry.payable_clock_out)))}
function panel(entries,stores,store,employees,compact=false){
 const rows=forStore(entries,stores,store),names=new Map((employees||[]).map(e=>[e.id,e.name])),critical=rows.filter(r=>r.level===3).length;
 const label=rows.length?rows.length+' flagged shift'+(rows.length===1?'':'s')+(critical?' · '+critical+' critical':''):'No flagged shifts in loaded records';
 const color=critical?'#b91c1c':rows.length?'#92400e':'inherit';
 if(!rows.length)return '<div class="muted" style="margin-top:8px">Clock exceptions · '+label+'</div>';
 const details=rows.map(r=>{const x=r.entry,tz=x.timezone_snapshot||store.timezone,a=ms(x.actual_clock_in),b=ms(x.actual_clock_out),q=ms(x.payable_clock_out),end=valid(b)?b:valid(q)?q:Date.now(),h=valid(a)?((end-a)/H).toFixed(2)+' h':'—';return '<div style="padding:8px 0;border-top:1px solid var(--color-border-soft,#e2e8f0);overflow-wrap:anywhere"><b>'+escape(names.get(x.employee_id)||'Employee')+' · '+escape(h)+'</b><div class="muted">'+escape(fmt(x.actual_clock_in,tz))+' → '+escape(x.actual_clock_out?fmt(x.actual_clock_out,tz):x.payable_clock_out?'Estimated '+fmt(x.payable_clock_out,tz):'Still open')+'</div><div style="font-weight:600;color:'+(r.level===3?'#b91c1c':'#92400e')+'">'+escape(r.flags.join(' · '))+'</div></div>'}).join('');
 return '<div class="'+(compact?'section':'card section')+'" style="min-width:0"><details class="opClockExceptions" '+(compact?'':'open')+'><summary style="cursor:pointer;font-weight:700;color:'+color+'">Clock exceptions · '+escape(label)+'</summary><div class="muted" style="margin:6px 0">Last 35 days of loaded punches and older open shifts. Review only; payroll unchanged.</div>'+details+'</details></div>';
}
document.addEventListener('click',e=>{if(e.target.closest('.opClockExceptions'))e.stopPropagation()});
window.onePointClockExceptions={scan,forStore,panel};
})();