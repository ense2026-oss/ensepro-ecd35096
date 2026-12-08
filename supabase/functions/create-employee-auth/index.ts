import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const json = (b: unknown, s: number) =>
      new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    // ── ตรวจผู้เรียก ─────────────────────────────────────────────────────
    // ฟังก์ชันนี้สร้างบัญชีล็อกอินพร้อมสิทธิ์ใดก็ได้ ห้ามเปิดให้ใครเรียกด้วยคีย์สาธารณะ:
    // ต้องล็อกอินอยู่ และเป็น admin/hr หรือ role ที่มีสิทธิ์ "เพิ่ม" ในโมดูลพนักงาน
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized: ต้องเข้าสู่ระบบก่อน" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    const caller = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
    const { data: ures, error: uerr } = await caller.auth.getUser();
    if (uerr || !ures?.user) return json({ error: "Invalid session" }, 401);

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: callerRoles } = await supabaseAdmin.from("user_roles").select("role_name").eq("user_id", ures.user.id);
    const callerNames = (callerRoles || []).map((r: { role_name: string }) => (r.role_name || "").toLowerCase());
    const callerIsAdmin = callerNames.includes("admin");
    let allowed = callerIsAdmin || callerNames.includes("hr");
    if (!allowed) {
      const { data: canAdd } = await supabaseAdmin.rpc("can_access_module", {
        _user_id: ures.user.id, _module: "employee", _action: "add",
      });
      allowed = canAdd === true;
    }
    if (!allowed) return json({ error: "Forbidden: ไม่มีสิทธิ์เพิ่มพนักงาน" }, 403);

    const body = await req.json();

    // เฉพาะ admin เท่านั้นที่สร้างบัญชี admin ได้ (กัน HR/role อื่นยกสิทธิ์ตัวเอง)
    if (String(body.role || "").trim().toLowerCase() === "admin" && !callerIsAdmin) {
      return json({ error: "Forbidden: เฉพาะ admin เท่านั้นที่สร้างบัญชีสิทธิ์ admin ได้" }, 403);
    }
    // Sanitize email: remove all whitespace
    const email = (body.email || "").replace(/\s+/g, "").trim().toLowerCase();
    const { password, fullName, role, employeeId } = body;

    if (!email || !password || !employeeId) {
      return new Response(JSON.stringify({ error: "email, password, and employeeId are required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Validate email format before attempting to create user
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email) || email.includes("@.") || email.includes(".@")) {
      console.error("Invalid email format:", email);
      return new Response(JSON.stringify({ error: `อีเมล "${email}" มีรูปแบบไม่ถูกต้อง`, skipped: true }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    console.log("Creating auth user for:", email, "with role:", role);

    // Normalize the role coming from the employee form. Base roles map to the
    // app_role enum; custom roles from the settings page are kept verbatim in
    // role_name only (role enum stays null).
    const baseRoles = ["admin", "hr", "manager", "employee", "accountant", "executive"];
    const appRole = (role || "employee").toString().trim();
    const roleName = baseRoles.includes(appRole.toLowerCase()) ? appRole.toLowerCase() : appRole;
    const enumRole = baseRoles.includes(roleName) ? roleName : null;

    // Create auth user
    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName || email, role: roleName },
      // trigger handle_new_user อ่าน role จาก app_metadata เท่านั้น (ผู้สมัครเองแก้ไม่ได้)
      // user_metadata.role ข้างบนคงไว้ชั่วคราวเพื่อความเข้ากันได้กับ trigger เวอร์ชันเก่าจนกว่าจะรัน migration
      app_metadata: { role: roleName },
    });

    if (authError) {
      console.error("Auth error:", JSON.stringify(authError));
      return new Response(JSON.stringify({ error: authError.message }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userId = authData.user.id;
    console.log("Auth user created:", userId);

    // Manually create profile if trigger doesn't exist
    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .upsert({
        id: userId,
        full_name: fullName || email,
        username: email.split("@")[0],
      }, { onConflict: "id" });

    if (profileError) {
      console.error("Profile upsert error:", JSON.stringify(profileError));
    }

    // Replace any role rows created by the signup trigger with the chosen role
    await supabaseAdmin.from("user_roles").delete().eq("user_id", userId);

    const { error: roleError } = await supabaseAdmin.from("user_roles").insert({
      user_id: userId,
      role: enumRole,
      role_name: roleName,
    });

    if (roleError) {
      console.error("Role insert error:", JSON.stringify(roleError));
    }

    // Link employee record to auth user and save initial password
    const { error: updateError } = await supabaseAdmin
      .from("employees")
      .update({ user_id: userId, initial_password: password })
      .eq("id", employeeId);

    if (updateError) {
      console.error("Failed to link employee:", JSON.stringify(updateError));
    }

    console.log("Employee linked successfully:", employeeId, "->", userId);

    return new Response(JSON.stringify({ userId }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("Unexpected error:", err.message, err.stack);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
