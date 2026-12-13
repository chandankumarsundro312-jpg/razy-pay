import React, { useEffect, useState } from 'react';

export const DMAPAY_LOGO_URL = '/assets/aistudio/IMG_20261213_095136_582_3926a478.jpg';

interface DmapayLogoProps {
  src?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<DmapayLogoProps['size']>, { box: string; text: string }> = {
  xs: { box: 'w-6 h-6', text: 'text-xs' },
  sm: { box: 'w-9 h-9', text: 'text-base' },
  md: { box: 'w-10 h-10', text: 'text-lg' },
  lg: { box: 'w-14 h-14', text: 'text-2xl' },
  xl: { box: 'w-16 h-16', text: 'text-2xl' }
};

export const DmapayLogo: React.FC<DmapayLogoProps> = ({
  src,
  size = 'sm',
  className = ''
}) => {
  const [failed, setFailed] = useState(false);
  const resolvedSrc = src && src.trim() ? src.trim() : DMAPAY_LOGO_URL;
  const dims = SIZE_CLASSES[size];

  useEffect(() => {
    setFailed(false);
  }, [resolvedSrc]);

  if (failed) {
    return (
      <div
        className={`${dims.box} rounded-full dma-gradient text-white flex items-center justify-center font-display font-extrabold ${dims.text} shadow-sm shrink-0 ${className}`}
        aria-label="DMAPAY"
      >
        D
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt="DMAPAY"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${dims.box} rounded-full object-cover bg-white ring-1 ring-[#1689DC]/20 shadow-sm shrink-0 ${className}`}
    />
  );
};
