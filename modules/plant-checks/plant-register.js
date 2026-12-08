/**
 * DGS Plant Register - add and view active plant assets.
 * Persistence and authorisation are enforced by Supabase RLS.
 */
export function mountPlantRegister(target, { supabase, profile, canManageDgs = false, onBack } = {}) {
  const root = typeof target === "string" ? document.querySelector(target) : target;
  if (!root) throw new Error("Plant Register mount target not found");
  if (!supabase || !profile) throw new Error("Plant Register requires an authenticated Supabase client and profile");

  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
  const plantTypes = [
    "Articulated dump truck (ADT)", "ATV", "Crusher", "Dozer", "Excavator",
    "Fuel tank / bowser", "Generator", "Loading shovel", "Other", "Piling rig",
    "Powder silo trailer", "Pump", "Roller", "Screener", "Silo",
    "Telehandler", "Tractor", "Tractor and Stehr dust free stabiliser",
    "Tractor and spreader", "Vacuum tank", "Wirtgen / milling machine"
  ].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
  let assets = [];
  let previousHirers = [];
  let saving = false;
  let registerStatus = "active";
  let changingAssetId = null;

  root.innerHTML = `
    <style>
      .pr-wrap{display:grid;gap:18px;color:var(--text,#172033)}
      .pr-toolbar{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}
      .pr-tabs{display:flex;gap:8px;flex-wrap:wrap}
      .pr-tab,.pr-btn{border:1px solid #cbd5e1;border-radius:8px;padding:9px 13px;background:#fff;color:#172033;font:inherit;cursor:pointer}
      .pr-tab[aria-selected="true"],.pr-btn.primary{background:#168447;color:#fff;border-color:#168447}
      .pr-card{background:#fff;border:1px solid #dbe2ea;border-radius:12px;padding:18px;box-shadow:0 1px 3px #0000000a}
      .pr-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:13px}
      .pr-grid label{display:grid;gap:6px;font-weight:600;font-size:14px}
      .pr-grid input,.pr-grid select{width:100%;box-sizing:border-box;border:1px solid #cbd5e1;border-radius:7px;padding:10px;font:inherit;background:#fff;color:#172033}
      .pr-actions{display:flex;gap:9px;justify-content:flex-end;flex-wrap:wrap;margin-top:16px}
      .pr-note,.pr-status{color:#526174;font-size:13px}.pr-status{min-height:18px;margin-top:10px}
      .pr-table-wrap{overflow:auto}.pr-table{width:100%;border-collapse:collapse;font-size:14px}.pr-table th,.pr-table td{text-align:left;padding:10px;border-bottom:1px solid #e5eaf0;white-space:nowrap}.pr-table th{background:#f7f9fc}
      .pr-empty{padding:18px;text-align:center;color:#64748b;background:#f8fafc;border-radius:8px}
      @media(max-width:600px){.pr-card{padding:13px}.pr-table{font-size:12px}}
    </style>
    <section class="pr-wrap">
      <div class="pr-toolbar">
        <div><h2 style="margin:0">Plant Register</h2><p class="pr-note" style="margin:5px 0 0">Add plant assets and view active plant available for PUWER inspections.</p></div>
        <button type="button" class="pr-btn" data-back>← Back</button>
      </div>
      <section class="pr-card">
        <div class="pr-tabs" role="tablist" aria-label="Plant asset type">
          ${canManageDgs ? '<button type="button" class="pr-tab" data-tab="DGS" aria-selected="true">DGS Plant</button>' : ''}
          <button type="button" class="pr-tab" data-tab="Hired" aria-selected="${canManageDgs ? "false" : "true"}">Hired Plant</button>
          <button type="button" class="pr-tab" data-tab="register" aria-selected="false">Plant Register</button>
        </div>
        <div id="pr-panel" style="margin-top:16px"></div>
      </section>
    </section>`;

  const panel = root.querySelector("#pr-panel");
  let activeTab = canManageDgs ? "DGS" : "Hired";
  root.querySelector("[data-back]").addEventListener("click", () => onBack?.());
  root.querySelectorAll("[data-tab]").forEach(button => button.addEventListener("click", () => {
    activeTab = button.dataset.tab;
    root.querySelectorAll("[data-tab]").forEach(tab => tab.setAttribute("aria-selected", String(tab === button)));
    renderPanel();
  }));

  async function loadAssets() {
    const { data, error } = await supabase.from("plants")
      .select("id,asset_type,site_id,plant_type,make_model,serial_number,fleet_number,hirer,created_at,active")
      .eq("active", registerStatus === "active").order("created_at", { ascending: false });
    if (error) throw error;
    assets = data || [];
    previousHirers = [...new Set(assets
      .filter(a => a.asset_type === "Hired" && a.hirer)
      .map(a => String(a.hirer).trim())
      .filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
  }
  function renderForm(type) {
    const isDgs = type === "DGS";
    panel.innerHTML = `
      <h3 style="margin:0 0 6px">Add ${isDgs ? "DGS-owned" : "hired"} plant</h3>
      <p class="pr-note">${isDgs ? "Only Super Admin, Admin and Plant can add DGS-owned assets." : "All users with Plant Checks access can add hired plant."}</p>
      <form id="pr-form">
        <div class="pr-grid">
          <label>Plant type<select name="plant_type" required><option value="">Select plant type...</option>${plantTypes.map(t=>`<option value="${esc(t)}">${esc(t)}</option>`).join("")}</select></label>
          ${isDgs ? "" : `<label>Hirer<input name="hirer" list="pr-hirer-options" maxlength="160" required placeholder="Search or enter hire company" autocomplete="organization"><datalist id="pr-hirer-options">${previousHirers.map(h=>`<option value="${esc(h)}"></option>`).join("")}</datalist></label>`}
          <label>Make / Model<input name="make_model" maxlength="160" required placeholder="Enter make and model"></label>
          <label>Serial number<input name="serial_number" maxlength="120" placeholder="Enter serial number"></label>
          <label>${isDgs ? "Fleet number" : "Fleet number / Hire reference"}<input name="fleet_number" maxlength="120" placeholder="Enter fleet number or hire reference"></label>
        </div>
        <div class="pr-actions"><button class="pr-btn primary" type="submit">Save ${isDgs ? "DGS" : "hired"} plant</button></div>
        <p class="pr-status" id="pr-status" role="status" aria-live="polite"></p>
      </form>`;
    const form = panel.querySelector("#pr-form");
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (saving) return;
      const fd = new FormData(form);
      const plantType = String(fd.get("plant_type") || "").trim();
      const makeModel = String(fd.get("make_model") || "").trim();
      if (!plantType || !makeModel) return;
      saving = true;
      const submit = form.querySelector("button[type=submit]");
      const status = form.querySelector("#pr-status");
      submit.disabled = true; submit.textContent = "Saving..."; status.textContent = "Saving plant asset...";
      const record = {
        asset_type: type,
        plant_type: plantType,
        make_model: makeModel,
        hirer: type === "Hired" ? (String(fd.get("hirer") || "").trim() || null) : null,
        serial_number: String(fd.get("serial_number") || "").trim() || null,
        fleet_number: String(fd.get("fleet_number") || "").trim() || null,
        created_by: profile.id
      };
      try {
        const { error } = await supabase.from("plants").insert(record);
        if (error) throw error;
        status.textContent = "Plant asset saved successfully.";
        form.reset();
        await loadAssets();
        window.dispatchEvent(new CustomEvent("dgs:plant-assets-updated"));
      } catch (error) {
        status.textContent = `Could not save plant: ${error.message}`;
      } finally {
        saving = false; submit.disabled = false; submit.textContent = `Save ${isDgs ? "DGS" : "hired"} plant`;
      }
    });
  }
  async function setAssetArchived(asset, archived) {
    if (!canManageDgs || changingAssetId) return;
    const action = archived ? "archive" : "restore";
    const label = `${asset.plant_type} – ${asset.make_model}`;
    if (!window.confirm(`Are you sure you want to ${action} ${label}? Existing inspection records will be retained.`)) return;
    changingAssetId = asset.id;
    try {
      const { error } = await supabase.from("plants")
        .update({ active: !archived, updated_at: new Date().toISOString() })
        .eq("id", asset.id);
      if (error) throw error;
      await loadAssets();
      renderRegister();
      window.dispatchEvent(new CustomEvent("dgs:plant-assets-updated"));
    } catch (error) {
      window.alert(`Could not ${action} plant asset: ${error.message}`);
    } finally {
      changingAssetId = null;
    }
  }

  async function moveAssetSite(asset, siteId) {
    if (!canManageDgs || !siteId || siteId === asset.site_id) return;
    const siteName = siteOptions.find(s => s.id === siteId)?.site_name || "selected site";
    if (!window.confirm(`Move ${asset.plant_type} – ${asset.make_model} to ${siteName}? New inspections will use this site; historical inspections will retain their original site.`)) return;
    try {
      const { error } = await supabase.from("plants").update({ site_id: siteId, updated_at: new Date().toISOString() }).eq("id", asset.id);
      if (error) throw error;
      await loadAssets(); renderRegister();
      window.dispatchEvent(new CustomEvent("dgs:plant-assets-updated"));
    } catch (error) { window.alert(`Could not move plant: ${error.message}`); }
  }
  let siteOptions = [];
  async function renderRegister() {
    const archived = registerStatus === "archived";
    const statusLabel = archived ? "Archived" : "Active";
    if (canManageDgs) {
      const { data, error } = await supabase.from("dgs_sites").select("id,site_name").eq("active", true).order("site_name");
      if (error) throw error;
      siteOptions = data || [];
    }
    panel.innerHTML = `
      <div style="display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:12px">
        <h3 style="margin:0">${statusLabel} plant assets</h3>
        ${canManageDgs ? `<div class="pr-tabs" role="tablist" aria-label="Plant asset status">
          <button type="button" class="pr-tab" data-register-status="active" aria-selected="${!archived}">Active plant</button>
          <button type="button" class="pr-tab" data-register-status="archived" aria-selected="${archived}">Archived plant</button>
        </div>` : ""}
      </div>
      ${assets.length ? `<div class="pr-table-wrap"><table class="pr-table"><thead><tr><th>Ownership</th><th>Hirer</th><th>Plant type</th><th>Make / Model</th><th>Serial number</th><th>Fleet / Hire ref</th><th>Current site</th>${canManageDgs ? "<th>Action</th>" : ""}</tr></thead><tbody>${assets.map(a=>`<tr><td>${a.asset_type === "DGS" ? "DGS-owned" : "Hired"}</td><td>${esc(a.hirer || "—")}</td><td>${esc(a.plant_type)}</td><td>${esc(a.make_model)}</td><td>${esc(a.serial_number || "—")}</td><td>${esc(a.fleet_number || "—")}</td><td>${esc(siteOptions.find(s => s.id === a.site_id)?.site_name || "Unassigned")}</td>${canManageDgs ? `<td>${!archived ? `<select data-move-site="${esc(a.id)}"><option value="">Move to site...</option>${siteOptions.map(s=>`<option value="${esc(s.id)}" ${s.id===a.site_id?"selected":""}>${esc(s.site_name)}</option>`).join("")}</select><button type="button" class="pr-btn" data-move-save="${esc(a.id)}">Move</button>` : ""}<button type="button" class="pr-btn ${archived ? "primary" : ""}" data-asset-action="${archived ? "restore" : "archive"}" data-asset-id="${esc(a.id)}">${archived ? "Restore" : "Archive"}</button></td>` : ""}</tr>`).join("")}</tbody></table></div>` : `<div class="pr-empty">No ${statusLabel.toLowerCase()} plant assets found.</div>`}
      <p class="pr-note" style="margin:12px 0 0">${archived ? "Restoring an asset makes it available again for future PUWER inspections. Previous records remain retained." : "Archiving removes an asset from active plant selection for new inspections. Existing inspection records are retained."}</p>`;
    panel.querySelectorAll("[data-register-status]").forEach(button => button.addEventListener("click", async () => {
      registerStatus = button.dataset.registerStatus;
      panel.textContent = "Loading plant assets...";
      try { await loadAssets(); renderRegister(); }
      catch (error) { panel.innerHTML = `<p class="pr-status" role="alert">Could not load plant assets: ${esc(error.message)}</p>`; }
    }));
    panel.querySelectorAll("[data-asset-action]").forEach(button => button.addEventListener("click", () => {
      const asset = assets.find(a => a.id === button.dataset.assetId);
      if (asset) setAssetArchived(asset, button.dataset.assetAction === "archive");
    }));
    panel.querySelectorAll("[data-move-save]").forEach(button => button.addEventListener("click", () => {
      const asset = assets.find(a => a.id === button.dataset.moveSave);
      const siteId = panel.querySelector(`[data-move-site="${button.dataset.moveSave}"]`)?.value;
      if (asset) moveAssetSite(asset, siteId);
    }));
  }
  function renderPanel() {
    if (activeTab === "register") return renderRegister();
    if (activeTab === "DGS" && !canManageDgs) { activeTab = "Hired"; return renderPanel(); }
    renderForm(activeTab);
  }
  async function init() {
    panel.textContent = "Loading plant assets...";
    try { await loadAssets(); renderPanel(); }
    catch (error) { panel.innerHTML = `<p class="pr-status" role="alert">Could not load the plant register: ${esc(error.message)}</p>`; }
  }
  init();
  return { refresh: async () => { await loadAssets(); renderPanel(); }, destroy: () => { root.innerHTML = ""; } };
}
