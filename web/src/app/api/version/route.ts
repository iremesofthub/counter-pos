/** Which build is being served. Screens left open compare it with their own. */
export function GET() {
  return Response.json({ version: process.env.NEXT_PUBLIC_VERSION ?? "" });
}
