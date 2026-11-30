import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/notion/inventory-sync/route";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/require-session", () => ({
  requireApiSession: () => Promise.resolve(null),
}));

function request(origin: string | undefined) {
  return new Request("http://localhost:3000/api/notion/inventory-sync", {
    method: "POST",
    headers: {
      host: "preview.example.com",
      "x-forwarded-proto": "https",
      ...(origin === undefined ? {} : { origin }),
    },
  });
}

beforeEach(() => vi.stubEnv("VERCEL_ENV", "preview"));
afterEach(() => vi.unstubAllEnvs());

it("accepts the browser origin when Next exposes an internal request URL", async () => {
  const response = await POST(request("https://preview.example.com"));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    added: 1,
    updated: 2,
    markedOut: 0,
  });
});

it.each([
  undefined,
  "null",
  "http://preview.example.com",
  "https://other.example.com",
])("rejects a missing or cross-origin request (%s)", async (origin) => {
  expect((await POST(request(origin))).status).toBe(403);
});
