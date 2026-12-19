import { cookies } from "next/headers";
import { db } from "@/db";
import { saves } from "@/db/schema";
import { eq } from "drizzle-orm";
async function identity() {
  const jar = await cookies();
  const id = jar.get("neo-id")?.value;
  if (id && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) return id;
  const fresh = crypto.randomUUID();
  jar.set("neo-id", fresh, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 31536000,
  });
  return fresh;
}
export async function GET() {
  if (!db)
    return Response.json(
      { error: "database not configured; saves are local-only" },
      { status: 503 },
    );
  const id = await identity();
  const [data] = await db.select().from(saves).where(eq(saves.id, id));
  return Response.json(data ?? null);
}
export async function POST(req: Request) {
  if (!db)
    return Response.json(
      { error: "database not configured; saves are local-only" },
      { status: 503 },
    );
  const { x, z, yaw, stage, car } = await req.json();
  if (
    ![x, z, yaw, stage].every(Number.isFinite) ||
    Math.abs(z) > 12 ||
    x < 0 ||
    x > 3400 ||
    Math.abs(yaw) > 4 ||
    !Number.isInteger(stage) ||
    stage < 0 ||
    stage > 5 ||
    typeof car !== "boolean"
  )
    return new Response(null, { status: 400 });
  const id = await identity();
  const state = { x, z, yaw, stage, car };
  await db
    .insert(saves)
    .values({ id, ...state })
    .onConflictDoUpdate({ target: saves.id, set: state });
  return Response.json(true);
}
