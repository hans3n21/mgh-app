export enum OrderType {
  GUITAR = "GUITAR",
  BODY = "BODY",
  NECK = "NECK",
  REPAIR = "REPAIR",
  PICKGUARD = "PICKGUARD",
  PICKUPS = "PICKUPS",
  ENGRAVING = "ENGRAVING",
  FINISH_ONLY = "FINISH_ONLY",
}

export type CategoryKey =
  | "body" | "neck" | "finish" | "hardware" | "oberflaeche"
  | "repair" | "pickguard" | "pickups" | "engraving";

export type ImageScope =
  | "body" | "neck" | "finish" | "oberflaeche"
  | "repair" | "pickguard" | "pickups" | "engraving";

type Preset = {
  categories: CategoryKey[];
  fields: Record<CategoryKey, string[]>;     // Reihenfolge je Kategorie
  required?: Partial<Record<CategoryKey, string[]>>;
  imageScopes: ImageScope[];
};

// Gitarre, Body und Hals folgen seit 10/2026 der alten Word-Vorlage des Chefs:
// links Body, darunter Hals; rechts Finish, darunter Hardware. Die Reihenfolge
// der Felder entspricht den Zeilen in lib/datasheet-layout.ts.
export const SPEC_PRESETS: Record<OrderType, Preset> = {
  GUITAR: {
    categories: ["body","finish","neck","hardware"],
    fields: {
      body: ["body_shape","string_count","body_material","body_thickness","body_has_top","body_top","body_top_thickness","neck_construction","pickups_routes","pickup_mount_direct","pickup_mount_frame","body_electronics_layout","electronics","elektronikparts","bridge_type","body_shaping","body_extras","body_binding","pickguard","battery_compartment","body_notes"],
      finish: ["finish_type","finish_body","body_surface_treatment","finish_body_top","finish_body_back","finish_neck","headstock_finish","headstock_logo","headstock_logo_notes"],
      neck: ["neck_wood","headstock_type","fretboard_material","frets","fretboard_scale","fretboard_radius","nut","side_dots","inlays","trussrod","neck_carbon_rods","spokewheel","neck_shape","neck_extras","neck_binding","neck_notes"],
      hardware: ["hardware_color","pickups","pickups_style","tuners","locking_tuners","strap_pins","hardware_extras","strings","tuning","notes"],
      oberflaeche: [],
      repair: [],
      pickguard: [],
      pickups: [],
      engraving: []
    },
    required: {
      body: ["body_shape"],
      neck: ["headstock_type"],
      finish: ["finish_body"]
    },
    imageScopes: ["body","neck","finish"],
  },
  BODY: {
    categories: ["body","finish"],
    fields: {
      body: ["body_shape","string_count","body_material","body_thickness","body_has_top","body_top","body_top_thickness","neck_construction","neck_pocket","customer_provides_neck","pickups_routes","pickup_mount_direct","pickup_mount_frame","body_electronics_layout","bridge_type","body_shaping","body_extras","body_binding","pickguard_checkbox","pickguard_material","battery_compartment_checkbox","battery_compartment_details","body_notes","notes"],
      finish: ["finish_type","finish_body","body_surface_treatment","finish_body_top","finish_body_back"],
      neck: [],
      hardware: [],
      oberflaeche: [],
      repair: [],
      pickguard: [],
      pickups: [],
      engraving: []
    },
    required: { body: ["body_shape"] },
    imageScopes: ["body","finish"],
  },
  NECK: {
    categories: ["neck","finish"],
    fields: {
      body: [],
      // Mechaniken bleiben beim Hals-Auftrag im Hals-Block (kein eigener Hardware-Block).
      // "notes" = allgemeine Notizen wie bei der Gitarre; drei Hals-Auftraege hatten dort
      // schon Text, der bis 10/2026 nirgends angezeigt wurde.
      neck: ["neck_wood","headstock_type","string_count","fretboard_material","frets","fretboard_scale","fretboard_radius","nut","side_dots","inlays","trussrod","neck_carbon_rods","spokewheel","neck_shape","tuners","neck_extras","neck_binding","neck_foot","customer_provides_body","neck_notes","notes"],
      finish: ["finish_type","finish_neck","headstock_finish","headstock_logo","headstock_logo_notes"],
      hardware: [],
      oberflaeche: [],
      repair: [],
      pickguard: [],
      pickups: [],
      engraving: []
    },
    required: { neck: ["headstock_type"] },
    imageScopes: ["neck","finish"],
  },
  REPAIR: {
    categories: ["repair"],
    fields: {
      repair: ["repair_type","repair_area","repair_description","repair_materials_needed","repair_priority","repair_extras","repair_notes"],
      body: [],
      neck: [],
      finish: [],
      hardware: [],
      oberflaeche: [],
      pickguard: [],
      pickups: [],
      engraving: []
    },
    required: { repair: ["repair_type","repair_area"] },
    imageScopes: ["repair"],
  },
  PICKGUARD: {
    categories: ["pickguard"],
    fields: {
      pickguard: ["pg_model","pg_material","pg_custom_finish","pg_custom_finish_details","pg_shielding","pg_shielding_details","pg_routing_add","pg_routing_add_details","pg_routing_remove","pg_routing_remove_details","pg_notes"],
      body: [],
      neck: [],
      finish: [],
      hardware: [],
      oberflaeche: [],
      repair: [],
      pickups: [],
      engraving: []
    },
    required: { pickguard: ["pg_model","pg_material"] },
    imageScopes: ["pickguard"],
  },
  PICKUPS: {
    categories: ["pickups"],
    fields: {
      pickups: ["pickup_type","bobbin_1","bobbin_2","magnet_type","wire","dc_resistance_target","cover","pickup_surface_treatment","pickup_notes"],
      body: [],
      neck: [],
      finish: [],
      hardware: [],
      oberflaeche: [],
      repair: [],
      pickguard: [],
      engraving: []
    },
    required: { pickups: ["pickup_type","magnet_type"] },
    imageScopes: ["pickups"],
  },
  ENGRAVING: {
    categories: ["engraving"],
    fields: {
      engraving: ["engraving_material","engraving_area","engraving_depth_technique","engraving_vector_file","vectorization_needed","engraving_notes"],
      body: [],
      neck: [],
      finish: [],
      hardware: [],
      oberflaeche: [],
      repair: [],
      pickguard: [],
      pickups: []
    },
    required: { engraving: ["engraving_material","engraving_area"] },
    imageScopes: ["engraving"],
  },
  FINISH_ONLY: {
    categories: ["oberflaeche"],
    fields: {
      oberflaeche: ["objekt","oberflaeche_typ","farbe","aged","speziallack","notes"],
      body: [],
      neck: [],
      finish: [],
      hardware: [],
      repair: [],
      pickguard: [],
      pickups: [],
      engraving: []
    },
    required: { oberflaeche: ["objekt","oberflaeche_typ"] },
    imageScopes: ["oberflaeche"],
  },
};

// Field labels for UI display (German)
export const FIELD_LABELS: Record<string, string> = {
  // Body fields
  body_shape: "Bodyform",
  string_count: "Saitenzahl",
  body_material: "Bodymaterial",
  body_has_top: "Top vorhanden",
  body_binding: "Body Binding",
  body_top_thickness: "Top-Dicke",
  body_shaping: "Shaping",
  bridge_type: "Brücken-Typ",
  body_thickness: "Body-Dicke",
  pickups_routes: "Tonabnehmer-Fräsungen",
  pickup_mount_direct: "Direct Mount",
  pickup_mount_frame: "Frame Mount",
  body_electronics_switch: "Elektronik-Schalter",
  body_electronics_layout: "Elektronik-Layout",
  body_surface_treatment: "Body Finish",
  pickguard: "Pickguard",
  battery_compartment: "Batteriefach",
  body_extras: "Body-Extras",
  body_notes: "Body-Notizen",

  // Neck fields
  headstock_type: "Headstock-Typ",
  neck_construction: "Hals-Konstruktion",
  body_top: "Top-Material",
  neck_wood: "Hals-Holz",
  fretboard_scale: "Mensur",
  fretboard_radius: "Griffbrett-Radius",
  fretboard_material: "Griffbrett-Material",
  inlays: "Inlays",
  frets: "Bünde",
  nut: "Sattel",
  side_dots: "Side-Dots",
  neck_shape: "Halsform",
  tuners: "Mechaniken",
  neck_binding: "Hals Binding",
  spokewheel: "Spokewheel",
  // Feedback 02.10.2026 (ORD-2026-080)
  neck_carbon_rods: "Carbonfaser-Stäbe",
  // Word-Vorlage des Chefs (10/2026)
  trussrod: "Trussrod",
  finish_neck: "Hals-Finish",
  headstock_finish: "Headstock-Finish",
  headstock_logo: "Headstock Logo",
  headstock_logo_notes: "Notizen Logo / Farbe",
  neck_extras: "Hals-Extras",
  neck_foot: "Halsfuß",
  customer_provides_body: "Kunde liefert Body",
  neck_pocket: "Halstasche",
  customer_provides_neck: "Kunde liefert Hals",
  neck_notes: "Hals-Notizen",

  // Finish fields
  // Word-Vorlage des Chefs (10/2026): Lacksystem + Glanzgrad, z. B. "Polyurethan – High Gloss"
  finish_type: "Lackart",
  finish_body: "Body-Finish",
  finish_body_top: "Body-Finish (Top)",
  finish_body_back: "Body-Finish (Korpus)",
  electronics: "Elektronik",
  pickups: "Pickups",
  // Feedback 24.04.2026 (ORD-2026-038): Optik getrennt vom Modell erfassen
  pickups_style: "Tonabnehmer Optik/Style",
  elektronikparts: "Elektronikparts",
  hardware_color: "Hardware-Farbe",
  // Feedback 30.06.2026 (ORD-2026-056)
  locking_tuners: "Lockingtuner",
  strap_pins: "Gurtpins",
  // Word-Vorlage des Chefs (10/2026), z. B. Bridge-Modell, String Through Body
  hardware_extras: "Hardware-Extras",
  // Bewusst "Saitenstärke", nicht "Saiten": sonst kommen Markenwünsche zurück,
  // die wir nicht bedienen. Gefragt ist allein der Gauge.
  strings: "Saitenstärke",
  tuning: "Tuning",
  notes: "Notizen",

  // Repair fields
  repair_type: "Reparatur-Typ",
  repair_area: "Reparatur-Bereich",
  repair_description: "Reparatur-Beschreibung",
  repair_materials_needed: "Benötigte Materialien",
  repair_priority: "Priorität",
  repair_extras: "Reparatur-Extras",
  repair_notes: "Reparatur-Notizen",

  // Pickguard fields
  // Feedback 01.09.2026: "Dicke" entfaellt (nie gepflegt), "Farbe/Finish" ist
  // durch die Custom-Finish-Checkbox ersetzt. Abschirmung/Fraesungen sind
  // Ja/Nein-Entscheidungen mit optionaler Detailangabe.
  pg_model: "Pickguard-Modell",
  pg_material: "Material",
  pg_custom_finish: "Custom Finish",
  pg_custom_finish_details: "Custom Finish (Details)",
  pg_shielding: "Abschirmung",
  pg_shielding_details: "Abschirmung (Details)",
  pg_routing_add: "Fräsung hinzufügen",
  pg_routing_add_details: "Fräsung hinzufügen (welche?)",
  pg_routing_remove: "Fräsung weglassen",
  pg_routing_remove_details: "Fräsung weglassen (welche?)",
  pg_notes: "Notizen",

  // Pickups fields
  pickup_type: "Tonabnehmer-Typ",
  bobbin_1: "Bobbin 1",
  bobbin_2: "Bobbin 2",
  magnet_type: "Magnet-Typ",
  wire: "Draht",
  dc_resistance_target: "DC-Widerstand Ziel",
  cover: "Cover",
  pickup_surface_treatment: "Oberflächenbehandlung",
  pickup_notes: "Notizen",

  // Engraving fields
  engraving_material: "Gravur-Material",
  engraving_area: "Gravur-Bereich",
  engraving_depth_technique: "Tiefe/Technik",
  engraving_vector_file: "Vektor-Datei",
  vectorization_needed: "Vektorisierung benötigt",
  engraving_notes: "Notizen",

  // Oberflächenbehandlung fields
  objekt: "Zu behandelndes Objekt",
  oberflaeche_typ: "Oberflächenbehandlung",
  farbe: "Farbe/Farbton",
  aged: "Aged/Relic",
  speziallack: "Speziallack",
};

// Category labels for UI display (German)
export const CATEGORY_LABELS: Record<CategoryKey, string> = {
  body: "Body",
  neck: "Hals",
  finish: "Finish",
  hardware: "Hardware",
  oberflaeche: "Oberflächenbehandlung",
  repair: "Reparatur",
  pickguard: "Pickguard",
  pickups: "Tonabnehmer",
  engraving: "Gravur",
};

/**
 * Reine Ja/Nein-Felder, die im Auftragsformular als echtes Ankreuzkaestchen
 * erscheinen (Wert "Ja"/"Nein") -- und im Kunden-PDF als Checkbox.
 * Felder mit echter Auswahlliste (Pickguard-Material, Binding-Farbe) gehoeren
 * hier NICHT rein, sonst gingen die Vorgaben verloren.
 */
export const CHECKBOX_FIELDS = new Set<string>([
  'body_has_top',
  'customer_provides_body',
  'customer_provides_neck',
  'pickguard_checkbox',
  'battery_compartment_checkbox',
  'pg_custom_finish',
  'pg_shielding',
  'pg_routing_add',
  'pg_routing_remove',
  'neck_carbon_rods',
  'locking_tuners',
]);

/**
 * Detailfeld -> steuernde Checkbox. Das Detailfeld wird nur angezeigt, wenn die
 * Checkbox gesetzt ist (oder das Detailfeld noch einen Altwert traegt).
 * Einzige Quelle fuer diese Abhaengigkeit: Formulare, Datenblatt-PDF und der
 * Woo-Auftrag leiten sich alle hiervon ab.
 */
export const CHECKBOX_DETAIL_FIELDS: Record<string, string> = {
  pickguard_material: 'pickguard_checkbox',
  battery_compartment_details: 'battery_compartment_checkbox',
  pg_custom_finish_details: 'pg_custom_finish',
  pg_shielding_details: 'pg_shielding',
  pg_routing_add_details: 'pg_routing_add',
  pg_routing_remove_details: 'pg_routing_remove',
};

/** Umkehrung von CHECKBOX_DETAIL_FIELDS: Checkbox -> zugehoeriges Detailfeld. */
export const DETAIL_FIELD_BY_CHECKBOX: Record<string, string> = Object.fromEntries(
  Object.entries(CHECKBOX_DETAIL_FIELDS).map(([detail, controller]) => [controller, detail]),
);

/** Wie `isTruthySpecValue` in den Formularen -- alle Schreibweisen fuer "Ja". */
export function isCheckedSpecValue(value?: string): boolean {
  const normalized = (value || '').trim().toLowerCase();
  return normalized === 'ja' || normalized === 'true' || normalized === '1' || normalized === 'yes';
}

/**
 * Sichtbarkeit eines Detailfelds. Felder ohne Checkbox davor sind immer
 * sichtbar; Detailfelder nur, wenn angehakt -- oder wenn schon ein Wert
 * drinsteht (Altdaten/Mail-Vorschlaege sollen nicht unsichtbar verschwinden).
 */
export function shouldRenderDetailField(fieldKey: string, values: Record<string, string>): boolean {
  const controller = CHECKBOX_DETAIL_FIELDS[fieldKey];
  if (!controller) return true;
  return isCheckedSpecValue(values[controller]) || Boolean((values[fieldKey] || '').trim());
}

/**
 * Mehrzeilige Freitextfelder -- werden im Formular als Textarea gerendert und
 * im PDF/Woo-Auftrag als Fliesstext uebernommen.
 */
export function isMultilineField(key: string): boolean {
  return (
    key.endsWith('_notes') ||
    key.endsWith('_extras') ||
    key.endsWith('_description') ||
    key.endsWith('_details') ||
    key === 'notes' ||
    key === 'elektronikparts' ||
    key === 'headstock_logo_notes'
  );
}

// Helper functions
export function getPresetForOrderType(orderType: string): Preset {
  return SPEC_PRESETS[orderType as OrderType] || SPEC_PRESETS.GUITAR;
}

export function getCategoriesForOrderType(orderType: string): CategoryKey[] {
  const preset = getPresetForOrderType(orderType);
  return preset.categories;
}

export function getFieldsForCategory(orderType: string, category: CategoryKey): string[] {
  const preset = getPresetForOrderType(orderType);
  return preset.fields[category] || [];
}

export function getRequiredFieldsForCategory(orderType: string, category: CategoryKey): string[] {
  const preset = getPresetForOrderType(orderType);
  return preset.required?.[category] || [];
}

export function getImageScopesForOrderType(orderType: string): ImageScope[] {
  const preset = getPresetForOrderType(orderType);
  return preset.imageScopes;
}

export function isFieldRequired(orderType: string, category: CategoryKey, fieldKey: string): boolean {
  const requiredFields = getRequiredFieldsForCategory(orderType, category);
  return requiredFields.includes(fieldKey);
}

// Bedingte Felder basierend auf Oberflächenbehandlung
export function getConditionalFields(oberflaeche_typ: string): string[] {
  const baseFields = ["objekt", "oberflaeche_typ"];
  
  // Default auf Nitro-Lack wenn leer
  if (!oberflaeche_typ) {
    return [...baseFields, "farbe", "aged", "speziallack", "notes"];
  }
  
  // Felder die bei Gravur-Arten nicht benötigt werden
  const gravurTypes = ["Gravur", "Lasergravur", "Brandgravur"];
  if (gravurTypes.includes(oberflaeche_typ)) {
    return [...baseFields, "notes"];
  }
  
  // Felder die bei Öl/Wachs nicht benötigt werden
  if (oberflaeche_typ === "Öl/Wachs") {
    return [...baseFields, "aged", "notes"];
  }
  
  // Standard Lackier-Felder
  return [...baseFields, "farbe", "aged", "speziallack", "notes"];
}

// Standard-Werte für neue FINISH_ONLY Aufträge
export function getDefaultValues(orderType: string): Record<string, string> {
  if (orderType === 'FINISH_ONLY') {
    return {
      oberflaeche_typ: 'Nitro-Lack'
    };
  }
  return {};
}

export function shouldShowField(fieldKey: string, oberflaeche_typ: string): boolean {
  const conditionalFields = getConditionalFields(oberflaeche_typ);
  return conditionalFields.includes(fieldKey);
}

// Helper-Funktion um Specs nach der definierten Reihenfolge zu sortieren
export function sortSpecsByDefinedOrder(specs: Array<{key: string; value: string}>, orderType: string): Array<{key: string; value: string}> {
  const categories = getCategoriesForOrderType(orderType);
  const orderedKeys = categories.flatMap(cat => getFieldsForCategory(orderType, cat));
  
  return specs.sort((a, b) => {
    const indexA = orderedKeys.indexOf(a.key);
    const indexB = orderedKeys.indexOf(b.key);
    if (indexA === -1) return 1;
    if (indexB === -1) return -1;
    return indexA - indexB;
  });
}
