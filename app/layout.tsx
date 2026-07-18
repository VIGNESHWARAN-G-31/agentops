import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "AgentOS — Engineering Intelligence", description: "The Engineering Operating System for AI Agents" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
