import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { SESSION_COOKIE, sessionSecret, verifySessionToken } from "./admin-session"

/** Pages and actions check the session themselves instead of relying only on the middleware. */
export async function requireAdmin() {
  const ok = await verifySessionToken(cookies().get(SESSION_COOKIE)?.value, sessionSecret())
  if (!ok) redirect("/admin/login")
}
