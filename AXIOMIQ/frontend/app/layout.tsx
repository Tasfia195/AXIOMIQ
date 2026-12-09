import type { Metadata } from "next";
import { AuthProvider } from "@/lib/auth";
import "./globals.css";

export const metadata: Metadata = {
  title: "AXIOMIQ | Mathematics, Statistics & Data Science",
  description: "AXIOMIQ — an integrated workspace for mathematics, statistics, machine learning and data science.",
  icons: { icon: "/axiomiq-logo.png" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
