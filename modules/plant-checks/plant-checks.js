import { UNIVERSAL_CHECKS, PLANT_SPECIFIC_CHECKS } from "./plant-checks-data.js";

/**
 * Mount the standalone PUWER Plant Check form into an element.
 * Options:
 *   initialData: optional inspection object to prefill
 *   onSave(data): called with completed form data; the host app owns persistence.
 *   onCancel(): optional cancel/back callback
 */
export function mountPlantChecks(target, options = {}) {
  const root = typeof target === "string" ? document.querySelector(target) : target;
  if (!root) throw new Error("Plant Checks mount target not found");
  const data = structuredClone(options.initialData || {});
  data.details ||= {};
  const operatorName = String(options.operatorName || options.profile?.full_name || options.profile?.email || data.details.operator || "").trim();
  if (operatorName) data.details.operator = operatorName;
  data.checks ||= {};
  data.comments ||= {};
  data.photos ||= {};
  data.defects ||= [];
  const types = Object.keys(PLANT_SPECIFIC_CHECKS);
  const today = new Date();
  const date = today.toISOString().slice(0,10);
  const time = today.toTimeString().slice(0,5);

  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
  const selectedType = data.details.plantType || types[0];
  const statusOptions = [
    ["Fit for use","Fit for use"],
    ["Fit for use with recorded minor defect(s)","Fit for use with recorded minor defect(s)"],
    ["Do not use","Do not use — isolated / quarantined"]
  ];

  root.innerHTML = `
    <section class="pc-module">
      <header class="pc-heading">
        <div><p class="pc-eyebrow">DAILY PRE-USE INSPECTION</p><h1>PUWER Plant Check</h1>
        <p class="pc-intro">Complete before first use each shift and after any change of operator, attachment, location or condition.</p></div>
      </header>
      <form class="pc-form" novalidate>
        <section class="pc-card">
          <h2>Plant and inspection details</h2>
          <div class="pc-grid">
            ${field("Project / Site","site",data.details.site)}
            ${field("Date","date",data.date || date,"date")}
            ${field("Time","time",data.time || time,"time")}
            <label>Plant type<select name="plantType">${types.map(t=>`<option ${t===selectedType?"selected":""}>${esc(t)}</option>`).join("")}</select></label>
            ${field("Make / Model","make",data.details.make)}
            ${field("Asset / Fleet No.","fleetNumber",data.details.fleetNumber)}
            ${field("Registration / Serial No.","serial",data.details.serial)}
            ${field("Engine hours / Odometer","hours",data.details.hours)}
            ${field("Operator","operator",data.details.operator,"text",true)}
          </div>
        </section>
        <section class="pc-card">
          <h2>Universal pre-use inspection</h2>
          <p class="pc-help">Every item must be marked OK or Defect. A comment is required for each defect; photos are optional.</p>
          <div class="pc-check-list" id="pc-universal"></div>
        </section>
        <section class="pc-card">
          <h2>Plant-specific check</h2>
          <p class="pc-help">Select the plant type above to display its additional critical check.</p>
          <div id="pc-specific"></div>
        </section>
        <section class="pc-card">
          <h2>Defects, isolation and corrective action</h2>
          <p class="pc-help">Defects identified above are carried into this section automatically. Add any further observations or actions below.</p>
          <div id="pc-defects"></div>
          <button type="button" class="pc-button pc-secondary" id="pc-add-defect">+ Add defect / observation</button>
        </section>
        <section class="pc-card">
          <h2>Inspection outcome and sign-off</h2>
          <div class="pc-grid">
            <label>Plant status<select name="status" required class="${data.status ? "" : "pc-required-missing"}"><option value="">Select plant status...</option>
              ${statusOptions.map(([v,l])=>`<option value="${esc(v)}" ${data.status===v?"selected":""}>${esc(l)}</option>`).join("")}
            </select></label>
            ${field("Operator name","signoffOperator",data.details.operator,"text",true)}
            <label>Supervisor / authorised person
              <input name="signoffSupervisor" id="pc-supervisor-search" list="pc-supervisor-options" value="${esc(data.details.signoffSupervisor||"")}" placeholder="Search Supervisor, Manager or Plant users..." autocomplete="off" required>
              <datalist id="pc-supervisor-options">${(options.supervisors||[]).map(u=>`<option value="${esc(u.name)}" label="${esc(u.role)}${u.email?` · ${esc(u.email)}`:""}"></option>`).join("")}</datalist>
            </label>
            ${field("Supervisor date / time","supervisorDateTime",data.details.supervisorDateTime,"datetime-local")}
          </div>
          <p class="pc-declaration">Operator declaration: I have completed the applicable checks and reported all defects.</p>
        </section>
        <footer class="pc-actions">
          <button type="button" class="pc-button pc-secondary" data-action="cancel">Cancel</button>
          <button type="submit" class="pc-button pc-primary">Complete plant check</button>
        </footer>
        <p class="pc-validation" role="status" aria-live="polite"></p>
      </form>
    </section>`;

  const form = root.querySelector("form");
  const universalHost = root.querySelector("#pc-universal");
  const specificHost = root.querySelector("#pc-specific");
  const defectsHost = root.querySelector("#pc-defects");

  function field(label,name,value="",type="text",readOnly=false) {
    return `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${readOnly?"readonly": ""}></label>`;
  }
  function renderCheck(key, text, value="", comment="") {
    const photos = data.photos[key] || [];
    return `<article class="pc-check ${value ? "" : "pc-required-missing"}" data-check="${esc(key)}">
      <div class="pc-check-title"><span>${key==="specific"?"P":Number(key.slice(1))+1}</span><strong>${esc(text)}</strong></div>
      <div class="pc-choice-row">
        ${["OK","Defect"].map(v=>`<label class="pc-choice ${value===v?"is-"+(v==="N/A"?"na":v.toLowerCase()):""}">
          <input type="radio" name="result-${esc(key)}" value="${v}" ${value===v?"checked":""} required><span>${v}</span></label>`).join("")}
      </div>
      <div class="pc-defect-extra" ${value==="Defect"?"":"hidden"}>
        <label>Comments / defect reference<textarea data-comment="${esc(key)}" class="${value==="Defect" && !String(comment||"").trim() ? "pc-required-missing" : ""}" ${value==="Defect"?"required":""}>${esc(comment)}</textarea></label>
        <div class="pc-photo-actions">
          <label class="pc-file-label pc-photo-button">Take photo<input type="file" accept="image/*" capture="environment" multiple data-photos="${esc(key)}"></label>
          <label class="pc-file-label pc-photo-button">Choose from gallery / upload<input type="file" accept="image/*" multiple data-photos="${esc(key)}"></label>
        </div>
        <small class="pc-photo-required">Photos are optional. You can take a photo or choose one from your gallery.</small>
        <div class="pc-photo-list">${photos.map((src,i)=>`<img src="${src}" alt="Defect photo ${i+1}">`).join("")}</div>
      </div>
    </article>`;
  }
  function renderChecks() {
    universalHost.innerHTML = UNIVERSAL_CHECKS.map((q,i)=>renderCheck("u"+i,q,data.checks["u"+i],data.comments["u"+i])).join("");
    renderSpecific();
    bindChecks();
  }
  function renderSpecific() {
    const type = form.elements.plantType.value;
    specificHost.innerHTML = renderCheck("specific", PLANT_SPECIFIC_CHECKS[type] || "Plant-specific check", data.checks.specific, data.comments.specific);
    bindChecks();
  }
  function bindChecks() {
    root.querySelectorAll(".pc-check input[type=radio]").forEach(input=>{
      input.addEventListener("change",()=>{
        const article=input.closest(".pc-check"), key=article.dataset.check;
        data.checks[key]=input.value;
        article.classList.remove("pc-required-missing");
        const extra=article.querySelector(".pc-defect-extra");
        extra.hidden=input.value!=="Defect";
        const commentField=article.querySelector("textarea[data-comment]");
        if(commentField) {
          commentField.required=input.value==="Defect";
          commentField.classList.toggle("pc-required-missing", input.value==="Defect" && !String(commentField.value||"").trim());
        }
        article.querySelectorAll(".pc-choice").forEach(label=>{
          label.classList.toggle("is-ok",label.querySelector("input").value==="OK" && label.querySelector("input").checked);
          label.classList.toggle("is-defect",label.querySelector("input").value==="Defect" && label.querySelector("input").checked);
        });
        if(input.value!=="Defect"){data.comments[key]="";data.photos[key]=[];article.querySelector("textarea")?.replaceChildren();}
        syncAutoDefects(); renderDefects();
      });
    });
    root.querySelectorAll("[data-comment]").forEach(el=>el.addEventListener("input",()=>{data.comments[el.dataset.comment]=el.value;el.classList.toggle("pc-required-missing", !String(el.value||"").trim());syncAutoDefects();renderDefects()}));
    root.querySelectorAll("[data-photos]").forEach(el=>el.addEventListener("change",async()=>{
      const key=el.dataset.photos; data.photos[key] ||= [];
      for(const file of el.files) {
        if(!file.type.startsWith("image/")) continue;
        const src=await compress(file); if(src)data.photos[key].push(src);
      }
      renderChecks();
    }));
  }
  function compress(file) {
    return new Promise(resolve=>{
      const reader=new FileReader();
      reader.onerror=()=>resolve(null);
      reader.onload=()=>{
        const img=new Image();
        img.onerror=()=>resolve(reader.result);
        img.onload=()=>{
          const scale=Math.min(1,960/Math.max(img.width,img.height));
          const canvas=document.createElement("canvas");
          canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
          canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);
          resolve(canvas.toDataURL("image/jpeg",0.65));
        };
        img.src=reader.result;
      };
      reader.readAsDataURL(file);
    });
  }
  function syncAutoDefects() {
    data.defects = (data.defects||[]).filter(d=>!d.autoKey);
    [...UNIVERSAL_CHECKS.map((text,i)=>({key:"u"+i,text})),{key:"specific",text:PLANT_SPECIFIC_CHECKS[form.elements.plantType.value]||"Plant-specific check"}]
      .forEach(item=>{
        if(data.checks[item.key]==="Defect"){
          data.defects.push({autoKey:item.key,reference:item.key==="specific"?"P":Number(item.key.slice(1))+1,
            observation:data.comments[item.key]||item.text,photos:data.photos[item.key]||[],action:"",reportedTo:"",targetDate:"",closedBy:""});
        }
      });
  }
  function renderDefects() {
    defectsHost.innerHTML=(data.defects||[]).map((d,i)=>`<div class="pc-defect-row" data-defect="${i}">
      <div class="pc-grid">
        ${field("Ref","ref",d.reference||i+1)}
        ${field("Defect / observation","observation",d.observation)}
        ${field("Immediate action / isolation","action",d.action)}
        ${field("Reported to","reportedTo",d.reportedTo)}
        ${field("Target / completion","targetDate",d.targetDate,"date")}
        ${field("Closed by","closedBy",d.closedBy)}
      </div></div>`).join("");
    defectsHost.querySelectorAll("[data-defect] input").forEach(input=>input.addEventListener("input",()=>{
      const d=data.defects[Number(input.closest("[data-defect]").dataset.defect)];
      const map={ref:"reference",observation:"observation",action:"action",reportedTo:"reportedTo",targetDate:"targetDate",closedBy:"closedBy"};
      d[map[input.name]]=input.value;
    }));
  }
  function readFields() {
    const fd=new FormData(form);
    data.date=fd.get("date");data.time=fd.get("time");
    const selectedSupervisor=(options.supervisors||[]).find(u=>u.name.trim().toLowerCase()===String(fd.get("signoffSupervisor")||"").trim().toLowerCase());
    data.details={...data.details,site:fd.get("site"),plantType:fd.get("plantType"),make:fd.get("make"),fleetNumber:fd.get("fleetNumber"),serial:fd.get("serial"),hours:fd.get("hours"),operator:fd.get("operator"),signoffSupervisor:selectedSupervisor?.name||String(fd.get("signoffSupervisor")||"").trim(),signoffSupervisorId:selectedSupervisor?.id||"",signoffSupervisorRole:selectedSupervisor?.role||"",supervisorDateTime:fd.get("supervisorDateTime")};
    data.status=fd.get("status");
    data.repair={};
  }
  renderChecks(); renderDefects();
  form.elements.status.addEventListener("change",()=>form.elements.status.classList.toggle("pc-required-missing", !form.elements.status.value));
  root.querySelector("#pc-supervisor-search")?.addEventListener("input",e=>{
    const ok=(options.supervisors||[]).some(u=>u.name.trim().toLowerCase()===e.target.value.trim().toLowerCase());
    e.target.classList.toggle("pc-required-missing",!ok);
  });
  form.elements.plantType.addEventListener("change",renderSpecific);
  root.querySelector("#pc-add-defect").addEventListener("click",()=>{
    data.defects.push({reference:data.defects.length+1,observation:"",action:"",reportedTo:"",targetDate:"",closedBy:""});
    renderDefects();
  });
  root.querySelector('[data-action="cancel"]').addEventListener("click",()=>options.onCancel?.());
  form.addEventListener("submit",event=>{
    event.preventDefault();
    const supervisorValue=String(new FormData(form).get("signoffSupervisor")||"").trim();
    const selectedSupervisor=(options.supervisors||[]).find(u=>u.name.trim().toLowerCase()===supervisorValue.toLowerCase());
    const supervisorInput=root.querySelector("#pc-supervisor-search");
    if(!selectedSupervisor){supervisorInput?.classList.add("pc-required-missing");root.querySelector(".pc-validation").textContent="Select a Supervisor, Manager or Plant user from the suggestions.";supervisorInput?.focus();return;}
    supervisorInput?.classList.remove("pc-required-missing");
    readFields();syncAutoDefects();
    root.querySelectorAll(".pc-check").forEach(article=>article.classList.toggle("pc-required-missing", !data.checks[article.dataset.check]));
    root.querySelectorAll("[data-comment]").forEach(el=>el.classList.toggle("pc-required-missing", el.required && !String(el.value||"").trim()));
    form.elements.status.classList.toggle("pc-required-missing", !form.elements.status.value);
    const missing=UNIVERSAL_CHECKS.findIndex((_,i)=>!data.checks["u"+i]);
    if(missing!==-1){root.querySelector(".pc-validation").textContent=`Please complete universal check ${missing+1}.`;root.querySelector(`[data-check="u${missing}"]`)?.scrollIntoView({behavior:"smooth",block:"center"});return;}
    if(!data.checks.specific){root.querySelector(".pc-validation").textContent="Please complete the plant-specific check.";return;}
    const checkItems = [...UNIVERSAL_CHECKS.map((text,i)=>({key:"u"+i,label:`check ${i+1}`})),{key:"specific",label:"plant-specific check"}];
    const incompleteDefect = checkItems.find(item => data.checks[item.key] === "Defect" && !String(data.comments[item.key] || "").trim());
    if(incompleteDefect){
      const article=root.querySelector(`[data-check="${incompleteDefect.key}"]`);
      root.querySelector(".pc-validation").textContent=`${incompleteDefect.label}: add a defect comment before continuing.`;
      article?.scrollIntoView({behavior:"smooth",block:"center"});
      article?.querySelector("textarea")?.focus();
      return;
    }
    if(!data.details.operator?.trim() || !data.status){root.querySelector(".pc-validation").textContent="Operator name and plant status are required.";return;}
    root.querySelector(".pc-validation").textContent="";
    options.onSave?.(structuredClone(data));
  });
  return {
    getData:()=>structuredClone(data),
    destroy:()=>{root.innerHTML="";}
  };
}
