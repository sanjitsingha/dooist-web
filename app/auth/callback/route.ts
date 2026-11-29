import { NextResponse, type NextRequest } from "next/server";

import { safeInternalPath } from "@/lib/safeRedirect";
import { createClient } from "@/lib/supabase/server";

/** Google and the confirmation email land here with a one-time code to swap for a session. */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const cookieNext = request.cookies.get("dooist_auth_next")?.value;
  let decodedCookieNext: string | null = null;
  try {
    decodedCookieNext = cookieNext ? decodeURIComponent(cookieNext) : null;
  } catch {
    decodedCookieNext = null;
  }
  const next =
    safeInternalPath(decodedCookieNext) ??
    safeInternalPath(request.nextUrl.searchParams.get("next"));

  const redirect = (url: URL) => {
    const response = NextResponse.redirect(url);
    response.cookies.set("dooist_auth_next", "", {
      path: "/auth/callback",
      maxAge: 0,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:",
    });
    return response;
  };

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return redirect(new URL(next ?? "/", request.url));
  }

  const login = new URL("/login", request.url);
  login.searchParams.set("error", "callback");
  if (next) login.searchParams.set("next", next);
  return redirect(login);
}
