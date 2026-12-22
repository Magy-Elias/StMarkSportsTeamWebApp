import type { Metadata } from 'next';
import { IBM_Plex_Sans_Arabic, Inter } from 'next/font/google';
import Sidebar from '@/components/sidebar';
import NavigationProvider, { NavContent } from '@/components/NavigationProvider';
import ViewerProvider from '@/components/ViewerProvider';
import { getViewer } from '@/lib/viewer';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
// Arabic text (forms, event details) uses a matching Arabic typeface.
const arabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-arabic',
});

export const metadata: Metadata = {
  title: 'ONE99 Sports Team',
  description: 'Plan and manage your sports team events.',
  icons: {
    icon: [{ url: '/logo.svg', type: 'image/svg+xml' }],
    apple: [{ url: '/logo-192.png' }],
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const viewer = await getViewer();
  // The menu is for team members; logged-out visitors and accounts that aren't
  // on the team list don't get it.
  const withMenu = Boolean(viewer?.member);

  return (
    <html lang="en" className={`${inter.variable} ${arabic.variable} h-full`}>
      <body className="min-h-full antialiased">
        <NavigationProvider>
          <div className="flex h-dvh">
            {withMenu && viewer && <Sidebar viewer={viewer} />}
            <main className={`flex-1 overflow-y-auto${withMenu ? '' : ' no-sidebar'}`}>
              <NavContent>
                <ViewerProvider viewer={viewer}>{children}</ViewerProvider>
              </NavContent>
            </main>
          </div>
        </NavigationProvider>
      </body>
    </html>
  );
}
