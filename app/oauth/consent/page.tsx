import { connection } from "next/server";
import { redirect } from "next/navigation";

import {
  canonicalResource,
  findOAuthClient,
  getMcpBaseUrl,
  isAllowedRedirectUri,
  parseScopes,
  validCodeChallenge,
} from "@/lib/mcp/oauth";
import { createClient } from "@/lib/supabase/server";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const metadata = { title: "Connect ChatGPT to Dooist" };

// Everything here depends on the request (who's signed in, what ChatGPT asked for) and it may
// redirect to log in, so it waits for the request instead of prerendering a placeholder.
export const instant = false;

export default async function ChatGPTConsentPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  await connection();
  const values = await searchParams;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (typeof value === "string") params.set(key, value);
  }

  const clientId = params.get("client_id");
  const redirectUri = params.get("redirect_uri");
  const scope = parseScopes(params.get("scope"), true);
  const resource = params.get("resource");
  const challenge = params.get("code_challenge");
  const state = params.get("state") ?? "";
  const stateProvided = params.has("state");
  if (
    params.get("response_type") !== "code" ||
    !clientId ||
    !redirectUri ||
    !isAllowedRedirectUri(redirectUri) ||
    !scope ||
    resource !== canonicalResource() ||
    !challenge ||
    !validCodeChallenge(challenge)
  ) {
    return (
      <ConsentMessage
        title="Couldn’t connect ChatGPT"
        message="This authorization request is invalid. Return to ChatGPT and try again."
      />
    );
  }

  const supabase = await createClient();
  const { data: authData } = await supabase.auth.getClaims();
  const user = authData?.claims;
  if (typeof user?.sub !== "string") {
    const login = new URL("/login", getMcpBaseUrl());
    login.searchParams.set("next", `/oauth/authorize?${params.toString()}`);
    redirect(`${login.pathname}${login.search}`);
  }

  let client;
  try {
    client = await findOAuthClient(clientId);
  } catch (error) {
    console.error("Could not load ChatGPT OAuth consent:", error);
    return (
      <ConsentMessage
        title="Couldn’t connect ChatGPT"
        message="The authorization service is temporarily unavailable. Try again shortly."
      />
    );
  }
  if (!client || !client.redirect_uris.includes(redirectUri)) {
    return (
      <ConsentMessage
        title="Couldn’t connect ChatGPT"
        message="This ChatGPT connection is no longer valid. Return to ChatGPT and try again."
      />
    );
  }

  const hidden = [
    ["response_type", "code"],
    ["client_id", clientId],
    ["redirect_uri", redirectUri],
    ["code_challenge", challenge],
    ["code_challenge_method", "S256"],
    ["resource", resource],
    ["scope", scope.join(" ")],
    ...(stateProvided ? [["state", state] as const] : []),
  ] as const;

  return (
    <main className="flex flex-1 items-center justify-center px-6 py-12">
      <section className="w-full max-w-[440px] rounded-2xl border border-line bg-surface p-6 shadow-sm">
        <p className="text-sm font-semibold text-muted">Dooist authorization</p>
        <h1 className="mt-2 text-[26px] leading-8 font-bold tracking-tight text-text">
          Connect {client.name}?
        </h1>
        <p className="mt-3 text-[15px] leading-[22px] text-muted">
          {typeof user.email === "string" ? user.email : "Your Dooist account"} will be shared with
          ChatGPT for access to your todos.
        </p>
        <div className="my-5 rounded-xl bg-field p-4">
          <p className="text-sm font-semibold text-text">Permissions requested</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-5 text-muted">
            {scope.includes("todos:read") ? (
              <li>View and search your todos, including recently deleted todos.</li>
            ) : null}
            {scope.includes("todos:write") ? (
              <li>Create, edit, complete, restore, and soft-delete your todos.</li>
            ) : null}
          </ul>
        </div>
        <p className="mb-5 text-xs leading-5 text-muted">
          Deleted todos remain recoverable in Dooist. ChatGPT is instructed to ask before requesting
          a deletion.
        </p>
        <form action="/oauth/authorize/approve" method="post" className="flex justify-end gap-2">
          {hidden.map(([key, value]) => (
            <input key={key} type="hidden" name={key} value={value} />
          ))}
          <button
            type="submit"
            name="decision"
            value="deny"
            className="h-10 rounded-xl bg-field px-4 text-sm font-semibold text-text hover:bg-line"
          >
            Cancel
          </button>
          <button
            type="submit"
            name="decision"
            value="approve"
            className="h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-pressed"
          >
            Allow access
          </button>
        </form>
      </section>
    </main>
  );
}

function ConsentMessage({ title, message }: { title: string; message: string }) {
  return (
    <main className="flex flex-1 items-center justify-center px-6 py-12">
      <section className="w-full max-w-[440px] rounded-2xl border border-line bg-surface p-6">
        <h1 className="text-xl font-bold text-text">{title}</h1>
        <p className="mt-2 text-sm leading-5 text-muted">{message}</p>
      </section>
    </main>
  );
}
