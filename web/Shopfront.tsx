/** Two-ink storefront illustration for the shop sign-in sheet. */
const repeat = (n: number) => Array.from({ length: n }, (_, i) => i);
export function Shopfront() {
  return (
    <svg
      className="shopfront"
      viewBox="0 0 640 520"
      aria-hidden="true"
      fill="#f3ebd8"
      stroke="#1b3741"
      strokeWidth="2"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <defs>
        <pattern id="screen" width="5" height="5" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r=".95" stroke="none" fill="#203c45" />
        </pattern>
        <pattern
          id="tiles"
          width="24"
          height="13"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M0 0H24M0 6.5H24M12 0V6.5M0 6.5V13"
            strokeWidth="1"
            stroke="#a29c85"
            fill="none"
          />
        </pattern>
        <g id="box">
          <path d="M0 3L44 0L56 8V41L13 44 0 36Z" fill="#d9b17a" />
          <path d="M13 44V11L56 8V41Z" fill="#f3d09a" />
          <path
            d="M0 3L13 11M20 2L33 10V24L40 23V9L28 1"
            fill="#fcf0d7"
            strokeWidth="1.3"
          />
          <path d="M17 33l12-1m-12 5 7-.5" strokeWidth="1.5" />
        </g>
        <g id="tyre">
          <circle r="26" fill="#142f39" />
          <circle r="17" fill="#f3ebd8" />
          <circle r="10" fill="#879995" />
          <circle r="3" fill="#142f39" />
        </g>
        <g id="jar">
          <path d="M1 0h9v4l3 4v14H-2V8l3-4z" fill="#ead5a9" />
          <path d="M-1 10h13v6H-1z" fill="#db592b" strokeWidth="1" />
        </g>
      </defs>
      <circle cx="465" cy="154" r="118" fill="#ef683a" stroke="none" />
      <path
        d="M1 419V240H32V155H69V120H134V209H245V420M484 405V197H537V169H590V219H640V403"
        fill="#d6ddce"
        stroke="none"
      />
      <path
        d="M0 277H49V200H83V292H124M506 245H555V215H610V265H640M60 155V96H82M514 197V135H491M511 157h18"
        stroke="#81938d"
        fill="none"
        strokeWidth="1.4"
      />
      <path
        d="M-4 14Q215 133 392 38M-2 23Q181 111 368 45M321 6Q457 135 646 91M298 5Q504 153 646 98"
        fill="none"
        strokeWidth="1.5"
      />
      <path
        d="M133 39l7 6 8-2-7 5zm38 5 6 7 11 1-13 3zM516 40l13 6 13-7-12 11z"
        fill="#16343d"
      />
      <path
        d="M4 424H634M20 445H616l-18 9H13M431 481H598M168 484H50M126 494H92"
        fill="none"
      />
      <path
        d="M79 424L157 404H580L612 425 573 438 94 435Z"
        fill="url(#screen)"
        stroke="none"
      />
      <path d="M109 423V129L145 98H505L534 132V423Z" fill="#78928c" />
      <path d="M109 423V129L145 98H505V423Z" fill="url(#screen)" />
      <path d="M135 115H514V420H135Z" fill="#fcf0d8" />
      <path d="M135 115H514V420H135Z" fill="url(#tiles)" strokeWidth="3" />
      <path d="M125 117H521V138H125Z" fill="#183841" />
      <path d="M129 111H518V118H129Z" />
      <path d="M177 113V83H193V113M470 113V83H454V113" fill="#173541" />
      <rect x="151" y="58" width="346" height="90" rx="3" fill="#163540" />
      <rect
        x="159"
        y="66"
        width="330"
        height="74"
        rx="1"
        fill="none"
        stroke="#f4e5c4"
        strokeWidth="1.5"
      />
      <path
        d="M177 85H189L201 110 214 85H227L207 123H195Z M194 85H208L201 98Z"
        stroke="none"
        fill="#ff703b"
      />
      <text
        x="243"
        y="122"
        fill="#fdf2d9"
        fontFamily="Arial,sans-serif"
        direction="ltr"
        fontSize="56"
        fontStyle="italic"
        fontWeight="950"
        stroke="none"
        letterSpacing="2"
      >
        VEYRA
      </text>
      <path d="M453 119l11-29m-3 29 11-29" stroke="#f4e5c4" strokeWidth="3" />
      <path d="M151 167H497V418H151Z" fill="#173541" />
      <path d="M167 205H359V380H167Z M377 205H483V414H377Z" fill="#8aa59f" />
      <path
        d="M167 205H359V380H167Z M377 205H483V414H377Z"
        fill="url(#screen)"
        opacity=".55"
      />
      <path
        d="M167 204H359V254L167 289ZM377 205H483V229L377 249Z"
        fill="#35525a"
        stroke="none"
      />
      <path d="M175 304H353V310H175ZM175 347H353V352H175Z" fill="#eed8ac" />
      {repeat(4).map((i) => (
        <use key={i} href="#jar" x={181 + i * 18} y="281" />
      ))}
      {repeat(6).map((i) => (
        <rect
          key={i}
          x={179 + i * 12}
          y={318 + (i % 3) * 3}
          width="12"
          height={28 - (i % 3) * 3}
          fill={i % 3 === 0 ? "#c65129" : "#f5e1b6"}
        />
      ))}
      <use href="#box" x="289" y="302" />
      <use href="#box" x="286" y="259" />
      <path
        d="M178 276L221 229M185 284L211 256M271 361L337 289M391 357L461 285M404 360L425 339"
        stroke="#fcf0d8"
        opacity=".65"
        strokeWidth="3"
      />
      <path d="M259 204H265V380H259Z M377 360H483V414H377Z" fill="#1d4049" />
      <path d="M373 419H489V426H373Z M366 426H495V433H366Z" />
      <path d="M390 307V334" strokeWidth="5" />
      <path d="M401 281L430 250 457 281" fill="none" />
      <g transform="rotate(6 430 280)">
        <rect x="400" y="275" width="60" height="28" fill="#ed6333" />
        <path d="M410 283H449M415 293H443" stroke="#f9e6c6" strokeWidth="4" />
      </g>
      <path d="M129 153H519L548 213V243H106V211Z" fill="#173541" opacity=".4" />
      {repeat(13).map((i) => (
        <g key={i} fill={i % 2 ? "#f8eaca" : "#e95128"}>
          <path
            d={`M${129 + i * 30} 155h30L${103 + (i + 1) * 34} 205H${103 + i * 34}Z`}
          />
          <path d={`M${103 + i * 34} 205h34v12q-17 23-34 0Z`} />
        </g>
      ))}
      <path d="M125 150H523V158H125Z" fill="#f5d399" />
      <use href="#box" x="474" y="388" />
      <use href="#box" x="530" y="385" />
      <use href="#box" x="498" y="345" />
      <path
        fill="#28505a"
        d="M556 339Q533 305 551 288Q573 311 556 339M558 341Q590 301 582 276Q550 301 558 341M558 342Q607 340 603 306Q571 310 558 342"
      />
      <path fill="#e85729" d="M538 338H582L575 383H545Z" />
      <path d="M536 337H584V347H536Z" />
      <g transform="translate(2 8)">
        <ellipse
          cx="198"
          cy="441"
          rx="151"
          ry="7"
          stroke="none"
          fill="#173541"
          opacity=".22"
        />
        <use href="#tyre" x="126" y="418" />
        <use href="#tyre" x="275" y="418" />
        <path d="M247 368l29 50" strokeWidth="8" />
        <path
          d="M247 409Q269 368 307 406L305 413Q282 398 249 418Z"
          fill="#ee602e"
        />
        <path
          d="M85 401L102 362H176Q206 365 204 400H235Q252 385 236 351L221 327H247Q277 369 252 411H199L176 395Q141 370 95 414Z"
          fill="#ed5d2b"
        />
        <path
          d="M229 328L217 304H202M217 305h34l-2 24"
          fill="none"
          strokeWidth="5"
        />
        <path d="M241 303Q263 298 263 309V320H243Z" fill="#ffe5ae" />
        <path d="M109 366l4-13q36-5 72 2l-5 12Z" fill="#19333c" />
        <path
          d="M124 375h46m-50 6h38M232 344l11 22"
          fill="none"
          stroke="#fcdfb4"
          strokeWidth="4"
        />
        <path d="M62 352h50v6H62z" fill="#1a3540" />
        <use href="#box" x="57" y="308" />
      </g>
    </svg>
  );
}
