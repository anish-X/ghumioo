import type { Metadata } from "next";
import localFont from "next/font/local";
import { foundationConfig } from "@/server/database/environment";
import "@/styles/globals.css";

const geistSans = localFont({
  src: "../styles/fonts/Geist-Variable.woff2",
  variable: "--font-geist-sans",
  weight: "100 900",
  display: "swap",
});

const geistMono = localFont({
  src: "../styles/fonts/GeistMono-Variable.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: "Ghumioo",
  description: "A Nepal-first travel marketplace.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const demo = process.env.GHUMIOO_LOCAL_DEMO === "true" && foundationConfig()?.demo;
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {demo && <aside aria-label="Local demo" className="border-b border-brand-navy/10 bg-amber-50 px-4 py-2 text-center text-label font-semibold text-slate-900">
          Local demo · Disposable data
        </aside>}
        {children}
      </body>
    </html>
  );
}
