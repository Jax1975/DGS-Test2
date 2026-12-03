import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./supabase-config.js";
import { mountPlantChecks } from "./modules/plant-checks/plant-checks.js";

const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true }
});
const ROLES = ["Super Admin","Admin","Commercial","Estimating","Plant","Manager","Supervisor","Engineer","Operator","office","Design Team","Client","Health & Safety"];
const APP_LIST = [
  ["dashboard","Dashboard"],["plant_checks","PUWER Plant Checks"],["plant_management","Plant Management"],
  ["mileage","Mileage Tracking"],["daily_diaries","Daily Diaries"],["site_inspections","Site Inspections"],
  ["health_safety","Health & Safety"],["risk_assessments","Risk Assessments"],["permit_to_dig","Permit to Dig"],
  ["commercial","Commercial"],["estimating","Estimating"],["design","Design"],
  ["documents","Document Management"],["training","Training & Competency"],["handbook","Company Handbook"],["user_management","User Management"]
];
const app = document.querySelector("#app");
let session = null, profile = null, currentSection = "dashboard", plantForm = null;
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const isAdmin = () => ["Super Admin","Admin"].includes(profile?.role);
const isSuper = () => profile?.role === "Super Admin";
const notify = (msg) => window.alert(msg);
const log = async (action, targetId = null, details = {}) => {
  // Audit rows are written server-side for privileged changes; this client event is informational only.
  console.info("DGS audit event", { action, targetId, details, at: new Date().toISOString() });
};

async function getProfile(userId) {
  const { data, error } = await supabase.from("dgs_profiles").select("id,full_name,email,role,status").eq("id", userId).single();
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
  if (isAdmin()) result.user_management = true;
  return result;
}
async function edge(action, payload = {}) {
  const { data, error } = await supabase.functions.invoke("dgs-admin", { body: { action, ...payload } });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}
function statusText(status) { return ({active:"Active",pending:"Pending approval",blocked:"Blocked",rejected:"Rejected"})[status] || status; }

function authView(message = "", view = "login") {
  currentSection = view;
  app.innerHTML = `<main class="auth card">
    <img class="brand-logo login-logo" src="assets/dgs-logo.webp" alt="DGS – Dynamic Ground Solutions">
    <h1>DGS APP</h1><p class="muted">${view === "register" ? "Request an account. An administrator must approve access." : view === "forgot" ? "We'll email you a secure password reset link." : "Sign in to your DGS workspace."}</p>
    <div class="tabs"><button class="btn ${view === "login" ? "active" : "secondary"}" id="tab-login">Login</button><button class="btn ${view === "register" ? "active" : "secondary"}" id="tab-register">Register</button></div>
    <form id="auth-form">
      ${view === "register" ? '<label class="field">Full name<input name="full_name" autocomplete="name" required></label>' : ""}
      <label class="field">Email address<input name="email" type="email" autocomplete="email" required></label>
      ${view === "login" || view === "register" ? `<label class="field">Password<input name="password" type="password" autocomplete="${view === "login" ? "current-password" : "new-password"}" minlength="6" maxlength="6" inputmode="numeric" pattern="[0-9]{6}" title="Enter exactly six digits" required></label>` : ""}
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
      full_name: String(fd.get("full_name")).trim()
    }
  }
});
        if (error) throw error; authView("Registration submitted. Check your email if confirmation is enabled; an administrator must approve your account."); return;
      }
      if (!/^[0-9]{6}$/.test(password)) throw new Error("Use exactly six digits for the test password.");
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
    } catch (err) { authView(err.message, view); }
  };
}
function shell(content, title = "Dashboard") {
  app.innerHTML = `<header class="topbar"><div class="topbar-brand"><img class="brand-logo header-logo" src="assets/dgs-logo.webp" alt="DGS"><strong>DGS APP</strong></div><nav class="topbar-actions"><span class="signed-in">${esc(profile.full_name || profile.email)}</span><button id="logout" class="btn return">Log out</button></nav></header>
  <div class="app-layout"><aside class="sidebar"><div class="sidebar-label">WORKSPACE</div>${APP_LIST.filter(([key]) => key === "dashboard" || permissions[key] || (key === "user_management" && isAdmin())).map(([key,label]) => `<button class="nav-item ${currentSection === key ? "selected" : ""}" data-nav="${key}">${esc(label)}</button>`).join("")}</aside><main class="page"><section class="page-heading"><p class="eyebrow">DYNAMIC GROUND SOLUTIONS</p><h1>${esc(title)}</h1><p class="muted">Welcome, ${esc(profile.full_name || profile.email)}</p></section>${content}</main></div>`;
  document.querySelector("#logout").onclick = async () => { await supabase.auth.signOut(); session = profile = null; authView(); };
  document.querySelectorAll("[data-nav]").forEach(b => b.onclick = () => navigate(b.dataset.nav));
}
let permissions = {};
async function navigate(section) {
  if (section !== "dashboard" && section !== "user_management" && !permissions[section]) return notify("You do not have permission to access this application.");
  currentSection = section;
  if (section === "dashboard") return dashboard();
  if (section === "user_management") return userManagement();
  if (section === "plant_checks") return openPlantChecks();
  if (section === "handbook") return handbookModule();
  const label = APP_LIST.find(x => x[0] === section)?.[1] || section;
  shell(`<section class="card"><h2>${esc(label)}</h2><p>This application is enabled for your account. Its module will be connected during the V82 migration.</p></section>`, label);
}
async function dashboard() {
  currentSection = "dashboard";
  const { data: tasks, error } = await supabase.from("dgs_tasks").select("id,title,description,due_date,status").eq("assigned_to", profile.id).order("created_at", { ascending: false });
  if (error && error.code !== "42P01") console.warn(error);
  const { data: notices, error: noticeError } = await supabase.from("dgs_notifications").select("id,title,message,created_at,read_at,related_id").eq("user_id", profile.id).order("created_at", { ascending: false }).limit(8);
  if (noticeError) console.warn(noticeError);
  const { data: handbookAssignments, error: handbookError } = await supabase.from("dgs_handbook_assignments")
    .select("id,revision_id,due_date,status,task_id").eq("user_id", profile.id).order("assigned_at", { ascending: false });
  if (handbookError) console.warn(handbookError);
  const assignmentIds = (handbookAssignments || []).map(a => a.id);
  let acknowledged = new Set();
  if (assignmentIds.length) {
    const { data: acks, error: ackError } = await supabase.from("dgs_handbook_acknowledgements")
      .select("assignment_id").eq("user_id", profile.id).in("assignment_id", assignmentIds);
    if (ackError) console.warn(ackError);
    acknowledged = new Set((acks || []).map(a => a.assignment_id));
  }
  const outstandingHandbook = (handbookAssignments || []).filter(a => a.status !== "Completed" && !acknowledged.has(a.id));
  const tiles = APP_LIST.filter(([key]) => key !== "dashboard" && key !== "user_management" && permissions[key]).map(([key,label]) => `<article class="app-tile"><div><h3>${esc(label)}</h3><p>Open your authorised DGS workspace.</p></div><button class="btn primary" data-open="${key}">Open</button></article>`).join("");
  shell(`<section class="card"><div class="section-heading"><h2>Notifications</h2></div>${(notices || []).length ? notices.map(n => { const handbookNotice = /handbook/i.test(`${n.title} ${n.message}`); return `<div class="task-row ${handbookNotice && !n.read_at ? "action-required-row" : ""}"><div><b>${esc(n.title)}</b><div class="meta">${esc(n.message)} · ${new Date(n.created_at).toLocaleString("en-GB")}</div></div><div class="row-actions"><span class="status ${n.read_at ? "" : "pending-status"}">${n.read_at ? "Read" : "New"}</span>${handbookNotice ? '<button class="btn secondary" data-open-handbook>Open</button>' : ""}</div></div>`; }).join("") : '<div class="empty">No notifications.</div>'}</section>
  ${outstandingHandbook.length ? `<section class="card action-required-card"><div class="section-heading"><h2>Action required</h2><span class="status blocked-status">Outstanding</span></div><p>You have ${outstandingHandbook.length} outstanding Company Handbook reading ${outstandingHandbook.length === 1 ? "task" : "tasks"}. Please read the latest revision and confirm your acknowledgement.</p><button class="btn danger" data-open-handbook>Open handbook and complete task</button></section>` : ""}
  <section class="card"><div class="section-heading"><h2>My To Do List</h2></div>${(tasks || []).length ? tasks.map(t => { const handbookTask = /handbook/i.test(`${t.title} ${t.description || ""}`); return `<div class="task-row ${handbookTask && outstandingHandbook.length ? "action-required-row" : ""}"><div><b>${esc(t.title)}</b><div class="meta">${esc(t.description || "")}${t.due_date ? " · Due " + esc(t.due_date) : ""}</div></div><div class="row-actions"><span class="status ${handbookTask && outstandingHandbook.length ? "blocked-status" : ""}">${esc(t.status || (handbookTask ? "Outstanding" : "Open"))}</span>${handbookTask ? 
