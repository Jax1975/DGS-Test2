/** DGS Supervisor Weekly Safety Check – Rev 2 2025. */
export const WEEKLY_SITE_CHECKS = [
  "Are all personnel wearing the required PPE; is it in good condition?",
  "Are vehicles & plant parked in a suitable & safe area?",
  "Is the working area clean & tidy; is the working area free of hazards?",
  "Have all necessary pre use checks / detailed inspections of Ladders / Towers / Podium’s been performed & recorded?",
  "Are all permits in place i.e. Ground Disturbance, Hot Works, Ladder or Tower?",
  "Are all excavations made safe, do they have suitable fencing, vehicle bunds, De-Watering in place and a safe access and egress?",
  "Is the boundary fence secure? Is the site compound suitably fenced with designated footpaths in place to segregate personnel and plant?",
  "Is lighting on site sufficient?",
  "Are suitable welfare facilities available? Are they clean and tidy?",
  "Are all safety signs clear & legible?",
  "Are first aid personnel on site, are first aid kits available & the location identified?",
  "Are the stores tidy, is all COSHH stored correctly and identified? Are spill kits and fire extinguishers available?",
  "Is the risk assessment & method statement available to operatives?",
  "Is the risk assessment still relevant to the project? Any new risks not covered?",
  "Have accidents / near misses been investigated & records kept?",
  "Defibrillator – checked and in good working order, Pads have not passed expiry date"
];

export const WEEKLY_SITE_INSPECTION_LABEL = "Supervisor Site Inspection";
export const canCompleteWeeklySiteInspection = role => ["Manager","Supervisor"].includes(role);
export const canReviewWeeklySiteInspection = role => ["Super Admin","Admin"].includes(role);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const ukToday = () => {
  const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const part=k=>parts.find(p=>p.type===k)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
};
const dateText = v => /^\d{4}-\d{2}-\d{2}$/.test(v||"") ? v.split("-").reverse().join("/") : "—";
const dateTimeText = v => v ? new Date(v).toLocaleString("en-GB",{timeZone:"Europe/London"}) : "—";
const weekStart = due => {const d=new Date(due+"T00:00:00Z");d.setUTCDate(d.getUTCDate()-4);return d.toISOString().slice(0,10);};
const safeImage = (v,kind) => typeof v==="string" && (kind==="png"? /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/:/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/).test(v) && v.length <= (kind==="png"?200000:500000);
const MAX_PHOTOS=6;

export function validateWeeklySiteInspection({task,siteId,date,answers,comments,additionalComments,photos,signature,today=ukToday()}){
  if(!task?.due_date||!task.site_id||siteId!==task.site_id)return "This inspection task has no valid site.";
  if(!date||date<weekStart(task.due_date)||date>today)return "Choose an inspection date within or after the task week, not in the future.";
  if(!Array.isArray(answers)||answers.length!==WEEKLY_SITE_CHECKS.length)return "Complete all 16 checklist items.";
  for(let i=0;i<answers.length;i++){
    const a=answers[i];
    if(a?.item!==i+1||!["Yes","No","N/A"].includes(a.answer))return `Complete checklist item ${i+1}.`;
    if(typeof a.comment!=="string"||a.comment.length>2000)return `Check the comment for item ${i+1}.`;
    if(a.answer!=="Yes"&&!a.comment.trim())return `Enter a reason or corrective action for item ${i+1}.`;
  }
  if(String(comments||"").length>4000||String(additionalComments||"").length>4000)return "Comments exceed the maximum length.";
  if(!Array.isArray(photos)||photos.length>MAX_PHOTOS||photos.some(p=>!safeImage(p,"jpeg")))return "Check the attached photographs.";
  if(!safeImage(signature,"png")||signature.length<100)return "Please sign the inspection.";
  return "";
}

const style=`
.wsi{color:#17251d;display:grid;gap:14px}.wsi h2,.wsi h3{margin:0 0 10px}.wsi-toolbar,.wsi-actions{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}.wsi-actions{justify-content:flex-end}.wsi-btn{background:#168447;color:white;border:1px solid #168447;border-radius:8px;padding:10px 14px;font:inherit;font-weight:600;cursor:pointer}.wsi-btn.secondary{background:#fff;color:#17452f;border-color:#b9c9bf}.wsi-btn.danger{background:#fde9e7;color:#9d2c24;border-color:#f2c4bf}.wsi-btn:disabled{opacity:.6;cursor:wait}.wsi-box{border:1px solid #d5e1d9;border-radius:12px;padding:16px;background:white}.wsi-muted{color:#52665a;font-size:13px}.wsi-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.wsi-field{display:grid;gap:5px;font-weight:600;min-width:0}.wsi-field input,.wsi-field textarea,.wsi-field select{width:100%;box-sizing:border-box;padding:9px;border:1px solid #b9c9bf;border-radius:7px;font:inherit;color:#17251d;background:white}.wsi-field textarea{resize:vertical}.wsi-full{grid-column:1/-1}.wsi-list{display:grid;gap:7px}.wsi-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px;border:1px solid #dbe5de;border-radius:8px;flex-wrap:wrap}.wsi-row.overdue{border-color:#e6b8b8;background:#fff6f5}.wsi-row>div:first-child{min-width:0;overflow-wrap:anywhere}.wsi-pill{display:inline-block;border-radius:6px;padding:4px 7px;background:#e4f4e9;color:#17643a;font-size:12px;font-weight:700}.wsi-pill.late{background:#fde9e7;color:#9d2c24}.wsi-pill.waiting{background:#fff0c6;color:#77570b}.wsi-check{border:0;border-bottom:1px solid #dbe5de;margin:0;padding:14px 0;min-width:0}.wsi-check legend{font-weight:600;line-height:1.4;width:100%;padding:0}.wsi-options{display:flex;gap:7px;flex-wrap:wrap;margin:9px 0}.wsi-option{display:flex;align-items:center;gap:6px;background:#f4f6f4;border:1px solid #b9c9bf;border-radius:7px;padding:8px 11px;cursor:pointer;min-height:22px}.wsi-option:has(input:checked){background:#e2f2e7;border-color:#168447;color:#17643a;font-weight:700}.wsi-option.no:has(input:checked){background:#fde9e7;border-color:#c62828;color:#9d2c24}.wsi-option.na:has(input:checked){background:#fff0c6;border-color:#c99c31;color:#77570b}.wsi-option input{accent-color:#168447}.wsi-signature{border:1px solid #9eb1a4;display:block;width:100%;height:160px;max-width:680px;box-sizing:border-box;border-radius:7px;background:#fff;touch-action:none}.wsi-photos{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:10px;margin-top:10px}.wsi-photos figure{margin:0;min-width:0;border:1px solid #d5e1d9;padding:6px;border-radius:7px}.wsi-photos img{display:block;width:100%;height:115px;object-fit:contain;background:#f4f6f4}.wsi-photos figcaption{font-size:12px;margin-top:5px}.wsi-report{overflow-wrap:anywhere}.wsi-report table{width:100%;border-collapse:collapse;font-size:13px}.wsi-report td,.wsi-report th{border:1px solid #d5e1d9;padding:7px;vertical-align:top;text-align:left}.wsi-report th{background:#eef4ef}.wsi-report .wsi-report-signature{max-width:340px;width:100%;max-height:110px;object-fit:contain;object-position:left center;border:1px solid #d5e1d9}.wsi-report .wsi-pre{white-space:pre-wrap}.wsi-report .wsi-report-heading{display:flex;align-items:center;gap:12px}.wsi-report-heading img{width:65px;height:auto}.wsi-error{color:#9d2c24;font-weight:600;white-space:pre-wrap}.wsi-empty{padding:14px;border-radius:7px;background:#f4f6f4;color:#52665a}.wsi-note{font-size:13px;color:#52665a;margin:6px 0}.wsi-filter{max-width:420px}
@media(max-width:600px){.wsi-grid{grid-template-columns:1fr}.wsi-box{padding:12px}.wsi-row .wsi-btn{min-height:40px}.wsi-report table{font-size:11px}.wsi-report td,.wsi-report th{padding:5px}}
@media print{body.wsi-print-active> *:not(#wsi-print-root){display:none!important}body.wsi-print-active{background:#fff!important;color:#17251d!important}#wsi-print-root{display:block!important;background:white!important;color:#17251d!important;padding:0!important}#wsi-print-root table{width:100%;border-collapse:collapse;font-size:10pt}#wsi-print-root td,#wsi-print-root th{border:1px solid #bbb;padding:5px;text-align:left;vertical-align:top}#wsi-print-root tr{break-inside:avoid}#wsi-print-root h2,#wsi-print-root h3{break-after:avoid}#wsi-print-root .wsi-photos{display:grid;grid-template-columns:1fr 1fr;gap:10px}#wsi-print-root .wsi-photos figure{break-inside:avoid}#wsi-print-root .wsi-photos img{width:100%;height:auto;max-height:260px;object-fit:contain}#wsi-print-root .wsi-report-signature{max-width:340px;max-height:110px}#wsi-print-root .wsi-pre{white-space:pre-wrap}#wsi-print-root .wsi-report-heading img{width:65px}#wsi-print-root .wsi-report-heading{display:flex;align-items:center;gap:10px}}
`;

function reportHtml(record){
  const rows=Array.isArray(record.answers)?record.answers:[];
  const photos=Array.isArray(record.photos)?record.photos.filter(p=>safeImage(p,"jpeg")):[];
  return `<article class="wsi-report">
    <div class="wsi-report-heading"><img src="${esc(new URL("assets/dgs-logo.webp",document.baseURI).href)}" alt="DGS"><div><h2>Supervisor’s Weekly Safety Check</h2><p class="wsi-muted">${esc(record.checklist_revision)}</p></div></div>
    <div class="wsi-grid"><div><b>Site / project:</b> ${esc(record.site_name)}</div><div><b>Inspector:</b> ${esc(record.inspector_name)} (${esc(record.inspector_role)})</div><div><b>Inspection date:</b> ${dateText(record.inspection_date)}</div><div><b>Due Friday:</b> ${dateText(record.due_date)}</div><div><b>Submitted:</b> ${esc(dateTimeText(record.submitted_at))}</div></div>
    <h3 style="margin-top:18px">Inspection checklist</h3>
    <table><thead><tr><th>Item</th><th>Check</th><th>Response</th><th>Comment / action</th></tr></thead><tbody>${rows.map(a=>`<tr><td>${esc(a.item)}</td><td>${esc(a.question||WEEKLY_SITE_CHECKS[a.item-1]||"")}</td><td><b>${esc(a.answer)}</b></td><td class="wsi-pre">${esc(a.comment||"—")}</td></tr>`).join("")}</tbody></table>
    <h3 style="margin-top:15px">Comments / New risks identified</h3><p class="wsi-pre">${esc(record.comments||"None recorded")}</p>
    <h3>Additional comments</h3><p class="wsi-pre">${esc(record.additional_comments||"None recorded")}</p>
    ${photos.length?`<h3>Photographs</h3><div class="wsi-photos">${photos.map((p,i)=>`<figure><img src="${esc(p)}" alt="Inspection photograph ${i+1}"><figcaption>Photo ${i+1}</figcaption></figure>`).join("")}</div>`:""}
    <h3 style="margin-top:15px">Signed</h3>${safeImage(record.signature,"png")?`<img class="wsi-report-signature" src="${esc(record.signature)}" alt="Inspector signature">`:"<p>Signature not available.</p>"}<p>${esc(record.inspector_name)} · ${esc(dateTimeText(record.submitted_at))}</p>
  </article>`;
}

async function compressPhoto(file){
  if(!file.type.startsWith("image/")||file.size>20*1024*1024)throw new Error("Choose an image of up to 20 MB.");
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();img.src=url;
    await new Promise((resolve,reject)=>{if(img.complete&&img.naturalWidth)return resolve();img.onload=resolve;img.onerror=()=>reject(new Error("This image format could not be opened."));});
    const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");
    let max=1280;
    for(let attempt=0;attempt<5;attempt++){
      const factor=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));
      canvas.width=Math.max(1,Math.round(img.naturalWidth*factor));canvas.height=Math.max(1,Math.round(img.naturalHeight*factor));
      ctx.fillStyle="white";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
      const data=canvas.toDataURL("image/jpeg",0.7);
      if(safeImage(data,"jpeg"))return data;
      max=Math.round(max*0.72);
    }
    throw new Error("Could not compress photograph to the allowed size.");
  }finally{URL.revokeObjectURL(url);}
}

function setupSignature(canvas,clearButton,onChange){
  const ctx=canvas.getContext("2d");
  let drawing=false,hasInk=false,dirty=false,last=null;
  const point=e=>{const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height};};
  const clear=()=>{ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);hasInk=false;drawing=false;last=null;};
  clear();ctx.strokeStyle="#14251a";ctx.lineWidth=3;ctx.lineJoin="round";ctx.lineCap="round";
  canvas.addEventListener("pointerdown",e=>{if(e.button!==0 && e.pointerType==="mouse")return;drawing=true;last=point(e);canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener("pointermove",e=>{
    if(!drawing||!last)return;
    const p=point(e);ctx.beginPath();ctx.moveTo(last.x,last.y);ctx.lineTo(p.x,p.y);ctx.stroke();last=p;hasInk=true;dirty=true;onChange?.();
  });
  const stop=()=>{drawing=false;last=null;};
  canvas.addEventListener("pointerup",stop);canvas.addEventListener("pointercancel",stop);canvas.addEventListener("lostpointercapture",stop);
  clearButton.onclick=()=>{clear();if(dirty)onChange?.();};
  return ()=>hasInk?canvas.toDataURL("image/png"):"";
}

export function mountWeeklySiteInspection(target,{supabase,profile,onBack,initialTaskId=null}={}){
  const root=typeof target==="string"?document.querySelector(target):target;
  if(!root||!supabase||!profile||profile.status!=="active")throw new Error("Inspection access requires an active account.");
  const writer=canCompleteWeeklySiteInspection(profile.role),reviewer=canReviewWeeklySiteInspection(profile.role);
  if(!writer&&!reviewer)throw new Error("This role cannot access supervisor inspections.");
  let destroyed=false,request=0,dirty=false,saving=false,printRoot=null,printCleanup=null;
  let pending=[],history=[],latestTask=initialTaskId,historyLimit=50;
  root.innerHTML=`<style>${style}</style><section class="wsi"><div class="wsi-toolbar"><div><h2>Supervisor Site Inspection</h2><p class="wsi-muted" style="margin:0">Weekly safety check · Due every Friday</p></div><button type="button" class="wsi-btn secondary" data-back>DGS App Dashboard</button></div><div data-content><p>Loading inspections…</p></div></section>`;
  const content=root.querySelector("[data-content]");
  const askLeave=()=>!dirty||window.confirm("Leave this inspection without submitting? Unsaved responses will be lost.");
  root.querySelector("[data-back]").onclick=()=>{if(!saving&&askLeave()){dirty=false;onBack?.();}};
  const fields="id,site_id,site_name,due_date,status,inspection_date,inspector_name,inspector_role,submitted_at,cleared_name,cleared_at,clearance_reason";
  async function load(){
    const {error}=await supabase.rpc("dgs_ensure_weekly_site_inspections_v83");
    if(error)throw error;
    const [prs,hrs]=await Promise.all([
      supabase.from("dgs_weekly_site_inspections").select(fields).eq("status","outstanding").order("due_date",{ascending:true}).order("site_name"),
      supabase.from("dgs_weekly_site_inspections").select(fields).in("status",["completed","cleared"]).order("due_date",{ascending:false}).order("site_name").limit(historyLimit)
    ]);
    for(const r of [prs,hrs])if(r.error)throw r.error;
    pending=prs.data||[];history=hrs.data||[];
  }
  const taskStatus=t=>t.due_date<ukToday()?"Overdue":t.due_date===ukToday()?"Due today":"Outstanding";
  function renderList(message=""){
    if(destroyed)return;dirty=false;
    content.innerHTML=`${message?`<p role="status" class="wsi-pill">${esc(message)}</p>`:""}
      <section class="wsi-box"><div class="wsi-toolbar"><h3>Outstanding weekly site inspections</h3><span class="wsi-pill waiting">${pending.length} outstanding</span></div>
      ${pending.length?`<div class="wsi-list">${pending.map(t=>`<div class="wsi-row ${taskStatus(t)==="Overdue"?"overdue":""}"><div><b>${esc(t.site_name)}</b><div class="wsi-muted">Supervisor’s Weekly Safety Check · Due Friday ${dateText(t.due_date)}</div></div><div class="wsi-actions"><span class="wsi-pill ${taskStatus(t)==="Overdue"?"late":"waiting"}">${taskStatus(t)}</span>${writer?`<button type="button" class="wsi-btn" data-start="${esc(t.id)}">Complete inspection</button>`:reviewer?`<button type="button" class="wsi-btn danger" data-clear-task="${esc(t.id)}">Clear task</button>`:""}</div></div>`).join("")}</div>`:'<div class="wsi-empty">No outstanding weekly inspections.</div>'}</section>
      <section class="wsi-box"><div class="wsi-toolbar"><h3>Inspection history</h3><span class="wsi-muted">${history.length} shown</span></div><label class="wsi-field wsi-filter">Search reports<input type="search" data-history-search placeholder="Site, inspector or due date"></label><div class="wsi-list" data-history-list style="margin-top:10px"></div>${history.length===historyLimit?`<button class="wsi-btn secondary" type="button" data-more>Load more reports</button>`:""}</section>`;
    content.querySelectorAll("[data-start]").forEach(b=>b.onclick=()=>{const task=pending.find(t=>t.id===b.dataset.start);if(task&&writer)renderForm(task);});
    content.querySelectorAll("[data-clear-task]").forEach(b=>b.onclick=()=>clearTask(b.dataset.clearTask,b));
    const list=content.querySelector("[data-history-list]"),search=content.querySelector("[data-history-search]");
    const draw=()=>{
      const term=search.value.trim().toLowerCase();
      const rows=history.filter(t=>[t.site_name,t.inspector_name,t.cleared_name,t.clearance_reason,t.status,t.due_date,dateText(t.due_date),dateText(t.inspection_date)].join(" ").toLowerCase().includes(term));
      list.innerHTML=rows.length?rows.map(t=>t.status==="cleared"?
        `<div class="wsi-row"><div><b>${esc(t.site_name)}</b><div class="wsi-muted">Due ${dateText(t.due_date)} · Cleared by ${esc(t.cleared_name)} · ${esc(dateTimeText(t.cleared_at))}</div><p class="wsi-pre" style="margin:5px 0 0">${esc(t.clearance_reason)}</p></div><span class="wsi-pill waiting">Cleared – not inspected</span></div>`:
        `<div class="wsi-row"><div><b>${esc(t.site_name||"Site inspection")}</b><div class="wsi-muted">${esc(t.inspector_name)} · ${dateText(t.inspection_date)} · Due ${dateText(t.due_date)}</div></div><div class="wsi-actions"><span class="wsi-pill">Completed</span><button type="button" class="wsi-btn" data-report="${esc(t.id)}">View / print</button></div></div>`).join(""):'<div class="wsi-empty">No inspection history found.</div>';
      list.querySelectorAll("[data-report]").forEach(b=>b.onclick=()=>openReport(b.dataset.report));
    };search.oninput=draw;draw();
    const more=content.querySelector("[data-more]");if(more)more.onclick=async()=>{more.disabled=true;historyLimit+=50;try{await load();renderList();}catch(e){more.disabled=false;window.alert(e.message);}};
  }
  async function clearTask(id,button){
    if(!reviewer||saving||destroyed)return;
    const task=pending.find(t=>t.id===id);if(!task)return;
    const reason=window.prompt(`Reason for clearing the inspection task for ${task.site_name} (due ${dateText(task.due_date)}):`);
    if(reason===null)return;
    if(!reason.trim()||reason.trim().length>2000){window.alert("Enter a reason of 1–2000 characters.");return;}
    if(!window.confirm("Clear this task for all Managers and Supervisors? It will remain in history as cleared, not completed."))return;
    saving=true;button.disabled=true;
    try{
      const {data,error}=await supabase.rpc("dgs_clear_weekly_site_inspection_v83",{p_task_id:id,p_reason:reason.trim()});
      if(error)throw error;if(data!==id)throw new Error("The database did not confirm the cleared task.");
      try{await load();renderList("Task cleared for all Managers and Supervisors.");}
      catch(e){if(!destroyed)content.innerHTML="<p role='status'>Task cleared, but the list could not refresh. Reopen the module.</p>";}
    }catch(e){window.alert("Could not clear task: "+e.message);try{await load();renderList();}catch{button.disabled=false;}}
    finally{saving=false;}
  }
  function renderForm(task){
    if(!writer||destroyed)return;
    dirty=false;
    content.innerHTML=`<form class="wsi-box" data-inspection-form novalidate>
      <div class="wsi-toolbar"><h3>Supervisor’s Weekly Safety Check</h3><button type="button" class="wsi-btn secondary" data-cancel>Cancel</button></div>
      <p class="wsi-muted">Due Friday ${dateText(task.due_date)} · ${esc(profile.full_name||profile.email)} · ${esc(profile.role)}</p>
      <div class="wsi-grid"><div class="wsi-field wsi-full">Site / project<span>${esc(task.site_name)}</span></div><label class="wsi-field">Inspection date<input type="date" name="inspection_date" min="${weekStart(task.due_date)}" max="${ukToday()}" value="${ukToday()}" required></label><label class="wsi-field">Inspector<span>${esc(profile.full_name||profile.email)}</span></label></div>
      <h3 style="margin-top:18px">Inspection checklist</h3><p class="wsi-note">Answer every item. A No or N/A response requires a reason or corrective action.</p>
      ${WEEKLY_SITE_CHECKS.map((question,i)=>`<fieldset class="wsi-check" data-item="${i+1}"><legend>${i+1}. ${esc(question)}</legend>${i===13?'<p class="wsi-note">Select No if the risk assessment is no longer relevant or new risks are not covered.</p>':""}<div class="wsi-options">${["Yes","No","N/A"].map(value=>`<label class="wsi-option ${value==="No"?"no":value==="N/A"?"na":""}"><input type="radio" name="q${i+1}" value="${value}"> ${value}</label>`).join("")}</div><label class="wsi-field">Comment / corrective action<textarea rows="2" name="c${i+1}" maxlength="2000" placeholder="Add observations or actions"></textarea></label></fieldset>`).join("")}
      <div class="wsi-grid" style="margin-top:18px"><label class="wsi-field wsi-full">Comments / New risks identified<textarea name="comments" maxlength="4000" rows="4"></textarea></label><label class="wsi-field wsi-full">Additional comments<textarea name="additional_comments" maxlength="4000" rows="3"></textarea></label><label class="wsi-field wsi-full">Photographs (optional, up to 6)<input type="file" accept="image/*" multiple data-photos></label></div>
      <p class="wsi-note" data-photo-status role="status"></p><div class="wsi-photos" data-photo-list></div>
      <h3 style="margin-top:18px">Signature</h3><p class="wsi-note">Sign below to confirm that you completed this inspection.</p><canvas class="wsi-signature" width="680" height="180" aria-label="Draw your signature" data-signature></canvas><button type="button" class="wsi-btn secondary" style="margin-top:8px" data-clear-signature>Clear signature</button>
      <label class="wsi-option" style="margin:12px 0"><input type="checkbox" name="confirm_signature"> I confirm these are my inspection findings.</label>
      <p class="wsi-error" data-error role="alert"></p><div class="wsi-actions"><button type="button" class="wsi-btn secondary" data-cancel>Cancel</button><button type="submit" class="wsi-btn" data-submit>Submit signed inspection</button></div>
    </form>`;
    const form=content.querySelector("form"),photoInput=form.querySelector("[data-photos]"),photoList=form.querySelector("[data-photo-list]"),photoStatus=form.querySelector("[data-photo-status]"),err=form.querySelector("[data-error]"),button=form.querySelector("[data-submit]");
    const photos=[];let processingPhotos=false;
    form.addEventListener("input",()=>{dirty=true;});form.addEventListener("change",()=>{dirty=true;});
    const signature=setupSignature(form.querySelector("[data-signature]"),form.querySelector("[data-clear-signature]"),()=>{dirty=true;});
    const cancel=()=>{if(!saving&&!processingPhotos&&askLeave()){dirty=false;renderList();}};
    form.querySelectorAll("[data-cancel]").forEach(b=>b.onclick=cancel);
    const drawPhotos=()=>{
      photoList.innerHTML=photos.map((src,i)=>`<figure><img src="${esc(src)}" alt="Photo ${i+1}"><figcaption>Photo ${i+1} <button type="button" class="wsi-btn danger" data-remove-photo="${i}" style="padding:4px 7px;font-size:12px">Remove</button></figcaption></figure>`).join("");
      photoList.querySelectorAll("[data-remove-photo]").forEach(b=>b.onclick=()=>{if(!saving&&!processingPhotos){photos.splice(Number(b.dataset.removePhoto),1);dirty=true;drawPhotos();}});
      photoInput.disabled=saving||processingPhotos||photos.length>=MAX_PHOTOS;
    };
    photoInput.onchange=async()=>{
      const files=[...photoInput.files];photoInput.value="";
      if(saving||processingPhotos||!files.length)return;
      processingPhotos=true;photoInput.disabled=true;button.disabled=true;photoStatus.textContent="Preparing photographs…";
      const errors=[];
      const available=MAX_PHOTOS-photos.length;
      for(const file of files.slice(0,available)){
        try{photos.push(await compressPhoto(file));dirty=true;}catch(e){errors.push(e.message);}
      }
      if(files.length>available)errors.push("Only six photographs can be attached.");
      processingPhotos=false;button.disabled=false;drawPhotos();photoStatus.textContent=errors.length?errors.join(" "):`${photos.length} photograph(s) attached.`;
    };
    form.onsubmit=async e=>{
      e.preventDefault();if(saving||processingPhotos||destroyed)return;
      const answers=WEEKLY_SITE_CHECKS.map((_,i)=>({item:i+1,answer:form.querySelector(`[name="q${i+1}"]:checked`)?.value||"",comment:form.elements[`c${i+1}`].value.trim()}));
      const data={task,siteId:task.site_id,date:form.elements.inspection_date.value,answers,comments:form.elements.comments.value.trim(),additionalComments:form.elements.additional_comments.value.trim(),photos,signature:signature()};
      const error=validateWeeklySiteInspection(data)||(!form.elements.confirm_signature.checked?"Confirm the inspection findings before submitting.":"");
      if(error){err.textContent=error;return;}
      if(!window.confirm("Submit this signed inspection? The completed record cannot be edited."))return;
      saving=true;err.textContent="Submitting inspection…";
      const controls=[...form.querySelectorAll("input,textarea,select,button")];controls.forEach(c=>c.disabled=true);
      try{
        const result=await supabase.rpc("dgs_submit_weekly_site_inspection_v83",{p_task_id:task.id,p_inspection_date:data.date,p_answers:answers,p_comments:data.comments,p_additional_comments:data.additionalComments,p_photos:photos,p_signature:data.signature});
        if(result.error)throw result.error;
        if(result.data!==task.id)throw new Error("The database did not confirm the submitted inspection.");
        dirty=false;
        try{await load();renderList("Inspection submitted successfully. Your weekly task is complete.");}
        catch(e){if(!destroyed)content.innerHTML=`<p role="status">Inspection was submitted, but the list could not refresh. Return to the dashboard and reopen the module.</p>`;}
      }catch(e){err.textContent="Could not submit the inspection: "+e.message;controls.forEach(c=>c.disabled=false);saving=false;drawPhotos();}
      finally{saving=false;}
    };
  }
  async function openReport(id){
    const token=++request;content.innerHTML='<p>Loading report…</p>';
    try{
      const {data,error}=await supabase.from("dgs_weekly_site_inspections").select("*").eq("id",id).eq("status","completed").single();
      if(error)throw error;if(!data)throw new Error("Report not found.");
      if(destroyed||token!==request)return;
      content.innerHTML=`<div class="wsi-toolbar"><button type="button" class="wsi-btn secondary" data-list>Back to inspections</button><button type="button" class="wsi-btn" data-print>Print / save PDF</button></div><section class="wsi-box" style="margin-top:12px">${reportHtml(data)}</section>`;
      content.querySelector("[data-list]").onclick=()=>renderList();
      content.querySelector("[data-print]").onclick=async()=>{
        if(printRoot)return;
        printRoot=document.createElement("div");printRoot.id="wsi-print-root";printRoot.style.display="none";printRoot.innerHTML=reportHtml(data);document.body.appendChild(printRoot);
        document.body.classList.add("wsi-print-active");
        printCleanup=()=>{printRoot?.remove();printRoot=null;document.body.classList.remove("wsi-print-active");window.removeEventListener("afterprint",printCleanup);printCleanup=null;};
        window.addEventListener("afterprint",printCleanup,{once:true});
        try{
          await Promise.all([...printRoot.querySelectorAll("img")].map(img=>img.complete?Promise.resolve():new Promise(resolve=>{img.onload=resolve;img.onerror=resolve;setTimeout(resolve,3000);})));
          if(!destroyed)window.print();
        }catch(e){printCleanup?.();window.alert("Could not print: "+e.message);}
      };
    }catch(e){if(!destroyed&&token===request){content.innerHTML=`<p class="wsi-error">${esc(e.message)}</p><button type="button" class="wsi-btn secondary" data-list>Back to inspections</button>`;content.querySelector("[data-list]").onclick=()=>renderList();}}
  }
  (async()=>{try{await load();if(destroyed)return;const task=writer&&pending.find(t=>t.id===latestTask);latestTask=null;if(task)renderForm(task);else renderList();}catch(e){if(!destroyed)content.innerHTML=`<p class="wsi-error" role="alert">Could not load inspections: ${esc(e.message)}</p>`;}})();
  return {hasUnsavedChanges:()=>dirty, isSubmitting:()=>saving, destroy:()=>{destroyed=true;request++;printCleanup?.();root.innerHTML="";}};
}
