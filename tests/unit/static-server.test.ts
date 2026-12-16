import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";

let base: string;
let child: ChildProcess;

beforeAll(async () => {
  const port = await new Promise<number>((resolve, reject) => {
    const socket = createServer();
    socket.once("error", reject);
    socket.listen(0, "127.0.0.1", () => {
      const address = socket.address();
      if (!address || typeof address === "string") return reject(new Error("No port assigned"));
      socket.close(() => resolve(address.port));
    });
  });
  base = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ["scripts/serve-static.mjs", "out", String(port)], { stdio: "ignore" });
  for (let i = 0; i < 50; i++) {
    if (child.exitCode !== null) throw new Error(`Static server exited: ${child.exitCode}`);
    try {
      if ((await fetch(`${base}/manifest.webmanifest`)).ok) return;
    } catch {
      // Wait for the server to bind.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Static server did not start");
});
afterAll(() => {
  child?.kill();
});

describe("local static server", () => {
  it("serves a local file", async () => {
    const res = await fetch(`${base}/manifest.webmanifest`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("PokéTrade");
  });
  it("rejects encoded traversal after URL normalization", async () => {
    const res = await fetch(`${base}/..%2f..%2fetc/passwd`);
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("Not found");
  });
  it("rejects double-encoded traversal", async () => {
    const res = await fetch(`${base}/%2e%2e%2f%2e%2e%2fetc/passwd`);
    expect(res.status).toBe(404);
  });
});
