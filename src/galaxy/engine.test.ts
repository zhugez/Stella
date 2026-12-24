import assert from "node:assert/strict";
import { test } from "node:test";
import { isSoftware } from "./engine";

test("software WebGL is told apart from a real GPU", () => {
  const gl = (name: string) => ({ RENDERER: 1, getExtension: () => null, getParameter: () => name }) as unknown as WebGL2RenderingContext;
  assert.ok(isSoftware(gl("ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)")));
  assert.ok(isSoftware(gl("ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0)")));
  assert.ok(isSoftware(gl("llvmpipe (LLVM 19.1.0, 256 bits)")));
  assert.ok(!isSoftware(gl("ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0)")));
});
