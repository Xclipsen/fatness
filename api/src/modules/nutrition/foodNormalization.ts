const brandMarkers = [
  "more nutrition",
  "esn",
  "ehrmann",
  "barebells",
  "myprotein",
  "rewe",
  "milbona",
  "arla",
  "exquisa",
  "saupiquet",
  "mestemacher",
  "harry",
  "foodspring",
  "alpro",
  "yfood",
  "huel",
  "saturo",
  "dm sportness",
  "rossmann",
  "aldi",
  "lidl"
];

const productMarkers = [
  "designer whey",
  "isoclear",
  "protein iced",
  "protein pudding",
  "protein bar",
  "milkshake",
  "chunky flavour",
  "casein strawberry",
  "creatine pudding"
];

function normalizeText(input: string) {
  return input
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function canonicalFoodName(input: string) {
  const normalized = normalizeText(input)
    .replace(/\b\d+(?:[,.]\d+)?\s*(g|gramm|kg|ml|l|portion|portionen|stueck|stk)\b/g, " ")
    .replace(/\b(low fat|fettarm|classic|klassisch|vanilla|vanille|schoko|chocolate|erdbeer|strawberry|geschmack|flavour)\b/g, " ")
    .replace(/\bmager\s+quark\b/g, "magerquark")
    .replace(/\blow fat quark\b/g, "magerquark")
    .replace(/\bquark mager\b/g, "magerquark")
    .replace(/\bdesigner whey\b/g, "whey protein")
    .replace(/\bimpact whey\b/g, "whey protein")
    .replace(/\biso clear\b/g, "clear whey")
    .replace(/\bisoclear\b/g, "clear whey")
    .replace(/\s+/g, " ")
    .trim();
  if (normalized.includes("magerquark")) return "Magerquark";
  if (normalized.includes("whey")) return normalized.includes("clear") ? "Clear Whey" : "Whey Protein";
  if (normalized.includes("haferflocken")) return "Haferflocken";
  if (normalized.includes("skyr")) return "Skyr";
  return normalized
    .split(" ")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function normalizeFoodQuery(input: string) {
  const canonical = canonicalFoodName(input).toLowerCase();
  return normalizeText(canonical)
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function looksBrandedFood(input: { name: string; brand?: string | null; barcode?: string | null; source?: string | null }) {
  if (input.brand || input.barcode) return true;
  const name = normalizeText(input.name);
  return brandMarkers.some((marker) => name.includes(marker)) || productMarkers.some((marker) => name.includes(marker));
}
