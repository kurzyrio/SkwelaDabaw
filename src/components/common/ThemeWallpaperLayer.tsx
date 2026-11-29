import React, { useEffect, useState } from 'react';
import { ActiveWallpaperState, getActiveWallpaperState } from '../../themes';

/**
 * GPU-composited full-viewport wallpaper/GIF/gradient layer mounted once at root.
 * Automatically adapts to screen aspect ratio:
 * - Portrait mobile phones focus on the theme's chosen focal point (`objectPosition`) and optional portrait zoom.
 * - Tablets & desktop/web widescreens show the full image fitted cleanly edge-to-edge without over-zooming.
 * Renders null when any of the 6 official core themes is active (zero overhead).
 */
export const ThemeWallpaperLayer: React.FC = () => {
  const [wallpaper, setWallpaper] = useState<ActiveWallpaperState>(() => getActiveWallpaperState());
  const [isPortraitScreen, setIsPortraitScreen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : true
  );

  useEffect(() => {
    const sync = (e?: Event) => {
      const custom = e as CustomEvent<{ wallpaperState?: ActiveWallpaperState }> | undefined;
      if (custom?.detail?.wallpaperState) {
        setWallpaper(custom.detail.wallpaperState);
      } else {
        setWallpaper(getActiveWallpaperState());
      }
    };
    const handleResize = () => {
      setIsPortraitScreen(window.innerHeight > window.innerWidth);
    };
    sync();
    window.addEventListener('skweladabaw_theme_changed', sync);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('skweladabaw_theme_changed', sync);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  if (!wallpaper.isCustom || (!wallpaper.wallpaperUrl && !wallpaper.canvasGradient)) {
    return null;
  }

  const focalPosition = wallpaper.wallpaperPosition || '50% 50%';
  const shouldZoomPortrait =
    isPortraitScreen &&
    wallpaper.wallpaperFit !== 'contain' &&
    typeof wallpaper.wallpaperZoom === 'number' &&
    wallpaper.wallpaperZoom > 1.01;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none"
      style={{
        backgroundColor: 'var(--canvas-bg)',
        backgroundImage: wallpaper.canvasGradient || undefined,
        transform: 'translateZ(0)',
        willChange: 'transform'
      }}
    >
      {wallpaper.wallpaperUrl && (
        <img
          src={wallpaper.wallpaperUrl}
          alt=""
          decoding="async"
          className={`w-full h-full ${wallpaper.wallpaperFit === 'contain' ? 'object-contain' : 'object-cover'}`}
          style={{
            opacity: wallpaper.wallpaperOpacity,
            objectPosition: focalPosition,
            transform: shouldZoomPortrait ? `scale(${wallpaper.wallpaperZoom})` : undefined,
            transformOrigin: shouldZoomPortrait ? focalPosition : undefined
          }}
        />
      )}
      {wallpaper.canvasOverlay && (
        <div
          className="absolute inset-0"
          style={{ background: wallpaper.canvasOverlay }}
        />
      )}
    </div>
  );
};

export default ThemeWallpaperLayer;
