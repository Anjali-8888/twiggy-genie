// Creates the tables, then loads the dataset. Run with: npm run db:setup
import { migrate } from "drizzle-orm/neon-serverless/migrator";
import { connect } from "@/db";
import { seed } from "@/db/seed";

async function main() {
  const { db, close } = connect();
  try {
    await migrate(db, { migrationsFolder: "drizzle" });
    const count = await seed(db);
    console.log(`Loaded ${count.restaurants} restaurants and ${count.dishes} dishes.`);
  } finally {
    await close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
