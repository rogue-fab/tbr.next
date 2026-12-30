import { redirect } from "next/navigation";

// Hidden for now: the old guide is kept in page._off.tsx until it's rewritten with sources.
export default function HiddenGuide() {
  redirect("/guide");
}
