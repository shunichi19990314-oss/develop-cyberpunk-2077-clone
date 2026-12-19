import { db } from "@/db";
import { sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!db) {
    // No database configured: the app is healthy, saves are local-only.
    return Response.json({ ok: true, database: "not configured", save: "local" });
  }
  try {
    await db.execute(sql`select 1`);
    return Response.json({ ok: true, database: "connected", save: "server" });
  } catch {
    return Response.json({ ok: false, database: "unreachable" }, { status: 500 });
  }
}
