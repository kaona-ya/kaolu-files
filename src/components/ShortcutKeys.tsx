import React from 'react';
import { shortcutParts } from '../utils/shortcutLabel';

/** A shortcut shown as one small key per part ("Ctrl", "Shift", "S"; "⇧", "⌘", "S" on a Mac). */
export const ShortcutKeys: React.FC<{ value: string; className?: string }> = ({ value, className }) => (
  <kbd className={`k-keys ${className || ''}`.trim()}>
    {shortcutParts(value).map((part, i) => (
      <span key={i} className="k-key">
        {part}
      </span>
    ))}
  </kbd>
);
