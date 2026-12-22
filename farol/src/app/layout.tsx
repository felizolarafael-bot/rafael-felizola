import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Farol — macro, geopolítica e mercados",
  description: "Morning call diário de macro, geopolítica e mercados.",
};

// Fontes por link (Google Fonts) em vez de next/font: a edicao publica e
// estatica e nao carrega arquivos binarios de fonte no repositorio.
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className="h-full antialiased"
      style={
        {
          "--font-sans": "'Public Sans', system-ui, sans-serif",
          "--font-newsreader": "'Newsreader', Georgia, serif",
        } as React.CSSProperties
      }
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;0,6..72,700;1,6..72,400;1,6..72,500;1,6..72,600;1,6..72,700&family=Public+Sans:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-full overflow-x-clip bg-paper text-ink">{children}</body>
    </html>
  );
}
