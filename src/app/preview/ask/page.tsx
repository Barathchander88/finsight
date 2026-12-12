import { redirect } from "next/navigation";

/** Short address for Ask FinSight in the preview. */
export default function PreviewAskRedirect() {
  redirect("/preview/ai-analyst");
}
