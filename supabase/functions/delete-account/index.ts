
import { createClient } from "@supabase/supabase-js";

const allowedOrigins = [
  "https://finora-expenses.vercel.app",
  "http://localhost:5173",
];

const getCorsHeaders = (origin: string | null) => ({
  ...(origin && allowedOrigins.includes(origin)
    ? { "Access-Control-Allow-Origin": origin }
    : {}),
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});

const jsonResponse = (
  body: object,
  status: number,
  headers: Record<string, string>,
) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...headers,
      "Content-Type": "application/json",
    },
  });

Deno.serve(async (req) => {
  const origin = req.headers.get("Origin");
  const corsHeaders = getCorsHeaders(origin);

  if (origin && !allowedOrigins.includes(origin)) {
    return jsonResponse({ error: "Origin not allowed" }, 403, {});
  }

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse(
      { error: "Method not allowed" },
      405,
      corsHeaders,
    );
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const authorization = req.headers.get("Authorization");

    if (!authorization) {
      return jsonResponse(
        { error: "Authorization required" },
        401,
        corsHeaders,
      );
    }

    // Verify the authenticated user.
    const supabaseUser = createClient(
      supabaseUrl,
      supabaseAnonKey,
      {
        global: {
          headers: { Authorization: authorization },
        },
      },
    );

    const {
      data: { user },
      error: authError,
    } = await supabaseUser.auth.getUser();

    if (authError || !user) {
      return jsonResponse(
        { error: "Invalid or expired session" },
        401,
        corsHeaders,
      );
    }

    // Require a recent sign-in (within the last 5 minutes).
    const lastSignIn = user.last_sign_in_at
      ? Date.parse(user.last_sign_in_at)
      : NaN;

    const fiveMinutes = 5 * 60 * 1000;

    if (
      !Number.isFinite(lastSignIn) ||
      lastSignIn > Date.now() + 60_000 ||
      Date.now() - lastSignIn > fiveMinutes
    ) {
      return jsonResponse(
        {
          error: "Recent authentication required. Please sign in again before deleting your account.",
        },
        403,
        corsHeaders,
      );
    }

    // Admin client. Service role key remains server-side.
    const supabaseAdmin = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      },
    );

    // Delete this user's transactions only.
    const { error: transactionError } = await supabaseAdmin
      .from("transactions")
      .delete()
      .eq("user_id", user.id);

    if (transactionError) {
      console.error("Transaction deletion failed:", transactionError);

      return jsonResponse(
        { error: "Could not delete account transactions" },
        500,
        corsHeaders,
      );
    }

    // Permanently delete the authenticated user.
    const { error: deleteUserError } =
      await supabaseAdmin.auth.admin.deleteUser(user.id);

    if (deleteUserError) {
      console.error("Auth deletion failed:", deleteUserError);

      return jsonResponse(
        {
          error: "Transactions were deleted, but account deletion failed. Please retry.",
        },
        500,
        corsHeaders,
      );
    }

    return jsonResponse(
      {
        success: true,
        message: "Account permanently deleted",
      },
      200,
      corsHeaders,
    );
  } catch (error) {
    console.error("Unexpected deletion error:", error);

    return jsonResponse(
      { error: "Unexpected server error" },
      500,
      corsHeaders,
    );
  }
});
