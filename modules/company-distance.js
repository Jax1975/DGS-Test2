// UK postcode-based distance, in straight-line miles (not road routing).
export function formatUkPostcode(value){
  const compact=String(value??"").toUpperCase().replace(/\s+/g,"");
  if(!/^(?:GIR0AA|[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2})$/.test(compact))return "";
  return compact.slice(0,-3)+" "+compact.slice(-3);
}
export function companyLocations(company){
  return [{...company,location_name:"Main address",location_kind:"main"},...(Array.isArray(company.depots)?company.depots:[]).filter(d=>d&&typeof d==="object").map(d=>({...d,location_name:d.depot_name||"Depot",location_kind:"depot"}))];
}
export function validPoint(p){
  return !!p&&typeof p.latitude==="number"&&typeof p.longitude==="number"&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&Math.abs(p.latitude)<=90&&Math.abs(p.longitude)<=180;
}
export function milesBetween(a,b){
  if(!validPoint(a)||!validPoint(b))return null;
  const rad=x=>x*Math.PI/180;
  const h=Math.sin(rad(b.latitude-a.latitude)/2)**2+Math.cos(rad(a.latitude))*Math.cos(rad(b.latitude))*Math.sin(rad(b.longitude-a.longitude)/2)**2;
  return 3958.76*2*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));
}
export function nearestCompanyLocation(company,origin,cache){
  let best=null;
  for(const location of companyLocations(company)){
    const pc=formatUkPostcode(location.postcode);
    if(!pc)continue;
    const miles=milesBetween(origin,cache.get(pc));
    if(miles!==null&&(!best||miles<best.miles))best={location,miles,postcode:pc};
  }
  return best;
}
export async function lookupPostcodes(values,cache=new Map(),fetcher=globalThis.fetch){
  const requested=[...new Set(values.map(formatUkPostcode).filter(Boolean))].filter(pc=>!cache.has(pc));
  for(let i=0;i<requested.length;i+=100){
    const postcodes=requested.slice(i,i+100),controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),15000);
    try{
      const res=await fetcher("https://api.postcodes.io/postcodes",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({postcodes}),signal:controller.signal
      });
      if(!res.ok)throw Error("Postcode service returned HTTP "+res.status+".");
      const body=await res.json();
      if(body.status!==200||!Array.isArray(body.result))throw Error("Unexpected postcode service response.");
      const returned=new Map(body.result.map(entry=>[formatUkPostcode(entry?.query),entry?.result]));
      for(const pc of postcodes){
        if(!returned.has(pc))throw Error("Incomplete postcode service response.");
        const result=returned.get(pc);
        cache.set(pc,validPoint(result)?{latitude:result.latitude,longitude:result.longitude}:null);
      }
    }finally{clearTimeout(timer);}
  }
  return cache;
}
