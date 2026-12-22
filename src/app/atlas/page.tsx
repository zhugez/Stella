import { atlasSample } from "../../atlas/server";
import { ServerAtlas } from "../../views/ServerAtlas";

export default function Page() {
  return <ServerAtlas sample={atlasSample()} />;
}
