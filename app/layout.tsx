import type { Metadata } from "next";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

export const metadata: Metadata = { title: "Relyra AI — Agent Release Evidence", description: "Execute an agent repository, inspect observable decisions, and verify a candidate fix before release." };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><TooltipProvider>{children}</TooltipProvider></body></html>;
}
