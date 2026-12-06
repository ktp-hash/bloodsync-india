import type { Metadata } from 'next'
import './globals.css'
import { Header } from '@/components/common/Header'
import { AccessibilityTopBar } from '@/components/accessibility/AccessibilityTopBar'
import { Footer } from '@/components/common/Footer'

export const metadata: Metadata = {
  title: 'BloodSync India — Emergency Blood Dispatch Platform',
  description: 'WCAG AAA Low-Vision Accessible Emergency Blood Matching and TRAI DLT Verified Dispatch Network',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className="overflow-x-hidden">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@400;500;600;700&family=Public+Sans:wght@600;700;800&display=swap"
          rel="stylesheet"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200"
        />
      </head>
      <body className="bg-background text-on-surface flex flex-col min-h-screen overflow-x-hidden">
        <Header />
        <main className="w-full pt-20 flex-1">
          <AccessibilityTopBar />
          {children}
        </main>
        <Footer />
      </body>
    </html>
  )
}
