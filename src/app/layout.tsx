import '@/components/website/shifat-aligned.css';
import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Suspense } from 'react';
import { NavigationProgressBar } from '@/components/common/NavigationProgressBar';
import { brandSerif } from '@/components/common/brand-fonts';
import {PromotionPopup} from '@/components/website/PromotionPopup';
import {InlineScript} from '@/components/common/InlineScript';

// Decorative looping animations stay paused until the visitor first moves, scrolls, touches or types (see globals.css),
// so a phone spends the first seconds rendering content, not animating orbits. Entrance animations are not affected.
const MotionWake=`(function(){var d=document.documentElement,e=['pointermove','pointerdown','touchstart','wheel','scroll','keydown'];function w(){d.classList.add('mg-awake');e.forEach(function(n){removeEventListener(n,w,true)})}e.forEach(function(n){addEventListener(n,w,{capture:true,passive:true})})})()`;

export const metadata: Metadata = {
  title: { default: 'Basic Math | Learning Studio', template: '%s | Basic Math' },
  description: 'A thoughtful learning experience for every student.',
  // Added to the home screen, the site opens full screen like an app.
  appleWebApp: { capable: true, title: 'Basic Math', statusBarStyle: 'default' }
};

// Edge-to-edge on phones (the bottom dock and app bars respect the safe areas) with a matching browser bar colour.
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#f8f5ee' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={brandSerif.variable}>
      <body>
        <InlineScript html={MotionWake}/>
        <Suspense fallback={null}>
          <NavigationProgressBar />
        </Suspense>
        {children}
        <PromotionPopup />
      </body>
    </html>
  );
}
