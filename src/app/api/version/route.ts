import { connection } from "next/server";

/**
 * GET /api/version: the build this deployment is running. Open copies of the app compare it
 * with their own to offer "New version available". Public: it's just a commit ID and its title.
 */
export async function GET() {
  await connection();
  return Response.json(
    {
      build: process.env.NEXT_PUBLIC_BUILD_ID,
      message: process.env.NEXT_PUBLIC_BUILD_MESSAGE,
      builtAt: process.env.NEXT_PUBLIC_BUILD_TIME,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
