import { sortedDropdown } from "../dropdown-sort.js";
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
  data.checks ||= {};
  data.comments ||= {};
  data.photos ||= {};
  data.defects ||= [];
  const originalTypes = Object.keys(PLANT_SPECIFIC_CHECKS);
  const types = sortedDropdown(originalTypes);
  const localStamp = (d = new Date()) => ({
    date: `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`,
    time: `${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`
  });
  const toLocalDateTime = value => {
    if (!value) return "";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return String(value).slice(0,16);
    const stamp = localStamp(d);
    return `${stamp.date}T${stamp.time}`;
  };
  const initialStamp = localStamp();
  const date = initialStamp.date;
  const time = initialStamp.time;

  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
  const selectedType = data.details.plantType || originalTypes[0];
  const statusOptions = [
    ["Fit for use","Fit for use"],
    ["Fit for use with recorded minor defect(s)","Fit for use with recorded minor defect(s)"],
    ["Do not use","Do not use — isolated / quarantined"]
  ];

  root.innerHTML = `
    <section class="pc-module">
      <style>
        .pc-module .pc-required-label {
          color: #b42318;
          font-weight: 600;
        }
        .pc-module .pc-required-label > input,
        .pc-module .pc-required-label > select,
        .pc-module .pc-required-label > textarea,
        .pc-module .pc-required-control {
          border: 2px solid #c62828 !important;
          background-color: #fff7f7 !important;
        }
        .pc-module .pc-required-label.pc-complete {
          color: inherit;
          font-weight: 400;
        }
        .pc-module .pc-required-label.pc-complete > input,
        .pc-module .pc-required-label.pc-complete > select,
        .pc-module .pc-required-label.pc-complete > textarea,
        .pc-module .pc-required-control.pc-complete {
          border: 1px solid #23834b !important;
          background-color: #fff !important;
        }
        .pc-module .pc-choice.pc-incomplete {
          outline: 1px solid #c62828;
          border-radius: 6px;
          background: #fff1f1;
        }
        .pc-module .pc-required-hint {
          color: #b42318;
          font-size: 12px;
          margin-top: 3px;
        }
      </style>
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
            ${field("Engine hours / Odometer","hours",data.details.hours).replace("<input", "<input required") }
            ${field("Operator","operator",data.details.operator || options.operatorName || "")}
          </div>
        </section>
        <section class="pc-card">
          <h2>Universal pre-use inspection</h2>
          <p class="pc-help">Every item must be marked OK or Defect. Add comments and photos when a defect is recorded.</p>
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
            <label>Plant status<select name="status" required><option value="">Select plant status...</option>
              ${sortedDropdown(statusOptions, ([v,l])=>l).map(([v,l])=>`<option value="${esc(v)}" ${data.status===v?"selected":""}>${esc(l)}</option>`).join("")}
            </select></label>
            <label>Supervisor / authorised person<input name="signoffSupervisor" list="pc-supervisor-options" value="${esc(data.details.signoffSupervisor||"")}" placeholder="Search supervisor or manager..." autocomplete="off"><datalist id="pc-supervisor-options">${sortedDropdown(options.supervisors, person=>person.name).map(person=>`<option value="${esc(person.name)}" label="${esc(person.role)}${person.email?` · ${esc(person.email)}`:""}" data-user-id="${esc(person.id)}"></option>`).join("")}</datalist></label>
            ${field("Supervisor date / time","supervisorDateTime",toLocalDateTime(data.details.supervisorDateTime),"datetime-local" ) .replace("<input", "<input readonly") }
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

  function updateRequiredIndicators() {
    const mark = (element, complete) => {
      if (!element) return;
      const label = element.closest("label");
      if (label) {
        label.classList.add("pc-required-label");
        label.classList.toggle("pc-complete", !!complete);
      } else {
        element.classList.add("pc-required-control");
        element.classList.toggle("pc-complete", !!complete);
      }
    };

    mark(form.querySelector('[name="operator"]'), !!String(form.querySelector('[name="operator"]')?.value || "").trim());
    mark(form.querySelector('[name="hours"]'), !!String(form.querySelector('[name="hours"]')?.value || "").trim());
    mark(form.querySelector('[name="status"]'), !!String(form.querySelector('[name="status"]')?.value || "").trim());

    const supervisorName = String(form.elements.signoffSupervisor?.value || "").trim();
    const supervisorSelected = (options.supervisors || []).some(person =>
      String(person.name || "").trim().toLowerCase() === supervisorName.toLowerCase()
    );
    if ((options.supervisors || []).length) mark(form.elements.signoffSupervisor, supervisorSelected);

    root.querySelectorAll(".pc-check").forEach(article => {
      const key = article.dataset.check;
      const selected = ["OK", "Defect"].includes(data.checks[key]);
      article.querySelectorAll(".pc-choice").forEach(choice => {
        choice.classList.toggle("pc-incomplete", !selected);
      });
      const comment = article.querySelector("[data-comment]");
      if (data.checks[key] === "Defect" && comment) {
        mark(comment, !!String(comment.value || "").trim());
      } else if (comment) {
        const label = comment.closest("label");
        label?.classList.remove("pc-required-label", "pc-complete");
      }
    });

    defectsHost.querySelectorAll("[data-defect] input[name='observation']").forEach(input => {
      const index = Number(input.closest("[data-defect]").dataset.defect);
      const defect = data.defects[index];
      mark(input, !!String(defect?.observation || "").trim());
    });
  }

  function field(label,name,value="",type="text") {
    return `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}"></label>`;
  }
  function renderCheck(key, text, value="", comment="") {
    const photos = data.photos[key] || [];
    return `<article class="pc-check" data-check="${esc(key)}">
      <div class="pc-check-title"><span>${key==="specific"?"P":Number(key.slice(1))+1}</span><strong>${esc(text)}</strong></div>
      <div class="pc-choice-row">
        ${["OK","Defect"].map(v=>`<label class="pc-choice ${value===v?"is-"+v.toLowerCase():""}">
          <input type="radio" name="result-${esc(key)}" value="${v}" ${value===v?"checked":""} required><span>${v}</span></label>`).join("")}
      </div>
      <div class="pc-defect-extra" ${value==="Defect"?"":"hidden"}>
        <label>Comments / defect reference<textarea data-comment="${esc(key)}">${esc(comment)}</textarea></label>
        <div class="pc-photo-actions"><label class="pc-file-label">Take photo<input type="file" accept="image/*" capture="environment" data-photos="${esc(key)}" data-photo-source="camera"></label><label class="pc-file-label">Choose photos<input type="file" accept="image/*" multiple data-photos="${esc(key)}" data-photo-source="gallery"></label></div>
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
  }
  function bindChecks() {
    root.querySelectorAll(".pc-check input[type=radio]").forEach(input=>{
      input.addEventListener("change",()=>{
        const article=input.closest(".pc-check"), key=article.dataset.check;
        data.checks[key]=input.value;
        const extra=article.querySelector(".pc-defect-extra");
        extra.hidden=input.value!=="Defect";
        article.querySelectorAll(".pc-choice").forEach(label=>{
          label.classList.toggle("is-ok",label.querySelector("input").value==="OK" && label.querySelector("input").checked);
          label.classList.toggle("is-defect",label.querySelector("input").value==="Defect" && label.querySelector("input").checked);
        });
        if(input.value!=="Defect"){data.comments[key]="";data.photos[key]=[];article.querySelector("textarea")?.replaceChildren();}
        syncAutoDefects(); renderDefects(); updateRequiredIndicators();
      });
    });
    root.querySelectorAll("[data-comment]").forEach(el=>el.addEventListener("input",()=>{data.comments[el.dataset.comment]=el.value;syncAutoDefects();renderDefects();updateRequiredIndicators()}));
    root.querySelectorAll("[data-photos]").forEach(el=>el.addEventListener("change",async()=>{
      if (el.dataset.processing === "true") return;
      el.dataset.processing = "true";
      el.disabled = true;
      const key=el.dataset.photos; data.photos[key] ||= [];
      try {
        for(const file of Array.from(el.files || [])) {
          if(!file.type.startsWith("image/")) continue;
          const src=await compress(file);
          // A photo may be surfaced by both camera and gallery controls; do not store identical data twice.
          if(src && !data.photos[key].includes(src)) data.photos[key].push(src);
        }
      } finally {
        renderChecks();
      }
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
            observation:data.comments[item.key]||item.text,photos:data.photos[item.key]||[]});
        }
      });
  }
  function renderDefects() {
    defectsHost.innerHTML=(data.defects||[]).map((d,i)=>`<div class="pc-defect-row" data-defect="${i}">
      <div class="pc-grid">
        ${field("Ref","ref",d.reference||i+1)}
        ${field("Defect / observation","observation",d.observation)}
      </div></div>`).join("");
    defectsHost.querySelectorAll("[data-defect] input").forEach(input=>input.addEventListener("input",()=>{
      const d=data.defects[Number(input.closest("[data-defect]").dataset.defect)];
      const map={ref:"reference",observation:"observation"};
      d[map[input.name]]=input.value;
      updateRequiredIndicators();
    }));
    updateRequiredIndicators();
  }
  function readFields() {
    const fd=new FormData(form);
    data.date=fd.get("date");data.time=fd.get("time");
    const selectedSupervisorName=String(fd.get("signoffSupervisor")||"").trim();
    const selectedSupervisor=(options.supervisors||[]).find(person=>String(person.name||"").trim().toLowerCase()===selectedSupervisorName.toLowerCase());
    data.details={...data.details,site:fd.get("site"),plantType:fd.get("plantType"),make:fd.get("make"),fleetNumber:fd.get("fleetNumber"),serial:fd.get("serial"),hours:fd.get("hours"),operator:fd.get("operator"),signoffSupervisor:selectedSupervisor?.name||selectedSupervisorName,signoffSupervisorId:selectedSupervisor?.id||"",supervisorDateTime:fd.get("supervisorDateTime")};
    data.status=fd.get("status");
  }
  renderChecks(); renderDefects();
  updateRequiredIndicators();
  form.addEventListener("input", updateRequiredIndicators);
  form.addEventListener("change", updateRequiredIndicators);
  form.elements.plantType.addEventListener("change",renderSpecific);
  // Stamp the supervisor date/time as soon as a valid supervisor is selected.
  const supervisorInput = form.elements.signoffSupervisor;
  const supervisorDateTimeInput = form.elements.supervisorDateTime;
  const stampSupervisorSelection = () => {
    const name = String(supervisorInput.value || "").trim();
    const selected = (options.supervisors || []).find(person => String(person.name || "").trim().toLowerCase() === name.toLowerCase());
    if (selected) {
      data.details.signoffSupervisor = selected.name;
      data.details.signoffSupervisorId = selected.id;
      const stamp = localStamp();
      supervisorDateTimeInput.value = `${stamp.date}T${stamp.time}`;
    } else if (!name) {
      data.details.signoffSupervisor = "";
      data.details.signoffSupervisorId = "";
      supervisorDateTimeInput.value = "";
    }
  };
  supervisorInput.addEventListener("input", stampSupervisorSelection);
  supervisorInput.addEventListener("change", stampSupervisorSelection);
  root.querySelector("#pc-add-defect").addEventListener("click",()=>{
    data.defects.push({reference:data.defects.length+1,observation:""});
    renderDefects();
  });
  root.querySelector('[data-action="cancel"]').addEventListener("click",()=>options.onCancel?.());
  form.addEventListener("submit",event=>{
    event.preventDefault();
    // Stamp the actual completion time, rather than the time the form was first opened.
    const completedAt = localStamp();
    form.elements.date.value = completedAt.date;
    form.elements.time.value = completedAt.time;
    readFields();syncAutoDefects();
    const missing=UNIVERSAL_CHECKS.findIndex((_,i)=>!["OK","Defect"].includes(data.checks["u"+i]));
    if(missing!==-1){root.querySelector(".pc-validation").textContent=`Please complete universal check ${missing+1}.`;root.querySelector(`[data-check="u${missing}"]`)?.scrollIntoView({behavior:"smooth",block:"center"});return;}
    if(!["OK","Defect"].includes(data.checks.specific)){root.querySelector(".pc-validation").textContent="Please complete the plant-specific check using OK or Defect.";return;}
    const defectWithoutComment = [...UNIVERSAL_CHECKS.map((text,i)=>({key:"u"+i,label:`universal check ${i+1}`})),{key:"specific",label:"plant-specific check"}]
      .find(item => data.checks[item.key] === "Defect" && !String(data.comments[item.key] || "").trim());
    if (defectWithoutComment) {
      root.querySelector(".pc-validation").textContent = `Please enter a comment for the defect recorded against the ${defectWithoutComment.label}.`;
      root.querySelector(`[data-check="${defectWithoutComment.key}"] [data-comment]`)?.focus();
      root.querySelector(`[data-check="${defectWithoutComment.key}"]`)?.scrollIntoView({behavior:"smooth",block:"center"});
      updateRequiredIndicators();
      return;
    }
    const blankManualDefect = (data.defects || []).find(d => !d.autoKey && !String(d.observation || "").trim());
    if (blankManualDefect) {
      root.querySelector(".pc-validation").textContent = "Please enter a defect / observation for every additional defect row.";
      defectsHost.querySelector("[data-defect] input[name='observation']")?.focus();
      updateRequiredIndicators();
      return;
    }
    if(!data.details.operator?.trim() || !data.details.hours?.trim() || !data.status){root.querySelector(".pc-validation").textContent="Operator name, engine hours / odometer and plant status are required."; if(!data.details.hours?.trim()) form.elements.hours.focus(); return;}
    if((options.supervisors||[]).length && !data.details.signoffSupervisorId){root.querySelector(".pc-validation").textContent="Select a supervisor or manager from the search suggestions.";return;}
    root.querySelector(".pc-validation").textContent="";
    options.onSave?.(structuredClone(data));
  });
  return {
    getData:()=>structuredClone(data),
    destroy:()=>{root.innerHTML="";}
  };
}
