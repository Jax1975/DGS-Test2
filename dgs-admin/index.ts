import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const ROLES = ["Super Admin","Admin","Commercial","Estimating","Plant","Manager", "Ops Manager","Supervisor","Cabin Team","Engineer","Operator","office","Design Team","Client","Health & Safety"];
const json = (body: unknown, status=200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    if (!service) throw new Error("Supabase service role key is not configured");
    const authHeader = req.headers.get("Authorization") || "";
    const callerClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
    const { data: { user: caller }, error: authError } = await callerClient.auth.getUser();
    if (authError || !caller) return json({ error: "Unauthorised" }, 401);
    const admin = createClient(url, service);
    const { data: actor, error: actorError } = await admin.from("dgs_profiles").select("id,email,role,status").eq("id", caller.id).single();
    console.log("DGS ADMIN CHECK:", {
  callerId: caller?.id,
  actorId: actor?.id,
  actorRole: actor?.role,
  actorStatus: actor?.status,
  actorError: actorError?.message
});
    if (actorError || actor?.status !== "active") return json({ error: "An active DGS account is required" }, 403);
    const body = await req.json();
    const action = body.action;
    const targetId = body.user_id;
    const toolboxUserActions = ["create_toolbox_session", "save_toolbox_attendees", "get_toolbox_session_attendees", "cancel_toolbox_session", "signoff_toolbox_session", "search_toolbox_users", "get_toolbox_pdf_assets", "create_one_off_toolbox_session", "acknowledge_handbook"];
    const plantCheckUserActions = ["list_plant_supervisors", "list_plant_inspections", "update_plant_inspection", "create_plant_inspection_signoff", "list_my_plant_signoffs", "signoff_plant_inspection", "notify_plant_isolation"];
    const canEditPlantInspections = ["Super Admin", "Admin", "Plant", "Manager", "Ops Manager", "Supervisor"].includes(actor.role);
    const toolboxAdminActions = ["list_tbt_sites", "create_tbt_site", "create_toolbox_talk", "update_toolbox_talk", "archive_toolbox_talk", "assign_toolbox_talk", "remove_toolbox_assignment"];
    const isToolboxAdmin = ["Super Admin", "Admin", "Health & Safety"].includes(actor.role);
    if (!toolboxUserActions.includes(action) && !toolboxAdminActions.includes(action) && !plantCheckUserActions.includes(action) && !isToolboxAdmin) {
      return json({ error: "Administrator access required" }, 403);
    }

    // PUWER supervisor selection and two-stage inspection sign-off.
    if (action === "list_plant_supervisors") {
      const [{ data: roleAccess, error: roleAccessError }, { data: userAccess, error: userAccessError }] = await Promise.all([
        admin.from("dgs_role_permissions").select("allowed").eq("role", actor.role).eq("app_key", "plant_checks").maybeSingle(),
        admin.from("dgs_user_permissions").select("allowed").eq("user_id", caller.id).eq("app_key", "plant_checks").maybeSingle()
      ]);
      if (roleAccessError) throw roleAccessError;
      if (userAccessError) throw userAccessError;
      const hasPlantAccess = userAccess?.allowed ?? roleAccess?.allowed ?? false;
      if (!hasPlantAccess) return json({ error: "You do not have access to PUWER Plant Checks" }, 403);
      const { data, error } = await admin.from("dgs_profiles")
        .select("id,full_name,email,role")
        .eq("status", "active").is("deleted_at", null)
        .in("role", ["Supervisor", "Manager", "Ops Manager", "Plant"])
        .order("full_name", { ascending: true });
      if (error) throw error;
      const candidates = data || [];
      const ids = candidates.map(u => u.id);
      const [{ data: roleRows, error: roleRowsError }, { data: userRows, error: userRowsError }] = await Promise.all([
        admin.from("dgs_role_permissions").select("role,allowed").eq("app_key", "plant_checks").in("role", ["Supervisor", "Manager", "Ops Manager", "Plant"]),
        ids.length ? admin.from("dgs_user_permissions").select("user_id,allowed").eq("app_key", "plant_checks").in("user_id", ids) : Promise.resolve({ data: [], error: null })
      ]);
      if (roleRowsError) throw roleRowsError;
      if (userRowsError) throw userRowsError;
      const roleAllowed = new Map((roleRows || []).map(row => [row.role, row.allowed]));
      const userAllowed = new Map((userRows || []).map(row => [row.user_id, row.allowed]));
      const supervisorsWithAccess = candidates.filter(u => String(u.full_name || "").trim() && (userAllowed.has(u.id) ? userAllowed.get(u.id) : roleAllowed.get(u.role) === true));
      return json({ success: true, supervisors: supervisorsWithAccess.map(u => ({ id: u.id, name: u.full_name, email: u.email || "", role: u.role })) });
    }

    if (action === "list_plant_inspections") {
      const [{ data: roleAccess, error: roleAccessError }, { data: userAccess, error: userAccessError }] = await Promise.all([
        admin.from("dgs_role_permissions").select("allowed").eq("role", actor.role).eq("app_key", "plant_checks").maybeSingle(),
        admin.from("dgs_user_permissions").select("allowed").eq("user_id", caller.id).eq("app_key", "plant_checks").maybeSingle()
      ]);
      if (roleAccessError) throw roleAccessError;
      if (userAccessError) throw userAccessError;
      const hasPlantAccess = userAccess?.allowed ?? roleAccess?.allowed ?? false;
      if (!hasPlantAccess) return json({ error: "You do not have access to PUWER Plant Checks" }, 403);
      const from = String(body.from || "");
      const to = String(body.to || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
        return json({ error: "A valid inspection date range is required" }, 400);
      }
      const { data: records, error } = await admin.from("dgs_inspections")
        .select("id,user_id,plant_id,site_id,inspection_date,inspection_data,created_at")
        .gte("inspection_date", from).lte("inspection_date", to)
        .order("created_at", { ascending: false }).limit(1000);
      if (error) throw error;
      const taskIds = (records || []).map(record => record.inspection_data?.supervisorTaskId).filter(Boolean);
      let taskById = new Map();
      if (taskIds.length) {
        const { data: tasks, error: tasksError } = await admin.from("dgs_tasks")
          .select("id,assigned_to,status,title").in("id", taskIds);
        if (tasksError) throw tasksError;
        taskById = new Map((tasks || []).map(task => [task.id, task]));
      }
      const inspections = (records || []).map(record => ({
        ...record,
        supervisor_task: taskById.get(record.inspection_data?.supervisorTaskId) || null
      }));
      return json({ success: true, inspections });
    }

    if (action === "update_plant_inspection") {
      if (!canEditPlantInspections) return json({ error: "You are not authorised to edit PUWER inspections" }, 403);
      const [{ data: roleAccess, error: roleAccessError }, { data: userAccess, error: userAccessError }] = await Promise.all([
        admin.from("dgs_role_permissions").select("allowed").eq("role", actor.role).eq("app_key", "plant_checks").maybeSingle(),
        admin.from("dgs_user_permissions").select("allowed").eq("user_id", caller.id).eq("app_key", "plant_checks").maybeSingle()
      ]);
      if (roleAccessError) throw roleAccessError;
      if (userAccessError) throw userAccessError;
      if (!(userAccess?.allowed ?? roleAccess?.allowed ?? false)) return json({ error: "You do not have access to PUWER Plant Checks" }, 403);
      const inspectionId = String(body.inspection_id || "");
      const incoming = body.inspection_data;
      if (!inspectionId || !incoming || typeof incoming !== "object" || Array.isArray(incoming)) return json({ error: "A valid inspection record and inspection data are required" }, 400);
      const { data: existing, error: existingError } = await admin.from("dgs_inspections")
        .select("id,inspection_data").eq("id", inspectionId).single();
      if (existingError) throw existingError;
      const existingData = existing.inspection_data || {};
      const protectedKeys = ["supervisorSignoffStatus", "supervisorTaskId", "supervisorAssignedAt", "supervisorSignedAt", "supervisorSignedBy", "supervisorSignoffName"];
      const updatedData = { ...incoming, lastEditedAt: new Date().toISOString(), lastEditedBy: caller.id };
      for (const key of protectedKeys) if (existingData[key] !== undefined) updatedData[key] = existingData[key];
      if (existingData.details?.plantId) updatedData.details = { ...(updatedData.details || {}), plantId: existingData.details.plantId };
      if (existingData.details?.siteId) updatedData.details = { ...(updatedData.details || {}), siteId: existingData.details.siteId };
      const { error: updateError } = await admin.from("dgs_inspections").update({ inspection_data: updatedData }).eq("id", inspectionId);
      if (updateError) throw updateError;
      return json({ success: true, inspection_id: inspectionId });
    }

    if (action === "notify_plant_isolation") {
      const inspectionId = String(body.inspection_id || "");
      if (!inspectionId) return json({ error: "Inspection ID is required" }, 400);
      const { data: inspection, error: inspectionError } = await admin.from("dgs_inspections")
        .select("id,site_id,inspection_date,inspection_data").eq("id", inspectionId).single();
      if (inspectionError) throw inspectionError;
      const data = inspection.inspection_data || {};
      const outcome = [data.status, data.outcome, data.details?.status]
        .filter((v: unknown) => v !== null && v !== undefined)
        .map((v: unknown) => String(v).trim().toLowerCase()).join(" ");
      if (!outcome.includes("do not use") && !outcome.includes("isolate")) {
        return json({ success: true, notified: 0, skipped: "Outcome is not Do not use / isolate" });
      }
      const { data: plantUsers, error: usersError } = await admin.from("dgs_profiles")
        .select("id").eq("role", "Plant").eq("status", "active").is("deleted_at", null);
      if (usersError) throw usersError;
      const recipientIds = (plantUsers || []).map((u: any) => u.id);
      if (!recipientIds.length) return json({ success: true, notified: 0 });
      const title = "PUWER DO NOT USE – plant isolated";
      const { data: existing, error: existingError } = await admin.from("dgs_notifications")
        .select("user_id").eq("related_id", inspectionId).eq("title", title).in("user_id", recipientIds);
      if (existingError) throw existingError;
      const already = new Set((existing || []).map((n: any) => n.user_id));
      const details = data.details || {};
      const plantLabel = [details.plantType, details.make, details.fleetNumber].filter(Boolean).join(" – ") || "Plant asset";
      const rows = recipientIds.filter((id: string) => !already.has(id)).map((id: string) => ({
        user_id: id,
        title,
        message: `${plantLabel} at ${details.site || "the recorded site"} was marked DO NOT USE / ISOLATE on ${inspection.inspection_date || data.date || "the inspection date"}. Open PUWER Plant Checks to review the inspection and isolation details.`,
        app_key: "plant_checks",
        related_id: inspectionId
      }));
      if (rows.length) {
        const { error: insertError } = await admin.from("dgs_notifications").insert(rows);
        if (insertError) throw insertError;
      }
      return json({ success: true, notified: rows.length });
    }

    if (action === "create_plant_inspection_signoff") {
      const inspectionId = String(body.inspection_id || "");
      const supervisorId = String(body.supervisor_id || "");
      if (!inspectionId || !supervisorId) return json({ error: "Inspection and selected supervisor are required" }, 400);
      const { data: inspection, error: inspectionError } = await admin.from("dgs_inspections")
        .select("id,user_id,plant_id,site_id,inspection_date,inspection_data").eq("id", inspectionId).single();
      if (inspectionError) throw inspectionError;
      if (inspection.user_id !== caller.id) return json({ error: "You can only assign sign-off for an inspection you submitted" }, 403);
      const inspectionData = inspection.inspection_data || {};
      const details = inspectionData.details || {};
      if (details.signoffSupervisorId !== supervisorId) return json({ error: "The selected supervisor does not match the inspection record" }, 400);
      const { data: supervisor, error: supervisorError } = await admin.from("dgs_profiles")
        .select("id,full_name,role,status").eq("id", supervisorId).is("deleted_at", null).single();
      if (supervisorError) throw supervisorError;
      if (supervisor.status !== "active" || !["Supervisor", "Manager", "Ops Manager", "Plant"].includes(supervisor.role)) {
        return json({ error: "The selected supervisor is no longer an active authorised user" }, 409);
      }
      if (inspectionData.supervisorTaskId) return json({ success: true, task_id: inspectionData.supervisorTaskId, already_assigned: true });
      const plantLabel = [details.plantType, details.make, details.fleetNumber].filter(Boolean).join(" – ") || "Plant asset";

      // Notify active Plant-role users for all recognised Do not use / isolate outcome labels.
      // Run this before any existing-task early return so a missing alert can be repaired on retry.
      const outcomeText = [inspectionData.status, inspectionData.outcome, details.status]
        .filter((value: unknown) => value !== null && value !== undefined)
        .map((value: unknown) => String(value).trim().toLowerCase())
        .join(" ");
      const isIsolated = outcomeText.includes("do not use") || outcomeText.includes("isolate");
      if (isIsolated) {
        const { data: plantUsers, error: plantUsersError } = await admin.from("dgs_profiles")
          .select("id").eq("role", "Plant").eq("status", "active").is("deleted_at", null);
        if (plantUsersError) throw plantUsersError;
        const ids = (plantUsers || []).map((u: any) => u.id);
        if (ids.length) {
          const [{ data: roleAccess, error: roleError }, { data: userAccess, error: userError }] = await Promise.all([
            admin.from("dgs_role_permissions").select("allowed").eq("role", "Plant").eq("app_key", "plant_checks").maybeSingle(),
            admin.from("dgs_user_permissions").select("user_id,allowed").eq("app_key", "plant_checks").in("user_id", ids)
          ]);
          if (roleError) throw roleError;
          if (userError) throw userError;
          const overrides = new Map((userAccess || []).map((r: any) => [r.user_id, r.allowed]));
          const recipients = ids.filter((id: string) => overrides.has(id)
            ? overrides.get(id) === true
            : roleAccess?.allowed === true);
          if (recipients.length) {
            const { data: existingAlerts, error: existingError } = await admin.from("dgs_notifications")
              .select("user_id")
              .eq("related_id", inspection.id)
              .eq("title", "PUWER DO NOT USE – plant isolated")
              .in("user_id", recipients);
            if (existingError) throw existingError;
            const sent = new Set((existingAlerts || []).map((n: any) => n.user_id));
            const rows = recipients.filter((id: string) => !sent.has(id)).map((id: string) => ({
              user_id: id,
              title: "PUWER DO NOT USE – plant isolated",
              message: `${plantLabel} at ${details.site || "the recorded site"} has been marked DO NOT USE / ISOLATE. Review the inspection and isolation details.`,
              app_key: "plant_checks",
              related_id: inspection.id
            }));
            if (rows.length) {
              const { error: insertError } = await admin.from("dgs_notifications").insert(rows);
              if (insertError) throw insertError;
            }
          }
        }
      }

      const { data: existingTask, error: existingTaskError } = await admin.from("dgs_tasks")
        .select("id").eq("assigned_to", supervisorId).like("title", "PUWER sign-off:%")
        .ilike("description", `%Inspection ID: ${inspection.id}%`).maybeSingle();
      if (existingTaskError) throw existingTaskError;
      if (existingTask?.id) {
        const { error: linkError } = await admin.from("dgs_inspections").update({ inspection_data: { ...inspectionData, supervisorSignoffStatus: "pending", supervisorTaskId: existingTask.id } }).eq("id", inspection.id);
        if (linkError) throw linkError;
        return json({ success: true, task_id: existingTask.id, already_assigned: true });
      }
      const { data: task, error: taskError } = await admin.from("dgs_tasks").insert({
        title: `PUWER sign-off: ${plantLabel}`,
        description: `Review and sign off the PUWER inspection for ${details.site || "the recorded site"} (${inspection.inspection_date || inspectionData.date || "date not recorded"}). Inspection ID: ${inspection.id}`,
        due_date: inspection.inspection_date || inspectionData.date || null,
        status: "outstanding",
        assigned_to: supervisorId,
        created_by: caller.id
      }).select("id").single();
      if (taskError) throw taskError;
      const updatedData = {
        ...inspectionData,
        supervisorSignoffStatus: "pending",
        supervisorTaskId: task.id,
        supervisorAssignedAt: new Date().toISOString()
      };
      const { error: updateError } = await admin.from("dgs_inspections").update({ inspection_data: updatedData }).eq("id", inspection.id);
      if (updateError) throw updateError;
      const { error: notificationError } = await admin.from("dgs_notifications").insert({
        user_id: supervisorId,
        title: "PUWER inspection sign-off required",
        message: `${plantLabel} at ${details.site || "the recorded site"} is awaiting your review and sign-off.`,
        app_key: "plant_checks",
        related_id: inspection.id
      });
      if (notificationError) console.warn("PUWER sign-off notification could not be created:", notificationError.message);

      return json({ success: true, task_id: task.id });
    }

    if (action === "list_my_plant_signoffs") {
      const { data: tasks, error: taskError } = await admin.from("dgs_tasks")
        .select("id,title,description,due_date,status,created_at")
        .eq("assigned_to", caller.id).eq("status", "outstanding")
        .like("title", "PUWER sign-off:%").order("created_at", { ascending: false });
      if (taskError) throw taskError;
      const ids = (tasks || []).map(t => String(t.description || "").match(/Inspection ID:\s*([0-9a-f-]{36})/i)?.[1]).filter(Boolean);
      if (!ids.length) return json({ success: true, items: [] });
      const { data: records, error: recordsError } = await admin.from("dgs_inspections")
        .select("id,user_id,plant_id,site_id,inspection_date,inspection_data,created_at").in("id", ids);
      if (recordsError) throw recordsError;
      const taskByInspection = new Map((tasks || []).map(t => [String(t.description || "").match(/Inspection ID:\s*([0-9a-f-]{36})/i)?.[1], t]));
      return json({ success: true, items: (records || []).map(record => ({ ...record, task: taskByInspection.get(record.id) || null })) });
    }

    if (action === "signoff_plant_inspection") {
      const inspectionId = String(body.inspection_id || "");
      const taskId = String(body.task_id || "");
      const signerName = String(body.signer_name || "").trim();
      if (!inspectionId || !taskId || !signerName) return json({ error: "Inspection, task and sign-off name are required" }, 400);
      const { data: task, error: taskError } = await admin.from("dgs_tasks")
        .select("id,assigned_to,status,description").eq("id", taskId).single();
      if (taskError) throw taskError;
      if (task.assigned_to !== caller.id) return json({ error: "This sign-off task is assigned to another user" }, 403);
      if (!String(task.description || "").includes(`Inspection ID: ${inspectionId}`)) return json({ error: "The task does not match this inspection" }, 400);
      const { data: inspection, error: inspectionError } = await admin.from("dgs_inspections")
        .select("id,inspection_data").eq("id", inspectionId).single();
      if (inspectionError) throw inspectionError;
      const current = inspection.inspection_data || {};
      if (current.supervisorTaskId !== taskId) return json({ error: "This inspection is not assigned to this sign-off task" }, 409);
      if (current.supervisorSignoffStatus === "completed") {
        if (task.status !== "completed") {
          const { error: repairTaskError } = await admin.from("dgs_tasks").update({ status: "completed" }).eq("id", taskId).eq("assigned_to", caller.id);
          if (repairTaskError) throw repairTaskError;
        }
        return json({ success: true, already_completed: true });
      }
      if (current.supervisorSignoffStatus !== "pending") return json({ error: "This inspection is not awaiting your sign-off" }, 409);
      const signedAt = new Date().toISOString();
      const updatedData = {
        ...current,
        details: { ...(current.details || {}), supervisorDateTime: signedAt },
        supervisorSignoffStatus: "completed",
        supervisorSignedAt: signedAt,
        supervisorSignedBy: caller.id,
        supervisorSignoffName: signerName
      };
      const { error: updateError } = await admin.from("dgs_inspections").update({ inspection_data: updatedData }).eq("id", inspectionId);
      if (updateError) throw updateError;
      const { error: completeError } = await admin.from("dgs_tasks").update({ status: "completed" }).eq("id", taskId).eq("assigned_to", caller.id);
      if (completeError) throw completeError;
      return json({ success: true, signed_at: signedAt });
    }

    // Create short-lived signed URLs for the original TBT and its signature images.
    // The service-role client reads the private bucket so browser Storage RLS does
    // not incorrectly mask existing signature objects as "Object not found".
    if (action === "get_toolbox_pdf_assets") {
      const sessionId = String(body.session_id || "");
      if (!sessionId) return json({ error: "A completed attendance session is required" }, 400);
      const { data: record, error: recordError } = await admin.from("dgs_toolbox_tbt_sessions")
        .select("id,batch_id,toolbox_talk_id,supervisor_id,deliverer_id,submitted_at,deliverer_signature_path")
        .eq("id", sessionId).single();
      if (recordError) throw recordError;
      if (!record.submitted_at) return json({ error: "This Toolbox Talk has not been signed off yet" }, 409);

      let authorised = isToolboxAdmin || record.supervisor_id === caller.id || record.deliverer_id === caller.id;
      if (!authorised && record.batch_id) {
        const { data: assigned, error: assignedError } = await admin.from("dgs_toolbox_tbt_tasks")
          .select("id").eq("batch_id", record.batch_id).eq("user_id", caller.id).maybeSingle();
        if (assignedError) throw assignedError;
        authorised = !!assigned;
      }
      if (!authorised) return json({ error: "You are not authorised to download this completed Toolbox Talk" }, 403);

      const [{ data: talk, error: talkError }, { data: attendees, error: attendeesError }] = await Promise.all([
        admin.from("dgs_toolbox_talks").select("storage_path,status,reference").eq("id", record.toolbox_talk_id).single(),
        admin.from("dgs_toolbox_tbt_attendees").select("signature_path").eq("session_id", sessionId).order("row_number")
      ]);
      if (talkError) throw talkError;
      if (attendeesError) throw attendeesError;
      const isOneOff = String(talk?.reference || "").startsWith("ONE-OFF-");
      if (!isOneOff && !talk?.storage_path) return json({ error: "The original Toolbox Talk PDF could not be located" }, 404);
      let originalUrl: string | null = null;
      if (!isOneOff) {
        const { data: original, error: originalError } = await admin.storage.from("dgs-toolbox-talks").createSignedUrl(talk.storage_path, 180);
        if (originalError) throw originalError;
        originalUrl = original.signedUrl;
      }
      const attendeeSignatures = [];
      for (const attendee of attendees || []) {
        if (!attendee.signature_path) continue;
        const { data, error } = await admin.storage.from("dgs-toolbox-signatures").createSignedUrl(attendee.signature_path, 180);
        if (error) throw error;
        attendeeSignatures.push({ path: attendee.signature_path, url: data.signedUrl });
      }
      let delivererSignatureUrl: string | null = null;
      if (record.deliverer_signature_path) {
        const { data, error } = await admin.storage.from("dgs-toolbox-signatures").createSignedUrl(record.deliverer_signature_path, 180);
        if (error) throw error;
        delivererSignatureUrl = data.signedUrl;
      }
      return json({ success: true, original_url: originalUrl, is_one_off: isOneOff, attendee_signatures: attendeeSignatures, deliverer_signature_url: delivererSignatureUrl });
    }

    if (action === "search_toolbox_users") {
      if (!isToolboxAdmin && !["Manager", "Ops Manager", "Supervisor", "Engineer"].includes(actor.role)) return json({ error: "Toolbox Talk access required" }, 403);
      const term = String(body.query || "").trim().replace(/[,%()]/g, " ");
      if (term.length < 2) return json({ success: true, users: [] });
      const pattern = `%${term}%`;
      const { data, error } = await admin.from("dgs_profiles")
        .select("id,full_name,email,company,role")
        .eq("status", "active").is("deleted_at", null)
        .or(`full_name.ilike.${pattern},email.ilike.${pattern},company.ilike.${pattern}`)
        .order("full_name", { ascending: true }).limit(25);
      if (error) throw error;
      return json({ success: true, users: data || [] });
    }

    // Return deleted accounts with their original details from the audit log.
    // This action is restricted to Super Admins and runs server-side with the service key.
    if (action === "list_deleted_users") {
      if (actor.role !== "Super Admin") {
        return json({ error: "Only a Super Admin can view deleted accounts" }, 403);
      }

      const { data: deletedProfiles, error: deletedProfilesError } = await admin
        .from("dgs_profiles")
        .select("id,full_name,email,role,status,deleted_at")
        .not("deleted_at", "is", null)
        .order("deleted_at", { ascending: false });

      if (deletedProfilesError) throw deletedProfilesError;
      if (!deletedProfiles?.length) return json({ success: true, users: [] });

      const deletedIds = deletedProfiles.map((user: any) => user.id);
      const { data: deletionRecords, error: deletionRecordsError } = await admin
        .from("dgs_audit_log")
        .select("target_user_id,target_email,details,created_at")
        .in("target_user_id", deletedIds)
        .eq("action", "user_deleted")
        .order("created_at", { ascending: false });

      if (deletionRecordsError) throw deletionRecordsError;

      const latestDeletionByUser = new Map<string, any>();
      for (const record of deletionRecords || []) {
        if (!latestDeletionByUser.has(record.target_user_id)) {
          latestDeletionByUser.set(record.target_user_id, record);
        }
      }

      const users = deletedProfiles.map((user: any) => {
        const deletion = latestDeletionByUser.get(user.id);
        return {
          id: user.id,
          full_name: deletion?.details?.original_name || null,
          email: deletion?.target_email || user.email,
          role: deletion?.details?.previous_role || user.role,
          deleted_at: user.deleted_at
        };
      });

      return json({ success: true, users });
    }

    // Permanent TBT site register: independent of assignment/session history.
    if (action === "list_tbt_sites") {
      if (!isToolboxAdmin) return json({ error: "Toolbox Talk administrator access required" }, 403);
      const { data, error } = await admin.from("dgs_sites").select("id,site_name").eq("active", true).order("site_name");
      if (error) throw error;
      return json({ success: true, sites: data || [] });
    }
    if (action === "create_tbt_site") {
      if (!isToolboxAdmin) return json({ error: "Toolbox Talk administrator access required" }, 403);
      const siteName = String(body.site_name || "").trim();
      if (!siteName || siteName.length > 160) return json({ error: "Enter a site name of up to 160 characters" }, 400);
      const { data: existing, error: findError } = await admin.from("dgs_sites").select("id,site_name,active").ilike("site_name", siteName).limit(1).maybeSingle();
      if (findError) throw findError;
      if (existing) {
        if (!existing.active) { const { error: restoreError } = await admin.from("dgs_sites").update({ active: true }).eq("id", existing.id); if (restoreError) throw restoreError; }
        return json({ success: true, site: { id: existing.id, site_name: existing.site_name } });
      }
      const { data, error } = await admin.from("dgs_sites").insert({ site_name: siteName, active: true, created_by: caller.id }).select("id,site_name").single();
      if (error) throw error;
      return json({ success: true, site: data });
    }

    // Toolbox Talks: administrators manage the library and assignments.
    if (action === "create_toolbox_talk" || action === "update_toolbox_talk" || action === "archive_toolbox_talk") {
      if (!isToolboxAdmin) return json({ error: "Toolbox Talk administrator access required" }, 403);

      if (action === "archive_toolbox_talk") {
        const talkId = String(body.toolbox_talk_id || "");
        if (!talkId) return json({ error: "A toolbox talk is required" }, 400);
        const { error } = await admin.from("dgs_toolbox_talks").update({ status: "archived", updated_at: new Date().toISOString() }).eq("id", talkId);
        if (error) throw error;
        return json({ success: true });
      }

      const reference = String(body.reference || "").trim();
      const title = String(body.title || "").trim();
      const revision = String(body.revision || "1").trim();
      const storage_path = String(body.storage_path || "").trim();
      const revision_date = body.revision_date ? String(body.revision_date) : null;
      const review_date = body.review_date ? String(body.review_date) : null;
      if (!reference || !title || !revision || !/^[A-Za-z0-9._/-]+\.pdf$/i.test(storage_path)) {
        return json({ error: "Reference, title, revision and a valid PDF storage path are required" }, 400);
      }
      const record = { reference, title, revision, storage_path, revision_date, review_date, status: "active", uploaded_by: caller.id, updated_at: new Date().toISOString() };
      if (action === "create_toolbox_talk") {
        const { data: duplicate, error: duplicateError } = await admin.from("dgs_toolbox_talks")
          .select("id,reference,revision").ilike("reference", reference).ilike("revision", revision).limit(1).maybeSingle();
        if (duplicateError) throw duplicateError;
        if (duplicate) return json({ error: `Toolbox Talk ${reference} revision ${revision} already exists. Use the existing library entry or upload a different revision.` }, 409);
        const { data, error } = await admin.from("dgs_toolbox_talks").insert(record).select("id").single();
        if (error) throw error;
        return json({ success: true, toolbox_talk_id: data.id });
      }
      const talkId = String(body.toolbox_talk_id || "");
      if (!talkId) return json({ error: "A toolbox talk is required" }, 400);
      const { data, error } = await admin.from("dgs_toolbox_talks").update(record).eq("id", talkId).select("id").single();
      if (error) throw error;
      return json({ success: true, toolbox_talk_id: data.id });
    }

    if (action === "assign_toolbox_talk") {
      if (!isToolboxAdmin) return json({ error: "Toolbox Talk administrator access required" }, 403);
      const talkId = String(body.toolbox_talk_id || "");
      const siteNames = Array.isArray(body.site_names)
        ? [...new Set(body.site_names.map((v: any) => String(v).trim()).filter(Boolean))]
        : [];
      const roles = Array.isArray(body.roles) ? [...new Set(body.roles.map((v: any) => String(v)))] : [];
      const requestedIds = Array.isArray(body.user_ids) ? [...new Set(body.user_ids.map((v: any) => String(v)))] : [];
      const dueDate = body.due_date ? String(body.due_date) : null;
      if (!talkId || !siteNames.length || (!roles.length && !requestedIds.length)) {
        return json({ error: "Select a toolbox talk, at least one site and at least one user or role" }, 400);
      }
      if (siteNames.length > 100 || siteNames.some((s: string) => s.length > 160)) return json({ error: "Choose up to 100 valid site names" }, 400);
      if (roles.some((r: string) => !ROLES.includes(r))) return json({ error: "One or more selected roles are invalid" }, 400);
      const { data: talk, error: talkError } = await admin.from("dgs_toolbox_talks").select("id,status").eq("id", talkId).single();
      if (talkError) throw talkError;
      if (talk.status !== "active") return json({ error: "Archived toolbox talks cannot be assigned" }, 400);
      const { data: activeProfiles, error: profilesError } = await admin.from("dgs_profiles")
        .select("id,role").eq("status", "active").is("deleted_at", null);
      if (profilesError) throw profilesError;
      const selected = (activeProfiles || []).filter((p: any) => requestedIds.includes(p.id) || roles.includes(p.role)).map((p: any) => p.id);
      if (!selected.length) return json({ error: "No active users matched the selected users or roles" }, 400);

      const validatedSites: any[] = [];
      for (const siteName of siteNames) {
        const { data: site, error: siteError } = await admin.from("dgs_sites").select("id,site_name").ilike("site_name", siteName).eq("active", true).maybeSingle();
        if (siteError) throw siteError;
        if (!site) return json({ error: `Site ${siteName} is not in the permanent site register. Add it to the site list and try again.` }, 400);
        const { data: existingBatches, error: existingBatchError } = await admin.from("dgs_toolbox_tbt_batches")
          .select("id").eq("toolbox_talk_id", talkId).ilike("site_name", site.site_name);
        if (existingBatchError) throw existingBatchError;

        // A site can have historical completed assignments for the same talk.
        // Those records must remain available in Completed Toolbox Talks and
        // must not block a fresh assignment. Only an assignment with outstanding
        // tasks or an attendance session that has not been signed off is active.
        for (const existingBatch of existingBatches || []) {
          const [tasksResult, sessionsResult] = await Promise.all([
            admin.from("dgs_toolbox_tbt_tasks").select("id,status").eq("batch_id", existingBatch.id),
            admin.from("dgs_toolbox_tbt_sessions").select("id,submitted_at").eq("batch_id", existingBatch.id)
          ]);
          if (tasksResult.error) throw tasksResult.error;
          if (sessionsResult.error) throw sessionsResult.error;
          const hasOutstandingTasks = (tasksResult.data || []).some((task: any) => task.status !== "completed");
          const hasUnsubmittedSessions = (sessionsResult.data || []).some((session: any) => !session.submitted_at);
          if (hasOutstandingTasks || hasUnsubmittedSessions) {
            return json({ error: `${site.site_name} already has an active assignment for this Toolbox Talk. Remove the outstanding assignment before creating it again.` }, 409);
          }
          // Completed history is intentionally retained. Empty orphan batches
          // are also retained here to avoid destructive cleanup during assignment.
        }
        validatedSites.push(site);
      }
      const createdBatches: string[] = [];
      for (const site of validatedSites) {
        const { data: batch, error: batchError } = await admin.from("dgs_toolbox_tbt_batches").insert({
          toolbox_talk_id: talkId, assigned_by: caller.id, deliverer_id: caller.id,
          site_id: site.id, site_name: site.site_name, due_date: dueDate,
          assigned_roles: roles, assigned_user_ids: requestedIds
        }).select("id").single();
        if (batchError) throw batchError;
        const taskRows = selected.map((userId: string) => ({ batch_id: batch.id, user_id: userId, assigned_by: caller.id }));
        const { error: tasksError } = await admin.from("dgs_toolbox_tbt_tasks").insert(taskRows);
        if (tasksError) {
          await admin.from("dgs_toolbox_tbt_batches").delete().eq("id", batch.id);
          throw tasksError;
        }
        createdBatches.push(batch.id);
      }
      return json({ success: true, batch_ids: createdBatches, site_count: createdBatches.length, assigned_count: selected.length });
    }

    if (action === "remove_toolbox_assignment") {
      if (!isToolboxAdmin) return json({ error: "Toolbox Talk administrator access required" }, 403);
      const batchId = String(body.batch_id || "");
      if (!batchId) return json({ error: "Assignment is required" }, 400);
      const { data: sessions, error: sessionsError } = await admin.from("dgs_toolbox_tbt_sessions")
        .select("id,submitted_at,deliverer_signature_path").eq("batch_id", batchId);
      if (sessionsError) throw sessionsError;
      if ((sessions || []).some((s: any) => s.submitted_at)) return json({ error: "A completed attendance record exists. Completed assignments cannot be removed." }, 409);

      // Remove all child rows in FK-safe order. Completed sessions remain protected.
      const sessionIds = (sessions || []).map((s: any) => s.id);
      let signaturePaths: string[] = (sessions || []).map((s: any) => s.deliverer_signature_path).filter(Boolean);
      if (sessionIds.length) {
        const { data: attendees, error: attendeesReadError } = await admin.from("dgs_toolbox_tbt_attendees")
          .select("signature_path").in("session_id", sessionIds);
        if (attendeesReadError) throw attendeesReadError;
        signaturePaths = [...new Set([...signaturePaths, ...(attendees || []).map((a: any) => a.signature_path).filter(Boolean)])];
      }
      const { error: taskDeleteError } = await admin.from("dgs_toolbox_tbt_tasks").delete().eq("batch_id", batchId);
      if (taskDeleteError) throw taskDeleteError;
      if (sessionIds.length) {
        const { error: attendeeDeleteError } = await admin.from("dgs_toolbox_tbt_attendees").delete().in("session_id", sessionIds);
        if (attendeeDeleteError) throw attendeeDeleteError;
        const { error: sessionDeleteError } = await admin.from("dgs_toolbox_tbt_sessions").delete().in("id", sessionIds);
        if (sessionDeleteError) throw sessionDeleteError;
      }
      const { data: deletedBatch, error: batchDeleteError } = await admin.from("dgs_toolbox_tbt_batches")
        .delete().eq("id", batchId).select("id").maybeSingle();
      if (batchDeleteError) throw batchDeleteError;
      if (!deletedBatch) {
        const { data: remainingBatch, error: verifyBatchError } = await admin.from("dgs_toolbox_tbt_batches")
          .select("id").eq("id", batchId).maybeSingle();
        if (verifyBatchError) throw verifyBatchError;
        if (remainingBatch) throw new Error("Tasks and attendance were removed, but the site assignment could not be deleted. Check DELETE permission on dgs_toolbox_tbt_batches for service_role.");
      }
      let storageWarning: string | null = null;
      if (signaturePaths.length) {
        const { error: storageDeleteError } = await admin.storage.from("dgs-toolbox-signatures").remove(signaturePaths);
        if (storageDeleteError) { storageWarning = storageDeleteError.message; console.warn("TBT signature cleanup warning:", storageWarning); }
      }
      return json({ success: true, removed_sessions: sessionIds.length, removed_signature_files: signaturePaths.length, storage_warning: storageWarning });
    }

    // Create a standalone one-off TBT. The internal talk row is tagged one_off so it
    // can satisfy the existing foreign keys without appearing in the TBT Library.
    if (action === "create_one_off_toolbox_session") {
      if (!["Super Admin", "Admin", "Health & Safety", "Manager", "Ops Manager", "Supervisor", "Engineer"].includes(actor.role)) return json({ error: "A manager, supervisor or engineer account is required to record a one-off Toolbox Talk" }, 403);
      const title = String(body.title || "").trim();
      const siteName = String(body.site_name || "").trim();
      const deliveredOn = String(body.delivered_on || new Date().toISOString().slice(0, 10));
      if (!title || title.length > 200 || !siteName || siteName.length > 160 || !/^\d{4}-\d{2}-\d{2}$/.test(deliveredOn)) return json({ error: "A title, site name and valid delivery date are required" }, 400);
      const { data: talk, error: talkError } = await admin.from("dgs_toolbox_talks").insert({
        reference: `ONE-OFF-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        title, revision: "One-off", storage_path: `one-off/${crypto.randomUUID()}.pdf`,
        status: "archived", uploaded_by: caller.id, updated_at: new Date().toISOString()
      }).select("id,reference").single();
      if (talkError) throw talkError;
      let batch: any = null;
      try {
        const { data: batchData, error: batchError } = await admin.from("dgs_toolbox_tbt_batches").insert({
          toolbox_talk_id: talk.id, assigned_by: caller.id, deliverer_id: caller.id,
          site_id: null, site_name: siteName, due_date: null, assigned_roles: [], assigned_user_ids: []
        }).select("id").single();
        if (batchError) throw batchError;
        batch = batchData;
        const { data: attendance, error: attendanceError } = await admin.from("dgs_toolbox_tbt_sessions").insert({
          batch_id: batch.id, toolbox_talk_id: talk.id, site_id: null, site_name: siteName,
          delivered_on: deliveredOn, supervisor_id: caller.id, deliverer_id: caller.id,
          supervisor_name: String(body.supervisor_name || actor.email || "")
        }).select("id").single();
        if (attendanceError) throw attendanceError;
        return json({ success: true, session_id: attendance.id, batch_id: batch.id, toolbox_talk_id: talk.id });
      } catch (createError) {
        if (batch?.id) await admin.from("dgs_toolbox_tbt_batches").delete().eq("id", batch.id);
        await admin.from("dgs_toolbox_talks").delete().eq("id", talk.id);
        throw createError;
      }
    }

    // Create the session before any signature is uploaded. Storage RLS uses the
    // session UUID as the first folder in each signature object path.
    if (action === "create_toolbox_session") {
      if (!["Super Admin", "Admin", "Health & Safety", "Manager", "Ops Manager", "Supervisor", "Engineer"].includes(actor.role)) return json({ error: "A manager, supervisor or engineer account is required to record attendance" }, 403);
      const batchId = String(body.batch_id || "");
      const siteName = String(body.site_name || "").trim();
      const deliveredOn = String(body.delivered_on || new Date().toISOString().slice(0, 10));
      if (!batchId || !siteName || !/^\d{4}-\d{2}-\d{2}$/.test(deliveredOn)) return json({ error: "Assignment, site and date are required" }, 400);
      const { data: batch, error: batchError } = await admin.from("dgs_toolbox_tbt_batches").select("id,toolbox_talk_id,site_id,site_name").eq("id", batchId).single();
      if (batchError) throw batchError;
      const { data: assignedTask, error: assignedTaskError } = await admin.from("dgs_toolbox_tbt_tasks")
        .select("id").eq("batch_id", batch.id).eq("user_id", caller.id).eq("status", "outstanding").maybeSingle();
      if (assignedTaskError) throw assignedTaskError;
      if (!assignedTask && !isToolboxAdmin) return json({ error: "You are not assigned to this outstanding site task" }, 403);
      const { data: session, error: sessionError } = await admin.from("dgs_toolbox_tbt_sessions").insert({
        batch_id: batch.id, toolbox_talk_id: batch.toolbox_talk_id, site_id: body.site_id || batch.site_id || null,
        site_name: siteName, delivered_on: deliveredOn, supervisor_id: caller.id,
        deliverer_id: caller.id, supervisor_name: String(body.supervisor_name || actor.email || "")
      }).select("id").single();
      if (sessionError) throw sessionError;
      return json({ success: true, session_id: session.id });
    }

    // Save attendee details only after their signatures have uploaded into the
    // session-specific folder, allowing the storage policy to verify the session.
    if (action === "save_toolbox_attendees") {
      const sessionId = String(body.session_id || "");
      const attendees = Array.isArray(body.attendees) ? body.attendees : [];
      if (!sessionId || !attendees.length) return json({ error: "Session and at least one attendee are required" }, 400);
      const { data: session, error: sessionError } = await admin.from("dgs_toolbox_tbt_sessions").select("id,batch_id,toolbox_talk_id,supervisor_id,submitted_at").eq("id", sessionId).single();
      if (sessionError) throw sessionError;
      if (session.supervisor_id !== caller.id && !isToolboxAdmin) return json({ error: "Only the person recording this attendance or a Toolbox Talk administrator can save attendees" }, 403);
      if (session.submitted_at) return json({ error: "This attendance record has already been submitted" }, 409);
      const attendeeRows = attendees.map((a: any, index: number) => ({
        session_id: session.id, row_number: index + 1, user_id: a.user_id || null,
        attendee_name: String(a.attendee_name || "").trim(), company: String(a.company || "").trim(),
        signature_path: String(a.signature_path || "").trim()
      }));
      if (attendeeRows.some((a: any) => !a.attendee_name || !a.company || !a.signature_path.startsWith(`${sessionId}/`) || !/^[A-Za-z0-9._/-]+\.(png|jpg|jpeg)$/i.test(a.signature_path))) {
        return json({ error: "Every attendee needs a name, company and signature saved in this session's folder" }, 400);
      }
      const linkedIds = attendeeRows.filter((a: any) => a.user_id).map((a: any) => a.user_id);
      if (linkedIds.length) {
        const { data: validUsers, error: validUsersError } = await admin.from("dgs_profiles").select("id").in("id", linkedIds).eq("status", "active");
        if (validUsersError) throw validUsersError;
        if (validUsers?.length !== new Set(linkedIds).size) return json({ error: "An attendee is not a current active user" }, 400);
      }
      const { error: attendeesError } = await admin.from("dgs_toolbox_tbt_attendees").insert(attendeeRows);
      if (attendeesError) throw attendeesError;
      return json({ success: true, attendee_count: attendeeRows.length });
    }

    // Retrieve the saved attendee list for the person recording the session
    // (or an administrator) before they apply the deliverer sign-off.
    if (action === "get_toolbox_session_attendees") {
      const sessionId = String(body.session_id || "");
      if (!sessionId) return json({ error: "Session is required" }, 400);
      const { data: session, error: sessionError } = await admin.from("dgs_toolbox_tbt_sessions")
        .select("id,supervisor_id,deliverer_id,submitted_at").eq("id", sessionId).single();
      if (sessionError) throw sessionError;
      if (session.supervisor_id !== caller.id && session.deliverer_id !== caller.id && !isToolboxAdmin) {
        return json({ error: "You are not authorised to view this attendance record" }, 403);
      }
      const { data: attendees, error: attendeesError } = await admin.from("dgs_toolbox_tbt_attendees")
        .select("attendee_name,company,user_id").eq("session_id", sessionId).order("row_number");
      if (attendeesError) throw attendeesError;
      return json({ success: true, attendees: attendees || [], submitted: !!session.submitted_at });
    }

    // Remove a draft session if an upload or attendee save fails.
    if (action === "cancel_toolbox_session") {
      const sessionId = String(body.session_id || "");
      if (!sessionId) return json({ error: "Session is required" }, 400);
      const { data: session, error: sessionError } = await admin.from("dgs_toolbox_tbt_sessions").select("id,batch_id,toolbox_talk_id,supervisor_id,submitted_at").eq("id", sessionId).single();
      if (sessionError) throw sessionError;
      if ((session.supervisor_id !== caller.id && !isToolboxAdmin) || session.submitted_at) return json({ error: "This draft session cannot be cancelled by this account" }, 403);
      const { error: deleteAttendeesError } = await admin.from("dgs_toolbox_tbt_attendees").delete().eq("session_id", sessionId);
      if (deleteAttendeesError) throw deleteAttendeesError;
      const { error: deleteSessionError } = await admin.from("dgs_toolbox_tbt_sessions").delete().eq("id", sessionId);
      if (deleteSessionError) throw deleteSessionError;
      const { data: talk } = await admin.from("dgs_toolbox_talks").select("reference").eq("id", session.toolbox_talk_id).maybeSingle();
      if (String(talk?.reference || "").startsWith("ONE-OFF-")) {
        const { error: batchDeleteError } = await admin.from("dgs_toolbox_tbt_batches").delete().eq("id", session.batch_id);
        if (batchDeleteError) throw batchDeleteError;
        const { error: talkDeleteError } = await admin.from("dgs_toolbox_talks").delete().eq("id", session.toolbox_talk_id);
        if (talkDeleteError) throw talkDeleteError;
      }
      return json({ success: true });
    }

    if (action === "signoff_toolbox_session") {
      const sessionId = String(body.session_id || "");
      const signaturePath = String(body.deliverer_signature_path || "").trim();
      const delivererName = String(body.deliverer_name || "").trim();
      if (!sessionId || !delivererName || !signaturePath.startsWith(`${sessionId}/`) || !/^[A-Za-z0-9._/-]+\.(png|jpg|jpeg)$/i.test(signaturePath)) return json({ error: "Session, deliverer name and signature saved in this session's folder are required" }, 400);
      const { data: session, error: sessionError } = await admin.from("dgs_toolbox_tbt_sessions").select("id,batch_id,deliverer_id,supervisor_id,submitted_at").eq("id", sessionId).single();
      if (sessionError) throw sessionError;
      if (session.deliverer_id !== caller.id && session.supervisor_id !== caller.id && !isToolboxAdmin) return json({ error: "Only the person recording this attendance or an administrator can sign off" }, 403);
      if (session.submitted_at) return json({ error: "This toolbox talk has already been submitted" }, 409);
      const { data: attendees, error: attendeesError } = await admin.from("dgs_toolbox_tbt_attendees").select("user_id").eq("session_id", sessionId);
      if (attendeesError) throw attendeesError;
      if (!attendees?.length) return json({ error: "The attendance record is empty" }, 400);
      // Complete every outstanding task in this assignment batch after the
      // assigned deliverer signs off. External attendees have no user_id, so
      // completion must not depend on the attendee list's linked user IDs.
      const completedAt = new Date().toISOString();
      const { data: batchTasks, error: batchTasksError } = await admin
        .from("dgs_toolbox_tbt_tasks")
        .select("id")
        .eq("batch_id", session.batch_id)
        .eq("status", "outstanding");
      if (batchTasksError) throw batchTasksError;

      const taskIds = (batchTasks || []).map((task: any) => task.id);
      if (taskIds.length) {
        const { error: completionError } = await admin.from("dgs_toolbox_tbt_tasks").update({
          status: "completed", completed_at: completedAt, completed_session_id: sessionId
        }).in("id", taskIds);
        if (completionError) throw completionError;
      }

      const { error: updateError } = await admin.from("dgs_toolbox_tbt_sessions").update({
        deliverer_name: delivererName, deliverer_signature_path: signaturePath,
        deliverer_signed_at: completedAt, submitted_at: completedAt
      }).eq("id", sessionId).is("submitted_at", null);
      if (updateError) throw updateError;
      return json({ success: true, completed_task_count: taskIds.length, submitted_at: completedAt });
    }

    let target: any = null;
    if (targetId) {
     const { data, error } = await admin.from("dgs_profiles").select("id,email,full_name,role,status,deleted_at").eq("id", targetId).single();
      if (error) return json({ error: "User not found" }, 404);
      target = data;
      if (target.role === "Super Admin" && actor.role !== "Super Admin") return json({ error: "Only a Super Admin can manage a Super Admin account" }, 403);
    }
    if (action === "invite_user") {
      const email = String(body.email || "").trim().toLowerCase();
      const role = String(body.role || "Operator");
      if (!email || !ROLES.includes(role)) return json({ error: "Valid email and role are required" }, 400);
      if (role === "Super Admin" && actor.role !== "Super Admin") return json({ error: "Only a Super Admin can create a Super Admin" }, 403);
      const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { data: { full_name: String(body.full_name || "") } });
      if (error) throw error;
      const newUser = data.user;
      await admin.from("dgs_profiles").upsert({ id: newUser.id, email, full_name: String(body.full_name || ""), role, status: "pending" });
      await admin.from("dgs_audit_log").insert({ actor_id: caller.id, actor_email: actor.email, target_user_id: newUser.id, target_email: email, action: "user_invited", details: { role } });
      return json({ success: true });
    }
if (action === "delete_user") {
  if (actor.role !== "Super Admin") {
    return json({ error: "Only a Super Admin can delete accounts" }, 403);
  }

  if (targetId === caller.id) {
    return json({ error: "You cannot delete your own account" }, 400);
  }

  if (target.deleted_at) {
    return json({ error: "This account has already been deleted" }, 400);
  }

  const deletedEmail = `deleted-${targetId}@deleted.invalid`;

  const { error: authError } = await admin.auth.admin.updateUserById(targetId, {
    ban_duration: "876000h",
    email: deletedEmail,
    email_confirm: true,
    user_metadata: { full_name: "Deleted User" }
  });

  if (authError) throw authError;

  const { error: profileError } = await admin.from("dgs_profiles")
    .update({
      full_name: "Deleted User",
      email: deletedEmail,
      status: "blocked",
      deleted_at: new Date().toISOString(),
      deleted_by: caller.id,
      updated_at: new Date().toISOString()
    })
    .eq("id", targetId);

  if (profileError) throw profileError;

  const { error: auditError } = await admin.from("dgs_audit_log").insert({
    actor_id: caller.id,
    actor_email: actor.email,
    target_user_id: targetId,
    target_email: target.email,
    action: "user_deleted",
    details: {
      previous_role: target.role,
      original_name: target.full_name || null,
      deletion_type: "anonymised_soft_delete"
    }
  });

  if (auditError) throw auditError;

  return json({ success: true });
  }
    if (action === "publish_handbook") {
      const revision_number = String(body.revision_number || "").trim();
      const issue_date = String(body.issue_date || "");
      const due_date = String(body.due_date || "");
      const storage_path = String(body.storage_path || "");
      const revision_notes = String(body.revision_notes || "");

      if (
        !revision_number ||
        !/^\d{4}-\d{2}-\d{2}$/.test(issue_date) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(due_date) ||
        !/^[A-Za-z0-9._/-]+\.pdf$/i.test(storage_path)
      ) {
        return json({ error: "A revision number, valid issue date, due date and PDF storage path are required" }, 400);
      }

      if (due_date < new Date().toISOString().slice(0, 10)) {
        return json({ error: "The acknowledgement due date must be today or later" }, 400);
      }

      const { data, error } = await admin.rpc("dgs_publish_handbook", {
        p_revision_number: revision_number,
        p_issue_date: issue_date,
        p_revision_notes: revision_notes,
        p_storage_path: storage_path,
        p_due_date: due_date,
        p_published_by: caller.id
      });

      if (error) throw error;
      return json({ success: true, revision_id: data });
    }

    if (action === "acknowledge_handbook") {
      const revision_id = String(body.revision_id || "");

      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(revision_id)) {
        return json({ error: "A valid handbook revision is required" }, 400);
      }

      const { data, error } = await admin.rpc("dgs_acknowledge_handbook", {
        p_revision_id: revision_id,
        p_user_id: caller.id
      });

      if (error) throw error;
      return json({ success: true, acknowledged_at: data });
    }
    if (!target) return json({ error: "A target user is required" }, 400);
if (action === "update_email") {
  const email = String(body.email || "").trim().toLowerCase();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: "A valid email address is required" }, 400);
  }

  const { error: authUpdateError } =
    await admin.auth.admin.updateUserById(targetId, {
      email,
      email_confirm: true
    });

  if (authUpdateError) throw authUpdateError;

  const { error: profileUpdateError } = await admin
    .from("dgs_profiles")
    .update({
      email,
      updated_at: new Date().toISOString()
    })
    .eq("id", targetId);

  if (profileUpdateError) throw profileUpdateError;

  await admin.from("dgs_audit_log").insert({
    actor_id: caller.id,
    actor_email: actor.email,
    target_user_id: targetId,
    target_email: email,
    action: "user_email_changed",
    details: {
      previous_email: target.email,
      new_email: email
    }
  });

  return json({ success: true });
}
if (action === "restore_user") {
  if (actor.role !== "Super Admin") {
    return json({ error: "Only a Super Admin can restore accounts" }, 403);
  }

  if (!target.deleted_at) {
    return json({ error: "This account is not deleted" }, 400);
  }

  // Recover the original email, name and role from the deletion audit record.
  const { data: deletionRecord, error: auditLookupError } = await admin
    .from("dgs_audit_log")
    .select("target_email,details")
    .eq("target_user_id", targetId)
    .eq("action", "user_deleted")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (auditLookupError) throw auditLookupError;

  const originalEmail = String(deletionRecord?.target_email || "").trim().toLowerCase();
  const fullName = String(body.full_name || deletionRecord?.details?.original_name || "").trim();
  const previousRole = deletionRecord?.details?.previous_role || target.role;

  if (!fullName) {
    return json({ error: "The user's original name is unavailable. Please enter a name to restore the account" }, 400);
  }

  if (!originalEmail || !originalEmail.includes("@")) {
    return json({ error: "The original email address could not be recovered" }, 400);
  }

  if (!ROLES.includes(previousRole)) {
    return json({ error: "The user's previous role could not be verified" }, 400);
  }

  // Check that another profile is not already using this email.
  const { data: existingProfile, error: duplicateError } = await admin
    .from("dgs_profiles")
    .select("id")
    .eq("email", originalEmail)
    .neq("id", targetId)
    .maybeSingle();

  if (duplicateError) throw duplicateError;

  if (existingProfile) {
    return json({ error: "That email address is already being used by another account" }, 409);
  }

  // Restore the Auth account and remove its login ban.
  const { error: authRestoreError } = await admin.auth.admin.updateUserById(targetId, {
    email: originalEmail,
    email_confirm: true,
    ban_duration: "none",
    user_metadata: { full_name: fullName }
  });

  if (authRestoreError) throw authRestoreError;

  // Restore the existing profile, keeping its original user ID.
  const { error: profileRestoreError } = await admin
    .from("dgs_profiles")
    .update({
      full_name: fullName,
      email: originalEmail,
      role: previousRole,
      status: "active",
      deleted_at: null,
      deleted_by: null,
      updated_at: new Date().toISOString()
    })
    .eq("id", targetId);

  if (profileRestoreError) throw profileRestoreError;

  // Record the restoration in the audit log.
  const { error: restoreAuditError } = await admin
    .from("dgs_audit_log")
    .insert({
      actor_id: caller.id,
      actor_email: actor.email,
      target_user_id: targetId,
      target_email: originalEmail,
      action: "user_restored",
      details: {
        restored_role: previousRole
      }
    });

  if (restoreAuditError) throw restoreAuditError;

  return json({ success: true });
}


    
    if (action === "set_status") {
      const status = String(body.status);
      if (!["active","blocked","pending","rejected"].includes(status)) return json({ error: "Invalid account status" }, 400);
      const { error } = await admin.from("dgs_profiles").update({ status, updated_at: new Date().toISOString() }).eq("id", targetId);
      if (error) throw error;
      if (status === "blocked") await admin.auth.admin.updateUserById(targetId, { ban_duration: "876000h" });
      else await admin.auth.admin.updateUserById(targetId, { ban_duration: "none" });
      await admin.from("dgs_audit_log").insert({ actor_id: caller.id, actor_email: actor.email, target_user_id: targetId, target_email: target.email, action: "account_status_changed", details: { from: target.status, to: status } });
      return json({ success: true });
    }
    if (action === "update_user") {
      const role = String(body.role || target.role);
      if (!ROLES.includes(role)) return json({ error: "Invalid role" }, 400);
      if (role === "Super Admin" && actor.role !== "Super Admin") return json({ error: "Only a Super Admin can assign the Super Admin role" }, 403);
      if (target.role === "Super Admin" && actor.role !== "Super Admin") return json({ error: "Only a Super Admin can edit this account" }, 403);
      const { error: profileError } = await admin.from("dgs_profiles").update({ role, full_name: String(body.full_name ?? ""), updated_at: new Date().toISOString() }).eq("id", targetId);
      if (profileError) throw profileError;
      if (Array.isArray(body.permissions)) {
        const valid = body.permissions.filter((p: any) => typeof p.app_key === "string" && typeof p.allowed === "boolean");
        const { error: deleteError } = await admin.from("dgs_user_permissions").delete().eq("user_id", targetId);
        if (deleteError) throw deleteError;
        if (valid.length) { const { error } = await admin.from("dgs_user_permissions").insert(valid.map((p: any) => ({ user_id: targetId, app_key: p.app_key, allowed: p.allowed }))); if (error) throw error; }
      }
      await admin.from("dgs_audit_log").insert({ actor_id: caller.id, actor_email: actor.email, target_user_id: targetId, target_email: target.email, action: "user_permissions_changed", details: { old_role: target.role, new_role: role, permissions: Array.isArray(body.permissions) ? body.permissions : [] } });
      return json({ success: true });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (error) { console.error(error); return json({ error: error instanceof Error ? error.message : "Unexpected server error" }, 500); }
});
