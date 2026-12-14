import type { Metadata, Viewport } from "next"
import { Plus_Jakarta_Sans } from "next/font/google"
import { Toaster } from "@/components/ui/sonner"
import "./globals.css"

const sans = Plus_Jakarta_Sans({ variable: "--font-sans-app", subsets: ["latin"] })

export const metadata: Metadata = {
  title: { default: "Warung Deuk · Order Online", template: "%s · Warung Deuk" },
  description: "Nasi lemak, ayam goreng berempah, teh tarik and more, delivered across Klang Valley.",
}

export const viewport: Viewport = { themeColor: "#b5341f", width: "device-width", initialScale: 1 }

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-MY" className={`${sans.variable} h-full`}>
      <body className="flex min-h-full flex-col font-sans">
        {children}
        <Toaster position="top-center" richColors />
      </body>
    </html>
  )
}
