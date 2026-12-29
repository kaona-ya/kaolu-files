import { APP_NAME } from '../../config/brand.ts';
import React from 'react';

interface MobileBrandHeaderProps {
  /** Glass capsules on the right of the row (Select, …). */
  trailing?: React.ReactNode;
}

/**
 * Head of the phone home, as the Dictation page of Kaolu Voice draws it: the app icon and name on the
 * left, glass capsules on the same line, scrolling with the page.
 */
export const MobileBrandHeader: React.FC<MobileBrandHeaderProps> = ({ trailing }) => (
  <header className="k-mhead k-mhead--brand">
    <div className="k-mhead__brand">
      <img src="./app-icon.png" alt="" draggable={false} />
      <span>{APP_NAME}</span>
    </div>
    {trailing ? <div className="k-mhead__trailing">{trailing}</div> : null}
  </header>
);

interface MobileTitleHeaderProps {
  title: string;
  /** The page has scrolled: the bar shows its glass under the title. */
  scrolled: boolean;
}

/**
 * Head of the other phone tabs, as the inline navigation bar of Kaolu Voice: the title centred, held at
 * the top while the page scrolls under a soft glass that appears once the content passes beneath it.
 */
export const MobileTitleHeader: React.FC<MobileTitleHeaderProps> = ({ title, scrolled }) => (
  <header className={`k-mhead k-mhead--title${scrolled ? ' is-scrolled' : ''}`}>
    <h1>{title}</h1>
  </header>
);

interface GlassCapsuleProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: React.ReactNode;
  label: string;
}

/** Glass capsule button of the phone header (Flow: 44 pt high, 13 pt icon, 12.5 pt label). */
export const GlassCapsule: React.FC<GlassCapsuleProps> = ({ icon, label, className, ...rest }) => (
  <button type="button" {...rest} className={`k-capsule${className ? ` ${className}` : ''}`}>
    {icon ? <span className="k-capsule__icon">{icon}</span> : null}
    <span className="k-capsule__label">{label}</span>
  </button>
);
