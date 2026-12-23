/** DGS Spread Check — product addition using DGS's supplied 15 kg/m³ per 1%. */
export const PRODUCT_KG_PER_CUBIC_METRE_PER_PERCENT=15;
export const CHECK_AREAS=Object.freeze([0.25]);
const PRODUCTS=Object.freeze(["Cement","Lime"]);

class SpreadInputError extends Error{
  constructor(field,message){super(message);this.field=field;}
}
function numeric(value,field,label){
  const raw=String(value??"").trim();
  if(!raw)throw new SpreadInputError(field,`Enter ${label}.`);
  const n=Number(raw);
  if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw)||!Number.isFinite(n))
    throw new SpreadInputError(field,`Enter a valid number for ${label}.`);
  return n;
}

/** Enter percentage as percentage points (1 = 1%), and mixing depth in mm.
 * The returned mass is product mass, based on the supplied DGS conversion.
 */
export function calculateSpreadRate({additionPercent,depthMm}){
  const percent=numeric(additionPercent,"additionPercent","the desired product addition (%)");
  const depth=numeric(depthMm,"depthMm","the mixing depth (mm)");
  if(percent<0||percent>100)throw new SpreadInputError("additionPercent","Product addition must be between 0 and 100%.");
  if(depth<=0)throw new SpreadInputError("depthMm","Mixing depth must be greater than zero.");
  const depthM=depth/1000;
  const kgPerM3=PRODUCT_KG_PER_CUBIC_METRE_PER_PERCENT*percent;
  const kgPerM2=kgPerM3*depthM;
  const checks=CHECK_AREAS.map(areaM2=>({areaM2,kg:kgPerM2*areaM2,grams:kgPerM2*areaM2*1000}));
  if(!Number.isFinite(kgPerM2)||checks.some(c=>!Number.isFinite(c.kg)||!Number.isFinite(c.grams))||
     (percent>0&&(kgPerM2===0||checks.some(c=>c.kg===0||c.grams===0))))
    throw new SpreadInputError("depthMm","The measurements are outside the calculator's numerical range. Check the inputs.");
  return {percent,depthMm:depth,depthM,kgPerM3,kgPerM2,checks};
}
export function formatSpread(value,places=3){
  if(!Number.isFinite(value))throw new Error("Invalid spread rate.");
  const abs=Math.abs(value);
  if(abs!==0&&(abs<1e-6||abs>=1e12))return value.toExponential(4);
  if(abs!==0&&abs<0.5*10**(-places))return new Intl.NumberFormat("en-GB",{maximumSignificantDigits:4}).format(value);
  return new Intl.NumberFormat("en-GB",{maximumFractionDigits:places}).format(value===0?0:value);
}
const style=`
.sc-wrap{display:grid;gap:16px;min-width:0;color:#17251d}
.sc-wrap [hidden]{display:none!important}
.sc-top,.sc-actions{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.sc-top h2,.sc-top p{margin:0}
.sc-top h2{font-size:18px}
.sc-wrap form{margin:0;display:grid;gap:16px}
.sc-panel{border:1px solid #d5e1d9;border-radius:10px;padding:14px;min-width:0;display:grid;gap:12px}
.sc-inputs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.sc-field{display:grid;gap:5px;min-width:0;font-size:14px;font-weight:600;color:#17251d}
.sc-field input,.sc-field select{width:100%;min-width:0;max-width:100%;box-sizing:border-box;min-height:44px;padding:9px 10px;border:1px solid #b9c9bf;border-radius:7px;background:#fff;font:inherit;font-size:16px;color:#17251d}
.sc-field input[aria-invalid=true]{border-color:#b52822!important;outline:1px solid #b52822}
.sc-unit{font-size:13px;color:#52665a;font-weight:400}
.sc-btn{min-height:44px;padding:10px 16px}
.sc-actions{justify-content:flex-end}
.sc-note{margin:0;color:#52665a;font-size:13px;line-height:1.5}
.sc-error{margin:0;color:#9b2922;background:#fff0ef;border:1px solid #e9bbb6;border-radius:8px;padding:10px;font-size:14px;overflow-wrap:anywhere}
.sc-results{display:grid;gap:12px;min-width:0;border:1px solid #bbd8c5;border-radius:12px;padding:16px;background:#f7faf8}
.sc-results h3{margin:0}
.sc-context{margin:0;font-weight:600;overflow-wrap:anywhere}
.sc-results-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr));gap:12px;min-width:0;margin:0}
.sc-metric{display:grid;gap:5px;align-content:start;min-width:0;border:1px solid #d5e1d9;border-radius:9px;padding:12px;background:white}
.sc-metric dt{color:#52665a;font-weight:600;font-size:13px}
.sc-metric dd{margin:0;color:#17452f;font-weight:750;font-size:clamp(20px,3vw,30px);overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.sc-metric small{display:block;color:#52665a;font-size:13px;font-weight:500}
.sc-basis{margin:0;border-top:1px solid #d5e1d9;padding-top:10px;color:#52665a;font-size:14px}
@media screen and (max-width:700px){.sc-inputs{grid-template-columns:minmax(0,1fr)}.sc-panel,.sc-results{padding:12px}.sc-actions>*{flex:1 1 auto}.sc-results-grid{grid-template-columns:minmax(0,1fr)}}
`;
export function spreadResultHtml(result,product){
  if(!PRODUCTS.includes(product))throw new SpreadInputError("product","Select Cement or Lime.");
  const labelArea=area=>`${formatSpread(area,2)} m²`;
  return `<h3>Target spread rate</h3>
    <p class="sc-context">${product} · ${formatSpread(result.percent,4)}% addition · ${formatSpread(result.depthMm)} mm mixing depth</p>
    <dl class="sc-results-grid">
      <div class="sc-metric"><dt>Product per 1 m²</dt><dd>${formatSpread(result.kgPerM2)} kg/m²</dd></div>
      ${result.checks.map(c=>`<div class="sc-metric"><dt>Product per ${labelArea(c.areaM2)}${c.areaM2===0.25?" (500 × 500 mm)":""}</dt><dd>${formatSpread(c.kg)} kg <small>${formatSpread(c.grams,1)} g</small></dd></div>`).join("")}
    </dl>
    <p class="sc-basis">Volumetric product rate: <b>${formatSpread(result.kgPerM3)} kg/m³</b></p>
    <p class="sc-note">Based on the DGS calculation basis: 15 kg/m³ per 1% product addition. This calculates product mass from the entered specification; it does not establish the required mix design.</p>`;
}
export function mountSpreadCheck(target,{onBack}={}){
  const root=typeof target==="string"?document.querySelector(target):target;
  if(!root)throw new Error("Spread Check host not found.");
  root.innerHTML=`<style>${style}</style><div class="sc-wrap">
    <div class="sc-top"><h2>Target spread rate</h2><button type="button" class="btn secondary sc-btn" data-sc-back>← DGS App Dashboard</button></div>
    <p class="sc-note">Calculate the required spread rate of cement or lime for a specified percentage and mixing depth.</p>
    <form data-sc-form novalidate>
      <div class="sc-panel">
        <label class="sc-field">Product<select name="product"><option value="Cement">Cement</option><option value="Lime">Lime</option></select></label>
        <div class="sc-inputs">
          <label class="sc-field">Desired product addition (%)<input type="number" name="additionPercent" min="0" max="100" step="any" inputmode="decimal" placeholder="e.g. 3" required autocomplete="off"><span class="sc-unit">Enter 3 for 3%.</span></label>
          <label class="sc-field">Mixing depth (mm)<input type="number" name="depthMm" min="0" step="any" inputmode="decimal" placeholder="e.g. 300" required autocomplete="off"></label>
        </div>
        <p class="sc-note">1% product addition = 15 kg of product per m³ of material.</p>
      </div>
      <p class="sc-error" data-sc-error role="alert" hidden></p>
      <div class="sc-actions"><button type="button" class="btn secondary sc-btn" data-sc-reset>Reset</button><button type="submit" class="btn primary sc-btn">Calculate</button></div>
    </form>
    <section class="sc-results" data-sc-results aria-live="polite" aria-atomic="true" hidden></section>
  </div>`;
  const form=root.querySelector("[data-sc-form]"),errorHost=root.querySelector("[data-sc-error]"),resultHost=root.querySelector("[data-sc-results]");
  const fields=["product","additionPercent","depthMm"];
  function clearOutput(){
    errorHost.hidden=true;errorHost.textContent="";
    resultHost.hidden=true;resultHost.innerHTML="";
    fields.forEach(name=>form.elements[name].removeAttribute("aria-invalid"));
  }
  form.addEventListener("input",clearOutput);
  form.addEventListener("change",clearOutput);
  form.onsubmit=e=>{
    e.preventDefault();clearOutput();
    try{
      const product=form.elements.product.value;
      const result=calculateSpreadRate({additionPercent:form.elements.additionPercent.value,depthMm:form.elements.depthMm.value});
      resultHost.innerHTML=spreadResultHtml(result,product);
      resultHost.hidden=false;
      if(typeof window!=="undefined"&&window.matchMedia?.("(max-width: 700px)").matches)
        resultHost.scrollIntoView?.({block:"nearest",behavior:"auto"});
    }catch(error){
      errorHost.textContent=error.message||"Check the input values.";errorHost.hidden=false;
      if(error.field&&form.elements[error.field]){
        const field=form.elements[error.field];field.setAttribute("aria-invalid","true");field.focus();
      }
    }
  };
  root.querySelector("[data-sc-reset]").onclick=()=>{form.reset();clearOutput();form.elements.additionPercent.focus();};
  root.querySelector("[data-sc-back]").onclick=()=>onBack?.();
}
