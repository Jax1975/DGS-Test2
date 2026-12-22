import { openPlantEquipmentCopy } from "./plant-equipment-copy.js?v=83.53";
// DGS V83.53 — supplemental equipment records and private file library.
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const trim=v=>String(v??"").trim();
export const DOCUMENT_CATEGORIES=["Lifting chart","Manual","LOLER certificate","PUWER certificate","Service / maintenance","Other"];
export const ANCILLARY_TYPES=["Auger","Breaker","Bucket","Compaction plate","Digging bucket","Ditching bucket","Forks","Grab","Grading bucket","Lifting attachment","Quick hitch","Rake","Riddle bucket","Ripper","Rock bucket","Sweeper","Tilting bucket","Trenching bucket","Other"];
export const FILE_TYPES=Object.freeze({pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
export const MAX_FILE_SIZE=20*1024*1024;
const SCALARS=[["engine_oil","Engine oil specification",250],["hydraulic_oil","Hydraulic oil specification",250],["coolant","Coolant specification",250],["certificates_url","LOLER / PUWER certificates – Dropbox URL",2048],["notes","Additional maintenance / equipment notes",2000]];
const ROW_FIELDS={wear_parts:[["item","Wear part / description",160,true],["supplier","Supplier",250],["part_number","Part number",250],["notes","Notes",500]],ancillaries:[["type","Ancillary type",160,true],["description","Type / description (e.g. ditching bucket)",250],["size","Size / capacity",250],["reference","Serial / asset reference",250],["notes","Notes",500]],additional_info:[["label","Information",160,true],["value","Details / specification",500]]};
export function plantEquipmentFileType(file){
  const name=trim(file?.name),extension=name.split(".").pop()?.toLowerCase();
  if(!name||name.length>240||/[\x00-\x1F\x7F/\\]/.test(name)||!name.includes(".")||!Object.hasOwn(FILE_TYPES,extension))throw Error("Choose a PDF, JPG, PNG, DOCX or XLSX file with a valid filename.");
  if(!Number.isSafeInteger(file?.size)||file.size<1||file.size>MAX_FILE_SIZE)throw Error("File must be between 1 byte and 20 MB.");
  return {name,extension,mime:FILE_TYPES[extension]};
}
export function validDropboxUrl(raw){
 const value=trim(raw);if(!value)return true;
 if(value.length>2048||/[\s\\\x00-\x1f\x7f]/.test(value))return false;
 return /^https:\/\/([a-z0-9-]+\.)*(dropbox\.com|dropboxusercontent\.com)([/?#][^\s]*)?$/i.test(value);
}
// Read both V83.49 records and the new format. A blank saved combined link or
// an intentionally empty additional-information list must never be re-created.
// If older records contained TWO different links, retain both for reference.
export function normalizePlantEquipmentDetails(raw={}){
 const source=raw||{},loler=trim(source.loler_url),puwer=trim(source.puwer_url);
 const distinct=Boolean(loler&&puwer&&loler!==puwer);
 const additional=Array.isArray(source.additional_info)?source.additional_info:[
   {label:"Tyre size",value:trim(source.tyre_size)},
   {label:"Blade type",value:""}
 ];
 return {...source,certificates_url:Object.hasOwn(source,"certificates_url")?trim(source.certificates_url):loler||puwer,
  additional_info:additional,legacy_links:distinct?[{label:"Previous LOLER link",url:loler},{label:"Previous PUWER link",url:puwer}]:[]};
}
export function plantEquipmentPayload(raw){
 if(Object.hasOwn(raw||{},"additional_info")&&!Array.isArray(raw.additional_info))throw Error("Invalid additional information list.");
 const source=normalizePlantEquipmentDetails(raw);
 const out={};
 for(const [key,label,max] of SCALARS){
  const value=trim(source[key]);
  if(value.length>max)throw Error(label+" is too long.");
  if(key.endsWith("_url")&&!validDropboxUrl(value))throw Error("Enter a valid HTTPS Dropbox link for "+label+".");
  out[key]=value;
 }
 for(const [group,fields] of Object.entries(ROW_FIELDS)){
  const list=source[group]??[];
  if(!Array.isArray(list)||list.length>50)throw Error("Maximum 50 entries per section.");
  out[group]=list.map(row=>{
    const item={};
    for(const [key,label,max,required] of fields){
     const val=trim(row?.[key]);if(val.length>max||required&&!val)throw Error("Complete "+label+" for every entry.");
     item[key]=val;
    }
    return item;
  });
 }
 // Preserve only genuinely distinct old links; the single editable URL is
 // authoritative from now on. This also protects a deliberately cleared URL.
 if(source.legacy_links.length===2){
  const [loler,puwer]=source.legacy_links.map(x=>x.url);
  if(!validDropboxUrl(loler)||!validDropboxUrl(puwer))throw Error("An existing certificate link is invalid. Contact an administrator before changing these details.");
  out.loler_url=loler;out.puwer_url=puwer;
 }
 if(new TextEncoder().encode(JSON.stringify(out)).length>95000)throw Error("The plant details are too long. Shorten the notes or part list.");
 return out;
}
export function filterPlantAssets(assets,{archived=false,site="",owner="",type="",term=""}={}){
 const search=trim(term).toLowerCase();
 const registrationSearch=search.replace(/\s+/g,"");
 return assets.filter(a=>(archived?a.active===false:a.active!==false)&&(!site||a.site_id===site)&&(!owner||a.asset_type===owner)&&(!type||a.plant_type===type)&&(!search||`${a.fleet_number||""} ${a.serial_number||""}`.toLowerCase().includes(search)||(registrationSearch&&trim(a.registration_number).toLowerCase().replace(/\s+/g,"").includes(registrationSearch))));
}
const sizeText=n=>n>=1048576?(n/1048576).toFixed(1)+" MB":Math.max(1,Math.ceil(n/1024))+" KB";
const dateText=v=>v?new Date(v).toLocaleDateString("en-GB",{timeZone:"Europe/London"}):"";
const styles=`
.ped-dialog{width:min(920px,calc(100% - 20px));max-height:92vh;box-sizing:border-box;padding:18px;border:1px solid #b9c9bf;border-radius:13px;background:white;color:#17251d;overflow:auto}
.ped-dialog::backdrop{background:#0b211ac2}.ped-dialog h2,.ped-dialog h3,.ped-dialog h4{margin:0 0 9px}.ped-dialog h2{font-size:21px}.ped-dialog h3{font-size:17px}.ped-dialog h4{font-size:14px}
.ped-head,.ped-actions{display:flex;align-items:center;justify-content:space-between;gap:9px;flex-wrap:wrap}.ped-actions{justify-content:flex-end}
.ped-section{border:1px solid #d5e1d9;background:white;border-radius:10px;padding:14px;margin:12px 0}
.ped-general{background:#f4f7f5}.ped-general-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px 16px;margin:12px 0 0}.ped-general-grid>div{min-width:0}.ped-general-grid dt{color:#53665b;font-size:12px;font-weight:600;margin:0 0 4px}.ped-general-grid dd{margin:0;font-size:14px;font-weight:600;overflow-wrap:anywhere;white-space:pre-wrap}.ped-general-grid .ped-general-site{grid-column:span 2}
@media(max-width:650px){.ped-general-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.ped-general-grid .ped-general-site{grid-column:1/-1}}@media(max-width:360px){.ped-general-grid{grid-template-columns:1fr}}

.ped-collapse{padding:0;overflow:hidden}.ped-collapse>summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:10px;padding:14px;font-size:16px;font-weight:700;background:#f4f7f5;color:#17452f}.ped-collapse>summary::-webkit-details-marker{display:none}.ped-collapse>summary::before{content:"▶";font-size:12px;flex:none}.ped-collapse[open]>summary::before{content:"▼"}.ped-collapse[open]>summary{border-bottom:1px solid #d5e1d9}.ped-collapse>summary:focus-visible{outline:2px solid #168447;outline-offset:-3px}.ped-count{margin-left:auto;color:#52665a;font-size:12px;font-weight:500;white-space:nowrap}.ped-collapse-body{padding:13px}.ped-collapse-body>.ped-actions{margin-bottom:8px}.ped-info-row{display:grid;grid-template-columns:minmax(130px,1fr) minmax(160px,1.5fr) auto;gap:8px;align-items:end;margin:9px 0}.ped-info-row .ped-btn{align-self:end}.ped-legacy{margin-top:9px;color:#53665b;font-size:13px}.ped-legacy a{color:#176b43;overflow-wrap:anywhere}
@media(max-width:600px){.ped-info-row{grid-template-columns:1fr}.ped-info-row .ped-btn{justify-self:end}.ped-collapse{padding:0!important}.ped-collapse>summary{padding:12px}}.ped-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px}.ped-field{display:grid;gap:5px;min-width:0;font-weight:600;font-size:13px;align-content:start}.ped-full{grid-column:1/-1}
.ped-field input,.ped-field select,.ped-field textarea{width:100%;box-sizing:border-box;padding:9px;border:1px solid #b9c9bf;border-radius:7px;font:inherit;background:white;color:#17251d;min-width:0}.ped-field textarea{resize:vertical}
.ped-value{font-weight:400;white-space:pre-wrap;overflow-wrap:anywhere}.ped-muted{font-size:13px;color:#53665b;margin:5px 0}.ped-row{border:1px solid #d5e1d9;border-radius:8px;padding:11px;margin:8px 0}.ped-btn{border:1px solid #b9c9bf;border-radius:7px;background:white;color:#17452f;font:inherit;font-weight:600;padding:9px 12px;cursor:pointer;display:inline-block;text-decoration:none;text-align:center}
.ped-btn.primary{background:#168447;color:white;border-color:#168447}.ped-btn.danger{background:#fde9e7;color:#9d2c24;border-color:#edc2bd}.ped-btn:disabled{cursor:wait;opacity:.6}.ped-error{color:#9d2c24;font-weight:600}.ped-status{min-height:18px;font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere}.ped-table-wrap{overflow:auto}.ped-table{width:100%;border-collapse:collapse;font-size:13px}.ped-table td,.ped-table th{padding:9px 6px;text-align:left;border-bottom:1px solid #e5eae6;vertical-align:top;overflow-wrap:anywhere}.ped-table th{background:#f4f6f4}.ped-doc-name{max-width:300px;overflow-wrap:anywhere}.ped-tab[aria-pressed=true]{background:#168447;color:white;border-color:#168447}.ped-savebar{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;padding:6px 0}
@media(max-width:600px){.ped-grid{grid-template-columns:1fr}.ped-dialog{padding:12px}.ped-section{padding:11px}.ped-table td,.ped-table th{padding:7px 5px}.ped-document-actions{display:flex;flex-wrap:wrap;gap:4px}.ped-doc-name{max-width:160px}}
`;
export function openPlantEquipmentDetails(root,{supabase,asset,editable,companies=[],siteName="",copyTargets=[]}){
 const dialog=document.createElement("dialog");
 dialog.className="ped-dialog";dialog.setAttribute("aria-label","Plant equipment details");
 const generalInfo=[
  ["Plant type",asset.plant_type],
  ["Make / Model",asset.make_model],
  ["Serial number",asset.serial_number],
  ["Fleet / Hire reference",asset.fleet_number],
  ["Registration number",asset.registration_number],
  ["Ownership",asset.asset_type==="DGS"?"DGS-owned":asset.asset_type==="Hired"?"Hired":asset.asset_type],
  ["Status",asset.active===false?"Archived":"Active"],
  ["Current site",siteName||"Unassigned"]
 ];
 if(asset.asset_type==="Hired")generalInfo.push(["Hirer",companies.find(c=>c.id===asset.hire_company_id)?.company_name||asset.hirer]);
 dialog.innerHTML=`<style>${styles}</style><div class="ped-head"><div><h2>Plant details</h2>${editable?"":'<p class="ped-muted">View only</p>'}</div><button type="button" class="ped-btn" data-close>Close</button></div>
 <section class="ped-section ped-general" aria-label="General plant information"><h3>General plant information</h3><dl class="ped-general-grid">${generalInfo.map(([label,value])=>`<div${label==="Current site"?' class="ped-general-site"':""}><dt>${esc(label)}</dt><dd>${esc(trim(value)||"—")}</dd></div>`).join("")}</dl></section>
 <div data-body><p>Loading plant details and documents…</p></div>`;
 root.append(dialog);
 let closed=false,busy=false,dirty=false,revision=0,docRows=[],archived=false,copyModal=null;
 const live=()=>!closed&&dialog.isConnected&&dialog.open;
 const body=dialog.querySelector("[data-body]");
 function close(force=false){
  if(closed)return;
  if(!force&&(busy||dirty&&!window.confirm("Close without saving your equipment details? Uploaded documents are saved separately.")))return;
  closed=true;copyModal?.close?.();dialog.close();dialog.remove();
 }
 dialog.querySelector("[data-close]").onclick=()=>close();
 dialog.addEventListener("cancel",e=>{e.preventDefault();close();});
 dialog.showModal();
 function status(node,message,error=false){if(!live()||!node)return;node.textContent=message;node.classList.toggle("ped-error",error);}
 function withBusy(fn){
  return async (...args)=>{
   if(!live()||busy)return;
   busy=true;const controls=[...dialog.querySelectorAll("button,input,select,textarea")],before=controls.map(n=>n.disabled);
   controls.forEach(n=>n.disabled=true);
   try{await fn(...args);}finally{busy=false;controls.forEach((n,i)=>{if(n.isConnected)n.disabled=before[i];});}
  };
 }
 async function fetchDocs(){
  const rows=[],pageSize=200;
  for(let offset=0;;offset+=pageSize){
   const {data,error}=await supabase.from("dgs_plant_equipment_documents").select("id,plant_id,category,title,file_name,file_extension,file_size,storage_path,uploaded_at,archived_at").eq("plant_id",asset.id).order("uploaded_at",{ascending:false}).order("id").range(offset,offset+pageSize-1);
   if(error)throw error;rows.push(...(data||[]));if(!live()||!data||data.length<pageSize)break;
  }
  return rows;
 }
 function field(key,label,max,value,{type="text",required=false,full=false,list=""}={}){
  const v=String(value??"");
  return `<label class="ped-field${full?" ped-full":""}">${esc(label)}${!editable?`<span class="ped-value">${esc(v||"—")}</span>`:type==="textarea"?`<textarea name="${key}" maxlength="${max}" rows="3" ${required?"required":""}>${esc(v)}</textarea>`:`<input name="${key}" type="${type}" maxlength="${max}" value="${esc(v)}" ${required?"required":""} ${list?`list="${esc(list)}"`:""}>`}</label>`;
 }
 function linkField(key,label,value){
  const v=trim(value),valid=v&&validDropboxUrl(v);
  return `<div>${field(key,label,2048,v,{type:"url"})}${valid?`<a class="ped-btn" href="${esc(v)}" target="_blank" rel="noopener noreferrer" style="margin-top:6px">Open Dropbox certificates</a>`:""}</div>`;
 }
 function rowMarkup(group,row={}){
  const fields=ROW_FIELDS[group];
  const inputs=fields.map(([key,label,max,required])=>{
   if(key==="type"&&editable){
    const options=[...new Set([...ANCILLARY_TYPES,...(row.type?[row.type]:[])])];
    return `<label class="ped-field">${esc(label)}<select name="type" required><option value="">Choose type…</option>${options.map(t=>`<option value="${esc(t)}" ${row.type===t?"selected":""}>${esc(t)}</option>`).join("")}</select></label>`;
   }
   return field(key,label,max,row[key],{required,full:key==="notes",type:key==="notes"?"textarea":"text",list:group==="wear_parts"&&key==="supplier"?"ped-suppliers":""});
  }).join("");
  if(group==="additional_info")return `<div class="ped-info-row" data-row>${inputs}${editable?'<button class="ped-btn danger" type="button" data-remove>Remove</button>':""}</div>`;
  return `<div class="ped-row" data-row><div class="ped-head"><h4>${group==="wear_parts"?"Wear part":"Ancillary item"}</h4>${editable?'<button class="ped-btn danger" type="button" data-remove>Remove</button>':""}</div><div class="ped-grid">${inputs}</div></div>`;
 }
 function drawDetails(rawData){
  const data=normalizePlantEquipmentDetails(rawData);
  let savedDetails=rawData;
  const legacyMarkup=data.legacy_links.length===2?`<details class="ped-legacy"><summary>Previous separate Dropbox links (retained for reference)</summary><p class="ped-muted">Choose or paste your shared LOLER / PUWER folder URL above. Both previous links are retained.</p>${data.legacy_links.filter(x=>validDropboxUrl(x.url)).map(x=>`<p><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.label)}</a></p>`).join("")}</details>`:"";
  function section(group,title,addLabel,emptyLabel,extra=""){
   const rows=(data[group]||[]).filter(r=>editable||group!=="additional_info"||trim(r.value));
   return `<details class="ped-section ped-collapse" data-section="${group}"><summary><span>${esc(title)}</span><span class="ped-count" data-count>${rows.length} ${rows.length===1?"entry":"entries"}</span></summary><div class="ped-collapse-body">${editable?`<div class="ped-actions"><button type="button" class="ped-btn primary" data-add="${group}">${esc(addLabel)}</button></div>`:""}${extra}<div data-list="${group}">${rows.map(r=>rowMarkup(group,r)).join("")||`<p class="ped-muted" data-empty>${esc(emptyLabel)}</p>`}</div></div></details>`;
  }
  body.innerHTML=`<div class="ped-head"><button type="button" class="ped-btn" data-copy-equipment>Copy equipment information</button><span class="ped-status" data-copy-status role="status"></span></div><form data-equipment-form><details class="ped-section ped-collapse" data-section="service"><summary><span>Service specifications</span></summary><div class="ped-collapse-body"><p class="ped-muted">Record the manufacturer's specification for this asset.</p><div class="ped-grid">${SCALARS.slice(0,3).map(([k,l,m])=>field(k,l,m,data[k])).join("")}${field("maintenance_notes","Additional maintenance / equipment notes",2000,data.notes,{type:"textarea",full:true})}</div></div></details>
  ${section("wear_parts","Wear parts and suppliers","+ Add wear part","No wear parts recorded.",`<datalist id="ped-suppliers">${companies.filter(c=>c.active&&(c.company_type==="supply"||c.company_type==="both")).map(c=>`<option value="${esc(c.company_name)}"></option>`).join("")}</datalist>`)}
  ${section("ancillaries","Ancillary items","+ Add ancillary item","No ancillary items recorded.")}
  ${section("additional_info","Additional information","+ Add information","No additional information recorded.")}
  <section class="ped-section"><h3>LOLER / PUWER certificates</h3>${linkField("certificates_url","Dropbox folder or file URL",data.certificates_url)}<p class="ped-muted">Paste the shared Dropbox link. Dropbox permissions still apply.</p>${legacyMarkup}</section>
  ${editable?'<p class="ped-status" data-save-status role="status"></p><div class="ped-savebar"><button type="submit" class="ped-btn primary">Save plant details</button></div>':""}</form>
  <section class="ped-section"><div class="ped-head"><h3>Equipment documents</h3><div class="ped-actions"><button type="button" data-doc-tab="active" class="ped-btn ped-tab">Current documents</button><button type="button" data-doc-tab="archived" class="ped-btn ped-tab">Archived documents</button></div></div>
  ${editable?`<form data-upload-form style="margin:10px 0 14px"><div class="ped-grid"><label class="ped-field">Document category<select name="category">${DOCUMENT_CATEGORIES.map(c=>`<option>${esc(c)}</option>`).join("")}</select></label><label class="ped-field">Document title<input name="title" maxlength="160" required placeholder="e.g. Lifting chart – PC290"></label><label class="ped-field ped-full">Choose file<input name="file" type="file" required accept=".pdf,.jpg,.jpeg,.png,.docx,.xlsx"></label></div><p class="ped-muted">PDF, JPG, PNG, Word (.docx) or Excel (.xlsx), up to 20 MB per file. Documents save separately from the details above.</p><div class="ped-actions"><button class="ped-btn primary" type="submit">Upload document</button></div></form>`:""}<p class="ped-status" data-doc-status role="status"></p><div data-documents></div></section>`;
  const form=body.querySelector("[data-equipment-form]");
  body.querySelector("[data-copy-equipment]").onclick=()=>{
   if(busy)return;
   if(dirty){status(body.querySelector("[data-copy-status]"),"Save your plant details before copying.",true);return;}
   copyModal=openPlantEquipmentCopy(root,{supabase,asset,sourceDetails:savedDetails,sourceRevision:revision,targets:copyTargets,normalize:normalizePlantEquipmentDetails,validate:plantEquipmentPayload,onDone:message=>status(body.querySelector("[data-copy-status]"),message)});
  };
  if(editable){
   // Native required-field validation must open any closed section before
   // the browser focuses the invalid control.
   form.addEventListener("invalid",ev=>{const section=ev.target.closest("details[data-section]");if(section)section.open=true;},true);
   const updateCount=group=>{
    const section=form.querySelector(`[data-section="${group}"]`),n=section.querySelectorAll("[data-row]").length;
    section.querySelector("[data-count]").textContent=n+" "+(n===1?"entry":"entries");
   };
   form.addEventListener("input",()=>{dirty=true;});
   form.addEventListener("change",()=>{dirty=true;});
   form.querySelectorAll("[data-add]").forEach(b=>b.onclick=()=>{
    const group=b.dataset.add,list=form.querySelector(`[data-list="${group}"]`);
    if(list.querySelectorAll("[data-row]").length>=50){status(form.querySelector("[data-save-status]"),"Maximum 50 entries per section.",true);return;}
    list.querySelector("[data-empty]")?.remove();list.insertAdjacentHTML("beforeend",rowMarkup(group));dirty=true;updateCount(group);
    list.lastElementChild.querySelector("input,select")?.focus();
   });
   form.addEventListener("click",ev=>{
    const b=ev.target.closest("[data-remove]");if(!b)return;const row=b.closest("[data-row]"),list=row.parentElement;row.remove();dirty=true;updateCount(list.dataset.list);
    if(!list.querySelector("[data-row]"))list.innerHTML='<p class="ped-muted" data-empty>No entries recorded.</p>';
   });
   form.onsubmit=ev=>{ev.preventDefault();saveDetails();};
   async function doSave(){
    const msg=form.querySelector("[data-save-status]");status(msg,"Saving plant details…");
    try{
     // Keep differing V83.49 certificate links as reference only.
     const raw=data.legacy_links.length===2?{loler_url:data.legacy_links[0].url,puwer_url:data.legacy_links[1].url}:{};
     // With repeatable fields, explicitly read only the named scalar controls.
     for(const [key] of SCALARS)raw[key]=String(form.querySelector(`[name="${key==="notes"?"maintenance_notes":key}"]`)?.value??"");
     for(const [group,fields] of Object.entries(ROW_FIELDS)){
      raw[group]=[...form.querySelectorAll(`[data-list="${group}"] [data-row]`)].map(row=>Object.fromEntries(fields.map(([key])=>[key,row.querySelector(`[name="${key}"]`).value])));
     }
     const payload=plantEquipmentPayload(raw);
     const {data:next,error}=await supabase.rpc("dgs_save_plant_equipment_details_v8349",{p_plant:asset.id,p_expected_revision:revision,p_details:payload});
     if(error)throw error;if(!Number.isInteger(next)||next!==revision+1)throw Error("The database did not confirm the saved details.");
     revision=next;dirty=false;savedDetails=payload;
     if(live()){
      // Refresh saved certificate links without resetting any equipment fields.
      for(const key of ["certificates_url"]){
       const input=form.elements.namedItem(key),host=input.closest("label").parentElement;host.querySelector("a")?.remove();
       if(payload[key])host.insertAdjacentHTML("beforeend",`<a class="ped-btn" href="${esc(payload[key])}" target="_blank" rel="noopener noreferrer" style="margin-top:6px">Open Dropbox certificates</a>`);
      }
     }
     status(msg,"Plant details saved.");
    }catch(error){status(msg,"Could not save: "+error.message,true);}
   }
   const saveDetails=withBusy(doSave);
  }else form.onsubmit=e=>e.preventDefault();
  body.querySelectorAll("[data-doc-tab]").forEach(b=>b.onclick=()=>{archived=b.dataset.docTab==="archived";drawDocuments();});
  const uploadForm=body.querySelector("[data-upload-form]");
  if(uploadForm){
   const upload=withBusy(async()=>{
    const msg=body.querySelector("[data-doc-status]"),file=uploadForm.elements.file.files[0],title=trim(uploadForm.elements.title.value),category=uploadForm.elements.category.value;
    let path=null,registered=false;
    try{
     const info=plantEquipmentFileType(file);if(!title||title.length>160||!DOCUMENT_CATEGORIES.includes(category))throw Error("Enter a title and choose a category.");
     const id=crypto.randomUUID();path=asset.id+"/"+id+"."+info.extension;
     status(msg,"Uploading document…");
     const bucket=supabase.storage.from("dgs-plant-equipment");
     const {error:uploadError}=await bucket.upload(path,file,{contentType:info.mime,upsert:false});if(uploadError)throw uploadError;
     const {data,error}=await supabase.rpc("dgs_register_plant_equipment_document_v8349",{p_plant:asset.id,p_document:id,p_category:category,p_title:title,p_file_name:info.name,p_extension:info.extension,p_size:file.size});
     if(error)throw error;if(data!==id)throw Error("The database did not confirm the document registration.");
     registered=true;uploadForm.reset();archived=false;
     docRows=await fetchDocs();if(live())drawDocuments();
     status(msg,"Document uploaded.");
    }catch(error){
     // Storage RLS prevents deletion if registration actually committed but
     // its response was lost. Only an unregistered upload can be cleaned up.
     if(path&&!registered)try{await supabase.storage.from("dgs-plant-equipment").remove([path]);}catch{}
     status(msg,registered?"Document saved, but the list could not refresh. Reopen Plant Details.":"Could not confirm upload: "+error.message+". Reopen Plant Details to check before retrying.",true);
    }
   });
   uploadForm.onsubmit=e=>{e.preventDefault();upload();};
  }
  drawDocuments();
 }
 function drawDocuments(){
  if(!live())return;
  body.querySelectorAll("[data-doc-tab]").forEach(b=>b.setAttribute("aria-pressed",String((b.dataset.docTab==="archived")===archived)));
  const rows=docRows.filter(d=>Boolean(d.archived_at)===archived),host=body.querySelector("[data-documents]");
  host.innerHTML=rows.length?`<div class="ped-table-wrap"><table class="ped-table"><thead><tr><th>Document</th><th>Category</th><th>Uploaded</th><th>Action</th></tr></thead><tbody>${rows.map(d=>`<tr><td class="ped-doc-name"><b>${esc(d.title)}</b><div class="ped-muted">${esc(d.file_name)} · ${sizeText(d.file_size)}</div></td><td>${esc(d.category)}</td><td>${dateText(d.uploaded_at)}</td><td><div class="ped-actions ped-document-actions" style="justify-content:flex-start"><button class="ped-btn primary" type="button" data-open-doc="${esc(d.id)}">${['pdf','jpg','jpeg','png'].includes(d.file_extension)?"Open":"Download"}</button>${editable?`<button class="ped-btn ${archived?"":"danger"}" type="button" data-archive-doc="${esc(d.id)}">${archived?"Restore":"Archive"}</button>`:""}</div></td></tr>`).join("")}</tbody></table></div>`:`<p class="ped-muted">No ${archived?"archived":"current"} documents.</p>`;
  host.querySelectorAll("[data-open-doc]").forEach(b=>b.onclick=()=>{
   const d=rows.find(x=>x.id===b.dataset.openDoc);if(!d||busy)return;
   // Open synchronously in response to the click to avoid popup blockers.
   const w=window.open("","_blank");if(!w){status(body.querySelector("[data-doc-status]"),"Allow pop-ups to open this document.",true);return;}
   w.opener=null;
   b.disabled=true;
   (async()=>{try{
    const preview=['pdf','jpg','jpeg','png'].includes(d.file_extension);
    const {data,error}=await supabase.storage.from("dgs-plant-equipment").createSignedUrl(d.storage_path,300,preview?undefined:{download:d.file_name});
    if(error)throw error;if(!data?.signedUrl||!/^https?:\/\//i.test(data.signedUrl))throw Error("Document link was not returned.");
    if(!live()){w.close();return;}w.location.href=data.signedUrl;
   }catch(error){w.close();status(body.querySelector("[data-doc-status]"),"Could not open document: "+error.message,true);}finally{if(b.isConnected)b.disabled=false;}})();
  });
  host.querySelectorAll("[data-archive-doc]").forEach(b=>b.onclick=()=>{
   const d=rows.find(x=>x.id===b.dataset.archiveDoc);if(!d||busy||!editable)return;
   const next=!d.archived_at;if(!window.confirm((next?"Archive":"Restore")+" this document? "+(next?"The original file will be retained.":"It will return to current documents.")))return;
   withBusy(async()=>{
    const msg=body.querySelector("[data-doc-status]");status(msg,next?"Archiving document…":"Restoring document…");
    try{
     const {data,error}=await supabase.rpc("dgs_archive_plant_equipment_document_v8349",{p_document:d.id,p_archive:next});
     if(error)throw error;if(data!==d.id)throw Error("The database did not confirm the change.");
     docRows=await fetchDocs();if(live())drawDocuments();status(msg,next?"Document archived.":"Document restored.");
    }catch(error){status(msg,"Could not confirm change: "+error.message+". Reopen Plant Details to check.",true);}
   })();
  });
 }
 (async()=>{try{
  const [result,docs]=await Promise.all([supabase.from("dgs_plant_equipment_details").select("plant_id,details,revision").eq("plant_id",asset.id).maybeSingle(),fetchDocs()]);
  if(!live())return;if(result.error)throw result.error;
  revision=result.data?.revision||0;docRows=docs;drawDetails(result.data?.details||{});
 }catch(error){if(live())body.innerHTML=`<p class="ped-error" role="alert">Could not load plant details: ${esc(error.message)}</p><p>Close and reopen the record to try again.</p>`;}})();
 return {close:()=>close(true),isBusy:()=>busy,hasUnsavedChanges:()=>dirty};
}
