import { ItemDetail } from "./ItemDetail";

// The shared shell (Gates, RoleGate, Shell) reads usePathname, which only exists at runtime on
// dynamic routes, and the staff screens have no static shell anyway (auth is decided in the
// browser), so this route is allowed to block.
export const instant = false;

// The id is read on the server, so the screen itself never touches the URL (cacheComponents).
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ItemDetail id={id} />;
}