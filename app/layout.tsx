import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { cookies } from "next/headers";
import { FormatProvider } from "@/components/format-context";
import { appTimeZone, parseFmt } from "@/lib/dates";
import { ServiceWorkerRegister } from "@/components/sw-register";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains" });

export const metadata: Metadata = {
  title: "Tracker",
  description: "Tasks, calendar, goals and habits.",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Tracker", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#0B0C0E",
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
    <html lang="en" data-layout={forced} data-theme={theme} data-tz={appTimeZone()} data-datefmt={fmt.order} data-clock={fmt.clock} className={`${inter.variable} ${jetbrains.variable}`}>
      <body className="min-h-dvh text-[13px] antialiased">
        <FormatProvider value={fmt}>{children}</FormatProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
