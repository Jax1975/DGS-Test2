// DGS V83.54 — purely presentational enhancements for small screens.
// Existing DOM nodes, form values and event listeners stay in place.
const TABLES=[
 ".users-table",".deleted-users-table",".pr-table",".sr-table",".hc-table",
 ".pd-table",".wsi-history-table",".ei-table",".ped-table",".wsi-report table"
].map(s=>s.startsWith(".wsi-report")?s:"table"+s).join(",");
const PRINT_ROOTS="#wsi-print-root,#pd-print,.pd-report";
const CONTROL="input:not([type=hidden]),button,select,textarea,a[href]";
const WIDE=/^(?:site|current site|site \/ project|company|name|email|main address|nearest address|address|plant \/ asset|plant|make \/ model|check|comment|observation|defect|photographs?|document|action|report|outcome|status \/ completion|item \/ observation|description|location|inspector|operator|pause automated tasks)/i;
const clean=v=>String(v??"").replace(/\s+/g," ").trim();

export function bindResponsiveMenu(root){
 const sidebar=root.querySelector(".sidebar"),toggle=root.querySelector("#dgs-module-toggle"),nav=root.querySelector("#dgs-sidebar-modules");
 if(!sidebar||!toggle||!nav)return;
 const setOpen=open=>{sidebar.classList.toggle("dgs-menu-open",open);toggle.setAttribute("aria-expanded",String(open));};
 setOpen(false);
 toggle.addEventListener("click",()=>setOpen(toggle.getAttribute("aria-expanded")!=="true"));
 sidebar.addEventListener("keydown",event=>{
   if(event.key==="Escape"&&toggle.getAttribute("aria-expanded")==="true"){
    setOpen(false);toggle.focus();event.preventDefault();
   }
 });
}

// Turn only known simple, flat list/detail tables into labelled cards at the
// CSS breakpoint. Complex or unexpected table structures retain native tables.
export function decorateResponsiveTable(table){
 if(!table?.matches(TABLES)||table.closest(PRINT_ROOTS))return false;
 const head=table.tHead;
 const rows=head?[...head.rows]:[];
 if(rows.length!==1||!rows[0].cells.length||[...rows[0].cells].some(c=>c.colSpan!==1||c.rowSpan!==1)){
   table.classList.remove("dgs-mobile-table","dgs-table-with-controls");
   return false;
 }
 const headers=[...rows[0].cells],bodyRows=[...table.tBodies].flatMap(b=>[...b.rows]);
 if(bodyRows.some(row=>row.cells.length===1?row.cells[0].rowSpan!==1:row.cells.length!==headers.length||[...row.cells].some(c=>c.colSpan!==1||c.rowSpan!==1))){
   table.classList.remove("dgs-mobile-table","dgs-table-with-controls");
   return false;
 }
 const headerInfo=headers.map(th=>({label:clean(th.textContent),hasControl:Boolean(th.querySelector(CONTROL))}));
 table.classList.add("dgs-mobile-table");
 table.classList.toggle("dgs-table-with-controls",headerInfo.some(h=>h.hasControl));
 // Explicit equivalent roles preserve semantics in browsers which remove
 // native table accessibility information when display changes to grid/block.
 table.setAttribute("role","table");head.setAttribute("role","rowgroup");
 rows[0].setAttribute("role","row");
 headers.forEach((th,i)=>{
   th.setAttribute("role","columnheader");th.setAttribute("scope","col");
   th.classList.toggle("dgs-header-control",headerInfo[i].hasControl);
 });
 [...table.tBodies].forEach(b=>b.setAttribute("role","rowgroup"));
 for(const row of bodyRows){
   row.setAttribute("role","row");
   const cells=[...row.cells],empty=cells.length===1&&headers.length>1;
   cells.forEach((cell,i)=>{
     const info=headerInfo[i]||{label:"",hasControl:false};
     const selecting=Boolean(cell.querySelector('input[type="checkbox"]'))&&info.hasControl;
     const label=empty?"":selecting?"Select":info.label;
     cell.setAttribute("data-dgs-label",label);
     cell.setAttribute("role",cell.tagName==="TH"?"rowheader":"cell");
     cell.classList.toggle("dgs-cell-wide",empty||selecting||WIDE.test(label)||Boolean(cell.querySelector("button,.row-actions")));
     cell.classList.toggle("dgs-cell-select",selecting);
     cell.classList.toggle("dgs-cell-empty",empty);
     if(selecting){
       const input=cell.querySelector('input[type="checkbox"]');
       if(!input.hasAttribute("aria-label")&&!input.hasAttribute("aria-labelledby")&&!input.labels?.length){
         const details=cells.slice(1,4).map(c=>clean(c.textContent)).filter(Boolean).join(", ");
         input.setAttribute("aria-label",details?"Select "+details:"Select record");
       }
     }
   });
 }
 return true;
}

export function installResponsiveTables(root){
 if(!root||typeof MutationObserver==="undefined")return null;
 const pending=new Set();
 let scheduled=false;
 const flush=()=>{
   scheduled=false;
   for(const table of pending)if(table.isConnected)decorateResponsiveTable(table);
   pending.clear();
 };
 function queue(node){
   if(!node||node.nodeType!==1)return;
   const parent=node.closest("table");
   if(parent?.matches(TABLES))pending.add(parent);
   node.querySelectorAll(TABLES).forEach(table=>pending.add(table));
 }
 function schedule(){
   if(pending.size&&!scheduled){scheduled=true;requestAnimationFrame(flush);}
 }
 queue(root);schedule();
 const observer=new MutationObserver(records=>{
   for(const record of records){
     // Reprocess an existing table after search/filter redraws its tbody.
     // Inspect new subtrees, not the entire document on every update.
     const parent=record.target.nodeType===1?record.target.closest("table"):null;
     if(parent?.matches(TABLES))pending.add(parent);
     record.addedNodes.forEach(queue);
   }
   schedule();
 });
 observer.observe(root,{childList:true,subtree:true});
 return observer;
}
