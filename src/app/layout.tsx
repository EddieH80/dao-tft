import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { AssistantWidget } from "@/components/AssistantWidget";
import { NavLinks } from "@/components/NavLinks";
import { StartOver } from "@/components/StartOver";
import { patch } from "@/data";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Dao TFT — early-game decision engine",
  description:
    "Tell Dao TFT which item components you hold and it ranks the Teamfight Tactics compositions you can play toward, and when to pivot.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-panel/90 backdrop-blur">
          {/* Equal side columns keep the patch centred whatever the logo and links measure. */}
          <nav className="mx-auto grid h-14 max-w-6xl grid-cols-[1fr_auto_1fr] items-center gap-3 px-4">
            <div className="flex items-center gap-3">
              <Link href="/" className="whitespace-nowrap text-lg font-semibold tracking-wide text-gold">
                道 Dao TFT
              </Link>
              <StartOver />
            </div>
            <span
              className="whitespace-nowrap text-xs text-muted"
              title={`Recommendations use TFT Academy's comps for patch ${patch}`}
            >
              <span className="hidden sm:inline">Patch </span>
              {patch}
            </span>
            <div className="flex justify-end">
              <NavLinks />
            </div>
          </nav>
        </header>
        <div className="flex-1">{children}</div>
        {/* Mounted here so the conversation and the loaded model survive moving between pages. */}
        <AssistantWidget />
        {/* The bottom padding keeps the text clear of the floating Assistant and Opponents launchers. */}
        <footer className="border-t border-line px-4 pt-6 pb-20 text-center text-xs text-muted">
          Dao TFT is an independent portfolio project and is not endorsed by Riot Games. Teamfight Tactics and Riot
          Games are trademarks of Riot Games, Inc. Game data and icons from tactics.tools; comps from TFT Academy.
        </footer>
      </body>
    </html>
  );
}
