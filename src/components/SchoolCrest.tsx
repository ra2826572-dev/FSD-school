interface SchoolCrestProps {
  variant?: 'light' | 'navy';
  className?: string;
}

export function SchoolCrest({ variant = 'navy', className = 'w-16 h-16' }: SchoolCrestProps) {
  const isLight = variant === 'light';
  const shieldFill = isLight ? '#0A3E99' : '#FFFFFF';
  const shieldStroke = isLight ? '#FFFFFF' : '#083463';
  const innerAccent = isLight ? '#FFFFFF' : '#083463';
  const laurelColor = isLight ? '#E0EEFF' : '#1D599F';
  const ribbonFill = isLight ? '#FFFFFF' : '#0A3E99';
  const ribbonText = isLight ? '#083463' : '#FFFFFF';
  const goldAccent = '#F59E0B';

  return (
    <svg
      viewBox="0 0 120 120"
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Left & Right Laurel Wreaths */}
      <path
        d="M24 78C15 66 14 48 21 34C24 44 25 56 29 70"
        stroke={laurelColor}
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M96 78C105 66 106 48 99 34C96 44 95 56 91 70"
        stroke={laurelColor}
        strokeWidth="3"
        strokeLinecap="round"
      />
      {/* Laurel Leaf Accents */}
      <circle cx="17" cy="54" r="3" fill={isLight ? '#93C5FD' : goldAccent} />
      <circle cx="19" cy="43" r="2.8" fill={isLight ? '#93C5FD' : goldAccent} />
      <circle cx="103" cy="54" r="3" fill={laurelColor} />
      <circle cx="101" cy="43" r="2.8" fill={laurelColor} />

      {/* Outer Shield */}
      <path
        d="M60 12L91 22V56C91 76.5 77.5 91.5 60 98C42.5 91.5 29 76.5 29 56V22L60 12Z"
        fill={shieldFill}
        stroke={shieldStroke}
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      {/* Inner Shield Trim */}
      <path
        d="M60 18L85 26V55.5C85 72.5 74 85 60 91C46 85 35 72.5 35 55.5V26L60 18Z"
        stroke={isLight ? '#38BDF8' : '#1D599F'}
        strokeWidth="2"
        strokeLinejoin="round"
      />

      {/* Graduation Cap */}
      <path d="M60 28L77 35.5L60 43L43 35.5L60 28Z" fill={innerAccent} />
      <path
        d="M50 39.5V46C50 48.5 54.5 50.5 60 50.5C65.5 50.5 70 48.5 70 46V39.5"
        stroke={innerAccent}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path d="M74 37V46" stroke={innerAccent} strokeWidth="2" strokeLinecap="round" />

      {/* Open Book */}
      <path
        d="M42 56C48 53.5 55 54 60 58C65 54 72 53.5 78 56V75C72 72.5 65 73 60 77C55 73 48 72.5 42 75V56Z"
        fill={isLight ? '#FFFFFF' : '#EBF4FF'}
        stroke={innerAccent}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path d="M60 58V77" stroke={innerAccent} strokeWidth="2" />

      {/* Bottom Ribbon: Knowledge is Power */}
      <path
        d="M22 88C38 97 82 97 98 88L93 102C78 109 42 109 27 102L22 88Z"
        fill={ribbonFill}
        stroke={shieldStroke}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <text
        x="60"
        y="100"
        textAnchor="middle"
        fill={ribbonText}
        fontSize="7.4"
        fontWeight="700"
        fontFamily="Plus Jakarta Sans, sans-serif"
      >
        Knowledge is Power
      </text>
    </svg>
  );
}
