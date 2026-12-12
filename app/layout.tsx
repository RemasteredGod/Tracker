import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Archivo } from "next/font/google";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { FormatProvider } from "@/components/format-context";
import { appTimeZone, parseFmt } from "@/lib/dates";
import { ServiceWorkerRegister } from "@/components/sw-register";
import "./globals.css";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo", display: "swap", fallback: ["Arial Narrow", "system-ui", "sans-serif"] });

export const metadata: Metadata = {
  metadataBase: new URL("https://useyearlong.com"),
  title: "Yearlong",
  description: "Tasks, calendar, goals and habits.",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Yearlong", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#F2F2EF",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const store = await cookies();
  const layout = store.get("layout")?.value;
  const themeCookie = store.get("theme")?.value;
  const theme = themeCookie === "dark" || themeCookie === "system" ? themeCookie : "light";
  const fmt = parseFmt(store.get("datefmt")?.value, store.get("clock")?.value);
  const forced = layout === "vertical" || layout === "horizontal" ? layout : undefined;

  return (
    <html lang="en" className={archivo.variable} data-layout={forced} data-theme={theme} data-tz={appTimeZone()} data-datefmt={fmt.order} data-clock={fmt.clock}>
      <body className="min-h-dvh text-[15px] antialiased">
        <FormatProvider value={fmt}>{children}</FormatProvider>
        <ServiceWorkerRegister />
        <SpeedInsights />
      </body>
    </html>
  );
}
