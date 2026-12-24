// Small, purely decorative illustrations around the playable coastline.
export function MapDetails() {
  return (
    <div className="atlas-details" aria-hidden="true">
      <svg
        className="atlas-clouds"
        viewBox="0 0 240 120"
        fill="#fffef1"
        stroke="#81b3a5"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path
          opacity=".22"
          fill="#559696"
          d="M-5 105Q32 120 98 104C141 114 153 102 160 91C202 114 238 97 221 85Q184 70 153 74L-5 60Z"
        />
        <path d="M-4 40Q21 29 42 46C58 4 116 11 126 57C151 37 186 61 180 78C228 71 224 101 171 94C138 104 57 91 38 95L-5 86" />
        <path d="M53 49Q63 25 90 32M135 68Q145 53 160 62" stroke="#f7dd9c" fill="none" strokeWidth="4" />
        <path d="M-5 73C44 72 79 94 96 76Q128 89 155 80C129 101 49 84 0 87Z" stroke="none" fill="#c5f0e8" />
        <path d="M157 29Q168 19 180 28C188 2 216 10 213 32Q240 37 221 43L165 41Q145 40 157 29Z" />
      </svg>
      <svg className="atlas-ferry" viewBox="0 0 114 92" strokeLinecap="round" strokeLinejoin="round">
        <g fill="none" stroke="#edffff" strokeWidth="3">
          <path d="M4 76Q16 71 29 76T55 76T81 76T108 76M28 85Q39 81 50 85M74 84H85" />
        </g>
        <g stroke="#634b35" strokeWidth="2.6">
          <path fill="#ec7252" d="M31 63L36 25H45L49 62M58 63L62 22H71L74 62" />
          <path fill="#fff5cf" d="M18 67V48H36V36H73V46H91V69Z" />
          <path
            fill="#82dcea"
            d="M43 47V41H50V47ZM57 47V41H64V47ZM28 59V54H35V59ZM44 59V54H51V59ZM60 59V54H67V59ZM76 59V54H83V59Z"
            strokeWidth="1.6"
          />
          <path fill="#fc8a53" d="M7 63Q46 65 104 58L94 74L20 75Z" />
          <path fill="#ffde6c" d="M23 69H90" />
        </g>
        <path d="M31 18C17 18 30 8 16 9M64 14C45 11 60 2 42 5" fill="none" stroke="ivory" strokeWidth="5" />
      </svg>
      <svg
        className="atlas-birds"
        viewBox="0 0 95 41"
        stroke="#4e989a"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      >
        <path d="M6 25Q15 22 22 34Q29 20 39 22M36 6Q41 3 49 13Q53 3 65 4M67 23Q74 21 79 29Q82 22 91 22" />
      </svg>
      <svg
        className="atlas-trees"
        viewBox="0 0 220 104"
        stroke="#79965a"
        strokeWidth="2.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <g fill="#b6da8d" stroke="none">
          <ellipse cx="50" cy="81" rx="47" ry="10" />
          <ellipse cx="136" cy="69" rx="36" ry="7" />
          <ellipse cx="184" cy="97" rx="30" ry="5" />
        </g>
        {[
          [49, 81, 1],
          [23, 87, 0.62],
          [87, 84, 0.76],
          [132, 69, 0.75],
          [153, 73, 0.46],
          [184, 98, 0.58],
        ].map(([x, y, s]) => (
          <g key={x} transform={'translate(' + x + ' ' + y + ') scale(' + s + ')'}>
            <path
              fill="#abd279"
              d="M-5 -10Q-33 -17 -23 -37Q-29 -54 -17 -58C-13 -87 16 -86 18 -58Q30 -50 23 -35Q31 -12 5 -10Z"
            />
            <path fill="none" d="M0 0V-51M0 -37L11 -49M0 -25L-11 -36" stroke="#8c7443" strokeWidth="4" />
            <path d="M-13 -53Q-11 -65 -5 -64" stroke="#e6f8b2" fill="none" strokeWidth="5" />
          </g>
        ))}
      </svg>
    </div>
  )
}
