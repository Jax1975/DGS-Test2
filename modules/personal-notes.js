// DGS Notes & Reminders — V83.46. Private, owner-scoped RPCs.
const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const PAGE_SIZE=100,PHOTO_LIMIT=6,PHOTO_MAX=300000;
const DATE_FORMATTER=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",dateStyle:"short",timeStyle:"short",hourCycle:"h23"});
export const formatNoteDate=value=>value&&Number.isFinite(Date.parse(value))?DATE_FORMATTER.format(new Date(value)):"";
export function reminderInputValue(value){
 if(!value||!Number.isFinite(Date.parse(value)))return "";
 const parts=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(value)).map(p=>[p.type,p.value]));
 return parts.year+"-"+parts.month+"-"+parts.day+"T"+parts.hour+":"+parts.minute;
}
export function noteReminderDue(note,now){
 const when=Date.parse(note?.reminder_at),current=Date.parse(now);
 return !note?.completed_at&&Number.isFinite(when)&&Number.isFinite(current)&&when<=current;
}
export function sortOpenNotes(rows,now){
 return [...rows].sort((a,b)=>Number(noteReminderDue(b,now))-Number(noteReminderDue(a,now))||
   (a.reminder_at&&b.reminder_at?Date.parse(a.reminder_at)-Date.parse(b.reminder_at):a.reminder_at?-1:b.reminder_at?1:0)||
   String(b.created_at).localeCompare(String(a.created_at))||String(b.id).localeCompare(String(a.id)));
}
async function rpc(supabase,name,params={}){
 const {data,error}=await supabase.rpc(name,params);if(error)throw error;return data;
}
export async function readPersonalNotes(supabase,{completed=false}={}){
 const rows=[],seen=new Set();let now=null;
 for(let offset=0;;offset+=PAGE_SIZE){
   const result=await rpc(supabase,"dgs_personal_notes_list_v846",{p_completed:completed,p_offset:offset});
   if(!Array.isArray(result?.rows)||!Number.isFinite(Date.parse(result.now)))throw Error("Unexpected notes response.");
   now=result.now;
   let added=0;for(const row of result.rows)if(!seen.has(row.id)){seen.add(row.id);rows.push(row);added++;}
   if(result.rows.length<PAGE_SIZE)break;
   if(!added)throw Error("Notes changed while loading. Please reload.");
 }
 return {rows:completed?rows:sortOpenNotes(rows,now),now};
}
export async function completePersonalNote(supabase,id,revision){
 const saved=await rpc(supabase,"dgs_personal_note_complete_v846",{p_id:id,p_revision:revision});
 if(saved!==id)throw Error("Completion was not confirmed. Reload your notes before retrying.");
 return saved;
}
export function validNotePhoto(src){
 return typeof src==="string"&&src.length>=150&&src.length<=PHOTO_MAX&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(src);
}
async function compressPhoto(file){
 if(!file||file.size>25*1024*1024||(file.type&&!file.type.startsWith("image/")))throw Error("Choose an image up to 25 MB.");
 const url=URL.createObjectURL(file);
 try{
   const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error("This image could not be opened. Try JPEG or PNG."));img.src=url;});
   const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");
   if(!ctx||!img.naturalWidth||!img.naturalHeight)throw Error("This image could not be read.");
   let max=1280;
   for(let attempt=0;attempt<7;attempt++){
     const ratio=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));
     canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));
     ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
     const src=canvas.toDataURL("image/jpeg",0.74);if(validNotePhoto(src))return src;max=Math.round(max*0.72);
   }
   throw Error("This image could not be compressed to the allowed size.");
 }finally{URL.revokeObjectURL(url);}
}
const btn=(label,attrs="",style="primary")=>'<button type="button" class="btn '+style+'" '+attrs+'>'+esc(label)+'</button>';
const messageText=e=>e?.message||"Something went wrong. Please try again.";
const CSS=`
.pn{display:grid;gap:14px;color:#17251d}.pn h2,.pn h3,.pn h4{margin:0}.pn p{margin:5px 0}.pn-toolbar,.pn-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.pn-toolbar{justify-content:space-between}.pn-panel{border:1px solid #d5e1d9;border-radius:10px;padding:14px;min-width:0}.pn-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.pn-wide{grid-column:1/-1}.pn-field{display:grid;gap:6px;font-size:14px;font-weight:600;min-width:0}.pn-field input,.pn-field select,.pn-field textarea{width:100%;box-sizing:border-box;padding:10px;border:1px solid #b9c9bf;border-radius:8px;font:inherit;font-weight:400;min-width:0}.pn-field textarea{resize:vertical;min-height:120px}.pn-muted{color:#52665a;font-size:13px;line-height:1.4}.pn-note-text{white-space:pre-wrap;overflow-wrap:anywhere}.pn-row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid #d5e1d9}.pn-row:last-child{border-bottom:0}.pn-row>div:first-child{min-width:0;flex:1;overflow-wrap:anywhere}.pn-row .pn-actions{justify-content:flex-end}.pn-due{border-left:3px solid #b72d25;background:#fff4f3;padding-left:10px;padding-right:8px;border-radius:6px}.pn-badge{display:inline-block;border-radius:14px;padding:4px 9px;font-size:12px;font-weight:700;white-space:nowrap;background:#edf1ed;color:#40584c}.pn-badge.due{background:#fce8e7;color:#922727}.pn-badge.done{background:#e4f4e9;color:#17643a}.pn-message{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}.pn-message:empty{display:none}.pn-message.error{color:#922727}.pn-photo-actions{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}.pn-photo-picker{position:relative;display:inline-flex;align-items:center;justify-content:center;background:#168447;color:#fff;padding:8px 12px;border-radius:7px;font-size:13px;font-weight:700;cursor:pointer;overflow:hidden;min-height:34px;box-sizing:border-box}.pn-photo-picker input{position:absolute;inset:0;opacity:0;width:100%;height:100%;cursor:pointer}.pn-photo-picker:focus-within{outline:2px solid #176b43;outline-offset:2px}.pn-photo-picker:has(input:disabled){opacity:.55;cursor:default}.pn-photos{display:grid;grid-template-columns:repeat(auto-fill,minmax(135px,1fr));gap:10px}.pn-photo{border:1px solid #d5e1d9;padding:6px;border-radius:8px;min-width:0;margin:0}.pn-photo-preview{display:block;width:100%;border:0;background:none;padding:0;cursor:zoom-in}.pn-photo-preview img{display:block;width:100%;height:130px;object-fit:contain;background:#f5f7f5}.pn-photo figcaption{display:flex;align-items:center;justify-content:space-between;gap:4px;flex-wrap:wrap;font-size:12px;margin-top:6px}.pn-photo .btn{padding:6px 9px;font-size:12px}.pn-dialog{max-width:92vw;max-height:90vh;border:1px solid #74897c;border-radius:10px;padding:12px;background:#fff;color:#17251d}.pn-dialog img{display:block;max-width:85vw;max-height:73vh;object-fit:contain;margin:10px auto}.pn-dialog::backdrop{background:#0009}.pn-footer{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:14px}.pn [hidden]{display:none!important}.pn .btn:disabled{opacity:.6;cursor:not-allowed}@media(max-width:650px){.pn-grid{grid-template-columns:1fr}.pn-row{flex-direction:column;align-items:flex-start}.pn-row .pn-actions{justify-content:flex-start}.pn-panel{padding:11px}}`;
const badge=(row,now)=>row.completed_at?'<span class="pn-badge done">Completed</span>':noteReminderDue(row,now)?'<span class="pn-badge due">Reminder due</span>':'<span class="pn-badge">Outstanding</span>';
const siteLabel=row=>[row.site_name||"General / no site",row.site_details].filter(Boolean).join(" · ");
const reminderLabel=row=>row.reminder_at?"Reminder: "+formatNoteDate(row.reminder_at)+" UK":"No reminder set";

export function mountPersonalNotes(root,{supabase,initialId=null,initialNew=false,onBack}={}){
 if(typeof root==="string")root=document.querySelector(root);
 let destroyed=false,busy=false,dirty=false,seq=0,completed=false,query="",rows=[],serverNow=null;
 const guard=()=>!busy&&(!dirty||confirm("Leave this note without saving? Unsaved changes will be lost."));
 function frame(html){if(destroyed)return;root.innerHTML='<style>'+CSS+'</style><div class="pn"><p class="pn-message" data-note-message role="status" aria-live="polite"></p>'+html+'</div>';dirty=false;}
 const message=(text,error=false)=>{if(destroyed)return;const el=root.querySelector("[data-note-message]");if(el){el.textContent=text;el.classList.toggle("error",error);}};
 function click(selector,fn){root.querySelector(selector)?.addEventListener("click",fn);}
 function lock(host,on){busy=on;host.querySelectorAll("button,input,select,textarea").forEach(el=>{if(on){el.dataset.pnDisabled=el.disabled?"1":"0";el.disabled=true;}else{el.disabled=el.dataset.pnDisabled==="1";delete el.dataset.pnDisabled;}});}
 function showPhoto(src){
   if(!validNotePhoto(src)||destroyed)return;
   const dlg=document.createElement("dialog");dlg.className="pn-dialog";
   dlg.innerHTML='<div class="pn-toolbar"><b>Note photograph</b>'+btn("Close","data-close-photo","secondary")+'</div><img src="'+esc(src)+'" alt="Note photograph">';
   root.querySelector(".pn")?.append(dlg);dlg.querySelector("[data-close-photo]").onclick=()=>dlg.close();dlg.addEventListener("close",()=>dlg.remove(),{once:true});dlg.showModal();
 }
 function photoGallery(host,photos,editable,onRemove){
   host.innerHTML=photos.map((src,i)=>validNotePhoto(src)?'<figure class="pn-photo"><button type="button" class="pn-photo-preview" data-photo-index="'+i+'" aria-label="Enlarge photo '+(i+1)+'"><img src="'+esc(src)+'" alt="Photo '+(i+1)+'"></button><figcaption>Photo '+(i+1)+(editable?btn("Remove",'data-remove-photo="'+i+'"',"danger"):"")+'</figcaption></figure>':"").join("");
   host.querySelectorAll("[data-photo-index]").forEach(b=>b.onclick=()=>{if(!busy)showPhoto(photos[Number(b.dataset.photoIndex)]);});
   host.querySelectorAll("[data-remove-photo]").forEach(b=>b.onclick=()=>{if(!busy)onRemove(Number(b.dataset.removePhoto));});
 }
 async function showList(notice=""){
   if(destroyed)return;const token=++seq;rows=[];serverNow=null;
   frame('<div class="pn-toolbar"><div><h2>Notes &amp; Reminders</h2><p class="pn-muted">Your own notes and reminders. Open notes appear in My To Do List until you complete them.</p></div><div class="pn-actions">'+btn("← DGS App Dashboard","data-notes-back","secondary")+btn("+ New note / reminder","data-new-note")+'</div></div><div class="pn-panel"><div class="pn-toolbar"><div class="pn-actions">'+btn("Open notes",'data-notes-open aria-pressed="'+(!completed)+'"',completed?"secondary":"primary")+btn("Completed notes",'data-notes-completed aria-pressed="'+completed+'"',completed?"primary":"secondary")+'</div><label class="pn-field">Search<input type="search" data-note-search value="'+esc(query)+'" placeholder="Title, site or note"></label></div><div data-note-list>Loading your notes…</div></div>');
   click("[data-notes-back]",()=>{if(guard())onBack?.();});
   click("[data-new-note]",()=>{if(guard())openEditor(null);});
   click("[data-notes-open]",()=>{if(guard()){completed=false;showList();}});
   click("[data-notes-completed]",()=>{if(guard()){completed=true;showList();}});
   const list=root.querySelector("[data-note-list]"),search=root.querySelector("[data-note-search]");
   function draw(){
     const needle=query.trim().toLowerCase();
     const matches=rows.filter(r=>[r.title,r.site_name,r.site_details,r.preview].some(v=>String(v??"").toLowerCase().includes(needle)));
     list.innerHTML=matches.length?matches.map(r=>'<article class="pn-row '+(noteReminderDue(r,serverNow)?"pn-due":"")+'"><div><b>'+esc(r.title)+'</b><div class="pn-muted">'+esc(siteLabel(r))+'</div>'+(r.preview?'<p class="pn-note-text">'+esc(r.preview)+'</p>':'')+'<div class="pn-muted">'+esc(reminderLabel(r))+(r.photo_count?' · '+esc(r.photo_count)+' photo(s)':'')+(r.completed_at?' · Completed '+esc(formatNoteDate(r.completed_at))+' UK':'')+'</div></div><div class="pn-actions">'+badge(r,serverNow)+btn(r.completed_at?"View note":"Open note",'data-view-note="'+esc(r.id)+'"',"secondary")+(r.completed_at?"":btn("Mark as complete",'data-complete-note="'+esc(r.id)+'"',"primary"))+'</div></article>').join(""):'<p class="pn-muted">'+(query?"No matching notes.":completed?"No completed notes.":"No open notes. Add a note or reminder.")+'</p>';
     list.querySelectorAll("[data-view-note]").forEach(b=>b.onclick=()=>{if(guard())openEditor(b.dataset.viewNote);});
     list.querySelectorAll("[data-complete-note]").forEach(b=>b.onclick=()=>{const row=rows.find(r=>r.id===b.dataset.completeNote);if(row&&guard())complete(row);});
   }
   search.oninput=()=>{query=search.value;draw();};
   try{const result=await readPersonalNotes(supabase,{completed});if(destroyed||seq!==token)return;rows=result.rows;serverNow=result.now;draw();message(notice);}
   catch(e){if(!destroyed&&seq===token){list.innerHTML='<p class="pn-muted">Notes could not load.</p>'+btn("Retry","data-retry-notes","secondary");click("[data-retry-notes]",()=>showList());message((notice?notice+" ":"")+messageText(e),true);}}
 }
 async function complete(row){
   if(destroyed||busy||!guard()||!confirm('Mark "'+row.title+'" as complete? It will be removed from your To Do list.'))return;
   lock(root,true);message("Completing note…");
   try{
     await completePersonalNote(supabase,row.id,row.revision);if(destroyed)return;
     dirty=false;lock(root,false);completed=false;await showList("Note completed.");
   }catch(e){if(!destroyed){lock(root,false);message(messageText(e),true);}}
 }
 async function openEditor(id){
   const token=++seq;
   frame('<div class="pn-toolbar"><h2>'+ (id?"Open note":"New note / reminder")+'</h2>'+btn("Back to notes","data-return","secondary")+'</div><p>Loading…</p>');click("[data-return]",()=>{if(guard())showList();});
   let note,sites;
   try{
     note=id?await rpc(supabase,"dgs_personal_note_read_v846",{p_id:id}):{id:crypto.randomUUID(),revision:null,title:"",site_id:null,site_name:"",site_details:"",note_text:"",photos:[],reminder_at:null};
     if(destroyed||seq!==token)return;
     if(!note||!note.id||!Array.isArray(note.photos))throw Error("Unexpected note response.");
     if(!note.completed_at){sites=await rpc(supabase,"dgs_personal_note_sites_v846");if(!Array.isArray(sites))throw Error("Site list could not load.");}
   }catch(e){if(!destroyed&&seq===token)message(messageText(e),true);return;}
   if(destroyed||seq!==token)return;
   const photos=[...note.photos];
   if(note.completed_at){
     frame('<div class="pn-toolbar"><h2>'+esc(note.title)+'</h2>'+btn("Back to notes","data-return","secondary")+'</div><div class="pn-panel"><span class="pn-badge done">Completed</span><p class="pn-muted">Completed '+esc(formatNoteDate(note.completed_at))+' UK</p><p><b>Site / project:</b> '+esc(siteLabel(note))+'</p><p><b>Reminder:</b> '+esc(note.reminder_at?formatNoteDate(note.reminder_at)+" UK":"None")+'</p><h3>Note</h3><p class="pn-note-text">'+esc(note.note_text||"No additional note text.")+'</p>'+(photos.length?'<h3>Photographs</h3><div class="pn-photos" data-photo-gallery></div>':'')+'</div>');
     click("[data-return]",()=>showList());const gallery=root.querySelector("[data-photo-gallery]");if(gallery)photoGallery(gallery,photos,false);return;
   }
   const options='<option value="">General / no site</option>'+(note.site_id&&!sites.some(s=>s.id===note.site_id)?'<option value="'+esc(note.site_id)+'" selected>'+esc(note.site_name||"Previous site")+' (archived)</option>':"")+sites.map(s=>'<option value="'+esc(s.id)+'" '+(s.id===note.site_id?"selected":"")+'>'+esc(s.site_name)+'</option>').join("");
   frame('<form data-note-editor class="pn-panel"><div class="pn-toolbar"><h2>'+ (id?"Edit note / reminder":"New note / reminder")+'</h2>'+btn("Cancel","data-return","secondary")+'</div><div class="pn-grid" style="margin-top:14px"><label class="pn-field pn-wide">Title <input name="title" maxlength="150" required value="'+esc(note.title)+'" placeholder="e.g. Call plant hire company"></label><label class="pn-field">Site / project (optional)<select name="site_id">'+options+'</select></label><label class="pn-field">Reminder date and time (UK, optional)<input type="datetime-local" name="reminder" step="60" value="'+esc(reminderInputValue(note.reminder_at))+'"></label><label class="pn-field pn-wide">Additional site / location details (optional)<input name="site_details" maxlength="500" value="'+esc(note.site_details)+'" placeholder="e.g. Unit 2, site entrance"></label><label class="pn-field pn-wide">Note<textarea name="note_text" maxlength="8000" rows="6" placeholder="Enter your notes…">'+esc(note.note_text)+'</textarea></label></div><p class="pn-muted">A date/time is optional. All open notes show on your To Do list; a reminder also appears in Notifications once due.</p><h3 style="margin-top:14px">Photographs (optional)</h3><div class="pn-photo-actions"><label class="pn-photo-picker">Take photo<input type="file" accept="image/*" capture="environment" data-note-photo aria-label="Take photo"></label><label class="pn-photo-picker">Choose photos<input type="file" accept="image/*" multiple data-note-photo aria-label="Choose photos"></label></div><p class="pn-muted" data-photo-status role="status"></p><div class="pn-photos" data-photo-gallery></div><footer class="pn-footer">'+btn("Cancel","data-cancel-note","secondary")+(id?btn("Mark as complete","data-complete-editor","primary"):"")+'<button class="btn primary" type="submit">Save note / reminder</button></footer></form>');
   const form=root.querySelector("[data-note-editor]"),f=form.elements,gallery=form.querySelector("[data-photo-gallery]"),inputs=[...form.querySelectorAll("[data-note-photo]")],photoStatus=form.querySelector("[data-photo-status]");
   const close=()=>{if(guard())showList();};click("[data-return]",close);click("[data-cancel-note]",close);
   const updatePhotos=(extra="")=>{
     photoGallery(gallery,photos,true,i=>{photos.splice(i,1);dirty=true;updatePhotos();});
     photoStatus.textContent=photos.length+" of "+PHOTO_LIMIT+" photos"+(extra?" · "+extra:"");
     inputs.forEach(i=>i.disabled=busy||photos.length>=PHOTO_LIMIT);
   };
   updatePhotos();
   form.addEventListener("input",ev=>{if(ev.target.type!=="file")dirty=true;});
   form.addEventListener("change",ev=>{if(ev.target.type!=="file")dirty=true;});
   inputs.forEach(input=>input.addEventListener("change",async()=>{
     const files=[...input.files];input.value="";if(!files.length||busy||destroyed)return;
     lock(root,true);photoStatus.textContent="Preparing photographs…";const errors=[],available=PHOTO_LIMIT-photos.length;
     try{
       for(const file of files.slice(0,available)){
         try{const src=await compressPhoto(file);if(destroyed||!form.isConnected)return;if(!photos.includes(src)){photos.push(src);dirty=true;}}
         catch(e){errors.push(messageText(e));}
       }
       if(files.length>available)errors.push("Maximum "+PHOTO_LIMIT+" photos per note.");
     }finally{if(!destroyed&&form.isConnected){lock(root,false);updatePhotos([...new Set(errors)].join(" "));}}
   }));
   click("[data-complete-editor]",()=>{
     if(dirty){message("Save your changes before marking this note complete.",true);return;}complete(note);
   });
   form.onsubmit=async ev=>{
     ev.preventDefault();if(busy||destroyed)return;
     const title=f.namedItem("title").value.trim(),site=f.namedItem("site_id").value,details=f.namedItem("site_details").value.trim(),noteText=f.namedItem("note_text").value,reminder=f.namedItem("reminder").value;
     if(!title){message("Enter a title.",true);f.namedItem("title").focus();return;}
     if(title.length>150||details.length>500||noteText.length>8000||photos.length>PHOTO_LIMIT||photos.some(p=>!validNotePhoto(p))){message("Check the note text and photograph limits.",true);return;}
     lock(root,true);message("Saving note…");
     try{
       const saved=await rpc(supabase,"dgs_personal_note_save_v846",{p_id:note.id,p_revision:note.revision,p_title:title,p_site_id:site||null,p_site_details:details,p_note_text:noteText,p_photos:photos,p_reminder_local:reminder||null});
       if(saved!==note.id)throw Error("Save not confirmed. Reload your notes before retrying.");
       if(destroyed)return;dirty=false;lock(root,false);completed=false;await showList("Note saved.");
     }catch(e){if(!destroyed){lock(root,false);updatePhotos();message(messageText(e),true);}}
   };
 }
 if(initialId)openEditor(initialId);else if(initialNew)openEditor(null);else showList();
 return {destroy(){destroyed=true;seq++;root.innerHTML="";},isSubmitting(){return busy;},hasUnsavedChanges(){return dirty;}};
}
