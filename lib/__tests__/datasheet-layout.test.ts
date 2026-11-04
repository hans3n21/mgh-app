import { describe, expect, it } from 'vitest';
import {
	buildDatasheetView,
	getDatasheetEditRows,
	getDatasheetFooterEditRows,
	getUnplacedDatasheetFields,
	hasDatasheetLayout,
} from '../datasheet-layout';
import { getCategoriesForOrderType, getFieldsForCategory } from '../order-presets';

// Beispiel aus der Word-Vorlage des Chefs (Kundendaten erfunden)
const TEMPLATE_GUITAR: Record<string, string> = {
	body_material: 'Esche 2-teilig',
	body_thickness: '42 mm',
	body_shape: 'Crusader',
	string_count: '8',
	neck_construction: 'Bolt-On – Long Tenon',
	pickups_routes: '2x Humbucker slanted',
	pickup_mount_direct: 'Ja',
	pickup_mount_frame: 'Nein',
	body_electronics_layout: '1x Vol, 1x Toggle',
	elektronikparts: 'CTS Poti',
	bridge_type: 'Hardtail 8-String slanted',
	body_shaping: 'Belly Cut',
	body_extras: 'Curved Top, High Heel Contour',
	body_binding: 'Nein',
	finish_type: 'Polyurethan – High Gloss',
	finish_body: 'High Gloss',
	body_surface_treatment: 'High Gloss',
	finish_neck: 'Oil/Wax',
	headstock_finish: 'Matching Headstock',
	neck_wood: 'Hard Rock Maple 3-teilig + Mahagoni-Streifen',
	headstock_type: 'MGH Crusader 8-String 4L/4R',
	fretboard_material: 'Ahorn',
	frets: '24 Medium Jumbo',
	fretboard_scale: 'Multiscale 660–711 mm',
	fretboard_radius: '12"',
	nut: 'Carbon + Zero Fret',
	side_dots: 'PVC schwarz',
	inlays: 'Offset Dots PVC schwarz',
	trussrod: 'Doppel Dual',
	neck_carbon_rods: 'Ja',
	spokewheel: 'Nein',
	neck_shape: 'Flat D',
	hardware_color: 'schwarz',
	pickups: '1x MGH-88N, 1x MGH-88B',
	tuners: '4L/4R Gotoh',
	locking_tuners: 'Nein',
	strap_pins: 'Gotoh',
	hardware_extras: 'Hipshot Multiscale Bridge 8-String – String Through Body',
	strings: '010–070',
	tuning: 'Standard',
	notes: 'Kunde holt selbst ab',
};

function rowsOf(view: ReturnType<typeof buildDatasheetView>, category: string) {
	const block = view.blocks.find((b) => b.category === category);
	return Object.fromEntries((block?.rows || []).map((r) => [r.label, r.value]));
}

describe('Datenblatt-Aufbau nach Word-Vorlage', () => {
	it('gilt fuer Gitarre, Body und Hals, nicht fuer die anderen Typen', () => {
		for (const type of ['GUITAR', 'BODY', 'NECK']) expect(hasDatasheetLayout(type)).toBe(true);
		for (const type of ['REPAIR', 'PICKGUARD', 'PICKUPS', 'ENGRAVING', 'FINISH_ONLY']) {
			expect(hasDatasheetLayout(type)).toBe(false);
		}
	});

	it('jedes Feld hat eine feste Zeile -- nichts faellt weg', () => {
		for (const type of ['GUITAR', 'BODY', 'NECK']) {
			expect(getUnplacedDatasheetFields(type), type).toEqual([]);
		}
	});

	it('Bearbeiten zeigt jedes Feld genau einmal (Body Finish nur ueber Body-Finish)', () => {
		for (const type of ['GUITAR', 'BODY', 'NECK']) {
			const editKeys = [
				...getCategoriesForOrderType(type).flatMap((c) => getDatasheetEditRows(type, c).flatMap((r) => r.keys)),
				...getDatasheetFooterEditRows(type).flatMap((r) => r.keys),
			];
			const presetKeys = getCategoriesForOrderType(type)
				.flatMap((c) => getFieldsForCategory(type, c))
				.filter((k) => !(k === 'body_surface_treatment' && editKeys.includes('finish_body')));
			expect(new Set(editKeys).size, `${type}: doppelt`).toBe(editKeys.length);
			expect([...editKeys].sort(), type).toEqual([...presetKeys].sort());
		}
	});

	it('Body Finish mit anderem Wert als Body-Finish bleibt sichtbar (Ansicht und Bearbeiten)', () => {
		const values = { finish_body: 'Sunburst', body_surface_treatment: 'High Gloss' };
		expect(rowsOf(buildDatasheetView('GUITAR', values), 'finish')['Body-Finish']).toBe('Sunburst · High Gloss');
		const editKeys = getDatasheetEditRows('GUITAR', 'finish', values).flatMap((r) => r.keys);
		expect(editKeys).toContain('finish_body');
		expect(editKeys).toContain('body_surface_treatment');
		// gleicher Wert: nur einmal
		const sameKeys = getDatasheetEditRows('GUITAR', 'finish', { finish_body: 'Satin', body_surface_treatment: 'satin' })
			.flatMap((r) => r.keys);
		expect(sameKeys).not.toContain('body_surface_treatment');
	});

	it('Gitarre: vier Bloecke in Lesereihenfolge, Zeilen wie in der Vorlage', () => {
		const view = buildDatasheetView('GUITAR', TEMPLATE_GUITAR);
		expect(view.blocks.map((b) => b.label)).toEqual(['Body', 'Finish', 'Hals', 'Hardware']);

		const body = rowsOf(view, 'body');
		// Modellname zuerst (fett), darunter die Hoelzer
		expect(body['Body']).toBe('Crusader · 8-saitig\nEsche 2-teilig · 42 mm');
		const bodyHead = view.blocks[0].rows[0];
		expect(bodyHead.viewLabel).toBe('Modell & Holz');
		expect(bodyHead.lines.map((l) => l.strong)).toEqual([true, false]);
		expect(body['Tonabnehmer-Fräsungen']).toBe('2x Humbucker slanted · Direct Mount');
		expect(body['Elektronik']).toBe('1x Vol, 1x Toggle\nCTS Poti');
		expect(body['Body-Extras']).toBe('Belly Cut\nCurved Top, High Heel Contour');

		const finish = rowsOf(view, 'finish');
		expect(finish['Finish']).toBe('Polyurethan – High Gloss');
		// gekoppelte Felder (Body-Finish / Body Finish) nur einmal
		expect(finish['Body-Finish']).toBe('High Gloss');
		expect(finish['Hals-Finish']).toBe('Oil/Wax\nMatching Headstock');

		const neck = rowsOf(view, 'neck');
		expect(neck['Hals']).toBe('Hard Rock Maple 3-teilig + Mahagoni-Streifen');
		expect(neck['Griffbrett']).toBe('Ahorn · 24 Medium Jumbo\nMultiscale 660–711 mm · Radius 12"');
		expect(neck['Inlays']).toBe('Side-Dots: PVC schwarz\nOffset Dots PVC schwarz');
		expect(neck['Trussrod']).toBe('Doppel Dual · Carbonfaser-Stäbe');
		expect(neck['Mechaniken']).toBeUndefined();

		const hardware = rowsOf(view, 'hardware');
		expect(hardware['Hardware']).toBe('schwarz');
		expect(hardware['Mechaniken']).toBe('4L/4R Gotoh');
		expect(hardware['Hardware-Extras']).toBe('Hipshot Multiscale Bridge 8-String – String Through Body');
		expect(hardware['Notizen']).toBeUndefined();

		expect(view.footer.map((r) => [r.label, r.value])).toEqual([['Notizen', 'Kunde holt selbst ab']]);
	});

	it('Kopfzeile bleibt als Blocktitel, leere Zeilen und leere Bloecke fallen weg', () => {
		const view = buildDatasheetView('GUITAR', { body_shape: 'Crusader', strings: '010–070' });
		expect(view.blocks.map((b) => b.category)).toEqual(['body', 'hardware']);
		const hardware = view.blocks.find((b) => b.category === 'hardware')!;
		expect(hardware.rows.map((r) => [r.label, r.value])).toEqual([
			['Hardware', ''],
			['Saitenstärke', '010–070'],
		]);
	});

	it('mit Top: Top-Material im Body, Finish getrennt nach Top und Korpus', () => {
		const view = buildDatasheetView('GUITAR', {
			body_has_top: 'Ja',
			body_top: 'Riegelahorn',
			body_top_thickness: '8 mm',
			finish_body: 'Satin',
			body_surface_treatment: 'Satin',
			finish_body_top: 'Racing Green Metallic',
			finish_body_back: 'Oil/Wax',
		});
		expect(rowsOf(view, 'body')['Body']).toBe('Top: Riegelahorn · 8 mm');
		expect(rowsOf(view, 'finish')['Body-Finish']).toBe('Top: Racing Green Metallic\nKorpus: Oil/Wax');
	});

	it('fast gleiche Elektronik-Angaben (nur Leerzeichen anders) stehen einmal da', () => {
		const view = buildDatasheetView('GUITAR', {
			body_electronics_layout: '1 x Toggle, 1 x Volume',
			electronics: '1 x Toggle, 1x Volume',
			elektronikparts: 'CTS Poti',
		});
		expect(rowsOf(view, 'body')['Elektronik']).toBe('1 x Toggle, 1 x Volume\nCTS Poti');
	});

	it('Headstock-Finish bleibt stehen, auch wenn es dem Hals-Finish gleicht', () => {
		const view = buildDatasheetView('GUITAR', { finish_neck: 'Oil/Wax', headstock_finish: 'Oil/Wax' });
		expect(rowsOf(view, 'finish')['Hals-Finish']).toBe('Oil/Wax\nHeadstock: Oil/Wax');
	});

	it('Body-Auftrag: Haken mit Detail in einer Angabe, Altwert ohne Haken mit Bezeichnung', () => {
		const view = buildDatasheetView('BODY', {
			pickguard_checkbox: 'Ja',
			pickguard_material: '3-lagig Schwarz',
			battery_compartment_checkbox: 'Nein',
			battery_compartment_details: '9V-Block',
			neck_pocket: 'Fender-Standard',
			customer_provides_neck: 'Ja',
		});
		expect(view.blocks.map((b) => b.category)).toEqual(['body']);
		const body = rowsOf(view, 'body');
		expect(body['Body-Extras']).toBe('Pickguard: 3-lagig Schwarz · Batteriefach: 9V-Block');
		expect(body['Hals-Konstruktion']).toBe('Halstasche: Fender-Standard\nKunde liefert Hals');
	});

	it('Hals-Auftrag: Mechaniken im Hals-Block, Saitenzahl beim Headstock, Finish daneben', () => {
		const view = buildDatasheetView('NECK', {
			neck_wood: 'Ahorn',
			headstock_type: 'MGH Classic',
			string_count: '7',
			tuners: '7R in Line Locking',
			finish_neck: 'Satin',
			neck_foot: 'Fender-Standard',
			customer_provides_body: 'Ja',
		});
		expect(view.blocks.map((b) => b.label)).toEqual(['Hals', 'Finish']);
		const neck = rowsOf(view, 'neck');
		expect(neck['Hals']).toBe('Ahorn');
		expect(neck['Headstock-Typ']).toBe('MGH Classic · 7-saitig');
		expect(view.blocks[0].rows[0].viewLabel).toBe('Hals-Holz');
		expect(neck['Mechaniken']).toBe('7R in Line Locking');
		expect(neck['Halsfuß']).toBe('Fender-Standard\nKunde liefert Body');
		expect(rowsOf(view, 'finish')['Hals-Finish']).toBe('Satin');
	});

	it('Saitenzahl laesst sich ausblenden (steht im PDF schon im Kopf)', () => {
		const view = buildDatasheetView('GUITAR', TEMPLATE_GUITAR, { omitKeys: ['string_count'] });
		expect(rowsOf(view, 'body')['Body']).toBe('Crusader\nEsche 2-teilig · 42 mm');
	});
});
