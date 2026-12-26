import { hashSeed } from "../lib/text";

/** Where the depth map of an atlas picture lives; null for any other picture. */
export const depthOf = (src: string | null) => (src && /\/atlas\/(img|thumb)\//.test(src) ? src.replace(/\/atlas\/(img|thumb)\//, "/atlas/depth/") : null);

/** Depth maps ship several to a file: one file each would pass the limit of a free Worker. */
export const depthBundleName = (file: string) => `v1/${(hashSeed(file) & 4095).toString(16)}.bin`;

/** The bundle that holds the depth map at `src`, and the map's name in it. Small pictures carry a ?v= that is not part of the name. */
export function depthBundle(src: string) {
  const path = src.split("?")[0];
  const at = path.lastIndexOf("/") + 1;
  const file = path.slice(at);
  return { url: path.slice(0, at) + depthBundleName(file), file };
}

/** A bundle is one line of JSON, [[name, bytes], ...], then the WebP files in that order. Throws if `data` is anything else. */
export function unpackDepth(data: Uint8Array<ArrayBuffer>) {
  let at = data.indexOf(10) + 1;
  const list = JSON.parse(new TextDecoder().decode(data.subarray(0, at))) as [string, number][];
  return new Map(list.map(([file, size]) => [file, data.subarray(at, (at += size))]));
}
