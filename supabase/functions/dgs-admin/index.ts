import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const ROLES = ["Super Admin","Admin","Commercial","Estimating","Plant","Manager","Supervisor","Engineer","Operator","office","Design Team","Client","Health & Safety"];
const json = (body: unknown, status=200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authHeader = req.headers.get("Authorization") || "";
    const callerClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
    const { data: { user: caller }, error: authError } = await callerClient.auth.getUser();
    if (authError || !caller) return json({ error: "Unauthorised" }, 401);
    const admin = createClient(url, service);
    const { data: actor, error: actorError } = await admin.from("dgs_profiles").select("id,email,role,status").eq("id", caller.id).single();
    if (actorError || actor?.status !== "active" || !["Super Admin","Admin"].includes(actor.role)) return json({ error: "Administrator access required" }, 403);
    const body = await req.json();
    const action = body.action;
    const targetId = body.user_id;
    let target: any = null;
    if (targetId) {
      const { data, error } = await admin.from("dgs_profiles").select("id,email,role,status").eq("id", targetId).single();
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
    if (!target) return json({ error: "A target user is required" }, 400);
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
