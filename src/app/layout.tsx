import type { Metadata } from 'next';
import { DM_Sans, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const jetBrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Greenfield High School — School Management Software',
  description:
    'Comprehensive school management dashboard for Greenfield High School featuring student records, teacher directory, attendance tracking, fee collection, exam schedules, timetable, library, and academic reports.',
  openGraph: {
    title: 'Greenfield High School — School Management Software',
    description:
      'Comprehensive school management dashboard for Greenfield High School featuring student records, teacher directory, attendance tracking, fee collection, exam schedules, timetable, library, and academic reports.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${dmSans.variable} ${jetBrainsMono.variable}`}
    >
      <body className="bg-[#F4F6F9] text-slate-900 antialiased selection:bg-[#1456A0]/15 selection:text-[#083463]">
        {children}
      </body>
    </html>
  );
}
