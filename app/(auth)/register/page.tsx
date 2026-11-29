import type { Metadata } from "next";

import { RegisterForm } from "@/components/auth/RegisterForm";
import { safeInternalPath } from "@/lib/safeRedirect";

export const metadata: Metadata = { title: "Create account" };

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  return (
    <RegisterForm
      next={safeInternalPath(typeof params.next === "string" ? params.next : null) ?? "/"}
    />
  );
}
