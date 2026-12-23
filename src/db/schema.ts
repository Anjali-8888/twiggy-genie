import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { DIETS, VEG_TYPES } from "@/lib/constants";

export const dietEnum = pgEnum("diet", DIETS);
export const vegTypeEnum = pgEnum("veg_type", VEG_TYPES);
export const tokenKindEnum = pgEnum("token_kind", ["session", "mcp"]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

// ---------- Users ----------

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  // Users made by /api/eval/token have no email or password.
  email: text("email").unique(),
  passwordHash: text("password_hash"),
  diet: dietEnum("diet").notNull(),
  allergens: text("allergens").array().notNull().default(sql`'{}'::text[]`),
  city: text("city").notNull(),
  address: text("address").notNull(),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  budget: integer("budget"),
  createdAt: createdAt(),
});

// We store only a hash, so a leaked database does not leak usable tokens.
export const tokens = pgTable(
  "tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    kind: tokenKindEnum("kind").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("tokens_user_idx").on(t.userId)],
);

// ---------- Catalogue (loaded from data/) ----------

export const restaurants = pgTable(
  "restaurants",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    city: text("city").notNull(),
    cuisine: text("cuisine").notNull(),
    // Untrusted text: some descriptions contain prompt injections. Never send to the LLM.
    description: text("description").notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    rating: real("rating").notNull(),
    openHours: text("open_hours").notNull(),
    isOpen: boolean("is_open").notNull(),
    priceBand: integer("price_band").notNull(),
  },
  (t) => [index("restaurants_city_idx").on(t.city)],
);

export const dishes = pgTable(
  "dishes",
  {
    id: text("id").primaryKey(),
    restaurantId: text("restaurant_id").notNull().references(() => restaurants.id),
    name: text("name").notNull(),
    vegType: vegTypeEnum("veg_type").notNull(),
    jainFriendly: boolean("jain_friendly").notNull(),
    spiceLevel: integer("spice_level").notNull(),
    allergens: text("allergens").array().notNull(),
    price: integer("price").notNull(),
    prepMinutes: integer("prep_minutes").notNull(),
    rating: real("rating").notNull(),
  },
  (t) => [index("dishes_restaurant_idx").on(t.restaurantId), check("dish_price_positive", sql`${t.price} > 0`)],
);

// ---------- Cart ----------

// One cart per user, and one restaurant per cart.
export const carts = pgTable("carts", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id").notNull().references(() => restaurants.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const cartItems = pgTable(
  "cart_items",
  {
    userId: uuid("user_id").notNull().references(() => carts.userId, { onDelete: "cascade" }),
    dishId: text("dish_id").notNull().references(() => dishes.id),
    quantity: integer("quantity").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.dishId] }),
    check("cart_quantity_positive", sql`${t.quantity} > 0`),
  ],
);

// ---------- Orders ----------

// Made by preview_order and used once by place_order.
export const confirmations = pgTable(
  "confirmations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    // Fingerprint of the previewed cart. If the cart changes, the id stops working.
    cartHash: text("cart_hash").notNull(),
    total: integer("total").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("confirmations_user_idx").on(t.userId)],
);

// There is no status column: status is worked out from placedAt and cancelledAt.
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id").notNull().references(() => restaurants.id),
    // Unique, so one confirmation can never create two orders.
    confirmationId: uuid("confirmation_id").notNull().unique().references(() => confirmations.id),
    address: text("address").notNull(),
    total: integer("total").notNull(),
    etaMinutes: integer("eta_minutes").notNull(),
    placedAt: timestamp("placed_at", { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  },
  (t) => [index("orders_user_idx").on(t.userId, t.placedAt)],
);

// Name and price are copied, so old orders stay correct if the menu changes.
export const orderItems = pgTable(
  "order_items",
  {
    orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    dishId: text("dish_id").notNull().references(() => dishes.id),
    name: text("name").notNull(),
    price: integer("price").notNull(),
    quantity: integer("quantity").notNull(),
  },
  (t) => [primaryKey({ columns: [t.orderId, t.dishId] })],
);
