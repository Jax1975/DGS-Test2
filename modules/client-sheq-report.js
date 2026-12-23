/** DGS Client SHEQ report: authorised, site/date scoped, downloadable combined PDF. */
import { UNIVERSAL_CHECKS, PLANT_SPECIFIC_CHECKS } from "./plant-checks/plant-checks-data.js";
import { WEEKLY_SITE_CHECKS } from "./weekly-site-inspections.js?v=83.60";
import { CHECKLIST, remedialItems } from "./excavation-inspections.js?v=83.60";
import { createPdfWriter, writePuwer, writeWeekly, writeExcavation, writeToolbox, ukDate } from "./client-sheq-pdf.js?v=83.64";

export const REPORTS=Object.freeze([
  {key:"plant_checks",label:"PUWER Plant Checks",description:"Saved daily checks, defects, photos and supervisor sign-off."},
  {key:"site_inspections",label:"Supervisor Site Inspection",description:"Completed weekly reports, findings, photos, signatures and corrective actions."},
  {key:"excavation_inspections",label:"Excavation Inspection",description:"Saved inspection and site-closed records, photos, signatures and follow-up actions."},
  {key:"toolbox_talks",label:"Completed Toolbox Talks",description:"Signed attendance records and the original talk PDFs where available."}
]);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const DATE=/^\d{4}-\d{2}-\d{2}$/;
const MAX_RECORDS=1000, MAX_OUTPUT_BYTES=150*1024*1024, BATCH_SIZE=3;
const todayUK=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(p=>[p.type,p.value]));return p.year+"-"+p.month+"-"+p.day;};
function validDate(v){return DATE.test(v||"")&&Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;}
function monday(d){const date=new Date(d+"T00:00:00Z");date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));return date.toISOString().slice(0,10);}
function assertRange(from,to,today=todayUK()){
  if(!validDate(from)||!validDate(to)||from>to||to>today||(Date.parse(to)-Date.parse(from))/86400000>365)throw Error("Select a valid date range of up to 366 days, ending no later than today.");
}
function assertArray(data,label){if(!Array.isArray(data))throw Error("Unexpected "+label+" response.");return data;}
const byDate=(key)=>(a,b)=>String(a[key]).localeCompare(String(b[key]))||String(a.id).localeCompare(String(b.id));
const errorText=e=>e?.message||"Please try again.";
const chunks=(rows,n)=>Array.from({length:Math.ceil(rows.length/n)},(_,i)=>rows.slice(i*n,(i+1)*n));
async function rpc(supabase,name,params){const {data,error}=await supabase.rpc(name,params);if(error)throw error;return data;}
async function readPage(queryFactory,{limit=MAX_RECORDS,label="records"}={}){
  const rows=[],size=100;
  for(let offset=0;;offset+=size){
    const {data,error}=await queryFactory().range(offset,offset+size-1);
    if(error)throw error;
    const page=assertArray(data,label);rows.push(...page);
    if(rows.length>limit)throw Error("More than "+limit+" "+label+" match. Use a shorter date range.");
    if(page.length<size)return rows;
  }
}
export function availableReports(permissions,profile){
  if(profile?.status!=="active"||permissions?.client_sheq_report!==true)return [];
  // Existing weekly inspection eligibility is fixed by role by app.js; other
  // eligibility uses the existing source-module effective permission.
  return REPORTS.filter(r=>permissions[r.key]===true);
}
function within(row,site,from,to,dateKey="inspection_date"){return row?.site_id===site.id&&validDate(row[dateKey])&&row[dateKey]>=from&&row[dateKey]<=to;}
function verifyIds(items,reference,label){
  const byId=new Map(items.map(r=>[r.id,r]));
  if(items.length!==reference.length||byId.size!==reference.length||reference.some(r=>!byId.has(r.id)))throw Error(label+" records changed or could not all be retrieved. Reload the report.");
  return reference.map(r=>byId.get(r.id));
}
function uniqueRows(rows,label){
  if(rows.some(r=>!r.id)||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error("Unexpected duplicate or missing "+label+" record IDs. Try a shorter date range.");
  return rows;
}
export function isToolboxMatch(row,site,from,to,allowNameOnly){
  return Boolean(row?.submitted_at&&validDate(row.delivered_on)&&row.delivered_on>=from&&row.delivered_on<=to&&
    (row.site_id===site.id||(allowNameOnly&&row.site_id==null&&row.site_name===site.site_name)));
}
export async function loadReportSelection({supabase,site,allSites,from,to,selected,permissions,profile,onProgress=()=>{}}){
  assertRange(from,to);
  if(!site?.id||!allSites.some(s=>s.id===site.id&&s.site_name===site.site_name))throw Error("Select a site from the Site Register.");
  const available=availableReports(permissions,profile),known=new Set(available.map(r=>r.key));
  if(!Array.isArray(selected)||!selected.length||new Set(selected).size!==selected.length||selected.some(k=>!known.has(k)))throw Error("Select at least one available report section.");
  if(await rpc(supabase,"dgs_client_sheq_validate_v8364",{p_keys:selected})!==true)throw Error("Report access could not be verified.");
  const sections=[],notes=[];
  const allowNameOnly=allSites.filter(s=>s.site_name===site.site_name).length===1;
  const args={p_site_id:site.id,p_from:from,p_to:to};
  for(const report of REPORTS.filter(r=>selected.includes(r.key))){
    onProgress("Checking "+report.label+"…");
    let rows=[];
    switch(report.key){
      case "plant_checks":
        rows=assertArray(await rpc(supabase,"dgs_client_sheq_plant_list_v8364",args),"PUWER");
        if(rows.some(r=>!within(r,site,from,to)))throw Error("PUWER returned a record outside the requested site or dates.");
        break;
      case "site_inspections":
        rows=await readPage(()=>supabase.from("dgs_weekly_site_inspections").select("id,site_id,site_name,inspection_date,status")
          .eq("site_id",site.id).eq("status","completed").gte("inspection_date",from).lte("inspection_date",to).order("inspection_date").order("id"),{label:"weekly inspections"});
        if(rows.some(r=>!within(r,site,from,to)||r.status!=="completed"))throw Error("Weekly report selection contains an unexpected record.");
        break;
      case "excavation_inspections":
        rows=assertArray(await rpc(supabase,"dgs_excavation_history_v840",args),"excavation history");
        if(rows.some(r=>!within(r,site,from,to)))throw Error("Excavation history returned a record outside the requested site or dates.");
        break;
      case "toolbox_talks":{
        const base=()=>supabase.from("dgs_toolbox_tbt_sessions").select("id,site_id,site_name,delivered_on,submitted_at")
          .not("submitted_at","is",null).gte("delivered_on",from).lte("delivered_on",to).order("delivered_on").order("id");
        rows=await readPage(()=>base().eq("site_id",site.id),{label:"completed Toolbox Talks"});
        if(allowNameOnly){
          const nameOnly=await readPage(()=>base().is("site_id",null).eq("site_name",site.site_name),{label:"name-only Toolbox Talks"});
          rows.push(...nameOnly);
          if(nameOnly.length)notes.push(nameOnly.length+" Toolbox Talk record(s) without a site ID matched the exact registered site name. Check these legacy/one-off records before issue.");
        }else notes.push("Toolbox Talks without a site ID are excluded because the site name is not unique.");
        if(rows.some(r=>!isToolboxMatch(r,site,from,to,allowNameOnly)))throw Error("Toolbox Talk selection contains an unexpected record.");
        if(!["Super Admin","Admin","Health & Safety"].includes(profile.role))notes.push("Toolbox Talks include only sessions your existing account can access; other sessions may exist.");
        break;
      }
    }
    if(rows.length>MAX_RECORDS)throw Error("More than "+MAX_RECORDS+" records in "+report.label+". Use a shorter date range.");
    uniqueRows(rows,report.label);
    rows.sort(byDate(report.key==="toolbox_talks"?"delivered_on":"inspection_date"));
    sections.push({...report,rows});
  }
  const total=sections.reduce((n,s)=>n+s.rows.length,0);
  if(total>MAX_RECORDS)throw Error("More than "+MAX_RECORDS+" report records match. Choose a shorter date range or fewer report types.");
  return {site,from,to,sections,total,notes,allowNameOnly};
}
const weeklyActionFields="id,inspection_id,item,site_name,question,action_text,assigned_name,assigned_role,due_date,status,completed_name,completed_at,completion_note";
async function readWeekly(supabase,row,selection){
  const [{data,error},{data:actions,error:ae}]=await Promise.all([
    supabase.from("dgs_weekly_site_inspections").select("*").eq("id",row.id).eq("status","completed").single(),
    supabase.from("dgs_weekly_site_actions").select(weeklyActionFields).eq("inspection_id",row.id).order("item").order("id")
  ]);
  if(error)throw error;if(ae)throw ae;
  if(!within(data,selection.site,selection.from,selection.to)||data.id!==row.id||data.status!=="completed")throw Error("A selected weekly report changed. Reload reports.");
  return {...data,actions:assertArray(actions,"corrective actions")};
}
async function getBytes(url,description,fetcher){
  if(!url)throw Error("Missing download link for "+description+".");
  const r=await fetcher(url);
  if(!r.ok)throw Error("Could not download "+description+" (HTTP "+r.status+").");
  return new Uint8Array(await r.arrayBuffer());
}
async function appendToolbox({supabase,edge,doc,pdfApi,writer,row,selection,fetcher}){
  const {data:s,error:se}=await supabase.from("dgs_toolbox_tbt_sessions")
    .select("id,site_id,toolbox_talk_id,site_name,delivered_on,deliverer_name,deliverer_signature_path,deliverer_signed_at,submitted_at").eq("id",row.id).single();
  if(se)throw se;
  if(s.id!==row.id||!isToolboxMatch(s,selection.site,selection.from,selection.to,selection.allowNameOnly))throw Error("A selected Toolbox Talk changed. Reload reports.");
  const [{data:talk,error:te},{data:attendees,error:ae}]=await Promise.all([
    supabase.from("dgs_toolbox_talks").select("reference,title,revision,storage_path,status").eq("id",s.toolbox_talk_id).single(),
    supabase.from("dgs_toolbox_tbt_attendees").select("attendee_name,company,signature_path").eq("session_id",s.id).order("row_number")
  ]);
  if(te)throw te;if(ae)throw ae;if(!talk)throw Error("The saved Toolbox Talk could not be retrieved.");
  const list=assertArray(attendees,"Toolbox Talk attendance");
  const assets=await edge("get_toolbox_pdf_assets",{session_id:s.id});
  const oneOff=String(talk.reference||"").startsWith("ONE-OFF-");
  if(!oneOff){
    const original=await pdfApi.PDFDocument.load(await getBytes(assets.original_url,"the original Toolbox Talk PDF",fetcher));
    if(doc.getPageCount()+original.getPageCount()>2500)throw Error("Report would exceed 2500 pages. Use a shorter date range.");
    const copied=await doc.copyPages(original,original.getPageIndices());copied.forEach(p=>doc.addPage(p));
  }
  const urls=new Map((assets.attendee_signatures||[]).map(x=>[x.path,x.url]));
  const signatureBytes=path=>getBytes(path===s.deliverer_signature_path?assets.deliverer_signature_url:urls.get(path),"Toolbox Talk signature",fetcher);
  await writeToolbox(writer,s,talk,list,signatureBytes);
}
export async function generateClientSheqPdf({supabase,edge,pdfApi,selection,profile,onProgress=()=>{},isCancelled=()=>false,fetcher=fetch}){
  if(!selection?.total)throw Error("No matching reports to download.");
  const selectedKeys=selection.sections.map(s=>s.key);
  if(await rpc(supabase,"dgs_client_sheq_validate_v8364",{p_keys:selectedKeys})!==true)throw Error("Report access could not be verified.");
  const {PDFDocument,StandardFonts,rgb}=pdfApi;
  const doc=await PDFDocument.create();
  doc.setTitle("DGS Client SHEQ Report - "+selection.site.site_name);
  doc.setAuthor("Dynamic Ground Solutions");
  doc.setSubject(selection.from+" to "+selection.to);
  const writer=createPdfWriter(doc,{font:await doc.embedFont(StandardFonts.Helvetica),bold:await doc.embedFont(StandardFonts.HelveticaBold),rgb});
  const cover=writer.reserveCover(),entries=[];
  let processed=0;
  const check=()=>{if(isCancelled())throw Error("Report preparation cancelled.");};
  const progress=label=>{check();onProgress("Preparing "+label+" — "+processed+" of "+selection.total+" records complete.",processed,selection.total);};
  const done=()=>{processed++;check();};
  const args={p_site_id:selection.site.id,p_from:selection.from,p_to:selection.to};
  for(const section of selection.sections){
    const start=doc.getPageCount()+1;check();
    for(const batch of chunks(section.rows,BATCH_SIZE)){
      progress(section.label);
      try{
        if(section.key==="plant_checks"){
          const records=verifyIds(assertArray(await rpc(supabase,"dgs_client_sheq_plant_records_v8364",{...args,p_ids:batch.map(r=>r.id)}),"PUWER detail"),batch,"PUWER");
          for(const r of records){check();if(!within(r,selection.site,selection.from,selection.to))throw Error("PUWER record changed site/date.");await writePuwer(writer,r,{site:selection.site,universalChecks:UNIVERSAL_CHECKS,plantChecks:PLANT_SPECIFIC_CHECKS});done();}
        }else if(section.key==="site_inspections"){
          for(const row of batch){check();await writeWeekly(writer,await readWeekly(supabase,row,selection),{weeklyChecks:WEEKLY_SITE_CHECKS});done();}
        }else if(section.key==="excavation_inspections"){
          const records=verifyIds(assertArray(await rpc(supabase,"dgs_excavation_selected_report_v840",{p_ids:batch.map(r=>r.id)}),"excavation detail"),batch,"Excavation");
          for(const r of records){check();const listed=batch.find(x=>x.id===r.id);
            // The source history associates the record with the requested site ID.
            // Signed setup snapshots can preserve a former site name.
            if(r.excavation_id!==listed.excavation_id||r.inspection_date!==listed.inspection_date||
              (r.setup_snapshot?.site_id!=null&&r.setup_snapshot.site_id!==selection.site.id))throw Error("An excavation record changed. Reload reports.");
            await writeExcavation(writer,r,{excavationChecks:CHECKLIST,remedialItems});done();}
        }else if(section.key==="toolbox_talks"){
          for(const row of batch){check();await appendToolbox({supabase,edge,doc,pdfApi,writer,row,selection,fetcher});done();}
        }else throw Error("Unknown report section.");
      }catch(e){throw Error(section.label+": "+errorText(e));}
    }
    entries.push({label:section.label,count:section.rows.length,start:section.rows.length?start:null,end:section.rows.length?doc.getPageCount():null});
  }
  if(processed!==selection.total)throw Error("Not all selected records were prepared. Please reload.");
  check();onProgress("Creating combined PDF…",processed,selection.total);
  const notes=[...selection.notes];
  if(selection.sections.some(s=>s.key==="site_inspections"))notes.push("Weekly reports use completed inspection dates; task clearances and paused or outstanding tasks are not inspections.");
  if(selection.sections.some(s=>s.key==="excavation_inspections"))notes.push("Saved excavation site-closed entries are identified separately. Missing or paused days without a record are not included.");
  writer.writeCover(cover,{...selection,generatedBy:profile.full_name,generatedAt:new Date(),entries,notes});
  writer.addFooters();
  const bytes=await doc.save();check();
  if(await rpc(supabase,"dgs_client_sheq_validate_v8364",{p_keys:selectedKeys})!==true)throw Error("Report access could not be verified.");
  check();
  if(bytes.byteLength>MAX_OUTPUT_BYTES)throw Error("Combined PDF exceeds 150 MB. Choose a shorter date range or fewer reports.");
  return {bytes,pages:doc.getPageCount(),entries};
}
export function reportFilename(selection){
  const site=String(selection.site.site_name).normalize("NFKD").replace(/[^a-zA-Z0-9_-]+/g,"_").replace(/^_+|_+$/g,"").slice(0,100)||"Site";
  return "DGS_Client_SHEQ_"+site+"_"+selection.from+"_to_"+selection.to+".pdf";
}
const CSS=`
.csr{color:#17251d;display:grid;gap:15px;min-width:0}
.csr [hidden]{display:none!important}
.csr-top,.csr-actions{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.csr h2,.csr h3,.csr p{margin:0}.csr h2{font-size:18px}.csr h3{font-size:15px}
.csr-note{color:#52665a;font-size:13px;line-height:1.5;overflow-wrap:anywhere}
.csr-panel{border:1px solid #d5e1d9;border-radius:10px;padding:13px;display:grid;gap:12px;min-width:0}
.csr form{display:grid;gap:12px;margin:0}
.csr-filter{display:grid;grid-template-columns:2fr 1fr 1fr;gap:10px}
.csr-field{display:grid;align-content:start;gap:5px;font-size:14px;font-weight:600;min-width:0}
.csr-field input,.csr-field select{width:100%;min-width:0;max-width:100%;border:1px solid #b9c9bf;border-radius:7px;padding:8px;background:#fff;color:#17251d;box-sizing:border-box;font:inherit;font-size:16px;min-height:44px}
.csr-choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
.csr-choice{border:1px solid #cddbd1;border-radius:8px;padding:10px;display:flex;align-items:flex-start;gap:10px;min-width:0}
.csr-choice:has(input:checked){background:#eff8f2;border-color:#a3cbb1}.csr-choice:has(input:disabled){opacity:.62}
.csr-choice input,.csr-check-all input{flex:none;width:18px;height:18px;accent-color:#168447;margin:2px 0}
.csr-choice span{min-width:0}.csr-choice b,.csr-choice small{display:block;overflow-wrap:anywhere}.csr-choice small{margin-top:4px}
.csr-check-all{display:flex;align-items:center;gap:8px;font-weight:600;min-height:36px}
.csr-actions{justify-content:flex-end}.csr .btn{min-height:44px}.csr .btn.secondary{border:1px solid #b9c9bf}
.csr-message{font-size:14px;line-height:1.45;overflow-wrap:anywhere}.csr-message[data-error=true]{color:#9a2424}
.csr-summary{display:grid;gap:8px}.csr-count-row{display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:1px solid #dce6df;padding:9px 0}.csr-count-row b{min-width:0;overflow-wrap:anywhere}.csr-count-row span{flex:none}
.csr progress{width:100%;height:12px;accent-color:#168447}
.csr [data-csr-ready-link]{display:inline-flex;align-items:center;text-decoration:none;overflow-wrap:anywhere}
.csr-preview{border:1px solid #cddbd1;border-radius:8px;background:#f7fbf8;padding:12px;display:grid;gap:10px}
@media(max-width:700px){.csr-filter,.csr-choices{grid-template-columns:minmax(0,1fr)}.csr-actions>*{flex:1 1 auto}.csr-panel{padding:10px}}
`;
export function mountClientSheqReport(target,{supabase,profile,permissions,edge,pdfApi,onBack}){
  const root=typeof target==="string"?document.querySelector(target):target;
  if(!root)throw Error("Client SHEQ report host not found.");
  const allowed=availableReports(permissions,profile),allowedKeys=new Set(allowed.map(r=>r.key));
  const today=todayUK();
  root.innerHTML=`<style>${CSS}</style><div class="csr"><div class="csr-top"><h2>Client SHEQ Report</h2><button type="button" class="btn secondary" data-csr-back>← DGS App Dashboard</button></div>
    <p class="csr-note">Select a site and reporting period, choose report sections, then download a single PDF for review and issue to your client.</p>
    <form data-csr-form><div class="csr-panel"><h3>Site and reporting period</h3><div class="csr-filter">
      <label class="csr-field">Site / project<select name="site" required disabled><option value="">Loading sites…</option></select></label>
      <label class="csr-field">From<input type="date" name="from" required value="${monday(today)}" max="${today}"></label>
      <label class="csr-field">To<input type="date" name="to" required value="${today}" max="${today}"></label>
    </div></div>
    <div class="csr-panel"><h3>Reports to include</h3><label class="csr-check-all"><input type="checkbox" data-csr-all> Select all available reports</label>
      <div class="csr-choices">${REPORTS.map(r=>`<label class="csr-choice"><input type="checkbox" name="report" value="${r.key}" ${allowedKeys.has(r.key)?"checked":"disabled"}><span><b>${esc(r.label)}</b><small class="csr-note">${esc(allowedKeys.has(r.key)?r.description:"Not available with your current module permissions.")}</small></span></label>`).join("")}</div>
    </div><div class="csr-actions"><button type="submit" class="btn primary" data-csr-preview disabled>Load reports</button></div></form>
    <p class="csr-message" role="status" aria-live="polite" data-csr-message></p>
    <div class="csr-preview" data-csr-summary hidden></div>
    <progress data-csr-progress hidden max="100" value="0"></progress><p data-csr-ready hidden><a class="btn secondary" data-csr-ready-link>Download prepared PDF</a></p>
    <div class="csr-actions"><button type="button" class="btn secondary" data-csr-cancel hidden>Cancel</button><button type="button" class="btn primary" data-csr-download disabled>Download combined PDF</button></div>
    <p class="csr-note">Review the PDF before email or client-system upload. It may contain personal names, signatures and site photographs. Nothing is sent automatically.</p>
  </div>`;
  const q=s=>root.querySelector(s),form=q("[data-csr-form]"),siteField=form.elements.site,allBox=q("[data-csr-all]"),
    preview=q("[data-csr-preview]"),download=q("[data-csr-download]"),summary=q("[data-csr-summary]"),msg=q("[data-csr-message]"),prog=q("[data-csr-progress]"),cancelBtn=q("[data-csr-cancel]");
  const checks=[...form.querySelectorAll('input[name="report"]')],enabled=checks.filter(c=>!c.disabled);
  let sites=[],loaded=false,busy=false,selection=null,token=0,readyUrl=null;
  const ready=q("[data-csr-ready]"),readyLink=q("[data-csr-ready-link]");
  function clearReady(){if(readyUrl){URL.revokeObjectURL(readyUrl);readyUrl=null;}ready.hidden=true;readyLink.removeAttribute("href");readyLink.removeAttribute("download");}
  const active=()=>root.isConnected&&q("[data-csr-form]")===form;
  function message(value,error=false){if(active()){msg.textContent=value;msg.dataset.error=String(error);}}
  function buttons(){
    if(!active())return;
    const count=enabled.filter(c=>c.checked).length;
    allBox.checked=count>0&&count===enabled.length;allBox.indeterminate=count>0&&count<enabled.length;
    allBox.disabled=busy||!enabled.length;
    preview.disabled=busy||!loaded||!siteField.value||!count;
    download.disabled=busy||!selection?.total;
  }
  function clear(){clearReady();selection=null;summary.hidden=true;summary.innerHTML="";message("");buttons();}
  function lock(v){
    busy=v;siteField.disabled=v||!loaded;form.elements.from.disabled=v;form.elements.to.disabled=v;
    enabled.forEach(c=>c.disabled=v);cancelBtn.hidden=!v;buttons();
  }
  function cancel(){
    token++;clearReady();selection=null;summary.hidden=true;summary.innerHTML="";prog.hidden=true;lock(false);
    message("Report preparation cancelled. Load reports again when ready.");
  }
  cancelBtn.onclick=cancel;
  q("[data-csr-back]").onclick=()=>{if(busy)cancel();clearReady();onBack?.();};
  allBox.onchange=()=>{enabled.forEach(c=>c.checked=allBox.checked);clear();};
  form.addEventListener("change",clear);
  form.onsubmit=async ev=>{
    ev.preventDefault();if(busy)return;
    const site=sites.find(s=>s.id===siteField.value);
    const from=form.elements.from.value,to=form.elements.to.value,selected=enabled.filter(c=>c.checked).map(c=>c.value);
    clear();const request=++token;lock(true);
    try{
      const result=await loadReportSelection({supabase,site,allSites:sites,from,to,selected,permissions,profile,onProgress:t=>{if(request===token)message(t);}});
      if(!active()||request!==token)return;
      selection=result;
      summary.innerHTML=`<h3>Report preview</h3><p><b>${esc(site.site_name)}</b> · ${esc(ukDate(from))} to ${esc(ukDate(to))}</p><div class="csr-summary">${result.sections.map(s=>`<div class="csr-count-row"><b>${esc(s.label)}</b><span>${s.rows.length} record${s.rows.length===1?"":"s"}</span></div>`).join("")}</div><p><b>${result.total} record${result.total===1?"":"s"} selected</b></p>${result.notes.map(n=>`<p class="csr-note">${esc(n)}</p>`).join("")}`;
      summary.hidden=false;
      message(result.total?"Review the counts and download your combined PDF.":"No matching accessible records. Try another site or date range.");
    }catch(e){if(request===token){selection=null;message("Could not load reports: "+errorText(e),true);}}
    finally{if(active()&&request===token)lock(false);}
  };
  download.onclick=async()=>{
    if(busy||!selection?.total)return;
    const snapshot=selection,request=++token;clearReady();lock(true);prog.hidden=false;prog.value=0;
    try{
      const result=await generateClientSheqPdf({supabase,edge,pdfApi,selection:snapshot,profile,isCancelled:()=>request!==token||!active(),onProgress:(t,n,total)=>{if(request===token&&active()){message(t);prog.value=total?100*n/total:0;}}});
      if(!active()||request!==token)return;
      // User may navigate away or cancel while preparing. Never download then.
      const url=URL.createObjectURL(new Blob([result.bytes],{type:"application/pdf"}));
      readyUrl=url;readyLink.href=url;readyLink.download=reportFilename(snapshot);readyLink.rel="noopener";ready.hidden=false;
      readyLink.click();
      // Keep a user-initiated fallback while this module remains open.
      // On sidebar navigation the detached DOM and object URL are cleaned up.
      const cleanup=setInterval(()=>{if(!active()||readyUrl!==url){clearInterval(cleanup);if(readyUrl===url){URL.revokeObjectURL(url);readyUrl=null;}}},3000);
      message("PDF prepared: "+result.pages+" page"+(result.pages===1?"":"s")+" containing "+snapshot.total+" records. Review the downloaded file before issue.");
    }catch(e){if(active()&&request===token)message("No PDF was downloaded: "+errorText(e)+". Try again or use a shorter range.",true);}
    finally{if(active()&&request===token){prog.hidden=true;lock(false);}}
  };
  (async()=>{
    try{
      if(!allowed.length){message("No report sources are available with your current permissions.",true);return;}
      sites=await readPage(()=>supabase.from("dgs_sites").select("id,site_name,active").order("site_name").order("id"),{limit:5000,label:"sites"});
      if(!active())return;
      sites.sort((a,b)=>String(a.site_name).localeCompare(String(b.site_name),"en-GB",{numeric:true}));
      siteField.innerHTML='<option value="">Select site / project</option>'+sites.map(s=>`<option value="${esc(s.id)}">${esc(s.site_name)}${s.active===false?" (archived)":""}</option>`).join("");
      loaded=true;siteField.disabled=false;buttons();
    }catch(e){message("Could not load sites: "+errorText(e),true);}
  })();
  buttons();
}
