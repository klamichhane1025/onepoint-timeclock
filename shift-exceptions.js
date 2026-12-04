(()=>{"use strict";
const HOUR=3600000, DAY=86400000, LOOKBACK_DAYS=180;
const escapeHTML=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const time=v=>v==null||v===""?NaN:Date.parse(v);
const finite=Number.isFinite;
function day(v,tz){try{return new Intl.DateTimeFormat("en-CA",{timeZone:tz||"America/Chicago",year:"numeric",month:"2-digit",day:"2-digit"}).format(v)}catch{return null}}
function fmt(v,tz){if(!finite(v))return "No actual clock-out";try{return new Intl.DateTimeFormat("en-US",{timeZone:tz||"America/Chicago",month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"}).format(v)}catch{return new Date(v).toISOString()}}
function collect(stores,entries,employees,now=Date.now()){
const byStore=new Map((stores||[]).map(s=>[s.id,{store:s,items:[]}]));
const names=new Map((employees||[]).map(e=>[e.id,e.name||("Employee #"+e.employee_number)]));
const groups=new Map(), byEmployee=new Map(), seen=new Set();
const add=(x,reason,severity="warning")=>{const a=groups.get(x.id);if(a&&!a.reasons.some(r=>r.label===reason))a.reasons.push({label:reason,severity})};
for(const x of entries||[]){if(!x||x.is_void||!byStore.has(x.store_id)||!x.id||seen.has(x.id))continue;seen.add(x.id);
const start=time(x.actual_clock_in),end=time(x.actual_clock_out),payStart=time(x.payable_clock_in),payEnd=time(x.payable_clock_out),closed=time(x.scheduled_close_at),tz=x.timezone_snapshot||byStore.get(x.store_id).store.timezone;
const open=!finite(end)&&!x.missed_clock_out&&!x.system_closed_at&&!finite(payEnd);
if(finite(start)&&start<now-LOOKBACK_DAYS*DAY&&!open)continue;
const effectiveEnd=finite(end)?end:finite(payEnd)?payEnd:now, duration=finite(start)?(effectiveEnd-start)/HOUR:NaN;
const a={entry:x,name:names.get(x.employee_id)||"Employee (not in roster)",start,end,payEnd,duration,tz,reasons:[]};groups.set(x.id,a);
if(!finite(start)||(!finite(end)&&x.actual_clock_out!=null))add(x,"Invalid punch timestamp","critical");
if(finite(start)&&start>now+60000)add(x,"Clock-in is in the future","critical");
if(finite(start)&&finite(end)&&end<start)add(x,"Clock-out before clock-in","critical");
if(finite(payStart)&&finite(payEnd)&&payEnd<payStart)add(x,"Payable clock-out before clock-in","critical");
if(duration>24)add(x,"Shift exceeds 24 hours","critical");else if(duration>14)add(x,"Shift exceeds 14 hours");
if(finite(start)&&effectiveEnd>=start&&day(start,tz)!==day(effectiveEnd,tz))add(x,"Shift crosses local midnight");
if(open&&finite(closed)&&now>closed)add(x,"Still clocked in after store closing");
if(!finite(end)&&(x.missed_clock_out||x.system_closed_at||finite(payEnd)))add(x,"Missing actual clock-out / system adjustment");
if(x.close_time_adjusted)add(x,"Closing-time adjustment");
if(finite(start)&&finite(end)&&finite(payStart)&&finite(payEnd)&&(payEnd-payStart)-(end-start)>60000)add(x,"Payable time exceeds actual time by more than one minute");
if(finite(start)&&effectiveEnd>start&&x.employee_id){if(!byEmployee.has(x.employee_id))byEmployee.set(x.employee_id,[]);byEmployee.get(x.employee_id).push({x,start,end:effectiveEnd})}
}
for(const rows of byEmployee.values()){rows.sort((a,b)=>a.start-b.start||a.end-b.end);let furthest=null;for(const r of rows){if(furthest&&r.start<furthest.end){add(r.x,"Overlapping employee shifts","critical");add(furthest.x,"Overlapping employee shifts","critical")}if(!furthest||r.end>furthest.end)furthest=r}}
for(const a of groups.values()){if(!a.reasons.length)continue;a.critical=a.reasons.some(r=>r.severity==="critical");byStore.get(a.entry.store_id).items.push(a)}
for(const g of byStore.values())g.items.sort((a,b)=>Number(b.critical)-Number(a.critical)||b.start-a.start);
return byStore}
function summary(g){if(!g)return "Warnings unavailable";const n=g.items.length;return n?n+" shift"+(n===1?"":"s")+" flagged":"No shift warnings found"}
function tile(g){return '<span class="opExceptionSummary '+(g?.items.some(x=>x.critical)?'opExceptionCritical':g?.items.length?'opExceptionWarning':'')+'">'+escapeHTML(summary(g))+'</span>'}
function detail(g){if(!g)return '<div class="muted">Warnings unavailable.</div>';const n=g.items.length;
return '<details class="opExceptionDetails" '+(n?'open':'')+'><summary>Timeclock exceptions · '+escapeHTML(summary(g))+'</summary><p class="muted">Last '+LOOKBACK_DAYS+' days of available entries, plus any older open entries supplied by the dashboard. Informational only. Warnings do not block payroll calculations or exports.</p>'+(!n?'<p>No flagged shifts in available records.</p>':'<div class="opExceptionList">'+g.items.map(a=>'<div class="opExceptionItem"><strong class="'+(a.critical?'opExceptionCritical':'opExceptionWarning')+'">'+escapeHTML(a.name)+' · '+escapeHTML(finite(a.duration)?a.duration.toFixed(2)+' hrs':'Duration unavailable')+'</strong><div>'+escapeHTML(fmt(a.start,a.tz))+' – '+escapeHTML(fmt(a.end,a.tz))+'</div><div>'+escapeHTML(a.reasons.map(r=>r.label).join(' · '))+'</div></div>').join('')+'</div>')+'</details>'}
function paintTiles(root,groups){if(!root)return;for(const t of root.querySelectorAll(".opStoreQuickTile[data-store],.mgPeriodTile[data-store],.opPeriodTile[data-store]")){const old=t.querySelector(".opExceptionSummary");if(old)old.remove();const link=t.querySelector(".opStoreQuickOpen,.opTileLinkHint");if(link)link.insertAdjacentHTML("afterend",tile(groups.get(t.dataset.store)));else t.insertAdjacentHTML("beforeend",tile(groups.get(t.dataset.store)))}}

function clockLabel(v){const m=/^(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/.exec(String(v??""));if(!m||+m[1]>23||+m[2]>59||+(m[3]||0)>59)return null;const h=+m[1];return (h%12||12)+":"+m[2]+(m[3]&&m[3]!=="00"?":"+m[3]:"")+" "+(h<12?"AM":"PM")}
function scheduleHtml(store,rows,unavailable=false){const days=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"],by=new Map((rows||[]).filter(x=>x.store_id===store.id).map(x=>[Number(x.weekday),x]));return '<span class="opStoreSchedule"><span class="opScheduleTitle">Store Operating Hours</span>'+days.map((d,i)=>{const r=by.get((i+1)%7),a=clockLabel(r?.open_time),b=clockLabel(r?.close_time),overnight=a&&b&&String(r.close_time)<=String(r.open_time),label=unavailable?"Unavailable":!r?"Not configured":r.closed?"Closed":a&&b?a+" – "+b+(overnight?" (+1 day)":""):"Not configured";return '<span class="opScheduleRow"><span>'+d+'</span><span>'+escapeHTML(label)+'</span></span>'}).join("")+'<span class="opScheduleZone">'+escapeHTML(store.timezone||"Time zone not configured")+'</span></span>'}
async function paintHours(root,sb,stores){if(!root||!stores?.length)return;const by=new Map(stores.map(s=>[s.id,s]));const tiles=[...root.querySelectorAll(".opStoreQuickTile[data-store],.mgPeriodTile[data-store],.opPeriodTile[data-store]")].filter(t=>by.has(t.dataset.store));if(!tiles.length)return;let rows=[],failed=false;try{for(let i=0;i<stores.length;i+=100){const {data,error}=await sb.from("store_hours").select("store_id,weekday,open_time,close_time,closed").in("store_id",stores.slice(i,i+100).map(s=>s.id)).limit(700);if(error)throw error;rows.push(...(data||[]))}}catch{failed=true}for(const t of tiles){if(!t.isConnected)continue;t.querySelector(".opStoreSchedule")?.remove();t.insertAdjacentHTML("beforeend",scheduleHtml(by.get(t.dataset.store),rows,failed))}}

const style=document.createElement("style");style.textContent=".opStoreQuickTile .opStoreQuickOpen{display:block!important;visibility:visible!important;opacity:1!important;flex-shrink:0;line-height:1.4;white-space:normal!important;color:var(--op-accent,#2563eb)!important}.opExceptionSummary{display:block!important;font-size:12px;font-weight:700;margin-top:5px;color:var(--color-text-secondary,#64748b)}.opExceptionCritical{color:#b91c1c!important}.opExceptionWarning{color:#a16207!important}.opExceptionDetails{margin:12px 0;padding:14px;border:1px solid var(--color-border-soft,#d1d5db);border-radius:12px}.opExceptionDetails summary{cursor:pointer;font-weight:700}.opExceptionList{display:grid;gap:8px;max-height:440px;overflow:auto}.opExceptionItem{font-size:13px;padding:8px;border-bottom:1px solid var(--color-border-soft,#e5e7eb);overflow-wrap:anywhere}.opExceptionItem strong{display:block}";style.textContent+=".opStoreSchedule{display:grid;gap:5px;margin-top:8px;padding-top:10px;border-top:1px solid var(--color-border-soft,#e5e7eb);text-align:left;font-size:12px;font-weight:400;line-height:1.4}.opScheduleTitle{font-weight:750;margin-bottom:3px}.opScheduleRow{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}.opScheduleRow>span:last-child{font-weight:600}.opScheduleZone{font-size:11px;opacity:.8;margin-top:4px}";document.head.appendChild(style);
window.onePointShiftExceptions={collect,summary,tile,detail,paintTiles,paintHours,scheduleHtml,LOOKBACK_DAYS};
})();