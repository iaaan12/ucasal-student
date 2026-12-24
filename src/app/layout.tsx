import type { Metadata, Viewport } from "next";
import Script from "next/script";

import { ServiceWorkerRegistration } from "@/components/pwa/service-worker-registration";

import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "UCASAL Student",
    template: "%s · UCASAL Student",
  },
  description: "Tu campus UCASAL, más claro y rápido.",
  applicationName: "UCASAL Student",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "UCASAL Student",
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F4F7F8" },
    { media: "(prefers-color-scheme: dark)", color: "#071014" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es-AR" suppressHydrationWarning>
      <body>
        {process.env.NODE_ENV !== "production" ? (
          <Script id="service-worker-dev-cleanup" strategy="beforeInteractive">
            {`if("serviceWorker" in navigator){navigator.serviceWorker.getRegistrations().then(function(r){r.forEach(function(x){x.unregister()})});if("caches" in window){caches.keys().then(function(k){k.forEach(function(x){caches.delete(x)})})}}`}
          </Script>
        ) : null}
        <Script id="theme-init" strategy="beforeInteractive">
          {`try{var t=localStorage.getItem('ucasal-theme');if(t==='light'||t==='dark'){document.documentElement.dataset.theme=t}}catch(e){}`}
        </Script>
        <a href="#main-content" className="skip-link">
          Saltar al contenido
        </a>
        {children}
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
