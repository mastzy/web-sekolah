import React from 'react';

export type IconComponent = React.ComponentType<{ className?: string }>;
export type IconLike = IconComponent | React.ReactNode;

/**
 * Safely renders an icon passed either as a ready React element/node or as a
 * component reference (function, forwardRef object, or class/memo component).
 * Prevents React error #31 caused by rendering the component object directly.
 */
export function renderIcon(icon: IconLike | unknown, className = 'h-4 w-4'): React.ReactNode {
  if (React.isValidElement(icon)) return icon;
  if (
    typeof icon === 'function' ||
    (typeof icon === 'object' &&
      icon !== null &&
      ('render' in icon || '$$typeof' in icon))
  ) {
    return React.createElement(icon as IconComponent, { className });
  }
  return null;
}
