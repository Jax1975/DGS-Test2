import { isPlantStorage, isSiteAutomationPaused } from "./site-automation.js?v=83.48";
/** Central DGS Site Register. Uses public.dgs_sites and its RLS policies. */
export function mountSiteRegister(target, { supabase, profile, onBack } = {}) {
  const root = typeof target === 'string' ? document.querySelector(target) : target;
  if (!root) throw new Error('Site Register mount target not found');
  const canArchive = ['Super Admin', 'Admin'].includes(profile?.role);
  const canEdit = canArchive || profile?.role === 'Plant';
  if (!supabase || !profile || profile.status !== 'active' || !['Super Admin','Admin','Commercial','Estimating','Plant','Manager', 'Ops Manager','Supervisor','Cabin Team','Engineer','Operator','office','Design Team','Client','Health & Safety'].includes(profile.role)) {
    throw new Error('You do not have permission to access the Site Register.');
  }
  // Read-only roles may share the saved details, except Operators.
  const canEmailDetails = profile.role !== 'Operator';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let activeSites = [], archivedSites = [], busy = false, tab = 'active';
  root.innerHTML = `
    <style>
      .sr-wrap{display:grid;gap:16px;color:var(--text,#172033)}.sr-card{background:#fff;border:1px solid #dbe2ea;border-radius:12px;padding:18px}
      .sr-toolbar,.sr-actions{display:flex;gap:9px;align-items:center;justify-content:space-between;flex-wrap:wrap}.sr-tabs{display:flex;gap:8px;flex-wrap:wrap}
      .sr-btn{border:1px solid #cbd5e1;border-radius:8px;padding:9px 13px;background:#fff;color:#172033;font:inherit;cursor:pointer}.sr-btn.primary{background:#168447;color:#fff;border-color:#168447}.sr-btn.danger{color:#9f2020;border-color:#e6b8b8}.sr-btn[data-tab="archived"],.sr-btn[data-site-action="archive"]{background:#fde9e7;color:#9d2c24;border-color:#fde9e7}.sr-btn[data-tab="archived"][aria-pressed="true"]{box-shadow:inset 0 0 0 2px #9d2c24}.sr-btn:disabled{opacity:.55;cursor:wait}
      .sr-form{display:flex;gap:10px;align-items:end;flex-wrap:wrap}.sr-form label{display:grid;gap:6px;flex:1;min-width:220px;font-weight:600}.sr-form input{padding:10px;border:1px solid #cbd5e1;border-radius:7px;font:inherit}
      .sr-table-wrap{overflow:auto}.sr-table{width:100%;border-collapse:collapse}.sr-table th,.sr-table td{text-align:left;padding:11px;border-bottom:1px solid #e5eaf0}.sr-table th{background:#f7f9fc}.sr-pause{display:inline-flex;gap:7px;align-items:center;font-weight:600;cursor:pointer}.sr-pause input{accent-color:#168447;width:17px;height:17px;flex:none}.sr-pause input:disabled{cursor:default}.sr-paused-label{color:#795c13;background:#fff1cc;border-radius:6px;padding:3px 7px;display:inline-block;font-size:12px;margin-top:5px}.sr-muted{color:#64748b;font-size:13px}.sr-status{min-height:20px;color:#526174;font-size:13px}
      .sr-dialog{width:min(720px,calc(100% - 24px));max-height:90vh;overflow:auto;border:1px solid #cbd5e1;border-radius:12px;padding:20px;color:#172033;background:white;box-sizing:border-box}.sr-dialog::backdrop{background:#0f172a99}.sr-dialog h3{margin:16px 0 8px}.sr-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.sr-grid label,.sr-wide{display:grid;gap:5px;font-weight:600;min-width:0}.sr-grid .sr-field-full{grid-column:1/-1}.sr-grid input,.sr-grid textarea,.sr-wide input,.sr-wide textarea{width:100%;box-sizing:border-box;padding:9px;border:1px solid #cbd5e1;border-radius:7px;font:inherit;color:#172033;background:#fff}.sr-contact{border:1px solid #dbe2ea;border-radius:8px;padding:12px;margin:10px 0}.sr-contact a,.sr-links a{color:#176b43;text-decoration:underline;overflow-wrap:anywhere}.sr-value{white-space:pre-wrap;overflow-wrap:anywhere;font-weight:400}.sr-links{display:flex;gap:12px;flex-wrap:wrap;margin:10px 0}.sr-detail-actions{display:flex;gap:6px;flex-wrap:wrap}.sr-dialog input[type=radio]{width:auto}.sr-dialog [data-primary]{display:inline-flex;align-items:center;gap:6px;margin:10px 0}
      @media(max-width:600px){.sr-grid{grid-template-columns:1fr}.sr-dialog{padding:12px}}
      @media(max-width:600px){.sr-card{padding:13px}.sr-table{font-size:13px}}
    </style>
    <section class="sr-wrap">
      <div class="sr-toolbar"><div><h2 style="margin:0">Central Site Register</h2><p class="sr-muted" style="margin:5px 0 0">Pause routine inspection reminders without archiving a site. Plant Storage sites are excluded automatically.</p></div><button class="sr-btn" type="button" data-back>← Back</button></div>
      ${canEdit ? `<section class="sr-card"><h3 style="margin-top:0">Add a new site</h3><form class="sr-form" id="sr-add-form"><label>Site / project name<input name="site_name" maxlength="160" required placeholder="Enter site or project name"></label><button class="sr-btn primary" type="submit">Add site</button></form><p class="sr-status" id="sr-add-status" role="status" aria-live="polite"></p></section>` : ''}
      <section class="sr-card"><div class="sr-toolbar"><div class="sr-tabs"><button class="sr-btn" type="button" data-tab="active">Active sites</button><button class="sr-btn danger" type="button" data-tab="archived">Archived sites</button></div><span class="sr-muted" id="sr-count"></span></div><div id="sr-list" class="sr-table-wrap" style="margin-top:12px"></div></section>
      <dialog class="sr-dialog" aria-labelledby="sr-detail-title"></dialog>
    </section>`;
  root.querySelector('[data-back]').onclick = () => onBack?.();
  root.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; render(); });
  async function load() {
    const [{data: active, error: activeError}, {data: archived, error: archivedError}] = await Promise.all([
      supabase.from('dgs_sites').select('id,site_name,created_at,updated_at,automation_paused').eq('active', true).order('site_name'),
      supabase.from('dgs_sites').select('id,site_name,created_at,updated_at,automation_paused').eq('active', false).order('site_name')
    ]);
    if (activeError) throw activeError;
    if (archivedError) throw archivedError;
    activeSites = active || []; archivedSites = archived || [];
  }
  function render() {
    root.querySelectorAll('[data-tab]').forEach(b => { b.classList.toggle('primary', b.dataset.tab === 'active' && tab === 'active'); b.setAttribute('aria-pressed', String(b.dataset.tab === tab)); });
    const rows = tab === 'active' ? activeSites : archivedSites;
    root.querySelector('#sr-count').textContent = `${rows.length} ${tab} site${rows.length === 1 ? '' : 's'}`;
    const host = root.querySelector('#sr-list');
    host.innerHTML = rows.length ? `<table class="sr-table"><thead><tr><th>Site / project</th><th>Created</th><th>Pause automated tasks</th><th>Action</th></tr></thead><tbody>${rows.map(s => `<tr><td><strong>${esc(s.site_name)}</strong></td><td>${s.created_at ? new Date(s.created_at).toLocaleDateString() : '—'}</td><td>${pauseCell(s)}</td><td><div class="sr-detail-actions"><button class="sr-btn${canEdit ? ' primary' : ''}" data-details="${esc(s.id)}">${canEdit ? 'Edit site details' : 'View site details'}</button>${canArchive ? `<button class="sr-btn ${tab === 'active' ? 'danger' : 'primary'}" data-site-action="${tab === 'active' ? 'archive' : 'restore'}" data-site-id="${esc(s.id)}">${tab === 'active' ? 'Archive' : 'Restore'}</button>` : ''}</div></td></tr>`).join('')}</tbody></table>` : `<p class="sr-muted">No ${tab} sites.</p>`;
    host.querySelectorAll('[data-pause-site]').forEach(c => c.onchange = () => changePause(c.dataset.pauseSite,c));
    host.querySelectorAll('[data-details]').forEach(b => b.onclick = () => openDetails(b.dataset.details));
    host.querySelectorAll('[data-site-action]').forEach(b => b.onclick = () => changeStatus(b.dataset.siteId, b.dataset.siteAction, b));
  }
  function pauseCell(s) {
    const storage=isPlantStorage(s), paused=isSiteAutomationPaused(s);
    return `<label class="sr-pause"><input type="checkbox" data-pause-site="${esc(s.id)}" aria-label="Pause automated tasks for ${esc(s.site_name)}" ${paused?'checked':''} ${!canEdit||storage||tab!=='active'?'disabled':''}> ${storage?'Automatic':paused?'Paused':'Operational'}</label>${storage?'<div class="sr-paused-label">Plant Storage</div>':paused?'<div class="sr-paused-label">Routine tasks paused</div>':''}`;
  }
  async function changePause(id, checkbox) {
    const site=activeSites.find(s=>s.id===id);
    if(!site||busy||!canEdit||isPlantStorage(site)){checkbox.checked=isSiteAutomationPaused(site);return;}
    const next=checkbox.checked;
    const prompt=next
      ? `Pause routine inspection tasks for “${site.site_name}”? Confirm this site is not operational. Weekly inspections, daily excavation reminders and PUWER outstanding checks will pause from today. Existing sign-offs, corrective actions and records will remain.`
      : `Resume routine inspection tasks for “${site.site_name}” from today? Previously missed operational dates remain outstanding; dates during the pause will not be treated as missed inspections.`;
    if(!window.confirm(prompt)){checkbox.checked=site.automation_paused;return;}
    busy=true;
    const controls=[...root.querySelectorAll('[data-pause-site], [data-site-action], [data-details], [data-tab]')];
    const disabled=controls.map(c=>c.disabled);controls.forEach(c=>c.disabled=true);
    let saved=false;
    try {
      const {data,error}=await supabase.rpc('dgs_set_site_automation_pause_v83',{p_site_id:id,p_paused:next,p_expected_updated_at:site.updated_at});
      if(error)throw error;
      if(data!==id)throw new Error('The database did not confirm the site change.');
      saved=true;await load();render();
      window.dispatchEvent(new CustomEvent('dgs:sites-updated'));
    } catch(e) {
      if(!saved){checkbox.checked=site.automation_paused;window.alert('Could not change site pause: '+e.message);}
      else {window.alert('Site pause saved, but the register could not refresh. Reopen the register.');root.querySelector('#sr-list').textContent='Site status saved. Reopen the Site Register to refresh.';}
    } finally {busy=false;controls.forEach((c,i)=>{if(c.isConnected)c.disabled=disabled[i];});}
  }
  async function changeStatus(id, action, button) {
    if (busy || !canArchive) return;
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
  if (canEdit) root.querySelector('#sr-add-form').onsubmit = async e => {
    e.preventDefault(); if (busy) return;
    const form = e.currentTarget, input = form.elements.site_name, name = input.value.trim(), status = root.querySelector('#sr-add-status');
    if (!name) return;
    busy = true; const submit = form.querySelector('button[type=submit]'); submit.disabled = true; status.textContent = 'Saving site…';
    try {
      const {data: existing, error: findError} = await supabase.from('dgs_sites').select('id,site_name,active').ilike('site_name', name.replace(/[\\%_]/g, c => '\\' + c)).limit(1).maybeSingle();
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

  const addressFields = [
    ['address_line_1','Address line 1',200],['address_line_2','Address line 2',200],
    ['address_line_3','Address line 3',200],
    ['town_city','Town / City',100],['county','County',100],['postcode','Postcode',20],
    ['what3words','what3words (///word.word.word)',200],
    ['propeller_url','Propeller project URL',2048],['access_notes','Site access instructions / notes',2000]
  ];
  const contactFields = [
    ['contact_name','Contact name',160],['company','Company',160],['contact_role','Position / role',160],
    ['phone','Telephone / mobile',60],['email','Email address',254]
  ];
  const field = ([key,label,max], value, editable, contact = false) => {
    const v = value ?? '';
    const wide = ['address_line_3','propeller_url','access_notes'].includes(key) ? ' class="sr-field-full"' : '';
    if (!editable) return `<label${wide}>${esc(label)}<span class="sr-value">${esc(v || '—')}</span></label>`;
    const inputType = key === 'email' ? 'email' : key === 'phone' ? 'tel' : key === 'propeller_url' ? 'url' : 'text';
    return `<label${wide}>${esc(label)}${key === 'access_notes' ? `<textarea name="${key}" maxlength="${max}" rows="3">${esc(v)}</textarea>` : `<input type="${inputType}" name="${key}" maxlength="${max}" value="${esc(v)}" ${key === 'propeller_url' ? 'placeholder="https://" autocomplete="off"' : ''} ${contact && key === 'contact_name' ? 'required' : ''}>`}</label>`;
  };
  // Accept optional HTTPS project links only, never executable schemes or URL credentials.
  const safePropellerUrl = value => {
    const raw = String(value ?? '').trim();
    if (!raw || raw.length > 2048 || !/^https:\/\/[^/?#@\s\x00-\x1f\x7f\\]+(?:[/?#][^\s\x00-\x1f\x7f\\]*)?$/i.test(raw)) return '';
    try {
      const url = new URL(raw);
      return url.protocol === 'https:' && url.hostname && !url.username && !url.password ? raw : '';
    } catch {
      return '';
    }
  };
  const addressKeys = ['address_line_1','address_line_2','address_line_3','town_city','county','postcode'];
  const mapLinks = details => {
    const words = String(details.what3words || '').replace(/^\/\/\//,'');
    const validWords = /^[^./\s]+\.[^./\s]+\.[^./\s]+$/u.test(words);
    const propeller = safePropellerUrl(details.propeller_url);
    if (!validWords && !propeller) return '';
    return `<div class="sr-links">${validWords ? `<a href="https://what3words.com/${esc(encodeURIComponent(words))}" target="_blank" rel="noopener noreferrer">Open in what3words</a>` : ''}${propeller ? `<a href="${esc(propeller)}" target="_blank" rel="noopener noreferrer">Open in Propeller</a>` : ''}</div>`;
  };
  // Draft only: no automatic sending, recipient or server email credentials.
  // Use the saved values rather than unsaved edits in the form.
  const buildSiteEmail = (site, details, contacts) => {
    const clean = v => String(v ?? '').trim();
    const address = addressKeys.map(k=>clean(details[k])).filter(Boolean);
    const words = clean(details.what3words).replace(/^\/\/\//,'');
    const validWords = /^[^./\s]+\.[^./\s]+\.[^./\s]+$/u.test(words);
    const propeller = safePropellerUrl(details.propeller_url);
    const lines = [
      'DYNAMIC GROUND SOLUTIONS',
      'Site details',
      '',
      'Site / project: ' + clean(site.site_name),
      'Status: ' + (site.active ? 'Active site' : 'Archived site'),
      '',
      'Site address:',
      ...(address.length ? address : ['Not recorded']),
      '',
      'what3words: ' + (validWords ? '///' + words : 'Not recorded'),
      ...(validWords ? ['what3words map: https://what3words.com/' + encodeURIComponent(words)] : []),
      ...(propeller ? ['Propeller project: ' + propeller] : []),
      '',
      'Site access instructions / notes:',
      clean(details.access_notes) || 'Not recorded',
      '',
      'Site contacts:'
    ];
    if (!contacts.length) lines.push('No contacts recorded.');
    contacts.forEach((contact,index)=>{
      lines.push('', (contact.is_primary ? 'Primary contact' : 'Contact ' + (index+1)) + ': ' + clean(contact.contact_name));
      for (const [key,label] of contactFields.slice(1)) {
        const value=clean(contact[key]);
        if(value) lines.push(label+': '+value);
      }
    });
    const subject = 'DGS Site Details – ' + clean(site.site_name).replace(/[\r\n]+/g,' ');
    const body = lines.join('\n').replace(/\r\n|\r|\n/g,'\r\n');
    return 'mailto:?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
  };
  let detailRequest = 0;
  async function openDetails(id) {
    if (busy) return;
    const dialog = root.querySelector('dialog');
    if (dialog.open) return;
    const request = ++detailRequest;
    dialog.innerHTML = '<h2 id="sr-detail-title">Site details</h2><p role="status">Loading site details…</p><button type="button" class="sr-btn" data-close>Close</button>';
    dialog.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.oncancel = null;
    dialog.showModal();
    try {
      // Fetch the site version first, then associated records, then verify the version
      // to avoid loading contact/address data from different saves.
      const siteResult = await supabase.from('dgs_sites').select('id,site_name,updated_at,active,automation_paused').eq('id',id).single();
      if (siteResult.error) throw siteResult.error;
      const site = siteResult.data;
      const [detailResult, contactResult] = await Promise.all([
        supabase.from('dgs_site_details').select('site_id,'+addressFields.map(([key])=>key).join(',')).eq('site_id',id).maybeSingle(),
        supabase.from('dgs_site_contacts').select('*').eq('site_id',id).order('sort_order')
      ]);
      if (detailResult.error) throw detailResult.error;
      if (contactResult.error) throw contactResult.error;
      const version = await supabase.from('dgs_sites').select('updated_at').eq('id',id).single();
      if (version.error) throw version.error;
      if (version.data.updated_at !== site.updated_at) throw new Error('Site changed while loading. Please reopen.');
      if (!dialog.open || request !== detailRequest) return;
      const details = detailResult.data || {};
      const contacts = contactResult.data || [];
      dialog.innerHTML = `<div class="sr-toolbar"><h2 id="sr-detail-title" style="margin:0">${canEdit?'Edit site details':'View site details'}</h2><button type="button" class="sr-btn" data-close>Close</button></div>
        <form data-detail-form>
          <p class="sr-muted">${site.active?(isPlantStorage(site)?'Active site · Plant Storage (automatic tasks excluded)':isSiteAutomationPaused(site)?'Active site · Routine tasks paused':'Active site · Operational'):'Archived site'}</p>
          <div class="sr-wide">${field(['site_name','Site / project name',160],site.site_name,canEdit)}</div>
          <h3>Site address and location</h3><div class="sr-grid">${addressFields.map(f=>field(f,details[f[0]],canEdit)).join('')}</div>
          ${mapLinks(details)}
          <h3>Site contacts</h3><div data-contacts></div>
          ${canEdit?'<button type="button" class="sr-btn" data-add-contact>+ Add additional contact</button>':''}
          <p class="sr-status" data-detail-status role="status" aria-live="polite"></p>
          <div class="sr-toolbar">
            <button type="button" class="sr-btn" data-close>${canEdit?'Cancel':'Close'}</button>
            <div class="sr-detail-actions">
              ${canEmailDetails?'<button type="button" class="sr-btn primary" data-email-details>Email site details</button>':''}
              ${canEdit?'<button class="sr-btn primary" type="submit">Save site details</button>':''}
            </div>
          </div>
        </form>`;
      const form = dialog.querySelector('form');
      if (canEdit) form.querySelector('[name=site_name]').required = true;
      const host = dialog.querySelector('[data-contacts]');
      let saving = false, dirty = false;
      if(canEdit){
        form.addEventListener('input',()=>{dirty=true;});
        form.addEventListener('change',()=>{dirty=true;});
      }
      if(canEmailDetails)dialog.querySelector('[data-email-details]').onclick=()=>{
        if(saving)return;
        const status=dialog.querySelector('[data-detail-status]');
        if(dirty){
          status.textContent='Save your site changes and reopen the site before emailing the details.';
          return;
        }
        try{
          window.location.href=buildSiteEmail(site,details,contacts);
          status.textContent='If your email app opens, enter the recipient, review the details and send.';
        }catch(err){
          status.textContent='Could not open the email draft. Check your default email app.';
        }
      };
      dialog.oncancel = e => { if (saving) e.preventDefault(); };
      dialog.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>{if(!saving)dialog.close();});
      const addContact = (contact = {}) => {
        const node = document.createElement('section');
        node.className='sr-contact';
        node.dataset.id=contact.id || '';
        const phone=String(contact.phone||'').replace(/[^+0-9]/g,'');
        const mail=String(contact.email||'');
        const links=`<div class="sr-links">${phone ? `<a href="tel:${esc(phone)}">Call contact</a>` : ''}${/^[^\s@]+@[^\s@]+$/.test(mail) ? `<a href="mailto:${esc(encodeURIComponent(mail))}">Email contact</a>` : ''}</div>`;
        node.innerHTML=`<div class="sr-toolbar"><strong>${canEdit?'Contact':esc(contact.contact_name || 'Contact')}</strong>${canEdit?'<button type="button" class="sr-btn danger" data-remove>Remove contact</button>':contact.is_primary?'<span class="sr-muted">Primary contact</span>':''}</div><div class="sr-grid">${contactFields.map(f=>field(f,contact[f[0]],canEdit,true)).join('')}</div>${canEdit?`<label data-primary><input type="radio" name="primary_contact" ${contact.is_primary?'checked':''}> Primary site contact</label>`:''}${links}`;
        host.querySelector('[data-empty]')?.remove();
        host.append(node);
        if(canEdit)node.querySelector('[data-remove]').onclick=()=>{dirty=true;node.remove();if(!host.children.length)host.innerHTML='<p class="sr-muted" data-empty>No contacts added.</p>';};
      };
      if (!contacts.length) host.innerHTML='<p class="sr-muted" data-empty>No contacts added.</p>';
      contacts.forEach(addContact);
      // View-only forms must never initiate a save, including implicit submissions.
      if(!canEdit){form.onsubmit=e=>e.preventDefault();return;}
      dialog.querySelector('[data-add-contact]').onclick=()=>{dirty=true;addContact({is_primary:!host.querySelector('.sr-contact')});};
      form.onsubmit=async e=>{
        e.preventDefault();if(saving)return;
        const status=dialog.querySelector('[data-detail-status]');
        const fields=Object.fromEntries(addressFields.map(([k])=>[k,form.elements[k].value.trim()]));
        fields.what3words=fields.what3words.replace(/^\/\/\//,'');
        if(fields.what3words&&!/^[^./\s]+\.[^./\s]+\.[^./\s]+$/u.test(fields.what3words)){status.textContent='Enter what3words as three words separated by full stops.';return;}
        if(fields.propeller_url&&!safePropellerUrl(fields.propeller_url)){status.textContent='Enter a valid HTTPS Propeller project URL, or leave the field blank.';return;}
        const payload=[...host.querySelectorAll('.sr-contact')].map(n=>({
          id:n.dataset.id||null,...Object.fromEntries(contactFields.map(([k])=>[k,n.querySelector(`[name="${k}"]`).value.trim()])),
          is_primary:n.querySelector('[name=primary_contact]').checked
        }));
        if(!form.elements.site_name.value.trim()||payload.some(c=>!c.contact_name)){status.textContent='Site name and each contact name are required.';return;}
        saving=true;status.textContent='Saving site details…';
        const controls=[...form.querySelectorAll('input,textarea,button'),...dialog.querySelectorAll('[data-close]')];controls.forEach(el=>el.disabled=true);
        try {
          const {error}=await supabase.rpc('dgs_save_site_details',{p_site_id:id,p_expected_updated_at:site.updated_at,p_site_name:form.elements.site_name.value.trim(),p_details:fields,p_contacts:payload});
          if(error)throw error;
          dialog.close();
          window.dispatchEvent(new CustomEvent('dgs:sites-updated'));
          try{await load();render();}catch(err){window.alert('Site details were saved, but the register could not refresh: '+err.message);}
        } catch(err){status.textContent='Could not save site details: '+err.message;}
        finally{saving=false;controls.forEach(el=>el.disabled=false);}
      };
    } catch(err) {
      if(!dialog.open || request !== detailRequest)return;
      dialog.innerHTML=`<h2 id="sr-detail-title">Site details</h2><p role="alert">${esc(err.message||'Could not load details')}</p><button class="sr-btn" data-close>Close</button>`;
      dialog.querySelector('[data-close]').onclick=()=>dialog.close();
    }
  }
  async function init() { root.querySelector('#sr-list').textContent = 'Loading sites…'; try { await load(); render(); } catch(e) { root.querySelector('#sr-list').textContent = `Could not load sites: ${e.message}`; } }
  init();
  return {refresh: async () => {await load(); render();}, destroy: () => {root.innerHTML = '';}};
}
