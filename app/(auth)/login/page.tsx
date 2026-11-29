import type { Metadata } from "next";

import { LoginForm } from "@/components/auth/LoginForm";
import { safeInternalPath } from "@/lib/safeRedirect";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  return (
    <LoginForm
      next={safeInternalPath(typeof params.next === "string" ? params.next : null) ?? "/"}
      callbackError={params.error === "callback"}
    />
  );
}
