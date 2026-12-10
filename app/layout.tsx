import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Anek_Latin } from "next/font/google";
import { FormatProvider } from "@/components/format-context";
import { appTimeZone, parseFmt } from "@/lib/dates";
import { ServiceWorkerRegister } from "@/components/sw-register";
import "./globals.css";

const anek = Anek_Latin({ subsets: ["latin"], variable: "--font-anek", display: "swap", fallback: ["system-ui", "sans-serif"] });

export const metadata: Metadata = {
  metadataBase: new URL("https://useyearlong.com"),
  title: "Yearlong",
  description: "Tasks, calendar, goals and habits.",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Yearlong", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#0E1020",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const store = await cookies();
  const layout = store.get("layout")?.value;
  const themeCookie = store.get("theme")?.value;
  const theme = themeCookie === "light" || themeCookie === "system" ? themeCookie : "dark";
  const fmt = parseFmt(store.get("datefmt")?.value, store.get("clock")?.value);
  const forced = layout === "vertical" || layout === "horizontal" ? layout : undefined;

  return (
    <html lang="en" className={anek.variable} data-layout={forced} data-theme={theme} data-tz={appTimeZone()} data-datefmt={fmt.order} data-clock={fmt.clock}>
      <body className="min-h-dvh text-[14px] antialiased">
        <FormatProvider value={fmt}>{children}</FormatProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
