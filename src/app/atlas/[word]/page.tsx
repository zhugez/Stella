import { wordJsonLd, wordMeta, wordPage } from "../../../atlas/server";
import { wordTitle } from "../../../lib/route";
import { ServerWord } from "../../../views/ServerAtlas";

type Props = { params: Promise<{ word: string }> };

export async function generateMetadata({ params }: Props) {
  const id = decodeURIComponent((await params).word);
  const m = wordMeta(id);
  // Unknown ids (e.g. a learner's private notes) fall back to the site metadata.
  if (!m) return { robots: { index: false } };
  const title = wordTitle(m);
  const description = `${m.word} (${m.cefr}): ${m.gloss}. Illustrated IELTS vocabulary with UK/US audio, examples and Vietnamese notes.`;
  return {
    title,
    description,
    alternates: { canonical: `/atlas/${encodeURIComponent(m.id)}` },
    openGraph: { title, description, type: "article", images: m.hasImage ? [`/atlas/img/${m.id}.webp`] : [] },
  };
}

export default async function Page({ params }: Props) {
  const data = await wordPage(decodeURIComponent((await params).word));
  if (!data) return null;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: wordJsonLd(data) }} />
      <ServerWord data={data} />
    </>
  );
}
