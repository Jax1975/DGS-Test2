import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { PDFDocument, StandardFonts, rgb } from "https://esm.sh/pdf-lib@1.17.1";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./supabase-config.js";
import { mountPuwerDashboard } from "./modules/plant-checks/puwer-dashboard.js?v=83.60";
import { mountPlantRegister } from "./modules/plant-checks/plant-register.js?v=83.60";
import { mountHireCompanyRegister } from "./modules/hire-company-register.js?v=83.34";
import { mountSiteRegister } from "./modules/site-register.js?v=83.60";
import { mountWeeklySiteInspection, canCompleteWeeklySiteInspection, canReviewWeeklySiteInspection, canReceiveWeeklySiteAction } from "./modules/weekly-site-inspections.js?v=83.60";
import { mountExcavationInspections, readExcavationTasks, readExcavationActions, dateText as excavationDateText } from "./modules/excavation-inspections.js?v=83.60";
import { mountPersonalNotes, readPersonalNotes, completePersonalNote, noteReminderDue, formatNoteDate } from "./modules/personal-notes.js?v=83.46";
import { mountDrainageCalculator } from "./modules/drainage-calculator.js?v=83.59";
import { mountClientSheqReport } from "./modules/client-sheq-report.js?v=83.64";
import { mountXYZConverter } from "./modules/xyz-converter.js?v=83.65";
import { mountSpreadCheck } from "./modules/spread-check.js?v=83.63";
import { compareDropdown, sortedDropdown, compareTalks } from "./modules/dropdown-sort.js";
import { installResponsiveTables, bindResponsiveMenu } from "./modules/responsive-layout.js?v=83.54";
installResponsiveTables(document.body);

// DGS V82 visual theme: consistent DGS green controls and deep-green app canvas.
(function applyDgsGreenTheme() {
  const styleId = "dgs-v82-green-theme";
  if (document.getElementById(styleId)) return;
  const style = document.createElement("style");
  style.id = styleId;
  style.textContent = `
    :root {
      --dgs-green: #168447;
      --dgs-green-dark: #0f3b2c;
      --dgs-green-deep: #0b3024;
      --dgs-green-hover: #116b39;
      --dgs-field-border: #b9c9bf;
      --dgs-surface: #ffffff;
    }
    html, body { min-height:100%; background:var(--dgs-green-dark) !important; }
    body { color:#f7fbf8; }
    #app { min-height:100vh; background:var(--dgs-green-dark) !important; }
    .topbar { background:var(--dgs-green-deep) !important; color:#fff !important; border-bottom:1px solid #285743 !important; }
    .sidebar { background:#10402f !important; color:#f5faf6 !important; border-right:1px solid #285743 !important; }
    .sidebar-label, .signed-in { color:#e4f0e8 !important; }
    .page { background:var(--dgs-green-dark) !important; color:#f7fbf8 !important; }
    .page-heading, .page-heading h1, .page-heading .muted, .eyebrow { color:#f4faf6 !important; }
    .card, .app-tile, .auth, .modal-content {
      background:#fff !important; color:#17251d !important;
      border-color:#d5e1d9 !important;
    }
    .card h1, .card h2, .card h3, .app-tile h3 { color:#17251d !important; }
    .muted, .meta, .empty, .auth-foot { color:#52665a !important; }
    input:not([type="checkbox"]):not([type="radio"]), select, textarea {
      background:#fff !important; color:#17251d !important;
      border:1px solid var(--dgs-field-border) !important;
    }
    input::placeholder, textarea::placeholder { color:#718278 !important; opacity:1; }
    .btn.primary, button.btn.primary, .nav-item.selected,
    .tabs .btn.active, .btn.active {
      background:var(--dgs-green) !important; border-color:var(--dgs-green) !important;
      color:#fff !important;
    }
    .btn.primary:hover, button.btn.primary:hover, .nav-item.selected:hover,
    .tabs .btn.active:hover, .btn.active:hover {
      background:var(--dgs-green-hover) !important; border-color:var(--dgs-green-hover) !important;
    }
    .nav-item { color:#eaf4ed !important; }
    .nav-item:hover { background:#1a573e !important; }
    .app-layout { grid-template-columns:280px minmax(0,1fr); }
    .sidebar { min-width:0; }
    .sidebar .dashboard-nav {
      min-height:54px; padding:14px 12px; margin:0 0 14px;
      font-size:18px; font-weight:800; width:100%; line-height:1.25;
      background:#1a573e; border:1px solid #3b6d54;
      white-space:normal;
    }
    .sidebar .sidebar-modules-label {
      display:block; padding:6px 12px 8px; margin-top:4px;
      font-size:13px; font-weight:700; letter-spacing:.035em; line-height:1.45;
      height:auto; white-space:normal; overflow:visible;
    }
    .sidebar .sidebar-modules { display:flex; flex-direction:column; gap:0; min-width:0; }
    .sidebar .sidebar-modules .nav-item {
      min-height:42px; height:auto; line-height:1.35; white-space:normal;
      overflow:visible; text-overflow:clip; overflow-wrap:anywhere;
    }
    /* Colour only individual user access controls. Fixed permissions remain white. */
    select.user-access-select[data-access-tone="allow"] {
      background:#e1f3e6 !important; border-color:#a6cdb0 !important; color:#194b2d !important;
    }
    select.user-access-select[data-access-tone="deny"] {
      background:#fce8e7 !important; border-color:#e6b8b5 !important; color:#862c26 !important;
    }
    .user-access-fixed { background:#fff !important; }
    @media (max-width:850px) {
      .app-layout { grid-template-columns:minmax(0,1fr); }
      .sidebar { display:block; overflow:visible; padding:10px 14px; }
      .sidebar .dashboard-nav { margin-bottom:8px; min-height:50px; }
      .sidebar .sidebar-modules-label { padding:4px 3px 5px; }
      .sidebar .sidebar-modules { flex-direction:row; overflow-x:auto; gap:4px; padding-bottom:3px; }
      .sidebar .sidebar-modules .nav-item { width:auto; flex:0 0 auto; white-space:nowrap; }
    }
    .btn.secondary, .btn.return { background:#fff !important; color:#17452f !important; border-color:#b9c9bf !important; }
    /* Consistent visible outlines for neutral action buttons, including dialogs
       mounted outside #app. Keep the green/red and selected variants intact. */
    :root { --dgs-button-outline:#74897c; }
    :root body .btn:not(.primary,.active,.danger),
    :root body button.text-button,
    :root body .pc-button.pc-secondary,
    :root body .wsi-btn.secondary,
    :root body .hc-btn:not(.primary,.danger,[aria-pressed="true"]),
    :root body .sr-btn:not(.primary,.danger,[data-tab="archived"],[data-site-action="archive"]),
    :root body .pr-btn:not(.primary,.edit-btn,.restore-btn,.archive-btn),
    :root body .pr-tab:not([aria-selected="true"]),
    :root body .pd-btn:not(.primary),
    :root body button[data-photo-prev],
    :root body button[data-photo-next] {
      border:1px solid var(--dgs-button-outline) !important;
    }
    :root body button.text-button {
      border-radius:8px; padding:8px 13px;
    }
    /* Unselected sidebar module buttons have no fill on the green canvas. */
    :root body .sidebar .nav-item:not(.selected,.dashboard-nav) {
      border:1px solid #648a75 !important;
    }
    /* Keep keyboard focus easy to identify on both white and coloured buttons. */
    :root body :is(button,.btn,[role="button"]):focus-visible {
      outline:2px solid #176b43; outline-offset:2px;
    }
    :root body .sidebar .nav-item:focus-visible {
      outline-color:#c4ebd0;
    }
    .dashboard-task-group { margin:0 0 18px; }
    .dashboard-task-group h3 { margin:0 0 7px; padding:8px 0 6px; font-size:14px; font-weight:700; border-bottom:1px solid #d5e1d9; }
    .dashboard-task-group .task-row { margin-top:2px; }
    .dashboard-todo > div:last-child { margin-bottom:0; }
    .dashboard-todo [hidden] { display:none !important; }
    /* Match the excavation inspection's compact camera/gallery controls.
       Keep the real native file inputs accessible; only their visual chrome is hidden. */
    .pc-module .pc-photo-actions, .wsi .wsi-photo-actions {
      display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-top:8px;
    }
    .pc-module .pc-photo-actions .pc-file-label, .wsi .wsi-photo-picker {
      position:relative; display:inline-flex; flex-direction:row; align-items:center;
      justify-content:center; background:#168447; color:#fff; border-radius:7px;
      padding:8px 12px; font-weight:600; font-size:13px; line-height:1.35;
      min-height:34px; box-sizing:border-box; cursor:pointer; overflow:hidden; margin:0;
    }
    .pc-module .pc-photo-actions .pc-file-label:focus-within,
    .wsi .wsi-photo-picker:focus-within {
      outline:2px solid #0f3b2c; outline-offset:2px;
    }
    .pc-module .pc-photo-actions .pc-file-label:has(input:disabled),
    .wsi .wsi-photo-picker:has(input:disabled) {
      opacity:.55; cursor:default;
    }
    .pc-module .pc-photo-actions .pc-file-label input[type="file"],
    .wsi .wsi-photo-picker input[type="file"] {
      position:absolute; inset:0; width:100%; height:100%; opacity:0;
      margin:0; padding:0; cursor:pointer;
    }
    .pc-module .pc-photo-actions .pc-file-label input:disabled,
    .wsi .wsi-photo-picker input:disabled { cursor:default; }
    .wsi [data-photo-status]:empty { display:none; }
    .status.active-status { background:#e4f4e9 !important; color:#17643a !important; }
    .table-wrap, table { color:#17251d; }
    @media (max-width:760px) {
      .sidebar { background:#10402f !important; }
    }
  `;
  document.head.appendChild(style);
})();

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true }
});
const ROLES = sortedDropdown(["Super Admin","Admin","Commercial","Estimating","Plant","Manager", "Ops Manager","Supervisor","Cabin Team","Engineer","Operator","office","Design Team","Client","Health & Safety"]);
const APP_LIST = [
  ["dashboard","Dashboard"],["plant_checks","PUWER Plant Checks"],["plant_management","Plant Register"],["site_register","Site Register"],["hire_company_register","Hire/Supply Chain Company"],
  ["mileage","Mileage Tracking"],["daily_diaries","Daily Diaries"],["site_inspections","Supervisor Site Inspection"],["excavation_inspections","Excavation Inspection"],["personal_notes","Notes & Reminders"],["drainage_calculator","Drainage Calculator"],["spread_check","Spread Check"],["client_sheq_report","Client SHEQ Report"],["xyz_converter","XYZ to Long/Lat/Elevation"],
  ["health_safety","Health & Safety"],["risk_assessments","Risk Assessments"],["permit_to_dig","Permit to Dig"],
  ["commercial","Commercial"],["estimating","Estimating"],["design","Design"],
  ["documents","Document Management"],["training","Training & Competency"],["handbook","Company Handbook"],["toolbox_talks","Toolbox Talks"],["user_management","User Management"]
];
const fixedModuleAccess = (role, key) => {
  if (key === "dashboard") return true;
  if (key === "user_management") return ["Super Admin","Admin"].includes(role);
  if (key === "plant_management") return ["Super Admin","Admin","Plant","Manager", "Ops Manager"].includes(role);
  if (key === "site_register") return ROLES.includes(role);
  if (key === "hire_company_register" || key === "personal_notes") return ROLES.includes(role) && role !== "Operator";
  if (key === "site_inspections") return canCompleteWeeklySiteInspection(role) || canReviewWeeklySiteInspection(role);
  return null;
};
const editableModules = APP_LIST.filter(([key]) => key === "site_inspections" || fixedModuleAccess("Operator", key) === null);
const app = document.querySelector("#app");
let session = null, profile = null, currentSection = "dashboard", plantForm = null;
let weeklyInspectionMount = null, weeklyTaskRefreshTimer = null, excavationMount = null, personalNotesMount = null;
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const isAdmin = () => ["Super Admin","Admin"].includes(profile?.role);
const canManagePlant = () => ["Super Admin","Admin","Plant"].includes(profile?.role);
const canOpenPlantRegister = () => canManagePlant() || ["Manager","Ops Manager"].includes(profile?.role);
const canViewSites = () => profile?.status === "active" && ROLES.includes(profile.role);
const isSuper = () => profile?.role === "Super Admin";
const notify = (msg) => window.alert(msg);
const log = async (action, targetId = null, details = {}) => {
  // Audit rows are written server-side for privileged changes; this client event is informational only.
  console.info("DGS audit event", { action, targetId, details, at: new Date().toISOString() });
};

async function getProfile(userId) {
  const { data, error } = await supabase.from("dgs_profiles").select("id,full_name,email,role,status,company").eq("id", userId).single();
  if (error) throw error;
  return data;
}
async function getPermissions() {
  const [{ data: roleRows, error: roleErr }, { data: userRows, error: userErr }] = await Promise.all([
    supabase.from("dgs_role_permissions").select("app_key,allowed").eq("role", profile.role),
    supabase.from("dgs_user_permissions").select("app_key,allowed").eq("user_id", profile.id)
  ]);
  if (roleErr) throw roleErr; if (userErr) throw userErr;
  const result = {};
  for (const [key] of APP_LIST) result[key] = key === "dashboard";
  for (const row of roleRows || []) result[row.app_key] = row.allowed;
  for (const row of userRows || []) result[row.app_key] = row.allowed;
  // Preserve the existing protected workspace eligibility, irrespective of saved flags.
  for (const [key] of APP_LIST) {
    const fixed = fixedModuleAccess(profile.role,key);
    if (fixed !== null) result[key] = fixed;
  }
  return result;
}
async function edge(action, payload = {}) {
  const { data, error } = await supabase.functions.invoke("dgs-admin", { body: { action, ...payload } });
  if (error) {
    let detail = error.message || "Edge Function request failed";
    try { const context = error.context; if (context && typeof context.json === "function") { const body = await context.json(); detail = body?.error || body?.message || detail; } } catch (_) {}
    throw new Error(detail);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}
function statusText(status) { return ({active:"Active",pending:"Pending approval",blocked:"Blocked",rejected:"Rejected"})[status] || status; }

function authView(message = "", view = "login") {
  clearInterval(weeklyTaskRefreshTimer); weeklyTaskRefreshTimer = null;
  weeklyInspectionMount?.destroy?.(); weeklyInspectionMount = null;
  excavationMount?.destroy?.(); excavationMount = null;
  personalNotesMount?.destroy?.(); personalNotesMount = null;
  currentSection = view;
  app.innerHTML = `<main class="auth card">
    <img class="brand-logo login-logo" src="assets/dgs-logo.webp" alt="DGS – Dynamic Ground Solutions">
    <h1>DGS APP</h1><p class="muted">${view === "register" ? "Request an account. An administrator must approve access." : view === "forgot" ? "We'll email you a secure password reset link." : "Sign in to your DGS workspace."}</p>
    <div class="tabs"><button class="btn ${view === "login" ? "active" : "secondary"}" id="tab-login">Login</button><button class="btn ${view === "register" ? "active" : "secondary"}" id="tab-register">Register</button></div>
    <form id="auth-form">
      ${view === "register" ? '<label class="field">Full name<input name="full_name" autocomplete="name" required></label><label class="field">Company<input name="company" autocomplete="organization" required placeholder="Enter your employer / company"></label>' : ""}
      <label class="field">Email address<input name="email" type="email" autocomplete="email" required></label>
      ${view === "login" || view === "register" ? `<label class="field">Password<input name="password" type="password" autocomplete="${view === "login" ? "current-password" : "new-password"}" minlength="6" maxlength="6" ${view === "register" ? 'inputmode="numeric" pattern="[0-9]{6}" title="Enter exactly six digits"' : 'inputmode="numeric"'} required></label>` : ""}
      ${view === "register" ? '<label class="field">Confirm password<input name="confirm" type="password" autocomplete="new-password" minlength="6" maxlength="6" inputmode="numeric" pattern="[0-9]{6}" title="Enter exactly six digits" required></label>' : ""}
      <p class="error" role="alert">${esc(message)}</p>
      <button class="btn primary full" type="submit">${view === "login" ? "Login" : view === "register" ? "Request account" : "Send reset email"}</button>
    </form>
    ${view === "login" ? '<button class="text-button" id="forgot">Forgot password?</button>' : view === "forgot" ? '<button class="text-button" id="back-login">Back to login</button>' : '<button class="text-button" id="back-login">Back to login</button>'}
    <p class="auth-foot">DGS · Dynamic Ground Solutions</p>
  </main>`;
  document.querySelector("#tab-login").onclick = () => authView();
  document.querySelector("#tab-register").onclick = () => authView("", "register");
  document.querySelector("#forgot")?.addEventListener("click", () => authView("", "forgot"));
  document.querySelector("#back-login")?.addEventListener("click", () => authView());
  const isAlphaEmail = email => /^user[1-6][a-e]@dgs-alpha\.invalid$/.test(email.trim().toLowerCase());
  if (view === "login") {
    const emailInput = document.querySelector('#auth-form [name="email"]');
    const passwordInput = document.querySelector('#auth-form [name="password"]');
    const updateKeyboard = () => passwordInput.inputMode = isAlphaEmail(emailInput.value) ? "text" : "numeric";
    emailInput.addEventListener("input", updateKeyboard);
    emailInput.addEventListener("change", updateKeyboard);
    updateKeyboard();
  }
  document.querySelector("#auth-form").onsubmit = async e => {
    e.preventDefault(); const fd = new FormData(e.currentTarget), email = String(fd.get("email")).trim().toLowerCase();
    const password = String(fd.get("password") || "");
    try {
      if (view === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}${location.pathname}?reset=1` });
        if (error) throw error; authView("If the address is registered, a password reset email has been sent.", "forgot"); return;
      }
      if (view === "register") {
        if (!/^[0-9]{6}$/.test(password)) throw new Error("Use exactly six digits for the test password.");
        if (password !== fd.get("confirm")) throw new Error("Passwords do not match.");
       const { error } = await supabase.auth.signUp({
  email,
  password,
  options: {
    emailRedirectTo: 'https://jax1975.github.io/DGS-Test2/',
    data: {
      full_name: String(fd.get("full_name")).trim(),
      company: String(fd.get("company")).trim()
    }
  }
});
        if (error) throw error; authView("Registration submitted. Check your email if confirmation is enabled; an administrator must approve your account."); return;
      }
      if (isAlphaEmail(email) ? password.length !== 6 : !/^[0-9]{6}$/.test(password)) throw new Error(isAlphaEmail(email) ? "Enter the six-character Alpha trial password." : "Use exactly six digits for the test password.");
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    } catch (err) { authView(err.message, view); }
  };
}
function shell(content, title = "Dashboard") {
  clearInterval(weeklyTaskRefreshTimer); weeklyTaskRefreshTimer = null;
  weeklyInspectionMount?.destroy?.(); weeklyInspectionMount = null;
  excavationMount?.destroy?.(); excavationMount = null;
  personalNotesMount?.destroy?.(); personalNotesMount = null;
  app.innerHTML = `<header class="topbar"><div class="topbar-brand"><img class="brand-logo header-logo" src="assets/dgs-logo.webp" alt="DGS"><strong>DGS APP</strong></div><nav class="topbar-actions"><span class="signed-in">${esc(profile.full_name || profile.email)}</span><button id="logout" class="btn return">Log out</button></nav></header>
  <div class="app-layout"><aside class="sidebar"><button class="nav-item dashboard-nav ${currentSection === "dashboard" ? "selected" : ""}" data-nav="dashboard" ${currentSection === "dashboard" ? 'aria-current="page"' : ""}>Dashboard</button><button type="button" class="nav-item dgs-module-toggle" id="dgs-module-toggle" aria-expanded="false" aria-controls="dgs-sidebar-modules">Available modules</button><div class="sidebar-label sidebar-modules-label" id="sidebar-modules-label">Available Modules</div><nav class="sidebar-modules" id="dgs-sidebar-modules" aria-labelledby="sidebar-modules-label">${sortedDropdown(APP_LIST.filter(([key]) => key !== "dashboard" && (permissions[key] || (key === "user_management" && isAdmin()))), ([,label])=>label).map(([key,label]) => `<button class="nav-item ${currentSection === key ? "selected" : ""}" data-nav="${key}" ${currentSection === key ? 'aria-current="page"' : ""}>${esc(label)}</button>`).join("")}</nav></aside><main class="page"><section class="page-heading"><p class="eyebrow">DYNAMIC GROUND SOLUTIONS</p><h1>${esc(title)}</h1><p class="muted">Welcome, ${esc(profile.full_name || profile.email)}</p>${currentSection === "dashboard" ? `<p class="muted" style="margin: -6px 0 0">Role: <strong>${esc(profile.role || "Not assigned")}</strong></p>` : ""}</section>${content}</main></div>`;
  document.querySelector("#logout").onclick = async () => { if (weeklyInspectionMount?.isSubmitting?.() || excavationMount?.isSubmitting?.() || personalNotesMount?.isSubmitting?.()) return notify("Please wait for the current save to finish."); if ((weeklyInspectionMount?.hasUnsavedChanges?.() || excavationMount?.hasUnsavedChanges?.() || personalNotesMount?.hasUnsavedChanges?.()) && !confirm("Log out without saving? Unsaved changes will be lost.")) return; await supabase.auth.signOut(); session = profile = null; authView(); };
  document.querySelectorAll("[data-nav]").forEach(b => b.onclick = () => navigate(b.dataset.nav));
  bindResponsiveMenu(app);
}
let permissions = {};
async function navigate(section) {
  if (weeklyInspectionMount?.isSubmitting?.() || excavationMount?.isSubmitting?.() || personalNotesMount?.isSubmitting?.()) return notify("Please wait for the current save to finish.");
  if ((weeklyInspectionMount?.hasUnsavedChanges?.() || excavationMount?.hasUnsavedChanges?.() || personalNotesMount?.hasUnsavedChanges?.()) && !confirm("Leave without saving? Unsaved changes will be lost.")) return;
  if (section !== "dashboard" && section !== "user_management" && !permissions[section]) return notify("You do not have permission to access this application.");
  currentSection = section;
  if (section === "dashboard") return dashboard();
  if (section === "user_management") return userManagement();
  if (section === "plant_checks") return openPlantChecks();
  if (section === "plant_management") return openPlantManagement();
  if (section === "site_register") return openSiteRegister();
  if (section === "hire_company_register") return openHireCompanyRegister();
  if (section === "site_inspections") return openWeeklySiteInspection();
  if (section === "excavation_inspections") return openExcavationInspection();
  if (section === "personal_notes") return openPersonalNotes();
  if (section === "drainage_calculator") return openDrainageCalculator();
  if (section === "client_sheq_report") return openClientSheqReport();
  if (section === "spread_check") return openSpreadCheck();
  if (section === "xyz_converter") return openXYZConverter();
  if (section === "handbook") return handbookModule();
  if (section === "toolbox_talks") return toolboxTalksModule();
  const label = APP_LIST.find(x => x[0] === section)?.[1] || section;
  shell(`<section class="card"><h2>${esc(label)}</h2><p>This application is enabled for your account. Its module will be connected during the V82 migration.</p></section>`, label);
}
const weeklyDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v||"") ? v.split("-").reverse().join("/") : "—";
async function readWeeklyDashboardTasks(ensure = false) {
  const result={rows:[],error:null,actions:[],actionError:null};
  if (!profile || !canReceiveWeeklySiteAction(profile.role)) return result;
  const uid=profile.id;
  const readTasks=async()=>{
    try{
      if(ensure){const {error}=await supabase.rpc("dgs_ensure_weekly_site_inspections_v83");if(error)throw error;}
      if(!canCompleteWeeklySiteInspection(profile.role))return;
      const {data,error}=await supabase.from("dgs_weekly_site_inspections").select("id,site_name,due_date").eq("status","outstanding").order("due_date",{ascending:true}).order("site_name");
      if(error)throw error;result.rows=data||[];
    }catch(error){result.error=error;}
  };
  const readActions=async()=>{
    try{
      const size=200,rows=[];
      for(let offset=0;;offset+=size){
        const {data,error}=await supabase.from("dgs_weekly_site_actions").select("id,site_name,item,action_text,due_date").eq("assigned_to",uid).eq("status","outstanding").order("due_date",{ascending:true,nullsFirst:false}).order("site_name").order("id").range(offset,offset+size-1);
        if(error)throw error;rows.push(...(data||[]));if(!data||data.length<size)break;
      }
      result.actions=rows;
    }catch(error){result.actionError=error;}
  };
  await Promise.all([readTasks(),readActions()]);return result;
}
function dashboardTaskGroup(title,html){
  return html?'<section class="dashboard-task-group"><h3>'+esc(title)+'</h3>'+html+'</section>':"";
}
function genericDashboardTasksHtml(tasks,outstandingHandbook){
  const groups={puwer:[],handbook:[],other:[]};
  for(const t of tasks){
    const handbookTask=/handbook/i.test(`${t.title} ${t.description||""}`),puwerTask=/^PUWER sign-off:/i.test(t.title||"");
    const html=`<div class="task-row ${handbookTask && outstandingHandbook.length || puwerTask ? "action-required-row" : ""}"><div><b>${esc(t.title)}</b><div class="meta">${esc(t.description || "")}${t.due_date ? " · Due " + esc(t.due_date) : ""}</div></div><div class="row-actions">${handbookTask ? "" : `<span class="status pending-status">${esc(t.status || "Open")}</span>`}${handbookTask ? '<button class="btn secondary" data-open-handbook>Open</button>' : puwerTask ? '<button class="btn danger" data-open-puwer-signoff>Review and sign off</button>' : ""}</div></div>`;
    groups[handbookTask?"handbook":puwerTask?"puwer":"other"].push(html);
  }
  return dashboardTaskGroup("PUWER inspection sign-offs",groups.puwer.join(""))+dashboardTaskGroup("Company Handbook",groups.handbook.join(""))+dashboardTaskGroup("Other tasks",groups.other.join(""));
}
function weeklyDashboardTaskHtml({rows,error,actions,actionError}) {
  const weekly=error?`<div class="task-row"><div class="error">Weekly site inspections could not load: ${esc(error.message||"Please try again.")}</div></div>`:rows.map(t=>`<div class="task-row action-required-row"><div><b>Supervisor Site Inspection – ${esc(t.site_name)}</b><div class="meta">Weekly safety check · Due Friday ${weeklyDate(t.due_date)}</div></div><div class="row-actions"><span class="status pending-status">Outstanding</span><button class="btn danger" data-weekly-inspection="${esc(t.id)}">Complete inspection</button></div></div>`).join("");
  const corrective=actionError?`<div class="task-row"><div class="error">Corrective actions could not load: ${esc(actionError.message||"Please try again.")}</div></div>`:actions.map(a=>`<div class="task-row action-required-row"><div><b>Site inspection corrective action – ${esc(a.site_name)} · Item ${esc(a.item)}</b><div class="meta" style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(a.action_text)}${a.due_date?" · Due "+weeklyDate(a.due_date):""}</div></div><div class="row-actions"><span class="status pending-status">Outstanding</span><button class="btn danger" data-weekly-action="${esc(a.id)}">Review / complete action</button></div></div>`).join("");
  return dashboardTaskGroup("Supervisor Site Inspections",weekly)+dashboardTaskGroup("Site inspection corrective actions",corrective);
}
function bindWeeklyDashboardTasks(host) {
  host?.querySelectorAll("[data-weekly-inspection]").forEach(b=>b.onclick=()=>openWeeklySiteInspection(b.dataset.weeklyInspection));
  host?.querySelectorAll("[data-weekly-action]").forEach(b=>b.onclick=()=>openWeeklySiteInspection(null,b.dataset.weeklyAction));
}
async function readExcavationDashboardTasks(){
  const result={rows:[],error:null,actions:[],actionError:null};
  if(!profile || !permissions.excavation_inspections) return result;
  await Promise.all([
    readExcavationTasks(supabase).then(rows=>{result.rows=rows;}).catch(error=>{result.error=error;}),
    ["Manager", "Ops Manager","Supervisor"].includes(profile.role)?readExcavationActions(supabase).then(rows=>{result.actions=rows;}).catch(error=>{result.actionError=error;}):Promise.resolve()
  ]);
  return result;
}
function excavationDashboardTaskHtml({rows,error,actions,actionError}){
  const daily=error?`<div class="task-row"><div class="error">Excavation inspections could not load: ${esc(error.message||"Please try again.")}</div><button class="btn secondary" data-excavation-open="">Open register</button></div>`:rows.map(t=>`<div class="task-row action-required-row"><div><b>Excavation Inspection – ${esc(t.site_name)} · ${esc(t.reference)}</b><div class="meta">${t.today_due?"Daily inspection due "+excavationDateText(t.today):"Today's entry recorded"}${t.missed_days?" · "+esc(t.missed_days)+" earlier missing day(s)":""}</div></div><div class="row-actions"><span class="status pending-status">${t.today_due?"Outstanding":"Missed dates"}</span>${t.today_due?`<button class="btn danger" data-excavation-open="${esc(t.id)}">Complete inspection</button>`:""}${t.missed_days?`<button class="btn danger" data-excavation-missing="${esc(t.id)}">Review missing days (${esc(t.missed_days)})</button>`:""}</div></div>`).join("");
  const corrective=actionError?`<div class="task-row"><div class="error">Excavation corrective actions could not load: ${esc(actionError.message||"Please try again.")}</div></div>`:actions.map(a=>`<div class="task-row action-required-row"><div><b>Excavation corrective action – ${esc(a.site_name)} · ${esc(a.reference)}</b><div class="meta" style="white-space:pre-wrap;overflow-wrap:anywhere">Question 13 · ${excavationDateText(a.inspection_date)} · ${esc(a.action_text)}</div></div><div class="row-actions"><span class="status pending-status">Outstanding</span><button class="btn danger" data-excavation-action="${esc(a.record_id)}">Review / complete action</button></div></div>`).join("");
  return dashboardTaskGroup("Excavation inspections",daily)+dashboardTaskGroup("Excavation corrective actions",corrective);
}
function bindExcavationDashboardTasks(host){
  host?.querySelectorAll("[data-excavation-open]").forEach(b=>b.onclick=()=>openExcavationInspection(b.dataset.excavationOpen||null));
  host?.querySelectorAll("[data-excavation-missing]").forEach(b=>b.onclick=()=>openExcavationInspection(b.dataset.excavationMissing,null,true));
  host?.querySelectorAll("[data-excavation-action]").forEach(b=>b.onclick=()=>openExcavationInspection(null,b.dataset.excavationAction));
}
const canUsePersonalNotes=()=>profile?.status==="active"&&fixedModuleAccess(profile.role,"personal_notes")===true;
async function readPersonalDashboardNotes(){
  if(!canUsePersonalNotes())return {rows:[],now:null,error:null};
  try{return {...await readPersonalNotes(supabase),error:null};}
  catch(error){return {rows:[],now:null,error};}
}
function personalNotesTaskHtml({rows,now,error}){
  const html=error?'<div class="task-row"><div class="error">Notes &amp; Reminders could not load: '+esc(error.message||"Please try again.")+'</div><button class="btn secondary" data-personal-note="">Open notes</button></div>':rows.map(n=>{
    const due=noteReminderDue(n,now);
    const detail=[n.site_name||"General / no site",n.site_details,n.reminder_at?"Reminder "+formatNoteDate(n.reminder_at)+" UK":""].filter(Boolean).join(" · ");
    return `<div class="task-row ${due?"action-required-row":""}"><div style="min-width:0;overflow-wrap:anywhere"><b>${esc(n.title)}</b><div class="meta">${esc(detail)}</div></div><div class="row-actions"><span class="status pending-status">${due?"Reminder due":"Outstanding"}</span><button class="btn secondary" data-personal-note="${esc(n.id)}">Open note</button><button class="btn primary" data-complete-personal-note="${esc(n.id)}" data-note-revision="${esc(n.revision)}" data-note-title="${esc(n.title)}">Mark as complete</button></div></div>`;
  }).join("");
  return dashboardTaskGroup("Notes & Reminders",html);
}
function personalNotesNoticeHtml({rows,now,error}){
  if(error)return "";
  return rows.filter(n=>noteReminderDue(n,now)).map(n=>`<div class="task-row action-required-row"><div style="min-width:0;overflow-wrap:anywhere"><b>Reminder due – ${esc(n.title)}</b><div class="meta">${esc([n.site_name,n.site_details,formatNoteDate(n.reminder_at)+" UK"].filter(Boolean).join(" · "))}</div></div><div class="row-actions"><span class="status pending-status">Due</span><button class="btn secondary" data-personal-note="${esc(n.id)}">Open note</button></div></div>`).join("");
}
function syncPersonalReminderEmpty(noticeHost,reminderHost){
  const empty=noticeHost?.querySelector("[data-no-standard-notices]");
  if(empty)empty.style.display=reminderHost?.children.length?"none":"";
}
let personalCompleting=false;
function bindPersonalDashboardNotes(host){
  host?.querySelectorAll("[data-personal-note]").forEach(b=>b.onclick=()=>{if(!personalCompleting)openPersonalNotes(b.dataset.personalNote||null);});
  host?.querySelectorAll("[data-complete-personal-note]").forEach(b=>b.onclick=async()=>{
    if(personalCompleting||!canUsePersonalNotes()||!confirm('Mark "'+b.dataset.noteTitle+'" as complete?'))return;
    const userId=profile.id;
    personalCompleting=true;
    const buttons=[...host.querySelectorAll("button")];buttons.forEach(x=>x.disabled=true);
    try{
      await completePersonalNote(supabase,b.dataset.completePersonalNote,Number(b.dataset.noteRevision));
      if(currentSection==="dashboard"&&profile?.id===userId&&host.isConnected)await dashboard();
    }catch(e){if(host.isConnected&&profile?.id===userId)notify("Could not confirm completion: "+(e.message||"Please reload your dashboard."));}
    finally{personalCompleting=false;buttons.forEach(x=>x.disabled=false);}
  });
}
const WEEKLY_REVIEW_NOTICE_KEY="site_inspections_weekly_review";
// Handbook tasks and notices belong to a specific published revision, not
// to the mere existence of any outstanding handbook assignment.
async function readCurrentHandbookState(userId){
  const {data: current,error: revisionError}=await supabase.from("dgs_handbook_revisions")
    .select("id").eq("is_current",true).maybeSingle();
  if(revisionError)return {rows:[],error:revisionError};
  if(!current)return {rows:[],error:null};
  const {data: assignments,error: assignmentError}=await supabase.from("dgs_handbook_assignments")
    .select("id,revision_id,due_date,status,task_id").eq("user_id",userId).eq("revision_id",current.id);
  if(assignmentError)return {rows:[],error:assignmentError};
  const {data: acks,error: ackError}=await supabase.from("dgs_handbook_acknowledgements")
    .select("assignment_id").eq("user_id",userId).eq("revision_id",current.id);
  const acknowledged=new Set((acks||[]).map(a=>a.assignment_id));
  return {rows:(assignments||[]).filter(a=>a.status!=="Completed"&&!acknowledged.has(a.id)),error:ackError||null};
}
function filterDashboardNotices(rows,handbookState){
  const pendingRevisions=new Set(handbookState.rows.map(a=>a.revision_id));
  const seenHandbook=new Set();
  return rows.filter(n=>{
    if(n.read_at)return false;
    if(n.app_key!=="handbook")return true;
    // On a load error do not silently hide a real mandatory notification.
    if(handbookState.error)return true;
    if(!pendingRevisions.has(n.related_id)||seenHandbook.has(n.related_id))return false;
    seenHandbook.add(n.related_id);return true;
  });
}
async function readDashboardNotices(userId,healthSafety,handbookState){
  const base=()=>supabase.from("dgs_notifications").select("id,title,message,created_at,read_at,related_id,app_key")
    .eq("user_id",userId).is("read_at",null).order("created_at",{ascending:false});
  const other=base().neq("app_key",WEEKLY_REVIEW_NOTICE_KEY).neq("app_key","handbook").limit(8);
  // Mandatory handbook and weekly review notices have their own allocations.
  const review=healthSafety?base().eq("app_key",WEEKLY_REVIEW_NOTICE_KEY).limit(100):Promise.resolve({data:[],error:null});
  const pending=[...new Set(handbookState.rows.map(a=>a.revision_id))];
  const handbook=handbookState.error?base().eq("app_key","handbook").limit(8):
    pending.length?base().eq("app_key","handbook").in("related_id",pending).limit(8):Promise.resolve({data:[],error:null});
  const [a,b,c]=await Promise.all([other,review,handbook]);
  if(a.error)console.warn(a.error);if(b.error)console.warn(b.error);if(c.error)console.warn(c.error);
  return {rows:[...(a.data||[]),...(b.data||[]),...(c.data||[])].sort((x,y)=>String(y.created_at).localeCompare(String(x.created_at))),error:a.error||b.error||c.error||null};
}
function dashboardNoticesHtml(rows,error=null){
  return (error?`<div class="error">Some notifications could not load: ${esc(error.message||"Please try again.")}</div>`:"")+(rows.length?rows.map(n=>{
    const handbookNotice=n.app_key==="handbook",puwerAlert=n.app_key==="plant_checks"&&/DO NOT USE/i.test(n.title),puwerSignoffNotice=n.app_key==="plant_checks"&&/PUWER inspection sign-off required/i.test(n.title),weeklyReview=n.app_key===WEEKLY_REVIEW_NOTICE_KEY;
    return `<div class="task-row ${!n.read_at&&(handbookNotice||puwerAlert||puwerSignoffNotice)?"action-required-row":""}"><div><b>${esc(n.title)}</b><div class="meta">${esc(n.message)} · ${new Date(n.created_at).toLocaleString("en-GB")}</div></div><div class="row-actions"><span class="status ${n.read_at?"":"pending-status"}">${n.read_at?"Read":"New"}</span>${puwerAlert&&!n.read_at?`<button class="btn primary" data-view-puwer="${esc(n.related_id||"")}">Open PUWER checks</button>`:""}${weeklyReview&&!n.read_at?`<button class="btn primary" data-view-weekly-review="${esc(n.related_id||"")}">View inspections</button>`:""}${(puwerAlert||puwerSignoffNotice||weeklyReview)&&!n.read_at?`<button class="btn danger" data-read-notice="${esc(n.id)}" ${weeklyReview?`data-notice-version="${esc(n.created_at)}"`:""}>Mark as read</button>`:""}</div></div>`;
  }).join(""):error?"":'<div class="empty" data-no-standard-notices>No notifications.</div>');
}
function bindDashboardNotices(host){
  host?.querySelectorAll("[data-read-notice]").forEach(b=>b.onclick=async()=>{
    if(b.disabled||!profile)return;
    const uid=profile.id;b.disabled=true;
    try{
      let query=supabase.from("dgs_notifications").update({read_at:new Date().toISOString()}).eq("id",b.dataset.readNotice).eq("user_id",uid);
      // If a newly opened site caused this week to be reissued, a stale button must not dismiss the new notice.
      if(b.dataset.noticeVersion)query=query.eq("created_at",b.dataset.noticeVersion);
      const {error}=await query;
      if(error)throw error;
      if(currentSection==="dashboard"&&profile?.id===uid&&host.isConnected)await dashboard();
    }catch(e){b.disabled=false;notify("Could not mark notification as read: "+e.message);}
  });
  host?.querySelectorAll("[data-view-puwer]").forEach(b=>b.onclick=()=>navigate("plant_checks"));
  host?.querySelectorAll("[data-view-weekly-review]").forEach(b=>b.onclick=async()=>{
    if(b.disabled||!profile||profile.role!=="Health & Safety")return;
    const uid=profile.id;b.disabled=true;
    try{
      const {data,error}=await supabase.rpc("dgs_weekly_site_review_week_v83",{p_review_id:b.dataset.viewWeeklyReview});
      if(error)throw error;
      if(!/^\d{4}-\d{2}-\d{2}$/.test(data||""))throw new Error("The inspection week could not be found.");
      if(currentSection==="dashboard"&&profile?.id===uid&&host.isConnected)openWeeklySiteInspection(null,null,data);
    }catch(e){b.disabled=false;notify("Could not open weekly inspections: "+e.message);}
  });
}
async function dashboard() {
  currentSection = "dashboard";
  const dashboardUser=profile?.id;if(!dashboardUser)return;
  const [weeklyDashboard,excavationDashboard,personalDashboard] = await Promise.all([readWeeklyDashboardTasks(true),readExcavationDashboardTasks(),readPersonalDashboardNotes()]);
  if(currentSection!=="dashboard"||profile?.id!==dashboardUser)return;
  const { data: tasks, error } = await supabase.from("dgs_tasks").select("id,title,description,due_date,status").eq("assigned_to", dashboardUser).eq("status", "outstanding").order("created_at", { ascending: false });
  if (error && error.code !== "42P01") console.warn(error);
  const handbookState=await readCurrentHandbookState(dashboardUser);
  if(handbookState.error)console.warn(handbookState.error);
  const outstandingHandbook=handbookState.rows;
  if(currentSection!=="dashboard"||profile?.id!==dashboardUser)return;
  const {rows:notices,error:noticeError}=await readDashboardNotices(dashboardUser,profile.role==="Health & Safety",handbookState);
  const visibleNotices=filterDashboardNotices(notices,handbookState);
  // The dedicated Action required card handles the current handbook task.
  // Historical generated handbook tasks must not appear in the general list.
  const visibleTasks=(tasks||[]).filter(t=>!/^Read DGS Company Handbook\s*[–—-]\s*Revision\b/i.test(t.title||""));
  const { data: toolboxTasks, error: toolboxTaskError } = await supabase.from("dgs_toolbox_tbt_tasks").select("id,batch_id,status,created_at,dgs_toolbox_tbt_batches(site_name,due_date,toolbox_talk_id)").eq("user_id", dashboardUser).eq("status", "outstanding").order("created_at", { ascending: false });
  if (toolboxTaskError) console.warn("Toolbox task load:", toolboxTaskError.message);
  const outstandingToolboxTasks = toolboxTasks || [];
  if(currentSection!=="dashboard"||profile?.id!==dashboardUser)return;
  const tiles = sortedDropdown(APP_LIST.filter(([key]) => key !== "dashboard" && key !== "user_management" && permissions[key]), ([,label])=>label).map(([key,label]) => `<article class="app-tile"><div><h3>${esc(label)}</h3><p>Open your authorised DGS workspace.</p></div><button class="btn primary" data-open="${key}">Open</button></article>`).join("");
  shell(`<section class="card"><div class="section-heading"><h2>Notifications</h2></div><div id="dashboard-notices">${dashboardNoticesHtml(visibleNotices,noticeError)}</div><div id="personal-reminder-notices">${personalNotesNoticeHtml(personalDashboard)}</div></section>
  ${handbookState.error ? `<section class="card"><p class="error">Company Handbook task status could not be fully checked. Reopen the handbook to confirm your reading tasks.</p><button class="btn secondary" data-open-handbook>Open Company Handbook</button></section>` : ""}
  ${outstandingHandbook.length ? `<section class="card action-required-card"><div class="section-heading"><h2>Action required</h2><span class="status blocked-status">Outstanding</span></div><p>You have ${outstandingHandbook.length} outstanding Company Handbook reading ${outstandingHandbook.length === 1 ? "task" : "tasks"}. Please read the latest revision and confirm your acknowledgement.</p><button class="btn danger" data-open-handbook>Open handbook and complete task</button></section>` : ""}
  <section class="card dashboard-todo"><div class="section-heading"><h2>My To Do List</h2>${canUsePersonalNotes()?'<button class="btn primary" data-new-personal-note>+ New note / reminder</button>':""}</div>${genericDashboardTasksHtml(visibleTasks,outstandingHandbook)}${dashboardTaskGroup("Toolbox Talks",outstandingToolboxTasks.map(t => `<div class="task-row action-required-row"><div><b>Toolbox Talk – ${esc(t.dgs_toolbox_tbt_batches?.site_name || "Site assignment")}</b><div class="meta">${esc(t.dgs_toolbox_tbt_batches?.toolbox_talk_id ? "Attendance required" : "Toolbox Talk attendance required")}${t.dgs_toolbox_tbt_batches?.due_date ? " · Due " + esc(t.dgs_toolbox_tbt_batches.due_date) : ""}</div></div><div class="row-actions"><span class="status pending-status">Outstanding</span><button class="btn secondary" data-open-toolbox>Open</button></div></div>`).join(""))}<div id="weekly-site-inspection-tasks">${weeklyDashboardTaskHtml(weeklyDashboard)}</div><div id="excavation-inspection-tasks">${excavationDashboardTaskHtml(excavationDashboard)}</div><div id="personal-note-tasks">${personalNotesTaskHtml(personalDashboard)}</div><div id="dashboard-no-tasks" class="empty" ${visibleTasks.length||outstandingToolboxTasks.length||weeklyDashboard.rows.length||weeklyDashboard.error||weeklyDashboard.actions.length||weeklyDashboard.actionError||excavationDashboard.rows.length||excavationDashboard.error||excavationDashboard.actions.length||excavationDashboard.actionError||personalDashboard.rows.length||personalDashboard.error?"hidden":""}>No tasks assigned.</div></section><section class="card"><div class="section-heading"><h2>Available Modules</h2></div>${tiles || '<div class="empty">No additional applications have been assigned to your account.</div>'}</section>`, "Dashboard");
  document.querySelectorAll("[data-open]").forEach(b => b.onclick = () => navigate(b.dataset.open));
  const weeklyHost = document.querySelector("#weekly-site-inspection-tasks");
  const excavationHost=document.querySelector("#excavation-inspection-tasks");
  const noticeHost=document.querySelector("#dashboard-notices");
  const personalHost=document.querySelector("#personal-note-tasks");
  const reminderHost=document.querySelector("#personal-reminder-notices");
  bindWeeklyDashboardTasks(weeklyHost);bindDashboardNotices(noticeHost);bindExcavationDashboardTasks(excavationHost);
  bindPersonalDashboardNotes(personalHost);bindPersonalDashboardNotes(reminderHost);syncPersonalReminderEmpty(noticeHost,reminderHost);
  document.querySelector("[data-new-personal-note]")?.addEventListener("click",()=>{if(!personalCompleting)openPersonalNotes(null,true);});
  // Shared tasks disappear for all users as soon as their dashboard refreshes.
  // Refresh just these rows every 30s while the dashboard stays open.
  if (canReceiveWeeklySiteAction(profile.role) || permissions.excavation_inspections || canUsePersonalNotes()) {
    let refreshing=false;
    const userId=profile.id;
    weeklyTaskRefreshTimer=setInterval(async()=>{
      if(refreshing||personalCompleting||currentSection!=="dashboard"||profile?.id!==userId||!weeklyHost?.isConnected)return;
      refreshing=true;
      try {
        const [next,nextExcavation,nextPersonal]=await Promise.all([readWeeklyDashboardTasks(false),readExcavationDashboardTasks(),readPersonalDashboardNotes()]);
        if(personalCompleting||currentSection!=="dashboard"||profile?.id!==userId||!weeklyHost.isConnected)return;
        weeklyHost.innerHTML=weeklyDashboardTaskHtml(next);
        bindWeeklyDashboardTasks(weeklyHost);
        if(excavationHost?.isConnected){excavationHost.innerHTML=excavationDashboardTaskHtml(nextExcavation);bindExcavationDashboardTasks(excavationHost);}
        if(personalHost?.isConnected){const html=personalNotesTaskHtml(nextPersonal);if(personalHost.innerHTML!==html){personalHost.innerHTML=html;bindPersonalDashboardNotes(personalHost);}}
        if(reminderHost?.isConnected){const html=personalNotesNoticeHtml(nextPersonal);if(reminderHost.innerHTML!==html){reminderHost.innerHTML=html;bindPersonalDashboardNotes(reminderHost);}}
        syncPersonalReminderEmpty(noticeHost,reminderHost);
        const empty=document.querySelector("#dashboard-no-tasks");
        if(empty)empty.hidden=Boolean(visibleTasks.length||outstandingToolboxTasks.length||next.rows.length||next.error||next.actions.length||next.actionError||nextExcavation.rows.length||nextExcavation.error||nextExcavation.actions.length||nextExcavation.actionError||nextPersonal.rows.length||nextPersonal.error);
        if(!personalCompleting&&profile.role==="Health & Safety"&&noticeHost?.isConnected&&!noticeHost.querySelector("button:disabled")){
          const currentHandbook=await readCurrentHandbookState(userId);
          if(personalCompleting||currentSection!=="dashboard"||profile?.id!==userId||!noticeHost.isConnected||noticeHost.querySelector("button:disabled"))return;
          // If the current task changed, redraw its action card as well.
          if(Boolean(currentHandbook.error)!==Boolean(handbookState.error)||
             currentHandbook.rows.map(a=>a.id).join(",")!==outstandingHandbook.map(a=>a.id).join(",")){
            await dashboard();return;
          }
          const latest=await readDashboardNotices(userId,true,currentHandbook);
          if(!personalCompleting&&currentSection==="dashboard"&&profile?.id===userId&&noticeHost.isConnected&&!noticeHost.querySelector("button:disabled")&&!latest.error){
            const html=dashboardNoticesHtml(filterDashboardNotices(latest.rows,currentHandbook));
            if(noticeHost.innerHTML!==html){noticeHost.innerHTML=html;bindDashboardNotices(noticeHost);syncPersonalReminderEmpty(noticeHost,reminderHost);}
          }
        }
      }catch(e){console.warn("Weekly inspection refresh",e);}finally{refreshing=false;}
    },30000);
  }
  document.querySelectorAll("[data-open-handbook]").forEach(b => b.onclick = () => navigate("handbook"));
  document.querySelectorAll("[data-open-toolbox]").forEach(b => b.onclick = () => navigate("toolbox_talks"));
  document.querySelectorAll("[data-open-puwer-signoff]").forEach(b => b.onclick = () => navigate("plant_checks"));

}

async function userManagement() {
  if (!isAdmin()) return dashboard();
  currentSection = "user_management";
  const { data: users, error } = await supabase.from("dgs_profiles").select("id,full_name,email,role,status,company,created_at").is("deleted_at", null).order("full_name");
  if (error) return shell(`<section class="card error">${esc(error.message)}</section>`, "User Management");
shell(`<section class="card"><div class="section-heading"><h2>Users</h2><div style="display:flex;gap:8px;flex-wrap:wrap">${isSuper()?'<button class="btn primary" id="role-access">Role permissions</button>':""}<button class="btn danger" id="deleted-users" style="display:none">Deleted Users</button><button class="btn primary" id="add-user">Invite user</button></div></div><div class="filters"><label class="field">Search by name or email<input id="user-search" placeholder="Search users…"></label><label class="field">Filter by role<select id="role-filter"><option value="">All roles</option>${ROLES.map(r=>`<option>${esc(r)}</option>`).join("")}</select></label></div><div class="table-wrap"><table class="users-table"><thead><tr><th>Name</th><th>Company</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead><tbody id="user-rows"></tbody></table></div></section><section class="card"><h2>Audit history</h2><div id="audit-rows" class="empty">Loading audit history…</div></section>`, "User Management");
  const deletedUsersButton = document.querySelector("#deleted-users");
if (deletedUsersButton) deletedUsersButton.style.display = isSuper() ? "inline-block" : "none";
  const rows = document.querySelector("#user-rows");
  const render = () => { const q = document.querySelector("#user-search").value.toLowerCase(), role = document.querySelector("#role-filter").value;
    rows.innerHTML = users.filter(u => (!role || u.role === role) && `${u.full_name || ""} ${u.email} ${u.company || ""}`.toLowerCase().includes(q)).map(u => `<tr><td data-label="Name"><b>${esc(u.full_name || "—")}</b></td><td data-label="Company">${esc(u.company || "—")}</td><td data-label="Email">${esc(u.email)}</td><td data-label="Role">${esc(u.role)}</td><td data-label="Status"><span class="status ${u.status === "active" ? "active-status" : u.status === "blocked" ? "blocked-status" : "pending-status"}">${esc(statusText(u.status))}</span></td><td data-label="Actions"><div class="row-actions"><button class="btn primary" data-edit="${u.id}">Edit access</button><button class="btn primary" data-email="${u.id}">Change email</button><button class="btn primary" data-reset="${u.id}">Send reset email</button><button class="btn ${u.status === "blocked" || u.status === "pending" ? "primary" : "danger"}" data-status="${u.id}" data-next="${u.status === "blocked" || u.status === "pending" ? "active" : "blocked"}">${u.status === "blocked" ? "Restore" : u.status === "pending" ? "Approve" : "Block"}</button>${isSuper() ? `<button class="btn danger" data-delete="${u.id}">Delete</button>` : ""}</div></td></tr>`).join("") || '<tr><td colspan="5">No matching users.</td></tr>';
    rows.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => editUser(users.find(u => u.id === b.dataset.edit)));
  rows.querySelectorAll("[data-delete]").forEach(b => b.onclick = async () => {
  const u = users.find(x => x.id === b.dataset.delete);
  if (!u || !isSuper()) return;

  if (!confirm(`Are you sure you want to delete ${u.full_name || u.email}?\n\nTheir account will be blocked, personal details anonymised, and historical records retained.`)) return;

  try {
    b.disabled = true;
    await edge("delete_user", { user_id: u.id });
    notify("User account deleted.");
    await userManagement();
  } catch (err) {
    b.disabled = false;
    notify(`Could not delete user: ${err.message}`);
  }
});
    rows.querySelectorAll("[data-email]").forEach(b => b.onclick = async () => {
      const u = users.find(x => x.id === b.dataset.email);
      if (!u) return;
      const entered = prompt(`Enter the correct email address for ${u.full_name || u.email}:`, u.email);
      if (entered === null) return;
      const email = entered.trim().toLowerCase();
if (!email.includes("@") || !email.split("@")[1].includes(".")) return notify("Please enter a valid email address.");
      if (email === u.email.toLowerCase()) return notify("The email address has not changed.");
      if (!confirm(`Change ${u.email} to ${email}? The user may need to confirm the new address.`)) return;
      b.disabled = true;
      try {
        await edge("update_email", { user_id: u.id, email });
        notify(`Email address updated to ${email}.`);
        await userManagement();
      } catch (err) {
        b.disabled = false;
        notify(`Could not update email: ${err.message}`);
      }
    });
    rows.querySelectorAll("[data-reset]").forEach(b => b.onclick = async () => { const u=users.find(x=>x.id===b.dataset.reset); const {error}=await supabase.auth.resetPasswordForEmail(u.email,{redirectTo:`${location.origin}${location.pathname}?reset=1`}); if(error)notify(error.message);else notify(`Password reset email requested for ${u.email}.`); });
    rows.querySelectorAll("[data-status]").forEach(b => b.onclick = async () => { const u=users.find(x=>x.id===b.dataset.status); if(!confirm(`${b.dataset.next === "blocked" ? "Block" : "Restore"} ${u.email}?`))return; try{await edge("set_status",{user_id:u.id,status:b.dataset.next});await userManagement();}catch(e){notify(e.message);} });
  };
  document.querySelector("#user-search").oninput = render; document.querySelector("#role-filter").onchange = render; render();
  document.querySelector("#add-user").onclick = inviteUser;
  const roleAccessButton = document.querySelector("#role-access"); if (roleAccessButton) roleAccessButton.onclick = () => editRolePermissions(users || []);
document.querySelector("#deleted-users").onclick = async () => {
  if (!isSuper()) return;

  const { data: deletedUsers, error } = await supabase
    .from("dgs_profiles")
    .select("id,full_name,email,role,status,deleted_at")
    .not("deleted_at", "is", null)
    .order("deleted_at", { ascending: false });

  if (error) return notify(error.message);

  // Recover the original email (and original name where recorded) from the deletion audit event.
  const deletedIds = (deletedUsers || []).map(user => user.id);
  let deletionAudit = [];
  if (deletedIds.length) {
    const { data: auditRows, error: auditError } = await supabase
      .from("dgs_audit_log")
      .select("target_user_id,target_email,details,created_at")
      .eq("action", "user_deleted")
      .in("target_user_id", deletedIds)
      .order("created_at", { ascending: false });
    if (auditError) return notify(`Could not load original deleted-user details: ${auditError.message}`);
    deletionAudit = auditRows || [];
  }
  const auditByUser = new Map();
  for (const entry of deletionAudit) {
    if (!auditByUser.has(entry.target_user_id)) auditByUser.set(entry.target_user_id, entry);
  }
  const deletedUsersWithOriginalDetails = (deletedUsers || []).map(user => {
    const audit = auditByUser.get(user.id);
    const details = audit?.details || {};
    return {
      ...user,
      originalEmail: audit?.target_email || user.email || "Email not recorded",
      originalName: details.full_name || details.original_name || details.previous_name || ""
    };
  });

  shell(`
    <section class="card">
      <div class="section-heading">
        <h2>Deleted Users</h2>
        <button class="btn" id="back-to-users">Back to Users</button>
      </div>
      <label class="field" style="display:block;max-width:420px;margin:12px 0">
        Search deleted users by name or email
        <input id="deleted-user-search" type="search" placeholder="Search name or email…" autocomplete="off">
      </label>
      <div class="table-wrap">
        <table class="deleted-users-table" style="width:100%;table-layout:fixed;border-collapse:collapse">
          <colgroup>
            <col style="width:20%">
            <col style="width:32%">
            <col style="width:15%">
            <col style="width:15%">
            <col style="width:18%">
          </colgroup>
          <thead>
            <tr>
              <th style="text-align:left;padding:12px 10px">Name</th>
              <th style="text-align:left;padding:12px 10px">Email</th>
              <th style="text-align:left;padding:12px 10px">Previous Role</th>
              <th style="text-align:left;padding:12px 10px">Deleted Date</th>
              <th style="text-align:center;padding:12px 10px">Actions</th>
            </tr>
          </thead>
          <tbody id="deleted-user-rows"></tbody>
        </table>
      </div>
      <p id="deleted-user-empty" class="empty" style="display:none"></p>
    </section>
  `, "Deleted Users");

  document.querySelector("#back-to-users").onclick = userManagement;

  const deletedRows = document.querySelector("#deleted-user-rows");
  const deletedSearch = document.querySelector("#deleted-user-search");
  const deletedEmpty = document.querySelector("#deleted-user-empty");
  const renderDeletedUsers = () => {
    const query = deletedSearch.value.trim().toLowerCase();
    const filteredUsers = deletedUsersWithOriginalDetails.filter(user =>
      `${user.originalName} ${user.full_name || ""} ${user.originalEmail}`.toLowerCase().includes(query)
    );
    deletedRows.innerHTML = filteredUsers.map(user => `
      <tr>
        <td style="text-align:left;vertical-align:middle;padding:12px 10px;overflow-wrap:anywhere">${esc(user.originalName || "Name not recorded")}</td>
        <td style="text-align:left;vertical-align:middle;padding:12px 10px;overflow-wrap:anywhere;word-break:break-word">${esc(user.originalEmail)}</td>
        <td style="text-align:left;vertical-align:middle;padding:12px 10px">${esc(user.role)}</td>
        <td style="text-align:left;vertical-align:middle;padding:12px 10px">${user.deleted_at ? new Date(user.deleted_at).toLocaleDateString("en-GB") : ""}</td>
        <td style="text-align:center;vertical-align:middle;padding:12px 10px"><button class="btn primary" data-restore="${user.id}">Restore</button></td>
      </tr>
    `).join("");
    deletedEmpty.style.display = filteredUsers.length ? "none" : "block";
    deletedEmpty.textContent = deletedUsersWithOriginalDetails.length ? "No deleted users match your search." : "No deleted users found.";
    deletedRows.querySelectorAll("[data-restore]").forEach(button => {
      button.onclick = () => restoreDeletedUser(button);
    });
  };
  deletedSearch.oninput = renderDeletedUsers;

  const restoreDeletedUser = async button => {
    const user = deletedUsersWithOriginalDetails.find(item => item.id === button.dataset.restore);
    if (!user) return;

    const fullName = prompt("Enter the user's name to restore:", user.originalName || "");
    if (fullName === null) return;
    if (!fullName.trim()) return notify("Please enter the user's name.");

    if (!confirm(`Restore ${fullName.trim()} (${user.originalEmail})? The original email and previous role will be recovered.`)) return;

    button.disabled = true;
    try {
      await edge("restore_user", { user_id: user.id, full_name: fullName.trim() });
      notify("User restored successfully.");
      await userManagement();
    } catch (error) {
      button.disabled = false;
      notify(`Could not restore user: ${error.message}`);
    }
  };
  renderDeletedUsers();

};
  try { const {data:a,error:ae}=await supabase.from("dgs_audit_log").select("id,action,actor_email,target_email,details,created_at").order("created_at",{ascending:false}).limit(20); if(ae)throw ae; document.querySelector("#audit-rows").innerHTML=a?.length?a.map(x=>`<div class="task-row"><div><b>${esc(x.action)}</b><div class="meta">${esc(x.actor_email)} → ${esc(x.target_email || "system")} · ${new Date(x.created_at).toLocaleString("en-GB")}</div></div></div>`).join(""):'<div class="empty">No audit events recorded yet.</div>'; } catch(e){document.querySelector("#audit-rows").textContent=e.message;}
}
async function inviteUser() {
  const email = prompt("New user's email address:"); if (!email) return;
  const full_name = prompt("User's full name:") || ""; const role = prompt(`Choose role:\n${ROLES.join(", ")}`, "Operator"); if (!ROLES.includes(role)) return notify("Invalid role.");
  try { await edge("invite_user", { email: email.trim().toLowerCase(), full_name, role }); notify("Invitation sent. The user must confirm their email and await approval if required."); userManagement(); } catch(e){notify(e.message);}
}
async function editRolePermissions(users) {
  if (!isSuper()) return;
  const overlay=document.createElement("div");overlay.className="modal-backdrop";
  overlay.innerHTML=`<section class="modal card"><div class="section-heading"><h2>Role permissions</h2><button type="button" class="btn secondary" data-close>Close</button></div>
    <p class="muted">Select one or more roles, then choose Allow or Deny for the modules you want to change. No change keeps each role's own settings.</p>
    <fieldset style="margin:0 0 12px;border:1px solid #d5e1d9;border-radius:8px;padding:10px;min-width:0"><legend>Select roles</legend>
      <label style="display:flex;align-items:center;gap:8px;min-height:40px;width:fit-content;font-weight:600"><input type="checkbox" data-role-all> Select all roles</label>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(125px,100%),1fr));gap:8px">${ROLES.map(role=>`<label class="permission-item" style="min-width:0;margin:0;min-height:42px"><input type="checkbox" data-role-check value="${esc(role)}"> <span style="overflow-wrap:anywhere">${esc(role)}</span></label>`).join("")}</div>
    </fieldset>
    <p class="muted" data-count role="status" aria-live="polite">Select at least one role.</p>
    <form data-role-form><div class="permission-grid" data-modules></div>
    <p class="muted">Protected workspaces retain their role rules. Mixed defaults can be changed together, or left unchanged.</p>
    <label class="permission-item"><input type="checkbox" name="clear_overrides" disabled> Apply to all users in the selected roles, removing individual overrides for the changed modules only</label>
    <p class="muted" data-change-count role="status">0 modules selected for change.</p>
    <div class="modal-actions"><button type="button" class="btn secondary" data-close>Cancel</button><button class="btn primary" type="submit" disabled>Save role permissions</button></div><p class="error" data-error role="alert"></p></form></section>`;
  document.body.append(overlay);
  const roleChecks=[...overlay.querySelectorAll("[data-role-check]")],roleAll=overlay.querySelector("[data-role-all]");
  const form=overlay.querySelector("form"),host=overlay.querySelector("[data-modules]"),error=overlay.querySelector("[data-error]"),submit=form.querySelector("[type=submit]");
  const changes=new Map();let selectedRoles=[],sequence=0,loaded=false,saving=false;
  const close=()=>{if(!saving)overlay.remove();};
  overlay.querySelectorAll("[data-close]").forEach(b=>b.onclick=close);
  function syncRoles(){
    const chosen=new Set(selectedRoles);
    roleChecks.forEach(input=>{input.checked=chosen.has(input.value);});
    roleAll.checked=selectedRoles.length===ROLES.length;
    roleAll.indeterminate=selectedRoles.length>0&&selectedRoles.length<ROLES.length;
    overlay.querySelector("[data-count]").textContent=selectedRoles.length?`${selectedRoles.length} role(s) selected · ${users.filter(u=>chosen.has(u.role)).length} current accounts (including blocked/pending).`:"Select at least one role.";
  }
  function syncSave(){
    submit.disabled=!loaded||!changes.size||saving;
    form.elements.clear_overrides.disabled=submit.disabled;
    overlay.querySelector("[data-change-count]").textContent=`${changes.size} module(s) selected for change.`;
  }
  async function load(){
    const request=++sequence, roles=selectedRoles.slice();
    loaded=false;changes.clear();form.elements.clear_overrides.checked=false;error.textContent="";
    syncRoles();syncSave();
    if(!roles.length){host.innerHTML="";return;}
    host.textContent="Loading current defaults…";
    try{
      const {data,error:err}=await supabase.from("dgs_role_permissions").select("role,app_key,allowed").in("role",roles);
      if(request!==sequence||!overlay.isConnected)return;
      if(err)throw err;
      const defaults=new Map((data||[]).map(r=>[`${r.role}\u0000${r.app_key}`,r.allowed===true]));
      host.innerHTML=APP_LIST.map(([key,label])=>{
        const fixed=roles.map(role=>fixedModuleAccess(role,key));
        if(fixed.some(v=>v!==null)){
          const text=fixed.every(v=>v===true)?"Available":fixed.every(v=>v===false)?"Unavailable":"Varies by role";
          return `<div class="permission-item user-access-fixed"><span>${esc(label)} — ${text} (fixed)</span></div>`;
        }
        const values=roles.map(role=>defaults.get(`${role}\u0000${key}`)===true);
        const allAllowed=values.every(Boolean),allDenied=values.every(v=>!v);
        const current=allAllowed?"Allowed":allDenied?"Denied":"Mixed";
        return `<label class="field" style="margin:4px 0">${esc(label)}<select class="user-access-select" data-bulk-module="${esc(key)}" data-access-tone="${allAllowed?"allow":allDenied?"deny":"mixed"}" data-current-tone="${allAllowed?"allow":allDenied?"deny":"mixed"}"><option value="unchanged" selected>No change — ${current}</option><option value="allow">Allow selected roles</option><option value="deny">Deny selected roles</option></select></label>`;
      }).join("");
      host.querySelectorAll("[data-bulk-module]").forEach(el=>el.onchange=()=>{
        if(!loaded||saving)return;
        if(el.value==="allow"||el.value==="deny")changes.set(el.dataset.bulkModule,el.value==="allow");
        else changes.delete(el.dataset.bulkModule);
        el.dataset.accessTone=el.value==="unchanged"?el.dataset.currentTone:el.value;
        syncSave();
      });
      loaded=true;syncSave();
    }catch(err){
      if(request!==sequence||!overlay.isConnected)return;
      host.innerHTML="";error.textContent=err.message||"Could not load role permissions.";syncSave();
    }
  }
  function chooseRoles(roles){
    if(saving){syncRoles();return;}
    if(changes.size&&!confirm("Changing the selected roles will discard your unsaved module changes. Continue?")){syncRoles();return;}
    selectedRoles=ROLES.filter(r=>roles.includes(r));
    load();
  }
  roleAll.onchange=()=>chooseRoles(roleAll.checked?ROLES:[]);
  roleChecks.forEach(input=>input.onchange=()=>chooseRoles(roleChecks.filter(c=>c.checked).map(c=>c.value)));
  form.onsubmit=async e=>{
    e.preventDefault();if(saving||!loaded||!selectedRoles.length||!changes.size)return;
    const roles=selectedRoles.slice(),reset=form.elements.clear_overrides.checked;
    const p_changes=[...changes].map(([app_key,allowed])=>({app_key,allowed}));
    const confirmation=`Apply ${p_changes.length} module change(s) to ${roles.length} selected role(s): ${roles.join(", ")}?${reset?" Individual overrides for these changed modules will be removed.":" Individual overrides and all unchanged modules will be retained."}`;
    if(!confirm(confirmation))return;
    saving=true;syncSave();roleAll.disabled=true;roleChecks.forEach(c=>c.disabled=true);
    const selects=[...host.querySelectorAll("[data-bulk-module]")];selects.forEach(el=>el.disabled=true);
    error.textContent="Saving…";
    try{
      const {error:err}=await supabase.rpc("dgs_save_role_permissions_bulk_v8365",{p_roles:roles,p_changes,p_clear_overrides:reset});
      if(err)throw err;
      overlay.remove();notify(`Role permissions saved for ${roles.length} role(s). Users will see changes when they refresh or sign in again.`);
      try{permissions=await getPermissions();await userManagement();}catch(refreshError){notify("Saved, but the workspace could not refresh: "+refreshError.message);}
    }catch(err){error.textContent=err.message||"Could not save role permissions.";}
    finally{saving=false;roleAll.disabled=false;roleChecks.forEach(c=>c.disabled=false);selects.forEach(el=>el.disabled=false);syncSave();}
  };
  syncRoles();syncSave();
}
async function editUser(user) {
  if (!user) return;
  if (user.role === "Super Admin" && !isSuper()) return notify("Only a Super Admin can modify a Super Admin account.");
  const [{data: rolePerms,error:rpErr},{data:userPerms,error:upErr}] = await Promise.all([
    supabase.from("dgs_role_permissions").select("role,app_key,allowed"),
    supabase.from("dgs_user_permissions").select("app_key,allowed").eq("user_id",user.id)
  ]);
  if (rpErr || upErr) return notify((rpErr || upErr).message);
  const overrides=Object.fromEntries((userPerms||[]).map(x=>[x.app_key,x.allowed?"allow":"deny"]));
  const defaultsFor=(role,key)=>(rolePerms||[]).some(x=>x.role===role&&x.app_key===key&&x.allowed===true);
  const roleOptions = ROLES.filter(r => isSuper() || r !== "Super Admin");
  const overlay = document.createElement("div"); overlay.className="modal-backdrop";
  overlay.innerHTML = `<section class="modal card"><div class="section-heading"><h2>Edit user access</h2><button type="button" class="btn secondary" id="close-edit">Close</button></div>
    <form id="edit-user-form"><label class="field">Full name<input name="full_name" value="${esc(user.full_name || "")}" required></label><label class="field">Company<input name="company" value="${esc(user.company || "")}" placeholder="Enter employer / company"></label><label class="field">Role<select name="role">${roleOptions.map(r=>`<option ${r===user.role?"selected":""}>${esc(r)}</option>`).join("")}</select></label>
    <h3>Application access</h3><p class="muted">Use role default follows future changes to the role. Allow and Deny are personal exceptions. Existing personal settings are retained unless you change them.</p>
    <button type="button" class="btn secondary" data-inherit>Use role defaults for all configurable modules</button><div class="permission-grid" data-modules></div>
    <div class="modal-actions"><button type="button" class="btn secondary" id="cancel-edit">Cancel</button><button class="btn primary" type="submit">Save permissions</button></div><p class="error" id="edit-error" role="status"></p></form></section>`;
  document.body.append(overlay);
  const form=overlay.querySelector("form"), roleSelect=form.elements.role, modules=overlay.querySelector("[data-modules]"), error=overlay.querySelector("#edit-error"), submit=form.querySelector("[type=submit]");
  let saving=false;
  const close=()=>{if(!saving)overlay.remove();};
  overlay.querySelector("#close-edit").onclick=close;overlay.querySelector("#cancel-edit").onclick=close;
  function renderModules(){
    const role=roleSelect.value;
    modules.innerHTML=APP_LIST.map(([key,label])=>{
      const fixed=fixedModuleAccess(role,key);
      if(fixed!==null)return `<div class="permission-item user-access-fixed"><span>${esc(label)} — ${fixed?"Available":"Unavailable"} (fixed)</span></div>`;
      const v=overrides[key]||"inherit";
      const tone=v==="inherit"?(defaultsFor(role,key)?"allow":"deny"):v;
      return `<label class="field" style="margin:4px 0">${esc(label)}<select class="user-access-select" data-module="${key}" data-access-tone="${tone}"><option value="inherit" ${v==="inherit"?"selected":""}>Use role default (${defaultsFor(role,key)?"Allow":"Deny"})</option><option value="allow" ${v==="allow"?"selected":""}>Allow</option><option value="deny" ${v==="deny"?"selected":""}>Deny</option></select></label>`;
    }).join("");
    modules.querySelectorAll("[data-module]").forEach(el=>el.onchange=()=>{
      overrides[el.dataset.module]=el.value;
      el.dataset.accessTone=el.value==="inherit"?(defaultsFor(roleSelect.value,el.dataset.module)?"allow":"deny"):el.value;
    });
  }
  roleSelect.onchange=renderModules;
  form.querySelector("[data-inherit]").onclick=()=>{for(const [key] of editableModules)overrides[key]="inherit";renderModules();};
  renderModules();
  form.onsubmit=async e=>{
    e.preventDefault();if(saving)return;
    const fd=new FormData(form),role=String(fd.get("role"));
    if(role==="Super Admin"&&!isSuper())return error.textContent="Only a Super Admin can assign this role.";
    const values=editableModules.filter(([key])=>fixedModuleAccess(role,key)===null&&["allow","deny"].includes(overrides[key])).map(([app_key])=>({app_key,allowed:overrides[app_key]==="allow"}));
    saving=true;submit.disabled=true;error.textContent="Saving…";
    try{
      const {error:err}=await supabase.rpc("dgs_save_user_permissions_v8365",{p_user_id:user.id,p_role:role,p_full_name:String(fd.get("full_name")),p_company:String(fd.get("company")),p_permissions:values});
      if(err)throw err;
      overlay.remove();
      try{if(user.id===profile.id){profile=await getProfile(profile.id);permissions=await getPermissions();}await userManagement();}catch(refreshError){notify("Saved, but the workspace could not refresh: "+refreshError.message);}
    }catch(err){error.textContent=err.message;}
    finally{saving=false;submit.disabled=false;}
  };
}
async function handbookModule() {
  currentSection = "handbook";
  let { data: revisions, error: revError } = await supabase.from("dgs_handbook_revisions")
    .select("id,revision_number,title,issue_date,revision_notes,storage_path,is_current,published_at")
    .order("published_at", { ascending: false });
  if (revError) return shell(`<section class="card error">${esc(revError.message)}</section>`, "Company Handbook");

  const { data: assignments, error: assignError } = await supabase.from("dgs_handbook_assignments")
    .select("id,revision_id,user_id,task_id,due_date,status,assigned_at")
    .eq("user_id", profile.id).order("assigned_at", { ascending: false });
  if (assignError) return shell(`<section class="card error">${esc(assignError.message)}</section>`, "Company Handbook");

  const { data: acknowledgements, error: ackError } = await supabase.from("dgs_handbook_acknowledgements")
    .select("assignment_id,revision_id,acknowledged_at").eq("user_id", profile.id);
  if (ackError) return shell(`<section class="card error">${esc(ackError.message)}</section>`, "Company Handbook");

  const ackByAssignment = new Map((acknowledgements || []).map(a => [a.assignment_id, a]));
  const currentRevision = (revisions || []).find(r => r.is_current);
  const openAssignments = (assignments || []).filter(a => a.revision_id===currentRevision?.id && a.status!=="Completed" && !ackByAssignment.has(a.id));
  const assignmentRows = (assignments || []).map(a => {
    const rev = (revisions || []).find(r => r.id === a.revision_id);
    const ack = ackByAssignment.get(a.id);
    const superseded=!!rev&&!rev.is_current;
    const label=ack?"Completed":superseded?"Superseded – not acknowledged":a.status==="Completed"?"Completed":"Outstanding";
    const tone=ack||a.status==="Completed"?"active-status":superseded?"":"pending-status";
    return `<div class="task-row"><div><b>${esc(rev?.title || "DGS Company Handbook")} – Revision ${esc(rev?.revision_number || "Unknown")}</b><div class="meta">Due ${esc(a.due_date)}${ack ? ` · Confirmed ${new Date(ack.acknowledged_at).toLocaleString("en-GB")}` : ""}</div></div><span class="status ${tone}">${esc(label)}</span></div>`;
  }).join("");

  const adminPanel = isAdmin() ? `<section class="card"><h2>Publish a new revision</h2><p class="muted">Publishing makes this the latest handbook, replaces older reading reminders and creates a mandatory reading task and notification for every active non-client employee. Previous acknowledgements are retained.</p>
    <form id="handbook-publish-form">
      <div class="filters"><label class="field">Revision number<input name="revision_number" placeholder="e.g. 05" required></label><label class="field">Issue date<input name="issue_date" type="date" required></label><label class="field">Acknowledgement due date<input name="due_date" type="date" required></label></div>
      <label class="field">Revision notes<textarea name="revision_notes" rows="3" placeholder="Summarise the changes in this revision"></textarea></label>
      <label class="field">Handbook PDF<input name="pdf" type="file" accept="application/pdf,.pdf" required></label>
      <button class="btn primary" type="submit">Upload and publish revision</button><p class="error" id="handbook-publish-error"></p>
    </form></section>
    <section class="card"><h2>Company-wide acknowledgement report</h2><p class="muted">Progress for the current published revision.</p><div id="handbook-report">Loading report…</div></section>` : "";

  shell(`<section class="card"><div class="section-heading"><h2>Latest handbook</h2>${currentRevision ? `<span class="status active-status">Revision ${esc(currentRevision.revision_number)}</span>` : ""}</div>
    ${currentRevision ? `<p><b>${esc(currentRevision.title)}</b> · Issued ${esc(currentRevision.issue_date)}</p><p class="muted">${esc(currentRevision.revision_notes || "No revision notes provided.")}</p><button class="btn primary" id="open-current-handbook">Open latest handbook PDF</button>` : '<div class="empty">No handbook has been published yet.</div>'}
    <p class="muted">Always use the latest published revision. Earlier revisions are retained for audit purposes.</p></section>
    <section class="card"><h2>My handbook reading tasks</h2>${assignmentRows || '<div class="empty">You have no handbook reading tasks.</div>'}</section>${adminPanel}`, "Company Handbook");

  document.querySelector("#open-current-handbook")?.addEventListener("click", async () => {
    try {
      const { data, error } = await supabase.storage.from("dgs-handbook").createSignedUrl(currentRevision.storage_path, 300);
      if (error) throw error;
      window.open(data.signedUrl, "_blank", "noopener");
    } catch (e) { notify(`Could not open handbook: ${e.message}`); }
  });

  if (openAssignments.length) {
    const latestTask = openAssignments[0];
    const latestRev = (revisions || []).find(r => r.id === latestTask.revision_id);
    if (latestRev) {
      const taskCard = document.createElement("section");
      taskCard.className = "card action-required-card";
      taskCard.id = "handbook-action-required";
      taskCard.innerHTML = `<h2>Action required</h2><p>You must read DGS Company Handbook Revision ${esc(latestRev.revision_number)} and confirm that you have read and understood it.</p><p class="muted">Due: ${esc(latestTask.due_date)}</p><label class="permission-item"><input type="checkbox" id="handbook-confirm-check"> <span>I confirm that I have read and understood this revision of the DGS Company Handbook.</span></label><button class="btn danger" id="handbook-acknowledge" disabled>Confirm I have read the handbook</button><p class="error" id="handbook-ack-error"></p>`;
      const tasksCard = [...document.querySelectorAll(".page .card")].find(c => c.textContent.includes("My handbook reading tasks"));
      tasksCard?.after(taskCard);
      const checkbox = taskCard.querySelector("#handbook-confirm-check");
      const button = taskCard.querySelector("#handbook-acknowledge");
      checkbox.onchange = () => button.disabled = !checkbox.checked;
      button.onclick = async () => {
        button.disabled = true; button.textContent = "Saving confirmation…";
        try {
          await edge("acknowledge_handbook", { revision_id: latestRev.id });
          notify("Your handbook acknowledgement has been recorded.");
          await handbookModule();
        } catch (e) {
          taskCard.querySelector("#handbook-ack-error").textContent = e.message;
          button.disabled = false; button.textContent = "Confirm I have read the handbook";
        }
      };
    }
  }

  if (isAdmin() && currentRevision) {
    const { data: reportRows, error: reportError } = await supabase.from("dgs_handbook_assignments")
      .select("id,user_id,due_date,status,assigned_at").eq("revision_id", currentRevision.id);
    if (reportError) document.querySelector("#handbook-report").textContent = reportError.message;
    else {
      const ids = (reportRows || []).map(r => r.user_id);
      const { data: people, error: peopleError } = await supabase.from("dgs_profiles").select("id,full_name,email").in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
      if (peopleError) document.querySelector("#handbook-report").textContent = peopleError.message;
      else {
        const byId = new Map((people || []).map(p => [p.id,p]));
        const completedIds = new Set((acknowledgements || []).filter(a => a.revision_id === currentRevision.id).map(a => a.assignment_id));
        const { data: allAcks, error: allAckError } = await supabase.from("dgs_handbook_acknowledgements").select("assignment_id,acknowledged_at").eq("revision_id", currentRevision.id);
        if (allAckError) document.querySelector("#handbook-report").textContent = allAckError.message;
        else {
          const done = new Map((allAcks || []).map(a => [a.assignment_id,a.acknowledged_at]));
          const completed = (reportRows || []).filter(r => done.has(r.id)).length;
          const total = (reportRows || []).length;
          document.querySelector("#handbook-report").innerHTML = `<p><b>${completed} of ${total}</b> employees have acknowledged this revision.</p><div class="task-list">${(reportRows || []).map(r => { const p=byId.get(r.user_id); return `<div class="task-row"><div><b>${esc(p?.full_name || p?.email || "Unknown user")}</b><div class="meta">${done.has(r.id) ? `Confirmed ${new Date(done.get(r.id)).toLocaleString("en-GB")}` : `Due ${esc(r.due_date)}`}</div></div><span class="status ${done.has(r.id) ? "active-status" : "pending-status"}">${done.has(r.id) ? "Completed" : "Outstanding"}</span></div>`; }).join("") || '<div class="empty">No employees were assigned.</div>'}</div>`;
        }
      }
    }
  }

  document.querySelector("#handbook-publish-form")?.addEventListener("submit", async e => {
    e.preventDefault();
    const form = e.currentTarget, fd = new FormData(form), file = fd.get("pdf");
    const errBox = document.querySelector("#handbook-publish-error");
    if (!(file instanceof File) || !file.size) return errBox.textContent = "Choose a PDF file.";
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) return errBox.textContent = "Only PDF files are allowed.";
    if (file.size > 50 * 1024 * 1024) return errBox.textContent = "The PDF must be 50 MB or smaller.";
    const revision = String(fd.get("revision_number")).trim();
    const storagePath = `${crypto.randomUUID()}/${file.name.replace(/[^A-Za-z0-9._-]/g, "_")}`;
    const submit = form.querySelector("button[type=submit]");
    submit.disabled = true; submit.textContent = "Uploading and publishing…"; errBox.textContent = "";
    try {
      const { error: uploadError } = await supabase.storage.from("dgs-handbook").upload(storagePath, file, { contentType: "application/pdf", upsert: false });
      if (uploadError) throw uploadError;
      try {
        await edge("publish_handbook", {
          revision_number: revision,
          issue_date: String(fd.get("issue_date")),
          due_date: String(fd.get("due_date")),
          revision_notes: String(fd.get("revision_notes") || ""),
          storage_path: storagePath
        });
      } catch (publishError) {
        await supabase.storage.from("dgs-handbook").remove([storagePath]);
        throw publishError;
      }
      notify(`DGS Company Handbook Revision ${revision} has been published. Reading tasks and notifications have been created.`);
      await handbookModule();
    } catch (err) {
      errBox.textContent = err.message;
      submit.disabled = false; submit.textContent = "Upload and publish revision";
    }
  });
}


async function downloadCompletedToolboxTalk(sessionId, button) {
  const originalLabel = button?.textContent || "Download signed PDF";
  if (button) { button.disabled = true; button.textContent = "Preparing PDF…"; }
  try {
    const { data: sessionRow, error: sessionError } = await supabase
      .from("dgs_toolbox_tbt_sessions")
      .select("id,toolbox_talk_id,site_name,delivered_on,deliverer_name,deliverer_signature_path,deliverer_signed_at,submitted_at")
      .eq("id", sessionId).single();
    if (sessionError) throw sessionError;
    if (!sessionRow.submitted_at) throw new Error("This Toolbox Talk has not been signed off yet.");

    const [{ data: talk, error: talkError }, { data: attendees, error: attendeesError }] = await Promise.all([
      supabase.from("dgs_toolbox_talks").select("reference,title,revision,storage_path,status").eq("id", sessionRow.toolbox_talk_id).single(),
      supabase.from("dgs_toolbox_tbt_attendees").select("attendee_name,company,signature_path").eq("session_id", sessionId).order("row_number")
    ]);
    if (talkError) throw talkError;
    if (attendeesError) throw attendeesError;
    if (!talk?.storage_path) throw new Error("The original Toolbox Talk PDF could not be located.");

    // Generate short-lived asset URLs server-side. This avoids browser Storage RLS
    // returning "Object not found" for valid signature objects during PDF assembly.
    const assets = await edge("get_toolbox_pdf_assets", { session_id: sessionId });
    let mergedPdf;
    if (String(talk.reference || "").startsWith("ONE-OFF-")) {
      // One-off talks have no library PDF; create a signed attendance-record PDF.
      mergedPdf = await PDFDocument.create();
    } else {
      if (!assets.original_url) throw new Error("The original Toolbox Talk PDF could not be located.");
      const originalResponse = await fetch(assets.original_url);
      if (!originalResponse.ok) throw new Error(`Could not retrieve the original Toolbox Talk PDF (HTTP ${originalResponse.status}).`);
      const originalBlob = await originalResponse.blob();
      mergedPdf = await PDFDocument.load(await originalBlob.arrayBuffer());
    }
    const font = await mergedPdf.embedFont(StandardFonts.Helvetica);
    const boldFont = await mergedPdf.embedFont(StandardFonts.HelveticaBold);
    const pageWidth = 595.28, pageHeight = 841.89, margin = 48;
    let page = mergedPdf.addPage([pageWidth, pageHeight]);
    let y = pageHeight - margin;
    const drawText = (text, x, size=10, bold=false, color=rgb(0.12,0.16,0.18)) => {
      page.drawText(String(text ?? "").replace(/[^\x20-\x7E£]/g, "-"), { x, y, size, font: bold ? boldFont : font, color, maxWidth: pageWidth - margin - x });
    };
    const line = () => { page.drawLine({ start:{x:margin,y:y-7}, end:{x:pageWidth-margin,y:y-7}, thickness:0.7, color:rgb(0.82,0.85,0.86) }); y -= 20; };
    drawText(String(talk.reference || "").startsWith("ONE-OFF-") ? "DGS - ONE-OFF TOOLBOX TALK RECORD" : "DGS - COMPLETED TOOLBOX TALK RECORD", margin, 16, true); y -= 30;
    drawText(`${String(talk.reference || "").startsWith("ONE-OFF-") ? "One-off TBT" : (talk.reference || "TBT")} - ${talk.title || "Toolbox Talk"}`, margin, 13, true); y -= 22;
    if (!String(talk.reference || "").startsWith("ONE-OFF-")) { drawText(`Revision: ${talk.revision || "-"}`, margin, 10); y -= 17; }
    drawText(`Site / project: ${sessionRow.site_name || "-"}`, margin, 10); y -= 17;
    drawText(`Delivered on: ${sessionRow.delivered_on || "-"}`, margin, 10); y -= 17;
    drawText(`Deliverer: ${sessionRow.deliverer_name || "-"}`, margin, 10); y -= 17;
    const signedAt = sessionRow.deliverer_signed_at ? new Date(sessionRow.deliverer_signed_at).toLocaleString("en-GB") : (sessionRow.submitted_at ? new Date(sessionRow.submitted_at).toLocaleString("en-GB") : "-");
    drawText(`Signed off: ${signedAt}`, margin, 10); y -= 20; line();
    drawText("ATTENDANCE REGISTER", margin, 12, true); y -= 25;

    const attendeeAssetByPath = new Map((assets.attendee_signatures || []).map(item => [item.path, item.url]));
    const loadSignature = async path => {
      if (!path) return null;
      const signedUrl = path === sessionRow.deliverer_signature_path
        ? assets.deliverer_signature_url
        : attendeeAssetByPath.get(path);
      if (!signedUrl) throw new Error(`A signature download link could not be created for ${path.split('/').pop()}.`);
      const response = await fetch(signedUrl);
      if (!response.ok) throw new Error(`Could not retrieve signature ${path.split('/').pop()} (HTTP ${response.status}).`);
      return mergedPdf.embedPng(await response.arrayBuffer());
    };
    for (let i=0; i<(attendees || []).length; i++) {
      const attendee = attendees[i];
      if (y < 150) { page = mergedPdf.addPage([pageWidth,pageHeight]); y = pageHeight-margin; }
      drawText(`${i+1}. ${attendee.attendee_name || "Unnamed attendee"}`, margin, 11, true); y -= 16;
      drawText(`Company: ${attendee.company || "-"}`, margin+12, 9); y -= 15;
      const sig = await loadSignature(attendee.signature_path);
      if (sig) {
        const dims = sig.scale(Math.min(220/sig.width, 58/sig.height, 1));
        page.drawImage(sig, { x:margin+12, y:y-dims.height, width:dims.width, height:dims.height });
        y -= Math.max(dims.height, 48) + 12;
      } else { drawText("Signature: not available", margin+12, 9); y -= 28; }
      line();
    }
    if (sessionRow.deliverer_signature_path) {
      if (y < 125) { page = mergedPdf.addPage([pageWidth,pageHeight]); y = pageHeight-margin; }
      drawText("DELIVERER SIGNATURE", margin, 11, true); y -= 18;
      const sig = await loadSignature(sessionRow.deliverer_signature_path);
      if (sig) {
        const dims = sig.scale(Math.min(260/sig.width, 65/sig.height, 1));
        page.drawImage(sig, { x:margin, y:y-dims.height, width:dims.width, height:dims.height });
        y -= dims.height + 12;
      }
      drawText(`Name: ${sessionRow.deliverer_name || "-"}`, margin, 9); y -= 15;
      drawText(`Date: ${signedAt}`, margin, 9);
    }
    const bytes = await mergedPdf.save();
    const safe = `${talk.reference || "TBT"}_${sessionRow.site_name || "Site"}_${sessionRow.delivered_on || "Completed"}`.replace(/[^A-Za-z0-9_-]+/g,"_");
    const url = URL.createObjectURL(new Blob([bytes], { type:"application/pdf" }));
    const link = document.createElement("a"); link.href=url; link.download=`${safe}_signed.pdf`; document.body.append(link); link.click(); link.remove();
    setTimeout(()=>URL.revokeObjectURL(url), 30000);
  } catch (error) {
    notify(`Could not create the completed Toolbox Talk PDF: ${error.message}`);
  } finally {
    if (button) { button.disabled = false; button.textContent = originalLabel; }
  }
}

async function toolboxTalksModule() {
  currentSection = "toolbox_talks";
  const admin = ["Super Admin", "Admin", "Health & Safety"].includes(profile.role);
  const supervisor = ["Super Admin", "Admin", "Health & Safety", "Manager", "Ops Manager", "Supervisor", "Engineer"].includes(profile.role);
  const [{ data: talks, error: talksError }, { data: myTasks, error: tasksError }, { data: mySessions, error: sessionsError }] = await Promise.all([
    supabase.from("dgs_toolbox_talks").select("id,reference,title,revision,revision_date,review_date,storage_path,status,created_at").order("created_at", { ascending: false }),
    supabase.from("dgs_toolbox_tbt_tasks").select("id,batch_id,status,completed_at,completed_session_id,created_at").eq("user_id", profile.id).order("created_at", { ascending: false }),
    supabase.from("dgs_toolbox_tbt_sessions").select("id,batch_id,toolbox_talk_id,site_name,delivered_on,submitted_at,created_at,supervisor_id").order("created_at", { ascending: false })
  ]);
  let permanentSites = [];
  if (admin) { try { const siteResult = await edge("list_tbt_sites"); permanentSites = sortedDropdown(siteResult.sites, site => site.site_name); } catch (siteError) { console.warn("TBT site register:", siteError.message); } }
  if (talksError) return shell(`<section class="card error">${esc(talksError.message)}</section>`, "Toolbox Talks");
  if (tasksError) console.warn("Toolbox task load:", tasksError.message);
  if (sessionsError) console.warn("Toolbox sign-off load:", sessionsError.message);
  const activeTalks = (talks || []).filter(t => t.status === "active").sort(compareTalks);
  const talkById = new Map((talks || []).map(t => [t.id, t]));
  const taskRows = myTasks || [];
  const batchIds = [...new Set(taskRows.map(t => t.batch_id))];
  let batches = [];
  if (batchIds.length || supervisor || admin) {
    let batchQuery = supabase.from("dgs_toolbox_tbt_batches").select("id,toolbox_talk_id,site_name,due_date,deliverer_id,created_at").order("created_at", { ascending: false }).limit(300);
    if (!supervisor && !admin && batchIds.length) batchQuery = batchQuery.in("id", batchIds);
    const { data, error } = await batchQuery;
    if (error) console.warn(error); else batches = data || [];
  }
  const batchById = new Map(batches.map(b => [b.id, b]));
  const outstanding = taskRows.filter(t => t.status === "outstanding");
  const completed = taskRows.filter(t => t.status === "completed");
  // User selection is searched server-side so Supabase's default row cap cannot
  // hide profiles beyond the first page. Only a small matching result set is sent.
  const users = [];
  if (admin) {
    // Populate the assignment picker across all pages, not only Supabase's
    // first default result window. Attendee lookup itself is server searched.
    for (let from = 0; ; from += 1000) {
      const { data: page, error: pageError } = await supabase.from("dgs_profiles")
        .select("id,full_name,email,role,status,company")
        .eq("status", "active").is("deleted_at", null)
        .order("full_name").range(from, from + 999);
      if (pageError) { console.warn("Toolbox user list:", pageError.message); break; }
      users.push(...(page || []));
      if (!page || page.length < 1000) break;
    }
  }
  const roleOptions = ROLES.filter(r => r !== "Super Admin" && r !== "Admin");
  const allDelivererSessions = mySessions || [];
  const pendingSignoffs = [...new Map(allDelivererSessions.filter(s => !s.submitted_at).map(s => [s.batch_id || s.id, s])).values()];
  const completedBatchIds = new Set(allDelivererSessions.filter(s => s.submitted_at).map(s => s.batch_id));
  const myOutstandingBatchIds = new Set(outstanding.map(t => t.batch_id));
  const pendingByBatch = new Map(pendingSignoffs.map(s => [s.batch_id, s]));
  const visiblePendingSignoffs = pendingSignoffs.filter(s => !supervisor || String(talkById.get(s.toolbox_talk_id)?.reference || "").startsWith("ONE-OFF-"));
  const libraryChoices = []; const seenLibraryKeys = new Set();
  for (const talk of (talks || []).filter(t => !String(t.reference || "").startsWith("ONE-OFF-"))) { const key = `${String(talk.reference||"").trim().toLowerCase()}|${String(talk.revision||"").trim().toLowerCase()}`; if (!seenLibraryKeys.has(key)) { seenLibraryKeys.add(key); libraryChoices.push(talk); } }
  const talksHtml = libraryChoices.sort(compareTalks).map(t => `<option value="${t.id}">${esc(t.reference)} – ${esc(t.title)} (Rev ${esc(t.revision)}) · ${esc(t.status)}</option>`).join("");
  const taskHtml = supervisor
    ? batches.filter(b => !completedBatchIds.has(b.id) && (admin || myOutstandingBatchIds.has(b.id))).map(b => {
        const t = talkById.get(b.toolbox_talk_id);
        const pending = pendingByBatch.get(b.id);
        const canSign = pending && (admin || pending.supervisor_id === profile.id);
        const action = canSign
          ? `<button class="btn primary" data-tbt-signoff="${pending.id}">Sign off</button>`
          : pending
            ? `<span class="status pending-status">Awaiting sign-off</span>`
            : `<button class="btn secondary" data-tbt-record="${b.id}">Record attendance</button>`;
        return `<div class="task-row"><div><b>${esc(t?.reference || "TBT")} – ${esc(t?.title || "Toolbox Talk")}</b><div class="meta">${esc(b.site_name || "Site not recorded")}${b.due_date ? ` · Due ${esc(b.due_date)}` : ""}</div></div><div class="row-actions"><span class="status pending-status">${pending ? "Sign-off required" : "Outstanding"}</span>${t?.storage_path ? `<button class="btn secondary" data-tbt-task-open="${t.id}">Open PDF</button>` : ""}${action}${admin ? `<button class="btn danger" data-tbt-remove-assignment="${b.id}">Remove task</button>` : ""}</div></div>`;
      }).join("")
    : outstanding.map(t => {
        const b = batchById.get(t.batch_id), talk = talkById.get(b?.toolbox_talk_id);
        return `<div class="task-row"><div><b>${esc(talk?.reference || "TBT")} – ${esc(talk?.title || "Toolbox Talk")}</b><div class="meta">${esc(b?.site_name || "Site not recorded")}${b?.due_date ? ` · Due ${esc(b.due_date)}` : ""}</div></div><div class="row-actions"><span class="status pending-status">Outstanding</span>${talk?.storage_path ? `<button class="btn secondary" data-tbt-task-open="${talk.id}">Open PDF</button>` : ""}</div></div>`;
      }).join("");
  shell(`
    <section class="card"><div class="section-heading"><h2>My required Toolbox Talks</h2><span class="status ${outstanding.length ? "pending-status" : "active-status"}">${outstanding.length} outstanding</span></div>${taskHtml || '<div class="empty">You have no outstanding Toolbox Talk tasks.</div>'}<p class="muted">Each site task is completed only after its attendance record is submitted and signed by the person recording it.</p></section>
    ${visiblePendingSignoffs.length ? `<section class="card"><h2>Awaiting your deliverer sign-off</h2>${visiblePendingSignoffs.map(s=>{const t=talkById.get(s.toolbox_talk_id);const oneOff=String(t?.reference||"").startsWith("ONE-OFF-");return `<div class="task-row"><div><b>${esc(oneOff ? "One-off TBT" : (t?.reference || "TBT"))} – ${esc(t?.title || "Toolbox Talk")}</b><div class="meta">${esc(s.site_name)} · Delivered ${esc(s.delivered_on)}</div></div><button class="btn primary" data-tbt-signoff="${s.id}">Sign off</button></div>`;}).join("")}</section>` : ""}
    <section class="card"><h2>Toolbox Talk Library</h2><div class="filters"><label class="field">Select a Toolbox Talk<select id="tbt-library-select"><option value="">Select a talk from the library</option>${talksHtml}</select></label><div class="field"><b>Actions</b><div class="row-actions"><button class="btn primary" id="tbt-library-open" type="button" disabled>Open PDF</button>${admin ? '<button class="btn danger" id="tbt-library-archive" type="button" disabled>Archive</button>' : ''}</div><small class="muted" id="tbt-library-details">Select a talk to view its details and available actions.</small></div></div></section>
    ${admin ? `<section class="card"><h2>Upload a Toolbox Talk</h2><form id="tbt-upload-form"><div class="filters"><label class="field">Reference<input name="reference" placeholder="e.g. TBT99" required></label><label class="field">Title<input name="title" required></label><label class="field">Revision<input name="revision" value="1" required></label></div><div class="filters"><label class="field">Revision date<input name="revision_date" type="date"></label><label class="field">Review date<input name="review_date" type="date"></label></div><label class="field">Toolbox Talk PDF<input name="pdf" type="file" accept="application/pdf,.pdf" required></label><button class="btn primary" type="submit">Upload to library</button><p class="error" id="tbt-upload-error"></p></form><p class="muted">Uploading or updating a talk does not send notifications to users.</p></section>
    <section class="card"><h2>Assign a Toolbox Talk</h2><form id="tbt-assign-form"><label class="field">Toolbox Talk<select name="toolbox_talk_id" required><option value="">Select a talk</option>${activeTalks.map(t=>`<option value="${t.id}">${esc(t.reference)} – ${esc(t.title)} (Rev ${esc(t.revision)})</option>`).join("")}</select></label><div class="filters"><div class="field"><b>Sites / projects</b><details class="tbt-site-picker"><summary id="tbt-site-summary">Select one or more sites</summary><div id="tbt-site-options" class="card" style="margin-top:6px;max-height:260px;overflow:auto;padding:10px"><input id="tbt-site-search" type="search" placeholder="Search sites / projects" style="width:100%;margin-bottom:8px">${permanentSites.map(site=>`<label class="permission-item" data-site-option><input type="checkbox" name="site_names" value="${esc(site.site_name)}"> ${esc(site.site_name)}</label>`).join("") || '<p class="muted">No sites saved yet. Add your first site below.</p>'}${isAdmin() ? '<div class="filters" style="margin-top:8px"><input id="tbt-new-site" placeholder="Enter a new site name"><button type="button" class="btn secondary" id="tbt-add-site">Add site</button></div>' : ''}</div></details><small class="muted">Each selected site creates a separate assignment shared by all selected users.</small></div><label class="field">Due date<input name="due_date" type="date"></label></div><p class="muted">Select users and/or roles. Each selected active user receives an outstanding task.</p><div class="filters"><div class="field"><b>Assign by role</b><details class="tbt-assignment-picker"><summary id="tbt-role-summary">Select roles</summary><div id="tbt-role-options" class="card" style="margin-top:6px;max-height:240px;overflow:auto;padding:10px"><input id="tbt-role-search" type="search" placeholder="Search roles" style="width:100%;margin-bottom:8px">${roleOptions.map(r=>`<label class="permission-item" data-role-option><input type="checkbox" name="roles" value="${esc(r)}"> ${esc(r)}</label>`).join("")}</div></details></div><div class="field"><b>Assign individual users</b><details class="tbt-assignment-picker"><summary id="tbt-user-summary">Select individual users</summary><div id="tbt-user-options" class="card" style="margin-top:6px;max-height:240px;overflow:auto;padding:10px"><input id="tbt-user-search" type="search" placeholder="Search users by name, email or role" style="width:100%;margin-bottom:8px">${sortedDropdown(users, u => u.full_name || u.email).map(u=>`<label class="permission-item" data-user-option><input type="checkbox" name="user_ids" value="${u.id}"> ${esc(u.full_name || u.email)} – ${esc(u.role)}</label>`).join("") || '<p class="muted">No active users found.</p>'}</div></details></div></div><button class="btn primary" type="submit">Create assignment</button><p class="error" id="tbt-assign-error"></p></form></section>` : ""}
    ${supervisor ? `<section class="card"><div class="section-heading"><h2>One-off Toolbox Talk</h2><button class="btn primary" type="button" id="tbt-open-oneoff">Start one-off TBT</button></div><p class="muted">Deliver a Toolbox Talk that is not in the library. Enter its title, record attendees and complete the usual sign-off. No library item or user tasks will be created.</p><div id="tbt-oneoff-panel" style="display:none"><form id="tbt-oneoff-form"><label class="field">Toolbox Talk title<input name="title" maxlength="200" required placeholder="Enter the Toolbox Talk title"></label><div class="filters"><label class="field">Site / project<input name="site_name" maxlength="160" required placeholder="Enter site / project"></label><label class="field">Delivered on<input name="delivered_on" type="date" value="${new Date().toISOString().slice(0,10)}" required></label></div><div id="tbt-oneoff-attendee-rows"></div><button class="btn secondary" type="button" id="tbt-oneoff-add-attendee">+ Add attendee</button><p class="muted">Enter each attendee's name and company, then capture their signature. Registered DGS users can be searched; external attendees can be entered manually.</p><div class="row-actions"><button class="btn primary" type="submit">Save attendance for sign-off</button><button class="btn" type="button" id="tbt-oneoff-close">Cancel</button></div><p class="error" id="tbt-oneoff-error"></p></form></div></section>` : ""}
    ${supervisor ? `<section class="card" id="tbt-attendance-panel" style="display:none"><div class="section-heading"><h2>Record attendance</h2><button class="btn secondary" type="button" id="tbt-attendance-close">Close</button></div><form id="tbt-attendance-form"><label class="field">Assigned Toolbox Talk<select name="batch_id" required><option value="">Select an assignment</option>${batches.filter(b=>!completedBatchIds.has(b.id)&&(admin||myOutstandingBatchIds.has(b.id))).sort((a,b)=>compareTalks(talkById.get(a.toolbox_talk_id),talkById.get(b.toolbox_talk_id))||compareDropdown(a.site_name,b.site_name)).map(b=>{const t=talkById.get(b.toolbox_talk_id);return `<option value="${b.id}">${esc(t?.reference || "TBT")} – ${esc(t?.title || "Talk")} · ${esc(b.site_name)}</option>`;}).join("")}</select></label><div class="filters"><label class="field">Site / project<input name="site_name" required placeholder="Select or enter site"></label><label class="field">Delivered on<input name="delivered_on" type="date" value="${new Date().toISOString().slice(0,10)}" required></label></div><div id="tbt-attendee-rows"></div><button class="btn secondary" type="button" id="tbt-add-attendee">+ Add attendee</button><p class="muted">Enter each attendee's name and company, then capture their signature. External attendees can be entered without linking a DGS account. The person recording attendance signs off this site assignment. Any selected supervisor, manager or engineer can complete it.</p><button class="btn primary" type="submit">Save attendance for deliverer sign-off</button><p class="error" id="tbt-attendance-error"></p></form></section>` : ""}
    <section class="card"><h2>Completed Toolbox Talks</h2><div class="filters"><label class="field">Search site / reference / title<input id="tbt-search" placeholder="Search completed records…"></label><label class="field">From date<input id="tbt-from" type="date"></label><label class="field">To date<input id="tbt-to" type="date"></label></div><button class="btn primary" id="tbt-search-button">Search completed records</button><div id="tbt-completed-results" class="empty">Enter search criteria and select Search.</div></section>
  `, "Toolbox Talks");

  const librarySelect=document.querySelector("#tbt-library-select"), libraryOpen=document.querySelector("#tbt-library-open"), libraryArchive=document.querySelector("#tbt-library-archive"), libraryDetails=document.querySelector("#tbt-library-details");
  const selectedLibraryTalk=()=>talkById.get(librarySelect?.value);
  const refreshLibrary=()=>{const talk=selectedLibraryTalk();if(libraryOpen)libraryOpen.disabled=!talk;if(libraryArchive)libraryArchive.disabled=!talk||talk.status!=="active";if(libraryDetails)libraryDetails.textContent=talk?`Reference ${talk.reference} · Revision ${talk.revision} · ${talk.status}`:"Select a talk to view its details and available actions.";};
  librarySelect?.addEventListener("change",refreshLibrary);libraryOpen?.addEventListener("click",async()=>{const talk=selectedLibraryTalk();if(!talk?.storage_path)return;try{const {data,error}=await supabase.storage.from("dgs-toolbox-talks").createSignedUrl(talk.storage_path,300);if(error)throw error;window.open(data.signedUrl,"_blank","noopener");}catch(error){notify(error.message);}});libraryArchive?.addEventListener("click",async()=>{const talk=selectedLibraryTalk();if(!talk||!confirm(`Archive ${talk.reference} – ${talk.title}? Existing assignments and records will be retained.`))return;try{await edge("archive_toolbox_talk",{toolbox_talk_id:talk.id});await toolboxTalksModule();}catch(error){notify(error.message);}});
  document.querySelectorAll("[data-tbt-open]").forEach(btn => btn.onclick = async () => { const talk=talkById.get(btn.dataset.tbtOpen); if(!talk)return; const {data,error}=await supabase.storage.from("dgs-toolbox-talks").createSignedUrl(talk.storage_path,300); if(error)return notify(error.message); window.open(data.signedUrl,"_blank","noopener"); });
  document.querySelectorAll("[data-tbt-task-open]").forEach(btn => btn.onclick = async () => { const talk=talkById.get(btn.dataset.tbtTaskOpen); if(!talk)return; const {data,error}=await supabase.storage.from("dgs-toolbox-talks").createSignedUrl(talk.storage_path,300); if(error)return notify(error.message); window.open(data.signedUrl,"_blank","noopener"); });
  document.querySelectorAll("[data-tbt-remove-assignment]").forEach(btn=>btn.onclick=async()=>{if(!confirm("Remove this site assignment for all selected users? Any unsigned attendance record and its signatures will also be deleted. Completed sign-offs cannot be removed."))return;try{await edge("remove_toolbox_assignment",{batch_id:btn.dataset.tbtRemoveAssignment});notify("Outstanding site assignment removed.");await toolboxTalksModule();}catch(e){notify(e.message);}});
  document.querySelectorAll("[data-tbt-archive]").forEach(btn => btn.onclick = async () => { if(!confirm("Archive this Toolbox Talk? Existing assignments and records will be retained."))return; try{await edge("archive_toolbox_talk",{toolbox_talk_id:btn.dataset.tbtArchive});await toolboxTalksModule();}catch(e){notify(e.message);} });
  document.querySelector("#tbt-upload-form")?.addEventListener("submit", async e => { e.preventDefault(); const form=e.currentTarget, fd=new FormData(form), file=fd.get("pdf"), err=document.querySelector("#tbt-upload-error"); if(!(file instanceof File)||!file.size)return err.textContent="Choose a PDF file."; if(file.size>50*1024*1024)return err.textContent="PDF must be 50 MB or smaller."; const path=`${crypto.randomUUID()}/${file.name.replace(/[^A-Za-z0-9._-]/g,"_")}`; const btn=form.querySelector("button[type=submit]"); btn.disabled=true; try{const {error}=await supabase.storage.from("dgs-toolbox-talks").upload(path,file,{contentType:"application/pdf",upsert:false});if(error)throw error; try{await edge("create_toolbox_talk",{reference:fd.get("reference"),title:fd.get("title"),revision:fd.get("revision"),revision_date:fd.get("revision_date")||null,review_date:fd.get("review_date")||null,storage_path:path});}catch(err2){await supabase.storage.from("dgs-toolbox-talks").remove([path]);throw err2;} notify("Toolbox Talk uploaded to the library. No users have been notified."); await toolboxTalksModule();}catch(err2){err.textContent=err2.message;btn.disabled=false;btn.dataset.submitting="0";} });
  const siteOptions=document.querySelector("#tbt-site-options"),siteSummary=document.querySelector("#tbt-site-summary"),newSiteInput=document.querySelector("#tbt-new-site");
  const refreshSiteSummary=()=>{const n=siteOptions?.querySelectorAll('input[name="site_names"]:checked').length||0;if(siteSummary)siteSummary.textContent=n?`${n} site${n===1?"":"s"} selected`:"Select one or more sites";};
  siteOptions?.addEventListener("change",refreshSiteSummary);
  document.querySelector("#tbt-site-search")?.addEventListener("input",e=>{const term=e.target.value.trim().toLowerCase();siteOptions.querySelectorAll("[data-site-option]").forEach(label=>{label.style.display=label.textContent.toLowerCase().includes(term)?"":"none";});});
  document.querySelector("#tbt-add-site")?.addEventListener("click",async()=>{const value=(newSiteInput?.value||"").trim();if(!value)return;const addButton=document.querySelector("#tbt-add-site");addButton.disabled=true;try{const result=await edge("create_tbt_site",{site_name:value});const savedName=result.site?.site_name||value;const existing=[...siteOptions.querySelectorAll('input[name="site_names"]')].find(x=>x.value.toLowerCase()===savedName.toLowerCase());if(existing){existing.checked=true;}else{const label=document.createElement("label");label.className="permission-item";label.setAttribute("data-site-option","");const check=document.createElement("input");check.type="checkbox";check.name="site_names";check.value=savedName;check.checked=true;label.append(check,document.createTextNode(" "+savedName));const before=[...siteOptions.querySelectorAll("[data-site-option]")].find(option=>compareDropdown(savedName,option.querySelector("input").value)<0);siteOptions.insertBefore(label,before||siteOptions.querySelector(".filters"));}newSiteInput.value="";refreshSiteSummary();}catch(error){notify(error.message);}finally{addButton.disabled=false;}});
  const roleOptionsHost=document.querySelector("#tbt-role-options"),userOptionsHost=document.querySelector("#tbt-user-options"),roleSummary=document.querySelector("#tbt-role-summary"),userSummary=document.querySelector("#tbt-user-summary");
  const refreshAssignmentPickerSummaries=()=>{const selectedRoles=[...(roleOptionsHost?.querySelectorAll('input[name="roles"]:checked')||[])].map(x=>x.value);const selectedUsers=[...(userOptionsHost?.querySelectorAll('input[name="user_ids"]:checked')||[])];if(roleSummary)roleSummary.textContent=selectedRoles.length?`${selectedRoles.length} role${selectedRoles.length===1?"":"s"} selected`:"Select roles";if(userSummary)userSummary.textContent=selectedUsers.length?`${selectedUsers.length} user${selectedUsers.length===1?"":"s"} selected`:"Select individual users";};
  roleOptionsHost?.addEventListener("change",refreshAssignmentPickerSummaries);userOptionsHost?.addEventListener("change",refreshAssignmentPickerSummaries);
  document.querySelector("#tbt-role-search")?.addEventListener("input",e=>{const term=e.target.value.trim().toLowerCase();roleOptionsHost.querySelectorAll("[data-role-option]").forEach(label=>{label.style.display=label.textContent.toLowerCase().includes(term)?"":"none";});});
  document.querySelector("#tbt-user-search")?.addEventListener("input",e=>{const term=e.target.value.trim().toLowerCase();userOptionsHost.querySelectorAll("[data-user-option]").forEach(label=>{label.style.display=label.textContent.toLowerCase().includes(term)?"":"none";});});
  document.querySelector("#tbt-assign-form")?.addEventListener("submit", async e => { e.preventDefault(); const form=e.currentTarget,fd=new FormData(form), roles=[...form.querySelectorAll('input[name="roles"]:checked')].map(x=>x.value),user_ids=[...form.querySelectorAll('input[name="user_ids"]:checked')].map(x=>x.value),site_names=[...form.querySelectorAll('input[name="site_names"]:checked')].map(x=>x.value),err=document.querySelector("#tbt-assign-error"); if(!site_names.length)return err.textContent="Select at least one site.";if(!roles.length&&!user_ids.length)return err.textContent="Select at least one role or individual user."; const btn=form.querySelector("button[type=submit]");if(btn.dataset.submitting==="1")return;btn.dataset.submitting="1";btn.disabled=true;try{const result=await edge("assign_toolbox_talk",{toolbox_talk_id:fd.get("toolbox_talk_id"),site_names,due_date:fd.get("due_date")||null,roles,user_ids});notify(`${result.site_count} site assignment(s) created for ${result.assigned_count} selected user(s) per site.`);await toolboxTalksModule();}catch(err2){err.textContent=err2.message;btn.disabled=false;btn.dataset.submitting="0";} });

  if (supervisor) {
    const attendancePanel=document.querySelector("#tbt-attendance-panel");
    document.querySelectorAll("[data-tbt-record]").forEach(btn=>btn.onclick=()=>{
      const batch=batches.find(x=>x.id===btn.dataset.tbtRecord); if(!batch)return;
      const form=document.querySelector("#tbt-attendance-form");
      form.elements.batch_id.value=batch.id; form.elements.site_name.value=batch.site_name || "";
      attendancePanel.style.display="block"; attendancePanel.scrollIntoView({behavior:"smooth",block:"start"});
    });
    document.querySelector("#tbt-attendance-close").onclick=()=>{attendancePanel.style.display="none";};
    const attendeeHost=document.querySelector("#tbt-attendee-rows"); let attendeeCount=0;
    const addAttendeeTo=(targetHost,counter)=>{const id=++counter.value;const wrap=document.createElement("div");wrap.className="card";wrap.style.margin="10px 0";wrap.innerHTML=`<div class="section-heading"><b>Attendee ${id}</b><button class="btn danger" type="button" data-remove-attendee>Remove</button></div><label class="field">Find registered DGS user (type a name or email)<input data-attendee-search type="search" autocomplete="off" placeholder="Start typing to filter users…"><div data-attendee-matches class="empty" style="display:none;margin-top:6px"></div></label><input type="hidden" data-attendee-user-id><div class="filters"><label class="field">Name<input data-attendee-name required></label><label class="field">Company<input data-attendee-company required></label></div><label class="field">Signature</label><canvas data-attendee-signature width="520" height="120" style="width:100%;max-width:520px;height:120px;border:1px solid #aab3bd;border-radius:8px;touch-action:none;background:white"></canvas><button class="btn secondary" type="button" data-clear-signature>Clear signature</button>`;targetHost.append(wrap);const search=wrap.querySelector("[data-attendee-search]"),matches=wrap.querySelector("[data-attendee-matches]"),nameInput=wrap.querySelector("[data-attendee-name]"),companyInput=wrap.querySelector("[data-attendee-company]"),userId=wrap.querySelector("[data-attendee-user-id]");let searchTimer=null, searchRequest=0, matchedUsers=[];const renderMatches=async()=>{const term=search.value.trim();userId.value="";if(!term){matches.style.display="none";matches.innerHTML="";return;}const request=++searchRequest;matches.style.display="block";matches.textContent="Searching registered users…";try{const result=await edge("search_toolbox_users",{query:term});if(request!==searchRequest)return;matchedUsers=sortedDropdown(result.users,u=>u.full_name||u.email);matches.innerHTML=matchedUsers.length?matchedUsers.map(u=>`<button type="button" class="btn secondary" data-match-user="${u.id}" style="display:block;width:100%;text-align:left;margin:4px 0">${esc(u.full_name||u.email)}${u.company?` · ${esc(u.company)}`:""} · ${esc(u.role)}</button>`).join(""):'<span>No matching registered users. Continue entering an external attendee below.</span>';matches.querySelectorAll("[data-match-user]").forEach(button=>button.onclick=()=>{const u=matchedUsers.find(x=>x.id===button.dataset.matchUser);if(!u)return;userId.value=u.id;nameInput.value=u.full_name||"";companyInput.value=u.company||"";search.value=u.full_name||u.email||"";matches.style.display="none";matches.innerHTML="";});}catch(error){if(request===searchRequest)matches.textContent=`Search failed: ${error.message}`;}};search.addEventListener("input",()=>{clearTimeout(searchTimer);searchTimer=setTimeout(renderMatches,250);});nameInput.addEventListener("input",()=>{if(userId.value){userId.value="";search.value="";}});companyInput.addEventListener("input",()=>{if(userId.value){userId.value="";search.value="";}});setupSignatureCanvas(wrap.querySelector("canvas"));wrap.querySelector("[data-clear-signature]").onclick=()=>clearSignature(wrap.querySelector("canvas"));wrap.querySelector("[data-remove-attendee]").onclick=()=>wrap.remove();};
    const attendeeCounter={value:0}; const addAttendee=()=>addAttendeeTo(attendeeHost,attendeeCounter);
    document.querySelector("#tbt-add-attendee").onclick=addAttendee; addAttendee();
    document.querySelector("#tbt-attendance-form").addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget,fd=new FormData(form),err=document.querySelector("#tbt-attendance-error"),rows=[...attendeeHost.children];if(!rows.length)return err.textContent="Add at least one attendee.";const btn=form.querySelector('button[type="submit"]');btn.disabled=true;let sessionId=null;const uploadedPaths=[];try{const attendeeInputs=[];for(let i=0;i<rows.length;i++){const row=rows[i],canvas=row.querySelector("canvas"),name=row.querySelector("[data-attendee-name]").value.trim(),company=row.querySelector("[data-attendee-company]").value.trim();if(!name||!company||!canvasHasInk(canvas))throw new Error(`Attendee ${i+1} needs a name, company and signature.`);attendeeInputs.push({row,canvas,name,company,user_id:row.querySelector("[data-attendee-user-id]").value||null});}const created=await edge("create_toolbox_session",{batch_id:fd.get("batch_id"),site_name:fd.get("site_name"),delivered_on:fd.get("delivered_on"),supervisor_name:profile.full_name||profile.email});sessionId=created.session_id;if(!sessionId)throw new Error("The attendance session could not be created.");const attendees=[];for(let i=0;i<attendeeInputs.length;i++){const a=attendeeInputs[i],signature_path=`${sessionId}/${crypto.randomUUID()}.png`;const {error}=await supabase.storage.from("dgs-toolbox-signatures").upload(signature_path,await signatureBlob(a.canvas),{contentType:"image/png",upsert:false});if(error)throw error;uploadedPaths.push(signature_path);attendees.push({user_id:a.user_id,attendee_name:a.name,company:a.company,signature_path});}await edge("save_toolbox_attendees",{session_id:sessionId,attendees});notify("Attendance saved. Use the Sign off button on this site assignment to submit it.");await toolboxTalksModule();}catch(err2){if(uploadedPaths.length)await supabase.storage.from("dgs-toolbox-signatures").remove(uploadedPaths);if(sessionId){try{await edge("cancel_toolbox_session",{session_id:sessionId});}catch(cleanupError){console.warn("Could not clean up incomplete attendance session:",cleanupError);}}err.textContent=err2.message;btn.disabled=false;}});
    const oneOffPanel=document.querySelector("#tbt-oneoff-panel"), oneOffHost=document.querySelector("#tbt-oneoff-attendee-rows"), oneOffCounter={value:0};
    document.querySelector("#tbt-open-oneoff").onclick=()=>{oneOffPanel.style.display="block";oneOffPanel.scrollIntoView({behavior:"smooth",block:"start"});};
    document.querySelector("#tbt-oneoff-close").onclick=()=>{oneOffPanel.style.display="none";};
    document.querySelector("#tbt-oneoff-add-attendee").onclick=()=>addAttendeeTo(oneOffHost,oneOffCounter);
    document.querySelector("#tbt-oneoff-add-attendee").click();
    document.querySelector("#tbt-oneoff-form").addEventListener("submit",async e=>{e.preventDefault();const form=e.currentTarget,fd=new FormData(form),err=document.querySelector("#tbt-oneoff-error"),rows=[...oneOffHost.children];if(!rows.length)return err.textContent="Add at least one attendee.";const btn=form.querySelector('button[type="submit"]');btn.disabled=true;let sessionId=null;const uploadedPaths=[];try{const attendeeInputs=[];for(let i=0;i<rows.length;i++){const row=rows[i],canvas=row.querySelector("canvas"),name=row.querySelector("[data-attendee-name]").value.trim(),company=row.querySelector("[data-attendee-company]").value.trim();if(!name||!company||!canvasHasInk(canvas))throw new Error(`Attendee ${i+1} needs a name, company and signature.`);attendeeInputs.push({canvas,name,company,user_id:row.querySelector("[data-attendee-user-id]").value||null});}const created=await edge("create_one_off_toolbox_session",{title:fd.get("title"),site_name:fd.get("site_name"),delivered_on:fd.get("delivered_on"),supervisor_name:profile.full_name||profile.email});sessionId=created.session_id;if(!sessionId)throw new Error("The one-off attendance session could not be created.");const attendees=[];for(let i=0;i<attendeeInputs.length;i++){const a=attendeeInputs[i],signature_path=`${sessionId}/${crypto.randomUUID()}.png`;const {error}=await supabase.storage.from("dgs-toolbox-signatures").upload(signature_path,await signatureBlob(a.canvas),{contentType:"image/png",upsert:false});if(error)throw error;uploadedPaths.push(signature_path);attendees.push({user_id:a.user_id,attendee_name:a.name,company:a.company,signature_path});}await edge("save_toolbox_attendees",{session_id:sessionId,attendees});notify("One-off Toolbox Talk attendance saved. Complete the deliverer sign-off in the Awaiting your deliverer sign-off section.");await toolboxTalksModule();}catch(err2){if(uploadedPaths.length)await supabase.storage.from("dgs-toolbox-signatures").remove(uploadedPaths);if(sessionId){try{await edge("cancel_toolbox_session",{session_id:sessionId});}catch(cleanupError){console.warn("Could not clean up incomplete one-off session:",cleanupError);}}err.textContent=err2.message;btn.disabled=false;}});

  }

  document.querySelectorAll("[data-tbt-signoff]").forEach(btn=>btn.onclick=async()=>{const sessionId=btn.dataset.tbtSignoff;let attendeeResult;try{attendeeResult=await edge("get_toolbox_session_attendees",{session_id:sessionId});}catch(error){return notify(error.message);}const attendees=attendeeResult.attendees||[];const names=attendees.map(a=>`${a.attendee_name} – ${a.company}`).join("\n");const name=prompt(`Confirm attendance and enter your name to sign off:\n\n${names}`,profile.full_name||"");if(name===null)return;const signatureCanvas=document.createElement("canvas");signatureCanvas.width=520;signatureCanvas.height=120;signatureCanvas.style="width:100%;max-width:520px;height:120px;border:1px solid #aab3bd;background:white;touch-action:none";const wrap=document.createElement("div");wrap.className="dgs-tbt-overlay";wrap.style="position:fixed;z-index:99999;inset:0;background:#0008;display:flex;align-items:center;justify-content:center;padding:20px";wrap.innerHTML='<div style="background:white;color:#111;padding:20px;border-radius:12px;max-width:600px;width:100%"><h3>Deliverer signature</h3><p>Sign below to submit this Toolbox Talk.</p><div id="tbt-signature-host"></div><button id="tbt-signature-clear" class="btn secondary">Clear</button> <button id="tbt-signature-cancel" class="btn">Cancel</button> <button id="tbt-signature-submit" class="btn primary">Sign and submit</button><p id="tbt-signature-error" class="error"></p></div>';document.body.append(wrap);const host=wrap.querySelector("#tbt-signature-host");host.append(signatureCanvas);setupSignatureCanvas(signatureCanvas);wrap.querySelector("#tbt-signature-clear").onclick=()=>clearSignature(signatureCanvas);wrap.querySelector("#tbt-signature-cancel").onclick=()=>wrap.remove();wrap.querySelector("#tbt-signature-submit").onclick=async()=>{const err=wrap.querySelector("#tbt-signature-error");if(!canvasHasInk(signatureCanvas))return err.textContent="Please provide your signature.";const path=`${sessionId}/${crypto.randomUUID()}.png`;const {error:upErr}=await supabase.storage.from("dgs-toolbox-signatures").upload(path,await signatureBlob(signatureCanvas),{contentType:"image/png",upsert:false});if(upErr)return err.textContent=upErr.message;try{await edge("signoff_toolbox_session",{session_id:sessionId,deliverer_name:name.trim(),deliverer_signature_path:path});wrap.remove();notify("Toolbox Talk signed and submitted.");await toolboxTalksModule();}catch(ex){await supabase.storage.from("dgs-toolbox-signatures").remove([path]);err.textContent=ex.message;}};});

  document.querySelector("#tbt-search-button").onclick=async()=>{const host=document.querySelector("#tbt-completed-results");host.textContent="Searching…";let q=supabase.from("dgs_toolbox_tbt_sessions").select("id,toolbox_talk_id,site_name,delivered_on,submitted_at,deliverer_name,deliverer_signed_at").not("submitted_at","is",null).order("delivered_on",{ascending:false}).limit(200);const from=document.querySelector("#tbt-from").value,to=document.querySelector("#tbt-to").value,term=document.querySelector("#tbt-search").value.trim();if(from)q=q.gte("delivered_on",from);if(to)q=q.lte("delivered_on",to);const {data,error}=await q;if(error){host.textContent=error.message;return;}const filtered=(data||[]).filter(s=>{const t=talkById.get(s.toolbox_talk_id);return !term||`${s.site_name} ${t?.reference||""} ${t?.title||""}`.toLowerCase().includes(term.toLowerCase());});host.innerHTML=filtered.length?filtered.map(s=>{const t=talkById.get(s.toolbox_talk_id);return `<div class="task-row"><div><b>${esc(t?.reference||"TBT")} – ${esc(t?.title||"Toolbox Talk")}</b><div class="meta">${esc(s.site_name)} · ${esc(s.delivered_on)} · Signed by ${esc(s.deliverer_name||"Deliverer")}</div></div><div class="row-actions"><button class="btn secondary" data-tbt-view="${s.id}">View attendance</button><button class="btn secondary" data-tbt-download="${s.id}">Download signed PDF</button></div></div>`;}).join(""):'<div class="empty">No completed records match your search.</div>';host.querySelectorAll("[data-tbt-download]").forEach(b=>b.onclick=()=>downloadCompletedToolboxTalk(b.dataset.tbtDownload,b));host.querySelectorAll("[data-tbt-view]").forEach(b=>b.onclick=async()=>{const id=b.dataset.tbtView;const {data:att,error:attErr}=await supabase.from("dgs_toolbox_tbt_attendees").select("attendee_name,company,user_id,signature_path").eq("session_id",id).order("row_number");if(attErr)return notify(attErr.message);const {data:session,error:sessionErr}=await supabase.from("dgs_toolbox_tbt_sessions").select("id,site_name,delivered_on,deliverer_name,deliverer_signature_path,deliverer_signed_at").eq("id",id).single();if(sessionErr)return notify(sessionErr.message);const cards=[];for(const a of (att||[])){const {data:u}=await supabase.storage.from("dgs-toolbox-signatures").createSignedUrl(a.signature_path,300);cards.push(`<div style="border-bottom:1px solid #ddd;padding:10px 0"><b>${esc(a.attendee_name)}</b> · ${esc(a.company)}${u?.signedUrl?`<div><img src="${u.signedUrl}" alt="Attendee signature" style="max-width:260px;max-height:80px;object-fit:contain"></div>`:""}</div>`);}let delivererSig="";if(session.deliverer_signature_path){const {data:u}=await supabase.storage.from("dgs-toolbox-signatures").createSignedUrl(session.deliverer_signature_path,300);if(u?.signedUrl)delivererSig=`<img src="${u.signedUrl}" alt="Deliverer signature" style="max-width:300px;max-height:90px;object-fit:contain">`;}const overlay=document.createElement("div");overlay.className="dgs-tbt-overlay";overlay.style="position:fixed;z-index:99999;inset:0;background:#0008;display:flex;align-items:center;justify-content:center;padding:18px";overlay.innerHTML=`<div style="background:white;color:#111;padding:22px;border-radius:12px;max-width:760px;width:100%;max-height:90vh;overflow:auto"><div class="section-heading"><h2>Completed Toolbox Talk</h2><button class="btn" id="tbt-close-record">Close</button></div><p><b>Site:</b> ${esc(session.site_name)} · <b>Date:</b> ${esc(session.delivered_on)}</p><h3>Attendance</h3>${cards.join("")}<h3>Deliverer sign-off</h3><p>${esc(session.deliverer_name||"")}</p>${delivererSig}</div>`;document.body.append(overlay);overlay.querySelector("#tbt-close-record").onclick=()=>overlay.remove();});};

  // Keep the open module current when another device updates assignments or completion.
  try { window.__dgsTbtRealtime?.unsubscribe?.(); const channel=supabase.channel(`dgs-tbt-${profile.id}`).on("postgres_changes",{event:"*",schema:"public",table:"dgs_toolbox_tbt_tasks",filter:`user_id=eq.${profile.id}`},()=>{if(currentSection==="toolbox_talks")toolboxTalksModule();else if(currentSection==="dashboard")dashboard();}).on("postgres_changes",{event:"*",schema:"public",table:"dgs_toolbox_tbt_sessions"},()=>{if(currentSection==="toolbox_talks")toolboxTalksModule();}).subscribe();window.__dgsTbtRealtime=channel;} catch(e){console.warn("Toolbox realtime subscription:",e);}
}

function setupSignatureCanvas(canvas) {
  const ctx=canvas.getContext("2d");ctx.lineWidth=2.5;ctx.lineCap="round";ctx.lineJoin="round";ctx.strokeStyle="#111";let drawing=false;
  const point=e=>{const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height};};
  canvas.addEventListener("pointerdown",e=>{drawing=true;canvas.setPointerCapture(e.pointerId);const p=point(e);ctx.beginPath();ctx.moveTo(p.x,p.y);});
  canvas.addEventListener("pointermove",e=>{if(!drawing)return;const p=point(e);ctx.lineTo(p.x,p.y);ctx.stroke();});
  const stop=()=>drawing=false;canvas.addEventListener("pointerup",stop);canvas.addEventListener("pointercancel",stop);
}
function clearSignature(canvas){canvas.getContext("2d").clearRect(0,0,canvas.width,canvas.height);}
function canvasHasInk(canvas){const d=canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height).data;for(let i=3;i<d.length;i+=4)if(d[i]>0)return true;return false;}
function signatureBlob(canvas){return new Promise(resolve=>canvas.toBlob(resolve,"image/png"));}

function openClientSheqReport(){
  if(!profile || profile.status!=="active" || permissions.client_sheq_report!==true)return notify("You do not have access to Client SHEQ Report.");
  currentSection="client_sheq_report";
  shell('<section class="card"><div id="client-sheq-host"></div></section>',"Client SHEQ Report");
  plantForm?.destroy?.();plantForm=null;
  mountClientSheqReport("#client-sheq-host",{supabase,profile,permissions,edge,pdfApi:{PDFDocument,StandardFonts,rgb},onBack:()=>navigate("dashboard")});
}

function openXYZConverter(){
  if(!profile || profile.status!=="active" || permissions.xyz_converter!==true)return notify("You do not have access to XYZ to Long/Lat/Elevation.");
  currentSection="xyz_converter";
  shell('<section class="card"><div id="xyz-converter-host"></div></section>',"XYZ to Long/Lat/Elevation");
  plantForm?.destroy?.();plantForm=null;
  mountXYZConverter("#xyz-converter-host",{onBack:()=>navigate("dashboard")});
}

function openSpreadCheck(){
  if(!profile || profile.status!=="active" || permissions.spread_check!==true)return notify("You do not have access to Spread Check.");
  currentSection="spread_check";
  shell('<section class="card"><div id="spread-check-host"></div></section>',"Spread Check");
  plantForm?.destroy?.();plantForm=null;
  mountSpreadCheck("#spread-check-host",{onBack:()=>navigate("dashboard")});
}

function openDrainageCalculator(){
  if(!profile || profile.status!=="active" || permissions.drainage_calculator!==true)return notify("You do not have access to the Drainage Calculator.");
  currentSection="drainage_calculator";
  shell('<section class="card"><div id="drainage-calculator-host"></div></section>',"Drainage Calculator");
  plantForm?.destroy?.();plantForm=null;
  mountDrainageCalculator("#drainage-calculator-host",{onBack:()=>navigate("dashboard")});
}

function openPersonalNotes(initialId=null,initialNew=false){
  if(!canUsePersonalNotes())return notify("You do not have access to Notes & Reminders.");
  currentSection="personal_notes";
  shell('<section class="card"><div id="personal-notes-host"></div></section>',"Notes & Reminders");
  plantForm?.destroy?.();plantForm=null;
  personalNotesMount=mountPersonalNotes("#personal-notes-host",{supabase,initialId,initialNew,onBack:()=>navigate("dashboard")});
}
function openExcavationInspection(initialId=null,initialActionId=null,initialMissing=false) {
  if (!profile || profile.status !== "active" || !permissions.excavation_inspections) return notify("You do not have access to Excavation Inspection.");
  currentSection="excavation_inspections";
  shell('<section class="card"><div id="excavation-inspection-host"></div></section>',"Excavation Inspection");
  plantForm?.destroy?.();plantForm=null;
  excavationMount=mountExcavationInspections("#excavation-inspection-host",{supabase,profile,initialId,initialActionId,initialMissing,onBack:()=>navigate("dashboard")});
}
function openWeeklySiteInspection(taskId = null, actionId = null, reviewDue = null) {
  if (!profile || profile.status !== "active" || (!canCompleteWeeklySiteInspection(profile.role) && !canReviewWeeklySiteInspection(profile.role))) return notify("You do not have access to Supervisor Site Inspections.");
  currentSection = "site_inspections";
  shell('<section class="card"><div id="weekly-site-inspection-host"></div></section>', "Supervisor Site Inspection");
  plantForm?.destroy?.(); plantForm=null;
  weeklyInspectionMount = mountWeeklySiteInspection("#weekly-site-inspection-host", {supabase,profile,initialTaskId:taskId,initialActionId:actionId,initialReviewDue:reviewDue,onBack:dashboard});
}

function openSiteRegister() {
  if (!canViewSites()) return notify("You do not have permission to access the Site Register.");
  currentSection = "site_register";
  shell('<section class="card"><div id="site-register-host"></div></section>', "Site Register");
  plantForm?.destroy?.();
  plantForm = mountSiteRegister("#site-register-host", { supabase, profile, onBack: dashboard });
}

function openHireCompanyRegister() {
  if (!canViewSites() || !fixedModuleAccess(profile.role, "hire_company_register")) return notify("You do not have permission to access the Hire/Supply Chain Company.");
  currentSection = "hire_company_register";
  shell('<section class="card"><div id="hire-company-register-host"></div></section>', "Hire/Supply Chain Company");
  plantForm?.destroy?.();
  plantForm = mountHireCompanyRegister("#hire-company-register-host", {supabase,profile,onBack:dashboard});
}

function openPlantChecks() {
  currentSection = "plant_checks";
  shell('<section class="card"><div id="plant-host"></div></section>', "PUWER Plant Checks");
  plantForm?.destroy?.();
  plantForm = mountPuwerDashboard("#plant-host", {
    supabase,
    profile,
    canManage: canManagePlant(),
    onBack: dashboard
  });
}
function openPlantManagement() {
  if (!canOpenPlantRegister()) return notify("Only Super Admin, Admin, Plant, Manager and Ops Manager can access the Plant Register.");
  openPlantRegister("plant_management");
}
function openPlantRegister(returnTo = "plant_checks") {
  currentSection = returnTo === "plant_management" ? "plant_management" : "plant_checks";
  const title = "Plant Register";
  shell('<section class="card"><div id="plant-register-host"></div></section>', title);
  plantForm?.destroy?.();
  plantForm = mountPlantRegister("#plant-register-host", {
    supabase, profile, canManageDgs: canManagePlant(),
    onBack: () => returnTo === "plant_management" ? dashboard() : openPlantChecks()
  });
}
async function start() {
  const {data:{session:current}} = await supabase.auth.getSession(); session=current;
  if (!session) return authView();
  try {
    profile = await getProfile(session.user.id);
    if (profile.status !== "active") { const status = profile.status; await supabase.auth.signOut(); profile=null; return authView(status === "pending" ? "Your account is awaiting approval." : "Your account is not active. Contact a DGS administrator."); }
    permissions = await getPermissions();
    if (new URLSearchParams(location.search).has("reset")) return passwordUpdate();
    dashboard();
  } catch(e) { console.error(e); await supabase.auth.signOut(); authView(`Account setup issue: ${e.message}. Ask a DGS administrator to check your profile.`); }
}
function passwordUpdate() {
  app.innerHTML=`<main class="auth card"><img class="brand-logo login-logo" src="assets/dgs-logo.webp" alt="DGS"><h1>Set new password</h1><form id="pw-form"><label class="field">New password<input type="password" name="password" minlength="6" maxlength="6" inputmode="numeric" pattern="[0-9]{6}" title="Enter exactly six digits" required></label><label class="field">Confirm password<input type="password" name="confirm" minlength="6" maxlength="6" inputmode="numeric" pattern="[0-9]{6}" title="Enter exactly six digits" required></label><button class="btn primary full">Update password</button><p class="error" id="pw-error"></p></form></main>`;
  document.querySelector("#pw-form").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget),p=f.get("password");if(!/^[0-9]{6}$/.test(p))return document.querySelector("#pw-error").textContent="Use exactly six digits for the test password.";if(p!==f.get("confirm"))return document.querySelector("#pw-error").textContent="Passwords do not match.";const {error}=await supabase.auth.updateUser({password:p});if(error)document.querySelector("#pw-error").textContent=error.message;else{history.replaceState({},"",location.pathname);await start();}};
}
supabase.auth.onAuthStateChange((_event, next) => { if (next?.user && !profile) setTimeout(start, 0); if (!next) { profile=null; permissions={}; } });
start();
