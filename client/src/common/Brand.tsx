/** Logo du jeu, édition réveillon : chapeau pointu sur le « W » et ruban doré. */
export function Logo({ className = '' }: { className?: string }) {
  return (
    <div className={`logo-fete ${className}`}>
      <div className="logo">
        <span className="w">Wii
          <svg className="hat" viewBox="0 0 60 76" aria-hidden>
            <path d="M30 12 L54 68 Q30 78 6 68 Z" fill="#e8336d" />
            <path d="M22 31 L38 31 L43 43 L17 43 Z M12 54 L48 54 L52 63 L8 63 Z" fill="#ffd23f" />
            <circle cx="30" cy="11" r="9" fill="#fff" />
          </svg>
        </span>
        <span className="c">Cuite</span>
      </div>
      <div className="edition">édition réveillon</div>
    </div>
  );
}
