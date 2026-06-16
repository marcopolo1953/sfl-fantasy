/**
 * SFL crest — a heraldic shield with a lion silhouette, in the league's
 * navy + orange. Our own artwork (no external assets).
 */
export default function Crest({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M24 3 6 9v17c0 11 8 16.5 18 19 10-2.5 18-8 18-19V9L24 3Z"
        fill="var(--c-primary)"
        stroke="var(--c-secondary)"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      {/* stylized lion head / mane */}
      <g fill="var(--c-secondary)">
        <circle cx="24" cy="22" r="7.5" />
        <path d="M24 9.5c1.6 1.4 1.6 3.2 0 4.6-1.6-1.4-1.6-3.2 0-4.6Z" />
        <path d="M14.5 13.5c2 .4 3 1.9 2.7 4-2-.4-3-1.9-2.7-4Z" />
        <path d="M33.5 13.5c-2 .4-3 1.9-2.7 4 2-.4 3-1.9 2.7-4Z" />
        <path d="M11 22c1.9-.9 3.6-.2 4.4 1.8-1.9.9-3.6.2-4.4-1.8Z" />
        <path d="M37 22c-1.9-.9-3.6-.2-4.4 1.8 1.9.9 3.6.2 4.4-1.8Z" />
      </g>
      {/* face cut */}
      <g fill="var(--c-primary)">
        <circle cx="21" cy="21" r="1.2" />
        <circle cx="27" cy="21" r="1.2" />
        <path d="M24 23.5c1.2 0 2 .8 2 1.8 0 1-.9 1.7-2 1.7s-2-.7-2-1.7c0-1 .8-1.8 2-1.8Z" />
      </g>
    </svg>
  );
}
