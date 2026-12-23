/** DGS Drainage Calculator: geometric gradient only, in metres. */
const esc = v => String(v ?? "").replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

class DrainageInputError extends Error {
  constructor(field,message){super(message);this.field=field;}
}
function readNumber(value,field,label){
  const string=String(value??"").trim();
  if(!string)throw new DrainageInputError(field,`Enter ${label}.`);
  const n=Number(string);
  if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(string)||!Number.isFinite(n))
    throw new DrainageInputError(field,`Enter a valid number for ${label}.`);
  return n;
}

/** Distance is horizontal. Positive fall means the finish invert is lower. */
export function calculateDrainageGradient(values){
  const mode=values.mode;
  if(!["distance","coordinates"].includes(mode))throw new DrainageInputError("mode","Choose a distance method.");
  let distance;
  if(mode==="distance"){
    distance=readNumber(values.distance,"distance","the horizontal distance in metres");
    if(distance<=0)throw new DrainageInputError("distance","Distance must be greater than zero.");
  }else{
    const e1=readNumber(values.startEasting,"startEasting","the start Easting");
    const n1=readNumber(values.startNorthing,"startNorthing","the start Northing");
    const e2=readNumber(values.finishEasting,"finishEasting","the finish Easting");
    const n2=readNumber(values.finishNorthing,"finishNorthing","the finish Northing");
    distance=Math.hypot(e2-e1,n2-n1);
    if(distance===0)throw new DrainageInputError("finishEasting","The start and finish coordinates must be different.");
    if(!Number.isFinite(distance))throw new DrainageInputError("finishEasting","The coordinate difference is too large to calculate.");
  }
  const start=readNumber(values.startInvert,"startInvert","the start invert level");
  const finish=readNumber(values.finishInvert,"finishInvert","the finish invert level");
  const fall=start-finish;
  const gradient=fall/distance;
  const mmPerM=gradient*1000,percent=gradient*100;
  const ratio=fall===0?null:distance/Math.abs(fall);
  if(![fall,fall*1000,mmPerM,percent].every(Number.isFinite)||
     (ratio!==null&&(!Number.isFinite(ratio)||ratio<=0||gradient===0||mmPerM===0||percent===0))){
    throw new DrainageInputError(null,"The values are outside the calculator's numerical range. Check the measurements.");
  }
  return {distance,fall,fallMm:fall*1000,mmPerM,percent,ratio,direction:fall>0?"fall":fall<0?"rise":"level"};
}

/** Convert one known grade into all three conventions. Positive means fall. */
export function convertDrainageGrade(unit,value){
  const raw=String(value??"").trim();
  let gradient,entered;
  if(unit==="ratio"){
    // Accept either the denominator (100) or a full ratio (1:100 / 1 in 100).
    // A leading minus sign denotes a reverse gradient, just as for mm/m or %.
    const match=/^([+-]?)1\s*(?::|in\s+)\s*(.+)$/i.exec(raw);
    if(match){
      const denominator=readNumber(match[2],"grade","a positive ratio denominator");
      if(denominator<=0)throw new DrainageInputError("grade","The number after 1: must be greater than zero.");
      entered=match[1]==="-"?-denominator:denominator;
    }else{
      if(/:|\bin\b/i.test(raw))throw new DrainageInputError("grade","Use a 1:N ratio, for example 1:100, or enter just 100.");
      entered=readNumber(raw,"grade","the grade ratio, for example 100");
      if(entered===0)throw new DrainageInputError("grade","The ratio denominator cannot be zero. For a level gradient, enter 0 mm/m or 0%.");
    }
    gradient=1/entered;
  }else if(unit==="mm"){
    entered=readNumber(raw.replace(/\s*mm\s*\/\s*m$/i,""),"grade","the grade in mm/m");
    gradient=entered/1000;
  }else if(unit==="percent"){
    entered=readNumber(raw.replace(/\s*%$/,""),"grade","the percentage grade");
    gradient=entered/100;
  }else throw new DrainageInputError("grade","Choose a grade format.");
  const mmPerM=gradient*1000,percent=gradient*100;
  const ratio=gradient===0?null:1/Math.abs(gradient);
  if(!Number.isFinite(gradient)||!Number.isFinite(mmPerM)||!Number.isFinite(percent)||
     (entered!==0&&(gradient===0||mmPerM===0||percent===0||!Number.isFinite(ratio)||ratio<=0))){
    throw new DrainageInputError("grade","The grade is outside the calculator's numerical range. Check the entered value.");
  }
  return {ratio,mmPerM,percent,direction:gradient>0?"fall":gradient<0?"rise":"level"};
}

// Use conventional display precision, retaining extra significant digits for tiny
// nonzero results so a small fall or rise is not displayed as zero.
export function formatDrainageValue(value,places=3,minPlaces=0){
  if(value!==0&&Math.abs(value)<0.5*10**(-places))
    return new Intl.NumberFormat("en-GB",{maximumSignificantDigits:4}).format(value);
  return new Intl.NumberFormat("en-GB",{minimumFractionDigits:minPlaces,maximumFractionDigits:places}).format(value===0?0:value);
}
const metres=n=>formatDrainageValue(n,3,3);
const ratioText=n=>n===null?"Level":`1:${formatDrainageValue(n,2)}`;
const styles=`
.dc-wrap{display:grid;gap:16px;color:#17251d;min-width:0}
.dc-wrap [hidden]{display:none!important}
.dc-top,.dc-actions,.dc-methods{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
.dc-top p{margin:0;color:#52665a;font-size:14px}
.dc-tabs{display:flex;gap:8px;flex-wrap:wrap;padding-bottom:12px;border-bottom:1px solid #d5e1d9}
.dc-tabs .dc-btn{flex:0 1 auto}
.dc-panel{display:grid;gap:16px;min-width:0}
.dc-conversion-field{max-width:420px}
.dc-conversion-input{display:grid;gap:7px}
@media screen and (max-width:450px){.dc-tabs .dc-btn{flex:1 1 0;min-width:0;padding:10px 8px}}
.dc-wrap form{display:grid;gap:16px;min-width:0;margin:0}
.dc-method{margin:0;padding:12px 14px;border:1px solid #d5e1d9;border-radius:10px;min-width:0}
.dc-method legend,.dc-manhole legend{padding:0 5px;font-weight:700}
.dc-methods{justify-content:flex-start}
.dc-option{display:flex;align-items:center;gap:9px;flex:0 1 auto;padding:8px 12px;min-height:44px;border:1px solid #b9c9bf;border-radius:8px;cursor:pointer;box-sizing:border-box;color:#17452f}
.dc-option:has(input:checked){background:#e3f3e8;border-color:#168447;font-weight:600}
.dc-option input{width:18px!important;height:18px!important;flex:0 0 18px;margin:0;accent-color:#168447}
.dc-manhole-grid,.dc-coordinate-grid,.dc-result-grid,.dc-result-details{display:grid;gap:12px;min-width:0}
.dc-manhole-grid,.dc-coordinate-grid,.dc-result-details{grid-template-columns:repeat(2,minmax(0,1fr))}
.dc-manhole{margin:0;min-width:0;padding:14px;border:1px solid #d5e1d9;border-radius:10px;display:grid;gap:12px;align-content:start}
.dc-field{display:grid;gap:5px;min-width:0;margin:0;font-size:14px;font-weight:600;color:#17251d}
.dc-field input{width:100%;min-width:0;max-width:100%;box-sizing:border-box;min-height:44px;font:inherit;font-size:16px;padding:9px 10px;border:1px solid #b9c9bf;border-radius:7px;color:#17251d;background:#fff}
.dc-field input[aria-invalid=true]{border-color:#b52822!important;outline:1px solid #b52822}
.dc-distance{max-width:420px}
.dc-btn{min-height:44px;padding:10px 16px;white-space:normal}
.dc-actions{justify-content:flex-end}
.dc-error{border:1px solid #e9bbb6;border-radius:8px;background:#fff0ef;color:#9b2922;font-size:14px;padding:10px;margin:0;overflow-wrap:anywhere}
.dc-results{border:1px solid #bbd8c5;border-radius:12px;padding:16px;display:grid;gap:12px;background:#f7faf8;min-width:0}
.dc-results h2,.dc-results h3{margin:0}
.dc-route{font-weight:600;overflow-wrap:anywhere;margin:0}
.dc-direction{border-radius:7px;background:#e3f3e8;color:#17592e;padding:10px 12px;font-weight:600;font-size:14px;margin:0;overflow-wrap:anywhere}
.dc-direction.rise{background:#fde9e7;color:#992c24}
.dc-direction.level{background:#fcf2cf;color:#745908}
.dc-result-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
.dc-metric{background:white;border:1px solid #d5e1d9;border-radius:9px;padding:12px;min-width:0}
.dc-metric dt,.dc-result-details dt{color:#52665a;font-weight:600;font-size:13px;margin-bottom:6px}
.dc-metric dd{font-weight:750;color:#17452f;font-size:clamp(19px,3.1vw,28px);margin:0;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.dc-result-grid,.dc-result-details{margin:0}
.dc-result-details div{border-top:1px solid #d5e1d9;padding-top:10px;min-width:0}
.dc-result-details dd{font-weight:600;margin:0;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.dc-note{margin:0;color:#52665a;font-size:13px;line-height:1.5}
@media screen and (max-width:700px){
  .dc-manhole-grid,.dc-result-grid{grid-template-columns:minmax(0,1fr)}
  .dc-metric{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
  .dc-metric dt{margin:0}
  .dc-metric dd{text-align:right}
  .dc-manhole,.dc-results,.dc-method{padding:12px}
  .dc-actions>*{flex:1 1 auto}
}
@media screen and (max-width:370px){.dc-coordinate-grid,.dc-result-details{grid-template-columns:minmax(0,1fr)}.dc-methods>*{flex:1 1 100%}}
`;

function manholeFields(which,label,placeholder){
  return `<fieldset class="dc-manhole"><legend>${label} manhole</legend>
    <label class="dc-field">Manhole reference / name<input name="${which}Name" type="text" maxlength="120" placeholder="${placeholder}" autocomplete="off"></label>
    <div class="dc-coordinate-grid" data-coordinates hidden>
      <label class="dc-field">Easting (m)<input name="${which}Easting" type="number" step="any" inputmode="decimal" autocomplete="off" disabled></label>
      <label class="dc-field">Northing (m)<input name="${which}Northing" type="number" step="any" inputmode="decimal" autocomplete="off" disabled></label>
    </div>
    <label class="dc-field">Invert level (m)<input name="${which}Invert" type="number" step="any" inputmode="decimal" placeholder="${which==="start"?"e.g. 10.250":"e.g. 10.000"}" autocomplete="off" required></label>
  </fieldset>`;
}
export function drainageResultHtml(result,startName,finishName,mode){
  const {distance,fall,fallMm,mmPerM,percent,ratio,direction}=result;
  const from=esc(String(startName??"").trim()||"Start manhole");
  const to=esc(String(finishName??"").trim()||"Finish manhole");
  const message=direction==="rise"?"Reverse gradient — the finish invert is higher than the start.":direction==="level"?"Level — both inverts are at the same elevation.":"Positive fall — the finish invert is lower than the start.";
  const directionLabel=direction==="rise"?"Rise":direction==="fall"?"Fall":"No fall";
  return `<h3>Calculated gradient</h3>
    <p class="dc-route">${from} → ${to}</p>
    <p class="dc-direction ${direction}">${message}</p>
    <dl class="dc-result-grid">
      <div class="dc-metric"><dt>Grade (${directionLabel.toLowerCase()})</dt><dd>${ratioText(ratio)}</dd></div>
      <div class="dc-metric"><dt>Millimetres per metre</dt><dd>${formatDrainageValue(mmPerM,3)} mm/m</dd></div>
      <div class="dc-metric"><dt>Percentage grade</dt><dd>${formatDrainageValue(percent,4)}%</dd></div>
    </dl>
    <dl class="dc-result-details">
      <div><dt>Horizontal distance${mode==="coordinates"?" (calculated)":""}</dt><dd>${metres(distance)} m</dd></div>
      <div><dt>Total ${direction==="rise"?"rise":"fall"}</dt><dd>${metres(Math.abs(fall))} m · ${formatDrainageValue(Math.abs(fallMm),3)} mm</dd></div>
    </dl>
    <p class="dc-note">Grade is signed from start to finish: positive for fall, negative for rise. The ratio shows the magnitude. This calculation does not assess pipe design or suitability.</p>`;
}

export function drainageConversionHtml({ratio,mmPerM,percent,direction}){
  const message=direction==="rise"?"Reverse gradient (rise)":direction==="level"?"Level — no fall or rise":"Positive gradient (fall)";
  return `<h3>Converted grade</h3>
    <p class="dc-direction ${direction}">${message}</p>
    <dl class="dc-result-grid">
      <div class="dc-metric"><dt>Grade ratio</dt><dd>${ratioText(ratio)}</dd></div>
      <div class="dc-metric"><dt>Millimetres per metre</dt><dd>${formatDrainageValue(mmPerM,3)} mm/m</dd></div>
      <div class="dc-metric"><dt>Percentage grade</dt><dd>${formatDrainageValue(percent,4)}%</dd></div>
    </dl>
    <p class="dc-note">Positive values indicate fall; negative values indicate rise. The ratio shows the magnitude.</p>`;
}

export function mountDrainageCalculator(target,{onBack}={}){
  const root=typeof target==="string"?document.querySelector(target):target;
  if(!root)throw new Error("Drainage calculator host not found.");
  root.innerHTML=`<style>${styles}</style><div class="dc-wrap">
    <div class="dc-top"><p>Calculate drainage falls or convert gradient formats.</p><button type="button" class="btn secondary dc-btn" data-dc-back>← DGS App Dashboard</button></div>
    <div class="dc-tabs" role="group" aria-label="Calculator options">
      <button type="button" class="btn active dc-btn" data-dc-tab-manholes aria-pressed="true">Manhole fall</button>
      <button type="button" class="btn secondary dc-btn" data-dc-tab-converter aria-pressed="false">Grade converter</button>
    </div>
    <div class="dc-panel" data-dc-panel-manholes>
    <form data-dc-form novalidate>
      <fieldset class="dc-method"><legend>Distance method</legend><div class="dc-methods">
        <label class="dc-option"><input type="radio" name="mode" value="distance" checked>Known distance</label>
        <label class="dc-option"><input type="radio" name="mode" value="coordinates">Easting / Northing coordinates</label>
      </div></fieldset>
      <div class="dc-distance" data-distance><label class="dc-field">Horizontal distance between manholes (m)<input name="distance" type="number" step="any" inputmode="decimal" autocomplete="off" placeholder="e.g. 25.000" required></label></div>
      <p class="dc-note" data-coordinate-note hidden>Enter both coordinate pairs in metres using the same grid. Distance is the straight-line horizontal distance.</p>
      <div class="dc-manhole-grid">${manholeFields("start","Start","e.g. MH01")}${manholeFields("finish","Finish","e.g. MH02")}</div>
      <p class="dc-error" data-dc-error role="alert" hidden></p>
      <div class="dc-actions"><button type="button" class="btn secondary dc-btn" data-dc-reset>Reset</button><button type="submit" class="btn primary dc-btn">Calculate</button></div>
    </form>
    <section class="dc-results" data-dc-results aria-live="polite" aria-atomic="true" hidden></section>
    </div>
    <div class="dc-panel" data-dc-panel-converter hidden>
      <form data-dc-conversion-form novalidate>
        <fieldset class="dc-method"><legend>Known grade format</legend><div class="dc-methods">
          <label class="dc-option"><input type="radio" name="gradeUnit" value="ratio" checked>Grade ratio (1:N)</label>
          <label class="dc-option"><input type="radio" name="gradeUnit" value="mm">mm/m</label>
          <label class="dc-option"><input type="radio" name="gradeUnit" value="percent">Percentage (%)</label>
        </div></fieldset>
        <div class="dc-conversion-input dc-conversion-field">
          <label class="dc-field"><span data-dc-grade-label>Grade ratio (1:N)</span><input type="text" inputmode="decimal" name="grade" autocomplete="off" maxlength="80" placeholder="e.g. 100 or 1:100" required aria-describedby="dc-grade-help"></label>
          <p class="dc-note" id="dc-grade-help">Enter the number after 1: (for example 100), or the full ratio. Use a minus sign for a rise.</p>
        </div>
        <p class="dc-error" data-dc-conversion-error role="alert" hidden></p>
        <div class="dc-actions"><button type="button" class="btn secondary dc-btn" data-dc-conversion-reset>Reset</button><button type="submit" class="btn primary dc-btn">Convert</button></div>
      </form>
      <section class="dc-results" data-dc-conversion-results aria-live="polite" aria-atomic="true" hidden></section>
    </div>
  </div>`;
  const form=root.querySelector("[data-dc-form]");
  const resultHost=root.querySelector("[data-dc-results]");
  const errorHost=root.querySelector("[data-dc-error]");
  const mode=()=>form.elements.mode.value;
  const fields=["distance","startName","finishName","startInvert","finishInvert","startEasting","startNorthing","finishEasting","finishNorthing"];
  const coordinateFields=["startEasting","startNorthing","finishEasting","finishNorthing"];
  function clearOutput(){
    resultHost.hidden=true;resultHost.innerHTML="";
    errorHost.hidden=true;errorHost.textContent="";
    fields.forEach(name=>form.elements[name].removeAttribute("aria-invalid"));
  }
  function updateMode(){
    const coordinates=mode()==="coordinates";
    root.querySelector("[data-distance]").hidden=coordinates;
    root.querySelector("[data-coordinate-note]").hidden=!coordinates;
    root.querySelectorAll("[data-coordinates]").forEach(block=>block.hidden=!coordinates);
    form.elements.distance.disabled=coordinates;
    form.elements.distance.required=!coordinates;
    coordinateFields.forEach(name=>{form.elements[name].disabled=!coordinates;form.elements[name].required=coordinates;});
  }
  form.addEventListener("input",clearOutput);
  form.addEventListener("change",e=>{clearOutput();if(e.target.name==="mode")updateMode();});
  form.onsubmit=e=>{
    e.preventDefault();
    clearOutput();
    try{
      const values={mode:mode()};
      fields.forEach(name=>values[name]=form.elements[name].value);
      const result=calculateDrainageGradient(values);
      resultHost.innerHTML=drainageResultHtml(result,values.startName,values.finishName,values.mode);
      resultHost.hidden=false;
      if(typeof window!=="undefined"&&window.matchMedia?.("(max-width: 700px)").matches)
        resultHost.scrollIntoView?.({block:"nearest",behavior:"auto"});
    }catch(error){
      errorHost.textContent=error.message||"Check the entered values.";
      errorHost.hidden=false;
      if(error.field&&error.field!=="mode"&&form.elements[error.field]){
        const field=form.elements[error.field];field.setAttribute("aria-invalid","true");field.focus();
      }
    }
  };
  root.querySelector("[data-dc-reset]").onclick=()=>{form.reset();updateMode();clearOutput();form.elements.distance.focus();};
  root.querySelector("[data-dc-back]").onclick=()=>onBack?.();
  updateMode();

  const manholesTab=root.querySelector("[data-dc-tab-manholes]"),converterTab=root.querySelector("[data-dc-tab-converter]");
  const manholesPanel=root.querySelector("[data-dc-panel-manholes]"),converterPanel=root.querySelector("[data-dc-panel-converter]");
  function selectPanel(converter){
    manholesPanel.hidden=converter;converterPanel.hidden=!converter;
    for(const [button,active] of [[manholesTab,!converter],[converterTab,converter]]){
      button.classList.toggle("active",active);
      button.classList.toggle("secondary",!active);
      button.setAttribute("aria-pressed",String(active));
    }
  }
  manholesTab.onclick=()=>selectPanel(false);
  converterTab.onclick=()=>selectPanel(true);
  const conversionForm=root.querySelector("[data-dc-conversion-form]");
  const conversionResults=root.querySelector("[data-dc-conversion-results]");
  const conversionError=root.querySelector("[data-dc-conversion-error]");
  const gradeInput=conversionForm.elements.grade;
  const gradeLabel=root.querySelector("[data-dc-grade-label]");
  const gradeHelp=root.querySelector("#dc-grade-help");
  const currentUnit=()=>conversionForm.elements.gradeUnit.value;
  const unitUi={
    ratio:{label:"Grade ratio (1:N)",placeholder:"e.g. 100 or 1:100",help:"Enter the number after 1: (for example 100), or the full ratio. Use a minus sign for a rise."},
    mm:{label:"Grade (mm/m)",placeholder:"e.g. 10",help:"Enter millimetres of fall per metre. Use a negative value for rise."},
    percent:{label:"Percentage grade (%)",placeholder:"e.g. 1",help:"Enter 1 for 1%. Use a negative percentage for rise."}
  };
  function clearConversionOutput(){
    conversionResults.hidden=true;conversionResults.innerHTML="";
    conversionError.hidden=true;conversionError.textContent="";
    gradeInput.removeAttribute("aria-invalid");
  }
  function updateGradeUnit(){
    const data=unitUi[currentUnit()]||unitUi.ratio;
    gradeLabel.textContent=data.label;
    gradeInput.placeholder=data.placeholder;
    gradeHelp.textContent=data.help;
  }
  // Switching units clears the old number so 100 (ratio) cannot accidentally
  // be interpreted as 100% or 100 mm/m.
  conversionForm.addEventListener("input",clearConversionOutput);
  conversionForm.addEventListener("change",event=>{
    if(event.target.name==="gradeUnit"){gradeInput.value="";updateGradeUnit();clearConversionOutput();}
  });
  conversionForm.onsubmit=event=>{
    event.preventDefault();
    clearConversionOutput();
    try{
      const result=convertDrainageGrade(currentUnit(),gradeInput.value);
      conversionResults.innerHTML=drainageConversionHtml(result);
      conversionResults.hidden=false;
      if(typeof window!=="undefined"&&window.matchMedia?.("(max-width: 700px)").matches)
        conversionResults.scrollIntoView?.({block:"nearest",behavior:"auto"});
    }catch(error){
      conversionError.textContent=error.message||"Check the entered grade.";
      conversionError.hidden=false;
      gradeInput.setAttribute("aria-invalid","true");
      gradeInput.focus();
    }
  };
  root.querySelector("[data-dc-conversion-reset]").onclick=()=>{
    conversionForm.reset();updateGradeUnit();clearConversionOutput();gradeInput.focus();
  };
  selectPanel(false);
  updateGradeUnit();
}
