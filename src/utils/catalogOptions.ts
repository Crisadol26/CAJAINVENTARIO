export const DEFAULT_CATEGORIES: string[] = [
  'Abarrotes',
  'Arroz y cereales',
  'Bebidas',
  'Dulces y galletas',
  'Lácteos',
  'Conservas',
  'Limpieza',
  'Higiene personal',
  'Panadería',
  'Condimentos',
  'Snacks',
  'Mascotas',
  'Otros',
];

export const DEFAULT_UNITS: string[] = [
  'Unidad',
  'Paquete',
  'Caja',
  'Bolsa',
  'Kg',
  'Gramo',
  'Litro',
  'Botella',
];

/**
 * Merges predefined store categories with custom user-added categories and any
 * category already used in existing products, preserving order and avoiding
 * case-insensitive duplicates.
 */
export function buildCategoryOptions(
  customCategories: string[] = [],
  existingProducts: Array<{ categoria?: string }> = []
): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];

  const pushUnique = (raw?: string) => {
    const clean = (raw || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    ordered.push(clean);
  };

  // Put defaults before 'Otros', then custom/existing, then 'Otros' at the end
  DEFAULT_CATEGORIES.filter((c) => c !== 'Otros').forEach(pushUnique);
  customCategories.forEach(pushUnique);
  existingProducts.forEach((p) => pushUnique(p.categoria));
  pushUnique('Otros');

  return ordered;
}

/**
 * Merges predefined units with any legacy unit values already present on products
 * so older records can always be edited cleanly.
 */
export function buildUnitOptions(
  existingProducts: Array<{ unidad?: string }> = []
): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];

  const pushUnique = (raw?: string) => {
    const clean = (raw || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    ordered.push(clean);
  };

  DEFAULT_UNITS.forEach(pushUnique);
  existingProducts.forEach((p) => pushUnique(p.unidad));

  return ordered;
}
