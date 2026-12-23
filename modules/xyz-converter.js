/** DGS XYZ converter. Implements full-resolution OSTN15 / OSGM15 using
 * the official 2016 1 km node data, losslessly packed as millimetre integers.
 * Projection and interpolation: OS Transformations and OSGM15 user guide v1.3,
 * chapter 3 and annexes B/C. See assets/OSTN15-OSGM15-LICENSE.txt.
 * The "global" frame is ETRS89 (GRS80), NOT a current-epoch WGS84/ITRF solution.
 */
export const GRID_SHA256="cf88a0d1094d648aa1a8c95ac8dd1435af7a85db21fed0acb830609c5bdeadbf";
const COLUMNS=701,ROWS=1251,HEADER=8,STRIDE=7;
const GRID_URL=new URL("../assets/ostn15-osgm15-v1.bin",import.meta.url);
export const DATUMS=Object.freeze({
  1:"Ordnance Datum Newlyn (ODN)",2:"St Mary's (Isles of Scilly)",3:"Douglas02 (Isle of Man)",
  4:"Stornoway15 (Outer Hebrides)",6:"Lerwick (Shetland)",7:"Newlyn (Orkney)",
  15:"Newlyn Offshore"
});
const datumText=flag=>DATUMS[flag]||"Outside transformation coverage";

class CoordinateError extends Error{
  constructor(message,field){super(message);this.field=field;}
}
function number(raw,label,optional=false,field){
  if(raw===null||raw===undefined||String(raw).trim()===""){
    if(optional)return null;
    throw new CoordinateError("Enter "+label+".",field);
  }
  const str=String(raw).trim(),v=Number(str);
  if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(str)||!Number.isFinite(v))
    throw new CoordinateError("Enter a valid number for "+label+".",field);
  return v;
}
function height(raw,field="height"){
  const h=number(raw,"the elevation in metres",true,field);
  // Deliberately wide input range, avoiding numerical overflow and unit mistakes.
  if(h!==null&&Math.abs(h)>100000)throw new CoordinateError("Elevation must be between -100,000 and 100,000 m.",field);
  return h;
}

export function decodeGrid(buffer){
  const grid=new DataView(buffer);
  if(grid.byteLength!==HEADER+COLUMNS*ROWS*STRIDE||
    String.fromCharCode(...new Uint8Array(buffer,0,7))!=="DGSOS15"||grid.getUint8(7)!==1)
    throw new Error("The OSTN15/OSGM15 data file is missing or invalid. Ask DGS support to check the V83.69 installation.");
  return grid;
}
let gridPromise;
export async function loadGrid(){
  if(!gridPromise){
    gridPromise=(async()=>{
      let response;
      try{response=await fetch(GRID_URL,{cache:"force-cache"});}
      catch{throw new Error("Unable to load the OSTN15/OSGM15 grid. Connect to the internet and try again.");}
      if(!response.ok)throw new Error("The OSTN15/OSGM15 grid could not be loaded. Check that the V83.69 asset was uploaded.");
      const buffer=await response.arrayBuffer(),grid=decodeGrid(buffer);
      if(!globalThis.crypto?.subtle)throw new Error("A secure connection is required to verify the transformation data.");
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",buffer)),b=>b.toString(16).padStart(2,"0")).join("");
      if(digest!==GRID_SHA256)throw new Error("Transformation data integrity check failed. No coordinate calculation was performed.");
      return grid;
    })().catch(err=>{gridPromise=undefined;throw err;});
  }
  return gridPromise;
}

function node(grid,i,j){
  const p=HEADER+(j*COLUMNS+i)*STRIDE;
  return [(grid.getUint16(p,true)+80000)/1000,(grid.getUint16(p+2,true)-85000)/1000,
    (grid.getUint16(p+4,true)+40000)/1000,grid.getUint8(p+6)];
}
export function interpolate(grid,e,n){
  if(!Number.isFinite(e)||!Number.isFinite(n)||e<0||e>700000||n<0||n>1250000)
    throw new CoordinateError("Coordinates are outside the OSTN15 grid. This module uses British National Grid, not Irish Grid or local site coordinates.");
  const i=Math.min(Math.floor(e/1000),COLUMNS-2),j=Math.min(Math.floor(n/1000),ROWS-2);
  const t=e/1000-i,u=n/1000-j;
  const corners=[node(grid,i,j),node(grid,i+1,j),node(grid,i+1,j+1),node(grid,i,j+1)];
  const w=[(1-t)*(1-u),t*(1-u),t*u,(1-t)*u];
  const weighted=k=>corners.reduce((sum,row,idx)=>sum+row[k]*w[idx],0);
  const flag=corners[u<=0.5?(t<=0.5?0:1):(t>0.5?2:3)][3];
  return {eastShift:weighted(0),northShift:weighted(1),geoid:weighted(2),flag};
}
function checkCoverage(shift){
  if(!DATUMS[shift.flag])throw new CoordinateError("This point is outside the model’s applicable transformation area. No result is available.");
}
// National Grid Transverse Mercator projection on the GRS80 ellipsoid (ETRS89).
const A=6378137,B=6356752.3141,F=0.9996012717,E0=400000,N0=-100000;
const R=Math.PI/180,P0=49*R,L0=-2*R,EE=1-(B/A)**2,MN=(A-B)/(A+B);
function arc(p){
  return B*F*((1+MN+5/4*MN**2+5/4*MN**3)*(p-P0)
    -(3*MN+3*MN**2+21/8*MN**3)*Math.sin(p-P0)*Math.cos(p+P0)
    +(15/8*MN**2+15/8*MN**3)*Math.sin(2*(p-P0))*Math.cos(2*(p+P0))
    -35/24*MN**3*Math.sin(3*(p-P0))*Math.cos(3*(p+P0)));
}
function radii(p){
  const c=Math.cos(p),s=Math.sin(p),t=Math.tan(p),q=1-EE*s*s;
  const nu=A*F/Math.sqrt(q),rho=A*F*(1-EE)/q**1.5,eta=nu/rho-1;
  return {c,s,t,nu,rho,eta};
}
export function projectETRS89(lat,lon){
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||lat<48||lat>62||lon< -12||lon>4)
    throw new CoordinateError("Enter latitude and longitude within the British National Grid region.");
  const p=lat*R,l=lon*R-L0,{c,s,t,nu,eta}=radii(p),t2=t*t;
  const II=nu/2*s*c,III=nu/24*s*c**3*(5-t2+9*eta),IIIA=nu/720*s*c**5*(61-58*t2+t2*t2);
  const IV=nu*c,V=nu/6*c**3*(nu/radii(p).rho-t2),VI=nu/120*c**5*(5-18*t2+t2*t2+14*eta-58*t2*eta);
  return {easting:E0+IV*l+V*l**3+VI*l**5,northing:N0+arc(p)+II*l*l+III*l**4+IIIA*l**6};
}
export function unprojectETRS89(e,n){
  let p=P0+(n-N0)/(A*F);
  for(let i=0;i<20;i++){
    const error=n-N0-arc(p);
    if(Math.abs(error)<0.00001)break;
    p+=error/(A*F);
    if(i===19)throw new CoordinateError("Projection did not converge.");
  }
  const {c,t,nu,rho,eta}=radii(p),t2=t*t,x=e-E0;
  const VII=t/(2*rho*nu),VIII=t/(24*rho*nu**3)*(5+3*t2+eta-9*t2*eta),IX=t/(720*rho*nu**5)*(61+90*t2+45*t2*t2);
  const X=1/(c*nu),XI=1/(6*c*nu**3)*(nu/rho+2*t2),XII=1/(120*c*nu**5)*(5+28*t2+24*t2*t2);
  const XIIA=1/(5040*c*nu**7)*(61+662*t2+1320*t2**2+720*t2**3);
  return {latitude:(p-VII*x*x+VIII*x**4-IX*x**6)/R,longitude:(L0+X*x-XI*x**3+XII*x**5-XIIA*x**7)/R};
}
export function xyzToGlobal(grid,{easting,northing,elevation,datum=1}){
  const e=number(easting,"Easting (X)",false,"easting"),n=number(northing,"Northing (Y)",false,"northing"),z=height(elevation,"elevation");
  if(e<0||e>700150)throw new CoordinateError("Easting is outside British National Grid coverage.","easting");
  if(n< -100||n>1250000)throw new CoordinateError("Northing is outside British National Grid coverage.","northing");
  // Initial guess accounts for the coordinate shift near the grid borders.
  let x=Math.max(0,Math.min(700000,e-100)),y=Math.max(0,Math.min(1250000,n+75)),s;
  let converged=false;
  for(let i=0;i<20;i++){
    s=interpolate(grid,x,y);
    const nx=e-s.eastShift,ny=n-s.northShift;
    if(Math.abs(nx-x)<0.0001&&Math.abs(ny-y)<0.0001){x=nx;y=ny;converged=true;break;}
    x=nx;y=ny;
  }
  if(!converged)throw new CoordinateError("The OSTN15 calculation did not converge.");
  s=interpolate(grid,x,y);checkCoverage(s);
  if(z!==null&&Number(datum)!==s.flag){
    throw new CoordinateError("The OSGM15 datum here is "+datumText(s.flag)+". Confirm that your input elevation uses this datum, then select it before converting.","datum");
  }
  return {...unprojectETRS89(x,y),easting:e,northing:n,elevation:z,ellipsoidalHeight:z===null?null:z+s.geoid,geoid:s.geoid,flag:s.flag,datum:datumText(s.flag)};
}
export function globalToXYZ(grid,{latitude,longitude,ellipsoidalHeight}){
  const lat=number(latitude,"latitude",false,"latitude"),lon=number(longitude,"longitude",false,"longitude"),h=height(ellipsoidalHeight,"ellipsoidalHeight");
  const p=projectETRS89(lat,lon),s=interpolate(grid,p.easting,p.northing);checkCoverage(s);
  return {latitude:lat,longitude:lon,easting:p.easting+s.eastShift,northing:p.northing+s.northShift,
    elevation:h===null?null:h-s.geoid,ellipsoidalHeight:h,geoid:s.geoid,flag:s.flag,datum:datumText(s.flag)};
}
/** Convert explicit unsigned DMS fields and hemisphere to signed decimal degrees.
 * Direction is required even for zero degrees (e.g. 0° 7′ 11.73206″ W).
 * Never round the input to the display precision before the OSTN15 projection.
 */
export function fromDMS(axis,{degrees,minutes,seconds,direction}){
  if(!["latitude","longitude"].includes(axis))throw new CoordinateError("Invalid coordinate axis.");
  const label=axis==="latitude"?"Latitude":"Longitude",max=axis==="latitude"?90:180;
  const names={degrees:axis+"Degrees",minutes:axis+"Minutes",seconds:axis+"Seconds",direction:axis+"Direction"};
  const unsigned=(raw,part)=>{
    const text=String(raw??"").trim();
    const v=number(text,label.toLowerCase()+" "+part,false,names[part]);
    if(!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text))
      throw new CoordinateError(label+" "+part+" must be unsigned; choose the direction separately.",names[part]);
    return v;
  };
  const d=unsigned(degrees,"degrees"),m=unsigned(minutes,"minutes"),sec=unsigned(seconds,"seconds");
  if(!Number.isInteger(d)||d<0||d>max)
    throw new CoordinateError(label+" degrees must be a whole number from 0 to "+max+".",names.degrees);
  if(!Number.isInteger(m)||m<0||m>=60)
    throw new CoordinateError(label+" minutes must be a whole number from 0 to 59.",names.minutes);
  if(sec<0||sec>=60)
    throw new CoordinateError(label+" seconds must be at least 0 and less than 60.",names.seconds);
  if(d===max&&m!==0)throw new CoordinateError(label+" "+max+"° must have zero minutes and seconds.",names.minutes);
  if(d===max&&sec!==0)throw new CoordinateError(label+" "+max+"° must have zero minutes and seconds.",names.seconds);
  const allowed=axis==="latitude"?["N","S"]:["E","W"];
  if(!allowed.includes(direction))throw new CoordinateError("Select "+label.toLowerCase()+" direction ("+allowed.join(" or ")+").",names.direction);
  const magnitude=d+m/60+sec/3600;
  return direction==="S"||direction==="W"?-magnitude:magnitude;
}
function parseReverseInputs(values,format){
  if(format==="dms"){
    for(const axis of ["latitude","longitude"]){
      const result=fromDMS(axis,{degrees:values[axis+"Degrees"],minutes:values[axis+"Minutes"],seconds:values[axis+"Seconds"],direction:values[axis+"Direction"]});
      // Plain decimal string avoids scientific notation in the existing numeric parser.
      values[axis]=result.toFixed(15);
    }
  }
  const lat=number(values.latitude,"latitude",false,"latitude"),lon=number(values.longitude,"longitude",false,"longitude");
  projectETRS89(lat,lon);height(values.ellipsoidalHeight,"ellipsoidalHeight");
  return values;
}
export function toDMS(value,axis){
  if(!Number.isFinite(value)||!["latitude","longitude"].includes(axis)||Math.abs(value)>(axis==="latitude"?90:180))
    throw new CoordinateError("Invalid coordinate.");
  // Round the entire angle in integer hundred-thousandths of an arcsecond, not the seconds
  // component alone, so 59.999995 seconds carries correctly into minutes
  // and degrees. All valid angles fit within Number's safe integer range.
  const ticks=Math.round(Math.abs(value)*360000000);
  const d=Math.floor(ticks/360000000),m=Math.floor(ticks%360000000/6000000),s=(ticks%6000000)/100000;
  const hemi=axis==="latitude"?(value<0?"S":"N"):(value<0?"W":"E");
  return `${d}° ${String(m).padStart(2,"0")}′ ${s.toFixed(5).padStart(8,"0")}″ ${hemi}`;
}
const fixed=(v,d)=>v===null?"Not entered":(Math.abs(v)<0.5*10**(-d)?0:v).toFixed(d);
const fmtM=v=>v===null?"Not entered":fixed(v,3)+" m";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const metrics=(pairs)=>`<dl class="xy-metrics">${pairs.map(([label,value])=>`<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join("")}</dl>`;
function resultHTML(r,mode){
  const dd=metrics([["Latitude (DD)",fixed(r.latitude,10)+"°"],["Longitude (DD)",fixed(r.longitude,10)+"°"],["Global elevation · ETRS89 ellipsoid",fmtM(r.ellipsoidalHeight)]]);
  const dms=metrics([["Latitude (DMS)",toDMS(r.latitude,"latitude")],["Longitude (DMS)",toDMS(r.longitude,"longitude")],["Global elevation · ETRS89 ellipsoid",fmtM(r.ellipsoidalHeight)]]);
  const xyz=metrics([["Easting (X)",fmtM(r.easting)],["Northing (Y)",fmtM(r.northing)],["Elevation (Z) · "+r.datum,fmtM(r.elevation)]]);
  const datum=`<p class="xy-note"><strong>Vertical datum:</strong> ${esc(r.datum)} · OSGM15 geoid separation: <strong>${fmtM(r.geoid)}</strong>.</p>`;
  const map="https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(fixed(r.latitude,10)+","+fixed(r.longitude,10));
  return `<h3>Converted coordinates</h3>${mode==="reverse"?xyz:""}<h4>Global coordinates · decimal degrees</h4>${dd}<h4>Global coordinates · degrees, minutes and seconds</h4>${dms}${mode==="forward"?"<h4>British National Grid coordinates</h4>"+xyz:""}${datum}
    ${r.flag===15?'<p class="xy-warning">Offshore datum: check the suitability of this transformation with your surveyor.</p>':""}
    <div class="xy-actions"><button type="button" class="btn primary" data-copy="decimal">Copy decimal coordinates</button><button type="button" class="btn primary" data-copy="dms">Copy DMS coordinates</button><button type="button" class="btn primary" data-copy="xyz">Copy XYZ</button><a class="btn primary xy-map" target="_blank" rel="noopener noreferrer" href="${esc(map)}">Open in Google Maps</a></div><p class="xy-note" role="status" data-copy-status></p>`;
}
function copyText(r,format){
  if(format==="xyz")return `British National Grid (OSGB36; OSTN15)\nEasting (m): ${fixed(r.easting,3)}\nNorthing (m): ${fixed(r.northing,3)}\nElevation (m, ${r.datum}): ${r.elevation===null?"Not entered":fixed(r.elevation,3)}`;
  return `ETRS89 (GRS80; OSTN15/OSGM15)\nLatitude: ${format==="dms"?toDMS(r.latitude,"latitude"):fixed(r.latitude,10)}\nLongitude: ${format==="dms"?toDMS(r.longitude,"longitude"):fixed(r.longitude,10)}\nEllipsoidal height (m): ${r.ellipsoidalHeight===null?"Not entered":fixed(r.ellipsoidalHeight,3)}`;
}
const style=`
.xy-wrap{display:grid;gap:16px;min-width:0;color:#17251d}
.xy-wrap [hidden]{display:none!important}
.xy-wrap h2,.xy-wrap h3,.xy-wrap h4,.xy-wrap p{margin:0}
.xy-wrap h2{font-size:18px}
.xy-wrap h4{font-size:14px}
.xy-top,.xy-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.xy-top{justify-content:space-between}
.xy-tabs{display:flex;gap:8px;flex-wrap:wrap}
.xy-tabs button{flex:1 1 190px}
.xy-wrap .btn{min-height:44px;padding:10px 14px}
.xy-wrap .primary{background:#176b43!important;color:white!important;border:1px solid #176b43!important}
.xy-tabs button[aria-pressed=true]{background:#125334!important;box-shadow:inset 0 0 0 2px #b4ddc6}
.xy-tabs button[aria-pressed=false]{background:#176b43!important}
.xy-format-tabs{display:flex;gap:8px;flex-wrap:wrap}
.xy-format-tabs button{flex:1 1 180px}
.xy-format-tabs button[aria-pressed=true]{background:#125334!important;box-shadow:inset 0 0 0 2px #b4ddc6}
.xy-format-tabs button[aria-pressed=false]{background:#176b43!important}
.xy-dms-group{min-width:0;display:grid;gap:8px;border:0;padding:0;margin:0}
.xy-dms-group legend{font-size:14px;font-weight:700;margin-bottom:7px;padding:0}
.xy-dms-fields{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) minmax(67px,.9fr);gap:7px;min-width:0}
.xy-dms-fields .xy-field{font-size:12px}
.xy-dms-fields input,.xy-dms-fields select{padding:8px 6px}
@media(max-width:420px){.xy-dms-fields{grid-template-columns:repeat(3,minmax(0,1fr))}.xy-dms-fields .xy-direction{grid-column:1/-1}}
.xy-wrap form{display:grid;gap:14px;margin:0}
.xy-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.xy-field{display:grid;gap:5px;font-size:14px;font-weight:600;min-width:0}
.xy-field input,.xy-field select{width:100%;max-width:100%;min-width:0;box-sizing:border-box;font:inherit;font-size:16px;min-height:44px;padding:9px 10px;border-radius:7px;border:1px solid #b9c9bf;background:white}
.xy-field [aria-invalid=true]{outline:2px solid #b52822}
.xy-note{color:#52665a;font-size:13px;line-height:1.55;overflow-wrap:anywhere}
.xy-panel{display:grid;gap:14px;border:1px solid #d5e1d9;border-radius:10px;padding:14px;min-width:0}
.xy-results{display:grid;gap:12px;min-width:0;border:1px solid #bbd8c5;border-radius:12px;padding:16px;background:#f7faf8}
.xy-metrics{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr));margin:0;min-width:0}
.xy-metrics>div{padding:12px;background:white;border:1px solid #d5e1d9;border-radius:8px;min-width:0;display:grid;gap:5px}
.xy-metrics dt{font-size:13px;line-height:1.4;color:#52665a;font-weight:600}
.xy-metrics dd{font-size:clamp(18px,2.7vw,26px);font-weight:750;color:#17452f;margin:0;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.xy-warning,.xy-error{font-size:14px;line-height:1.45;padding:10px;border-radius:8px;background:#fff6e5;border:1px solid #ebc981;color:#7a4a05;overflow-wrap:anywhere}
.xy-error{background:#fff0ef;border-color:#e9bbb6;color:#9b2922}
.xy-map{display:inline-flex;align-items:center;justify-content:center;text-decoration:none;box-sizing:border-box}
.xy-credit{font-size:11px;line-height:1.45;color:#52665a}
.xy-wrap .btn:disabled{opacity:.65;cursor:wait}
@media(max-width:700px){.xy-fields,.xy-metrics{grid-template-columns:minmax(0,1fr)}.xy-actions>*{flex:1 1 auto}.xy-panel,.xy-results{padding:12px}}
`;
const field=(name,label,placeholder,required=false)=>`<label class="xy-field">${label}<input type="text" name="${name}" inputmode="decimal" autocomplete="off" placeholder="${placeholder}" ${required?'aria-required="true"':""}></label>`;
function dmsFields(axis){
  const lat=axis==="latitude",label=lat?"Latitude":"Longitude";
  const input=(part,title,placeholder,keyboard)=>`<label class="xy-field">${title}<input type="text" name="${axis+part}" inputmode="${keyboard}" autocomplete="off" placeholder="${placeholder}" aria-required="true" disabled></label>`;
  return `<fieldset class="xy-dms-group"><legend>${label}</legend><div class="xy-dms-fields">
    ${input("Degrees","Degrees (°)",lat?"51":"0","numeric")}
    ${input("Minutes","Minutes (′)",lat?"29":"07","numeric")}
    ${input("Seconds","Seconds (″)",lat?"21.71634":"11.73206","decimal")}
    <label class="xy-field xy-direction">Direction<select name="${axis}Direction" aria-required="true" disabled><option value="">Select</option><option value="${lat?"N":"E"}">${lat?"N":"E"}</option><option value="${lat?"S":"W"}">${lat?"S":"W"}</option></select></label>
  </div></fieldset>`;
}
function datumInput(){
  return `<label class="xy-field">Input elevation datum<select name="datum">${Object.entries(DATUMS).map(([flag,label])=>`<option value="${flag}">${esc(label)}</option>`).join("")}</select></label>`;
}
export function mountXYZConverter(target,{onBack,gridLoader=loadGrid}={}){
  const root=typeof target==="string"?document.querySelector(target):target;
  if(!root)throw new Error("XYZ converter host not found.");
  root.innerHTML=`<style>${style}</style><div class="xy-wrap">
    <div class="xy-top"><h2>Coordinate converter</h2><button type="button" class="btn secondary" data-xy-back>← DGS App Dashboard</button></div>
    <p class="xy-note">British National Grid (OSGB36) ↔ ETRS89 geographic coordinates. Full-resolution OSTN15 and OSGM15. Great Britain and Isle of Man only; Irish Grid / Northern Ireland and local site grids are not supported.</p>
    <nav class="xy-tabs" aria-label="Conversion direction"><button type="button" class="btn primary" data-tab="forward" aria-pressed="true">XYZ to Global</button><button type="button" class="btn primary" data-tab="reverse" aria-pressed="false">Global to XYZ</button></nav>
    <section class="xy-panel" data-panel="forward"><h3>Input – British National Grid</h3><form data-form="forward" novalidate><div class="xy-fields">
    ${field("easting","Easting (X) – metres","e.g. 538000.000",true)}
    ${field("northing","Northing (Y) – metres","e.g. 174000.000",true)}
    ${field("elevation","Elevation (Z) – metres (optional)","e.g. 25.500")}
    ${datumInput()}
    </div><p class="xy-note">Enter the actual surveyed level in the selected vertical datum, normally ODN (AOD) on mainland Great Britain. Leave Z blank for horizontal conversion only. Do not enter an arbitrary site datum.</p><div class="xy-actions"><button type="submit" class="btn primary">Convert Coordinates</button><button type="button" class="btn secondary" data-reset>Clear / Reset</button></div></form>
    <p class="xy-error" role="alert" data-error hidden></p><p class="xy-note" role="status" data-status></p><section class="xy-results" aria-live="polite" data-results hidden></section></section>
    <section class="xy-panel" data-panel="reverse" hidden><h3>Input – ETRS89 geographic coordinates</h3><form data-form="reverse" novalidate>
    <div class="xy-format-tabs" role="group" aria-label="Coordinate input format"><button type="button" class="btn primary" data-format="decimal" aria-pressed="true">Decimal Degrees (DD)</button><button type="button" class="btn primary" data-format="dms" aria-pressed="false">Degrees, Minutes &amp; Seconds (DMS)</button></div>
    <div class="xy-fields" data-coordinate-format="decimal">
      ${field("latitude","Latitude – decimal degrees","e.g. 51.4893656495",true)}
      ${field("longitude","Longitude – decimal degrees","e.g. -0.1199255718",true)}
    </div>
    <div class="xy-fields" data-coordinate-format="dms" hidden>
      ${dmsFields("latitude")}
      ${dmsFields("longitude")}
    </div>
    <p class="xy-note" data-format-note="decimal">Use negative longitude west of Greenwich.</p>
    <p class="xy-note" data-format-note="dms" hidden>Enter non-negative values (degrees and minutes as whole numbers, seconds may include decimals). Select N/S and E/W, including for zero degrees. Minutes and seconds must be less than 60.</p>
    <div class="xy-fields">${field("ellipsoidalHeight","Global ellipsoidal height – metres (optional)","e.g. 66.057")}</div>
    <p class="xy-note">Height must be relative to the ETRS89 / GRS80 ellipsoid, not a map altitude or height above sea level. Leave height blank for horizontal conversion only.</p><div class="xy-actions"><button type="submit" class="btn primary">Convert Coordinates</button><button type="button" class="btn secondary" data-reset>Clear / Reset</button></div></form>
    <p class="xy-error" role="alert" data-error hidden></p><p class="xy-note" role="status" data-status></p><section class="xy-results" aria-live="polite" data-results hidden></section></section>
    <p class="xy-note"><strong>Accuracy:</strong> ETRS89 is suitable for ordinary WGS84 map display, but is not identical to current-epoch WGS84 for precise surveying. Coordinates are displayed to 10 decimal places in decimal degrees and DMS seconds to 5 decimal places to reduce numerical rounding. This is display precision, not a statement of survey accuracy. Verify critical setting-out coordinates against approved survey control. Conversion occurs on this device; opening Google Maps sends the position to Google.</p>
    <p class="xy-credit">© Copyright and database rights Ordnance Survey Limited 2016, © Crown copyright and database rights Land &amp; Property Services 2016 and/or © Ordnance Survey Ireland, 2016. All rights reserved. <a href="assets/OSTN15-OSGM15-LICENSE.txt" target="_blank" rel="noopener noreferrer">Model licence</a> · <a href="https://www.ordnancesurvey.co.uk/geodesy-positioning/coordinate-transformations/resources" target="_blank" rel="noopener noreferrer">OS transformation resources</a>.</p>
  </div>`;
  let mode="forward";
  const states={};
  for(const name of ["forward","reverse"]){
    const panel=root.querySelector(`[data-panel="${name}"]`);
    const form=panel.querySelector("form"),status=panel.querySelector("[data-status]"),error=panel.querySelector("[data-error]"),results=panel.querySelector("[data-results]"),submit=form.querySelector("[type=submit]");
    let revision=0,last=null,coordinateFormat="decimal";
    function clear(){
      revision++;last=null;
      error.hidden=true;error.textContent="";status.textContent="";results.hidden=true;results.innerHTML="";
      submit.disabled=false;
      for(const input of form.querySelectorAll("[aria-invalid]"))input.removeAttribute("aria-invalid");
    }
    states[name]={clear,panel};
    form.addEventListener("input",clear);
    form.addEventListener("change",clear);
    if(name==="reverse"){
      for(const button of form.querySelectorAll("[data-format]"))button.onclick=()=>{
        if(button.dataset.format===coordinateFormat)return;
        coordinateFormat=button.dataset.format;
        for(const b of form.querySelectorAll("[data-format]"))b.setAttribute("aria-pressed",String(b.dataset.format===coordinateFormat));
        for(const group of form.querySelectorAll("[data-coordinate-format]")){
          const active=group.dataset.coordinateFormat===coordinateFormat;
          group.hidden=!active;
          for(const input of group.querySelectorAll("input,select"))input.disabled=!active;
        }
        for(const note of form.querySelectorAll("[data-format-note]"))note.hidden=note.dataset.formatNote!==coordinateFormat;
        clear();
      };
    }
    panel.querySelector("[data-reset]").onclick=()=>{form.reset();clear();form.querySelector("input:not([disabled])")?.focus();};
    form.onsubmit=async e=>{
      e.preventDefault();clear();
      const stamp=revision;
      try{
        const value=Object.fromEntries(new FormData(form));
        // Reject missing/ill-formed inputs before fetching the grid.
        if(name==="forward"){
          number(value.easting,"Easting (X)",false,"easting");number(value.northing,"Northing (Y)",false,"northing");height(value.elevation,"elevation");
        }else{
          parseReverseInputs(value,coordinateFormat);
        }
        submit.disabled=true;status.textContent="Loading and verifying OSTN15 / OSGM15 data…";
        const grid=await gridLoader();
        if(stamp!==revision||mode!==name||!root.isConnected)return;
        const r=name==="forward"?xyzToGlobal(grid,value):globalToXYZ(grid,value);
        last=r;results.innerHTML=resultHTML(r,name);results.hidden=false;status.textContent="";
        if(window.matchMedia?.("(max-width: 700px)").matches)results.scrollIntoView?.({block:"nearest"});
      }catch(err){
        if(stamp!==revision||mode!==name||!root.isConnected)return;
        error.textContent=err.message||"Unable to convert. Check the input coordinates.";error.hidden=false;
        const input=err.field&&form.elements[err.field];
        if(input){input.setAttribute("aria-invalid","true");input.focus();}
        status.textContent="";
      }finally{if(stamp===revision)submit.disabled=false;}
    };
    results.addEventListener("click",async event=>{
      const button=event.target.closest("button[data-copy]");
      if(!button||!last)return;
      const value=copyText(last,button.dataset.copy),copyStatus=results.querySelector("[data-copy-status]");
      try{await navigator.clipboard.writeText(value);copyStatus.textContent="Copied to clipboard.";}
      catch{
        const area=document.createElement("textarea");area.value=value;area.readOnly=true;area.setAttribute("aria-label","Coordinates to copy");
        copyStatus.textContent="Clipboard access unavailable. Select and copy the text below.";
        copyStatus.append(area);area.focus();area.select();
      }
    });
  }
  root.querySelector("[data-xy-back]").onclick=()=>onBack?.();
  for(const b of root.querySelectorAll("[data-tab]"))b.onclick=()=>{
    if(b.dataset.tab===mode)return;
    states[mode].clear();mode=b.dataset.tab;
    for(const button of root.querySelectorAll("[data-tab]"))button.setAttribute("aria-pressed",String(button.dataset.tab===mode));
    for(const [key,state] of Object.entries(states))state.panel.hidden=key!==mode;
    states[mode].clear();
  };
}
