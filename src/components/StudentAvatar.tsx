import React from 'react';

interface StudentAvatarProps {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const AVATAR_TONES = [
  'bg-[#E6F4F1] text-[#0F5E57] ring-[#C5E4DD]',
  'bg-[#E8EEF7] text-[#122D54] ring-[#CAD6EA]',
  'bg-[#FEF3E6] text-[#9A4E0B] ring-[#F5D8B5]',
  'bg-[#EEF1F6] text-[#334155] ring-[#D5DCE6]',
  'bg-[#ECF7F2] text-[#0C664D] ring-[#C6E6D7]',
  'bg-[#F3EEF8] text-[#4E3469] ring-[#DDD0EA]',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'S';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getToneIndex(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return hash % AVATAR_TONES.length;
}

const SIZE_MAP = {
  sm: 'h-8 w-8 text-[11px]',
  md: 'h-10 w-10 text-xs',
  lg: 'h-12 w-12 text-sm',
};

export const StudentAvatar: React.FC<StudentAvatarProps> = ({
  name,
  size = 'md',
  className = '',
}) => {
  const tone = AVATAR_TONES[getToneIndex(name)];
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-display font-bold ring-1 ring-inset select-none ${SIZE_MAP[size]} ${tone} ${className}`}
    >
      {getInitials(name)}
    </span>
  );
};
