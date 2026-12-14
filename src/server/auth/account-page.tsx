import "server-only";
import { cookies, headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountLayout } from "@/components/accounts/account-layout";
import { AuthForm, type AccountFormMode } from "@/components/accounts/auth-form";
import { PendingVerification } from "@/components/accounts/pending-verification";
import { foundationConfig } from "@/server/database/environment";
import { localDemo } from "@/server/database/environment-config";
import { accountAvailability } from "./availability";
import { currentActor } from "./authorization";
import { readRegistrationReceipt, registrationCookieName } from "./registration-receipt";
import { authLink, recoveryLink, safeReturnPath } from "./return-path";

const details = {
  login: { title: "Sign in", intro: "Open your Ghumioo account." },
  register: { title: "Create your Ghumioo account", intro: "Enter your full name, email address, and mobile number. You’ll verify your email and choose a password next." },
  verify: { title: "Verify your email", intro: "Request a new verification link for your account." },
  forgot: { title: "Forgot password", intro: "Request a link to reset your password." },
  reset: { title: "Reset password", intro: "Choose a new password for your account." },
  confirm: { title: "Finish creating your account", intro: "Confirm your display name and choose a password to verify your email address." },
  confirmChange: { title: "Confirm your new email", intro: "Confirm the change to sign in with your new email address." },
} as const;

type EntryMode = Exclude<AccountFormMode, "change">;

async function LocalMailbox() {
  if (process.env.NODE_ENV !== "development") return null;
  const config = foundationConfig();
  if (!config || (!config.demo && (config.smtp?.hostname !== "127.0.0.1" || config.smtp.port !== "1025"))) return null;
  const inbox = config.demo ? localDemo.inbox : "http://127.0.0.1:8025/";
  const reachable = await fetch(inbox, { cache: "no-store", signal: AbortSignal.timeout(800) }).then((response) => response.ok).catch(() => false);
  return (
    <aside className="space-y-1 rounded-lg bg-muted p-3 text-label">
      <p className="font-semibold">Development email</p>
      <p>{reachable ? "Verification and recovery messages appear in the local inbox." : `The local inbox is offline. Start ${config.demo ? "pnpm demo:start" : "pnpm dev:mail"}, then wait for queued mail or request a new link.`}</p>
      <a href={inbox} target="_blank" rel="noreferrer" className="focus-ring inline-flex min-h-touch items-center font-semibold text-link">Open local inbox</a>
    </aside>
  );
}

export async function AccountEntry({ mode, searchParams }: {
  mode: EntryMode; searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const requestHeaders = await headers();
  const availability = await accountAvailability(requestHeaders.get("host"));
  const registrationClosed = availability.enabled && !availability.registrationEnabled &&
    (mode === "register" || mode === "verify" || mode === "confirm");
  const enabled = availability.enabled && !registrationClosed;
  const receipt = enabled && (mode === "verify" || mode === "confirm")
    ? readRegistrationReceipt((await cookies()).get(registrationCookieName())?.value) : undefined;
  const next = safeReturnPath(query.next ?? receipt?.next);
  const { title, intro } = details[mode];
  const signedIn = enabled && (mode === "login" || mode === "register") && await currentActor(requestHeaders).catch(() => null);
  if (signedIn) redirect(next);

  const canonical = "canonical" in availability ? availability.canonical : undefined;
  const canonicalPath = mode === "register" ? authLink("/register", next) : authLink("/login", next);
  const pending = mode === "verify" && receipt;
  return (
    <AccountLayout auth title={title} intro={enabled && !pending ? intro : undefined}>
      {!enabled ? (
        <div className="space-y-4">
          <p role="status" className="text-body text-muted-foreground">
            {registrationClosed ? "Account registration is currently closed." : "Account services are currently unavailable."}
          </p>
          {registrationClosed && <Link className="focus-ring block text-label font-semibold text-link" href={authLink("/login", next)}>Back to sign in</Link>}
          {canonical && <a className="focus-ring text-label font-semibold text-link" href={new URL(canonicalPath, canonical).href}>
            Open the configured sign-in site
          </a>}
          <Link className="focus-ring block text-label font-semibold text-link" href="/">Browse Ghumioo</Link>
        </div>
      ) : (
        <>
          {mode === "login" && query.verified === "1" && (
            <p role="status" className="rounded-lg bg-muted p-3 text-label">
              Email verified. Sign in with your new password to verify your mobile number.
            </p>
          )}
          {mode === "login" && query.reset === "1" && <p role="status" className="rounded-lg bg-muted p-3 text-label">Password updated. Sign in with your new password.</p>}
          {mode === "login" && query.changed === "1" && <p role="status" className="rounded-lg bg-muted p-3 text-label">Email updated. Sign in with your new address.</p>}
          {query.expired === "1" && (mode === "verify" || mode === "forgot") && <p role="alert" className="text-label">This link is no longer valid. Request a new one below.</p>}
          {pending ? (
            <PendingVerification
              key={pending.issued}
              email={pending.email}
              name={pending.name}
              phoneMasked={pending.phoneMasked}
              next={pending.next}
              issued={pending.issued}
            />
          ) : (
            <AuthForm
              key={mode}
              mode={mode}
              next={next}
              initialName={receipt?.name}
              guidePhoneVerification={mode === "login" && query.verified === "1"}
            />
          )}
          {(mode === "verify" || mode === "forgot") && <LocalMailbox />}
          <nav aria-label="Account options" className="flex flex-wrap gap-x-5 gap-y-2 border-t pt-4 text-label font-semibold text-link">
            {mode === "login" ? (
              <>
                {availability.registrationEnabled && <Link className="focus-ring" href={authLink("/register", next)}>Create an account</Link>}
                <Link className="focus-ring" href={recoveryLink("/forgot-password", next)}>Forgot password?</Link>
                {availability.registrationEnabled && <Link className="focus-ring" href={authLink("/verify-email", next)}>Resend verification</Link>}
              </>
            ) : (
              <>
                <Link className="focus-ring" href={authLink("/login", next)}>Back to sign in</Link>
                {mode === "confirm" && <Link className="focus-ring" href={authLink("/verify-email", next)}>Request a new link</Link>}
                {mode === "reset" && <Link className="focus-ring" href={recoveryLink("/forgot-password", next)}>Request a new link</Link>}
                {mode === "confirmChange" && <Link className="focus-ring" href="/account/security">Go to account security</Link>}
              </>
            )}
          </nav>
        </>
      )}
    </AccountLayout>
  );
}
