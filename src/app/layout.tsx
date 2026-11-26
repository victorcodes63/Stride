import type { Metadata } from 'next';
import { Bricolage_Grotesque, IBM_Plex_Mono, Inter, Plus_Jakarta_Sans } from 'next/font/google';
import '@/styles/stride-palette.css';
import '@/styles/stride-primitives.css';
import '@/styles/ess-theme.css';
import './globals.css';
import '@/styles/dashboard-theme.css';
import '@/styles/platform-loader.css';

const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-bricolage',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

/** Marketing site face — shared with dashboard/ESS via globals + Tailwind. */
const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-jakarta',
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-ibm-plex-mono',
  display: 'swap',
});
import '@/styles/public-theme.css';
import { ToastViewport } from '@/components/ui/toast';
import { BrandProvider } from '@/components/BrandProvider';
import { DashboardThemeProvider } from '@/components/dashboard/DashboardThemeProvider';
import { DashboardThemeScript } from '@/components/dashboard/DashboardThemeScript';
import { brand, getSiteUrl } from '@/lib/brand';
import { brandConfig } from '@/lib/brand.config';
import { MARKETING_LINKEDIN_URL, MARKETING_OFFICE } from '@/lib/marketing-config';
import { MARKETING_OG_IMAGE, MARKETING_PRIMARY_KEYWORDS } from '@/lib/marketing-metadata';
import { softwareAggregateOfferJsonLd } from '@/lib/marketing-schema';
import { getResolvedPublicBrand } from '@/lib/get-resolved-public-brand';
import { brandThemeStyle } from '@/lib/brand-theme-style';
import { getCompanySetupCapabilities } from '@/lib/company-setup-tier-features';
import { getDeploymentTier, getDeploymentFeatureOverrides } from '@/lib/deployment-tier';
import { getSiteMode } from '@/lib/site-mode';

const siteUrl = getSiteUrl();
/** Public product defaults — never the tenant placeholder (`Your Organisation`). */
const defaultDescription = `${brandConfig.productName}: ${brandConfig.tagline}`;
const keywords = ['Stride', ...MARKETING_PRIMARY_KEYWORDS].join(', ');

export const metadata: Metadata = {
  title: {
    default: brandConfig.productName,
    template: `%s | ${brandConfig.productName}`,
  },
  description: defaultDescription,
  keywords,
  authors: [{ name: brandConfig.companyLegal }],
  creator: brandConfig.companyLegal,
  publisher: brandConfig.companyLegal,
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  metadataBase: new URL(siteUrl),
  openGraph: {
    title: brandConfig.productName,
    description: defaultDescription,
    siteName: brandConfig.productName,
    images: [
      {
        url: MARKETING_OG_IMAGE.url,
        width: MARKETING_OG_IMAGE.width,
        height: MARKETING_OG_IMAGE.height,
        alt: MARKETING_OG_IMAGE.alt,
      },
    ],
    locale: 'en_KE',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: brandConfig.productName,
    description: defaultDescription,
    images: [MARKETING_OG_IMAGE.url],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION?.trim() || undefined,
  },
  icons: {
    icon: [{ url: '/favicon.ico', sizes: 'any' }],
    shortcut: '/favicon.ico',
    apple: '/apple-touch-icon.png',
  },
  other: {
    'twitter:image:alt': brandConfig.productName,
  },
};

const jsonLd = (baseUrl: string, logoSrc: string) => ({
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${baseUrl}/#organization`,
      name: brandConfig.companyLegal,
      legalName: brandConfig.companyLegal,
      alternateName: brandConfig.productName,
      url: baseUrl,
      email: brandConfig.supportEmail,
      logo: {
        '@type': 'ImageObject',
        url: `${baseUrl}${logoSrc.startsWith('/') ? logoSrc : `/${logoSrc}`}`,
      },
      address: {
        '@type': 'PostalAddress',
        streetAddress: MARKETING_OFFICE.line1,
        addressLocality: 'Westlands',
        addressRegion: 'Nairobi',
        addressCountry: 'KE',
      },
      contactPoint: {
        '@type': 'ContactPoint',
        contactType: 'customer service',
        email: brand.contactEmail || brandConfig.supportEmail,
        ...(brand.contactPhone ? { telephone: brand.contactPhone } : {}),
        areaServed: 'KE',
        availableLanguage: ['en', 'sw'],
      },
      sameAs: [MARKETING_LINKEDIN_URL],
    },
    {
      '@type': 'WebSite',
      '@id': `${baseUrl}/#website`,
      url: baseUrl,
      name: brandConfig.productName,
      description: defaultDescription,
      publisher: { '@id': `${baseUrl}/#organization` },
      inLanguage: 'en',
      // No SearchAction — the marketing site has no public site search.
    },
    {
      '@type': 'SoftwareApplication',
      '@id': `${baseUrl}/#software`,
      name: brandConfig.productName,
      description: brandConfig.tagline,
      url: baseUrl,
      applicationCategory: 'BusinessApplication',
      applicationSubCategory: 'HRIS',
      operatingSystem: 'Web',
      offers: softwareAggregateOfferJsonLd(),
      publisher: { '@id': `${baseUrl}/#organization` },
      areaServed: ['KE', 'UG'],
      keywords: 'HRIS Kenya, HRMS Kenya, payroll software Kenya',
    },
  ],
});

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const publicBrand = await getResolvedPublicBrand();
  const capabilities = getCompanySetupCapabilities({
    tier: getDeploymentTier(),
    features: getDeploymentFeatureOverrides(),
  });
  const themeStyle = brandThemeStyle({
    primaryColor: publicBrand.primaryColor,
    secondaryColor: publicBrand.secondaryColor,
    allowColorScheme: capabilities.canConfigureColorScheme,
  });
  const favicon = '/favicon.ico';
  // Marketing site must stay light: OS/dashboard dark mode was painting product
  // previews (and dash tokens) black while the chrome stayed cream.
  // Auth login pages force light via AuthLayout + CSS (see book-demo.css).
  const siteMode = getSiteMode();
  const forceLightTheme = siteMode === 'marketing';

  return (
    <html
      lang="en"
      className={`${bricolage.variable} ${inter.variable} ${jakarta.variable} ${ibmPlexMono.variable}`}
      style={themeStyle}
      data-table-zebra={publicBrand.dashboardTableZebraStriping ? 'true' : 'false'}
      data-site-mode={siteMode}
      suppressHydrationWarning
    >
      <head>
        <link rel="icon" href={favicon.startsWith('/') ? favicon : `/${favicon}`} />
        <DashboardThemeScript forceLight={forceLightTheme} />
      </head>
      <body className={`${jakarta.className} antialiased`}>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(jsonLd(siteUrl, publicBrand.logoSrc)),
          }}
        />
        <DashboardThemeProvider forcedTheme={forceLightTheme ? 'light' : undefined}>
          <BrandProvider value={publicBrand}>{children}</BrandProvider>
        </DashboardThemeProvider>
        <ToastViewport />
      </body>
    </html>
  );
}
