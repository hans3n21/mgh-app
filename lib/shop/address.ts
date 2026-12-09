// Lieferadresse: abgekuerzte Strassennamen ausschreiben ("Hauptstr. 5" ->
// "Hauptstrasse 5" mit ß), damit das Label sauber ist. Nur ein Vorschlag;
// gespeichert wird erst, wenn jemand ihn bestaetigt.

/** Laender, in denen "Str." fuer Strasse steht; die Schweiz schreibt ohne ß. */
const STREET_WORD: Record<string, string> = { DE: 'straße', AT: 'straße', CH: 'strasse', LI: 'strasse' };

export function suggestStreet(street: string, country: string): string | null {
  const word = STREET_WORD[(country || 'DE').toUpperCase()];
  if (!word || !street) return null;
  let s = street.trim().replace(/\s+/g, ' ');
  // "Bahnhofstr." / "Bahnhofstr" am Wortende
  s = s.replace(/([a-zäöüéè])str\.?(?=\s|\d|,|$)/g, `$1${word}`);
  // "Berliner Str." / "Berliner str" als eigenes Wort
  s = s.replace(/(^|\s)[Ss]tr\.?(?=\s|\d|,|$)/g, (_m, pre: string) => `${pre}${word[0].toUpperCase()}${word.slice(1)}`);
  // Hausnummer klebt am Namen: "Hauptstraße5" -> "Hauptstraße 5"
  s = s.replace(/([A-Za-zÄÖÜäöüßéè]{3,})(\d+\s?[a-zA-Z]?)$/, '$1 $2');
  return s !== street ? s : null;
}
