import { getAvatar, type AvatarDef } from '@wii-cuite/shared';

/**
 * Vignette provisoire d'avatar (bloc 1). Dessin vectoriel léger reprenant
 * la tête, les couleurs et un accessoire distinctif de chaque personnage.
 * Les personnages 3D définitifs dans le style Wii arrivent au bloc 4.
 */
export function AvatarThumb({ id, size = 64, mood = 'idle', className = '' }: { id: string; size?: number; mood?: 'idle' | 'happy' | 'still'; className?: string }) {
  const av = getAvatar(id);
  if (!av) return null;
  return (
    <svg className={`avatar-thumb mood-${mood} ${className}`} width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={av.nom}>
      <ellipse cx="50" cy="96" rx="24" ry="3.5" fill="rgba(0,0,0,.18)" />
      <g className="av-body">
        <Body av={av} />
      </g>
      <g className="av-head">
        <Head av={av} />
      </g>
    </svg>
  );
}

const stroke = { stroke: '#1d2433', strokeWidth: 2.2, strokeLinejoin: 'round' as const };

function Body({ av }: { av: AvatarDef }) {
  const isAnimal = av.famille === 'animal';
  const wide = av.id === 'hamster-videur' || av.id === 'pigeon-boxeur' ? 6 : 0;
  const slim = av.id === 'grand-timide' ? -5 : 0;
  return (
    <>
      <rect x={34 - wide - slim} y="86" width="10" height="9" rx="4" fill={isAnimal && av.tete !== 'loutre' ? av.peau : '#2d3436'} {...stroke} />
      <rect x={56 + wide + slim} y="86" width="10" height="9" rx="4" fill={isAnimal && av.tete !== 'loutre' ? av.peau : '#2d3436'} {...stroke} />
      <path d={`M${30 - wide - slim} 90 Q${28 - wide - slim} 66 ${38 - slim} 60 L${62 + slim} 60 Q${72 + wide + slim} 66 ${70 + wide + slim} 90 Z`} fill={av.tenue} {...stroke} />
      {/* bras */}
      <circle cx={26 - wide - slim} cy="78" r={av.id === 'pigeon-boxeur' ? 8 : 5} fill={av.id === 'pigeon-boxeur' ? av.accent : av.tete === 'crabe' ? av.peau : av.famille === 'animal' ? av.peau : '#f2c9a0'} {...stroke} />
      <circle cx={74 + wide + slim} cy="78" r={av.id === 'pigeon-boxeur' ? 8 : 5} fill={av.id === 'pigeon-boxeur' ? av.accent : av.tete === 'crabe' ? av.peau : av.famille === 'animal' ? av.peau : '#f2c9a0'} {...stroke} />
      {['petit-patron', 'cadre-demissionnaire', 'crabe-commercial', 'mouton-pdg', 'pigeon-costard'].includes(av.id) && (
        <path d={`M47 61 L53 61 L51 66 L54 ${av.id === 'cadre-demissionnaire' ? 80 : 76} L50 ${av.id === 'cadre-demissionnaire' ? 84 : 80} L46 76 L49 66 Z`} fill={av.accent} {...stroke} strokeWidth={1.4} transform={av.id === 'cadre-demissionnaire' ? 'rotate(14 50 70)' : undefined} />
      )}
      {['magicien-sans-talent', 'canard-notaire', 'manchot-danseur', 'chien-maitre-hotel'].includes(av.id) && (
        <path d="M42 60 L50 64 L58 60 L58 68 L50 64 L42 68 Z" fill={av.accent} {...stroke} strokeWidth={1.4} transform={av.id === 'magicien-sans-talent' ? 'rotate(-12 50 64)' : undefined} />
      )}
      {av.id === 'vacancier-perdu' && [[40, 70], [58, 76], [48, 82], [62, 66]].map(([x, y]) => <circle key={`${x}`} cx={x} cy={y} r="3" fill={av.accent} />)}
      {av.id === 'capybara-stagiaire' && <rect x="54" y="66" width="9" height="7" rx="1" fill="#fff" {...stroke} strokeWidth={1.2} transform="rotate(-18 58 70)" />}
      {av.id === 'poulet-vigile' && <rect x="36" y="70" width="28" height="5" fill="#f1f2f6" opacity=".9" />}
      {av.id === 'canard-maitre-nageur' && <circle cx="50" cy="70" r="3" fill="#dfe4ea" {...stroke} strokeWidth={1.2} />}
      {av.id === 'grenouille-culturiste' && <><ellipse cx="42" cy="72" rx="6" ry="4" fill="#4cd137" {...stroke} strokeWidth={1.2} /><ellipse cx="58" cy="72" rx="6" ry="4" fill="#4cd137" {...stroke} strokeWidth={1.2} /></>}
      {av.id === 'loutre-championne' && <path d="M40 62 L40 90 M60 62 L60 90" stroke="#fff" strokeWidth="3" />}
    </>
  );
}

function Eyes({ y = 40, dx = 9, r = 6, pupil = 2.8, look = 0, lid = false }: { y?: number; dx?: number; r?: number; pupil?: number; look?: number; lid?: boolean }) {
  return (
    <g className="av-eyes">
      {[-dx, dx].map((d) => (
        <g key={d}>
          <ellipse cx={50 + d} cy={y} rx={r * 0.85} ry={r} fill="#fff" {...stroke} strokeWidth={1.6} />
          <circle cx={50 + d + look} cy={y + 0.5} r={pupil} fill="#1d2433" />
          {lid && <path d={`M${50 + d - r} ${y - 1} Q${50 + d} ${y - r - 2} ${50 + d + r} ${y - 1} Z`} fill="#e0b28f" />}
        </g>
      ))}
    </g>
  );
}

function Head({ av }: { av: AvatarDef }) {
  const P = av.peau;
  switch (av.tete) {
    case 'humain':
      return <HumanHead av={av} />;
    case 'pigeon':
      return (<>
        <ellipse cx="50" cy="38" rx="21" ry="23" fill={P} {...stroke} />
        <path d="M34 50 Q50 60 66 50 L66 58 Q50 64 34 58 Z" fill="#7bd389" opacity=".8" />
        <circle cx="38" cy="34" r="5" fill="#ff9f43" {...stroke} strokeWidth={1.5} /><circle cx="38" cy="34" r="2" fill="#1d2433" />
        <circle cx="60" cy="34" r="5" fill="#ff9f43" {...stroke} strokeWidth={1.5} /><circle cx="62" cy="34" r="2" fill="#1d2433" />
        <path d="M46 42 L54 42 L50 52 Z" fill="#3d3d3d" {...stroke} strokeWidth={1.4} />
      </>);
    case 'grenouille':
      return (<>
        <ellipse cx="50" cy="42" rx="27" ry="19" fill={P} {...stroke} />
        <circle cx="36" cy="25" r="9" fill={P} {...stroke} /><circle cx="64" cy="25" r="9" fill={P} {...stroke} />
        <circle cx="36" cy="25" r="5.5" fill="#fff" /><circle cx="64" cy="25" r="5.5" fill="#fff" />
        <circle cx="37" cy="26" r="2.6" fill="#1d2433" /><circle cx="63" cy="26" r="2.6" fill="#1d2433" />
        <path d="M32 46 Q50 60 68 46" fill="none" {...stroke} strokeWidth={2.6} strokeLinecap="round" />
        <circle cx="34" cy="42" r="3" fill="#ff7675" opacity=".5" /><circle cx="66" cy="42" r="3" fill="#ff7675" opacity=".5" />
      </>);
    case 'raton':
      return (<>
        <path d="M30 22 L34 10 L42 20 Z M70 22 L66 10 L58 20 Z" fill={P} {...stroke} />
        <ellipse cx="50" cy="38" rx="23" ry="21" fill={P} {...stroke} />
        <path d="M28 36 Q50 26 72 36 Q66 46 50 42 Q34 46 28 36 Z" fill="#2f3640" />
        <Eyes y={37} dx={10} r={5} pupil={2.4} />
        <ellipse cx="50" cy="50" rx="10" ry="7" fill="#f1f2f6" {...stroke} strokeWidth={1.4} />
        <circle cx="50" cy="47" r="2.8" fill="#1d2433" />
        {av.id === 'raton-comptable' && <><circle cx="40" cy="37" r="4" fill="none" stroke="#dcdde1" strokeWidth="1.6" /><circle cx="60" cy="37" r="4" fill="none" stroke="#dcdde1" strokeWidth="1.6" /></>}
        {av.id === 'raton-faux-millionnaire' && <path d="M36 60 Q50 66 64 60" fill="none" stroke="#f1c40f" strokeWidth="3" strokeDasharray="2 2" />}
      </>);
    case 'capybara':
      return (<>
        <circle cx="34" cy="20" r="4.5" fill={P} {...stroke} /><circle cx="66" cy="20" r="4.5" fill={P} {...stroke} />
        <rect x="27" y="18" width="46" height="40" rx="18" fill={P} {...stroke} />
        <path d="M37 35 h8 M55 35 h8" stroke="#1d2433" strokeWidth="2.6" strokeLinecap="round" />
        <rect x="38" y="42" width="24" height="14" rx="7" fill="#8a5a33" {...stroke} strokeWidth={1.5} />
        <circle cx="45" cy="47" r="1.6" fill="#1d2433" /><circle cx="55" cy="47" r="1.6" fill="#1d2433" />
      </>);
    case 'canard':
      return (<>
        <circle cx="50" cy="36" r="21" fill={P} {...stroke} />
        <Eyes y={31} dx={8} r={5} pupil={2.4} />
        <path d="M34 44 Q50 38 66 44 Q64 54 50 53 Q36 54 34 44 Z" fill="#ff9f1a" {...stroke} />
        {av.id === 'canard-maitre-nageur' && <rect x="33" y="17" width="34" height="7" rx="3.5" fill="#00a8ff" {...stroke} strokeWidth={1.4} />}
      </>);
    case 'mouton':
      return (<>
        {[[30, 26], [40, 18], [52, 16], [64, 20], [72, 30], [28, 40], [72, 42]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="9" fill={P} {...stroke} strokeWidth={1.6} />)}
        <ellipse cx="50" cy="42" rx="15" ry="18" fill="#3b3b3b" {...stroke} />
        <path d="M34 34 L24 30 M66 34 L76 30" stroke="#3b3b3b" strokeWidth="6" strokeLinecap="round" />
        <Eyes y={38} dx={6} r={4} pupil={2} />
        <path d="M45 52 h10" stroke="#f5f1e6" strokeWidth="2" strokeLinecap="round" />
      </>);
    case 'chat':
      return (<>
        <path d="M29 30 L30 10 L44 22 Z M71 30 L70 10 L56 22 Z" fill={P} {...stroke} />
        <circle cx="50" cy="38" r="22" fill={P} {...stroke} />
        <g className="av-eyes">
          <ellipse cx="41" cy="36" rx="5" ry="3.4" fill="#f9ff8a" {...stroke} strokeWidth={1.4} /><ellipse cx="59" cy="36" rx="5" ry="3.4" fill="#f9ff8a" {...stroke} strokeWidth={1.4} />
          <rect x="42" y="33.5" width="2" height="5" fill="#1d2433" /><rect x="60" y="33.5" width="2" height="5" fill="#1d2433" />
        </g>
        <path d="M47 44 L53 44 L50 47 Z" fill="#ff7675" />
        <path d="M30 46 L42 47 M30 50 L42 49 M70 46 L58 47 M70 50 L58 49" stroke="#1d2433" strokeWidth="1.2" />
        <path d="M45 51 Q50 49 55 51" fill="none" stroke="#1d2433" strokeWidth="1.6" />
      </>);
    case 'hamster':
      return (<>
        <circle cx="32" cy="22" r="6" fill={P} {...stroke} /><circle cx="68" cy="22" r="6" fill={P} {...stroke} />
        <ellipse cx="50" cy="40" rx="26" ry="22" fill={P} {...stroke} />
        <ellipse cx="32" cy="48" rx="9" ry="7" fill="#fbe3c1" /><ellipse cx="68" cy="48" rx="9" ry="7" fill="#fbe3c1" />
        <Eyes y={36} dx={9} r={4} pupil={2.6} />
        <path d="M40 31 L46 33 M60 31 L54 33" stroke="#1d2433" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="50" cy="45" r="2.4" fill="#e17055" />
      </>);
    case 'chien':
      return (<>
        <circle cx="50" cy="37" r="21" fill={P} {...stroke} />
        <path d="M30 26 Q20 40 26 56 Q34 52 34 34 Z M70 26 Q80 40 74 56 Q66 52 66 34 Z" fill="#8b5a2b" {...stroke} />
        <Eyes y={34} dx={8} r={4.5} pupil={2.4} />
        <ellipse cx="50" cy="47" rx="10" ry="7" fill="#f3d9b1" {...stroke} strokeWidth={1.4} />
        <ellipse cx="50" cy="44" rx="4" ry="3" fill="#1d2433" />
      </>);
    case 'tortue':
      return (<>
        <ellipse cx="50" cy="38" rx="19" ry="22" fill={P} {...stroke} />
        <circle cx="44" cy="30" r="3" fill="#4a7a3a" opacity=".5" /><circle cx="58" cy="44" r="3" fill="#4a7a3a" opacity=".5" />
        <Eyes y={34} dx={8} r={5} pupil={2.2} lid />
        <path d="M42 48 Q50 52 58 48" fill="none" {...stroke} strokeWidth={1.8} />
        <path d="M36 58 L64 58 L70 64 L60 62" fill={av.accent} {...stroke} strokeWidth={1.4} />
      </>);
    case 'crabe':
      return (<>
        <path d="M40 30 L38 14 M60 30 L62 14" {...stroke} strokeWidth={3} />
        <circle cx="38" cy="13" r="5" fill="#fff" {...stroke} strokeWidth={1.4} /><circle cx="62" cy="13" r="5" fill="#fff" {...stroke} strokeWidth={1.4} />
        <circle cx="39" cy="13" r="2.3" fill="#1d2433" /><circle cx="61" cy="13" r="2.3" fill="#1d2433" />
        <ellipse cx="50" cy="42" rx="25" ry="17" fill={P} {...stroke} />
        <path d="M40 46 Q50 54 60 46" fill="none" {...stroke} strokeWidth={2} />
        <path d="M14 60 Q10 46 22 44 L20 52 L26 50 Q28 60 14 60 Z M86 60 Q90 46 78 44 L80 52 L74 50 Q72 60 86 60 Z" fill={P} {...stroke} strokeWidth={1.6} />
      </>);
    case 'requin':
      return (<>
        <path d="M46 18 L54 2 L60 20 Z" fill={P} {...stroke} />
        <ellipse cx="50" cy="38" rx="23" ry="21" fill={P} {...stroke} />
        <ellipse cx="50" cy="48" rx="16" ry="9" fill="#e8f1f8" />
        <Eyes y={32} dx={10} r={4} pupil={2.2} look={-1} />
        <path d="M40 48 L60 48 L56 52 L52 48 L48 52 L44 48 Z" fill="#fff" {...stroke} strokeWidth={1.2} />
        <circle cx="34" cy="42" r="3.5" fill="#ff9ff3" opacity=".6" /><circle cx="66" cy="42" r="3.5" fill="#ff9ff3" opacity=".6" />
      </>);
    case 'poulet':
      return (<>
        <path d="M42 18 Q44 6 50 14 Q54 4 58 16 Q64 10 62 22 Z" fill="#e74c3c" {...stroke} strokeWidth={1.6} />
        <circle cx="50" cy="37" r="19" fill={P} {...stroke} />
        <g className="av-eyes"><circle cx="43" cy="33" r="2.6" fill="#1d2433" /><circle cx="57" cy="33" r="2.6" fill="#1d2433" /></g>
        <path d="M38 27 L47 30 M62 27 L53 30" stroke="#1d2433" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M44 40 L56 40 L50 48 Z" fill="#f9ca24" {...stroke} strokeWidth={1.5} />
        <path d="M48 48 Q50 56 52 48" fill="#e74c3c" />
        <rect x="36" y="16" width="28" height="6" rx="2" fill="#2d3436" opacity=".9" />
      </>);
    case 'manchot':
      return (<>
        <circle cx="50" cy="38" r="21" fill={P} {...stroke} />
        <path d="M36 40 Q36 24 50 32 Q64 24 64 40 Q64 56 50 56 Q36 56 36 40 Z" fill="#fff" />
        <Eyes y={38} dx={7} r={3.6} pupil={2} />
        <path d="M45 45 L55 45 L50 51 Z" fill="#ff9f43" {...stroke} strokeWidth={1.4} />
      </>);
    case 'loutre':
      return (<>
        <circle cx="32" cy="24" r="5" fill={P} {...stroke} /><circle cx="68" cy="24" r="5" fill={P} {...stroke} />
        <ellipse cx="50" cy="38" rx="22" ry="20" fill={P} {...stroke} />
        <ellipse cx="50" cy="47" rx="13" ry="9" fill="#e3c4a8" />
        <Eyes y={34} dx={8} r={4} pupil={2.4} />
        <ellipse cx="50" cy="43" rx="4" ry="3" fill="#1d2433" />
        <path d="M44 50 Q50 54 56 50" fill="none" stroke="#1d2433" strokeWidth="1.6" />
        <path d="M30 22 L70 22" stroke="#fff" strokeWidth="4" />
      </>);
  }
}

function HumanHead({ av }: { av: AvatarDef }) {
  const P = av.peau;
  const big = av.id === 'petit-patron' ? 3 : 0;
  const parts: React.ReactNode[] = [];
  // coiffures
  const hair = av.id === 'cadre-demissionnaire' ? '#2d2d2d' : av.id === 'tonton-claquettes' ? '#6b4f3a' : av.id === 'diva-camping' ? '#ffb142' : av.id === 'prof-sure-elle' ? '#5d4037' : av.id === 'star-meconnue' ? '#2f1b10' : '#4a3426';
  if (av.id === 'diva-camping') parts.push(<ellipse key="hair" cx="50" cy="32" rx="30" ry="26" fill={hair} {...stroke} />);
  if (av.id === 'prof-sure-elle') parts.push(<ellipse key="bun" cx="50" cy="6" rx="9" ry="9" fill={hair} {...stroke} />);
  parts.push(<circle key="face" cx="50" cy="38" r={21 + big} fill={P} {...stroke} />);
  if (!['magicien-sans-talent', 'tonton-claquettes', 'diva-camping'].includes(av.id)) {
    parts.push(<path key="h" d={`M${29 - big} 34 Q${32} ${12 - big} 50 ${15 - big} Q${68} ${12 - big} ${71 + big} 34 Q60 24 50 26 Q38 22 ${29 - big} 34 Z`} fill={hair} {...stroke} strokeWidth={1.6} />);
  }
  const lid = av.id === 'cadre-demissionnaire';
  parts.push(<Eyes key="eyes" y={38} dx={8} r={av.id === 'magicien-sans-talent' ? 6 : 4.6} pupil={2.4} look={av.id === 'vacancier-perdu' ? 2 : av.id === 'grand-timide' ? -1.5 : 0} lid={lid} />);
  // sourcils
  if (av.id === 'petit-patron' || av.id === 'prof-sure-elle') parts.push(<path key="brows" d="M36 29 L47 32 M64 29 L53 32" stroke="#2d2d2d" strokeWidth="3.4" strokeLinecap="round" />);
  // bouche
  const mouth: Record<string, string> = {
    'grand-timide': 'M44 50 Q50 47 56 50',
    'magicien-sans-talent': '',
    'cadre-demissionnaire': 'M40 48 Q50 56 60 48',
    'sportif-dimanche': 'M40 48 Q50 57 60 48',
  };
  if (av.id === 'magicien-sans-talent') parts.push(<ellipse key="m" cx="50" cy="51" rx="3.5" ry="4.5" fill="#6d1b1b" {...stroke} strokeWidth={1.4} />);
  else parts.push(<path key="m" d={mouth[av.id] ?? 'M43 49 Q50 54 57 49'} fill="none" stroke="#1d2433" strokeWidth="2.2" strokeLinecap="round" />);
  // accessoires
  switch (av.id) {
    case 'sportif-dimanche': parts.push(<rect key="a" x="26" y="22" width="48" height="8" rx="3" fill={av.accent} {...stroke} strokeWidth={1.6} transform="rotate(-6 50 26)" />); break;
    case 'diva-camping': parts.push(<g key="a"><circle cx="41" cy="38" r="7" fill="#1d2433" opacity=".85" /><circle cx="59" cy="38" r="7" fill="#1d2433" opacity=".85" /><path d="M48 38 h4" stroke="#1d2433" strokeWidth="2" /></g>); break;
    case 'tonton-claquettes': parts.push(<g key="a"><path d="M24 26 Q50 2 76 26 Z" fill="#f4e2b8" {...stroke} /><path d="M38 46 Q44 42 50 45 Q56 42 62 46 Q56 52 50 48 Q44 52 38 46 Z" fill="#6b4f3a" {...stroke} strokeWidth={1.4} /></g>); break;
    case 'star-meconnue': parts.push(<g key="a" fill={av.accent} {...stroke} strokeWidth={1.2}><path d="M41 31 L43 36 L48 36 L44 39 L46 44 L41 41 L36 44 L38 39 L34 36 L39 36 Z" /><path d="M59 31 L61 36 L66 36 L62 39 L64 44 L59 41 L54 44 L56 39 L52 36 L57 36 Z" /></g>); break;
    case 'magicien-sans-talent': parts.push(<g key="a" transform="rotate(10 50 14)"><rect x="34" y="-8" width="32" height="28" rx="2" fill="#1b1b2f" {...stroke} /><rect x="26" y="17" width="48" height="6" rx="3" fill="#1b1b2f" {...stroke} /><rect x="34" y="12" width="32" height="4" fill={av.accent} /></g>); break;
    case 'vacancier-perdu': parts.push(<path key="a" d="M64 16 Q70 10 72 18" fill="none" stroke="#1d2433" strokeWidth="2" />); break;
    case 'prof-sure-elle': parts.push(<g key="a"><rect x="36" y="35" width="10" height="7" rx="2" fill="none" stroke="#2d3436" strokeWidth="1.8" /><rect x="54" y="35" width="10" height="7" rx="2" fill="none" stroke="#2d3436" strokeWidth="1.8" /></g>); break;
  }
  return <>{parts}</>;
}
