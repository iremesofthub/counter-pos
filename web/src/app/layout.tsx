import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Gates } from "@/components/Gates";
import { ServiceWorker } from "@/components/ServiceWorker";
import { BRAND } from "@/lib/brand";
import "./globals.css";

export const metadata: Metadata = {
  title: BRAND,
  description: "POS, stock and digital menu",
};

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

const themeScript = `try{var t=localStorage.theme;if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <Gates>{children}</Gates>
        <ServiceWorker />
      </body>
    </html>
  );
}
