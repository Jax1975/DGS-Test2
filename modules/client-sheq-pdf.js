/** Shared PDF composition for the Client SHEQ pack. No network or privileged data access. */
export const A4=[595.28,841.89];
const M=42, TOP=748, BOTTOM=48, MAX_PAGES=2500;
const string=v=>v==null||v===""?"Not recorded":String(v);
export const ukDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||"")?v.split("-").reverse().join("/"):string(v);
export function ukStamp(v){
  if(!v)return "Not recorded";
  const d=new Date(v);
  return Number.isNaN(d.valueOf())?String(v):new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",dateStyle:"medium",timeStyle:"short"}).format(d)+" UK";
}
export function createPdfWriter(doc,{font,bold,rgb}){
  const green=rgb(.075,.29,.18),ink=rgb(.10,.16,.13),muted=rgb(.31,.39,.35),red=rgb(.59,.12,.12),rule=rgb(.78,.85,.81);
  const generated=[];
  let page,y=0,section="",recordContext="",writingCover=false;
  const charCache=new Map();
  function safe(value){
    return Array.from(String(value??"").replace(/\r\n?/g,"\n").replace(/\t/g,"  ")).map(c=>{
      if(c==="\n")return c;
      if(charCache.has(c))return charCache.get(c);
      let out=c;
      try {font.encodeText(c);bold.encodeText(c);}
      catch {out="[U+"+c.codePointAt(0).toString(16).toUpperCase()+"]";}
      charCache.set(c,out);
      return out;
    }).join("");
  }
  function wrap(value,size,f,width=A4[0]-2*M){
    const lines=[];
    for(const para of safe(value).split("\n")){
      if(!para.trim()){lines.push("");continue;}
      let line="";
      const flush=()=>{if(line){lines.push(line);line="";}};
      for(const word of para.trim().split(/\s+/)){
        const combined=line?line+" "+word:word;
        if(f.widthOfTextAtSize(combined,size)<=width){line=combined;continue;}
        flush();
        if(f.widthOfTextAtSize(word,size)<=width){line=word;continue;}
        for(const ch of word){
          if(line&&f.widthOfTextAtSize(line+ch,size)>width)flush();
          line+=ch;
        }
      }
      flush();
    }
    return lines.length?lines:[""];
  }
  function newPage(continued=false){
    if(doc.getPageCount()>=MAX_PAGES)throw Error("Report is too large for one PDF. Choose a shorter date range.");
    page=doc.addPage(A4);generated.push(page);
    page.drawRectangle({x:0,y:A4[1]-12,width:A4[0],height:12,color:green});
    page.drawText("DYNAMIC GROUND SOLUTIONS",{x:M,y:A4[1]-43,size:10,font:bold,color:green});
    page.drawText("CLIENT SHEQ REPORT",{x:M,y:A4[1]-60,size:9,font,color:muted});
    page.drawLine({start:{x:M,y:A4[1]-69},end:{x:A4[0]-M,y:A4[1]-69},thickness:1,color:rule});
    y=TOP;
    // A short running heading on continuation pages identifies the report section.
    if(continued&&section){
      page.drawText(safe(section+" - continued"),{x:M,y,size:12,font:bold,color:green});y-=20;
      for(const line of wrap(recordContext,9,font).slice(0,4)){if(line)page.drawText(line,{x:M,y,size:9,font,color:muted});y-=13;}
      y-=5;
    }
  }
  function ensure(height){if(!page||y-height<BOTTOM){if(writingCover)throw Error("Report cover content is too long; shorten the selection.");newPage(true);}}
  function text(value,{size=10,bold:heavy=false,color=ink,indent=0,gap=5}={}){
    const f=heavy?bold:font,step=size*1.36;
    const lines=wrap(value,size,f,A4[0]-2*M-indent);
    for(const line of lines){ensure(step);if(line)page.drawText(line,{x:M+indent,y,size,font:f,color});y-=step;}
    y-=gap;
  }
  function heading(value,following=30){ensure(22+following);text(value,{size:13,bold:true,color:green,gap:7});}
  function field(label,value){text(label+": "+string(value),{gap:3});}
  function start(label,title,context=""){
    section=label;recordContext=[title,context].filter(Boolean).join(" | ");newPage();
    text(label,{size:13,bold:true,color:green});
    text(title,{size:19,bold:true,color:ink,gap:11});
  }
  function item(question,answer,comment){
    ensure(54);text(question,{bold:true,gap:3});
    text("Response: "+string(answer),{bold:true,gap:3,color:/do not use|stop work/i.test(String(answer))?red:ink});
    if(comment!==undefined&&comment!=="")text("Comment: "+string(comment),{gap:7});else y-=5;
  }
  async function image(source,caption,{signature=false,format}={}){
    if(!source)return;
    let img;
    try{
      if(typeof source==="string"){
        if(/^data:image\/jpeg;base64,/.test(source))img=await doc.embedJpg(source);
        else if(/^data:image\/png;base64,/.test(source))img=await doc.embedPng(source);
        else throw Error("Unsupported embedded image format");
      }else{
        img=format==="jpg"?await doc.embedJpg(source):await doc.embedPng(source);
      }
    }catch(e){throw Error("Could not include image ("+caption+"). "+String(e.message||e));}
    const maxWidth=signature?250:A4[0]-2*M,maxHeight=signature?75:350;
    const ratio=Math.min(maxWidth/img.width,maxHeight/img.height,signature?1:Infinity);
    const w=img.width*ratio,h=img.height*ratio;
    const captionLines=wrap(caption,9,font).length,captionHeight=captionLines*13+8;
    ensure(h+Math.min(captionHeight,80)+12);
    page.drawImage(img,{x:M,y:y-h,width:w,height:h});y-=h+12;
    text(caption,{size:9,color:muted,gap:10});
  }
  function reserveCover(){section="";newPage();return page;}
  function writeCover(cover,{site,from,to,generatedAt,generatedBy,entries,notes}){
    page=cover;section="";writingCover=true;y=TOP;
    text("Client SHEQ Report",{size:26,bold:true,color:green,gap:15});
    text(site.site_name,{size:18,bold:true,gap:10});
    field("Reporting period",ukDate(from)+" to "+ukDate(to));
    field("Generated",ukStamp(generatedAt));
    if(generatedBy)field("Prepared by",generatedBy);
    y-=16;heading("Report contents");
    for(const row of entries){
      ensure(58);
      text(row.label,{size:12,bold:true,color:green,gap:4});
      text(row.count===0?"0 matching accessible records":row.count+" record"+(row.count===1?"":"s")+"  |  Pages "+row.start+(row.end===row.start?"":"-"+row.end),{gap:9});
    }
    y-=5;heading("Scope");
    text("Includes selected saved records accessible to the preparing account, not a declaration that every required inspection was completed. Statuses and corrective actions reflect the data at generation. Review before external issue.",{gap:9});
    for(const n of notes||[])text(n,{size:9,gap:6,color:muted});
    writingCover=false;
  }
  function addFooters(){
    const all=doc.getPages(),indices=new Map(all.map((p,i)=>[p.ref.toString(),i+1]));
    for(const p of generated){
      p.drawLine({start:{x:M,y:36},end:{x:A4[0]-M,y:36},thickness:.6,color:rule});
      p.drawText("DGS | Client SHEQ Report",{x:M,y:23,size:8,font,color:muted});
      const label="Page "+indices.get(p.ref.toString())+" of "+all.length;
      p.drawText(label,{x:A4[0]-M-font.widthOfTextAtSize(label,8),y:23,size:8,font,color:muted});
    }
  }
  return {start,text,heading,field,item,image,reserveCover,writeCover,addFooters,green,red};
}
const a=v=>Array.isArray(v)?v:[];
const o=v=>v&&typeof v==="object"&&!Array.isArray(v)?v:{};
const photoList=v=>Array.isArray(v)?v.filter(Boolean):v?[v]:[];
const yn=v=>v===true?"Yes":v===false?"No":string(v);
export async function writePuwer(w,r,{site,universalChecks,plantChecks}){
  const d=o(r.inspection_data),det=o(d.details),plant=det.plantType||"Plant";
  const label=k=>k==="specific"?(plantChecks[plant]||"Plant-specific check"):(/^u\d+$/.test(k)?(universalChecks[Number(k.slice(1))]||"Check "+(Number(k.slice(1))+1)):k);
  w.start("PUWER Plant Checks",[plant,det.make,det.fleetNumber].filter(Boolean).join(" - "),ukDate(r.inspection_date||d.date));
  w.field("Site",det.site||site.site_name);w.field("Inspection date",ukDate(r.inspection_date||d.date));w.field("Time",d.time);
  w.field("Operator",det.operator);w.field("Engine hours / Odometer",det.hours);
  if(det.serialNumber)w.field("Serial number",det.serialNumber);
  if(det.hirer)w.field("Hirer",det.hirer);
  w.text("Outcome: "+string(d.status),{bold:true,color:/do not use/i.test(String(d.status))?w.red:w.green,gap:10});
  w.heading("Inspection checklist");
  const checks=Object.entries(o(d.checks));
  if(!checks.length)w.text("No checklist responses recorded.");
  for(const [k,v] of checks)w.item(label(k),v,o(d.comments)[k]||"");
  w.heading("Defects / corrective actions");
  for(const def of a(d.defects))w.text("Ref "+string(def.reference)+": "+string(def.observation)+(def.action?" - "+def.action:""));
  if(!a(d.defects).length)w.text("No additional defect actions recorded.");
  const photos=[];
  for(const [k,imgs] of Object.entries(o(d.photos)))for(const src of photoList(imgs))photos.push({src,label:label(k)});
  for(const def of a(d.defects))for(const src of photoList(def.photos))photos.push({src,label:def.observation||"Defect "+string(def.reference)});
  if(photos.length){w.heading("Defect photographs",400);for(const p of new Map(photos.map(p=>[p.src,p])).values())await w.image(p.src,p.label);}
  w.heading("Supervisor sign-off");
  w.field("Supervisor / authorised person",det.signoffSupervisor||d.supervisorSignoffName);
  w.field("Date / time",ukStamp(det.supervisorDateTime||d.supervisorSignedAt||d.supervisor_signed_at));
  if(d.supervisorSignoffStatus)w.field("Sign-off status",d.supervisorSignoffStatus);
}
function writeAction(w,act){
  w.field("Assigned to",[act.assigned_name,act.assigned_role].filter(Boolean).join(" - "));
  w.field("Action",act.action_text);
  if(act.due_date)w.field("Due date",ukDate(act.due_date));
  w.field("Action status",act.status==="completed"?"Completed":act.status==="outstanding"?"Outstanding":act.status);
  if(act.status==="completed"){w.field("Completed by",act.completed_name);w.field("Completed at",ukStamp(act.completed_at));w.field("Completion note",act.completion_note);}
}
export async function writeWeekly(w,r,{weeklyChecks}){
  w.start("Supervisor Site Inspection","Supervisor's Weekly Safety Check",r.site_name+" | "+ukDate(r.inspection_date));
  w.field("Site / project",r.site_name);w.field("Checklist revision",r.checklist_revision);
  w.field("Inspector",[r.inspector_name,r.inspector_role].filter(Boolean).join(" - "));
  w.field("Inspection date",ukDate(r.inspection_date));w.field("Due Friday",ukDate(r.due_date));w.field("Submitted",ukStamp(r.submitted_at));
  w.heading("Inspection checklist");
  const answers=a(r.answers);
  if(!answers.length)w.text("No checklist responses recorded.");
  for(const q of answers)w.item("Item "+q.item+" - "+(q.question||weeklyChecks[q.item-1]||""),q.answer,q.comment||"");
  w.heading("Comments / new risks identified");w.text(r.comments||"None recorded");
  w.heading("Additional comments");w.text(r.additional_comments||"None recorded");
  const failed=answers.filter(q=>q.answer==="No"),actions=a(r.actions);
  if(failed.length||actions.length){
    w.heading("Corrective action summary");
    for(const q of failed){
      w.text("Item "+q.item+" - "+(q.question||weeklyChecks[q.item-1]||""),{bold:true,gap:4});
      if(q.comment)w.field("Observation",q.comment);
      const linked=actions.filter(x=>x.item===q.item);
      if(linked.length)linked.forEach(x=>writeAction(w,x));else w.text("No follow-up assigned");
    }
    for(const act of actions.filter(x=>!failed.some(q=>q.item===x.item))){w.text("Item "+act.item+" - "+(act.question||"Corrective action"),{bold:true});writeAction(w,act);}
  }
  if(answers.some(q=>photoList(q.photos).length)||photoList(r.photos).length){
    w.heading("Inspection photographs",400);
    for(const q of answers){let i=0;for(const src of photoList(q.photos))await w.image(src,"Item "+q.item+" - "+(q.question||weeklyChecks[q.item-1]||"")+" - photo "+(++i));}
    let i=0;for(const src of photoList(r.photos))await w.image(src,"Additional inspection photograph "+(++i));
  }
  w.heading("Signed",115);
  if(r.signature)await w.image(r.signature,"Inspector signature",{signature:true});else w.text("Signature not available in the saved record.");
  w.field("Signed by",r.inspector_name);w.field("Submitted",ukStamp(r.submitted_at));
}
export async function writeExcavation(w,r,{excavationChecks,remedialItems}){
  const e=o(r.setup_snapshot),answers=o(r.answers);
  const closed=r.status==="site_closed";
  w.start("Excavation Inspection",e.reference||"Excavation inspection",ukDate(r.inspection_date));
  w.field("Date",ukDate(r.inspection_date)+(r.inspection_time?" - "+String(r.inspection_time).slice(0,5)+" UK":""));
  w.field("Entry",closed?"Site closed - no inspection recorded":r.entry_type==="additional"?"Additional inspection":"Inspection recorded");
  w.field("Reason",r.reason);w.field("Recorded by",[r.inspector_name,r.inspector_role].filter(Boolean).join(" - "));w.field("Submitted",ukStamp(r.submitted_at));
  w.heading("Excavation details");
  for(const [k,v] of [["Site / project",e.site_name],["Excavation reference",e.reference],["Location",e.location],["Adjacent property / structure / road / water",[e.adjacent,e.adjacent_notes].filter(Boolean).join(": ")],["Description of works",e.works],["Temporary Works Design",[e.tw_required,e.tw_ref].filter(Boolean).join(": ")],["Report carried out for (name and address)",e.report_for],["Manager",e.manager_name],["Supervisor",e.supervisor_name]])w.field(k,v);
  if(closed){w.text("Site closed entry - no inspection recorded.",{bold:true});return;}
  const remedial=remedialItems(answers);
  if(remedial.length)w.text("STOP WORK / REVIEW - remedial action required by the current checklist rules.",{bold:true,color:w.red});
  w.heading("Inspection checklist - Rev 2");
  for(const [n,q] of excavationChecks.filter(([n])=>n<13))w.item(n+". "+q,answers[n]?.answer,answers[n]?.comment||"");
  w.heading("Remedial actions and follow-up");
  for(const x of remedial)w.text("Question "+x.number+" - "+x.label+(x.comment?": "+x.comment:""),{bold:true,color:w.red});
  for(const [n,q] of excavationChecks.filter(([n])=>n>=13))w.item(n+". "+q,answers[n]?.answer,answers[n]?.comment||"");
  w.field("Remedial action / hazard",r.remedial_actions);w.field("Action taken at inspection",r.actions_taken);w.field("Further action required",r.further_actions);
  if(r.follow_up_action){w.heading("Assigned corrective action");writeAction(w,r.follow_up_action);}
  else if(answers[13]?.assigned_name){w.heading("Corrective action assignment at submission");w.field("Assigned to",[answers[13].assigned_name,answers[13].assigned_role].filter(Boolean).join(" - "));w.field("Action",answers[13].comment);}
  w.heading("Inspector signature",115);if(r.signature)await w.image(r.signature,"Inspector signature",{signature:true});else w.text("Signature not available in the saved record.");
  if(Object.values(answers).some(v=>photoList(v?.photos).length)){
    w.heading("Inspection photographs",400);
    for(const [n,q] of excavationChecks){let i=0;for(const src of photoList(answers[n]?.photos))await w.image(src,"Question "+n+" - "+q+" - photo "+(++i));}
  }
}
export async function writeToolbox(w,session,talk,attendees,signatureBytes){
  const oneOff=String(talk.reference||"").startsWith("ONE-OFF-");
  w.start("Completed Toolbox Talks",(oneOff?"One-off TBT":talk.reference||"TBT")+" - "+(talk.title||"Toolbox Talk"),ukDate(session.delivered_on));
  if(!oneOff)w.field("Revision",talk.revision);
  w.field("Site / project",session.site_name);w.field("Delivered on",ukDate(session.delivered_on));
  w.field("Deliverer",session.deliverer_name);w.field("Signed off",ukStamp(session.deliverer_signed_at||session.submitted_at));
  w.heading("Attendance register");
  if(!attendees.length)w.text("No attendees recorded.");
  for(let i=0;i<attendees.length;i++){
    const at=attendees[i];w.text((i+1)+". "+string(at.attendee_name),{bold:true});w.field("Company",at.company);
    if(at.signature_path)await w.image(await signatureBytes(at.signature_path),"Attendee signature",{signature:true,format:"png"});
    else w.text("Signature not recorded.");
  }
  w.heading("Deliverer signature",115);if(session.deliverer_signature_path)await w.image(await signatureBytes(session.deliverer_signature_path),"Deliverer signature",{signature:true,format:"png"});
  else w.text("Signature not recorded.");
}
