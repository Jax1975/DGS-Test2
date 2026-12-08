/** Central DGS Site Register. Uses public.dgs_sites and its RLS policies. */
export function mountSiteRegister(target, { supabase, profile, onBack } = {}) {
  const root = typeof target === 'string' ? document.querySelector(target) : target;
  if (!root) throw new Error('Site Register mount target not found');
  if (!supabase || !profile || !['Super Admin', 'Admin'].includes(profile.role)) {
    throw new Error('Only Super Admin and Admin can manage sites.');
  }
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let activeSites = [], archivedSites = [], busy = false, tab = 'active';
  root.innerHTML = `
    <style>
      .sr-wrap{display:grid;gap:16px;color:var(--text,#172033)}.sr-card{background:#fff;border:1px solid #dbe2ea;border-radius:12px;padding:18px}
      .sr-toolbar,.sr-actions{display:flex;gap:9px;align-items:center;justify-content:space-between;flex-wrap:wrap}.sr-tabs{display:flex;gap:8px;flex-wrap:wrap}
      .sr-btn{border:1px solid #cbd5e1;border-radius:8px;padding:9px 13px;background:#fff;color:#172033;font:inherit;cursor:pointer}.sr-btn.primary{background:#168447;color:#fff;border-color:#168447}.sr-btn.danger{color:#9f2020;border-color:#e6b8b8}.sr-btn:disabled{opacity:.55;cursor:wait}
      .sr-form{display:flex;gap:10px;align-items:end;flex-wrap:wrap}.sr-form label{display:grid;gap:6px;flex:1;min-width:220px;font-weight:600}.sr-form input{padding:10px;border:1px solid #cbd5e1;border-radius:7px;font:inherit}
      .sr-table-wrap{overflow:auto}.sr-table{width:100%;border-collapse:collapse}.sr-table th,.sr-table td{text-align:left;padding:11px;border-bottom:1px solid #e5eaf0}.sr-table th{background:#f7f9fc}.sr-muted{color:#64748b;font-size:13px}.sr-status{min-height:20px;color:#526174;font-size:13px}
      @media(max-width:600px){.sr-card{padding:13px}.sr-table{font-size:13px}}
    </style>
    <section class="sr-wrap">
      <div class="sr-toolbar"><div><h2 style="margin:0">Central Site Register</h2><p class="sr-muted" style="margin:5px 0 0">One shared site list for DGS modules. Archiving preserves site history and linked records.</p></div><button class="sr-btn" type="button" data-back>← Back</button></div>
      <section class="sr-card"><h3 style="margin-top:0">Add a new site</h3><form class="sr-form" id="sr-add-form"><label>Site / project name<input name="site_name" maxlength="160" required placeholder="Enter site or project name"></label><button class="sr-btn primary" type="submit">Add site</button></form><p class="sr-status" id="sr-add-status" role="status" aria-live="polite"></p></section>
      <section class="sr-card"><div class="sr-toolbar"><div class="sr-tabs"><button class="sr-btn" type="button" data-tab="active">Active sites</button><button class="sr-btn" type="button" data-tab="archived">Archived sites</button></div><span class="sr-muted" id="sr-count"></span></div><div id="sr-list" class="sr-table-wrap" style="margin-top:12px"></div></section>
    </section>`;
  root.querySelector('[data-back]').onclick = () => onBack?.();
  root.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; render(); });
  async function load() {
    const [{data: active, error: activeError}, {data: archived, error: archivedError}] = await Promise.all([
      supabase.from('dgs_sites').select('id,site_name,created_at,updated_at').eq('active', true).order('site_name'),
      supabase.from('dgs_sites').select('id,site_name,created_at,updated_at').eq('active', false).order('site_name')
    ]);
    if (activeError) throw activeError;
    if (archivedError) throw archivedError;
    activeSites = active || []; archivedSites = archived || [];
  }
  function render() {
    root.querySelectorAll('[data-tab]').forEach(b => { b.classList.toggle('primary', b.dataset.tab === tab); });
    const rows = tab === 'active' ? activeSites : archivedSites;
    root.querySelector('#sr-count').textContent = `${rows.length} ${tab} site${rows.length === 1 ? '' : 's'}`;
    const host = root.querySelector('#sr-list');
    host.innerHTML = rows.length ? `<table class="sr-table"><thead><tr><th>Site / project</th><th>Created</th><th>Action</th></tr></thead><tbody>${rows.map(s => `<tr><td><strong>${esc(s.site_name)}</strong></td><td>${s.created_at ? new Date(s.created_at).toLocaleDateString() : '—'}</td><td><button class="sr-btn ${tab === 'active' ? 'danger' : 'primary'}" data-site-action="${tab === 'active' ? 'archive' : 'restore'}" data-site-id="${esc(s.id)}">${tab === 'active' ? 'Archive' : 'Restore'}</button></td></tr>`).join('')}</tbody></table>` : `<p class="sr-muted">No ${tab} sites.</p>`;
    host.querySelectorAll('[data-site-action]').forEach(b => b.onclick = () => changeStatus(b.dataset.siteId, b.dataset.siteAction, b));
  }
  async function changeStatus(id, action, button) {
    if (busy) return;
    const site = [...activeSites, ...archivedSites].find(s => s.id === id);
    if (!site) return;
    const verb = action === 'archive' ? 'archive' : 'restore';
    if (!window.confirm(`Are you sure you want to ${verb} “${site.site_name}”? ${action === 'archive' ? 'It will no longer appear in new site selections. Existing records will be retained.' : 'It will become available in active site selections again.'}`)) return;
    busy = true; button.disabled = true;
    try {
      const {error} = await supabase.from('dgs_sites').update({active: action === 'restore', updated_at: new Date().toISOString()}).eq('id', id);
      if (error) throw error;
      await load(); render();
    } catch (e) { window.alert(`Could not ${verb} site: ${e.message}`); button.disabled = false; }
    finally { busy = false; }
  }
  root.querySelector('#sr-add-form').onsubmit = async e => {
    e.preventDefault(); if (busy) return;
    const form = e.currentTarget, input = form.elements.site_name, name = input.value.trim(), status = root.querySelector('#sr-add-status');
    if (!name) return;
    busy = true; const submit = form.querySelector('button[type=submit]'); submit.disabled = true; status.textContent = 'Saving site…';
    try {
      const {data: existing, error: findError} = await supabase.from('dgs_sites').select('id,site_name,active').ilike('site_name', name).limit(1).maybeSingle();
      if (findError) throw findError;
      if (existing) {
        if (!existing.active) throw new Error('A site with this name is archived. Restore it from Archived sites instead of creating a duplicate.');
        throw new Error('A site with this name already exists.');
      }
      const {error} = await supabase.from('dgs_sites').insert({site_name: name, active: true, created_by: profile.id});
      if (error) throw error;
      form.reset(); status.textContent = 'Site added successfully.'; tab = 'active'; await load(); render();
      window.dispatchEvent(new CustomEvent('dgs:sites-updated'));
    } catch (err) { status.textContent = `Could not add site: ${err.message}`; }
    finally { busy = false; submit.disabled = false; }
  };
  async function init() { root.querySelector('#sr-list').textContent = 'Loading sites…'; try { await load(); render(); } catch(e) { root.querySelector('#sr-list').textContent = `Could not load sites: ${e.message}`; } }
  init();
  return {refresh: async () => {await load(); render();}, destroy: () => {root.innerHTML = '';}};
}
