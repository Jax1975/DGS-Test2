import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, TURNSTILE_SITE_KEY } from "./supabase-config.js";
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
let session = null, profile = null, currentSection = "dashboard", plantForm = null, captchaToken = "", captchaWidget = null;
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
      ${view === "login" || view === "register" ? `<label class="field">Password<input name="password" type="password" autocomplete="${view === "login" ? "current-password" : "new-password"}" minlength="10" required></label>` : ""}
      ${view === "register" ? '<label class="field">Confirm password<input name="confirm" type="password" autocomplete="new-password" minlength="10" required></label>' : ""}
      <div id="turnstile-container" class="captcha-box"><div id="turnstile-widget"></div><small>Bot protection</small></div>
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
  mountCaptcha();
  document.querySelector("#auth-form").onsubmit = async e => {
    e.preventDefault(); const fd = new FormData(e.currentTarget), email = String(fd.get("email")).trim().toLowerCase();
    const password = String(fd.get("password") || "");
    try {
      if (view !== "forgot" && TURNSTILE_SITE_KEY.startsWith("REPLACE_")) throw new Error("CAPTCHA is not configured yet. Add the Cloudflare Turnstile site key and enable CAPTCHA in Supabase Auth before using live logins.");
      if (view !== "forgot" && !captchaToken) throw new Error("Please complete the I'm not a robot check.");
      if (view === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}${location.pathname}?reset=1` });
        if (error) throw error; authView("If the address is registered, a password reset email has been sent.", "forgot"); return;
      }
      if (view === "register") {
        if (password !== fd.get("confirm")) throw new Error("Passwords do not match.");
        const { error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: String(fd.get("full_name")).trim() }, captchaToken } });
        if (error) throw error; authView("Registration submitted. Check your email if confirmation is enabled; an administrator must approve your account."); return;
      }
      const { error } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } });
      if (error) throw error;
    } catch (err) { authView(err.message, view); }
  };
}
function mountCaptcha() {
  captchaToken = ""; captchaWidget = null;
  if (TURNSTILE_SITE_KEY.startsWith("REPLACE_")) return;
  const attempt = () => {
    if (!window.turnstile || !document.querySelector("#turnstile-widget")) return setTimeout(attempt, 250);
    captchaWidget = window.turnstile.render("#turnstile-widget", { sitekey: TURNSTILE_SITE_KEY, callback: token => captchaToken = token, "expired-callback": () => captchaToken = "", "error-callback": () => captchaToken = "" });
  }; attempt();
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
  const label = APP_LIST.find(x => x[0] === section)?.[1] || section;
  shell(`<section class="card"><h2>${esc(label)}</h2><p>This application is enabled for your account. Its module will be connected during the V82 migration.</p></section>`, label);
}
async function dashboard() {
  currentSection = "dashboard";
  const { data: tasks, error } = await supabase.from("dgs_tasks").select("id,title,description,due_date,status").eq("assigned_to", profile.id).order("created_at", { ascending: false });
  if (error && error.code !== "42P01") console.warn(error);
  const tiles = APP_LIST.filter(([key]) => key !== "dashboard" && key !== "user_management" && permissions[key]).map(([key,label]) => `<article class="app-tile"><div><h3>${esc(label)}</h3><p>Open your authorised DGS workspace.</p></div><button class="btn primary" data-open="${key}">Open</button></article>`).join("");
  shell(`<section class="card"><div class="section-heading"><h2>My To Do List</h2></div>${(tasks || []).length ? tasks.map(t => `<div class="task-row"><div><b>${esc(t.title)}</b><div class="meta">${esc(t.description || "")}${t.due_date ? " · Due " + esc(t.due_date) : ""}</div></div><span class="status">${esc(t.status || "Open")}</span></div>`).join("") : '<div class="empty">No tasks assigned.</div>'}</section><section class="card"><div class="section-heading"><h2>Available apps</h2></div>${tiles || '<div class="empty">No additional applications have been assigned to your account.</div>'}</section>`, "Dashboard");
  document.querySelectorAll("[data-open]").forEach(b => b.onclick = () => navigate(b.dataset.open));
}
async function userManagement() {
  if (!isAdmin()) return dashboard();
  currentSection = "user_management";
  const { data: users, error } = await supabase.from("dgs_profiles").select("id,full_name,email,role,status,created_at").order("full_name");
  if (error) return shell(`<section class="card error">${esc(error.message)}</section>`, "User Management");
  shell(`<section class="card"><div class="section-heading"><h2>Users</h2><button class="btn primary" id="add-user">Invite user</button></div><div class="filters"><label class="field">Search by name or email<input id="user-search" placeholder="Search users…"></label><label class="field">Filter by role<select id="role-filter"><option value="">All roles</option>${ROLES.map(r=>`<option>${esc(r)}</option>`).join("")}</select></label></div><div class="table-wrap"><table class="users-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead><tbody id="user-rows"></tbody></table></div></section><section class="card"><h2>Audit history</h2><div id="audit-rows" class="empty">Loading audit history…</div></section>`, "User Management");
  const rows = document.querySelector("#user-rows");
  const render = () => { const q = document.querySelector("#user-search").value.toLowerCase(), role = document.querySelector("#role-filter").value;
    rows.innerHTML = users.filter(u => (!role || u.role === role) && `${u.full_name || ""} ${u.email}`.toLowerCase().includes(q)).map(u => `<tr><td data-label="Name"><b>${esc(u.full_name || "—")}</b></td><td data-label="Email">${esc(u.email)}</td><td data-label="Role">${esc(u.role)}</td><td data-label="Status"><span class="status ${u.status === "active" ? "active-status" : u.status === "blocked" ? "blocked-status" : "pending-status"}">${esc(statusText(u.status))}</span></td><td data-label="Actions"><div class="row-actions"><button class="btn secondary" data-edit="${u.id}">Edit access</button><button class="btn secondary" data-reset="${u.id}">Send reset email</button><button class="btn ${u.status === "blocked" || u.status === "pending" ? "primary" : "danger"}" data-status="${u.id}" data-next="${u.status === "blocked" || u.status === "pending" ? "active" : "blocked"}">${u.status === "blocked" ? "Restore" : u.status === "pending" ? "Approve" : "Block"}</button></div></td></tr>`).join("") || '<tr><td colspan="5">No matching users.</td></tr>';
    rows.querySelectorAll("[data-edit]").forEach(b => b.onclick = () => editUser(users.find(u => u.id === b.dataset.edit)));
    rows.querySelectorAll("[data-reset]").forEach(b => b.onclick = async () => { const u=users.find(x=>x.id===b.dataset.reset); const {error}=await supabase.auth.resetPasswordForEmail(u.email,{redirectTo:`${location.origin}${location.pathname}?reset=1`}); if(error)notify(error.message);else notify(`Password reset email requested for ${u.email}.`); });
    rows.querySelectorAll("[data-status]").forEach(b => b.onclick = async () => { const u=users.find(x=>x.id===b.dataset.status); if(!confirm(`${b.dataset.next === "blocked" ? "Block" : "Restore"} ${u.email}?`))return; try{await edge("set_status",{user_id:u.id,status:b.dataset.next});await userManagement();}catch(e){notify(e.message);} });
  };
  document.querySelector("#user-search").oninput = render; document.querySelector("#role-filter").onchange = render; render();
  document.querySelector("#add-user").onclick = inviteUser;
  try { const {data:a,error:ae}=await supabase.from("dgs_audit_log").select("id,action,actor_email,target_email,details,created_at").order("created_at",{ascending:false}).limit(20); if(ae)throw ae; document.querySelector("#audit-rows").innerHTML=a?.length?a.map(x=>`<div class="task-row"><div><b>${esc(x.action)}</b><div class="meta">${esc(x.actor_email)} → ${esc(x.target_email || "system")} · ${new Date(x.created_at).toLocaleString("en-GB")}</div></div></div>`).join(""):'<div class="empty">No audit events recorded yet.</div>'; } catch(e){document.querySelector("#audit-rows").textContent=e.message;}
}
async function inviteUser() {
  const email = prompt("New user's email address:"); if (!email) return;
  const full_name = prompt("User's full name:") || ""; const role = prompt(`Choose role:\n${ROLES.join(", ")}`, "Operator"); if (!ROLES.includes(role)) return notify("Invalid role.");
  try { await edge("invite_user", { email: email.trim().toLowerCase(), full_name, role }); notify("Invitation sent. The user must confirm their email and await approval if required."); userManagement(); } catch(e){notify(e.message);}
}
async function editUser(user) {
  if (!user) return;
  if (user.role === "Super Admin" && !isSuper()) return notify("Only a Super Admin can modify a Super Admin account.");
  const [{data: rolePerms,error:rpErr},{data:userPerms,error:upErr}] = await Promise.all([
    supabase.from("dgs_role_permissions").select("app_key,allowed").eq("role",user.role),
    supabase.from("dgs_user_permissions").select("app_key,allowed").eq("user_id",user.id)
  ]);
  if (rpErr || upErr) return notify((rpErr || upErr).message);
  const current = Object.fromEntries((rolePerms||[]).map(x=>[x.app_key,x.allowed]));
  for (const x of userPerms||[]) current[x.app_key]=x.allowed;
  const roleOptions = ROLES.filter(r => isSuper() || r !== "Super Admin");
  const overlay = document.createElement("div"); overlay.className="modal-backdrop";
  overlay.innerHTML = `<section class="modal card"><div class="section-heading"><h2>Edit user access</h2><button type="button" class="btn secondary" id="close-edit">Close</button></div>
    <form id="edit-user-form"><label class="field">Full name<input name="full_name" value="${esc(user.full_name || "")}" required></label><label class="field">Role<select name="role">${roleOptions.map(r=>`<option ${r===user.role?"selected":""}>${esc(r)}</option>`).join("")}</select></label>
    <h3>Application access</h3><p class="muted">Tick each application this user can access. These settings override the role defaults.</p><div class="permission-grid">${APP_LIST.map(([key,label])=>`<label class="permission-item"><input type="checkbox" name="permission" value="${key}" ${current[key] ? "checked" : ""}> <span>${esc(label)}</span></label>`).join("")}</div>
    <div class="modal-actions"><button type="button" class="btn secondary" id="cancel-edit">Cancel</button><button class="btn primary" type="submit">Save permissions</button></div><p class="error" id="edit-error"></p></form></section>`;
  document.body.append(overlay);
  const close=()=>overlay.remove(); overlay.querySelector("#close-edit").onclick=close; overlay.querySelector("#cancel-edit").onclick=close;
  overlay.querySelector("#edit-user-form").onsubmit=async e=>{e.preventDefault();const fd=new FormData(e.currentTarget),role=String(fd.get("role"));if(role==="Super Admin"&&!isSuper())return overlay.querySelector("#edit-error").textContent="Only a Super Admin can assign this role.";const allowed=new Set(fd.getAll("permission"));const permissions=APP_LIST.map(([app_key])=>({app_key,allowed:allowed.has(app_key)}));try{await edge("update_user",{user_id:user.id,role,full_name:fd.get("full_name"),permissions});close();await userManagement();}catch(err){overlay.querySelector("#edit-error").textContent=err.message;}};
}
function openPlantChecks() {
  currentSection = "plant_checks";
  shell('<section class="card"><button id="back-dashboard" class="btn secondary">← Dashboard</button><div id="plant-host"></div></section>', "PUWER Plant Checks");
  document.querySelector("#back-dashboard").onclick = () => { plantForm?.destroy?.(); dashboard(); };
  plantForm = mountPlantChecks("#plant-host", { onSave: async data => {
    try { const {error}=await supabase.from("dgs_inspections").insert({user_id:profile.id,inspection_data:data,created_at:new Date().toISOString()}); if(error)throw error; notify("Plant check saved to the DGS database."); dashboard(); }
    catch(e){notify(`Could not save inspection: ${e.message}`);}
  }, onCancel: dashboard });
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
  app.innerHTML=`<main class="auth card"><img class="brand-logo login-logo" src="assets/dgs-logo.webp" alt="DGS"><h1>Set new password</h1><form id="pw-form"><label class="field">New password<input type="password" name="password" minlength="10" required></label><label class="field">Confirm password<input type="password" name="confirm" minlength="10" required></label><button class="btn primary full">Update password</button><p class="error" id="pw-error"></p></form></main>`;
  document.querySelector("#pw-form").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget),p=f.get("password");if(p!==f.get("confirm"))return document.querySelector("#pw-error").textContent="Passwords do not match.";const {error}=await supabase.auth.updateUser({password:p});if(error)document.querySelector("#pw-error").textContent=error.message;else{history.replaceState({},"",location.pathname);await start();}};
}
supabase.auth.onAuthStateChange((_event, next) => { if (next?.user && !profile) setTimeout(start, 0); if (!next) { profile=null; permissions={}; } });
start();
