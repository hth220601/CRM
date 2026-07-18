import type { Metadata } from "next";
import { APP_DESCRIPTION, APP_NAME } from "@/src/lib/constants";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  ),
  title: {
    default: `${APP_NAME} — CRM B2B đa doanh nghiệp`,
    template: `%s · ${APP_NAME}`,
  },
  description: APP_DESCRIPTION,
  applicationName: APP_NAME,
  category: "business",
  keywords: [
    "CRM",
    "B2B",
    "quản lý khách hàng",
    "báo giá",
    "pipeline",
    "công nợ",
  ],
  robots: {
    index: false,
    follow: false,
  },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
  openGraph: {
    type: "website",
    locale: "vi_VN",
    siteName: APP_NAME,
    title: `${APP_NAME} — CRM B2B đa doanh nghiệp`,
    description: APP_DESCRIPTION,
    images: [
      {
        url: "/og-biocrm.png",
        width: 1730,
        height: 909,
        alt: "BioCRM cho bán hàng và phân phối lĩnh vực khoa học sự sống",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${APP_NAME} — CRM B2B đa doanh nghiệp`,
    description: APP_DESCRIPTION,
    images: ["/og-biocrm.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <body className="antialiased">{children}</body>
    </html>
  );
}
