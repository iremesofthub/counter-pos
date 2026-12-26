import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { CustomTitleBar } from "@/components/CustomTitleBar";
import { Gates } from "@/components/Gates";
import { TouchKeyboard } from "@/components/keyboard/TouchKeyboard";
import { ServiceWorker } from "@/components/ServiceWorker";
import { UpdateModal } from "@/components/UpdateModal";
import { BRAND } from "@/lib/brand";
import "./globals.css";

export const metadata: Metadata = {
  title: BRAND,
  description: "POS, stock and digital menu",
};

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

const themeScript = `try{var t=localStorage.getItem("counter.painted-theme");if(t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;
// Runs before first paint so the Electron title bar never causes a layout shift.
const desktopScript = `try{if(window.electronAPI){document.documentElement.dataset.desktop="electron";window.electronAPI.setWindowBackground(document.documentElement.classList.contains("dark")?"#0f0f0f":"#fbfbfb")}}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: desktopScript }} />
      </head>
      <body>
        <CustomTitleBar />
        <UpdateModal />
        <Gates>{children}</Gates>
        <TouchKeyboard />
        <ServiceWorker />
      </body>
    </html>
  );
}
