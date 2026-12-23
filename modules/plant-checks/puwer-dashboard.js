import { isSiteAutomationPaused, puwerRoutinePlant } from "../site-automation.js?v=83.48";
import { sortedDropdown } from "../dropdown-sort.js";
import { mountPlantChecks } from "./plant-checks.js";
import { UNIVERSAL_CHECKS, PLANT_SPECIFIC_CHECKS } from "./plant-checks-data.js";

export function mountPuwerDashboard(target, { supabase, profile, canManage, onBack } = {}) {
  const root = typeof target === "string" ? document.querySelector(target) : target;
  if (!root) throw new Error("PUWER dashboard mount target not found");
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

  function openPhotoGallery(images, startIndex = 0) {
    const sources = [...new Set((images || []).filter(Boolean))];
    if (!sources.length) return;
    let index = Math.max(0, Math.min(startIndex, sources.length - 1));
    const overlay = document.createElement("div");
    overlay.className="dgs-puwer-photo-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.style = "position:fixed;z-index:100200;inset:0;background:rgba(0,0,0,.88);display:flex;align-items:center;justify-content:center;padding:18px";
    const filename = i => `puwer-defect-photo-${String(i+1).padStart(2,"0")}.${(sources[i].match(/^data:image\/([a-zA-Z0-9+.-]+)/)?.[1] || "jpg").replace("jpeg","jpg")}`;
    const download = i => {
      const a = document.createElement("a");
      a.href = sources[i]; a.download = filename(i); a.rel = "noopener";
      document.body.append(a); a.click(); a.remove();
    };
    const render = () => {
      overlay.innerHTML = `<div style="width:min(1100px,100%);max-height:95vh;display:flex;flex-direction:column;gap:12px;color:white">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <strong>Defect photograph ${index+1} of ${sources.length}</strong>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" data-photo-download style="background:#168447;color:white;border:0;border-radius:7px;padding:10px 14px;font-weight:700;cursor:pointer">Download photo</button>
            <button type="button" data-photo-download-all style="background:#168447;color:white;border:0;border-radius:7px;padding:10px 14px;font-weight:700;cursor:pointer">Download all (${sources.length})</button>
            <button type="button" data-photo-close style="background:#c62828;color:white;border:0;border-radius:7px;padding:10px 14px;font-weight:700;cursor:pointer">Close</button>
          </div>
        </div>
        <div style="display:flex;align-items:center;justify-content:center;min-height:0;flex:1">
          <img src="${esc(sources[index])}" alt="Defect photograph ${index+1}" style="max-width:100%;max-height:78vh;object-fit:contain;background:#fff;border-radius:6px">
        </div>
        <div style="display:flex;justify-content:center;gap:8px">
          <button type="button" data-photo-prev ${index===0?"disabled":""} style="padding:8px 14px;border-radius:7px">Previous</button>
          <button type="button" data-photo-next ${index===sources.length-1?"disabled":""} style="padding:8px 14px;border-radius:7px">Next</button>
        </div>
      </div>`;
      overlay.querySelector("[data-photo-close]").onclick=()=>overlay.remove();
      overlay.querySelector("[data-photo-download]").onclick=()=>download(index);
      overlay.querySelector("[data-photo-download-all]").onclick=()=>sources.forEach((_,i)=>download(i));
      overlay.querySelector("[data-photo-prev]").onclick=()=>{index=Math.max(0,index-1);render();};
      overlay.querySelector("[data-photo-next]").onclick=()=>{index=Math.min(sources.length-1,index+1);render();};
    };
    render();
    overlay.addEventListener("click",e=>{if(e.target===overlay)overlay.remove();});
    document.body.append(overlay);
  }
  function handlePhotoClick(event) {
    const image = event.target.closest("img");
    if (!image) return;
    const scope = image.closest(".pc-module, .pd-table, #pd-print");
    if (!scope) return;
    const matching = [...scope.querySelectorAll(".pc-photo-list img, .pd-table img, #pd-print img")].filter(img=>img.src);
    const images = matching.map(img=>img.src);
    const index = matching.indexOf(image);
    if (images.length) {
      event.preventDefault();
      openPhotoGallery(images,index);
    }
  }
  document.addEventListener("click", handlePhotoClick);
  const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  const today = localDate();
  const canEditInspections = ["Super Admin", "Admin", "Plant", "Manager", "Ops Manager", "Supervisor"].includes(profile?.role);
  let sites = [], allSites = [], plants = [], inspections = [], supervisors = [], pendingPlantId = null, activeTab = "dashboard", formMount = null, selectedReport = new Set();
  root.innerHTML = `<style>
    .pd-wrap{color:#17251d}.pc-photo-list img,.pd-table img,#pd-print img{cursor:zoom-in}.pd-head{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}.pd-tabs{display:flex;gap:8px;flex-wrap:wrap;margin:14px 0}.pd-tabs button,.pd-btn{border:1px solid #b9c9bf;border-radius:7px;padding:9px 13px;background:#fff;color:#17452f;font-weight:600;cursor:pointer}.pd-tabs button,.pd-btn.primary{background:#168447;color:#fff;border-color:#168447}.pd-tabs button[aria-selected=true]{background:#116b39;border-color:#116b39;box-shadow:inset 0 0 0 1px #fff}.pd-card{background:#fff;border:1px solid #d5e1d9;border-radius:10px;padding:15px;margin:12px 0}.pd-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px}.pd-stat{font-size:26px;font-weight:700;color:#116b39}.pd-muted{color:#52665a;font-size:13px}.pd-table-wrap{overflow:auto}.pd-table{width:100%;border-collapse:collapse;font-size:14px}.pd-table th,.pd-table td{text-align:left;padding:9px;border-bottom:1px solid #e5eaf0;vertical-align:top}.pd-table th{background:#f5f8f6}.pd-field{display:grid;gap:5px;font-size:13px;font-weight:600}.pd-field input,.pd-field select{padding:9px;border:1px solid #b9c9bf;border-radius:7px;background:#fff;color:#17251d}.pd-actions{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}.pd-status{padding:10px;background:#f4f8f5;border-radius:7px}.pd-outcome{display:inline-block;padding:4px 8px;border-radius:6px;font-weight:700}.pd-outcome-fit{background:#d9f3df;color:#176b35}.pd-outcome-minor{background:#fff0c2;color:#805500}.pd-outcome-stop{background:#fde0e0;color:#a51f1f}.pd-empty{padding:18px;text-align:center;color:#52665a}.pd-report{display:none}
    @media print{
      @page{size:A4;margin:14mm 14mm 16mm}
      html,body{margin:0!important;padding:0!important;background:#fff!important}
      body>*:not(.pd-report){display:none!important}
      .pd-report{display:block!important;position:static!important;width:auto!important;min-height:0!important;background:white;color:#17251d;padding:0!important;font-family:Arial,sans-serif}
      .pd-print-header{display:flex;align-items:center;gap:12px;border-bottom:2px solid #14513a;padding:0 0 7px;margin:0 0 12px;background:#fff;break-inside:avoid;page-break-inside:avoid}
      .pd-print-header img{width:42px;height:34px;object-fit:contain}
      .pd-print-header strong{font-size:13px;color:#14513a;letter-spacing:.5px}
      .pd-print-header span{margin-left:auto;font-size:9px;color:#52665a}
      .pd-report-outcome{display:inline-block;padding:4px 9px;border-radius:5px;font-weight:700;border:1px solid transparent}
      .pd-report-outcome.fit{background:#d9f3df;color:#176b35;border-color:#8bc99b}
      .pd-report-outcome.minor{background:#fff0c2;color:#805500;border-color:#e5c66b}
      .pd-report-outcome.stop{background:#fde0e0;color:#a51f1f;border-color:#e5a0a0}
      .pd-report h1{font-size:21px;color:#14513a;margin:4px 0 3px}
      .pd-report h2{font-size:16px;color:#14513a;margin:15px 0 6px}
      .pd-report h3{font-size:13px;color:#14513a;margin:12px 0 5px}
      .pd-report p{font-size:10.5px;line-height:1.45;margin:5px 0 9px}
      .pd-report .pd-report-meta{background:#f1f6f3;border-left:3px solid #168447;padding:8px 10px}
      .pd-report table{width:100%;border-collapse:collapse;margin:8px 0 12px}
      .pd-report th{background:#e8f0eb;color:#173e2d;font-weight:700}
      .pd-report th,.pd-report td{border:1px solid #aebbb3;padding:6px;text-align:left;font-size:10px;vertical-align:top}
      .pd-report .pd-report-check{width:58%}
      /* Large print-only defect photographs, one per row. Keep each
         photograph and caption together and preserve the image proportions. */
      .pd-report .pd-report-photos{display:block;margin:8px 0 12px}
      .pd-report .pd-report-photos figure{margin:0 0 14px;width:588px;max-width:100%;break-inside:avoid;page-break-inside:avoid}
      .pd-report .pd-report-photos img{display:block;width:auto;height:auto;max-width:100%;max-height:468px;box-sizing:border-box;object-fit:contain;border:1px solid #cbd5ce;padding:3px}
      .pd-report .pd-report-photos figcaption{font-size:10px;color:#52665a;margin-top:5px}
      .pd-report .pd-report-inspection{break-inside:auto;page-break-inside:auto;margin:0 0 18px;padding:0 0 10px;border-bottom:2px solid #dce6df}
      .pd-report .pd-report-inspection + .pd-report-inspection{break-before:page;page-break-before:always}
      .pd-report h2,.pd-report h3{break-after:avoid-page;page-break-after:avoid}
      .pd-report .pd-report-meta{break-inside:avoid;page-break-inside:avoid}
      .pd-report tr{break-inside:avoid;page-break-inside:avoid}
      .pd-report .pd-report-generated{font-size:9px;color:#52665a}
    }
  </style><div class="pd-wrap"><div class="pd-head"><div><h2 style="margin:0">PUWER Plant Checks</h2><p class="pd-muted">Daily inspection dashboard — one completed inspection per active asset per calendar day.</p></div><button class="pd-btn primary" data-back>← DGS App Dashboard</button></div><nav class="pd-tabs" aria-label="PUWER sections"></nav><div id="pd-content"></div><div class="pd-report" id="pd-print"></div></div>`;
  const content = root.querySelector("#pd-content"), tabs = root.querySelector(".pd-tabs");
  root.querySelector("[data-back]").onclick = () => { formMount?.destroy?.(); onBack?.(); };
  const tabList = () => canManage
    ? [["dashboard","PUWER Dashboard"], ...(activeTab === "create" ? [] : [["create","Create inspection"]]), ["history","Inspection history"], ["report","Create report"]]
    : [["dashboard","PUWER Dashboard"], ...(activeTab === "create" ? [] : [["create","Create inspection"]])];
  function drawTabs(){tabs.innerHTML=tabList().map(([k,l])=>`<button type="button" data-tab="${k}" aria-selected="${activeTab===k}">${l}</button>`).join("");tabs.querySelectorAll("button").forEach(b=>b.onclick=()=>{activeTab=b.dataset.tab;render();});}
  async function callAdmin(action, payload = {}) {
    const { data, error } = await supabase.functions.invoke("dgs-admin", { body: { action, ...payload } });
    if (error) throw new Error(error.message || "DGS server request failed");
    if (data?.error) throw new Error(data.error);
    return data || {};
  }
  async function loadBase(){
    const [{data:s,error:se},{data:p,error:pe}] = await Promise.all([
      supabase.from("dgs_sites").select("id,site_name,active,automation_paused").order("site_name"),
      supabase.from("plants").select("id,asset_type,site_id,plant_type,make_model,serial_number,fleet_number,hirer,active").eq("active",true).order("plant_type")
    ]);
    if(se)throw se;if(pe)throw pe;allSites=s||[];sites=sortedDropdown(allSites.filter(site=>site.active===true),site=>site.site_name);plants=p||[];
    const people = await callAdmin("list_plant_supervisors");
    supervisors = people.supervisors || [];
  }
  async function loadInspections(from=today,to=today){
    const result = await callAdmin("list_plant_inspections", { from, to });
    inspections = result.inspections || [];
  }
  function render(){formMount?.destroy?.();formMount=null;drawTabs();if(activeTab==="dashboard")return dashboardView();if(activeTab==="create")return createView();if(activeTab==="history")return historyView();if(activeTab==="report")return reportView();}
  async function dashboardView(){
    content.innerHTML="<p>Loading today's inspections...</p>";
    try{await loadInspections();const done=new Set(inspections.map(i=>i.plant_id));const outstanding=plants.filter(p=>!done.has(p.id)&&puwerRoutinePlant(p,allSites));const pausedCount=plants.filter(p=>!puwerRoutinePlant(p,allSites)).length;const unassigned=outstanding.filter(p=>!p.site_id);
      content.innerHTML=`<div class="pd-grid"><section class="pd-card"><div class="pd-muted">Active plant</div><div class="pd-stat">${plants.length}</div></section><section class="pd-card"><div class="pd-muted">Completed today</div><div class="pd-stat">${done.size}</div></section><section class="pd-card"><div class="pd-muted">Outstanding</div><div class="pd-stat">${outstanding.length}</div></section></div>${pausedCount?`<p class="pd-muted">${pausedCount} active plant asset(s) at paused or Plant Storage sites are excluded from routine outstanding inspections. Manual inspections and sign-offs remain available.</p>`:""}<section class="pd-card"><div class="pd-head"><h3 style="margin:0">Outstanding inspections</h3><label class="pd-field">Filter by site<select id="pd-site-filter"><option value="">All sites</option><option value="unassigned">Unassigned</option>${sites.map(s=>`<option value="${s.id}">${esc(s.site_name)}${isSiteAutomationPaused(s)?" (tasks paused)":""}</option>`).join("")}</select></label></div><div id="pd-outstanding"></div></section><section class="pd-card"><h3>Completed today</h3>${inspectionTable(inspections)}</section>`;
      const filter=content.querySelector("#pd-site-filter"), list=content.querySelector("#pd-outstanding");
      bindInspectionActions(content);
      const draw=()=>{const id=filter.value;const items=id==="unassigned"?unassigned:id?outstanding.filter(p=>p.site_id===id):outstanding;list.innerHTML=items.length?`<div class="pd-table-wrap"><table class="pd-table"><thead><tr><th>Site</th><th>Asset</th><th>Plant type</th><th>Make / Model</th><th>Fleet / Hire ref</th><th>Action</th></tr></thead><tbody>${items.map(p=>`<tr><td>${esc(siteName(p.site_id))}</td><td>${esc(p.asset_type==="Hired"?p.hirer||"Hired":"DGS")}</td><td>${esc(p.plant_type)}</td><td>${esc(p.make_model)}</td><td>${esc(p.fleet_number||"—")}</td><td><button type="button" class="pd-btn primary" data-inspect="${p.id}">Inspect</button></td></tr>`).join("")}</tbody></table></div>`:`<div class="pd-empty">No outstanding plant for this selection.</div>`;};filter.onchange=draw;list.addEventListener("click",e=>{const b=e.target.closest("[data-inspect]");if(!b)return;pendingPlantId=b.dataset.inspect;activeTab="create";render();});draw();
    }catch(e){content.innerHTML=`<p role="alert">Could not load dashboard: ${esc(e.message)}</p>`;}
  }
  function siteName(id){return sites.find(s=>s.id===id)?.site_name||"Unassigned";}
  function inspectionCheckLabel(key, plantType) {
    if (key === "specific") return PLANT_SPECIFIC_CHECKS[plantType] || "Plant-specific check";
    const match = String(key).match(/^u(\d+)$/);
    return match ? (UNIVERSAL_CHECKS[Number(match[1])] || `Check ${Number(match[1])+1}`) : String(key);
  }
  function reportDateTime(value) {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString("en-GB", { day:"2-digit", month:"2-digit", year:"numeric", hour:"2-digit", minute:"2-digit" });
  }
  async function openInspectionEditor(inspectionId){
    if(!canEditInspections)return;
    const record=inspections.find(item=>item.id===inspectionId);if(!record)return;
    const returnTab=activeTab;
    content.innerHTML=`<section class="pd-card"><div class="pd-head"><h2 style="margin:0">View / edit completed inspection</h2><button type="button" class="pd-btn" data-back-inspection>← Back to ${returnTab==="report"?"reports":"history"}</button></div><p class="pd-muted">Changes are saved to the existing inspection record. The original plant, date and sign-off task are retained.</p><div data-editor-form></div><p class="pd-muted" data-editor-status></p></section>`;
    content.querySelector("[data-back-inspection]").onclick=async()=>{editor?.destroy?.();await loadInspections();activeTab=returnTab;await render();};
    const editor=mountPlantChecks(content.querySelector("[data-editor-form]"),{initialData:record.inspection_data||{},operatorName:record.inspection_data?.details?.operator||"",supervisors,onCancel:async()=>{editor?.destroy?.();await loadInspections();activeTab=returnTab;await render();},onSave:async data=>{
      const button=content.querySelector('button[type="submit"]');if(button)button.disabled=true;
      try{data.details={...(record.inspection_data?.details||{}),...(data.details||{}),plantId:record.plant_id,siteId:record.site_id};
        for(const key of ["supervisorSignoffStatus","supervisorTaskId","supervisorAssignedAt","supervisorSignedAt","supervisorSignedBy","supervisorSignoffName"]) if(record.inspection_data?.[key]!==undefined)data[key]=record.inspection_data[key];
        await callAdmin("update_plant_inspection",{inspection_id:record.id,inspection_data:data});
        alert("Inspection updated.");editor?.destroy?.();await loadInspections();activeTab=returnTab;await render();
      }catch(error){content.querySelector("[data-editor-status]").textContent=`Could not update inspection: ${error.message}`;if(button)button.disabled=false;}
    }});
  }
  function inspectionTable(rows){
    if(!rows.length)return '<div class="pd-empty">No inspections found.</div>';
    const showActions=canEditInspections || rows.some(i=>i.supervisor_task);
    return `<div class="pd-table-wrap"><table class="pd-table"><thead><tr><th>Date</th><th>Site</th><th>Plant</th><th>Operator</th><th>Outcome</th>${showActions?"<th>Action</th>":""}</tr></thead><tbody>${rows.map(i=>{
      const d=i.inspection_data||{},task=i.supervisor_task;
      const canSign=task&&task.status==="outstanding"&&task.assigned_to===profile?.id&&d.supervisorSignoffStatus==="pending";
      return `<tr><td>${esc(i.inspection_date||d.date)}</td><td>${esc(d.details?.site||siteName(i.site_id))}</td><td>${esc(d.details?.plantType)} — ${esc(d.details?.make)} (${esc(d.details?.fleetNumber)})</td><td>${esc(d.details?.operator)}</td><td><span class="pd-outcome ${String(d.status||"").toLowerCase().includes("do not use")?"pd-outcome-stop":String(d.status||"").toLowerCase().includes("minor")?"pd-outcome-minor":String(d.status||"").toLowerCase().includes("fit for use")?"pd-outcome-fit":""}">${esc(d.status)}</span></td>${showActions?`<td style="white-space:nowrap">${canEditInspections?`<button type="button" class="pd-btn primary" data-view-edit="${i.id}">View / edit</button>`:""}${canSign?` <button type="button" class="pd-btn primary" data-signoff="${i.id}">Sign off</button>`:""}</td>`:""}</tr>`;
    }).join("")}</tbody></table></div>`;
  }
  function bindInspectionActions(container){
    container.querySelectorAll("[data-view-edit]").forEach(button=>button.onclick=()=>openInspectionEditor(button.dataset.viewEdit));
    container.querySelectorAll("[data-signoff]").forEach(button=>button.onclick=()=>openInspectionSignoff(button.dataset.signoff));
  }
  async function openInspectionSignoff(inspectionId){
    const record=inspections.find(item=>item.id===inspectionId);
    const task=record?.supervisor_task;
    if(!record||!task||task.assigned_to!==profile?.id||task.status!=="outstanding")return;
    const d=record.inspection_data||{},details=d.details||{},checks=d.checks||{},comments=d.comments||{},photos=d.photos||{};
    const overlay=document.createElement("div");
    overlay.className="dgs-puwer-signoff-overlay";
    overlay.style="position:fixed;z-index:100000;inset:0;background:#0009;display:flex;align-items:flex-start;justify-content:center;padding:18px;overflow:auto";
    const checkRows=Object.entries(checks).map(([key,value])=>`<tr><td>${esc(inspectionCheckLabel(key, details.plantType))}</td><td>${esc(value)}</td><td>${esc(comments[key]||"")}</td><td>${(photos[key]||[]).map((src,i)=>`<img src="${esc(src)}" alt="Defect photo ${i+1}" style="max-width:110px;max-height:85px;margin:3px;object-fit:contain">`).join("")}</td></tr>`).join("");
    const defects=(d.defects||[]).map(x=>`<tr><td>${esc(x.reference||"")}</td><td>${esc(x.observation||"")}</td></tr>`).join("");
    overlay.innerHTML=`<div style="background:#fff;color:#17251d;border-radius:12px;padding:18px;width:min(100%,1050px);max-height:calc(100vh - 36px);overflow:auto"><div class="pd-head"><h2>Review and sign off PUWER inspection</h2><button type="button" class="pd-btn" data-close-signoff>Close</button></div><p><b>Site:</b> ${esc(details.site||siteName(record.site_id))} · <b>Operator:</b> ${esc(details.operator||"")} · <b>Plant status:</b> ${esc(d.status||"")}</p><h3>Inspection checks</h3><div class="pd-table-wrap"><table class="pd-table"><thead><tr><th>Check</th><th>Result</th><th>Comment</th><th>Photographs</th></tr></thead><tbody>${checkRows}</tbody></table></div><h3>Defects / observations</h3><div class="pd-table-wrap"><table class="pd-table"><thead><tr><th>Ref</th><th>Defect / observation</th></tr></thead><tbody>${defects||'<tr><td colspan="2">No separate defect records.</td></tr>'}</tbody></table></div><label class="pd-field">Your name for sign-off<input type="text" data-signer value="${esc(profile?.full_name||profile?.email||"")}" required></label><p class="pd-muted">By signing off, you confirm that you have reviewed the inspection, its recorded defects and photographs.</p><p class="pd-muted" data-signoff-message></p><div class="pd-actions"><button type="button" class="pd-btn primary" data-confirm-signoff>Confirm sign-off</button></div></div>`;
    document.body.append(overlay);
    overlay.querySelector("[data-close-signoff]").onclick=()=>overlay.remove();
    overlay.querySelector("[data-confirm-signoff]").onclick=async()=>{
      const name=overlay.querySelector("[data-signer]").value.trim(),button=overlay.querySelector("[data-confirm-signoff]"),message=overlay.querySelector("[data-signoff-message]");
      if(!name){message.textContent="Enter your name before signing off.";return;}
      if(!confirm("Confirm that you have reviewed this PUWER inspection and wish to sign it off?"))return;
      button.disabled=true;message.textContent="Recording sign-off…";
      try{
        await callAdmin("signoff_plant_inspection",{inspection_id:record.id,task_id:task.id,signer_name:name});
        alert("PUWER inspection signed off and the To Do task completed.");
        overlay.remove();await loadInspections();await render();
      }catch(error){message.textContent=error.message;button.disabled=false;}
    };
  }
  function createView(){
    const plantOptions = sortedDropdown(plants.map((p, i) => {
      const label = `${p.plant_type} — ${p.make_model}${p.fleet_number ? ` (${p.fleet_number})` : ""}${p.hirer ? ` · ${p.hirer}` : ""}${plants.filter(x => `${x.plant_type} — ${x.make_model}${x.fleet_number ? ` (${x.fleet_number})` : ""}${x.hirer ? ` · ${x.hirer}` : ""}` === `${p.plant_type} — ${p.make_model}${p.fleet_number ? ` (${p.fleet_number})` : ""}${p.hirer ? ` · ${p.hirer}` : ""}`).length > 1 ? ` · ${p.id.slice(0,6)}` : ""}`;
      return { id: p.id, label };
    }), option => option.label);
    content.innerHTML=`<section class="pd-card"><h3>Start a daily PUWER inspection</h3><div class="pd-grid"><label class="pd-field">Search and select active plant<input id="pd-plant" list="pd-plant-options" placeholder="Type plant, make, model or fleet number..." autocomplete="off"><datalist id="pd-plant-options">${plantOptions.map(o=>`<option value="${esc(o.label)}"></option>`).join("")}</datalist></label><label class="pd-field" id="pd-site-wrap">Select current site<select id="pd-site" required><option value="">Choose a site...</option>${sites.map(s=>`<option value="${s.id}">${esc(s.site_name)}</option>`).join("")}</select></label></div><p class="pd-muted" id="pd-plant-note">Search for a plant asset. Selecting an asset starts the inspection; select the site where the plant is currently working. You can change it whenever the plant moves.</p></section><div id="pd-form-host"></div>`;
    const plantSelect=content.querySelector("#pd-plant"), siteSelect=content.querySelector("#pd-site"), note=content.querySelector("#pd-plant-note"), host=content.querySelector("#pd-form-host");
    const selectedPlant=()=>plantOptions.find(o=>o.label===plantSelect.value)?.id;
    const selectedSite=()=>sites.find(s=>s.id===siteSelect.value)?.id;
    let preserveChosenSite = false;
    plantSelect.onchange=()=>{formMount?.destroy?.();formMount=null;host.innerHTML="";const p=plants.find(x=>x.id===selectedPlant());if(!p){note.textContent="Choose a plant from the suggestions to continue.";return;}const already=inspections.some(i=>i.plant_id===p.id&&i.inspection_date===today);if(already){note.textContent="This asset already has a completed inspection today.";return;}const assigned=!!p.site_id;siteSelect.disabled=false;if(!preserveChosenSite)siteSelect.value=assigned?p.site_id:"";preserveChosenSite=false;content.querySelector("#pd-site-wrap").hidden=false;note.textContent=assigned?`Current registered site: ${siteName(p.site_id)}. Select another site above if the plant has moved.`:"Select the site where this plant is currently working. This will become its assigned site.";
      const mount=()=>{const siteId=selectedSite();if(!siteId){host.innerHTML="";return;}host.innerHTML="<div class='pd-card'><div id='pd-existing-form'></div></div>";formMount=mountPlantChecks("#pd-existing-form",{operatorName:profile?.full_name||profile?.email||"",supervisors,initialData:{details:{site:siteName(siteId),plantType:p.plant_type,make:p.make_model,fleetNumber:p.fleet_number||"",serial:p.serial_number||""}},onCancel:()=>{formMount?.destroy?.();host.innerHTML="";},onSave:async data=>{const saveSiteId=selectedSite();if(!saveSiteId){alert("Please select a site before completing the first inspection.");return;}data.details.plantId=p.id;data.details.siteId=saveSiteId;data.details.site=siteName(saveSiteId);const date=data.date||today;try{data.supervisorSignoffStatus="pending";const {data:inspectionId,error}=await supabase.rpc("dgs_save_plant_inspection",{p_plant_id:p.id,p_site_id:saveSiteId,p_inspection_date:date,p_inspection_data:data});if(error)throw error;if(!inspectionId)throw new Error("Inspection saved without returning its record ID. Contact an administrator.");try{await callAdmin("notify_plant_isolation",{inspection_id:inspectionId});}catch(notificationError){console.warn("PUWER isolation notification could not be created:",notificationError.message);}try{await callAdmin("create_plant_inspection_signoff",{inspection_id:inspectionId,supervisor_id:data.details.signoffSupervisorId});}catch(taskError){alert(`Inspection saved, but the supervisor task could not be created: ${taskError.message}. Please contact an administrator before treating this inspection as signed off.`);await loadBase();activeTab="signoffs";await render();return;}alert("PUWER inspection saved and sent to the selected supervisor for sign-off.");await loadBase();await render();}catch(e){alert(`Could not save inspection: ${e.message}`);}}});};
      if(assigned)mount();else if(selectedSite())mount();else {host.innerHTML="";siteSelect.onchange=()=>{if(selectedSite())mount();else host.innerHTML="";};}
    };
    siteSelect.addEventListener("change",()=>{if(selectedPlant() && selectedSite()){preserveChosenSite=true;plantSelect.onchange();}});
    if(pendingPlantId){const target=plantOptions.find(o=>o.id===pendingPlantId);pendingPlantId=null;if(target){plantSelect.value=target.label;plantSelect.onchange();}}
  }
  async function historyView(){content.innerHTML=`<section class="pd-card"><h3>Inspection history</h3><div class="pd-grid"><label class="pd-field">From<input id="pd-from" type="date" value="${today}"></label><label class="pd-field">To<input id="pd-to" type="date" value="${today}"></label><label class="pd-field">Site<select id="pd-hsite"><option value="">All sites</option>${sites.map(s=>`<option value="${s.id}">${esc(s.site_name)}</option>`).join("")}</select></label></div><div class="pd-actions"><button class="pd-btn primary" id="pd-search">Search</button></div><div id="pd-history"></div></section>`;const search=async()=>{const from=content.querySelector("#pd-from").value,to=content.querySelector("#pd-to").value;if(!from||!to||from>to)return alert("Choose a valid date range.");const box=content.querySelector("#pd-history");box.textContent="Loading...";try{await loadInspections(from,to);const site=content.querySelector("#pd-hsite").value;const rows=site?inspections.filter(i=>i.site_id===site):inspections;box.innerHTML=inspectionTable(rows);bindInspectionActions(box);}catch(e){box.textContent=e.message;}};content.querySelector("#pd-search").onclick=search;await search();}
  async function reportView(){selectedReport=new Set();content.innerHTML=`<section class="pd-card"><h3>Create inspection report</h3><div class="pd-grid"><label class="pd-field">From<input id="pd-rfrom" type="date" value="${today}"></label><label class="pd-field">To<input id="pd-rto" type="date" value="${today}"></label><label class="pd-field">Site<select id="pd-rsite"><option value="">All sites</option>${sites.map(s=>`<option value="${s.id}">${esc(s.site_name)}</option>`).join("")}</select></label></div><fieldset class="pd-card" style="margin-top:12px"><legend><b>Filter by outcome</b></legend><div style="display:flex;gap:18px;flex-wrap:wrap"><label><input type="checkbox" class="pd-outcome-filter" value="Fit for use" checked> Fit for use</label><label><input type="checkbox" class="pd-outcome-filter" value="Fit for use with recorded minor defect(s)" checked> Fit for use with recorded minor defect(s)</label><label><input type="checkbox" class="pd-outcome-filter" value="Do not use" checked> Do not use</label></div></fieldset><div class="pd-actions"><button class="pd-btn primary" id="pd-rsearch">Load inspections</button><button class="pd-btn" id="pd-print-btn">Print selected</button></div><div id="pd-report-rows"></div></section>`;const search=async()=>{const from=content.querySelector("#pd-rfrom").value,to=content.querySelector("#pd-rto").value;if(!from||!to||from>to)return alert("Choose a valid date range.");const box=content.querySelector("#pd-report-rows");selectedReport=new Set();box.textContent="Loading...";try{await loadInspections(from,to);const sid=content.querySelector("#pd-rsite").value;const outcomes=[...content.querySelectorAll(".pd-outcome-filter:checked")].map(c=>c.value);const rows=inspections.filter(i=>(!sid||i.site_id===sid)&&outcomes.includes(String(i.inspection_data?.status||"")));selectedReport=new Set();box.innerHTML=rows.length?`<div class="pd-table-wrap"><table class="pd-table"><thead><tr><th><label style="display:inline-flex;align-items:center;gap:5px;white-space:nowrap"><input type="checkbox" id="pd-report-select-all" aria-label="Select all displayed inspections"> Select all</label></th><th>Date</th><th>Site</th><th>Plant / Asset</th><th>Operator</th><th>Outcome</th></tr></thead><tbody>${rows.map(i=>{const d=i.inspection_data||{};return `<tr><td><input type="checkbox" data-report-id="${i.id}"></td><td>${esc(i.inspection_date)}</td><td>${esc(d.details?.site||siteName(i.site_id))}</td><td>${esc(d.details?.plantType)} — ${esc(d.details?.make)} / ${esc(d.details?.fleetNumber)}</td><td>${esc(d.details?.operator)}</td><td>${esc(d.status)}</td></tr>`;}).join("")}</tbody></table></div>`:'<div class="pd-empty">No inspections found.</div>';
      const all=box.querySelector("#pd-report-select-all");
      const choices=[...box.querySelectorAll("[data-report-id]")];
      const syncAll=()=>{
        if(!all)return;
        const count=choices.filter(c=>c.checked).length;
        all.checked=choices.length>0&&count===choices.length;
        all.indeterminate=count>0&&count<choices.length;
      };
      choices.forEach(c=>c.onchange=()=>{
        if(c.checked)selectedReport.add(c.dataset.reportId);
        else selectedReport.delete(c.dataset.reportId);
        syncAll();
      });
      if(all)all.onchange=()=>{
        const checked=all.checked;
        choices.forEach(c=>{
          c.checked=checked;
          if(checked)selectedReport.add(c.dataset.reportId);
          else selectedReport.delete(c.dataset.reportId);
        });
        syncAll();
      };
      syncAll();
      }catch(e){box.textContent=e.message;}};content.querySelector("#pd-rsearch").onclick=search;content.querySelector("#pd-print-btn").onclick=async()=>{
      const rows=inspections.filter(i=>selectedReport.has(i.id));
      if(!rows.length)return alert("Select at least one inspection.");
      const print=root.querySelector("#pd-print");
      const logoUrl=new URL("assets/dgs-logo.webp",document.baseURI).href;
      print.innerHTML=`<h1>PUWER Plant Inspection Report</h1>
        <p class="pd-report-generated">Generated ${esc(new Date().toLocaleString("en-GB"))}</p>
        ${rows.map(i=>{
          const d=i.inspection_data||{},details=d.details||{},plantType=details.plantType||"";
          const checks=Object.entries(d.checks||{});
          const checkRows=checks.map(([k,v])=>`<tr><td class="pd-report-check">${esc(inspectionCheckLabel(k,plantType))}</td><td>${esc(v)}</td><td>${esc(d.comments?.[k]||"")}</td></tr>`).join("");
          const photoMap=d.photos||{};
          const reportPhotos=Object.entries(photoMap).flatMap(([k,imgs])=>(Array.isArray(imgs)?imgs:(imgs?[imgs]:[])).filter(Boolean).map((src,n)=>({src,label:inspectionCheckLabel(k,plantType),key:k,n} )));
          if(!reportPhotos.length){(d.defects||[]).forEach((defect,index)=>(Array.isArray(defect.photos)?defect.photos:[]).filter(Boolean).forEach((src,n)=>reportPhotos.push({src,label:defect.observation||`Defect ${index+1}`,key:defect.autoKey||defect.reference,n})));}
          const uniquePhotos=[...new Map(reportPhotos.map(item=>[item.src,item])).values()];
          const photoItems=uniquePhotos.map((item,n)=>`<figure><img src="${esc(item.src)}" alt="${esc(item.label)} photograph ${n+1}"><figcaption>${esc(item.label)}</figcaption></figure>`).join("");
          const defects=(d.defects||[]).map(x=>`<li><b>Ref ${esc(x.reference||"—")}:</b> ${esc(x.observation||"No description recorded")}${x.action?` — ${esc(x.action)}`:""}</li>`).join("");
          const outcome=String(d.status||"");
          const outcomeClass=outcome.toLowerCase().includes("do not use")?"stop":outcome.toLowerCase().includes("minor")?"minor":"fit";
          return `<section class="pd-report-inspection">
            <div class="pd-print-header"><img src="${logoUrl}" alt="DGS logo"><strong>DYNAMIC GROUND SOLUTIONS</strong><span>DGS APP V82 · PUWER Plant Inspection Report</span></div>
            <h2>${esc(plantType)} — ${esc(details.make)} (${esc(details.fleetNumber)})</h2>
            <p class="pd-report-meta"><b>Date:</b> ${esc(i.inspection_date||d.date||"")} &nbsp; <b>Time:</b> ${esc(d.time||"")}<br>
            <b>Site:</b> ${esc(details.site||siteName(i.site_id))}<br>
            <b>Operator:</b> ${esc(details.operator||"")} &nbsp; <b>Engine hours / Odometer:</b> ${esc(details.hours||"")}<br>
            <b>Outcome:</b> <span class="pd-report-outcome ${outcomeClass}">${esc(outcome||"Not recorded")}</span></p>
            <h3>Inspection checklist</h3>
            <table><thead><tr><th>Check</th><th>Result</th><th>Comments / defect reference</th></tr></thead><tbody>${checkRows}</tbody></table>
            <h3>Defects / corrective actions</h3>
            ${defects?`<ul>${defects}</ul>`:"<p>No additional defect actions recorded.</p>"}
            ${photoItems?`<h3>Defect photographs</h3><div class="pd-report-photos">${photoItems}</div>`:""}
            <p><b>Supervisor / authorised person:</b> ${esc(details.signoffSupervisor||"Not recorded")}<br>
            <b>Supervisor sign-off date / time:</b> ${esc(reportDateTime(details.supervisorDateTime||d.supervisorSignedAt||d.supervisor_signed_at))}</p>
          </section>`;
        }).join("")}`;
      // Wait for the logo and embedded inspection photos to load before opening print.
      const images=[...print.querySelectorAll("img")];
      await Promise.all(images.map(img=>img.complete?Promise.resolve():new Promise(resolve=>{
        img.onload=resolve;img.onerror=resolve;
      })));
      if(document.fonts?.ready)await document.fonts.ready;
       const originalParent=print.parentNode;
       const originalNext=print.nextSibling;
       document.body.appendChild(print);
       const restorePrintNode=()=>{
         if(originalParent){
           if(originalNext&&originalNext.parentNode===originalParent)originalParent.insertBefore(print,originalNext);
           else originalParent.appendChild(print);
         }
         window.removeEventListener("afterprint",restorePrintNode);
       };
       window.addEventListener("afterprint",restorePrintNode,{once:true});
       window.print();
    };await search();}
  (async()=>{try{await loadBase();await loadInspections();activeTab="dashboard";render();}catch(e){content.innerHTML=`<p role="alert">Could not initialise PUWER dashboard: ${esc(e.message)}</p>`;}})();
  return {refresh:async()=>{await loadBase();await loadInspections();render();},destroy:()=>{formMount?.destroy?.();document.removeEventListener("click",handlePhotoClick);root.innerHTML="";}};
}
