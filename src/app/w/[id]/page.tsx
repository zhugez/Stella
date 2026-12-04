import { redirect } from "next/navigation";

// Old shared links: /w/<id> opens the word sheet over the Atlas.
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/atlas?w=${encodeURIComponent(id)}`);
}
