import { describe, expect, it } from 'vitest';
import { suggestStreet } from '../address';

describe('suggestStreet', () => {
  it('schreibt abgekuerzte Strassen aus', () => {
    expect(suggestStreet('Hauptstr. 5', 'DE')).toBe('Hauptstraße 5');
    expect(suggestStreet('Bahnhofstr 12a', 'DE')).toBe('Bahnhofstraße 12a');
    expect(suggestStreet('Berliner Str. 7', 'DE')).toBe('Berliner Straße 7');
    expect(suggestStreet('Berliner str.7', 'AT')).toBe('Berliner Straße 7');
  });
  it('trennt die Hausnummer ab', () => {
    expect(suggestStreet('Lindenweg4', 'DE')).toBe('Lindenweg 4');
  });
  it('Schweiz ohne ß', () => {
    expect(suggestStreet('Bahnhofstr. 3', 'CH')).toBe('Bahnhofstrasse 3');
  });
  it('laesst richtige und auslaendische Adressen in Ruhe', () => {
    expect(suggestStreet('Hauptstraße 5', 'DE')).toBeNull();
    expect(suggestStreet('Strandweg 2', 'DE')).toBeNull();
    expect(suggestStreet('Strausberger Platz 1', 'DE')).toBeNull();
    expect(suggestStreet('12 Main Str.', 'US')).toBeNull();
    expect(suggestStreet('Kastr. 9', 'FR')).toBeNull();
  });
});
