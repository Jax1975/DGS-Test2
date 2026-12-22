// DGS V83.53 — overwrite selected saved equipment information, with preview.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const trim=v=>String(v??'').trim();
const norm=v=>trim(v).toLowerCase().replace(/\s+/g,' ');
const clone=v=>JSON.parse(JSON.stringify(v??{}));
export const COPY_SCALARS=[['engine_oil','Engine oil specification'],['hydraulic_oil','Hydraulic oil specification'],['coolant','Coolant specification'],['notes','Maintenance / equipment notes']];
export const COPY_LISTS={
 wear_parts:{title:'Wear parts and suppliers',fields:['item','supplier','part_number','notes'],identity:['item']},
 ancillaries:{title:'Ancillary items',fields:['type','description','size','reference','notes'],identity:['type','description']},
 additional_info:{title:'Additional information',fields:['label','value'],identity:['label']}
};
export const MAX_COPY_TARGETS=50;
const identity=(group,row)=>JSON.stringify(COPY_LISTS[group].identity.map(k=>norm(row[k])));
const refIdentity=row=>JSON.stringify([norm(row.type),norm(row.description),norm(row.size)]);
function sourceRow(group,row){
 const out={};
 for(const key of COPY_LISTS[group].fields)out[key]=key==='reference'?'':trim(row[key]);
 return out;
}
function rowName(group,row){
 if(group==='wear_parts')return trim(row.item)||'Unnamed wear part';
 if(group==='additional_info')return trim(row.label)||'Unnamed information';
 return [row.type,row.description,row.size].map(trim).filter(Boolean).join(' – ')||'Unnamed ancillary item';
}
function rowText(group,row){
 if(group==='wear_parts')return [row.item,row.supplier,row.part_number&&'Part no: '+row.part_number,row.notes].map(trim).filter(Boolean).join(' · ');
 if(group==='additional_info')return [row.label,row.value].map(trim).filter(Boolean).join(': ');
 return [row.type,row.description,row.size,row.reference&&'Asset ref: '+row.reference,row.notes].map(trim).filter(Boolean).join(' · ');
}
// Retain uniquely identifiable destination references; never duplicate source
// references, transfer references onto a different item or silently delete one.
function retainAncillaryReferences(oldRows,nextRows){
 for(const old of oldRows){
  if(!trim(old.reference))continue;
  const id=refIdentity(old),matches=nextRows.filter(r=>refIdentity(r)===id);
  const oldMatches=oldRows.filter(r=>refIdentity(r)===id);
  if(oldMatches.length!==1||matches.length!==1)throw Error('An existing ancillary asset reference cannot be retained uniquely. Review that machine’s ancillary list before copying.');
  matches[0].reference=old.reference;
 }
 return nextRows;
}
// Selection: scalars array and each list either {all:true} or {indices:[...]}.
// Entire lists are replaced, partial rows replace a unique matching identity,
// or are inserted if no matching item exists. Unselected entries are untouched.
export function buildEquipmentCopy({source,target,selection,normalize,validate}){
 const src=normalize(source),dst=normalize(target),out=clone(target),changes=[];
 for(const [key,label] of COPY_SCALARS){
  if(!selection.scalars.includes(key))continue;
  const before=trim(dst[key]),after=trim(src[key]);out[key]=after;
  changes.push({label,before:before||'—',after:after||'—',changed:before!==after});
 }
 for(const [group,config] of Object.entries(COPY_LISTS)){
  const chosen=selection.lists[group];if(!chosen)continue;
  const old=clone(dst[group]||[]),from=src[group]||[];
  let next;
  if(chosen.all){
   next=from.map(r=>sourceRow(group,r));
  }else{
   const indices=[...new Set(chosen.indices||[])];
   if(!indices.length)continue;
   next=clone(old);
   for(const i of indices){
    if(!Number.isInteger(i)||i<0||i>=from.length)throw Error('Invalid source entry selection.');
    const row=from[i],id=identity(group,row),matches=old.filter(r=>identity(group,r)===id);
    if(from.filter(r=>identity(group,r)===id).length>1||matches.length>1)throw Error(config.title+': multiple matching entries for '+rowName(group,row)+'. Choose the whole section instead, or distinguish the entries first.');
    const copied=sourceRow(group,row),index=next.findIndex(r=>identity(group,r)===id);
    if(index<0)next.push(copied);else next[index]=copied;
   }
  }
  if(group==='ancillaries')next=retainAncillaryReferences(old,next);
  if(next.length>50)throw Error(config.title+': maximum 50 entries after copying.');
  out[group]=next;
  const comparable=rows=>JSON.stringify(rows.map(row=>config.fields.map(key=>String(row[key]??''))));
  changes.push({label:config.title,before:old.map(r=>rowText(group,r)).join('\n')||'No entries',after:next.map(r=>rowText(group,r)).join('\n')||'No entries',changed:comparable(old)!==comparable(next)});
 }
 if(!changes.length)throw Error('Select information to overwrite.');
 // Keep the full unrelated destination payload (including distinct legacy
 // links); only populate equivalent modern defaults if the earlier save RPC
 // requires both modern fields. This never transfers a source certificate.
 if(Object.hasOwn(out,'additional_info')||Object.hasOwn(out,'certificates_url')){
  if(!Object.hasOwn(out,'certificates_url'))out.certificates_url=dst.certificates_url;
  if(!Object.hasOwn(out,'additional_info'))out.additional_info=clone(dst.additional_info);
 }
 validate(out); // check limits, required labels and links without rewriting other fields
 if(new TextEncoder().encode(JSON.stringify(out)).length>95000)throw Error('Resulting equipment details are too long.');
 return {details:out,changes};
}
const styles=`
.pec-dialog{width:min(950px,calc(100% - 20px));max-height:92vh;box-sizing:border-box;padding:18px;border:1px solid #b9c9bf;border-radius:13px;background:#fff;color:#17251d;overflow:auto}
.pec-dialog::backdrop{background:#0b211abb}.pec-dialog h2,.pec-dialog h3{margin:0 0 10px}.pec-dialog h2{font-size:21px}.pec-dialog h3{font-size:16px}
.pec-head,.pec-actions{display:flex;align-items:center;justify-content:space-between;gap:9px;flex-wrap:wrap}.pec-actions{justify-content:flex-end;margin-top:12px}.pec-block{border:1px solid #d5e1d9;border-radius:9px;padding:12px;margin:10px 0}.pec-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:start}.pec-muted{color:#53665b;font-size:13px;margin:6px 0}.pec-check{display:flex;gap:9px;align-items:flex-start;padding:7px 0;font-size:14px;cursor:pointer;overflow-wrap:anywhere}.pec-check input[type=checkbox]{width:16px;height:16px;margin:1px 0;flex:none;accent-color:#168447}.pec-children{padding-left:24px}.pec-list{max-height:340px;overflow:auto;border-top:1px solid #e5eae6;margin:8px 0}.pec-list .pec-check{border-bottom:1px solid #e5eae6;padding:9px 3px}.pec-list .pec-check small{display:block;color:#53665b;font-size:12px}.pec-dialog input[type=search]{width:100%;box-sizing:border-box;padding:9px;border:1px solid #b9c9bf;border-radius:7px;font:inherit;color:#17251d;background:white}.pec-btn{border:1px solid #b9c9bf;border-radius:7px;background:white;color:#17452f;font:inherit;font-weight:600;padding:9px 12px;cursor:pointer}.pec-btn.primary{background:#168447;color:white;border-color:#168447}.pec-btn.danger{background:#a92a25;color:white;border-color:#a92a25}.pec-btn:disabled{opacity:.55;cursor:not-allowed}.pec-warning{padding:10px;border:1px solid #edc2bd;background:#fde9e7;color:#8d251f;border-radius:7px;font-size:13px}.pec-status{color:#53665b;font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere}.pec-status.error{color:#a92a25;font-weight:600}.pec-preview>summary{cursor:pointer;font-weight:600;color:#17452f;overflow-wrap:anywhere;padding:7px 0}.pec-diff{display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:13px;margin-bottom:10px}.pec-diff>div{border:1px solid #e0e6e2;padding:8px;border-radius:5px;white-space:pre-wrap;overflow-wrap:anywhere;min-width:0}.pec-diff b{display:block;margin-bottom:5px}.pec-after{background:#edf6ee}.pec-chip{font-size:12px;color:#53665b;font-weight:400}.pec-group{border-top:1px solid #e5eae6;padding:5px 0}.pec-count{font-weight:600;color:#17452f}
@media(max-width:680px){.pec-grid,.pec-diff{grid-template-columns:1fr}.pec-dialog{padding:12px}}
`;
export function openPlantEquipmentCopy(root,{supabase,asset,sourceDetails,sourceRevision,targets,normalize,validate,onDone}){
 const source=normalize(sourceDetails);
 const allTargets=targets.filter(t=>t.id!==asset.id&&t.active!==false&&t.plant_type===asset.plant_type).sort((a,b)=>String(a.fleet_number||a.make_model).localeCompare(String(b.fleet_number||b.make_model),undefined,{numeric:true,sensitivity:'base'}));
 const name=a=>[a.fleet_number||a.registration_number||a.serial_number||'Unnumbered plant',a.make_model].filter(Boolean).join(' — ');
 const dialog=document.createElement('dialog');dialog.className='pec-dialog';dialog.setAttribute('aria-label','Copy equipment information');
 dialog.innerHTML=`<style>${styles}</style><div class="pec-head"><h2>Copy equipment information</h2><button class="pec-btn" type="button" data-close>Close</button></div><p class="pec-muted">Source: <b>${esc(name(asset))}</b> · ${esc(asset.plant_type)}</p><div data-content></div><p class="pec-status" data-status role="status"></p>`;
 root.append(dialog);dialog.showModal();
 const content=dialog.querySelector('[data-content]'),status=dialog.querySelector('[data-status]');
 let closed=false,busy=false,selected=new Set(),modelOnly=true,term='',selection={scalars:[],lists:{}},review=null;
 const live=()=>!closed&&dialog.isConnected&&dialog.open;
 function setStatus(message,error=false){if(!live())return;status.textContent=message;status.classList.toggle('error',error);}
 function close(force=false){if(closed||busy&&!force)return;closed=true;dialog.close();dialog.remove();}
 dialog.querySelector('[data-close]').onclick=()=>close();
 dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
 const visible=()=>allTargets.filter(t=>(!modelOnly||norm(t.make_model)===norm(asset.make_model))&&(!term||norm([t.fleet_number,t.registration_number,t.serial_number,t.make_model,t.siteName].join(' ')).includes(norm(term))));
 function setBusy(value){busy=value;dialog.querySelectorAll('button,input').forEach(x=>x.disabled=value);}
 function drawForm(){
  review=null;
  content.innerHTML=`<div class="pec-warning">Overwrite only: a selected whole section replaces its entire list, and selected individual entries overwrite matching entries. Information not selected is retained. Confirm the specifications suit every receiving machine.</div>
  <div class="pec-grid"><section class="pec-block"><h3>1. Select information</h3><div class="pec-group"><label class="pec-check"><input type="checkbox" data-service-all><b>Service specifications</b></label><div class="pec-children">${COPY_SCALARS.map(([key,label])=>`<label class="pec-check"><input type="checkbox" data-scalar="${key}" ${selection.scalars.includes(key)?'checked':''}><span>${esc(label)}<br><span class="pec-chip">${esc(trim(source[key])||'Blank (clears destination)')}</span></span></label>`).join('')}</div></div>
  ${Object.entries(COPY_LISTS).map(([group,cfg])=>{const chosen=selection.lists[group],rows=source[group]||[];return `<div class="pec-group"><label class="pec-check"><input type="checkbox" data-whole="${group}" ${chosen?.all?'checked':''}><b>${esc(cfg.title)} — whole section (${rows.length})</b></label><div class="pec-children">${rows.length?rows.map((row,i)=>`<label class="pec-check"><input type="checkbox" data-item="${group}" data-index="${i}" ${chosen?.all||chosen?.indices?.includes(i)?'checked':''}><span>${esc(rowName(group,row))}<br><span class="pec-chip">${esc(rowText(group,sourceRow(group,row)))}</span></span></label>`).join(''):'<p class="pec-muted">No source entries. Selecting the whole section clears the destination list.</p>'}</div></div>`}).join('')}
  <p class="pec-muted">General plant details, certificates and documents are excluded. Existing ancillary asset references must be retained on matching destination items.</p></section>
  <section class="pec-block"><h3>2. Select receiving plant</h3><label class="pec-check"><input type="checkbox" data-model-only ${modelOnly?'checked':''}>Same make/model only</label><p class="pec-muted">Only active, editable plant of the same plant type is listed.</p><input type="search" data-search placeholder="Search fleet, registration, model or site" value="${esc(term)}"><label class="pec-check"><input type="checkbox" data-select-all>Select all shown</label><p class="pec-count" data-count></p><div class="pec-list" data-target-list></div></section></div>
  <div class="pec-actions"><button type="button" class="pec-btn primary" data-preview>Preview overwrite</button></div>`;
  const scalarChecks=()=>[...content.querySelectorAll('[data-scalar]')];
  const serviceAll=content.querySelector('[data-service-all]');
  const syncService=()=>{const n=scalarChecks().filter(x=>x.checked).length;serviceAll.checked=n===COPY_SCALARS.length;serviceAll.indeterminate=n>0&&n<COPY_SCALARS.length;selection.scalars=scalarChecks().filter(x=>x.checked).map(x=>x.dataset.scalar)};
  serviceAll.onchange=()=>{scalarChecks().forEach(x=>x.checked=serviceAll.checked);syncService()};scalarChecks().forEach(x=>x.onchange=syncService);syncService();
  for(const group of Object.keys(COPY_LISTS)){
   const whole=content.querySelector(`[data-whole="${group}"]`),items=[...content.querySelectorAll(`[data-item="${group}"]`)];
   whole.onchange=()=>{items.forEach(x=>x.checked=whole.checked);if(whole.checked)selection.lists[group]={all:true};else delete selection.lists[group];};
   items.forEach(x=>x.onchange=()=>{const indices=items.filter(y=>y.checked).map(y=>Number(y.dataset.index));whole.checked=false;whole.indeterminate=indices.length>0;if(indices.length)selection.lists[group]={indices};else delete selection.lists[group];});
   whole.indeterminate=Boolean(!whole.checked&&selection.lists[group]?.indices?.length);
  }
  const count=content.querySelector('[data-count]'),list=content.querySelector('[data-target-list]'),selectAll=content.querySelector('[data-select-all]');
  function drawTargets(){
   const rows=visible();
   list.innerHTML=rows.length?rows.map(t=>`<label class="pec-check"><input type="checkbox" data-target="${esc(t.id)}" ${selected.has(t.id)?'checked':''}><span>${esc(name(t))}<small>${esc(t.siteName||'Unassigned')} · ${esc(t.asset_type==='DGS'?'DGS-owned':'Hired')}${norm(t.make_model)!==norm(asset.make_model)?' · Different model':''}</small></span></label>`).join(''):'<p class="pec-muted">No matching editable plant.</p>';
   count.textContent=selected.size+' selected (maximum '+MAX_COPY_TARGETS+')';
   const n=rows.filter(t=>selected.has(t.id)).length;selectAll.checked=rows.length>0&&n===rows.length;selectAll.indeterminate=n>0&&n<rows.length;
   list.querySelectorAll('[data-target]').forEach(x=>x.onchange=()=>{if(x.checked&&selected.size>=MAX_COPY_TARGETS){setStatus('Select up to '+MAX_COPY_TARGETS+' machines per copy.',true);x.checked=false;return;}if(x.checked)selected.add(x.dataset.target);else selected.delete(x.dataset.target);drawTargets();});
  }
  selectAll.onchange=()=>{const rows=visible();if(selectAll.checked){const next=new Set([...selected,...rows.map(t=>t.id)]);if(next.size>MAX_COPY_TARGETS){setStatus('Select up to '+MAX_COPY_TARGETS+' machines per copy.',true);drawTargets();return;}selected=next;}else rows.forEach(t=>selected.delete(t.id));drawTargets()};
  content.querySelector('[data-model-only]').onchange=e=>{modelOnly=e.target.checked;if(modelOnly){for(const t of allTargets)if(norm(t.make_model)!==norm(asset.make_model))selected.delete(t.id);}drawTargets()};
  content.querySelector('[data-search]').oninput=e=>{term=e.target.value;drawTargets()};drawTargets();
  content.querySelector('[data-preview]').onclick=preview;
 }
 async function preview(){
  if(busy)return;
  if(!sourceRevision){setStatus('Save the source plant details first, then reopen Copy equipment information.',true);return;}
  if(!selection.scalars.length&&!Object.keys(selection.lists).length){setStatus('Select information to overwrite.',true);return;}
  if(!selected.size){setStatus('Select at least one receiving machine.',true);return;}
  setBusy(true);setStatus('Loading current information for the preview…');
  try{
   const chosen=allTargets.filter(t=>selected.has(t.id));
   const {data,error}=await supabase.from('dgs_plant_equipment_details').select('plant_id,revision,details').in('plant_id',chosen.map(t=>t.id));
   if(error)throw error;
   const byId=new Map((data||[]).map(r=>[r.plant_id,r]));
   review=chosen.map(t=>{const old=byId.get(t.id);try{return {asset:t,revision:old?.revision||0,...buildEquipmentCopy({source:sourceDetails,target:old?.details||{},selection,normalize,validate})};}catch(e){throw Error(name(t)+': '+e.message);}});
   if(!live())return;
   setBusy(false);drawReview();setStatus('');
  }catch(e){setStatus('Could not prepare copy: '+e.message,true);}finally{if(busy&&live())setBusy(false);}
 }
 function drawReview(){
  const different=review.filter(r=>norm(r.asset.make_model)!==norm(asset.make_model)).length;
  const changedCount=review.filter(r=>r.changes.some(c=>c.changed)).length;
  content.innerHTML=`<div class="pec-warning">Review the existing and replacement information before confirming. All selected values will overwrite the receiving plant; ${different?different+' machine(s) are a different make/model. ':''}The operation is saved as one batch.</div><p class="pec-count">${review.length} receiving machine(s) · ${changedCount} with changes</p>
  ${review.map(r=>`<details class="pec-block pec-preview"><summary>${esc(name(r.asset))} <span class="pec-chip">· ${esc(r.asset.siteName||'Unassigned')} · ${r.changes.filter(c=>c.changed).length} section(s)/field(s) change</span></summary>${r.changes.map(c=>`<h3>${esc(c.label)}</h3><div class="pec-diff"><div><b>Existing</b>${esc(c.before)}</div><div class="pec-after"><b>After overwrite</b>${esc(c.after)}</div></div>`).join('')}</details>`).join('')}
  <label class="pec-check"><input type="checkbox" data-confirm> I have checked the replacements and confirmed that the specifications and selected equipment apply to every receiving machine.</label>
  <div class="pec-actions"><button class="pec-btn" type="button" data-back>Back</button><button class="pec-btn danger" type="button" data-commit disabled>Overwrite information on ${review.length} machine(s)</button></div>`;
  content.querySelector('[data-back]').onclick=()=>{drawForm();setStatus('')};
  const confirm=content.querySelector('[data-confirm]'),commit=content.querySelector('[data-commit]');
  confirm.onchange=()=>commit.disabled=!confirm.checked;
  commit.onclick=async()=>{
   if(busy||!confirm.checked)return;
   setBusy(true);setStatus('Overwriting selected equipment information…');
   try{
    const {data,error}=await supabase.rpc('dgs_copy_plant_equipment_v8353',{p_source:asset.id,p_source_revision:sourceRevision,p_source_type:asset.plant_type,p_source_model:asset.make_model,p_targets:review.map(r=>({plant_id:r.asset.id,expected_revision:r.revision,make_model:r.asset.make_model,details:r.details}))});
    if(error)throw error;if(data!==review.length)throw Error('The database did not confirm the entire batch.');
    onDone?.('Equipment information copied to '+data+' machine(s).');busy=false;close();
   }catch(e){setStatus('Could not confirm the overwrite: '+e.message+' Reopen the source and receiving records before retrying.',true);if(live()){setBusy(false);commit.disabled=true;confirm.disabled=true;}}
  };
 }
 drawForm();
 if(!allTargets.length)setStatus('There is no other active plant of this type that you can edit.');
 return {close:()=>close(true)};
}
