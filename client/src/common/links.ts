/** Adresse pour rejoindre : le code est après le # (jamais envoyé à l'hébergeur). */
export function joinUrl(code?: string): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}rejoindre/${code ? `#${code}` : ''}`;
}

const path = () => window.location.pathname.slice(import.meta.env.BASE_URL.length - 1);

export const isJoinPage = () => /^\/(rejoindre|j)(\/|$)/.test(path());
export const isStudio = () => /^\/studio\/?$/.test(path());

/** Code de salle présent dans l'adresse : /rejoindre/#ABCD (ou /j/ABCD). */
export function codeFromUrl(): string | null {
  const m = window.location.hash.match(/^#([A-Za-z]{4})$/) ?? path().match(/^\/j\/([A-Za-z]{4})/);
  return m ? m[1]!.toUpperCase() : null;
}
