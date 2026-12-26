import { useId } from 'react';
import type { MemberId } from '../../shared/types';

export function BrandMark({ size = 40 }: { size?: number }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const bgId = `kimmie-bg-${uid}`;
  const peachId = `kimmie-peach-${uid}`;
  const pinkId = `kimmie-pink-${uid}`;
  const heartId = `kimmie-heart-${uid}`;

  return (
    <svg
      className="brand-mark"
      width={size}
      height={size}
      viewBox="0 0 512 512"
      role="img"
      aria-label="Kimmie"
    >
      <defs>
        <radialGradient id={bgId} cx="80%" cy="12%" r="95%">
          <stop offset="0%" stopColor="#6D1342" />
          <stop offset="55%" stopColor="#4A0727" />
          <stop offset="100%" stopColor="#35051D" />
        </radialGradient>
        <linearGradient id={peachId} x1="70" y1="132" x2="286" y2="380" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F2B49E" />
          <stop offset="100%" stopColor="#D4856A" />
        </linearGradient>
        <linearGradient id={pinkId} x1="226" y1="132" x2="442" y2="380" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F8A4BF" />
          <stop offset="100%" stopColor="#F06292" />
        </linearGradient>
        <linearGradient id={heartId} x1="256" y1="200" x2="256" y2="312" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#FFE4E6" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="118" fill={`url(#${bgId})`} />
      <circle cx="188" cy="256" r="98" fill="none" stroke={`url(#${peachId})`} strokeWidth="40" />
      <circle cx="324" cy="256" r="98" fill="none" stroke={`url(#${pinkId})`} strokeWidth="40" />
      <path
        d="M280.1 289.5A98 98 0 0 1 213.4 350.7"
        fill="none"
        stroke="#D4856A"
        strokeWidth="40"
        strokeLinecap="round"
      />
      <path
        d="M256 308C242 294 206 269 206 239C206 220 221 205 239 205C246 205 253 208 256 214C259 208 266 205 273 205C291 205 306 220 306 239C306 269 270 294 256 308Z"
        fill={`url(#${heartId})`}
      />
    </svg>
  );
}

export function initialsFor(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    return '·';
  }
  return trimmed
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function Avatar({
  member,
  name,
  size = 'md',
}: {
  member: MemberId;
  name: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  return (
    <span className={`avatar avatar--${member} avatar--${size}`} aria-hidden="true">
      {initialsFor(name)}
    </span>
  );
}
