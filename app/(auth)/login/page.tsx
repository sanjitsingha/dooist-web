import type { Metadata } from "next";
import { Suspense } from "react";

import { LoginForm } from "@/components/auth/LoginForm";
import { safeInternalPath } from "@/lib/safeRedirect";

export const metadata: Metadata = { title: "Log in" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// The address is only known per visit, so the form is prerendered with the defaults and swapped
// for one that knows where to go next (and any sign-in error) once it's read.
export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<LoginForm />}>
      <LoginFromAddress searchParams={searchParams} />
    </Suspense>
  );
}

async function LoginFromAddress({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  return (
    <LoginForm
      next={safeInternalPath(typeof params.next === "string" ? params.next : null) ?? "/"}
      callbackError={params.error === "callback"}
    />
  );
}
