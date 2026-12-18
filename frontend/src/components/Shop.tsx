// Original storefront illustration. Decorative only.
export function Shop() {
  return (
    <svg viewBox="0 0 520 390" aria-hidden="true" className="shop">
      <ellipse cx="257" cy="349" rx="244" ry="13" fill="#bedfcb" />
      <circle cx="255" cy="188" r="173" fill="#c9edda" />
      <g stroke="#124f42" strokeWidth="4" strokeLinejoin="round">
        <path fill="#fff9e8" d="M84 100h344v246H84z" />
        <rect x="100" y="38" width="311" height="72" rx="12" fill="#125b49" />
        <text
          x="256"
          y="84"
          textAnchor="middle"
          stroke="none"
          fill="white"
          fontSize="34"
          fontWeight="700"
        >
          StockFlow
        </text>
        <path fill="#94cbb8" d="M111 174h167v133H111z M300 175h98v171h-98z" />
        <path d="M349 177v169m-11-90v24m22-24v24M111 244h167M111 287h167" />
        <path d="M315 226l24-23m20 34 25-24" stroke="#eaffef" strokeWidth="7" />
        {Array.from({ length: 6 }, (_, i) => (
          <g key={i} transform={"translate(" + (120 + i * 26) + " 0)"}>
            <path fill={i % 2 ? "#ffbd54" : "#fff8d7"} d="M0 240v-27l5-9h8l5 9v27z" />
            <rect
              x="0"
              y="257"
              width="18"
              height="28"
              rx="4"
              fill={i % 2 ? "#ed8055" : "#fff8d7"}
            />
          </g>
        ))}
        {Array.from({ length: 8 }, (_, i) => {
          const x = 78 + i * 45;
          const y = 47 + i * 53;
          return (
            <path
              key={i}
              fill={i % 2 ? "#fff7db" : "#0b966c"}
              d={"M" + x + " 101h45L" + (y + 53) + " 158v8a26.5 26.5 0 0 1-53 0v-8z"}
            />
          );
        })}
        <path d="M47 158h424" />
        <g fill="#1e855e">
          <path d="M439 310Q373 232 438 265Q451 179 465 267Q524 219 475 310z" />
        </g>
        <path fill="#e68b59" d="M424 296h63l-10 50h-43z" />
        {[0, 1, 2, 3, 4].map((i) => (
          <circle
            key={i}
            cx={47 + i * 27}
            cy={i % 2 ? 281 : 293}
            r="19"
            fill={i % 2 ? "#ffb83d" : "#fc754c"}
          />
        ))}
        <path fill="#eeb366" d="M23 299h178l-7 48H30z" />
        <path d="M45 320h132" />
      </g>
    </svg>
  );
}
