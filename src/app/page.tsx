import { redirect } from "next/navigation";
import { HOME_ROUTE } from "@/constants/routes";

/** The proxy normally answers "/"; this is the fallback. */
export default function Home() {
  redirect(HOME_ROUTE);
}
