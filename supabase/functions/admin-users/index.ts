// Supabase Edge Function "admin-users": creates or invites users.
// Only callable by signed-in admins (checked via the is_admin() database function).
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by
// Supabase automatically – the service role key never leaves the server.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const ROLES = ["read", "edit", "admin"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  const caller = createClient(url, anonKey, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: isAdmin, error: roleError } = await caller.rpc("is_admin");
  if (roleError || isAdmin !== true) return json({ error: "Only admins can manage users." }, 403);

  let body: Record<string, string>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid request body." }, 400);
  }

  const email = String(body.email ?? "").trim().toLowerCase();
  const fullName = String(body.full_name ?? "").trim().slice(0, 120);
  const role = ROLES.includes(body.role) ? body.role : "read";
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Please enter a valid email address." }, 400);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  let userId: string | undefined;
  if (body.action === "create") {
    // Account with an initial password, no email needed. The user changes it under Account.
    const password = String(body.password ?? "");
    if (password.length < 10) return json({ error: "The initial password needs at least 10 characters." }, 400);
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (error) return json({ error: error.message }, 400);
    userId = data.user?.id;
  } else if (body.action === "invite") {
    // Sends an invitation email (needs custom SMTP in Supabase for external addresses).
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { full_name: fullName },
      redirectTo: body.redirect_to || undefined,
    });
    if (error) return json({ error: error.message }, 400);
    userId = data.user?.id;
  } else {
    return json({ error: "Unknown action." }, 400);
  }

  if (userId) {
    const { error } = await admin.from("profiles").update({ role, full_name: fullName }).eq("id", userId);
    if (error) return json({ error: error.message }, 500);
  }
  return json({ ok: true, id: userId });
});
