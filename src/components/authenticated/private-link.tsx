"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import Link, { useLinkStatus } from "next/link";

function NavigationStatus({ pending }: { pending: boolean }) {
  return <>
    <span aria-live="polite" aria-atomic="true" className="sr-only">{pending ? "Opening page…" : ""}</span>
    {pending && <span aria-hidden className="ml-1 inline-block size-3 shrink-0 rounded-full border-2 border-current border-r-transparent align-middle motion-safe:animate-spin" />}
  </>;
}

function ClientNavigationStatus() {
  const { pending } = useLinkStatus();
  return <NavigationStatus pending={pending} />;
}

type PrivateLinkProps = Omit<ComponentProps<"a">, "href"> & { href: string; fullPage?: boolean };

export function PrivateLink({ children, fullPage = false, ...props }: PrivateLinkProps) {
  return fullPage ? <DocumentLink {...props}>{children}</DocumentLink>
    : <Link {...props} prefetch={false}>{children}<ClientNavigationStatus /></Link>;
}

function DocumentLink({ children, onClick, ...props }: Omit<PrivateLinkProps, "fullPage">) {
  const [pending, setPending] = useState(false);
  const navigating = useRef(false);
  useEffect(() => {
    const restore = () => {
      navigating.current = false;
      setPending(false);
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);
  return <a {...props} onClick={(event) => {
    onClick?.(event);
    const link = event.currentTarget;
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
      || link.target && link.target !== "_self" || link.hasAttribute("download")
      || link.href === window.location.href) return;
    if (navigating.current) {
      event.preventDefault();
      return;
    }
    navigating.current = true;
    setPending(true);
  }}>
    {children}<NavigationStatus pending={pending} />
  </a>;
}
