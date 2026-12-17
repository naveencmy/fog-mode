export function BrandMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="1"
        y="1"
        width="34"
        height="34"
        rx="9"
        fill="#1e1810"
        stroke="#f3ead3"
        strokeOpacity="0.6"
        strokeWidth="1.5"
      />
      <path
        d="M8.5 19.5C10.8 14.3 14.5 11.5 18 11.5C21.5 11.5 25.2 14.3 27.5 19.5"
        stroke="#c34a31"
        strokeWidth="1.85"
        strokeLinecap="round"
      />
      <path
        d="M12.5 20C14 16.8 16 15.2 18 15.2C20 15.2 22 16.8 23.5 20"
        stroke="#e0573d"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeOpacity="0.7"
      />
      <path
        d="M9 26.5H27"
        stroke="#f3ead3"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="18" cy="20" r="2.75" fill="#f3ead3" />
    </svg>
  );
}
