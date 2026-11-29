import type { Metadata } from "next";
import { Suspense } from "react";

import { RegisterForm } from "@/components/auth/RegisterForm";
import { safeInternalPath } from "@/lib/safeRedirect";

export const metadata: Metadata = { title: "Create account" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// The address is only known per visit, so the form is prerendered with the defaults and swapped
// for one that knows where to go next once it's read.
export default function RegisterPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<RegisterForm />}>
      <RegisterFromAddress searchParams={searchParams} />
    </Suspense>
  );
}

async function RegisterFromAddress({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  return (
    <RegisterForm
      next={safeInternalPath(typeof params.next === "string" ? params.next : null) ?? "/"}
    />
  );
}
