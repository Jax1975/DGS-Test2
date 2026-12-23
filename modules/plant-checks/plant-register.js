import { sortedDropdown } from "../dropdown-sort.js";
import { openPlantEquipmentDetails, filterPlantAssets } from "./plant-equipment-details.js?v=83.53";

/** DGS Plant Register - asset management with searchable filters. */
export function mountPlantRegister(target, { supabase, profile, canManageDgs = false, onBack } = {}) {
  const root = typeof target === "string" ? document.querySelector(target) : target;
  if (!root) throw new Error("Plant Register mount target not found");
  if (!supabase || !profile) throw new Error("Plant Register requires an authenticated Supabase client and profile");
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const plantTypes = sortedDropdown(["Excavator","Dozer","Piling rig","Articulated dump truck (ADT)","Powder silo trailer","Silo","Generator","Pump","Fuel tank / bowser","Vacuum tank","Tractor","Roller","Telehandler","ATV","Loading shovel","Crusher","Screener","Wirtgen / milling machine","Tractor and spreader","Tractor and Stehr dust free stabiliser","Other"]);
  const canEdit = ["Super Admin","Admin","Plant"].includes(profile.role);
  const isManager = ["Manager","Ops Manager"].includes(profile.role);
  const canViewArchived = canEdit || isManager;
  const canEditAsset = asset => canEdit || (isManager && asset.asset_type === "Hired");
  const managerSave = (record, assetId = null) => supabase.rpc("dgs_manager_save_hired_plant_v8352", {
    p_asset_id: assetId, p_site_id: record.site_id || null,
    p_plant_type: record.plant_type, p_make_model: record.make_model,
    p_serial_number: record.serial_number || null, p_fleet_number: record.fleet_number || null,
    p_hire_company_id: record.hire_company_id || null,
    p_registration_number: record.registration_number || null
  });
  let hireFieldSequence=0;
  let sites=[], assets=[], companies=[], activeTab=canManageDgs?"DGS":"Hired", showArchived=false, saving=false;
  let equipmentModal=null;
  const filterState={site:"",owner:"",type:"",term:""};
  root.innerHTML=`<style>
  .pr-wrap{display:grid;gap:18px;color:#17251d}.pr-toolbar,.pr-tabs,.pr-actions,.pr-filters{display:flex;gap:9px;align-items:center;justify-content:space-between;flex-wrap:wrap}.pr-tabs{justify-content:flex-start}.pr-filters{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));align-items:end}.pr-filter select{min-width:0}.pr-tab,.pr-btn{border:1px solid #cbd5e1;border-radius:8px;padding:9px 13px;background:#f3f4f6;color:#172033;font:inherit;cursor:pointer}.pr-tab[aria-selected="true"],.pr-btn.primary,.pr-btn.edit-btn,.pr-btn.restore-btn{background:#168447;color:#fff;border-color:#168447}.pr-btn.archive-btn{background:#c62828;color:#fff;border-color:#c62828}.pr-btn:hover{filter:brightness(.96)}.pr-card{background:#fff;border:1px solid #dbe2ea;border-radius:12px;padding:15px}.pr-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:13px;align-items:start}.pr-grid label,.pr-filter{display:grid;gap:6px;font-weight:600;font-size:13px;min-width:0;align-content:start}.pr-grid input,.pr-grid select,.pr-filter input,.pr-filter select{width:100%;box-sizing:border-box;border:1px solid #cbd5e1;border-radius:7px;padding:9px;font:inherit;background:#fff;color:#172033}.pr-grid input:not([type=hidden]),.pr-grid select{height:38px;min-height:38px;max-height:38px;line-height:normal;padding:8px 9px}.pr-grid input[type=hidden]{display:none}.pr-hire-field{display:grid;gap:6px;min-width:0;align-content:start}.pr-hire-control{position:relative}.pr-hire-menu{position:absolute;top:calc(100% + 3px);left:0;right:0;max-height:230px;overflow:auto;z-index:30;background:#fff;border:1px solid #b9c9bf;border-radius:7px;box-shadow:0 5px 15px #0002;padding:4px;color:#17251d;font-size:13px;font-weight:400}.pr-hire-menu[hidden]{display:none!important}.pr-hire-option{padding:9px 8px;border-radius:4px;cursor:pointer;overflow-wrap:anywhere}.pr-hire-option:hover,.pr-hire-option[aria-selected=true]{background:#e4f2e9;color:#17452f}.pr-hire-empty{color:#526174;padding:9px 8px}.pr-table-wrap{overflow:auto}.pr-table{width:100%;border-collapse:collapse;font-size:14px}.pr-table th,.pr-table td{text-align:left;padding:9px;border-bottom:1px solid #e5eaf0;vertical-align:middle}.pr-table th{background:#f7f9fc;white-space:nowrap}.pr-note,.pr-status{color:#526174;font-size:13px}.pr-empty{padding:18px;text-align:center;color:#64748b;background:#f8fafc;border-radius:8px}.pr-modal{position:fixed;z-index:100001;inset:0;background:#0008;display:flex;align-items:center;justify-content:center;padding:18px}.pr-modal>section{background:#fff;color:#172033;border-radius:12px;padding:20px;width:min(720px,100%);max-height:90vh;overflow:auto}.pr-actions{justify-content:flex-end;margin-top:14px}@media(max-width:600px){.pr-table{font-size:12px}.pr-table th,.pr-table td{padding:7px}}
  </style><section class="pr-wrap"><div class="pr-toolbar"><div><h2 style="margin:0">Plant Register</h2><p class="pr-note" style="margin:5px 0 0">${isManager?"View all plant and add or edit hired plant only.":"Add plant assets and view active plant available for PUWER inspections."}</p></div><button type="button" class="pr-btn" data-back>← Back</button></div><section class="pr-card"><div class="pr-tabs" role="tablist" aria-label="Plant asset type">${canManageDgs?'<button type="button" class="pr-tab" data-tab="DGS" aria-selected="true">Add DGS Plant</button>':''}<button type="button" class="pr-tab" data-tab="Hired" aria-selected="${canManageDgs?'false':'true'}">Add Hired Plant</button><button type="button" class="pr-tab" data-tab="register" aria-selected="false">Full Plant Register</button></div><div id="pr-panel" style="margin-top:16px"></div></section></section>`;
  const panel=root.querySelector("#pr-panel");
  root.querySelector("[data-back]").onclick=()=>onBack?.();
  root.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{activeTab=b.dataset.tab;root.querySelectorAll("[data-tab]").forEach(t=>t.setAttribute("aria-selected",String(t===b)));renderPanel();});
  async function loadSites(){let query=supabase.from("dgs_sites").select("id,site_name,active");if(!isManager)query=query.eq("active",true);const {data,error}=await query.order("site_name");if(error)throw error;sites=sortedDropdown(data,s=>s.site_name);}
  async function loadAssets(){const {data,error}=await supabase.from("plants").select("id,asset_type,site_id,plant_type,make_model,serial_number,fleet_number,registration_number,hirer,hire_company_id,active,created_at");if(error)throw error;assets=(data||[]).filter(a=>canViewArchived||a.active!==false);}
  async function loadCompanies(){const {data,error}=await supabase.from("dgs_hire_companies").select("id,company_name,active,company_type").order("company_name");if(error)throw error;companies=sortedDropdown(data,c=>c.company_name);}
  const isHireCompany = c => c.company_type==="hire"||c.company_type==="both";
  const canSelectHirer = c => c.active===true&&isHireCompany(c);
  function hireCompanyLabel(c){
    const restrictions=[!c.active?"archived":"",!isHireCompany(c)?"supplier only":""].filter(Boolean);
    return c.company_name+(restrictions.length?" ("+restrictions.join(", ")+" — existing asset)":"");
  }
  function hireCompanyField(asset=null){
    const id=asset?.hire_company_id||"";
    const initial=companies.find(c=>String(c.id)===String(id));
    const uid="pr-hirer-"+(++hireFieldSequence);
    const required=!(asset&&!id);
    const label=initial?hireCompanyLabel(initial):"";
    const placeholder=required?"Type or select a hire company…":"No hirer recorded (optional)";
    return `<div class="pr-hire-field" data-hire-field><label for="${uid}">Hirer</label><div class="pr-hire-control"><input id="${uid}" type="text" role="combobox" aria-autocomplete="list" aria-haspopup="listbox" aria-expanded="false" aria-controls="${uid}-list" aria-describedby="${uid}-note" data-hire-search autocomplete="off" ${required?"required":""} value="${esc(label)}" placeholder="${esc(placeholder)}"><input type="hidden" name="hire_company_id" value="${esc(id)}"><div id="${uid}-list" class="pr-hire-menu" role="listbox" aria-label="Hire companies" hidden></div></div><span id="${uid}-note" class="pr-note">${companies.some(canSelectHirer)?"Start typing a company name or choose from the list.":"No active hire companies. Add or restore a hire company in the Hire/Supply Chain Company register first."}</span></div>`;
  }
  function bindHireCompanyField(form){
    const field=form.querySelector("[data-hire-field]");
    if(!field)return;
    const input=field.querySelector("[data-hire-search]"), hidden=field.querySelector('[name="hire_company_id"]'), menu=field.querySelector('[role="listbox"]');
    const choices=companies.filter(c=>canSelectHirer(c)||String(c.id)===hidden.defaultValue);
    let matches=[], highlighted=-1;
    const label=hireCompanyLabel;
    const normal=v=>String(v??"").trim().toLowerCase();
    const exact=()=>choices.find(c=>normal(c.company_name)===normal(input.value)||normal(label(c))===normal(input.value));
    function sync(){
      const choice=exact();
      hidden.value=choice?String(choice.id):"";
      input.setCustomValidity(!choice&&(input.value.trim()||input.required)?"Select a hire company from the suggestions.":"");
    }
    function close(){
      menu.hidden=true;input.setAttribute("aria-expanded","false");input.removeAttribute("aria-activedescendant");highlighted=-1;
    }
    function highlight(index){
      highlighted=index;
      const options=menu.querySelectorAll("[data-hire-index]");
      options.forEach((node,i)=>node.setAttribute("aria-selected",String(i===index)));
      if(index>=0&&options[index]){input.setAttribute("aria-activedescendant",options[index].id);options[index].scrollIntoView({block:"nearest"});}
      else input.removeAttribute("aria-activedescendant");
    }
    function draw(query=input.value){
      const term=normal(query);
      matches=choices.filter(c=>normal(c.company_name).includes(term)||normal(label(c)).includes(term));
      menu.innerHTML=matches.length?matches.map((c,i)=>`<div id="${menu.id}-option-${i}" role="option" class="pr-hire-option" data-hire-index="${i}" aria-selected="false">${esc(label(c))}</div>`).join(""):'<div class="pr-hire-empty" role="presentation">No matching hire companies.</div>';
      menu.hidden=false;input.setAttribute("aria-expanded","true");highlighted=-1;input.removeAttribute("aria-activedescendant");
    }
    function choose(choice){
      if(!choice)return;
      input.value=label(choice);sync();close();
    }
    input.addEventListener("focus",()=>draw(exact()?"":input.value));
    input.addEventListener("click",()=>{if(menu.hidden)draw(exact()?"":input.value);});
    input.addEventListener("input",()=>{sync();draw();});
    input.addEventListener("blur",()=>{sync();setTimeout(()=>{if(document.activeElement!==input)close();},180);});
    menu.addEventListener("mousedown",e=>{if(e.target.closest("[data-hire-index]"))e.preventDefault();});
    menu.addEventListener("click",e=>{const option=e.target.closest("[data-hire-index]");if(option)choose(matches[Number(option.dataset.hireIndex)]);});
    input.addEventListener("keydown",e=>{
      if(e.key==="Escape"&&!menu.hidden){e.preventDefault();e.stopPropagation();close();return;}
      if(e.key==="ArrowDown"||e.key==="ArrowUp"){
        e.preventDefault();if(menu.hidden)draw(exact()?"":input.value);
        if(matches.length)highlight(e.key==="ArrowDown"?Math.min(highlighted+1,matches.length-1):highlighted<0?matches.length-1:Math.max(highlighted-1,0));
      }else if(e.key==="Enter"&&!menu.hidden){
        e.preventDefault();
        const choice=highlighted>=0?matches[highlighted]:exact()||(matches.length===1?matches[0]:null);
        if(choice)choose(choice);
      }else if(e.key==="Tab"){sync();close();}
    });
    form.addEventListener("reset",()=>queueMicrotask(()=>{sync();close();}));
    sync();
  }
  function renderForm(type){const isDgs=type==="DGS";if(isDgs&&!canManageDgs){activeTab="Hired";return renderPanel();}panel.innerHTML=`<h3 style="margin:0 0 6px">Add ${isDgs?"DGS-owned":"hired"} plant</h3><p class="pr-note">${isDgs?"Only Super Admin, Admin and Plant can add DGS-owned assets.":(isManager?"Managers can add and edit hired plant only.":"All users with Plant Checks access can add hired plant.")}</p><form id="pr-form"><div class="pr-grid"><label>Project / Site<select name="site_id" required><option value="">Select site...</option>${sites.filter(s=>s.active!==false).map(s=>`<option value="${esc(s.id)}">${esc(s.site_name)}</option>`).join("")}</select></label><label>Plant type<select name="plant_type" required><option value="">Select plant type...</option>${plantTypes.map(t=>`<option>${esc(t)}</option>`).join("")}</select></label><label>Make / Model<input name="make_model" maxlength="160" required placeholder="Enter make and model"></label><label>Serial number<input name="serial_number" maxlength="120" placeholder="Enter serial number"></label><label>${isDgs?"Fleet number":"Fleet number / Hire reference"}<input name="fleet_number" maxlength="120" placeholder="Enter fleet number or hire reference"></label><label>Registration number (if applicable)<input name="registration_number" maxlength="40" placeholder="e.g. AB26 CDE"></label>${isDgs?"":hireCompanyField()}</div><div class="pr-actions"><button class="pr-btn primary" type="submit">Save ${isDgs?"DGS":"hired"} plant</button></div><p class="pr-status" id="pr-status" role="status"></p></form>`;
    const form=panel.querySelector("#pr-form");bindHireCompanyField(form);form.onsubmit=async e=>{e.preventDefault();if(saving)return;const fd=new FormData(form);const record={asset_type:type,site_id:String(fd.get("site_id")),plant_type:String(fd.get("plant_type")),make_model:String(fd.get("make_model")).trim(),serial_number:String(fd.get("serial_number")||"").trim()||null,fleet_number:String(fd.get("fleet_number")||"").trim()||null,registration_number:String(fd.get("registration_number")||"").trim()||null,hire_company_id:String(fd.get("hire_company_id")||"")||null,created_by:profile.id};if(!record.site_id||!record.plant_type||!record.make_model||(!isDgs&&!record.hire_company_id))return;saving=true;const button=form.querySelector("button[type=submit]"),status=form.querySelector("#pr-status");button.disabled=true;status.textContent="Saving plant asset...";try{const {error}=isManager?await managerSave(record):await supabase.from("plants").insert(record);if(error)throw error;status.textContent="Plant asset saved successfully.";form.reset();await loadAssets();window.dispatchEvent(new CustomEvent("dgs:plant-assets-updated"));}catch(error){status.textContent=`Could not save plant: ${error.message}`;}finally{saving=false;button.disabled=false;}};
  }
  function openEdit(asset){if(!canEditAsset(asset))return;const modal=document.createElement("div");modal.className="pr-modal";modal.innerHTML=`<section><div class="pr-toolbar"><h2 style="margin:0">Edit plant asset</h2><button type="button" class="pr-btn" data-close>Close</button></div><form data-edit-form><div class="pr-grid"><label>Ownership<input value="${asset.asset_type==="DGS"?"DGS-owned":"Hired"}" disabled></label><label>Project / Site<select name="site_id"><option value="">Unassigned</option>${sites.filter(s=>s.active!==false||s.id===asset.site_id).map(s=>`<option value="${esc(s.id)}" ${s.id===asset.site_id?"selected":""}>${esc(s.site_name)}${s.active===false?" (archived)":""}</option>`).join("")}</select></label><label>Plant type<select name="plant_type">${plantTypes.map(t=>`<option ${t===asset.plant_type?"selected":""}>${esc(t)}</option>`).join("")}</select></label><label>Make / Model<input name="make_model" value="${esc(asset.make_model)}" required maxlength="160"></label><label>Serial number<input name="serial_number" value="${esc(asset.serial_number||"")}" maxlength="120"></label><label>Fleet / Hire reference<input name="fleet_number" value="${esc(asset.fleet_number||"")}" maxlength="120"></label><label>Registration number (if applicable)<input name="registration_number" value="${esc(asset.registration_number||"")}" maxlength="40" placeholder="e.g. AB26 CDE"></label>${asset.asset_type==="Hired"?hireCompanyField(asset):""}</div><p class="pr-status" data-edit-status></p><div class="pr-actions"><button type="button" class="pr-btn" data-close>Cancel</button><button class="pr-btn primary" type="submit">Save changes</button></div></form></section>`;document.body.append(modal);bindHireCompanyField(modal.querySelector("form"));modal.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>modal.remove());modal.querySelector("form").onsubmit=async e=>{e.preventDefault();const fd=new FormData(e.currentTarget),button=e.currentTarget.querySelector("button[type=submit]"),status=modal.querySelector("[data-edit-status]");button.disabled=true;status.textContent="Saving changes...";const changes={site_id:String(fd.get("site_id")||"")||null,plant_type:String(fd.get("plant_type")),make_model:String(fd.get("make_model")||"").trim(),serial_number:String(fd.get("serial_number")||"").trim()||null,fleet_number:String(fd.get("fleet_number")||"").trim()||null,registration_number:String(fd.get("registration_number")||"").trim()||null,... (asset.asset_type==="Hired"?{hire_company_id:String(fd.get("hire_company_id")||"")||null}:{})};try{const {error}=isManager?await managerSave(changes,asset.id):await supabase.from("plants").update(changes).eq("id",asset.id);if(error)throw error;await loadAssets();modal.remove();renderRegister();}catch(error){status.textContent=`Could not update plant: ${error.message}`;button.disabled=false;}};}
  async function setArchived(asset, restoring){
    if(!canEdit)return;
    const action=restoring?"restore":"archive";
    const prompt=restoring?`Restore ${asset.fleet_number||asset.make_model} to active plant?`:`Archive ${asset.fleet_number||asset.make_model}? Existing inspection records will be retained.`;
    if(!confirm(prompt))return;
    try{
      // Archived plant has active=false; restored plant has active=true.
      const {data,error}=await supabase.from("plants").update({active:restoring}).eq("id",asset.id).select("id,active").single();
      if(error)throw error;
      if(!data||data.id!==asset.id||data.active!==restoring)throw new Error("The plant status was not saved.");
      await loadAssets();
      renderRegister();
      window.dispatchEvent(new CustomEvent("dgs:plant-assets-updated"));
    }catch(error){alert(`Could not ${action} plant: ${error.message}`);}
  }
  function renderRegister(){
    const siteById=new Map(sites.map(s=>[s.id,s.site_name]));
    const availableTypes=sortedDropdown([...new Set([...plantTypes,...assets.map(a=>a.plant_type).filter(Boolean)])]);
    panel.innerHTML=`<div class="pr-toolbar"><h3 style="margin:0">Plant Register</h3>${canViewArchived?`<div class="pr-tabs"><button type="button" class="pr-tab" data-asset-state="active" aria-selected="${!showArchived}">Active plant</button><button type="button" class="pr-tab" data-asset-state="archived" aria-selected="${showArchived}">Archived plant</button></div>`:""}</div>
      <div class="pr-filters" style="margin:12px 0"><label class="pr-filter">Filter by site<select id="pr-filter-site"><option value="">All sites</option>${sites.map(s=>`<option value="${esc(s.id)}">${esc(s.site_name)}${s.active===false?" (archived)":""}</option>`).join("")}</select></label><label class="pr-filter">Plant type<select id="pr-filter-type"><option value="">All plant types</option>${availableTypes.map(t=>`<option value="${esc(t)}">${esc(t)}</option>`).join("")}</select></label><label class="pr-filter">Ownership<select id="pr-filter-owner"><option value="">DGS and hired</option><option value="DGS">DGS-owned</option><option value="Hired">Hired</option></select></label><label class="pr-filter">Asset number<input id="pr-filter-asset" placeholder="Fleet / serial / registration"></label></div><div id="pr-assets"></div><p class="pr-note">${isManager?"DGS-owned plant is view only. Managers can edit hired assets but cannot archive or restore plant.":"Archiving removes an asset from active plant selection for new inspections. Existing inspection records are retained."}</p>`;
    panel.querySelectorAll("[data-asset-state]").forEach(b=>b.onclick=()=>{showArchived=b.dataset.assetState==="archived";renderRegister();});
    for(const [key,id] of Object.entries({site:"pr-filter-site",owner:"pr-filter-owner",type:"pr-filter-type",term:"pr-filter-asset"})){
      const control=panel.querySelector("#"+id);control.value=filterState[key];
      if(control.tagName==="SELECT"&&control.selectedIndex<0){control.value="";filterState[key]="";}
    }
    const draw=()=>{
      filterState.site=panel.querySelector("#pr-filter-site").value;
      filterState.owner=panel.querySelector("#pr-filter-owner").value;
      filterState.type=panel.querySelector("#pr-filter-type").value;
      filterState.term=panel.querySelector("#pr-filter-asset").value;
      const rows=filterPlantAssets(assets,{...filterState,archived:showArchived});
      rows.sort((a,b)=>{
        const av=String(a.fleet_number||"").trim(),bv=String(b.fleet_number||"").trim();
        if(!av&&!bv)return 0;if(!av)return 1;if(!bv)return -1;
        return av.localeCompare(bv,undefined,{numeric:true,sensitivity:"base"});
      });
      panel.querySelector("#pr-assets").innerHTML=rows.length?`<div class="pr-table-wrap"><table class="pr-table"><thead><tr><th>Ownership</th><th>Hirer</th><th>Plant type</th><th>Make / Model</th><th>Serial number</th><th>Fleet / Hire ref</th><th>Current site</th>${canViewArchived?"<th>Action</th>":""}</tr></thead><tbody>${rows.map(a=>`<tr><td>${a.asset_type==="DGS"?"DGS-owned":"Hired"}</td><td>${esc(companies.find(c=>c.id===a.hire_company_id)?.company_name||a.hirer||"—")}</td><td>${esc(a.plant_type)}</td><td>${esc(a.make_model)}</td><td>${esc(a.serial_number||"—")}</td><td>${esc(a.fleet_number||"—")}${a.registration_number?`<div class="pr-note">Reg: ${esc(a.registration_number)}</div>`:""}</td><td>${esc(siteById.get(a.site_id)||"Unassigned")}</td>${canViewArchived?`<td><div class="pr-actions" style="justify-content:flex-start;margin-top:0"><button type="button" class="pr-btn" data-plant-details="${esc(a.id)}">Plant details</button>${canEditAsset(a)?`<button type="button" class="pr-btn edit-btn" data-edit="${esc(a.id)}">Edit</button>`:`<span class="pr-note">View only</span>`}${canEdit?`<button type="button" class="pr-btn ${showArchived?"restore-btn":"archive-btn"}" data-archive="${esc(a.id)}">${showArchived?"Restore":"Archive"}</button>`:""}</div></td>`:""}</tr>`).join("")}</tbody></table></div>`:'<div class="pr-empty">No plant assets match these filters.</div>';
      panel.querySelectorAll("[data-plant-details]").forEach(b=>b.onclick=()=>{
        const a=assets.find(x=>x.id===b.dataset.plantDetails);
        if(!a||!canViewArchived)return;
        equipmentModal?.close?.();
        equipmentModal=openPlantEquipmentDetails(root,{supabase,asset:a,editable:canEditAsset(a),companies,siteName:siteById.get(a.site_id),copyTargets:assets.filter(t=>t.id!==a.id&&t.active!==false&&canEditAsset(t)&&t.plant_type===a.plant_type).map(t=>({...t,siteName:siteById.get(t.site_id)||"Unassigned"}))});
      });
      panel.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>{const a=assets.find(x=>x.id===b.dataset.edit);if(a)openEdit(a);});
      panel.querySelectorAll("[data-archive]").forEach(b=>b.onclick=()=>{const a=assets.find(x=>x.id===b.dataset.archive);if(a)setArchived(a,a.active===false);});
    };
    ["#pr-filter-site","#pr-filter-type","#pr-filter-owner"].forEach(sel=>panel.querySelector(sel).onchange=draw);panel.querySelector("#pr-filter-asset").oninput=draw;draw();
  }
  function renderPanel(){if(activeTab==="register")return renderRegister();if(activeTab==="DGS"&&!canManageDgs){activeTab="Hired";return renderPanel();}renderForm(activeTab);}
  async function init(){panel.textContent="Loading sites, hire companies and plant assets...";try{await Promise.all([loadSites(),loadAssets(),loadCompanies()]);renderPanel();}catch(error){panel.innerHTML=`<p class="pr-status" role="alert">Could not load the plant register: ${esc(error.message)}</p>`;}}
  init();return{refresh:async()=>{await Promise.all([loadCompanies(),loadAssets()]);renderPanel();},destroy:()=>{equipmentModal?.close?.();root.innerHTML="";}};
}
