import { pgTable, uuid, integer, real, boolean } from "drizzle-orm/pg-core";
export const saves = pgTable("neo_saves", {
  id: uuid("id").primaryKey(),
  x: real("x").notNull(),
  z: real("z").notNull(),
  yaw: real("yaw").notNull(),
  stage: integer("stage").notNull(),
  car: boolean("car").notNull(),
});
