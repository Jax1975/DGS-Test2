import { sortedDropdown } from "./dropdown-sort.js";
import {formatUkPostcode,companyLocations,nearestCompanyLocation,lookupPostcodes} from "./company-distance.js?v=83.28";

import {downloadCompanyTemplate,parseCompanyCsv,MAX_IMPORT_ROWS,MAX_DEPOTS_PER_COMPANY,MAX_IMPORT_BYTES,MAX_DEPOT_BYTES} from "./company-bulk-import.js?v=83.32";

const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const companyTypes = [["hire","Hire company"],["supply","Supply chain company"],["both","Hire and supply chain company"]];
const companyType = company => company.company_type || "hire";
const companyTypeLabel = company => companyTypes.find(([value])=>value===companyType(company))?.[1] || "Unknown company type";
const matchesCompanyType = (company,filter) => !filter || companyType(company)===filter || companyType(company)==="both";
const companyFields = [
  ["company_name","Company name","text",160,true],
  ["company_type","Company type","select",20,true],
  ["address_line_1","Address line 1","text",200],
  ["address_line_2","Address line 2","text",200],
  ["address_line_3","Address line 3","text",200],
  ["town","Town / city","text",120],["county","County","text",120],
  ["postcode","Postcode","text",20],
  ["what3words","what3words (///word.word.word)","text",200],["website","Website URL","url",1000],
  ["telephone","Main telephone","tel",60],["email","General email address","email",254],
  ["keywords","Equipment / services keywords","text",2000],
  ["notes","Notes","textarea",4000]
];
const depotFields = [
  ["depot_name","Depot / branch name","text",160,true],
  ["address_line_1","Address line 1","text",200],["address_line_2","Address line 2","text",200],
  ["address_line_3","Address line 3","text",200],["town","Town / city","text",120],
  ["county","County","text",120],["postcode","Postcode","text",20],
  ["what3words","what3words (///word.word.word)","text",200],
  ["telephone","Depot telephone","tel",60],["email","Depot email","email",254],
  ["notes","Depot notes","textarea",2000]
];
const contactFields = [
  ["department","Department","text",160,true],
  ["contact_name","Contact name","text",160],["job_title","Position / role","text",160],
  ["telephone","Telephone","tel",60],["mobile","Mobile","tel",60],
  ["email","Email address","email",254],["notes","Notes","textarea",1500]
];
const fieldsHtml = (fields,data={},prefix="") => fields.map(([name,label,type,max,required])=>{
  const attr = `name="${prefix+name}" maxlength="${max}" ${required?"required":""}`;
  const field = type==="select" ? `<select name="${prefix+name}" required><option value="">Select company type...</option>${companyTypes.map(([value,text])=>`<option value="${value}" ${data[name]===value?"selected":""}>${esc(text)}</option>`).join("")}</select>` : type==="textarea" ? `<textarea ${attr} rows="3">${esc(data[name])}</textarea>` :
    `<input ${attr} type="${type}" value="${esc(data[name])}" ${name==="website"?'placeholder="https://..."':name==="what3words"?'placeholder="///word.word.word" autocomplete="off" spellcheck="false"':name==="department"?'placeholder="e.g. Hire desk, Accounts, Breakdowns"':name==="keywords"?'placeholder="e.g. dumper, excavator, pump, telehandler"':""}>`;
  return `<label class="${["company_name","company_type","depot_name","notes","department","keywords"].includes(name)?"hc-wide":""}">${esc(label)}${field}${name==="what3words"?'<a data-location-link="what3words" class="hc-location-link" target="_blank" rel="noopener noreferrer" hidden>Open in what3words</a>':name==="website"?'<a data-location-link="website" class="hc-location-link" target="_blank" rel="noopener noreferrer" hidden>Open website</a>':""}${name==="keywords"?'<span class="hc-note" style="font-weight:400">Separate keywords with commas. These help users find this company by equipment or service.</span>':""}</label>`;
}).join("");
const disclosure = (label,html) => html ? `<details class="hc-disclosure"><summary>${esc(label)}</summary>${html}</details>` : "";
const editFieldsHtml = (fields,data={},prefix="") => {
  const isOptionalDetail=([name])=>name==="keywords"||name==="notes";
  const main=fields.filter(f=>!isOptionalDetail(f)),optional=fields.filter(isOptionalDetail);
  return `<div class="hc-grid">${fieldsHtml(main,data,prefix)}</div>${optional.length?disclosure(optional.some(([name])=>name==="keywords")?"Keywords / notes":"Notes",`<div class="hc-grid">${fieldsHtml(optional,data,prefix)}</div>`):""}`;
};
const phoneLink = value => value ? `<a href="tel:${esc(String(value).replace(/[^\d+]/g,""))}">${esc(value)}</a>` : "";
const emailLink = value => value ? `<a href="mailto:${esc(encodeURIComponent(value).replace(/%40/g,"@"))}">${esc(value)}</a>` : "";
// Accept an optional /// prefix and store only the three words.
const normalizeWhat3words = value => String(value??"").trim().replace(/^\/\/\//,"").normalize("NFC").toLowerCase();
const validWhat3words = value => /^\p{L}+\.\p{L}+\.\p{L}+$/u.test(normalizeWhat3words(value));
const what3wordsUrl = value => validWhat3words(value) ? "https://what3words.com/"+encodeURIComponent(normalizeWhat3words(value)) : "";
const websiteUrl = value => {
  const text=String(value??"").trim();
  if(!/^https?:\/\/[^\s]+$/i.test(text))return "";
  try{const url=new URL(text);return url.hostname&&["http:","https:"].includes(url.protocol)?url.href:"";}catch{return "";}
};
const websiteLink = value => websiteUrl(value) ? `<a href="${esc(websiteUrl(value))}" target="_blank" rel="noopener noreferrer">Open website — ${esc(value)}</a>` : esc(value);
const what3wordsLink = value => what3wordsUrl(value) ? `<a href="${esc(what3wordsUrl(value))}" target="_blank" rel="noopener noreferrer">///${esc(normalizeWhat3words(value))} — Open in what3words</a>` : esc(value);
function bindLocationLinks(form,prefix=""){
  for(const [name,toUrl] of [["what3words",what3wordsUrl],["website",websiteUrl]]){
    const input=form.querySelector(`[name="${prefix+name}"]`),link=form.querySelector(`[data-location-link="${name}"]`);
    if(!input||!link)continue;
    const refresh=()=>{
      const url=toUrl(input.value);
      link.hidden=!url;
      if(url)link.href=url;else link.removeAttribute("href");
      if(name==="what3words")input.setCustomValidity(input.value.trim()&&!url?"Enter three words separated by full stops, e.g. ///word.word.word.":"");
    };
    input.addEventListener("input",refresh);
    refresh();
  }
}
const lines = arr => arr.filter(Boolean).map(esc).join("<br>");
// Keep only a manageable set of editable depot cards in the DOM. Drafts for
// every page remain in memory and are saved together, not just the visible page.
const DEPOT_PAGE_SIZE=25;
const depotPageCount = count=>Math.max(1,Math.ceil(count/DEPOT_PAGE_SIZE));
const depotPageSelect = count=>Array.from({length:depotPageCount(count)},(_,i)=>`<option value="${i}">${i+1} of ${depotPageCount(count)} (depots ${i*DEPOT_PAGE_SIZE+1}–${Math.min((i+1)*DEPOT_PAGE_SIZE,count)})</option>`).join("");
const depotPager = `<div class="hc-toolbar hc-depot-pager" data-depot-pager><span class="hc-note" data-depot-count role="status" aria-live="polite"></span><div class="hc-actions"><button class="hc-btn" type="button" data-depot-prev>Previous</button><label class="hc-page-label">Page <select data-depot-page aria-label="Depot page"></select></label><button class="hc-btn" type="button" data-depot-next>Next</button></div></div>`;
const setDepotPager=(scope,count,page)=>{
  const pager=scope.querySelector("[data-depot-pager]"),select=pager.querySelector("[data-depot-page]");
  pager.hidden=count===0;
  const first=count?page*DEPOT_PAGE_SIZE+1:0,last=Math.min((page+1)*DEPOT_PAGE_SIZE,count);
  pager.querySelector("[data-depot-count]").textContent=`${first}–${last} of ${count} depots`;
  select.innerHTML=count?depotPageSelect(count):'<option value="0">No depots</option>';select.value=String(page);
  pager.querySelector("[data-depot-prev]").disabled=page<=0;
  pager.querySelector("[data-depot-next]").disabled=page>=depotPageCount(count)-1;
};
const bindDepotPager=(scope,changePage,getPage)=>{
  const pager=scope.querySelector("[data-depot-pager]");
  pager.querySelector("[data-depot-prev]").onclick=()=>changePage(getPage()-1);
  pager.querySelector("[data-depot-next]").onclick=()=>changePage(getPage()+1);
  pager.querySelector("[data-depot-page]").onchange=e=>changePage(Number(e.target.value));
};
// JSONB text contains separator whitespace; count it conservatively as well as
// UTF-8 bytes, so clients do not accept files that exceed the server ceiling.
const jsonBytes = value => new Blob([JSON.stringify(value)]).size;
const jsonbBytes = value => {
  let separators=0;
  const walk=x=>{
    if(Array.isArray(x)){separators+=Math.max(0,x.length-1);x.forEach(walk);}
    else if(x&&typeof x==="object"){const keys=Object.keys(x);separators+=keys.length+Math.max(0,keys.length-1);keys.forEach(k=>walk(x[k]));}
  };
  walk(value);return jsonBytes(value)+separators;
};
const companyListMobileCss = `
  .hc-company-table,.hc-company-table tbody{display:block;width:100%}
  .hc-company-table colgroup{display:none}
  .hc-company-table thead{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);clip-path:inset(50%);white-space:nowrap;border:0}
  .hc-company-table tbody{display:grid;gap:12px}
  .hc-company-table tbody tr{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;border:1px solid #d5e1d9;border-radius:10px;padding:12px;background:white}
  .hc-company-table tbody td{display:block;padding:0;border:none;min-width:0}
  .hc-company-table .hc-col-company{padding-bottom:4px}
  .hc-company-table .hc-col-company strong{font-size:16px}
  .hc-company-table .hc-mobile-label{display:block;color:#52665a;font-size:12px;font-weight:600;margin-bottom:3px;line-height:1.35}
  .hc-company-table .hc-col-actions{border-top:1px solid #e3e8e5;padding-top:10px}
  .hc-company-table .hc-col-actions .hc-actions{gap:6px}
  .hc-company-table .hc-col-actions .hc-btn{min-height:40px;box-sizing:border-box;padding:8px 12px}
  .hc-company-table .hc-col-address,.hc-company-table .hc-col-phone{font-size:14px;line-height:1.45}
`;


export function mountHireCompanyRegister(target, {supabase,profile,onBack}={}) {
  const root = typeof target==="string" ? document.querySelector(target) : target;
  if (!root || !supabase || profile?.status !== "active" || profile.role === "Operator") throw new Error("You do not have permission to access the Hire/Supply Chain Company Register.");
  const canEdit = ["Super Admin","Admin","Plant"].includes(profile.role);
  const canArchive = canEdit;
  let companies=[], tab="active", busy=false, destroyed=false, request=0;
  let distanceOrigin=null, distanceToken=0, siteToken=0, distanceBusy=false, siteBusy=false, companiesLoaded=false, siteLabel="";
  const postcodeCache=new Map();
  root.innerHTML=`
    <style>
      .hc-wrap{display:grid;gap:16px;color:#17251d}.hc-toolbar,.hc-actions,.hc-tabs{display:flex;gap:8px;flex-wrap:wrap;align-items:center;justify-content:space-between}.hc-tabs,.hc-actions{justify-content:flex-start}.hc-btn{font:inherit;cursor:pointer;border:1px solid #b9c9bf;border-radius:8px;padding:9px 13px;background:#fff;color:#17452f}.hc-btn.primary,.hc-btn[aria-pressed=true]{background:#168447;color:white;border-color:#168447}.hc-btn.danger{background:#fce8e7;color:#862c26;border-color:#e6b8b5}.hc-btn.danger[aria-pressed=true]{box-shadow:inset 0 0 0 2px #862c26}.hc-btn:disabled{opacity:.55;cursor:wait}.hc-note{font-size:13px;color:#52665a}.hc-card{border:1px solid #d5e1d9;padding:15px;border-radius:12px}.hc-table-wrap{overflow:auto}.hc-table{width:100%;border-collapse:collapse;font-size:14px}.hc-table th,.hc-table td{padding:11px 9px;text-align:left;border-bottom:1px solid #e3e8e5;vertical-align:middle;overflow-wrap:anywhere}.hc-table th{background:#f4f7f4}.hc-search,.hc-grid label{display:grid;gap:6px;font-weight:600;font-size:13px;min-width:0}.hc-search input,.hc-search select,.hc-grid input,.hc-grid select,.hc-grid textarea{box-sizing:border-box;width:100%;padding:9px;border:1px solid #b9c9bf;border-radius:7px;font:inherit}.hc-search{margin:14px 0 4px}.hc-searches{display:grid;grid-template-columns: minmax(0,1.15fr) minmax(0,1fr) minmax(150px,.8fr);gap:12px;align-items:start}.hc-distance-panel{margin-top:12px;padding:12px;border:1px solid #d5e1d9;border-radius:8px;background:#f8faf8}.hc-distance-panel h3{margin:0 0 8px;font-size:15px}.hc-distance-controls{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;gap:10px;align-items:end}.hc-distance-controls .hc-search{margin:0}.hc-distance-actions{display:flex;flex-wrap:wrap;gap:6px}.hc-distance-status{margin:7px 0 0}.hc-distance-value{font-weight:700;color:#176b43;white-space:nowrap}.hc-depot{padding:14px;border:1px solid #cddcd2;border-radius:9px;margin:12px 0;background:#fafcfa}.hc-depot h4{margin:0;font-size:15px}.hc-depot .hc-contact{background:white}.hc-depot .hc-toolbar{margin-bottom:8px}.hc-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}.hc-wide{grid-column:1/-1}.hc-dialog{box-sizing:border-box;width:min(740px,calc(100% - 24px));max-height:90vh;border:1px solid #d5e1d9;border-radius:12px;padding:20px;color:#17251d;background:#fff;overflow:auto}.hc-dialog::backdrop{background:#0008}.hc-dialog h2,.hc-dialog h3{margin:0}.hc-contact{padding:12px;border:1px solid #d5e1d9;border-radius:9px;margin:10px 0}.hc-contact h4{margin:0 0 8px}.hc-dialog a,.hc-table a{color:#176b43;text-decoration:underline;overflow-wrap:anywhere}.hc-location-link{font-weight:400;font-size:13px;justify-self:start}.hc-location-link[hidden]{display:none!important}.hc-details{display:grid;gap:10px;grid-template-columns:repeat(2,minmax(0,1fr));margin:14px 0}.hc-details div{overflow-wrap:anywhere;white-space:pre-wrap}.hc-details strong{display:block;font-size:13px;color:#52665a;margin-bottom:4px}.hc-status{min-height:18px;font-size:13px;color:#52665a}.hc-status.error{color:#9f2020}.hc-empty{padding:18px;background:#f4f7f4;text-align:center;color:#52665a;border-radius:8px}.hc-dialog .hc-footer{justify-content:flex-end;margin-top:18px}@media(max-width:850px){.hc-distance-controls{grid-template-columns:1fr 1fr}.hc-distance-actions{grid-column:1/-1}}@media(max-width:600px){.hc-searches,.hc-grid,.hc-details,.hc-distance-controls{grid-template-columns:1fr}.hc-dialog,.hc-card{padding:12px}.hc-table{font-size:13px}}

      /* Optional details remain mounted and editable, but are collapsed by default. */
      .hc-disclosure{margin:10px 0 12px;border:1px solid #d5e1d9;border-radius:8px;background:#fff;min-width:0}
      .hc-disclosure summary{cursor:pointer;padding:10px 12px;font-weight:600;font-size:14px;color:#176b43;line-height:1.4;overflow-wrap:break-word}
      .hc-disclosure summary:focus-visible{outline:2px solid #176b43;outline-offset:2px;border-radius:6px}
      .hc-disclosure[open] summary{border-bottom:1px solid #e3e8e5}
      .hc-disclosure>.hc-grid,.hc-disclosure>.hc-details{padding:12px;margin:0}
      .hc-save-message{margin:8px 0;overflow-wrap:anywhere}
      .hc-save-message:empty{display:none}
      .hc-editor-heading-actions .hc-btn{white-space:normal}
      /* Directory list only: give addresses and phone numbers predictable space. */
      .hc-company-list{width:100%;min-width:0;container-name:hc-register-list;container-type:inline-size}
      .hc-company-table{width:100%;table-layout:fixed;font-size:14px}
      .hc-company-table .hc-width-company{width:24%}
      .hc-company-table .hc-width-address{width:34%}
      .hc-company-table .hc-width-phone{width:20%}
      .hc-company-table .hc-width-actions{width:22%}
      .hc-company-table.hc-with-distance .hc-width-company{width:22%}
      .hc-company-table.hc-with-distance .hc-width-address{width:29%}
      .hc-company-table.hc-with-distance .hc-width-phone{width:19%}
      .hc-company-table.hc-with-distance .hc-width-distance{width:13%}
      .hc-company-table.hc-with-distance .hc-width-actions{width:17%}
      .hc-company-table th,.hc-company-table td{overflow-wrap:break-word;word-break:normal;line-height:1.4}
      .hc-company-table .hc-col-company strong{font-size:15px}
      .hc-company-table .hc-col-phone a{display:inline-block;max-width:100%;overflow-wrap:break-word;word-break:normal;white-space:normal;font-variant-numeric:tabular-nums}
      .hc-company-table .hc-col-actions .hc-actions{gap:6px;align-items:center}
      .hc-company-table .hc-col-actions .hc-btn{white-space:nowrap;overflow-wrap:normal;word-break:normal}
      .hc-company-table .hc-col-distance .hc-note{overflow-wrap:break-word}
      .hc-company-table .hc-mobile-label{display:none}
      .hc-depot-pager{margin:10px 0;gap:8px}.hc-depot-pager[hidden]{display:none!important}
      .hc-page-label{display:flex;gap:6px;align-items:center;font-size:13px;font-weight:600}
      .hc-page-label select{font:inherit;max-width:100%;padding:8px;border:1px solid #b9c9bf;border-radius:7px}
      @media(max-width:760px){${companyListMobileCss}}
      @container hc-register-list (max-width:650px){${companyListMobileCss}}
    </style>
    <section class="hc-wrap">
      <header class="hc-toolbar"><div><h2 style="margin:0">Hire/Supply Chain Company Register</h2><p class="hc-note" style="margin:5px 0 0">Company details and contacts for plant hire and supply chain companies.</p></div><button class="hc-btn" type="button" data-back>← DGS App Dashboard</button></header>
      <section class="hc-card">
        <div class="hc-toolbar"><div class="hc-tabs"><button class="hc-btn primary" type="button" data-tab="active">Active companies</button><button class="hc-btn danger" type="button" data-tab="archived">Archived companies</button></div>${canEdit?'<div class="hc-actions"><button type="button" class="hc-btn" data-csv-template>Download CSV template</button><button type="button" class="hc-btn primary" data-csv-import>Import CSV</button><button type="button" class="hc-btn primary" data-add>+ Add company</button></div>':""}</div>
        <div class="hc-searches"><label class="hc-search">Search companies<input type="search" data-search placeholder="Company name, address, postcode or what3words"></label><label class="hc-search">Keyword search<input type="search" data-keyword-search placeholder="e.g. dumper, excavator, pump"></label><label class="hc-search">Company type<select data-type-filter><option value="">All companies</option><option value="hire">Hire companies</option><option value="supply">Supply chain companies</option></select></label></div>
        <form class="hc-distance-panel" data-distance-form><h3>Search by distance</h3>
          <div class="hc-distance-controls"><label class="hc-search">Current DGS site<select data-distance-site><option value="">Select a live site (optional)</option></select></label><label class="hc-search">Site or search postcode<input data-distance-postcode maxlength="20" autocomplete="postal-code" placeholder="Enter UK postcode"></label><div class="hc-distance-actions"><button class="hc-btn primary" type="submit" data-distance-sort>Sort nearest first</button><button class="hc-btn" type="button" data-distance-clear>Clear distance</button></div></div>
          <p class="hc-note" style="margin:8px 0 0">Approximate straight-line miles to the nearest main address or depot. UK postcodes are looked up using Postcodes.io.</p><p class="hc-status hc-distance-status" data-distance-status role="status" aria-live="polite"></p>
        </form>
        <p class="hc-status" data-status role="status" aria-live="polite"></p><div class="hc-table-wrap hc-company-list" data-list></div>
      </section>
      <dialog class="hc-dialog" aria-labelledby="hc-title"></dialog>
    </section>`;
  const dialog=root.querySelector("dialog"),list=root.querySelector("[data-list]"),status=root.querySelector("[data-status]");
  function message(msg,error=false,el=status){el.textContent=msg;el.classList.toggle("error",error);}
  const distanceForm=root.querySelector("[data-distance-form]"),siteSelect=distanceForm.querySelector("[data-distance-site]"),postcodeInput=distanceForm.querySelector("[data-distance-postcode]"),distanceSort=distanceForm.querySelector("[data-distance-sort]"),distanceStatus=distanceForm.querySelector("[data-distance-status]");
  const distanceMessage=(text,error=false)=>message(text,error,distanceStatus);
  function updateDistanceControls(){distanceSort.disabled=siteBusy||distanceBusy||!companiesLoaded;}
  function resetDistance(){
    distanceToken++;distanceOrigin=null;distanceBusy=false;distanceMessage("");updateDistanceControls();
    if(companiesLoaded&&!destroyed)render();
  }
  async function loadSites(){
    try{
      const {data,error}=await supabase.from("dgs_sites").select("id,site_name").eq("active",true).order("site_name");
      if(error)throw error;
      if(destroyed)return;
      siteSelect.innerHTML='<option value="">Select a live site (optional)</option>'+sortedDropdown(data||[],x=>x.site_name).map(x=>`<option value="${esc(x.id)}">${esc(x.site_name)}</option>`).join("");
    }catch(e){if(!destroyed)distanceMessage("Could not load live sites. You can still enter a postcode.",true);}
  }
  siteSelect.onchange=async()=>{
    const token=++siteToken,id=siteSelect.value;
    siteBusy=!!id;siteLabel=id?siteSelect.selectedOptions[0]?.textContent||"Selected site":"";
    postcodeInput.value="";resetDistance();updateDistanceControls();
    if(!id)return;
    distanceMessage("Loading site postcode…");
    try{
      const {data,error}=await supabase.from("dgs_site_details").select("postcode").eq("site_id",id).maybeSingle();
      if(error)throw error;
      if(destroyed||token!==siteToken)return;
      postcodeInput.value=data?.postcode||"";
      distanceMessage(data?.postcode?"Site postcode loaded. Select Sort nearest first.":"No postcode saved for this site. Enter its postcode manually.",!data?.postcode);
    }catch(e){if(!destroyed&&token===siteToken)distanceMessage("Could not read the site postcode. Enter it manually.",true);}
    finally{if(!destroyed&&token===siteToken){siteBusy=false;updateDistanceControls();}}
  };
  postcodeInput.oninput=()=>{siteToken++;siteBusy=false;siteSelect.value="";siteLabel="";resetDistance();};
  distanceForm.querySelector("[data-distance-clear]").onclick=()=>{siteToken++;siteBusy=false;siteSelect.value="";siteLabel="";postcodeInput.value="";resetDistance();};
  distanceForm.onsubmit=e=>{e.preventDefault();if(!siteBusy&&!distanceBusy&&companiesLoaded)sortByDistance();};
  async function sortByDistance(){
    const pc=formatUkPostcode(postcodeInput.value);
    if(!pc){resetDistance();distanceMessage("Enter a full UK postcode, or select a site with a saved postcode.",true);return;}
    const token=++distanceToken,originLabel=siteLabel;
    distanceOrigin=null;distanceBusy=true;updateDistanceControls();distanceMessage("Looking up postcodes…");render();
    try{
      await lookupPostcodes([pc],postcodeCache);
      if(destroyed||token!==distanceToken)return;
      const origin=postcodeCache.get(pc);
      if(!origin)throw Error("That postcode was not found. Check the site or entered postcode.");
      await lookupPostcodes(companies.flatMap(c=>companyLocations(c).map(l=>l.postcode)),postcodeCache);
      if(destroyed||token!==distanceToken)return;
      distanceOrigin={point:origin,postcode:pc,label:originLabel};
      distanceMessage("Nearest first from "+(originLabel?originLabel+" — ":"")+pc+". Companies without a recognised postcode appear last.");render();
    }catch(e){
      if(destroyed||token!==distanceToken)return;
      distanceOrigin=null;distanceMessage(e.name==="AbortError"?"Postcode lookup timed out. Try again.":"Could not sort by distance: "+(e.message||"postcode lookup failed."),true);render();
    }finally{if(!destroyed&&token===distanceToken){distanceBusy=false;updateDistanceControls();}}
  }
  function closeDialog(){if(!busy&&dialog.open){request++;dialog.close();dialog.innerHTML="";}}
  dialog.addEventListener("cancel",e=>{e.preventDefault();closeDialog();});
  root.querySelector("[data-back]").onclick=()=>onBack?.();
  root.querySelector("[data-search]").oninput=render;
  root.querySelector("[data-keyword-search]").oninput=render;
  root.querySelector("[data-type-filter]").onchange=render;
  root.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{tab=b.dataset.tab;message("");render();});
  root.querySelector("[data-add]")?.addEventListener("click",()=>openCompany(null,true));
  root.querySelector("[data-csv-template]")?.addEventListener("click",downloadCompanyTemplate);
  root.querySelector("[data-csv-import]")?.addEventListener("click",openImport);
  async function load(){
    const {data,error}=await supabase.from("dgs_hire_companies").select("*").order("company_name");
    if(error)throw error; companies=sortedDropdown(data||[],c=>c.company_name);companiesLoaded=true;updateDistanceControls();
    if((distanceOrigin||distanceBusy)&&!destroyed)await sortByDistance();
  }
  function render(){
    if(destroyed)return;
    root.querySelectorAll("[data-tab]").forEach(b=>{b.setAttribute("aria-pressed",String(b.dataset.tab===tab));b.classList.toggle("primary",b.dataset.tab===tab&&tab==="active");});
    const term=root.querySelector("[data-search]").value.trim().toLowerCase().replace(/^\/\/\//,"");
    const keyTerms=root.querySelector("[data-keyword-search]").value.toLowerCase().split(/[,\s]+/).filter(Boolean);
    const typeFilter=root.querySelector("[data-type-filter]").value;
    const rows=companies.filter(c=>(tab==="active"?c.active:!c.active)&&matchesCompanyType(c,typeFilter)&&(!term||[c.company_name,...companyLocations(c).flatMap(l=>[l.location_name,l.town,l.postcode,l.telephone,l.address_line_1,l.address_line_2,l.address_line_3,l.email,l.what3words])].some(v=>String(v||"").toLowerCase().includes(term)))&&keyTerms.every(k=>String(c.keywords||"").toLowerCase().includes(k)));
    const ranked=rows.map(c=>({c,nearest:distanceOrigin?nearestCompanyLocation(c,distanceOrigin.point,postcodeCache):null}));
    if(distanceOrigin)ranked.sort((a,b)=>(a.nearest?.miles??Infinity)-(b.nearest?.miles??Infinity)||0);
    const addressLabel=distanceOrigin?"Nearest address / postcode":"Main address / postcode";
    const phoneLabel=distanceOrigin?"Location telephone":"Main telephone";
    const mobileLabel=label=>`<span class="hc-mobile-label" aria-hidden="true">${esc(label)}</span>`;
    list.innerHTML=ranked.length?`<table class="hc-table hc-company-table${distanceOrigin?" hc-with-distance":""}" role="table" aria-label="Companies"><colgroup><col class="hc-width-company"><col class="hc-width-address"><col class="hc-width-phone">${distanceOrigin?'<col class="hc-width-distance">':""}<col class="hc-width-actions"></colgroup><thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Company</th><th scope="col" role="columnheader">${addressLabel}</th><th scope="col" role="columnheader">${phoneLabel}</th>${distanceOrigin?'<th scope="col" role="columnheader">Distance</th>':""}<th scope="col" role="columnheader">Actions</th></tr></thead><tbody role="rowgroup">${ranked.map(({c,nearest})=>{
      const loc=nearest?.location||c;
      return `<tr role="row"><td class="hc-col-company" role="cell"><strong>${esc(c.company_name)}</strong></td><td class="hc-col-address" role="cell">${mobileLabel(addressLabel)}${lines([loc.address_line_1,loc.town,loc.postcode])||"—"}</td><td class="hc-col-phone" role="cell">${mobileLabel(phoneLabel)}${phoneLink(loc.telephone)||"—"}</td>${distanceOrigin?`<td class="hc-col-distance" role="cell">${mobileLabel("Distance")}${nearest?`<span class="hc-distance-value">${nearest.miles.toFixed(1)} mi</span><div class="hc-note">${esc(loc.location_name)}</div>`:"<span class=hc-note>Unknown — no recognised postcode</span>"} </td>`:""}<td class="hc-col-actions" role="cell"><div class="hc-actions"><button type="button" class="hc-btn primary" data-view="${esc(c.id)}">View details</button>${canEdit?`<button type="button" class="hc-btn primary" data-edit="${esc(c.id)}">Edit</button>`:""}${canArchive?`<button type="button" class="hc-btn ${c.active?"danger":"primary"}" data-state="${esc(c.id)}">${c.active?"Archive":"Restore"}</button>`:""}</div></td></tr>`;
    }).join("")}</tbody></table>`:`<div class="hc-empty">No ${tab==="active"?"active":"archived"} companies match your search.</div>`;
    list.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>openCompany(companies.find(c=>c.id===b.dataset.view),false));
    list.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>openCompany(companies.find(c=>c.id===b.dataset.edit),true));
    list.querySelectorAll("[data-state]").forEach(b=>b.onclick=()=>changeStatus(companies.find(c=>c.id===b.dataset.state)));
  }
  async function changeStatus(c){
    if(!canArchive||!c||busy)return;
    if(!confirm(c.active?`Archive ${c.company_name}? Existing plant and inspection records will be retained, but it will no longer be selectable for new hired plant.`:`Restore ${c.company_name} to active companies?`))return;
    busy=true;message("Updating company…");
    try{
      const {error}=await supabase.rpc("dgs_set_hire_company_active_v83",{p_id:c.id,p_active:!c.active});
      if(error)throw error;
      await load();render();message(c.active?"Company archived.":"Company restored.");
    }catch(e){message(e.message||"Could not update company.",true);}finally{busy=false;}
  }
  const heading=(title,editing=false)=>`<div class="hc-toolbar"><h2 id="hc-title">${esc(title)}</h2>${editing?'<div class="hc-actions hc-editor-heading-actions"><button class="hc-btn primary" type="submit" data-save-company>Save company details</button><button type="button" class="hc-btn" data-close>Close</button></div>':'<button type="button" class="hc-btn" data-close>Close</button>'}</div>`;
  function bindClose(){dialog.querySelectorAll("[data-close]").forEach(b=>b.onclick=closeDialog);}

  function openImport(){
    if(!canEdit||busy||destroyed)return;
    request++;
    dialog.innerHTML=heading("Import companies and depots")+`
      <p class="hc-note">Download the template, complete it in Excel and save as CSV UTF-8 (comma delimited). Use <strong>company</strong> for a new company and <strong>depot</strong> for an additional branch. Depot rows must use the exact company name. For company rows, enter hire, supply or both in company_type. Leave company_type, website and keywords blank for depot rows.</p>
      <p class="hc-note">Up to ${MAX_IMPORT_ROWS.toLocaleString("en-GB")} rows per import and ${MAX_DEPOTS_PER_COMPANY.toLocaleString("en-GB")} depots per company, subject to the 4 MB import and 3.5 MB depot-data limits. Existing company names and duplicate depot names are skipped, not updated. One optional departmental contact per row. Format telephone columns as Text in Excel to preserve leading zeros.</p>
      <button type="button" class="hc-btn" data-template>Download CSV template</button>
      <label class="hc-search">Choose CSV file<input type="file" accept=".csv,text/csv" data-file></label>
      <div class="hc-actions" style="margin:12px 0"><button type="button" class="hc-btn primary" data-preview>Preview import</button><button type="button" class="hc-btn primary" data-apply disabled>Import previewed rows</button></div>
      <p class="hc-status" data-import-status role="status" aria-live="polite"></p>
      <div class="hc-table-wrap" data-import-results></div>
      <div class="hc-actions hc-footer"><button type="button" class="hc-btn" data-close>Close</button></div>`;
    if(!dialog.open)dialog.showModal();bindClose();
    const file=dialog.querySelector("[data-file]"),preview=dialog.querySelector("[data-preview]"),apply=dialog.querySelector("[data-apply]"),
      st=dialog.querySelector("[data-import-status]"),results=dialog.querySelector("[data-import-results]");
    let rows=null;
    dialog.querySelector("[data-template]").onclick=downloadCompanyTemplate;
    const reset=()=>{rows=null;apply.disabled=true;results.innerHTML="";message("",false,st);};
    file.onchange=reset;
    const setBusy=value=>{busy=value;file.disabled=value;preview.disabled=value;apply.disabled=value||!rows;dialog.querySelectorAll("[data-close]").forEach(b=>b.disabled=value);};
    const showResult=(data,applied)=>{
      const labels={add_company:applied?"Company added":"Add company",add_depot:applied?"Depot added":"Add depot",skip_company:"Skip — company already exists",skip_depot:"Skip — depot already exists"};
      const summary=`<p><strong>${esc(data.companies)} companies · ${esc(data.depots)} depots · ${esc(data.skipped)} skipped</strong></p>`;
      results.innerHTML=summary+`<table class="hc-table"><thead><tr><th>CSV row</th><th>Company</th><th>Location</th><th>${applied?"Result":"Proposed action"}</th></tr></thead><tbody>${(data.rows||[]).map(r=>`<tr><td>${esc(r.row)}</td><td>${esc(r.company)}</td><td>${esc(r.location)}</td><td>${esc(labels[r.action]||r.action)}</td></tr>`).join("")}</tbody></table>`;
    };
    preview.onclick=async()=>{
      if(busy)return;reset();
      const selected=file.files?.[0];
      if(!selected||!/\.csv$/i.test(selected.name))return message("Choose a .csv file. In Excel, save as CSV UTF-8 (comma delimited).",true,st);
      if(selected.size>MAX_IMPORT_BYTES)return message("File must be no more than 4 MB.",true,st);
      setBusy(true);message("Validating CSV and checking existing companies…",false,st);
      try{
        const parsed=parseCompanyCsv(await selected.text());
        if(jsonbBytes(parsed)>MAX_IMPORT_BYTES)throw Error("Encoded import data exceeds 4 MB. Split it into smaller files.");
        const {data,error}=await supabase.rpc("dgs_import_hire_directory_v83",{p_rows:parsed,p_apply:false});
        if(error)throw error;
        if(destroyed)return;
        if(!data||!Array.isArray(data.rows)||data.applied!==false)throw Error("Unexpected preview response.");
        showResult(data,false);
        if(data.companies+data.depots>0){rows=parsed;message("Preview ready. Review the proposed actions before importing.",false,st);}
        else message("Nothing new to import. All rows match existing records.",false,st);
      }catch(e){if(!destroyed)message(e.message||"Could not preview import.",true,st);}
      finally{if(!destroyed)setBusy(false);}
    };
    apply.onclick=async()=>{
      if(busy||!rows||!confirm("Import the previewed new companies and depots? Existing records will not be overwritten."))return;
      const toImport=rows;rows=null;
      setBusy(true);message("Importing companies and depots…",false,st);
      try{
        const {data,error}=await supabase.rpc("dgs_import_hire_directory_v83",{p_rows:toImport,p_apply:true});
        if(error)throw error;
        if(destroyed)return;
        if(!data||!Array.isArray(data.rows)||data.applied!==true)throw Error("Unexpected import response. Preview the file again to confirm what was saved.");
        showResult(data,true);message("Import complete.",false,st);
        try{await load();if(!destroyed){render();message("Bulk import complete. View Active companies for new entries.");}}
        catch(e){if(!destroyed)message("Import complete. Could not refresh the register; reopen the module to see the new records.",true,st);}
      }catch(e){if(!destroyed)message((e.message||"Could not confirm import.")+" Preview again before retrying.",true,st);}
      finally{if(!destroyed)setBusy(false);}
    };
  }
  async function openCompany(c,editing){
    if(busy||destroyed||editing&&!canEdit)return;
    const token=++request;
    dialog.innerHTML=heading(c?c.company_name:"Add company")+'<p class="hc-note">Loading company details…</p>';
    if(!dialog.open)dialog.showModal();bindClose();
    try{
      let contacts=[];
      if(c){
        const {data,error}=await supabase.from("dgs_hire_company_contacts").select("*").eq("hire_company_id",c.id).order("sort_order");
        if(error)throw error; contacts=data||[];
      }
      if(destroyed||!dialog.open||token!==request)return;
      if(editing)drawEdit(c,contacts);else drawView(c,contacts);
    }catch(e){if(!destroyed&&dialog.open&&token===request){dialog.innerHTML=heading("Company")+`<p class="hc-status error">${esc(e.message)}</p>`;bindClose();}}
  }
  function drawView(c,contacts){
    const detail=(name,html,wide=false)=>html?`<div class="${wide?"hc-wide":""}"><strong>${esc(name)}</strong>${html}</div>`:"";
    const viewExtras=(label,html)=>disclosure(label,html?`<div class="hc-details">${html}</div>`:"");
    const contactCards=items=>{
      const ordered=sortedDropdown(items||[],x=>x.department+" "+(x.contact_name||""));
      return ordered.length?ordered.map(x=>`<div class="hc-contact"><h4>${esc(x.department)}</h4><div class="hc-details">${detail("Contact",esc(x.contact_name))}${detail("Position / role",esc(x.job_title))}${detail("Telephone",phoneLink(x.telephone))}${detail("Mobile",phoneLink(x.mobile))}${detail("Email",emailLink(x.email),true)}</div>${viewExtras("Notes",detail("Notes",esc(x.notes),true))}</div>`).join(""):'<p class="hc-note">No contacts recorded.</p>';
    };
    const depots=Array.isArray(c.depots)?c.depots:[];
    dialog.innerHTML=heading(c.company_name)+`<p class="hc-note">${c.active?"Active company":"Archived company"}</p>
      <div class="hc-details">${detail("Company type",esc(companyTypeLabel(c)),true)}${detail("Address",lines([c.address_line_1,c.address_line_2,c.address_line_3,c.town,c.county,c.postcode]),true)}${detail("what3words",what3wordsLink(c.what3words),true)}${detail("Main telephone",phoneLink(c.telephone))}${detail("General email",emailLink(c.email))}${detail("Website",websiteLink(c.website),true)}</div>
      ${viewExtras("Keywords / notes",detail("Equipment / services keywords",esc(c.keywords),true)+detail("Notes",esc(c.notes),true))}
      <h3>Departmental contacts</h3>${contactCards(contacts)}
      <h3 style="margin-top:18px">Additional depots / branches (${depots.length.toLocaleString("en-GB")})</h3>
      ${depots.length?`<label class="hc-search">Find depot / branch<input type="search" data-view-depot-search placeholder="Depot name, town or postcode"></label>${depotPager}<div data-view-depots></div>`:'<p class="hc-note">No additional depots recorded.</p>'}
      <div class="hc-actions hc-footer"><button type="button" class="hc-btn" data-close>Close</button>${canEdit?'<button type="button" class="hc-btn primary" data-edit-company>Edit company details</button>':""}</div>`;
    bindClose();dialog.querySelector("[data-edit-company]")?.addEventListener("click",()=>drawEdit(c,contacts));
    if(depots.length){
      let page=0,filtered=depots;
      const list=dialog.querySelector("[data-view-depots]");
      const renderPage=()=>{
        page=Math.max(0,Math.min(page,depotPageCount(filtered.length)-1));
        setDepotPager(dialog,filtered.length,page);
        list.innerHTML=filtered.slice(page*DEPOT_PAGE_SIZE,(page+1)*DEPOT_PAGE_SIZE).map(d=>`<section class="hc-depot"><h4>${esc(d.depot_name)}</h4><div class="hc-details">${detail("Address",lines([d.address_line_1,d.address_line_2,d.address_line_3,d.town,d.county,d.postcode]),true)}${detail("what3words",what3wordsLink(d.what3words),true)}${detail("Depot telephone",phoneLink(d.telephone))}${detail("Depot email",emailLink(d.email))}</div>${viewExtras("Notes",detail("Notes",esc(d.notes),true))}<h4>Depot contacts</h4>${contactCards(d.contacts)}</section>`).join("")||'<p class="hc-note">No depots match your search.</p>';
      };
      bindDepotPager(dialog,n=>{page=n;renderPage()},()=>page);
      dialog.querySelector("[data-view-depot-search]").oninput=e=>{
        const term=e.target.value.trim().toLowerCase();
        filtered=depots.filter(d=>[d.depot_name,d.address_line_1,d.address_line_2,d.address_line_3,d.town,d.county,d.postcode,d.telephone].some(v=>String(v||"").toLowerCase().includes(term)));
        page=0;renderPage();
      };
      renderPage();
    }
  }
  function drawEdit(c,contacts){
    dialog.innerHTML=`<form data-company-form>${heading(c?"Edit company":"Add company",true)}<p class="hc-status hc-save-message" data-save-status role="status" aria-live="polite"></p><div style="margin:16px 0">${editFieldsHtml(companyFields,c?{...c,company_type:companyType(c)}:{})}</div><h3>Departmental contacts</h3><div data-contacts></div><button type="button" class="hc-btn primary" data-add-contact>+ Add departmental contact</button><h3 style="margin-top:18px">Additional depots / branches</h3>${depotPager}<div data-depots></div><button type="button" class="hc-btn primary" data-add-depot>+ Add depot / branch</button><p class="hc-status hc-save-message" data-save-status></p><div class="hc-actions hc-footer"><button type="button" class="hc-btn" data-close>Cancel</button><button class="hc-btn primary" type="submit" data-save-company>Save company details</button></div></form>`;
    bindClose();
    const form=dialog.querySelector("form"),host=form.querySelector("[data-contacts]"),depotHost=form.querySelector("[data-depots]");
    const saveMessage=(msg,error=false)=>form.querySelectorAll("[data-save-status]").forEach(el=>message(msg,error,el));
    const setSaveBusy=state=>form.querySelectorAll("[data-save-company]").forEach(button=>button.disabled=state);
    bindLocationLinks(form);
    const draftFields=(fields,data)=>Object.fromEntries(fields.map(([name])=>[name,String(data?.[name]??"").trim()]));
    const depotDrafts=(Array.isArray(c?.depots)?c.depots:[]).map(d=>({...draftFields(depotFields,d),contacts:(Array.isArray(d.contacts)?d.contacts:[]).map(x=>draftFields(contactFields,x))}));
    let depotPage=0;
    const read=(scope,fields,prefix="")=>Object.fromEntries(fields.map(([name])=>[name,scope.querySelector(`[name="${prefix+name}"]`).value.trim()]));
    const readDepot=section=>{
      const depot=read(section,depotFields,"depot_");
      depot.contacts=[...section.querySelector("[data-depot-contacts]").children].map(s=>read(s,contactFields,"depot_contact_"));
      return depot;
    };
    function persistDepotPage(){
      [...depotHost.children].forEach((section,i)=>{depotDrafts[depotPage*DEPOT_PAGE_SIZE+i]=readDepot(section);});
    }
    function addContact(contact={},target=host,prefix="contact_",limit=100,existing=false){
      if(!existing&&target.children.length>=limit)return saveMessage("Maximum "+limit+" contacts for this location.",true);
      const section=document.createElement("section");section.className="hc-contact";section.innerHTML=`<div class="hc-toolbar"><h4>Contact</h4><button class="hc-btn danger" type="button" data-remove>Remove contact</button></div>${editFieldsHtml(contactFields,contact,prefix)}`;target.appendChild(section);
      section.querySelector("[data-remove]").onclick=()=>{if(!busy&&confirm("Remove this contact from the company? Changes take effect when saved."))section.remove();};
    }
    function mountDepot(depot,index){
      const section=document.createElement("section");section.className="hc-depot";
      section.innerHTML=`<div class="hc-toolbar"><h4>Depot / branch</h4><button type="button" class="hc-btn danger" data-remove-depot>Remove depot</button></div>${editFieldsHtml(depotFields,depot,"depot_")}<h4 style="margin-top:14px">Depot contacts</h4><div data-depot-contacts></div><button type="button" class="hc-btn primary" data-add-depot-contact>+ Add depot contact</button>`;
      depotHost.appendChild(section);bindLocationLinks(section,"depot_");
      const contactHost=section.querySelector("[data-depot-contacts]");
      (Array.isArray(depot.contacts)?depot.contacts:[]).forEach(x=>addContact(x,contactHost,"depot_contact_",25,true));
      section.querySelector("[data-add-depot-contact]").onclick=()=>{if(!busy)addContact({},contactHost,"depot_contact_",25);};
      section.querySelector("[data-remove-depot]").onclick=()=>{
        if(busy||!confirm("Remove this depot and its contacts? Changes take effect when saved."))return;
        persistDepotPage();depotDrafts.splice(index,1);renderDepotPage();
      };
    }
    function renderDepotPage(){
      depotPage=Math.max(0,Math.min(depotPage,depotPageCount(depotDrafts.length)-1));
      depotHost.innerHTML="";
      const start=depotPage*DEPOT_PAGE_SIZE;
      depotDrafts.slice(start,start+DEPOT_PAGE_SIZE).forEach((d,i)=>mountDepot(d,start+i));
      setDepotPager(form,depotDrafts.length,depotPage);
      form.querySelector("[data-add-depot]").disabled=depotDrafts.length>=MAX_DEPOTS_PER_COMPANY;
    }
    function changeDepotPage(n){
      if(busy)return;
      persistDepotPage();depotPage=n;renderDepotPage();
    }
    bindDepotPager(form,changeDepotPage,()=>depotPage);
    renderDepotPage();
    form.querySelector("[data-add-depot]").onclick=()=>{
      if(busy)return;
      persistDepotPage();
      if(depotDrafts.length>=MAX_DEPOTS_PER_COMPANY)return saveMessage("Maximum "+MAX_DEPOTS_PER_COMPANY+" depots per company.",true);
      depotDrafts.push({contacts:[]});depotPage=depotPageCount(depotDrafts.length)-1;renderDepotPage();
    };
    contacts.forEach(x=>addContact(x,host,"contact_",100,true));form.querySelector("[data-add-contact]").onclick=()=>{if(!busy)addContact();};
    form.onsubmit=async e=>{
      e.preventDefault();if(busy)return;
      persistDepotPage();
      const company=read(form,companyFields),allContacts=[...host.children].map(s=>read(s,contactFields,"contact_"));
      // Include all loaded and edited depots, even when only one page is mounted.
      company.depots=depotDrafts.map(d=>({...d,contacts:d.contacts.map(x=>({...x}))}));
      if(c?.updated_at)company.expected_updated_at=c.updated_at;
      if(company.what3words&&!validWhat3words(company.what3words))return saveMessage("Enter what3words as three words separated by full stops.",true);
      company.what3words=normalizeWhat3words(company.what3words);
      if(company.depots.length>MAX_DEPOTS_PER_COMPANY)return saveMessage("Maximum "+MAX_DEPOTS_PER_COMPANY+" depots per company. No changes have been saved.",true);
      const emailInput=document.createElement("input");emailInput.type="email";
      const validEmail=value=>{emailInput.value=value||"";return emailInput.checkValidity();};
      const invalidDepot=company.depots.findIndex(d=>!String(d.depot_name||"").trim()||d.contacts.some(x=>!String(x.department||"").trim()||!validEmail(x.email))||d.what3words&&!validWhat3words(d.what3words)||!validEmail(d.email));
      if(invalidDepot>=0){
        depotPage=Math.floor(invalidDepot/DEPOT_PAGE_SIZE);renderDepotPage();
        return saveMessage("Check depot "+(invalidDepot+1)+": enter a name and department for each contact, and valid email/what3words details if supplied.",true);
      }
      company.depots.forEach(d=>{d.what3words=normalizeWhat3words(d.what3words);});
      if(jsonbBytes(company.depots)>MAX_DEPOT_BYTES)return saveMessage("Depot details exceed 3.5 MB. Shorten excessive notes before saving. No changes have been saved.",true);
      if(!companyTypes.some(([value])=>value===company.company_type))return saveMessage("Choose a company type.",true);
      if(!company.company_name||allContacts.some(x=>!x.department))return saveMessage("Enter a company name and a department for each contact.",true);
      busy=true;setSaveBusy(true);saveMessage("Saving company…");
      try{
        const {error}=await supabase.rpc("dgs_save_hire_company_v83",{p_id:c?.id||null,p_company:company,p_contacts:allContacts});
        if(error)throw error;
        busy=false;closeDialog();
        if(!c)tab="active";
        await load();render();message("Company saved.");
      }catch(e){
        const msg=e.code==="23505"?"A company with that name already exists. Check both active and archived companies.":e.message||"Could not save company.";
        if(dialog.open)saveMessage(msg,true);else message(msg,true);
      }finally{busy=false;setSaveBusy(false);}
    };
  }
  updateDistanceControls();loadSites();
  message("Loading companies…");
  load().then(()=>{if(!destroyed){render();message("");}}).catch(e=>{if(!destroyed)message(e.message||"Could not load companies.",true);});
  return {destroy(){destroyed=true;request++;distanceToken++;siteToken++;if(dialog.open)dialog.close();root.innerHTML="";}};
}
