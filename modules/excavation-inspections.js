import { pausedOnDate } from "./site-automation.js?v=83.48";
// DGS V83.60. Based on the company's Excavation inspection sheet (Rev 2).
// All reads/writes go through authenticated server RPCs; controls are not security boundaries.
const esc = v => String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const CHECKLIST = [
 [6,"Have the sides been battered to an angle that suits the ground conditions? If no: STOP WORK. Go to Question 13.",["Yes","No","N/A"]],
 [7,"Does the excavation require any additional support, e.g. trench box or sheet pile? If yes: STOP WORK. Go to Question 13.",["Yes","No"]],
 [8,"Does anyone have to enter the excavation?",["Yes","No"]],
 [9,"If yes to Q8, is there a safe way to access and egress? If no: STOP WORK. Go to Question 13.",["Yes","No","N/A"]],
 [10,"Is edge protection in place, e.g. fencing or bunds? If no: STOP WORK. Go to Question 13.",["Yes","No"]],
 [11,"Is dewatering needed? Are there environmental considerations?",["Yes","No"]],
 [12,"Is there good housekeeping in and around the excavation? If no: STOP WORK. Go to Question 13.",["Yes","No"]],
 [13,"Are remedial actions required?",["Yes","No"]],
 [14,"Have any previous required actions been completed? If no: STOP WORK. Go to Question 13.",["Yes","No","N/A"]]
];
const isIsoDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||"")&&!Number.isNaN(Date.parse(v+"T00:00:00Z"));
export const dateText=v=>isIsoDate(v)?v.split("-").reverse().join("/"):"—";
const stamp=v=>v?new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",dateStyle:"medium",timeStyle:"short"}).format(new Date(v)):"—";
const ukDate=v=>{const parts=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(v)).map(p=>[p.type,p.value]));return parts.year+"-"+parts.month+"-"+parts.day;};
const ukTime=()=>new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date());
const shift=(v,n)=>{const d=new Date(v+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
const minDate=(a,b)=>a<b?a:b,maxDate=(a,b)=>a>b?a:b;
export function reportDays(report){
 const e=report.excavation,first=maxDate(report.from,e.started_on),end=minDate(report.to,e.closed_at?ukDate(e.closed_at):report.today);
 if(!isIsoDate(first)||!isIsoDate(end)||first>end)return [];
 const byDay=new Map();
 for(const r of report.records||[]){if(!byDay.has(r.inspection_date))byDay.set(r.inspection_date,[]);byDay.get(r.inspection_date).push(r);}
 const dates=[];
 for(let day=first;day<=end&&dates.length<366;day=shift(day,1)){
   const records=byDay.get(day)||[],primary=records.find(r=>r.entry_type==="daily");
   const latest=records.slice().sort((a,b)=>String(b.submitted_at).localeCompare(String(a.submitted_at)))[0];
   dates.push({day,records,status:primary?(latest?.status==="site_closed"?"site_closed":"inspected"):pausedOnDate(e.pause_periods,day)?"paused":day===report.today&&!e.closed_at?"outstanding":"missed"});
 }
 return dates;
}
// Missing days are derived from real daily records, not a weekday assumption.
export function missingInspectionDates(excavation,today,from,to,rows){
 const records=rows.filter(r=>r.excavation_id===excavation.id&&r.entry_type==="daily");
 return reportDays({excavation,today,from,to:minDate(to,shift(today,-1)),records}).filter(day=>day.status==="missed").map(day=>day.day);
}
export function siteClosedPayload(excavation,date,reason,requestId){
 return {p_id:excavation.id,p_revision:excavation.revision,p_request_id:requestId,p_date:date,p_status:"site_closed",p_entry_type:"daily",p_time:null,p_reason:reason,p_answers:{},p_remedial:"",p_taken:"",p_further:"",p_signature:null,p_confirm:true};
}
// Save in sequence using the existing audited, immutable, duplicate-safe RPC.
export async function saveSelectedClosures(excavation,dates,reason,submit,makeId=()=>crypto.randomUUID(),progress=()=>{}){
 const saved=[];
 for(const date of [...new Set(dates)].sort()){
   progress(saved.length+1,date);
   try{const payload=siteClosedPayload(excavation,date,reason,makeId());if(await submit(payload)!==payload.p_request_id)throw Error("The server did not confirm this record.");saved.push(date);}
   catch(error){return {saved,failed:date,error};}
 }
 return {saved,failed:null,error:null};
}
// A single rule set drives unsafe-answer validation, inline warnings and reports.
const STOP_WORK_RESPONSES=Object.freeze({6:"No",7:"Yes",9:"No",10:"No",12:"No",14:"No"});
export function isStopWorkResponse(question,answer){return STOP_WORK_RESPONSES[Number(question)]===answer&&Boolean(answer);}
export function adverseAnswers(a){return Object.keys(STOP_WORK_RESPONSES).some(q=>isStopWorkResponse(q,a?.[q]?.answer));}
const STOP_WORK_ITEMS=Object.freeze({
 6:"Excavation sides / battering not suitable",
 7:"Additional support required",
 9:"No safe access or egress",
 10:"Edge protection not in place",
 12:"Poor housekeeping",
 14:"Previous required actions incomplete"
});
const INLINE_STOP_WARNINGS=Object.freeze(Object.fromEntries(Object.entries(STOP_WORK_ITEMS).map(([n,description])=>[n,"STOP WORK — "+description+". Go to Question 13 and record remedial actions before work proceeds."])));
export function remedialItems(answers){
 return Object.keys(STOP_WORK_RESPONSES).filter(n=>isStopWorkResponse(n,answers?.[n]?.answer)).map(n=>({number:Number(n),label:STOP_WORK_ITEMS[n],response:answers[n].answer,comment:String(answers[n].comment||"").trim()}));
}
// Build the legacy report fields from the signed answers instead of asking
// the inspector to enter the same hazard and further action twice.
// Full comments remain intact in the signed checklist and report.
export function inspectionActionFields(answers,taken=""){
 if(answers?.[13]?.answer!=="Yes")return {p_remedial:"",p_taken:"",p_further:""};
 const items=remedialItems(answers),further=String(answers[13].comment||"").trim();
 const hazard=items.length?items.map(i=>"Q"+i.number+" — "+i.label+" ("+i.response+")").join("\n")+"\nSee signed question comments for details.":further;
 return {p_remedial:hazard,p_taken:String(taken||"").trim(),p_further:further};
}
function remedialSummary(answers,live=false){
 const items=remedialItems(answers);
 if(!items.length)return '<p class="ei-muted">No stop-work items recorded.'+(live?" Record any other remedial action in Question 13.":"")+"</p>";
 return '<ul class="ei-remedial-items">'+items.map(item=>'<li><b>Question '+item.number+' — '+esc(item.label)+' ('+esc(item.response)+')</b><div>'+esc(item.comment||(live?"Comment required":"No comment recorded"))+'</div></li>').join("")+'</ul>';
}
const inlineStopWarning=n=>INLINE_STOP_WARNINGS[n]?'<p class="ei-warning" data-stop-question="'+n+'" hidden role="alert">'+esc(INLINE_STOP_WARNINGS[n])+'</p>':"";
const stopWorkText=a=>a?.[7]?.answer==="Yes"?"STOP WORK — additional support required (Question 7). Review remedial actions and do not proceed while unsafe.":"STOP WORK / review hazards — adverse responses recorded. Review remedial actions; this is not authorisation to continue work.";
const statusLabel={inspected:"Inspection recorded",site_closed:"Site closed",paused:"Routine tasks paused – no daily record",outstanding:"Outstanding today",missed:"Missed / no record"};
const statusClass={inspected:"ei-ok",site_closed:"ei-neutral",paused:"ei-neutral",outstanding:"ei-alert",missed:"ei-alert"};
const badge=s=>'<span class="ei-badge '+(statusClass[s]||"ei-neutral")+'">'+esc(statusLabel[s]||s)+'</span>';
const yesNo=(name,value,options=["Yes","No"])=>'<select name="'+esc(name)+'" required><option value="">Select…</option>'+options.map(x=>'<option '+(x===value?'selected':'')+'>'+esc(x)+'</option>').join("")+'</select>';
const field=(name,label,value="",type="text",max=200,required=false)=>'<label class="ei-field">'+esc(label)+(type==="textarea"?'<textarea name="'+name+'" rows="3" maxlength="'+max+'" '+(required?'required':'')+'>'+esc(value)+'</textarea>':'<input type="'+type+'" name="'+name+'" value="'+esc(value)+'" maxlength="'+max+'" '+(required?'required':'')+'>')+'</label>';
const detail=(k,v)=>'<div><b>'+esc(k)+'</b><span>'+esc(v||"—")+'</span></div>';
const action=(label,attrs="",className="primary")=>'<button type="button" class="btn '+className+'" '+attrs+'>'+esc(label)+'</button>';
const sigOk=v=>typeof v==="string"&&v.length<=300000&&/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(v);
export const PHOTO_LIMITS={perQuestion:3,total:18,perPhotoChars:300000,totalChars:3000000};
export const photoOk=v=>typeof v==="string"&&v.length<=PHOTO_LIMITS.perPhotoChars&&v.length>=150&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(v);
const questionPhotos=a=>Array.isArray(a?.photos)?a.photos.filter(photoOk):[];
export function commentRequired(question,answer){
 const q=Number(question);
 if(q===8)return false;
 return [7,11,13].includes(q)?answer==="Yes":answer==="No";
}
// An assigned follow-up is not complete at inspection time. Immediate safety
// actions still need to be recorded when an adverse answer requires them.
export function inspectorActionRequired(answer,assigned,danger){return answer==="Yes"&&(!assigned||danger);}
const canManageExcavationActions=role=>["Admin","Super Admin"].includes(role);
const canReviewExcavationActions=role=>canManageExcavationActions(role)||["Manager","Ops Manager","Supervisor"].includes(role);
const assigneeOptions=users=>'<option value="">No follow-up assignment</option>'+users.filter(u=>["Manager","Ops Manager","Supervisor"].includes(u.role)).slice().sort((a,b)=>String(a.name).localeCompare(String(b.name),"en-GB",{numeric:true,sensitivity:"base"})||String(a.role).localeCompare(String(b.role))).map(u=>'<option value="'+esc(u.id)+'">'+esc(u.name)+' — '+esc(u.role)+'</option>').join("");
async function compressPhoto(file){
 if(!file||!file.type.startsWith("image/")||file.size>20*1024*1024)throw Error("Choose an image of up to 20 MB.");
 const url=URL.createObjectURL(file);
 try{
   const img=new Image();
   await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error("This image format could not be opened. Try JPEG or PNG."));img.src=url;});
   const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");
   if(!ctx||!img.naturalWidth||!img.naturalHeight)throw Error("Could not read this photo.");
   let max=1280;
   for(let attempt=0;attempt<6;attempt++){
     const factor=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));
     canvas.width=Math.max(1,Math.round(img.naturalWidth*factor));canvas.height=Math.max(1,Math.round(img.naturalHeight*factor));
     ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
     const photo=canvas.toDataURL("image/jpeg",0.75);
     if(photoOk(photo))return photo;
     max=Math.round(max*.72);
   }
   throw Error("Could not compress the photograph to the allowed size.");
 }finally{URL.revokeObjectURL(url);}
}
function photoPickers(n){
 return '<div class="ei-photo-actions"><label class="ei-photo-picker">Take photo<input type="file" accept="image/*" capture="environment" data-photo-input="'+n+'" aria-label="Take photo for question '+n+'"></label><label class="ei-photo-picker">Choose photos<input type="file" accept="image/*" multiple data-photo-input="'+n+'" aria-label="Choose photos for question '+n+'"></label></div><p class="ei-muted ei-photo-status" role="status" data-photo-status="'+n+'"></p><div class="ei-photos" data-photo-list="'+n+'"></div>';
}
const photoFigure=(src,n,i,printed=false,removable=false)=>{
 const title="Question "+n+" · Photo "+(i+1),img='<img src="'+esc(src)+'" alt="'+esc(title)+'">';
 return '<figure>'+(printed?img:'<button type="button" class="ei-photo-preview" data-open-photo aria-label="Enlarge '+esc(title)+'">'+img+'</button>')+'<figcaption>'+esc(title)+(removable?' <button type="button" class="btn danger" data-remove-photo="'+i+'">Remove</button>':"")+'</figcaption></figure>';
};
function reportPhotos(r,printed=false){
 const groups=CHECKLIST.map(([n,q])=>({n,q,photos:questionPhotos(r.answers?.[n])})).filter(g=>g.photos.length);
 if(!groups.length)return "";
 return '<section class="ei-evidence"><h3>Inspection photographs</h3>'+groups.map(g=>'<h4>Question '+g.n+' — '+esc(g.q)+'</h4><div class="ei-photos">'+g.photos.map((src,i)=>photoFigure(src,g.n,i,printed)).join("")+'</div>').join("")+'</section>';
}
const checklistBody=(r,remedial=false)=>CHECKLIST.filter(([n])=>remedial?n>=13:n<13).map(([n,q])=>{const a=r.answers?.[n]||{};return '<tr><td>'+n+'. '+esc(q)+'</td><td>'+esc(a.answer||"—")+'</td><td>'+esc(a.comment||"—")+(questionPhotos(a).length?'<div class="ei-muted">'+questionPhotos(a).length+' photo(s)</div>':"")+'</td></tr>'}).join("");
const setupDetails=(e,printed=false)=>'<div class="ei-details">'+detail("Project / site",e.site_name)+detail("Excavation reference / title",e.reference)+detail("Location of excavation",e.location)+detail("Adjacent property / structure / road / water",(e.adjacent||"—")+(e.adjacent_notes?": "+e.adjacent_notes:""))+detail("Description of works",e.works)+detail("Temporary Works Design",(e.tw_required||"—")+(e.tw_ref?": "+e.tw_ref:""))+(printed?detail("Report carried out for (name and address)",e.report_for):"")+detail("Manager",e.manager_name)+detail("Supervisor",e.supervisor_name)+'</div>';
const historyEvents=events=>events?.length?'<div class="ei-event-list">'+events.map(ev=>{
 const bef=ev.details?.before,after=ev.details?.after||ev.details||{};
 const change=ev.event_type==="closed"?"Closed: "+(after.close_reason||""):(ev.event_type==="created"?"Created": "Details / assignments updated")+(bef?" — previous manager "+bef.manager_name+"; previous supervisor "+bef.supervisor_name:"")+" — manager "+(after.manager_name||"—")+"; supervisor "+(after.supervisor_name||"—");
 return '<p><b>'+esc(stamp(ev.event_at))+'</b> · '+esc(ev.actor_name)+'<br>'+esc(change)+'</p>';
}).join("")+'</div>':"<p>No changes recorded.</p>";
const followUpDetails=r=>{
 const a=r.follow_up_action,signed=r.answers?.[13];
 if(!a&&!signed?.assigned_name)return "";
 return '<section class="ei-panel ei-follow-up"><h3>Question 13 — assigned corrective action</h3><div class="ei-details">'+detail("Assigned to",(a?.assigned_name||signed?.assigned_name||"—")+" ("+(a?.assigned_role||signed?.assigned_role||"—")+")")+detail("Corrective action",a?.action_text||signed?.comment)+detail("Follow-up status at report generation",a?.status==="completed"?"Completed":a?.status==="outstanding"?"Outstanding":"Assigned at submission")+(a?.status==="completed"?detail("Completed by",a.completed_name)+detail("Completed at",stamp(a.completed_at))+detail("Corrective action taken / completion note",a.completion_note):detail("Corrective action taken","Awaiting the assigned user’s completion record"))+'</div></section>';
};
const recordContent=(r,printed=false)=>'<div class="ei-record"><h3>'+esc(dateText(r.inspection_date))+(r.inspection_time?" · "+esc(r.inspection_time.slice(0,5))+" UK":"")+' — '+esc(r.entry_type==="additional"?"Additional inspection":statusLabel[r.status])+'</h3><p><b>'+esc(r.reason)+'</b> · Recorded by '+esc(r.inspector_name)+' ('+esc(r.inspector_role)+')<br>Submitted '+esc(stamp(r.submitted_at))+(ukDate(r.submitted_at)>r.inspection_date?" · Retrospective entry":"")+'</p>'+setupDetails(r.setup_snapshot||{},printed)+(r.status==="site_closed"?'<p>Site closed entry — no inspection recorded.</p>':'<p class="'+(adverseAnswers(r.answers||{})?"ei-warning":"ei-muted")+'">'+(adverseAnswers(r.answers||{})?esc(stopWorkText(r.answers||{})):"Inspection responses recorded; review any risks and actions below.")+'</p><div class="ei-table-wrap"><table class="ei-table"><thead><tr><th>Checklist — Rev 2</th><th>Response</th><th>Comment</th></tr></thead><tbody>'+checklistBody(r)+'</tbody></table></div><section class="ei-remedial-report"><h3>Remedial actions and follow-up</h3><h4>Items requiring remedial action</h4>'+remedialSummary(r.answers||{})+'<div class="ei-table-wrap"><table class="ei-table"><thead><tr><th>Remedial questions</th><th>Response</th><th>Comment</th></tr></thead><tbody>'+checklistBody(r,true)+'</tbody></table></div><div class="ei-details">'+detail("Remedial action / hazard",r.remedial_actions)+detail(r.answers?.[13]?.assigned_to?"Immediate action taken by inspector":"Action taken at inspection",r.actions_taken)+detail("Further action required",r.further_actions)+'</div>'+followUpDetails(r)+'</section><p><b>Inspector signature</b></p>'+(sigOk(r.signature)?'<img class="ei-signature-image" alt="Inspector signature" src="'+esc(r.signature)+'">':'<p>Signature unavailable.</p>')+reportPhotos(r,printed))+'</div>';
const PRINT_CSS=`.ei-check-panels{display:grid;gap:14px}.ei-section-heading{margin:0 0 12px!important}.ei-remedial-section{border-color:#bfd3c4}.ei-remedial-summary{margin:12px 0;padding:12px;border:1px solid #d5e1d9;border-radius:8px;background:#f7faf7}.ei-remedial-summary h4,.ei-remedial-report h4{margin:0 0 8px}.ei-remedial-items{padding-left:22px;margin:8px 0;display:grid;gap:8px}.ei-remedial-items li{padding:5px 0;overflow-wrap:anywhere;break-inside:avoid}.ei-remedial-items li b{color:#922727}.ei-remedial-items li div{white-space:pre-wrap;margin-top:4px}.ei-remedial-report{margin-top:16px}.ei-remedial-report h3,.ei-remedial-report h4{break-after:avoid}body{font:14px Arial,sans-serif;color:#17251d;margin:24px}h1,h2,h3{color:#0f3b2c}h1{font-size:25px}h2{font-size:19px}h3{font-size:16px}.ei-details{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:12px 0}.ei-details div{border:1px solid #ddd;padding:7px;overflow-wrap:anywhere;white-space:pre-wrap}.ei-details b{display:block;margin-bottom:4px;color:#37594a}.ei-table{width:100%;border-collapse:collapse;margin:12px 0;table-layout:auto}.ei-table th,.ei-table td{border:1px solid #bbb;padding:7px;text-align:left;vertical-align:top;overflow-wrap:anywhere;white-space:pre-wrap}.ei-table th{background:#e8f2eb}.ei-record{break-before:page}.ei-record h3{break-after:avoid}.ei-signature-image{max-width:300px;max-height:100px;border:1px solid #bbb}.ei-warning{color:#932020;font-weight:bold}.ei-event-list p{white-space:pre-wrap;overflow-wrap:anywhere}.ei-photos{display:block;margin:8px 0 12px}.ei-photos figure{margin:0 0 14px;width:588px;max-width:100%;break-inside:avoid;page-break-inside:avoid}.ei-photos img{display:block;width:auto;height:auto;max-width:100%;max-height:468px;object-fit:contain;border:1px solid #cbd5ce;padding:3px;box-sizing:border-box}.ei-photos figcaption{font-size:10px;color:#52665a;margin-top:5px}.ei-evidence h3,.ei-evidence h4{break-after:avoid}.ei-print-logo{width:72px;height:auto;float:right;margin:0 0 8px 12px}.print-control{position:sticky;top:0;padding:10px;background:white}tr{break-inside:avoid}thead{display:table-header-group}@page{size:A4;margin:13mm}@media print{body{margin:0;font-size:11px}.print-control{display:none}.ei-record{break-before:page}body.ei-single .ei-record{break-before:auto}.ei-details{gap:5px}.ei-table td,.ei-table th{padding:4px}}@media print{body.ei-selected .ei-selected-entry+.ei-selected-entry{break-before:page;page-break-before:always}body.ei-selected .ei-record{break-before:auto;page-break-before:auto}}.ei-selected-entry+.ei-selected-entry{margin-top:26px}.ei-selected-entry .ei-print-heading{border-bottom:2px solid #168447;padding-bottom:10px;margin-bottom:10px}.ei-selected-entry .ei-print-heading h1{font-size:21px;margin:0 0 5px}.ei-selected-entry .ei-print-heading h2{margin:0 0 5px}.ei-selected-entry .ei-print-heading p{font-size:11px;color:#52665a;margin:3px 0}.ei-selected-entry .ei-record h3{margin:8px 0}.ei-selected-entry .ei-follow-up{break-inside:avoid}.ei-photos figure{max-width:100%}@media print{.ei-selected-entry+.ei-selected-entry{margin-top:0}}@media screen and (max-width:760px){body{margin:12px;overflow-wrap:anywhere}h1{font-size:21px}h2{font-size:18px}.ei-details{grid-template-columns:minmax(0,1fr)}.ei-table{table-layout:fixed;font-size:12px}.ei-table td,.ei-table th{padding:5px;white-space:normal;overflow-wrap:anywhere}.ei-signature-image{max-width:100%}.ei-print-logo{max-width:56px}.print-control button{font:inherit;min-height:44px;padding:10px 14px;border:1px solid #74897c;border-radius:8px;color:#17452f;background:#fff;cursor:pointer}.ei-photos img{max-width:100%;height:auto}.ei-photos figure{width:100%}}`;
export function printableReport(report,onlyId=null,logoUrl=""){
 const days=reportDays(report),e=report.excavation,selected=onlyId?report.records.filter(r=>r.id===onlyId):days.flatMap(d=>d.records);
 if(onlyId&&!selected.length)throw Error("Inspection not found in the report.");
 const title=onlyId?"Excavation Inspection":"Excavation Inspection — date range report";
 const brandLogo=/^https?:\/\//i.test(logoUrl)?'<img class="ei-print-logo" alt="DGS logo" src="'+esc(logoUrl)+'">':"";
 const summary=onlyId?"":'<h2>Calendar record</h2><table class="ei-table"><thead><tr><th>Date</th><th>Daily status</th><th>Entries</th></tr></thead><tbody>'+days.map(d=>'<tr><td>'+esc(dateText(d.day))+'</td><td>'+esc(statusLabel[d.status])+'</td><td>'+d.records.length+'</td></tr>').join("")+'</tbody></table>';
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+'</title><style>'+PRINT_CSS+'</style></head><body class="'+(onlyId?'ei-single':'ei-range')+'"><div class="print-control"><button onclick="window.print()">Print / Save as PDF</button></div>'+brandLogo+'<h1>Dynamic Ground Solutions</h1><h2>'+esc(title)+'</h2><p>Rev 2 checklist · '+esc(dateText(onlyId?selected[0].inspection_date:report.from))+' to '+esc(dateText(onlyId?selected[0].inspection_date:report.to))+'</p>'+(onlyId?"":setupDetails(e,true))+(e.closed_at?'<p><b>Closed by '+esc(e.closed_name)+'</b> · '+esc(stamp(e.closed_at))+'<br>'+esc(e.close_reason)+'</p>':'<p>Register status: Live</p>')+summary+(onlyId?"":'<h2>Assignment / setup history</h2>'+historyEvents(report.events))+selected.map(r=>recordContent(r,true)).join("")+'</body></html>';
}
export function printableSelectedReport(records,logoUrl=""){
 if(!Array.isArray(records)||!records.length)throw Error("Select at least one inspection.");
 const logo=/^https?:\/\//i.test(logoUrl)?'<img class="ei-print-logo" alt="DGS logo" src="'+esc(logoUrl)+'">':"";
 const generated=stamp(new Date());
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Excavation Inspection Report</title><style>'+PRINT_CSS+'</style></head><body class="ei-selected"><div class="print-control"><button onclick="window.print()">Print / Save as PDF</button></div>'+records.map(r=>'<section class="ei-selected-entry"><header class="ei-print-heading">'+logo+'<h1>Dynamic Ground Solutions</h1><h2>Excavation Inspection Report</h2><p>Rev 2 checklist · Generated '+esc(generated)+'</p></header>'+recordContent(r,true)+'</section>').join("")+'</body></html>';
}
export function historyOutcome(row){
 if(row.status==="site_closed")return {label:"Site closed",tone:"ei-neutral"};
 if(row.stop_work)return {label:"Stop work / review",tone:"ei-alert"};
 return {label:"Inspection recorded",tone:"ei-ok"};
}
export async function readExcavationActions(supabase,{mine=true,recordId=null}={}){
 const {data,error}=await supabase.rpc("dgs_excavation_actions_v838",{p_mine:mine,p_record_id:recordId});
 if(error)throw error;
 if(!Array.isArray(data))throw Error("Unexpected excavation corrective action response.");
 return data;
}
export async function readExcavationTasks(supabase){
 const {data,error}=await supabase.rpc("dgs_excavation_tasks_v835");
 if(error)throw error;
 if(!Array.isArray(data))throw Error("Unexpected excavation task response.");
 return data;
}
function signaturePad(canvas){
 let ink=false,active=false,last=null;const ctx=canvas.getContext("2d");ctx.strokeStyle="#17251d";ctx.fillStyle="#17251d";ctx.lineWidth=3;ctx.lineCap="round";ctx.lineJoin="round";
 const point=e=>{const b=canvas.getBoundingClientRect();return {x:(e.clientX-b.left)*canvas.width/b.width,y:(e.clientY-b.top)*canvas.height/b.height}};
 canvas.addEventListener("pointerdown",e=>{if(e.button!==0)return;e.preventDefault();canvas.setPointerCapture(e.pointerId);last=point(e);active=true;ctx.beginPath();ctx.arc(last.x,last.y,1.5,0,Math.PI*2);ctx.fill();ink=true;});
 canvas.addEventListener("pointermove",e=>{if(!active)return;e.preventDefault();const p=point(e);ctx.beginPath();ctx.moveTo(last.x,last.y);ctx.lineTo(p.x,p.y);ctx.stroke();last=p;});
 for(const event of ["pointerup","pointercancel","lostpointercapture"])canvas.addEventListener(event,()=>{active=false;last=null});
 return {clear(){ctx.clearRect(0,0,canvas.width,canvas.height);ink=false;},value(){return ink?canvas.toDataURL("image/png"):"";}};
}
const CSS=`
.ei-check-panels{display:grid;gap:14px}.ei-section-heading{margin:0 0 12px!important}.ei-remedial-section{border-color:#bfd3c4}.ei-remedial-summary{margin:12px 0;padding:12px;border:1px solid #d5e1d9;border-radius:8px;background:#f7faf7}.ei-remedial-summary h4,.ei-remedial-report h4{margin:0 0 8px}.ei-remedial-items{padding-left:22px;margin:8px 0;display:grid;gap:8px}.ei-remedial-items li{padding:5px 0;overflow-wrap:anywhere;break-inside:avoid}.ei-remedial-items li b{color:#922727}.ei-remedial-items li div{white-space:pre-wrap;margin-top:4px}.ei-remedial-report{margin-top:16px}.ei-remedial-report h3,.ei-remedial-report h4{break-after:avoid}

.ei-report-filters{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.ei-report-table{min-width:650px}.ei-report-table th,.ei-report-table td{vertical-align:middle}
.ei-report-table input[type="checkbox"]{accent-color:#168447;width:16px;height:16px;cursor:pointer;margin:0}
.ei-report-table th:first-child{white-space:nowrap}.ei-report-table th label{display:flex;gap:6px;align-items:center}
.ei-report-table td .ei-badge{white-space:normal}.ei-report-actions{margin-top:12px}
@media(max-width:650px){.ei-report-filters{grid-template-columns:1fr}}

.ei-wrap .btn.ei-outline{border:1px solid #b9c9bf !important}
.ei-wrap .btn.danger.ei-outline,.ei-wrap .btn.ei-action-count{background:#fce8e7 !important;border:1px solid #e4b9b9 !important;color:#922727 !important}
.ei-wrap .ei-register-row{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center}
.ei-register-row>.ei-actions{justify-content:flex-end}
@media(max-width:650px){.ei-wrap .ei-register-row{grid-template-columns:1fr;align-items:start}.ei-register-row>.ei-actions{justify-content:flex-start}}
.ei-missing-list{display:grid;gap:0;margin:12px 0}
.ei-missing-row{display:flex;justify-content:space-between;align-items:center;gap:12px;border-bottom:1px solid #d5e1d9;padding:10px 0;flex-wrap:wrap}
.ei-missing-row label,.ei-missing-select-all{display:flex;gap:9px;align-items:center;font-weight:600;cursor:pointer}
.ei-missing-row input,.ei-missing-select-all input{width:17px;height:17px;accent-color:#168447}
.ei-missing-fields{margin-top:12px}
.ei-missing-fields .ei-check{margin-top:12px}
.ei-wrap{display:grid;gap:15px;color:#17251d}.ei-wrap .btn{width:auto;white-space:normal;line-height:1.35;min-height:36px}.ei-toolbar,.ei-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.ei-toolbar{justify-content:space-between}.ei-wrap h2,.ei-wrap h3{margin:0}.ei-panel,.ei-record{border:1px solid #d5e1d9;background:#fff;border-radius:10px;padding:14px;min-width:0}.ei-grid,.ei-details{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}.ei-details{margin:12px 0}.ei-details div{min-width:0;overflow-wrap:anywhere;white-space:pre-wrap}.ei-details b{display:block;color:#52665a;font-size:13px;margin-bottom:3px}.ei-details span{display:block}.ei-field{display:grid;gap:5px;font-weight:600;font-size:14px;min-width:0}.ei-field input,.ei-field select,.ei-field textarea{width:100%;box-sizing:border-box;padding:9px;border:1px solid #b9c9bf;border-radius:7px;font:inherit;min-width:0;max-width:100%}.ei-wide{grid-column:1/-1}.ei-muted{color:#52665a;font-size:13px}.ei-status:empty{display:none}.ei-status{margin:0;min-height:1em;font-size:14px;white-space:pre-wrap;overflow-wrap:anywhere}.ei-error,.ei-warning{color:#922727}.ei-warning{padding:10px;border:1px solid #e4b9b9;background:#fce8e7;border-radius:8px;font-weight:600}.ei-badge{display:inline-block;font-size:12px;font-weight:bold;border-radius:6px;padding:5px 8px;line-height:1.3}.ei-ok{background:#e1f3e6;color:#194b2d}.ei-alert{background:#fce8e7;color:#862c26}.ei-neutral{background:#edf1ee;color:#445b4d}.ei-list{display:grid;gap:10px}.ei-row{border-bottom:1px solid #d5e1d9;padding:12px 0;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center}.ei-row:last-child{border-bottom:0}.ei-row b{overflow-wrap:anywhere}.ei-row p{margin:4px 0;overflow-wrap:anywhere}.ei-table-wrap{overflow-x:auto}.ei-table{border-collapse:collapse;width:100%;font-size:13px}.ei-table th,.ei-table td{padding:8px;border:1px solid #d5e1d9;text-align:left;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere}.ei-table th{background:#edf4ef}.ei-question{padding:12px 0;border-bottom:1px solid #d5e1d9;display:grid;gap:8px}.ei-question p{margin:0;font-weight:600}.ei-qopts{display:flex;flex-wrap:wrap;gap:9px}.ei-qopts label{display:flex;align-items:center;gap:6px;padding:8px 14px;border:1px solid #b9c9bf;border-radius:8px;cursor:pointer}.ei-qopts label:has(input:checked){background:#e0f3e6;border-color:#168447;color:#14592e}.ei-qopts label.ei-stop-selected,.ei-qopts label:has(input[name="q7"][value="Yes"]:checked),.ei-qopts label:has(input:is([name="q6"],[name="q9"],[name="q10"],[name="q12"],[name="q14"])[value="No"]:checked){background:#fce8e7;border-color:#b72d25;color:#862c26;font-weight:600}.ei-qopts label.ei-stop-selected input,.ei-qopts label:has(input[name="q7"][value="Yes"]:checked) input,.ei-qopts label:has(input:is([name="q6"],[name="q9"],[name="q10"],[name="q12"],[name="q14"])[value="No"]:checked) input{accent-color:#b72d25}.ei-qopts input[type=radio]{margin:0;accent-color:#168447}.ei-qopts label.ei-stop-selected{background:#fce8e7;border-color:#b72d25;color:#862c26;font-weight:600}.ei-qopts label.ei-stop-selected input{accent-color:#b72d25}.ei-form footer{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:16px}.ei-wrap [hidden]{display:none!important}.ei-sign{display:block;width:100%;max-width:540px;height:140px;border:1px solid #aabdb1;border-radius:7px;background:#fff;touch-action:none}.ei-signature-image{max-width:100%;width:300px;object-fit:contain;height:100px;border:1px solid #ddd}.ei-wrap details{padding:10px 12px;border-radius:8px;border:1px solid #d5e1d9;margin:10px 0}.ei-wrap summary{cursor:pointer;font-weight:600;color:#176b43}.ei-event-list p{margin:10px 0;white-space:pre-wrap;overflow-wrap:anywhere}.ei-check{display:flex;align-items:flex-start;gap:8px;font-size:14px;font-weight:600}.ei-check input{flex:none;accent-color:#168447}.ei-filter{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.ei-date-row{display:flex;gap:8px;flex-wrap:wrap;align-items:end}.ei-date-row label{flex:1;min-width:130px}.ei-form-actions{justify-content:flex-end}.ei-note-text{white-space:pre-wrap;overflow-wrap:anywhere}.ei-report-record{margin-top:10px}.ei-photo-actions{display:flex;gap:8px;flex-wrap:wrap}.ei-photo-picker{position:relative;display:inline-flex;align-items:center;background:#168447;color:#fff;border-radius:7px;padding:8px 12px;font-weight:600;font-size:13px;min-height:34px;box-sizing:border-box;cursor:pointer;overflow:hidden}.ei-photo-picker:focus-within{outline:2px solid #0f3b2c;outline-offset:2px}.ei-photo-picker:has(input:disabled){opacity:.55;cursor:default}.ei-photo-picker input{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer}.ei-photos{display:grid;grid-template-columns:repeat(auto-fill,minmax(138px,1fr));gap:9px}.ei-photos figure{margin:0;border:1px solid #d5e1d9;border-radius:7px;padding:6px;min-width:0}.ei-photos img{width:100%;height:124px;object-fit:contain;background:#f4f6f4;display:block}.ei-photos figcaption{font-size:12px;margin-top:5px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:5px}.ei-photo-preview{display:block;width:100%;padding:0;border:0;background:none;cursor:zoom-in}.ei-photos figcaption .btn{font-size:12px;padding:4px 8px;min-height:30px}.ei-photo-status:empty{display:none}.ei-evidence h4{font-size:14px;margin:14px 0 8px}.ei-comment-required [data-comment-label],.ei-comment-required [data-taken-label]{color:#9d2c24}.ei-photo-dialog{max-width:min(92vw,960px);width:auto;border:0;border-radius:10px;padding:14px;color:#17251d;background:#fff}.ei-photo-dialog::backdrop{background:#000b}.ei-photo-dialog img{max-width:84vw;max-height:72vh;object-fit:contain;display:block;margin:10px auto}.ei-photo-dialog .ei-actions{justify-content:flex-end}.ei-photo-dialog a{display:inline-flex;text-decoration:none;align-items:center}.ei-photo-total{margin:10px 0 4px}@media(max-width:650px){.ei-grid,.ei-filter,.ei-details{grid-template-columns:1fr}.ei-row{grid-template-columns:1fr}.ei-panel{padding:11px}.ei-toolbar{align-items:flex-start}.ei-actions{max-width:100%}.ei-qopts label{padding:9px 13px}.ei-table{min-width:420px}.ei-table-wrap{max-width:100%}}`;
export function mountExcavationInspections(root,{supabase,profile,initialId=null,initialActionId=null,initialMissing=false,onBack}={}){
 if(typeof root==="string")root=document.querySelector(root);
 let destroyed=false,busy=false,dirty=false,seq=0,data=null,selected=null,lastReport=null,filter={site:"",status:"live",search:""};
 let historyFilters=null,historyRows=[],historySelection=new Set(),historyLoaded=false;
 const rpc=async(name,params={})=>{const {data,error}=await supabase.rpc(name,params);if(error)throw error;return data;};
 const message=(msg,error=false)=>{root.querySelectorAll("[data-ei-message]").forEach(el=>{el.textContent=msg;el.classList.toggle("ei-error",error);});};
 const guard=()=>!busy&&(!dirty||confirm("Leave without saving changes? Unsaved responses will be lost."));
 function frame(body){if(destroyed)return;root.innerHTML='<style>'+CSS+'</style><div class="ei-wrap"><p class="ei-status" role="status" aria-live="polite" data-ei-message></p>'+body+(body.startsWith('<form')?'<p class="ei-status" data-ei-message></p>':"")+'</div>';dirty=false;}
 function click(selector,fn){root.querySelector(selector)?.addEventListener("click",fn);}
 function all(selector,fn){root.querySelectorAll(selector).forEach(b=>b.addEventListener("click",()=>fn(b)));}
 function lock(form,on){busy=on;form.querySelectorAll("button, input, select, textarea").forEach(el=>{if(on){el.dataset.eiOldDisabled=el.disabled?"1":"0";el.disabled=true;}else{el.disabled=el.dataset.eiOldDisabled==="1";delete el.dataset.eiOldDisabled;}});}
 function bindPhotoPreviews(host){
   host.querySelectorAll("[data-open-photo]").forEach(button=>button.onclick=()=>{
     const src=button.querySelector("img")?.getAttribute("src");
     if(!photoOk(src))return;
     const dlg=document.createElement("dialog");dlg.className="ei-photo-dialog";
     dlg.innerHTML='<div class="ei-toolbar"><b>'+esc(button.querySelector("img")?.alt||"Inspection photo")+'</b><button type="button" class="btn secondary" data-photo-close>Close</button></div><img src="'+esc(src)+'" alt="Inspection photograph"><div class="ei-actions"><a class="btn primary" download="excavation-inspection-photo.jpg" href="'+esc(src)+'">Download photo</a></div>';
     root.querySelector(".ei-wrap").append(dlg);
     dlg.querySelector("[data-photo-close]").onclick=()=>dlg.close();
     dlg.addEventListener("close",()=>dlg.remove(),{once:true});dlg.showModal();
   });
 }
 function errorText(e){return e?.message||"Something went wrong. Please try again."}
 async function load(){
   const token=++seq,latest=await rpc("dgs_excavation_register_v835");
   if(destroyed||token!==seq)return false;
   if(!Array.isArray(latest?.excavations)||!isIsoDate(latest.today))throw Error("Unexpected register response.");
   data=latest;return true;
 }
 async function refreshAfterWrite(id,success,missingRange=null){
   if(destroyed)return;
   try{if(await load()){
     const e=data.excavations.find(x=>x.id===id);
     if(missingRange&&e?.can_inspect)await openMissingDays(e,missingRange,success);
     else{await openDetail(id,true);message(success);}
   }}
   catch(error){if(!destroyed){frame('<h2>'+esc(success)+'</h2><p>The server confirmed the save, but the register could not refresh.</p>'+action("Reload register","data-reload"));click("[data-reload]",()=>refreshRegister());message(errorText(error),true);}}
 }
 function renderRegister(){
   if(!data||destroyed)return;selected=null;lastReport=null;
   const sites=[...new Map(data.excavations.map(e=>[e.site_id,e.site_name])).entries()].sort((a,b)=>a[1].localeCompare(b[1],"en-GB",{numeric:true}));
   frame('<div class="ei-toolbar"><div><h2>Excavation inspection register</h2><p class="ei-muted">Live excavations, daily records and closed-out history. <span class="ei-muted">V83.60</span></p></div><div class="ei-actions">'+action("← DGS App Dashboard","data-back","secondary")+action("+ New excavation","data-new")+action("Create report","data-reports")+(canReviewExcavationActions(profile.role)?action("Corrective actions (loading…)","data-actions","danger ei-action-count"):"")+'</div></div><div class="ei-panel"><div class="ei-filter"><label class="ei-field">Status<select data-status-filter><option value="live">Live</option><option value="closed">Closed</option><option value="all">All</option></select></label><label class="ei-field">Site<select data-site-filter><option value="">All sites</option>'+sites.map(([id,n])=>'<option value="'+esc(id)+'">'+esc(n)+'</option>').join("")+'</select></label><label class="ei-field">Search<input type="search" data-search placeholder="Reference or location" value="'+esc(filter.search)+'"></label></div><div data-register-list class="ei-list"></div></div><p class="ei-muted">A daily reminder is not a substitute for inspection by a competent person at the start of every working shift and after relevant events. Use additional inspections when needed.</p>');
   const st=root.querySelector("[data-status-filter]"),site=root.querySelector("[data-site-filter]"),q=root.querySelector("[data-search]");st.value=filter.status;site.value=filter.site;
   const draw=()=>{
     const query=q.value.trim().toLowerCase();filter={status:st.value,site:site.value,search:q.value};
     const matching=data.excavations.filter(e=>(st.value==="all"||(st.value==="closed")===!!e.closed_at)&&(!site.value||e.site_id===site.value)&&(!query||[e.reference,e.site_name,e.location,e.manager_name,e.supervisor_name].some(x=>String(x).toLowerCase().includes(query))));
     const host=root.querySelector("[data-register-list]");
     host.innerHTML=matching.length?matching.map(e=>'<article class="ei-row ei-register-row"><div><b>'+esc(e.reference)+' — '+esc(e.site_name)+'</b><p class="ei-muted">'+esc(e.location)+'</p><p>Manager: '+esc(e.manager_name)+' · Supervisor: '+esc(e.supervisor_name)+'</p><div class="ei-actions">'+(e.closed_at?'<span class="ei-badge ei-neutral">Closed</span>':badge(e.today_status))+(e.automation_paused&&e.today_status!=="paused"?'<span class="ei-badge ei-neutral">Routine tasks paused</span>':"")+(e.missed_days?'<span class="ei-badge ei-alert">'+e.missed_days+' earlier missing day'+(e.missed_days===1?'':'s')+'</span>':'')+'</div>'+(!e.closed_at&&(!e.manager_eligible||!e.supervisor_eligible)?'<p class="ei-warning">Assignment needs attention — one or more assignees no longer have an eligible account.</p>':'')+'</div><div class="ei-actions">'+action(e.can_edit?"View / edit":"View / reports",'data-view="'+esc(e.id)+'"',"secondary ei-outline")+(e.can_close?action("Close excavation",'data-close-row="'+esc(e.id)+'"',"danger ei-outline"):"")+(e.can_inspect&&e.missed_days?action("Review missing days ("+e.missed_days+")",'data-missing-row="'+esc(e.id)+'"',"danger ei-outline"):"")+(e.can_inspect?action(e.today_status==="outstanding"?"Record today":"Add inspection",'data-day="'+esc(e.id)+'"'):"")+'</div></article>').join(""):'<p class="ei-muted">No excavations match these filters.</p>';
     all("[data-view]",b=>openDetail(b.dataset.view));all("[data-day]",b=>openDay(b.dataset.day,data.today));
     all("[data-close-row]",b=>{const e=data.excavations.find(x=>x.id===b.dataset.closeRow);if(e)openClose(e);});
     all("[data-missing-row]",b=>{const e=data.excavations.find(x=>x.id===b.dataset.missingRow);if(e&&guard())openMissingDays(e);});
   };
   st.onchange=draw;site.onchange=draw;q.oninput=draw;draw();
   click("[data-back]",()=>onBack?.());click("[data-new]",()=>openEditor(null));click("[data-actions]",()=>openActions());click("[data-reports]",()=>openReportHistory());
   const countButton=root.querySelector("[data-actions]");
   if(countButton){
     // Same scope as the actions list: personal for manager/supervisor, all for admins.
     readExcavationActions(supabase,{mine:!canManageExcavationActions(profile.role)}).then(rows=>{
       if(!destroyed&&countButton.isConnected)countButton.textContent="Corrective actions ("+rows.length+" outstanding)";
     }).catch(()=>{if(!destroyed&&countButton.isConnected)countButton.textContent="Corrective actions (count unavailable)";});
   }
 }
 async function refreshRegister(msg=""){
   try{if(await load()){renderRegister();message(msg);}}catch(e){message(errorText(e),true);}
 }
 async function selectedRecords(ids){
   if(!ids.length)throw Error("Select at least one inspection.");
   const rows=await rpc("dgs_excavation_selected_report_v840",{p_ids:ids});
   if(!Array.isArray(rows)||rows.length!==ids.length)throw Error("Not all selected reports were returned. Reload inspections.");
   const byId=new Map(rows.map(r=>[r.id,r]));
   if(ids.some(id=>!byId.has(id)))throw Error("Not all selected reports were returned. Reload inspections.");
   return ids.map(id=>byId.get(id));
 }
 async function presentSelectedPrint(w,records){
   const html=printableSelectedReport(records,new URL("assets/dgs-logo.webp",document.baseURI).href);
   w.document.open();w.document.write(html);w.document.close();
   // Match PUWER/site inspection printing: wait for embedded evidence to load
   // before requesting the print dialog. Keep the manual print button as a fallback.
   const images=[...w.document.images];
   let timer;
   const ready=await Promise.race([
     Promise.all(images.map(img=>img.complete?Promise.resolve(img.naturalWidth>0):new Promise(resolve=>{img.addEventListener("load",()=>resolve(true),{once:true});img.addEventListener("error",()=>resolve(false),{once:true});}))).then(results=>results.every(Boolean)),
     new Promise(resolve=>{timer=setTimeout(()=>resolve(false),8000);})
   ]);
   clearTimeout(timer);
   if(w.closed)return;
   if(ready&&!destroyed){try{w.focus();w.print();}catch(error){/* Manual print button remains available. */}}
 }
 function renderReportHistory(){
   if(destroyed)return;
   selected=null;lastReport=null;
   const sites=[...new Map(data.excavations.map(e=>[e.site_id,e.site_name])).entries()].sort((a,b)=>String(a[1]).localeCompare(String(b[1]),"en-GB",{numeric:true,sensitivity:"base"}));
   frame('<div class="ei-toolbar"><h2>Create inspection report</h2><div class="ei-actions">'+action("Back to register","data-return","secondary")+action("← DGS App Dashboard","data-dashboard","secondary")+'</div></div><div class="ei-panel"><form data-report-filter><div class="ei-report-filters"><label class="ei-field">From<input type="date" name="from" value="'+esc(historyFilters.from)+'" required max="'+data.today+'"></label><label class="ei-field">To<input type="date" name="to" value="'+esc(historyFilters.to)+'" required max="'+data.today+'"></label><label class="ei-field">Site / project<select name="site"><option value="">All sites</option>'+sites.map(([id,name])=>'<option value="'+esc(id)+'" '+(id===historyFilters.site?"selected":"")+'>'+esc(name)+'</option>').join("")+'</select></label></div><div class="ei-toolbar ei-report-actions"><div class="ei-actions"><button class="btn primary" type="submit">Load inspections</button>'+action("Print selected","data-print-selected","secondary")+'</div><span class="ei-muted" data-selection-count>0 selected</span></div><p class="ei-muted">Select saved inspections or site-closed entries to print. Stop-work indicators reflect the current checklist rules; previously signed records are unchanged.</p><div data-report-list></div></form></div>');
   const form=root.querySelector("[data-report-filter]"),list=form.querySelector("[data-report-list]"),printButton=form.querySelector("[data-print-selected]");
   click("[data-return]",()=>{if(guard())refreshRegister();});
   click("[data-dashboard]",()=>{if(guard())onBack?.();});
   const currentFilters=()=>({from:form.elements.from.value,to:form.elements.to.value,site:form.elements.site.value});
   const syncSelection=()=>{
     const checks=[...list.querySelectorAll("[data-report-id]")],allBox=list.querySelector("[data-select-all]"),n=historySelection.size;
     if(allBox){allBox.checked=n>0&&n===checks.length;allBox.indeterminate=n>0&&n<checks.length;}
     printButton.disabled=!n||busy;
     form.querySelector("[data-selection-count]").textContent=n+" selected";
   };
   const draw=()=>{
     list.innerHTML=!historyLoaded?'<p class="ei-muted">Choose filters and select Load inspections.</p>':historyRows.length?'<div class="ei-table-wrap"><table class="ei-table ei-report-table"><thead><tr><th><label><input type="checkbox" data-select-all> Select all</label></th><th>Date</th><th>Site / project</th><th>Excavation</th><th>Inspector</th><th>Status</th><th>Report</th></tr></thead><tbody>'+historyRows.map(r=>{
       const outcome=historyOutcome(r);
       return '<tr><td><input type="checkbox" data-report-id="'+esc(r.id)+'" aria-label="Select inspection '+esc(r.reference)+' '+dateText(r.inspection_date)+'" '+(historySelection.has(r.id)?"checked":"")+'></td><td>'+dateText(r.inspection_date)+(r.inspection_time?'<div class="ei-muted">'+esc(r.inspection_time.slice(0,5))+'</div>':"")+'</td><td>'+esc(r.site_name)+'</td><td>'+esc(r.reference)+(r.entry_type==="additional"?'<div class="ei-muted">Additional inspection</div>':"")+'</td><td>'+esc(r.inspector_name)+'</td><td><span class="ei-badge '+outcome.tone+'">'+outcome.label+'</span>'+(r.follow_up_status?'<div class="ei-muted">Action '+esc(r.follow_up_status)+'</div>':"")+'</td><td>'+action("View",'data-view-report="'+esc(r.id)+'"')+'</td></tr>';
     }).join("")+'</tbody></table></div>':'<p class="ei-muted">No inspection records match the filters.</p>';
     const checks=[...list.querySelectorAll("[data-report-id]")],allBox=list.querySelector("[data-select-all]");
     if(allBox)allBox.onchange=()=>{const checked=allBox.checked;checks.forEach(c=>{c.checked=checked;if(checked)historySelection.add(c.dataset.reportId);else historySelection.delete(c.dataset.reportId);});syncSelection();};
     checks.forEach(c=>c.onchange=()=>{if(c.checked)historySelection.add(c.dataset.reportId);else historySelection.delete(c.dataset.reportId);syncSelection();});
     all("[data-view-report]",b=>openHistoryRecord(b.dataset.viewReport));
     syncSelection();
   };
   const load=async()=>{
     if(busy||destroyed)return;
     const filters=currentFilters();
     if(!isIsoDate(filters.from)||!isIsoDate(filters.to)||filters.from>filters.to||filters.to>data.today||shift(filters.from,365)<filters.to){message("Select a valid date range of at most 366 days, ending no later than today.",true);return;}
     historyFilters=filters;historyRows=[];historySelection.clear();historyLoaded=false;draw();
     lock(form,true);message("Loading inspections…");
     try{
       const rows=await rpc("dgs_excavation_history_v840",{p_from:filters.from,p_to:filters.to,p_site_id:filters.site||null});
       if(destroyed||!form.isConnected)return;
       if(!Array.isArray(rows))throw Error("Unexpected inspection history response.");
       historyRows=rows;historyLoaded=true;message(rows.length+" inspection record"+(rows.length===1?"":"s")+" found.");
     }catch(error){if(!destroyed)message(errorText(error),true);}
     finally{if(!destroyed&&form.isConnected){lock(form,false);draw();}}
   };
   form.onsubmit=ev=>{ev.preventDefault();load();};
   for(const key of ["from","to","site"])form.elements[key].onchange=()=>{historyFilters=currentFilters();historyRows=[];historySelection.clear();historyLoaded=false;message("");draw();};
   printButton.onclick=async()=>{
     if(busy||!historySelection.size)return;
     const ids=historyRows.filter(r=>historySelection.has(r.id)).map(r=>r.id);
     // Open synchronously during the click to avoid popup blockers.
     const w=window.open("","_blank");if(!w){message("Allow pop-ups to print selected reports.",true);return;}
     w.opener=null;w.document.write("<title>Preparing reports</title><p>Preparing selected excavation reports…</p>");w.document.close();
     lock(form,true);message("Preparing "+ids.length+" inspection report(s)…");
     try{
       const rows=await selectedRecords(ids);
       if(destroyed){w.close();return;}
       if(w.closed)throw Error("The print window was closed. Select Print selected again.");
       await presentSelectedPrint(w,rows);
       if(!destroyed)message("Selected reports prepared. Use Print / Save as PDF if the print dialog did not open.");
     }catch(error){if(!w.closed)w.close();if(!destroyed)message(errorText(error),true);}
     finally{if(!destroyed&&form.isConnected){lock(form,false);syncSelection();}}
   };
   draw();return load;
 }
 async function openReportHistory(){
   if(!guard())return;
   if(!historyFilters)historyFilters={from:shift(data.today,-6),to:data.today,site:""};
   const load=renderReportHistory();if(!historyLoaded)await load();
 }
 async function openHistoryRecord(id){
   if(!guard())return;
   const token=++seq;
   frame('<div class="ei-toolbar"><h2>Excavation inspection report</h2>'+action("Back to reports","data-return","secondary")+'</div><p>Loading inspection…</p>');
   click("[data-return]",()=>{seq++;renderReportHistory();});
   try{
     const [r]=await selectedRecords([id]);
     if(destroyed||token!==seq)return;
     frame('<div class="ei-toolbar"><h2>Excavation inspection report</h2><div class="ei-actions">'+action("Back to reports","data-return","secondary")+action("Print report","data-print-one")+'</div></div>'+recordContent(r));
     click("[data-return]",()=>{seq++;renderReportHistory();});
     click("[data-print-one]",async()=>{const w=window.open("","_blank");if(!w){message("Allow pop-ups to print the report.",true);return;}w.opener=null;try{await presentSelectedPrint(w,[r]);}catch(error){if(!w.closed)w.close();if(!destroyed)message(errorText(error),true);}});
     bindPhotoPreviews(root);
   }catch(error){if(!destroyed&&token===seq){message(errorText(error),true);}}
 }
 async function openEditor(e){
   if(!guard())return;const token=++seq;frame('<div class="ei-toolbar"><h2>'+esc(e?"Edit excavation / assignments":"Create excavation inspection")+'</h2>'+action("Back to register","data-return","secondary")+'</div><p class="ei-muted">Loading sites and eligible users…</p>');
   click("[data-return]",()=>refreshRegister());
   let options;try{options=await rpc("dgs_excavation_options_v835");}catch(err){if(!destroyed&&token===seq)message(errorText(err),true);return;}
   if(destroyed||token!==seq)return;
   const sorted=xs=>xs.slice().sort((a,b)=>String(a.name||a.site_name).localeCompare(String(b.name||b.site_name),"en-GB",{numeric:true}));
   const matchesRole=(user,role)=>user.role===role||(role==="Manager"&&user.role==="Ops Manager");
   const opts=(role,id,name)=>'<option value="">Select '+role.toLowerCase()+'…</option>'+((id&&!options.users.some(x=>x.id===id&&matchesRole(x,role)))?'<option value="'+esc(id)+'" selected disabled>'+esc(name)+" (no longer eligible)</option>":"")+sorted(options.users.filter(x=>matchesRole(x,role))).map(u=>'<option value="'+esc(u.id)+'" '+(id===u.id?"selected":"")+'>'+esc(u.name)+(u.role==="Ops Manager"?" (Ops Manager)":"")+'</option>').join("");
   const siteOptions=e?'<option value="'+esc(e.site_id)+'">'+esc(e.site_name)+'</option>':'<option value="">Select site…</option>'+sorted(options.sites).map(s=>'<option value="'+esc(s.id)+'">'+esc(s.site_name)+'</option>').join("");
   frame('<form class="ei-form" data-editor><div class="ei-toolbar"><h2>'+esc(e?"Edit excavation / assignments":"Create excavation inspection")+'</h2><div class="ei-actions"><button type="submit" class="btn primary">Save details</button>'+action("Cancel","data-return","secondary")+'</div></div><div class="ei-panel ei-grid"><label class="ei-field">1. Project / site<select name="site_id" required '+(e?"disabled":"")+'>'+siteOptions+'</select></label>'+field("reference","Excavation reference / title",e?.reference,"text",160,true)+'<div class="ei-wide">'+field("location","Location of excavation",e?.location,"text",500,true)+'</div>'+'<label class="ei-field">2. Nearby property, structure, road, river, pond etc.?'+yesNo("adjacent",e?.adjacent)+'</label>'+field("adjacent_notes","Adjacent features / comment",e?.adjacent_notes,"textarea",2000)+field("works","3. Brief description of works",e?.works,"textarea",2000,true)+'<label class="ei-field">4. Is a temporary works design required?'+yesNo("tw_required",e?.tw_required)+'</label>'+field("tw_ref","Temporary works reference",e?.tw_ref,"text",200)+'<label class="ei-field">Assigned Manager<select name="manager_id" required>'+opts("Manager",e?.manager_id,e?.manager_name)+'</select></label><label class="ei-field">Assigned Supervisor<select name="supervisor_id" required>'+opts("Supervisor",e?.supervisor_id,e?.supervisor_name)+'</select></label></div><p class="ei-muted">The same daily task appears for both assigned users. Reassignment changes future To Do ownership; existing inspection records and assignment history are retained. Assigned Managers/Supervisors and administrators can change assignments. Other roles granted module access may record inspections if competent; only Super Admin, Admin or the assigned Manager can close it.</p><footer>'+action("Cancel","data-cancel","secondary")+'<button type="submit" class="btn primary">Save details</button></footer></form>');
   const form=root.querySelector("[data-editor]");form.addEventListener("input",()=>dirty=true);form.addEventListener("change",()=>dirty=true);
   const dependencies=()=>{form.elements.adjacent_notes.required=form.elements.adjacent.value==="Yes";form.elements.tw_ref.required=form.elements.tw_required.value==="Yes";};
   form.elements.adjacent.onchange=dependencies;form.elements.tw_required.onchange=dependencies;dependencies();
   const back=()=>{if(guard())e?openDetail(e.id,true):renderRegister();};click("[data-return]",back);click("[data-cancel]",back);
   form.onsubmit=async ev=>{
     ev.preventDefault();if(busy)return;const f=form.elements,keys=["reference","location","adjacent","adjacent_notes","works","tw_required","tw_ref"],p_details=Object.fromEntries(keys.map(k=>[k,f[k].value.trim()]));
     const params={p_id:e?.id||null,p_revision:e?.revision||null,p_site_id:e?.site_id||f.site_id.value,p_manager_id:f.manager_id.value,p_supervisor_id:f.supervisor_id.value,p_details};
     lock(form,true);message("Saving excavation…");
     try{const id=await rpc("dgs_excavation_save_v835",params);dirty=false;lock(form,false);if(destroyed)return;await refreshAfterWrite(id,"Excavation saved.");}
     catch(err){if(!destroyed){message(errorText(err),true);lock(form,false);}}
   };
 }
 async function openDetail(id,force=false){
   if(!force&&!guard())return;const e=data?.excavations.find(x=>x.id===id);if(!e){message("Excavation not found. Refresh the register.",true);return;}selected=e;
   const end=e.closed_at?minDate(ukDate(e.closed_at),data.today):data.today;
   const start=maxDate(e.started_on,shift(end,e.missed_days?-30:-6));
   frame('<div class="ei-toolbar"><div><h2>'+esc(e.reference)+' — '+esc(e.site_name)+'</h2><p class="ei-muted">'+(e.closed_at?"Closed "+esc(stamp(e.closed_at)):"Live since "+dateText(e.started_on))+'</p></div><div class="ei-actions">'+action("Back to register","data-return","secondary")+(e.can_edit?action("Edit details / assignments","data-edit","secondary ei-outline"):"")+(e.can_close?action("Close excavation","data-close","danger ei-outline"):"")+'</div></div><div class="ei-panel">'+setupDetails(e)+(e.closed_at?'<p><b>Closed by '+esc(e.closed_name)+'</b><br>'+esc(e.close_reason)+'</p>':'<div class="ei-actions">'+badge(e.today_status)+(e.automation_paused&&e.today_status!=="paused"?'<span class="ei-badge ei-neutral">Routine tasks paused</span>':"")+(e.missed_days?'<span class="ei-badge ei-alert">'+e.missed_days+' earlier missing day(s)</span>':"")+(e.can_inspect&&e.missed_days?action("Review missing days ("+e.missed_days+")","data-missing-detail","danger ei-outline"):"")+(e.can_inspect?action(e.today_status==="outstanding"?"Record today":"Add inspection today","data-today"):"")+'</div>')+(!e.closed_at&&(!e.manager_eligible||!e.supervisor_eligible)?'<p class="ei-warning">One or more assigned accounts are no longer eligible. Update assignments.</p>':'')+'</div><div class="ei-panel"><h3>Inspection history / reports</h3><form data-range class="ei-date-row"><label class="ei-field">From<input name="from" type="date" value="'+start+'" required max="'+end+'"></label><label class="ei-field">To<input name="to" type="date" value="'+end+'" required max="'+data.today+'"></label><button class="btn primary" type="submit">View date range</button>'+action("Print range","data-print","secondary")+'</form><p class="ei-muted">Shows all calendar days within the live period, including weekends, recorded pause dates, missing entries and additional checks. Maximum 366 days per report.</p><div data-days></div></div><details><summary>Assignment and setup history</summary><div data-events></div></details>');
   click("[data-return]",()=>refreshRegister());click("[data-edit]",()=>openEditor(e));click("[data-close]",()=>openClose(e));click("[data-missing-detail]",()=>{if(guard())openMissingDays(e);});click("[data-today]",()=>openDay(e.id,data.today));click("[data-print]",()=>{if(lastReport?.excavation.id===e.id)print(lastReport);else message("Load a date range first.",true);});
   const range=root.querySelector("[data-range]");
   range.onsubmit=ev=>{ev.preventDefault();showRange(e,range.elements.from.value,range.elements.to.value);};
   await showRange(e,start,end);
 }
 async function showRange(e,from,to){
   const token=++seq;lastReport=null;const host=root.querySelector("[data-days]");host.textContent="Loading inspection history…";
   try{
     const report=await rpc("dgs_excavation_report_v835",{p_id:e.id,p_from:from,p_to:to});
     if(destroyed||token!==seq||selected?.id!==e.id)return;
     lastReport=report;const days=reportDays(report);host.innerHTML=days.length?days.map(d=>'<div class="ei-row"><div><b>'+dateText(d.day)+'</b> '+badge(d.status)+'<p class="ei-muted">'+d.records.length+' saved entr'+(d.records.length===1?'y':'ies')+'</p></div><div class="ei-actions">'+(e.can_inspect?action(d.records.length?"Additional inspection":"Record day",'data-date="'+d.day+'"'):"")+'</div></div>'+d.records.map(r=>'<details class="ei-report-record"><summary>'+esc(r.entry_type==="additional"?"Additional inspection":statusLabel[r.status])+(r.inspection_time?" · "+esc(r.inspection_time.slice(0,5)):"")+' · '+esc(r.inspector_name)+'</summary>'+recordContent(r)+action("Print this entry",'data-print-entry="'+esc(r.id)+'"',"secondary")+'</details>').join("")).join(""):'<p class="ei-muted">No days within this excavation’s live period.</p>';
     root.querySelector("[data-events]").innerHTML=historyEvents(report.events);
     all("[data-date]",b=>openDay(e.id,b.dataset.date));all("[data-print-entry]",b=>print(report,b.dataset.printEntry));bindPhotoPreviews(host);
     message("");
   }catch(error){if(!destroyed&&token===seq){host.textContent="";message(errorText(error),true);}}
 }
 function print(report,id=null){
   let html;try{html=printableReport(report,id,new URL("assets/dgs-logo.webp",document.baseURI).href);}catch(e){message(errorText(e),true);return;}
   const w=window.open("","_blank");if(!w){message("Allow pop-ups to open the print report.",true);return;}
   w.opener=null;w.document.open();w.document.write(html);w.document.close();
 }
 // Review only unrecorded past dates; today's inspection remains a separate task.
 async function openMissingDays(e,range=null,notice="",noticeError=false){
   if(destroyed||!e?.can_inspect)return;
   ++seq;selected=e;lastReport=null;
   const yesterday=shift(data.today,-1);
   if(e.started_on>yesterday){await openDetail(e.id,true);message("There are no earlier dates for this excavation.");return;}
   const from=range?.from||maxDate(e.started_on,shift(yesterday,-29)),to=range?.to||yesterday;
   frame('<div class="ei-toolbar"><h2>Review missing inspection days</h2><div class="ei-actions">'+action("Back to register","data-return","secondary ei-outline")+action("View / reports","data-detail","secondary ei-outline")+'</div></div><div class="ei-panel"><h3>'+esc(e.site_name)+' — '+esc(e.reference)+'</h3><p>'+esc(e.location)+'</p><p><span class="ei-badge '+(e.missed_days?"ei-alert":"ei-ok")+'">'+esc(e.missed_days||0)+' earlier date(s) missing in total</span></p><p>Choose only dates when the site was genuinely closed or no work took place. If an inspection was carried out but not recorded, use <b>Record actual inspection</b> for that date. Never record an inspection that did not happen; leave genuinely missed inspections outstanding.</p><form data-missing-filter class="ei-date-row"><label class="ei-field">From<input type="date" name="from" value="'+esc(from)+'" min="'+esc(e.started_on)+'" max="'+yesterday+'" required></label><label class="ei-field">To<input type="date" name="to" value="'+esc(to)+'" min="'+esc(e.started_on)+'" max="'+yesterday+'" required></label><button class="btn primary" type="submit">Load missing days</button></form><p class="ei-muted">Defaults to the most recent 30 past days. Choose an earlier range of up to 31 days to review older missing dates. Today can be recorded separately.</p></div><div class="ei-panel" data-missing-results><p>Loading missing days…</p></div>');
   click("[data-return]",()=>{if(guard())refreshRegister();});click("[data-detail]",()=>{if(guard())openDetail(e.id,true);});
   const filterForm=root.querySelector("[data-missing-filter]"),resultHost=root.querySelector("[data-missing-results]");
   const currentRange=()=>({from:filterForm.elements.from.value,to:filterForm.elements.to.value});
   const matchRange=r=>{const cur=currentRange();return cur.from===r.from&&cur.to===r.to;};
   const loadRange=async(status="",isError=false)=>{
     const r=currentRange();
     if(!isIsoDate(r.from)||!isIsoDate(r.to)||r.from>r.to||r.from<e.started_on||r.to>yesterday||shift(r.from,30)<r.to){
       message("Select up to 31 past days within this excavation's live dates.",true);return;
     }
     dirty=false;resultHost.innerHTML='<p>Loading missing days…</p>';lock(root,true);
     try{
       // Re-use the lightweight history RPC: no photographs/signatures are downloaded here.
       const rows=await rpc("dgs_excavation_history_v840",{p_from:r.from,p_to:r.to,p_site_id:e.site_id});
       if(destroyed||!filterForm.isConnected)return;
       if(!Array.isArray(rows))throw Error("Unexpected inspection history response.");
       const dates=missingInspectionDates(e,data.today,r.from,r.to,rows);
       lock(root,false);
       resultHost.innerHTML='<h3>'+dates.length+' missing date'+(dates.length===1?"":"s")+' · '+dateText(r.from)+' to '+dateText(r.to)+'</h3>'+(!dates.length?'<p class="ei-muted">No missing dates within this range. Use a different date range to check earlier days.</p>':'<form data-missing-closure><div class="ei-toolbar" style="margin-top:12px"><label class="ei-missing-select-all"><input type="checkbox" data-select-missing-all> Select all shown</label><span class="ei-muted" data-missing-count>0 selected</span></div><div class="ei-missing-list">'+dates.map(d=>'<div class="ei-missing-row"><label><input type="checkbox" data-missing-date="'+d+'"> '+esc(new Intl.DateTimeFormat("en-GB",{timeZone:"UTC",weekday:"long"}).format(new Date(d+"T00:00:00Z")))+' '+dateText(d)+'</label>'+action("Record actual inspection",'data-record-missing="'+d+'"',"secondary ei-outline")+'</div>').join("")+'</div><div class="ei-missing-fields"><label class="ei-field">Reason for closure<select name="reason" required><option>Weekend / non-working day</option><option>Bank holiday</option><option>Site shutdown</option><option>Other site closure</option></select></label>'+field("note","Additional details (optional)","","textarea",250)+'<label class="ei-check"><input name="confirm" type="checkbox" required> I confirm the site was closed or no work requiring an excavation inspection took place on every selected date, and no inspection took place on those dates.</label></div><footer><button class="btn primary" type="submit" disabled>Record selected days as site closed</button></footer></form>');
       const form=resultHost.querySelector("[data-missing-closure]");
       if(form){
         const checks=[...form.querySelectorAll("[data-missing-date]")],allBox=form.querySelector("[data-select-missing-all]"),button=form.querySelector('button[type="submit"]');
         const chosen=()=>checks.filter(c=>c.checked).map(c=>c.dataset.missingDate);
         const sync=()=>{
           const n=chosen().length,same=matchRange(r);
           allBox.checked=n>0&&n===checks.length;allBox.indeterminate=n>0&&n<checks.length;
           form.querySelector("[data-missing-count]").textContent=n+" selected";
           button.disabled=busy||!n||!same||!form.elements.confirm.checked;
           button.textContent=n?"Record "+n+" selected day"+(n===1?"":"s")+" as site closed":"Record selected days as site closed";
           form.querySelectorAll("[data-record-missing]").forEach(b=>b.disabled=busy||!same);
         };
         allBox.onchange=()=>{checks.forEach(c=>c.checked=allBox.checked);form.elements.confirm.checked=false;dirty=true;sync();};
         checks.forEach(c=>c.onchange=()=>{form.elements.confirm.checked=false;dirty=true;sync();});
         form.elements.confirm.onchange=()=>{dirty=true;sync();};
         form.elements.reason.onchange=()=>{form.elements.confirm.checked=false;dirty=true;sync();};
         form.elements.note.oninput=()=>{dirty=true;};
         filterForm.elements.from.onchange=filterForm.elements.to.onchange=()=>{form.elements.confirm.checked=false;sync();message("Load the new date range before recording days.");};
         form.querySelectorAll("[data-record-missing]").forEach(b=>b.onclick=()=>openDay(e.id,b.dataset.recordMissing,r));
         form.onsubmit=async ev=>{
           ev.preventDefault();
           if(busy||!matchRange(r)||!form.elements.confirm.checked)return;
           const selectedDates=chosen();
           if(!selectedDates.length||selectedDates.some(d=>!dates.includes(d)))return;
           const reason=form.elements.reason.value+(form.elements.note.value.trim()?" — "+form.elements.note.value.trim():"");
           lock(root,true);
           const outcome=await saveSelectedClosures(e,selectedDates,reason,p=>rpc("dgs_excavation_submit_v835",p),()=>crypto.randomUUID(),(step,date)=>message("Recording "+step+" of "+selectedDates.length+" — "+dateText(date)+"…"));
           if(destroyed)return;
           dirty=false;
           const saved=outcome.saved.length,summary=outcome.failed?saved+" of "+selectedDates.length+" closure(s) confirmed. Could not confirm "+dateText(outcome.failed)+": "+errorText(outcome.error)+". The remaining dates were not submitted. Review the refreshed list before trying again.":saved+" day"+(saved===1?"":"s")+" recorded as site closed.";
           // Refresh date/status counts and re-check the selected period even after
           // a partial failure; the server may have saved an unconfirmed request.
           try{
             if(await load()){
               lock(root,false);
               const fresh=data.excavations.find(x=>x.id===e.id);
               if(fresh?.can_inspect)await openMissingDays(fresh,r,summary,!!outcome.failed);
               else if(fresh){await openDetail(fresh.id,true);message(summary,!!outcome.failed);}
               else{renderRegister();message(summary,!!outcome.failed);}
             }
           }catch(error){
             if(!destroyed){lock(root,false);frame('<h2>Review missing inspection days</h2><p>'+esc(summary)+'</p>'+action("Reload register","data-reload","secondary ei-outline"));click("[data-reload]",()=>refreshRegister());message("Could not refresh the register. "+errorText(error),true);}
           }
         };
         sync();
       }else{
         filterForm.elements.from.onchange=filterForm.elements.to.onchange=()=>message("Load the new date range to review other days.");
       }
       message(status,isError);
     }catch(error){
       if(!destroyed&&filterForm.isConnected){lock(root,false);resultHost.innerHTML='<p class="ei-muted">Missing days could not be loaded. Try a shorter date range.</p>';message((status?status+" ":"")+errorText(error),true);}
     }
   };
   filterForm.onsubmit=ev=>{ev.preventDefault();if(guard())loadRange();};
   await loadRange(notice,noticeError);
 }
 async function openDay(id,date,missingRange=null){
   if(!guard())return;
   const e=data?.excavations.find(x=>x.id===id);
   if(!e?.can_inspect){message("You cannot record an inspection for this excavation.",true);return;}
   const token=++seq;selected=e;
   frame('<div class="ei-toolbar"><h2>Excavation inspection — '+dateText(date)+'</h2>'+action("Back","data-return","secondary")+'</div><p>Checking daily record…</p>');click("[data-return]",()=>missingRange?openMissingDays(e,missingRange):openDetail(id,true));
   let day;try{const r=await rpc("dgs_excavation_report_v835",{p_id:id,p_from:date,p_to:date});day=reportDays(r)[0];if(!day)throw Error("Date outside the excavation period.");}catch(err){if(!destroyed&&token===seq)message(errorText(err),true);return;}
   if(destroyed||token!==seq)return;
   const additional=day.records.some(r=>r.entry_type==="daily"),request=crypto.randomUUID();
   if(missingRange&&additional){await openMissingDays(e,missingRange,"This date has already been recorded. The list has been refreshed.");return;}
   const actionUsers='<div data-action-assignment hidden><label class="ei-field">Assign corrective action to (optional)<select name="action_assignee" disabled><option value="">Loading eligible users…</option></select></label><p class="ei-muted" data-assignee-status role="status"></p>'+action("Retry loading users","data-assignee-retry","secondary")+'</div>';
   const options=(n,opts)=>opts.map(a=>'<label><input type="radio" name="q'+n+'" value="'+esc(a)+'" required>'+esc(a)+'</label>').join("");
   const immediateMeasures='<label class="ei-field" data-taken-field hidden><span data-taken-label>Immediate safety measures taken</span><textarea name="taken" rows="3" maxlength="3000" disabled></textarea><span class="ei-muted" data-taken-help></span></label>';
   const renderQuestion=([n,label,opts])=>'<section class="ei-question"><p>'+n+'. '+esc(label)+'</p><div class="ei-qopts">'+options(n,opts)+'</div><label class="ei-field" data-comment-field="'+n+'"><span data-comment-label>Comment (optional)</span><textarea name="c'+n+'" rows="2" maxlength="2000"></textarea></label>'+(n===13?'<p class="ei-muted" data-q13-help hidden>Describe the further action required for each flagged item and any other hazard. If nothing further is needed, state that explicitly.</p>'+immediateMeasures+actionUsers:"")+photoPickers(n)+inlineStopWarning(n)+'</section>';
   frame('<form class="ei-form" data-daily><div class="ei-toolbar"><h2>'+esc(additional?"Additional excavation inspection":"Daily excavation inspection")+'</h2>'+action("Cancel","data-return","secondary")+'</div><div class="ei-panel"><h3>'+esc(e.site_name)+' — '+esc(e.reference)+'</h3><p>'+dateText(date)+' · '+esc(e.location)+'</p><p class="ei-muted">Inspector: '+esc(profile.full_name||profile.email)+' · '+esc(profile.role)+'</p>'+(date<data.today?'<p class="ei-warning">Retrospective entry — only complete an inspection that you actually carried out on this date. Enter its actual time and findings. The submission time is recorded separately.</p>':'')+'<details><summary>Excavation setup details</summary>'+setupDetails(e)+'</details>'+(additional?'<p class="ei-muted">A daily entry is already recorded. This is a separate additional inspection; it does not replace the earlier record.</p>':'<label class="ei-field">Daily status<select name="status" required><option value="inspected">Complete inspection</option><option value="site_closed">Site closed for the day</option></select></label>')+'</div><div class="ei-panel" data-closed hidden><label class="ei-field">Reason for site closure<select name="closure_reason"><option>Weekend / non-working day</option><option>Bank holiday</option><option>Site shutdown</option><option>Other site closure</option></select></label>'+field("closure_note","Additional detail (optional)","","textarea",250)+'</div><div class="ei-check-panels" data-checks><section class="ei-panel"><h3 class="ei-section-heading">Inspection checklist</h3><div class="ei-grid">'+field("time","5. Actual time of inspection (UK)",date===data.today?ukTime():"","time",5,true)+'<label class="ei-field">Reason for inspection<select name="reason" required><option>Start of working shift</option><option>After an event affecting stability</option><option>After a fall of earth or rock</option><option>Other / further inspection</option></select></label></div><p class="ei-muted">Rev 2 checklist. Comments are required for Yes on questions 7, 11 and 13, and No on questions 6, 9, 10, 12 and 14. Question 8 comments are optional. Photos are optional (up to 3 per question, 18 in total). Record any hazards and actions required.</p>'+CHECKLIST.filter(([n])=>n<13).map(renderQuestion).join("")+'</section><section class="ei-panel ei-remedial-section"><h3>Remedial actions and follow-up</h3><p class="ei-warning" data-stop hidden>STOP WORK / review hazards. Record remedial actions and do not proceed while unsafe.</p><div class="ei-remedial-summary"><h4>Items requiring remedial action</h4><div data-remedial-items aria-live="polite"></div></div>'+CHECKLIST.filter(([n])=>n>=13).map(renderQuestion).join("")+'<p class="ei-muted ei-photo-total" data-photo-total role="status"></p></section><section class="ei-panel"><h3>15. Inspector: '+esc(profile.full_name||profile.email)+'</h3><p><b>16. Signature</b> — sign in the box</p><canvas class="ei-sign" width="700" height="200" aria-label="Draw inspector signature"></canvas>'+action("Clear signature","data-clear-signature","secondary")+'</section></div><label class="ei-check"><input name="confirm" type="checkbox" required><span data-declaration>I confirm I personally inspected this excavation as stated, am competent to do so and have recorded the actual findings and actions.</span></label><footer>'+action("Cancel","data-cancel","secondary")+'<button type="submit" class="btn primary">Submit daily record</button></footer></form>');
   const form=root.querySelector("[data-daily]"), f=form.elements, checks=form.querySelector("[data-checks]"),closed=form.querySelector("[data-closed]"),pad=signaturePad(form.querySelector("canvas"));
   const back=()=>{if(guard()){if(missingRange)openMissingDays(e,missingRange);else openDetail(id,true);}};click("[data-return]",back);click("[data-cancel]",back);click("[data-clear-signature]",()=>{pad.clear();dirty=true;});form.querySelector("canvas").addEventListener("pointerdown",()=>dirty=true);
   const groups=CHECKLIST.map(([n])=>({n,photos:[],inputs:[...form.querySelectorAll('[data-photo-input="'+n+'"]')],list:form.querySelector('[data-photo-list="'+n+'"]'),status:form.querySelector('[data-photo-status="'+n+'"]')}));
   const countPhotos=()=>groups.reduce((total,g)=>total+g.photos.length,0);
   const photoChars=()=>groups.reduce((total,g)=>total+g.photos.reduce((sum,src)=>sum+src.length,0),0);
   const answers=()=>Object.fromEntries(groups.map(g=>[g.n,{answer:f["q"+g.n].value,comment:f["c"+g.n].value.trim(),photos:[...g.photos],...(g.n===13&&f.q13.value==="Yes"&&f.action_assignee.value?{assigned_to:f.action_assignee.value}:{})}]));
   const actionArea=form.querySelector("[data-action-assignment]"),assigneeStatus=form.querySelector("[data-assignee-status]"),assigneeRetry=form.querySelector("[data-assignee-retry]");
   let directoryReady=false,directoryLoading=false,directoryError=false;
   const loadAssignees=async()=>{
     if(directoryReady||directoryLoading||destroyed)return;
     directoryLoading=true;directoryError=false;update();
     try{
       const opts=await rpc("dgs_excavation_options_v835");
       if(destroyed||!form.isConnected)return;
       if(!Array.isArray(opts?.users))throw Error("Unexpected user directory.");
       f.action_assignee.innerHTML=assigneeOptions(opts.users);
       directoryReady=true;assigneeStatus.textContent=opts.users.length?"The selected user will receive a To Do action when this signed inspection is saved.":"No eligible Managers or Supervisors.";
     }catch(error){
       if(destroyed||!form.isConnected)return;
       directoryError=true;f.action_assignee.innerHTML='<option value="">No follow-up assignment</option>';
       assigneeStatus.textContent="Could not load eligible users. Retry to assign the action, or continue without an assignment.";
     }finally{directoryLoading=false;if(!destroyed&&form.isConnected&&!busy)update();}
   };
   assigneeRetry.onclick=()=>{if(!busy)loadAssignees();};
   const drawGroup=g=>{
     g.list.innerHTML=g.photos.map((src,i)=>photoFigure(src,g.n,i,false,true)).join("");
     g.status.textContent=g.photos.length?g.photos.length+" photo(s) attached.":"";
     g.list.querySelectorAll("[data-remove-photo]").forEach(b=>b.onclick=()=>{if(busy)return;g.photos.splice(Number(b.dataset.removePhoto),1);dirty=true;drawGroup(g);update();});
     bindPhotoPreviews(g.list);
   };
   const updatePhotoControls=isClosed=>{
     const count=countPhotos(),full=count>=PHOTO_LIMITS.total||photoChars()>=PHOTO_LIMITS.totalChars;
     for(const g of groups){
       for(const input of g.inputs)input.disabled=isClosed||busy||full||g.photos.length>=PHOTO_LIMITS.perQuestion;
       g.list.querySelectorAll("button").forEach(b=>b.disabled=isClosed||busy);
     }
     form.querySelector("[data-photo-total]").textContent=count+" of "+PHOTO_LIMITS.total+" photos attached.";
   };
   for(const g of groups)for(const input of g.inputs)input.addEventListener("change",async event=>{
     event.stopPropagation();
     const files=[...input.files];input.value="";
     if(busy||!files.length||destroyed)return;
     const errors=[],available=Math.min(PHOTO_LIMITS.perQuestion-g.photos.length,PHOTO_LIMITS.total-countPhotos());
     lock(form,true);g.status.textContent="Preparing photographs…";
     try{
       for(const file of files.slice(0,Math.max(0,available))){
         try{
           const photo=await compressPhoto(file);
           if(destroyed||!form.isConnected)return;
           if(g.photos.includes(photo))continue;
           if(photoChars()+photo.length>PHOTO_LIMITS.totalChars)throw Error("Total photograph size limit reached. Remove a photo or choose fewer.");
           g.photos.push(photo);dirty=true;
         }catch(e){errors.push(errorText(e));}
       }
       if(files.length>available)errors.push("The photo limit for this question or inspection has been reached.");
     }finally{
       if(!destroyed&&form.isConnected){lock(form,false);drawGroup(g);update();if(errors.length)g.status.textContent=(g.status.textContent?g.status.textContent+" ":"")+[...new Set(errors)].join(" ");}
     }
   });
   const refreshRemedialSummary=()=>{
     const host=form.querySelector("[data-remedial-items]");
     const html=remedialSummary(answers(),true);
     if(host.innerHTML!==html)host.innerHTML=html;
   };
   const update=()=>{
     const isClosed=!additional&&f.status.value==="site_closed";closed.hidden=!isClosed;checks.hidden=isClosed;
     for(const el of checks.querySelectorAll("input,select,textarea,button"))el.disabled=isClosed;
     for(const el of closed.querySelectorAll("input,textarea,select"))el.disabled=!isClosed;
     if(!isClosed){
       const entering=f.q8.value;const q9=form.querySelectorAll('[name="q9"]');
       if(entering==="No")f.q9.value="N/A";else if(entering==="Yes"&&f.q9.value==="N/A")q9.forEach(x=>{if(x.value==="N/A")x.checked=false;});
       q9.forEach(x=>{x.disabled=entering==="No"?x.value!=="N/A":entering==="Yes"?x.value==="N/A":false;});
       const danger=adverseAnswers(answers());if(danger)f.q13.value="Yes";
       form.querySelectorAll('[name="q13"]').forEach(x=>x.disabled=danger&&x.value==="No");
       form.querySelector("[data-stop]").hidden=!danger;
       refreshRemedialSummary();
       for(const n of Object.keys(INLINE_STOP_WARNINGS)){
         const warning=form.querySelector('[data-stop-question="'+n+'"]');
         warning.hidden=!isStopWorkResponse(n,f["q"+n].value);
       }
       // Set an explicit class as well as CSS radio selectors so unsafe
       // selections are red even on browsers without :has() support.
       for(const input of checks.querySelectorAll(".ei-qopts input[type=radio]")){
         input.closest("label")?.classList.toggle("ei-stop-selected",input.checked&&isStopWorkResponse(Number(input.name.slice(1)),input.value));
       }
       const needsAction=f.q13.value==="Yes",assigned=needsAction&&!!f.action_assignee.value;
       form.querySelector("[data-taken-field]").hidden=!needsAction;
       form.querySelector("[data-q13-help]").hidden=!needsAction;
       f.taken.disabled=!needsAction;
       f.taken.required=inspectorActionRequired(f.q13.value,assigned,danger);
       form.querySelector("[data-taken-label]").textContent=(danger||assigned?"Immediate safety measures taken by inspector":"Action taken at inspection")+(f.taken.required?" (required)":" (optional)");
       form.querySelector("[data-taken-help]").textContent=danger?"Record actual measures taken to control the hazard. Do not proceed while unsafe."+(assigned?" The assigned user records the subsequent corrective action.":""):assigned?"Record any immediate steps already taken. The assigned user records their corrective action when completing the task.":"Record the action already taken, not the action planned.";
       form.querySelector("[data-taken-field]").classList.toggle("ei-comment-required",f.taken.required&&!f.taken.value.trim());
     }
     for(const [n] of CHECKLIST){
       const required=!isClosed&&commentRequired(n,f["q"+n].value),label=form.querySelector('[data-comment-field="'+n+'"]');
       f["c"+n].required=required;
       label.classList.toggle("ei-comment-required",required);
       label.querySelector("[data-comment-label]").textContent=n===13&&required?"Hazard / further remedial action required":required?"Comment (required)":"Comment (optional)";
     }
     const assignable=!isClosed&&f.q13.value==="Yes";
     actionArea.hidden=!assignable;
     if(!assignable)f.action_assignee.value="";
     f.action_assignee.disabled=!assignable||!directoryReady||busy;
     assigneeRetry.hidden=!directoryError;assigneeRetry.disabled=busy||directoryLoading;
     if(directoryLoading)assigneeStatus.textContent="Loading eligible Managers and Supervisors…";
     updatePhotoControls(isClosed);
     form.querySelector("[data-declaration]").textContent=isClosed?"I confirm the site was closed and no inspection took place on this date.":"I confirm I personally inspected this excavation as stated, am competent to do so and have recorded the actual findings and actions.";
     form.querySelector('[type="submit"]').textContent=isClosed?"Record site closed":"Submit signed inspection";
   };
   form.addEventListener("change",ev=>{if(busy)return;dirty=true;if(ev.target.name==="status")f.confirm.checked=false;update();if(!actionArea.hidden&&!directoryReady&&!directoryLoading&&!directoryError)loadAssignees();});form.addEventListener("input",ev=>{dirty=true;if(!busy&&/^c(?:6|7|9|10|12|14)$/.test(ev.target.name||""))refreshRemedialSummary();});update();
   form.onsubmit=async event=>{
     event.preventDefault();if(busy)return;const isClosed=!additional&&f.status.value==="site_closed",sig=isClosed?null:pad.value();
     if(!isClosed){
       const missing=CHECKLIST.find(([n])=>commentRequired(n,f["q"+n].value)&&!f["c"+n].value.trim());
       if(missing){message("Enter a comment for question "+missing[0]+".",true);f["c"+missing[0]].focus();return;}
     }
     if(!isClosed&&inspectorActionRequired(f.q13.value,!!f.action_assignee.value,adverseAnswers(answers()))&&!f.taken.value.trim()){
       message("Record the action or immediate safety measures taken at inspection (state none if appropriate).",true);f.taken.focus();return;
     }
     if(!isClosed&&!sigOk(sig)){message("Draw your signature before submitting.",true);return;}
     const reason=isClosed?f.closure_reason.value+(f.closure_note.value.trim()?" — "+f.closure_note.value.trim():""):f.reason.value;
     const signedAnswers=isClosed?{}:answers();
     const actionFields=inspectionActionFields(signedAnswers,isClosed?"":f.taken.value);
     const payload={p_id:e.id,p_revision:e.revision,p_request_id:request,p_date:date,p_status:isClosed?"site_closed":"inspected",p_entry_type:additional?"additional":"daily",p_time:isClosed?null:f.time.value,p_reason:reason,p_answers:signedAnswers,...actionFields,p_signature:sig,p_confirm:f.confirm.checked};
     lock(form,true);message("Submitting…");
     try{await rpc("dgs_excavation_submit_v835",payload);dirty=false;lock(form,false);if(destroyed)return;await refreshAfterWrite(id,isClosed?"Site closed recorded.":payload.p_answers?.[13]?.assigned_to?"Inspection saved and corrective action assigned.":"Inspection saved.",missingRange);}
     catch(error){if(!destroyed){lock(form,false);update();message(errorText(error),true);}}
   };
 }
 async function openActions(success=""){
   if(!guard()||!canReviewExcavationActions(profile.role))return;
   const token=++seq,mine=!canManageExcavationActions(profile.role);
   frame('<div class="ei-toolbar"><h2>'+esc(mine?"My excavation corrective actions":"Outstanding excavation corrective actions")+'</h2>'+action("Back to register","data-return","secondary")+'</div><div class="ei-panel" data-actions-list>Loading actions…</div>');
   click("[data-return]",()=>refreshRegister());
   try{
     const rows=await readExcavationActions(supabase,{mine});
     if(destroyed||token!==seq)return;
     root.querySelector("[data-actions-list]").innerHTML=rows.length?rows.map(a=>'<div class="ei-row"><div><b>'+esc(a.site_name)+' — '+esc(a.reference)+'</b><p>'+esc(a.action_text)+'</p><p class="ei-muted">Question 13 · '+dateText(a.inspection_date)+' · Assigned to '+esc(a.assigned_name)+'</p></div>'+action("Review / complete action",'data-view-action="'+esc(a.record_id)+'"')+'</div>').join(""):'<p class="ei-muted">No outstanding corrective actions.</p>';
     all("[data-view-action]",b=>openCorrectiveAction(b.dataset.viewAction));
     message(success);
   }catch(error){if(!destroyed&&token===seq){root.querySelector("[data-actions-list]").textContent="";message(errorText(error),true);}}
 }
 async function openCorrectiveAction(recordId){
   if(!guard()||!canReviewExcavationActions(profile.role))return;
   const token=++seq,mine=!canManageExcavationActions(profile.role);
   frame('<div class="ei-toolbar"><h2>Excavation corrective action</h2>'+action("Back to actions","data-return","secondary")+'</div><p>Loading action…</p>');
   click("[data-return]",()=>openActions());
   let a;try{const rows=await readExcavationActions(supabase,{mine,recordId});a=rows[0];if(!a)throw Error("Action not available to this user.");}catch(error){if(!destroyed&&token===seq)message(errorText(error),true);return;}
   if(destroyed||token!==seq)return;
   const completed=a.status==="completed";
   frame('<form class="ei-form" data-action-complete><div class="ei-toolbar"><h2>Excavation corrective action — Question 13</h2><div class="ei-actions">'+action("Back to actions","data-return","secondary")+action("DGS App Dashboard","data-dashboard","secondary")+'</div></div><div class="ei-panel"><h3>'+esc(a.site_name)+' — '+esc(a.reference)+'</h3><p class="ei-muted">'+dateText(a.inspection_date)+' · '+esc(a.location)+' · Inspector: '+esc(a.inspector_name)+'</p><div class="ei-details">'+detail("Assigned corrective action",a.action_text)+detail("Assigned to",a.assigned_name+" ("+a.assigned_role+")")+detail("Assigned by",a.assigned_by_name)+detail("Hazard / remedial action",a.remedial_actions)+detail("Immediate action taken by inspector",a.actions_taken)+detail("Further action required",a.further_actions)+'</div><div class="ei-remedial-summary"><h4>Items requiring remedial action</h4><div data-assigned-items class="ei-muted" role="status">Loading signed inspection items…</div></div>'+action("View excavation inspection history","data-history","secondary")+'</div><div class="ei-panel">'+(completed?'<h3>Completed</h3><div class="ei-details">'+detail("Completed by",a.completed_name)+detail("Completed at",stamp(a.completed_at))+detail("Corrective action taken / completion note",a.completion_note)+'</div>':'<h3>Complete corrective action</h3><p class="ei-muted">Record the corrective action you have taken. This field is completed by the assigned user, not the original inspector. Administrators completing on behalf of the assignee must record the actual action taken. Closing this task does not replace the required excavation inspections or authorise unsafe work.</p>'+field("completion_note","Action taken (required)","","textarea",2000,true)+'<footer><button type="submit" class="btn primary">Complete action</button></footer>')+'</div></form>');
   const form=root.querySelector("[data-action-complete]");
   // Retrieve the signed answers through the existing authorised report RPC.
   // Failure to load the item summary does not change the action's status.
   selectedRecords([a.record_id]).then(([r])=>{
     if(!destroyed&&form.isConnected)form.querySelector("[data-assigned-items]").innerHTML=remedialSummary(r.answers||{});
   }).catch(()=>{if(!destroyed&&form.isConnected)form.querySelector("[data-assigned-items]").textContent="Item list could not load. View the excavation inspection history to review the signed findings.";});
   click("[data-return]",()=>openActions());
   click("[data-dashboard]",()=>{if(guard())onBack?.();});
   click("[data-history]",()=>openDetail(a.excavation_id));
   if(completed)return;
   form.addEventListener("input",()=>dirty=true);
   form.onsubmit=async event=>{
     event.preventDefault();if(busy)return;
     const note=form.elements.completion_note.value.trim();
     if(!note){message("Enter the corrective action taken.",true);return;}
     lock(form,true);message("Completing action…");
     try{
       await rpc("dgs_excavation_complete_action_v838",{p_record_id:a.record_id,p_note:note});
       dirty=false;lock(form,false);if(destroyed)return;await openActions("Corrective action completed. It has been cleared from the assignee’s To Do list.");
     }catch(error){if(!destroyed){lock(form,false);message(errorText(error),true);}}
   };
 }
 function openClose(e){
   if(!guard()||!e.can_close)return;
   frame('<form class="ei-form" data-close-form><div class="ei-toolbar"><h2>Close excavation</h2>'+action("Cancel","data-return","secondary")+'</div><div class="ei-panel"><h3>'+esc(e.reference)+' — '+esc(e.site_name)+'</h3><p>Closing ends future daily reminders. Outstanding corrective actions remain open until completed. The register and historical inspections remain available. Missing days will still show in reports.</p>'+((e.missed_days||e.today_status==="outstanding")?'<p class="ei-warning">'+e.missed_days+' previous missing day(s)'+(e.today_status==="outstanding"?" and today is outstanding":"")+'. Review the report before closing.</p>':"")+field("reason","Reason for close-out (e.g. excavation backfilled and made safe)","","textarea",2000,true)+'<label class="ei-check"><input type="checkbox" name="confirm" required> I confirm this excavation is no longer live and daily inspections are no longer required.</label></div><footer><button class="btn danger" type="submit">Confirm close-out</button></footer></form>');
   const form=root.querySelector("[data-close-form]");form.addEventListener("input",()=>dirty=true);click("[data-return]",()=>{if(guard())openDetail(e.id,true)});
   form.onsubmit=async event=>{event.preventDefault();if(busy||!form.elements.confirm.checked)return;const reason=form.elements.reason.value.trim();lock(form,true);message("Closing excavation…");try{await rpc("dgs_excavation_close_v835",{p_id:e.id,p_revision:e.revision,p_reason:reason});dirty=false;lock(form,false);await refreshAfterWrite(e.id,"Excavation closed. Historical records retained.");}catch(err){if(!destroyed){lock(form,false);message(errorText(err),true);}}};
 }
 frame('<h2>Excavation inspections</h2><p>Loading register…</p>');
 (async()=>{try{if(await load()){if(initialActionId){await openCorrectiveAction(initialActionId);}else if(initialId){const e=data.excavations.find(x=>x.id===initialId);if(initialMissing&&e?.can_inspect)await openMissingDays(e);else if(e?.can_inspect&&e.today_status==="outstanding")await openDay(initialId,data.today);else if(e)await openDetail(initialId,true);else renderRegister();}else renderRegister();}}catch(e){if(!destroyed){frame('<h2>Excavation inspections</h2>'+action("Back to dashboard","data-back","secondary"));click("[data-back]",()=>onBack?.());message(errorText(e),true);}}})();
 return {destroy(){destroyed=true;seq++;root.innerHTML="";},isSubmitting(){return busy;},hasUnsavedChanges(){return dirty;}};
}
