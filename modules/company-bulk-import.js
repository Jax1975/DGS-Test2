// CSV import only; no Excel runtime or third-party scripts are needed.
// Keep these limits in sync with the V83.32 database migration.
export const MAX_IMPORT_ROWS=2500;
export const MAX_DEPOTS_PER_COMPANY=2000;
export const MAX_IMPORT_BYTES=4_000_000;
export const MAX_DEPOT_BYTES=3_500_000;

export const CSV_HEADERS = [
  "record_type","company_name","company_type","depot_name","address_line_1",
  "address_line_2","address_line_3","town","county","postcode","what3words",
  "website","telephone","email","keywords","notes","contact_department",
  "contact_name","contact_role","contact_telephone","contact_mobile","contact_email","contact_notes"
];
export function csvTemplate(){ return "\uFEFF"+CSV_HEADERS.join(",")+"\r\n"; }
export function downloadCompanyTemplate(){
  const url=URL.createObjectURL(new Blob([csvTemplate()],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download="DGS-Company-Depot-Import-Template.csv";
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function parseCompanyCsv(raw){
  const text=String(raw).replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n");
  const records=[];let line=1,start=1,field="",row=[],quoted=false,closed=false;
  const fail=msg=>{throw Error("CSV row "+start+": "+msg);};
  const pushField=()=>{row.push(field);field="";closed=false;};
  const pushRow=()=>{pushField();if(row.some(x=>x.trim()))records.push({line:start,values:row});row=[];};
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(quoted){
      if(ch==='"'){
        if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}
      }else{field+=ch;if(ch==="\n")line++;}
    }else if(ch===","){pushField();}
    else if(ch==="\n"){pushRow();line++;start=line;}
    else if(ch==='"'){if(field||closed)fail("Unexpected quotation mark.");quoted=true;}
    else if(closed){fail("Unexpected text after a closing quotation mark.");}
    else field+=ch;
  }
  if(quoted)fail("Unclosed quoted field.");
  if(field||row.length||closed)pushRow();
  if(records.length<2)throw Error("The CSV must contain a header and at least one data row.");
  if(records.length>MAX_IMPORT_ROWS+1)throw Error("Maximum "+MAX_IMPORT_ROWS+" company/depot rows per import.");
  const headers=records.shift().values.map(x=>x.trim().toLowerCase().replace(/[\s-]+/g,"_"));
  if(new Set(headers).size!==headers.length)throw Error("Duplicate CSV column headers.");
  if(headers.some(h=>!CSV_HEADERS.includes(h)))throw Error("Unknown CSV column. Use the downloaded template and save as CSV UTF-8 (comma delimited).");
  if(!headers.includes("record_type")||!headers.includes("company_name"))throw Error("Missing record_type or company_name header.");
  const types={"hire":"hire","hire company":"hire","supply":"supply","supplier":"supply","supply chain company":"supply","both":"both","hire and supply chain company":"both"};
  return records.map(({line,values})=>{
    if(values.length!==headers.length)throw Error("CSV row "+line+": expected "+headers.length+" columns but found "+values.length+". Quote entries containing commas.");
    const result=Object.fromEntries(CSV_HEADERS.map(h=>[h,""]));
    headers.forEach((h,i)=>result[h]=values[i].trim());
    result._row=line;
    result.record_type=result.record_type.toLowerCase();
    const type=result.company_type.toLowerCase();
    result.company_type=Object.hasOwn(types,type)?types[type]:type;
    return result;
  });
}
