export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;
export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export const VEG_TYPES = ["veg", "egg", "nonveg"] as const;
// The exact allergen tags used in data/dishes.json.
export const ALLERGENS = ["gluten", "dairy", "peanut", "tree_nut", "soy", "egg", "shellfish"] as const;

// Other words people use for the same allergens.
export const ALLERGEN_ALIASES: Record<string, (typeof ALLERGENS)[number]> = {
  peanuts: "peanut",
  tree_nuts: "tree_nut",
  milk: "dairy",
  lactose: "dairy",
  wheat: "gluten",
  soya: "soy",
  eggs: "egg",
  groundnut: "peanut",
  groundnuts: "peanut",
  cashew: "tree_nut",
  almond: "tree_nut",
  soybean: "soy",
  shrimp: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
};

export const DIET_ALIASES: Record<string, (typeof DIETS)[number]> = {
  vegetarian: "veg",
  non_veg: "nonveg",
  non_vegetarian: "nonveg",
};

export const CITY_ALIASES: Record<string, (typeof CITIES)[number]> = {
  bangalore: "Bengaluru",
  bombay: "Mumbai",
  new_delhi: "Delhi",
  madras: "Chennai",
};

export const SORTS = ["rating", "price", "eta"] as const;

export type City = (typeof CITIES)[number];
export type Diet = (typeof DIETS)[number];

// We do not turn addresses into map points. A user's location is their city centre,
// and delivery time is measured from there.
export const CITY_CENTRES: Record<City, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};
