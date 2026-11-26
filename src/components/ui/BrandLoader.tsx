'use client';

import { PlatformContentLoader } from '@/components/platform/PlatformContentLoader';
import { PlatformLoadingOverlay } from '@/components/platform/PlatformLoadingOverlay';

type BrandLoaderProps = {
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'inline' | 'contain' | 'page';
  fullPage?: boolean;
  overlay?: boolean;
  className?: string;
  'aria-label'?: string;
};

/** App loading indicator — always the branded platform spinner. */
export default function BrandLoader({
  label,
  variant = 'inline',
  fullPage,
  overlay,
}: BrandLoaderProps) {
  if (fullPage || variant === 'page') {
    return <PlatformLoadingOverlay />;
  }
  return <PlatformContentLoader label={overlay || variant === 'contain' ? undefined : label} />;
}
