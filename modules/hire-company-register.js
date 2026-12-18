import { sortedDropdown } from "./dropdown-sort.js";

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
  return `<label class="${["company_name","company_type","notes","department","keywords"].includes(name)?"hc-wide":""}">${esc(label)}${field}${name==="what3words"?'<a data-location-link="what3words" class="hc-location-link" target="_blank" rel="noopener noreferrer" hidden>Open in what3words</a>':name==="website"?'<a data-location-link="website" class="hc-location-link" target="_blank" rel="noopener noreferrer" hidden>Open website</a>':""}${name==="keywords"?'<span class="hc-note" style="font-weight:400">Separate keywords with commas. These help users find this company by equipment or service.</span>':""}</label>`;
}).join("");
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
function bindLocationLinks(form){
  for(const [name,toUrl] of [["what3words",what3wordsUrl],["website",websiteUrl]]){
    const input=form.querySelector(`[name="${name}"]`),link=form.querySelector(`[data-location-link="${name}"]`);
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

export function mountHireCompanyRegister(target, {supabase,profile,onBack}={}) {
  const root = typeof target==="string" ? document.querySelector(target) : target;
  if (!root || !supabase || profile?.status !== "active" || profile.role === "Operator") throw new Error("You do not have permission to access the Hire/Supply Chain Company Register.");
  const canEdit = ["Super Admin","Admin","Plant"].includes(profile.role);
  const canArchive = canEdit;
  let companies=[], tab="active", busy=false, destroyed=false, request=0;
  root.innerHTML=`
    <style>
      .hc-wrap{display:grid;gap:16px;color:#17251d}.hc-toolbar,.hc-actions,.hc-tabs{display:flex;gap:8px;flex-wrap:wrap;align-items:center;justify-content:space-between}.hc-tabs,.hc-actions{justify-content:flex-start}.hc-btn{font:inherit;cursor:pointer;border:1px solid #b9c9bf;border-radius:8px;padding:9px 13px;background:#fff;color:#17452f}.hc-btn.primary,.hc-btn[aria-pressed=true]{background:#168447;color:white;border-color:#168447}.hc-btn.danger{background:#fce8e7;color:#862c26;border-color:#e6b8b5}.hc-btn.danger[aria-pressed=true]{box-shadow:inset 0 0 0 2px #862c26}.hc-btn:disabled{opacity:.55;cursor:wait}.hc-note{font-size:13px;color:#52665a}.hc-card{border:1px solid #d5e1d9;padding:15px;border-radius:12px}.hc-table-wrap{overflow:auto}.hc-table{width:100%;border-collapse:collapse;font-size:14px}.hc-table th,.hc-table td{padding:11px 9px;text-align:left;border-bottom:1px solid #e3e8e5;vertical-align:middle;overflow-wrap:anywhere}.hc-table th{background:#f4f7f4}.hc-search,.hc-grid label{display:grid;gap:6px;font-weight:600;font-size:13px;min-width:0}.hc-search input,.hc-search select,.hc-grid input,.hc-grid select,.hc-grid textarea{box-sizing:border-box;width:100%;padding:9px;border:1px solid #b9c9bf;border-radius:7px;font:inherit}.hc-search{margin:14px 0 4px}.hc-searches{display:grid;grid-template-columns: minmax(0,1.15fr) minmax(0,1fr) minmax(150px,.8fr);gap:12px;align-items:start}.hc-company-type{color:#176b43;font-size:12px;margin-top:4px;font-weight:600}.hc-keywords{font-weight:400;white-space:normal;overflow-wrap:anywhere;margin-top:5px}.hc-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start}.hc-wide{grid-column:1/-1}.hc-dialog{box-sizing:border-box;width:min(740px,calc(100% - 24px));max-height:90vh;border:1px solid #d5e1d9;border-radius:12px;padding:20px;color:#17251d;background:#fff;overflow:auto}.hc-dialog::backdrop{background:#0008}.hc-dialog h2,.hc-dialog h3{margin:0}.hc-contact{padding:12px;border:1px solid #d5e1d9;border-radius:9px;margin:10px 0}.hc-contact h4{margin:0 0 8px}.hc-dialog a,.hc-table a{color:#176b43;text-decoration:underline;overflow-wrap:anywhere}.hc-location-link{font-weight:400;font-size:13px;justify-self:start}.hc-location-link[hidden]{display:none!important}.hc-details{display:grid;gap:10px;grid-template-columns:repeat(2,minmax(0,1fr));margin:14px 0}.hc-details div{overflow-wrap:anywhere;white-space:pre-wrap}.hc-details strong{display:block;font-size:13px;color:#52665a;margin-bottom:4px}.hc-status{min-height:18px;font-size:13px;color:#52665a}.hc-status.error{color:#9f2020}.hc-empty{padding:18px;background:#f4f7f4;text-align:center;color:#52665a;border-radius:8px}.hc-dialog .hc-footer{justify-content:flex-end;margin-top:18px}@media(max-width:600px){.hc-searches,.hc-grid,.hc-details{grid-template-columns:1fr}.hc-dialog,.hc-card{padding:12px}.hc-table{font-size:13px}}
    </style>
    <section class="hc-wrap">
      <header class="hc-toolbar"><div><h2 style="margin:0">Hire/Supply Chain Company Register</h2><p class="hc-note" style="margin:5px 0 0">Company details and contacts for plant hire and supply chain companies.</p></div><button class="hc-btn" type="button" data-back>← DGS App Dashboard</button></header>
      <section class="hc-card">
        <div class="hc-toolbar"><div class="hc-tabs"><button class="hc-btn primary" type="button" data-tab="active">Active companies</button><button class="hc-btn danger" type="button" data-tab="archived">Archived companies</button></div>${canEdit?'<button type="button" class="hc-btn primary" data-add>+ Add company</button>':""}</div>
        <div class="hc-searches"><label class="hc-search">Search companies<input type="search" data-search placeholder="Company name, address, postcode or what3words"></label><label class="hc-search">Keyword search<input type="search" data-keyword-search placeholder="e.g. dumper, excavator, pump"></label><label class="hc-search">Company type<select data-type-filter><option value="">All companies</option><option value="hire">Hire companies</option><option value="supply">Supply chain companies</option></select></label></div>
        <p class="hc-status" data-status role="status" aria-live="polite"></p><div class="hc-table-wrap" data-list></div>
      </section>
      <dialog class="hc-dialog" aria-labelledby="hc-title"></dialog>
    </section>`;
  const dialog=root.querySelector("dialog"),list=root.querySelector("[data-list]"),status=root.querySelector("[data-status]");
  function message(msg,error=false,el=status){el.textContent=msg;el.classList.toggle("error",error);}
  function closeDialog(){if(!busy&&dialog.open){request++;dialog.close();dialog.innerHTML="";}}
  dialog.addEventListener("cancel",e=>{e.preventDefault();closeDialog();});
  root.querySelector("[data-back]").onclick=()=>onBack?.();
  root.querySelector("[data-search]").oninput=render;
  root.querySelector("[data-keyword-search]").oninput=render;
  root.querySelector("[data-type-filter]").onchange=render;
  root.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{tab=b.dataset.tab;message("");render();});
  root.querySelector("[data-add]")?.addEventListener("click",()=>openCompany(null,true));
  async function load(){
    const {data,error}=await supabase.from("dgs_hire_companies").select("*").order("company_name");
    if(error)throw error; companies=sortedDropdown(data,c=>c.company_name);
  }
  function render(){
    if(destroyed)return;
    root.querySelectorAll("[data-tab]").forEach(b=>{b.setAttribute("aria-pressed",String(b.dataset.tab===tab));b.classList.toggle("primary",b.dataset.tab===tab&&tab==="active");});
    const term=root.querySelector("[data-search]").value.trim().toLowerCase().replace(/^\/\/\//,"");
    const keyTerms=root.querySelector("[data-keyword-search]").value.toLowerCase().split(/[,\s]+/).filter(Boolean);
    const typeFilter=root.querySelector("[data-type-filter]").value;
    const rows=companies.filter(c=>(tab==="active"?c.active:!c.active)&&matchesCompanyType(c,typeFilter)&&(!term||[c.company_name,c.town,c.postcode,c.telephone,c.address_line_1,c.address_line_2,c.address_line_3,c.email,c.what3words].some(v=>String(v||"").toLowerCase().includes(term)))&&keyTerms.every(k=>String(c.keywords||"").toLowerCase().includes(k)));
    list.innerHTML=rows.length?`<table class="hc-table"><thead><tr><th>Company</th><th>Address / postcode</th><th>Main telephone</th><th>Actions</th></tr></thead><tbody>${rows.map(c=>`<tr><td><strong>${esc(c.company_name)}</strong><div class="hc-company-type">${esc(companyTypeLabel(c))}</div>${c.keywords?`<div class="hc-note hc-keywords">${esc(c.keywords)}</div>`:""}</td><td>${lines([c.address_line_1,c.town,c.postcode])||"—"}</td><td>${phoneLink(c.telephone)||"—"}</td><td><div class="hc-actions"><button type="button" class="hc-btn primary" data-view="${esc(c.id)}">View details</button>${canEdit?`<button type="button" class="hc-btn primary" data-edit="${esc(c.id)}">Edit</button>`:""}${canArchive?`<button type="button" class="hc-btn ${c.active?"danger":"primary"}" data-state="${esc(c.id)}">${c.active?"Archive":"Restore"}</button>`:""}</div></td></tr>`).join("")}</tbody></table>`:`<div class="hc-empty">No ${tab==="active"?"active":"archived"} companies match your search.</div>`;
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
  const heading=(title)=>`<div class="hc-toolbar"><h2 id="hc-title">${esc(title)}</h2><button type="button" class="hc-btn" data-close>Close</button></div>`;
  function bindClose(){dialog.querySelectorAll("[data-close]").forEach(b=>b.onclick=closeDialog);}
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
    const ordered=sortedDropdown(contacts,x=>x.department+" "+(x.contact_name||""));
    dialog.innerHTML=heading(c.company_name)+`<p class="hc-note">${c.active?"Active company":"Archived company"}</p>
      <div class="hc-details">${detail("Company type",esc(companyTypeLabel(c)),true)}${detail("Address",lines([c.address_line_1,c.address_line_2,c.address_line_3,c.town,c.county,c.postcode]),true)}${detail("what3words",what3wordsLink(c.what3words),true)}${detail("Main telephone",phoneLink(c.telephone))}${detail("General email",emailLink(c.email))}${detail("Website",websiteLink(c.website),true)}${detail("Equipment / services keywords",esc(c.keywords),true)}${detail("Notes",esc(c.notes),true)}</div>
      <h3>Departmental contacts</h3>${ordered.length?ordered.map(x=>`<div class="hc-contact"><h4>${esc(x.department)}</h4><div class="hc-details">${detail("Contact",esc(x.contact_name))}${detail("Position / role",esc(x.job_title))}${detail("Telephone",phoneLink(x.telephone))}${detail("Mobile",phoneLink(x.mobile))}${detail("Email",emailLink(x.email),true)}${detail("Notes",esc(x.notes),true)}</div></div>`).join(""):'<p class="hc-note">No departmental contacts recorded.</p>'}
      <div class="hc-actions hc-footer"><button type="button" class="hc-btn" data-close>Close</button>${canEdit?'<button type="button" class="hc-btn primary" data-edit-company>Edit company details</button>':""}</div>`;
    bindClose();dialog.querySelector("[data-edit-company]")?.addEventListener("click",()=>drawEdit(c,contacts));
  }
  function drawEdit(c,contacts){
    dialog.innerHTML=heading(c?"Edit company":"Add company")+`<form data-company-form><div class="hc-grid" style="margin:16px 0">${fieldsHtml(companyFields,c?{...c,company_type:companyType(c)}:{})}</div><h3>Departmental contacts</h3><div data-contacts></div><button type="button" class="hc-btn primary" data-add-contact>+ Add departmental contact</button><p class="hc-status" data-save-status role="status" aria-live="polite"></p><div class="hc-actions hc-footer"><button type="button" class="hc-btn" data-close>Cancel</button><button class="hc-btn primary" type="submit">Save company details</button></div></form>`;
    bindClose();
    const form=dialog.querySelector("form"),host=form.querySelector("[data-contacts]");
    bindLocationLinks(form);
    function addContact(contact={}){
      if(host.children.length>=100)return message("Maximum 100 contacts per company.",true,form.querySelector("[data-save-status]"));
      const section=document.createElement("section");section.className="hc-contact";section.innerHTML=`<div class="hc-toolbar"><h4>Contact</h4><button class="hc-btn danger" type="button" data-remove>Remove contact</button></div><div class="hc-grid">${fieldsHtml(contactFields,contact,"contact_")}</div>`;host.appendChild(section);
      section.querySelector("[data-remove]").onclick=()=>{if(!busy&&confirm("Remove this contact from the company? Changes take effect when saved."))section.remove();};
    }
    contacts.forEach(addContact);form.querySelector("[data-add-contact]").onclick=()=>{if(!busy)addContact();};
    form.onsubmit=async e=>{
      e.preventDefault();if(busy)return;
      const read=(scope,fields,prefix="")=>Object.fromEntries(fields.map(([name])=>[name,scope.querySelector(`[name="${prefix+name}"]`).value.trim()]));
      const company=read(form,companyFields),allContacts=[...host.children].map(s=>read(s,contactFields,"contact_"));
      const st=form.querySelector("[data-save-status]"),submit=form.querySelector("[type=submit]");
      if(company.what3words&&!validWhat3words(company.what3words))return message("Enter what3words as three words separated by full stops.",true,st);
      company.what3words=normalizeWhat3words(company.what3words);
      if(!companyTypes.some(([value])=>value===company.company_type))return message("Choose a company type.",true,st);
      if(!company.company_name||allContacts.some(x=>!x.department))return message("Enter a company name and a department for each contact.",true,st);
      busy=true;submit.disabled=true;message("Saving company…",false,st);
      try{
        const {error}=await supabase.rpc("dgs_save_hire_company_v83",{p_id:c?.id||null,p_company:company,p_contacts:allContacts});
        if(error)throw error;
        busy=false;closeDialog();
        if(!c)tab="active";
        await load();render();message("Company saved.");
      }catch(e){
        const msg=e.code==="23505"?"A company with that name already exists. Check both active and archived companies.":e.message||"Could not save company.";
        if(dialog.open)message(msg,true,st);else message(msg,true);
      }finally{busy=false;submit.disabled=false;}
    };
  }
  message("Loading companies…");
  load().then(()=>{if(!destroyed){render();message("");}}).catch(e=>{if(!destroyed)message(e.message||"Could not load companies.",true);});
  return {destroy(){destroyed=true;request++;if(dialog.open)dialog.close();root.innerHTML="";}};
}
