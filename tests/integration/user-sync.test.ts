import { beforeEach, describe, expect, it } from "vitest";
import { syncUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db";

beforeEach(async () => {
  await prisma.user.deleteMany();
  await prisma.authSession.deleteMany();
  await prisma.authCredential.deleteMany();
});

describe("user synchronization", () => {
  const identity = { authId: "auth_123", email: "sync@example.com" };

  it("creates an application user with USER role", async () => {
    const user = await syncUser(identity);
    expect(user.authId).toBe("auth_123");
    expect(user.email).toBe("sync@example.com");
    expect(user.role).toBe("USER");
  });

  it("is idempotent: repeated calls return the same row", async () => {
    const first = await syncUser(identity);
    const second = await syncUser(identity);
    expect(second.id).toBe(first.id);
    expect(await prisma.user.count()).toBe(1);
  });

  it("survives concurrent synchronization without duplicates", async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () => syncUser(identity)),
    );
    const ids = new Set(results.map((u) => u.id));
    expect(ids.size).toBe(1);
    expect(await prisma.user.count()).toBe(1);
  });

  it("updates a changed email without touching the role", async () => {
    const user = await syncUser(identity);
    await prisma.user.update({
      where: { id: user.id },
      data: { role: "ADMIN" },
    });
    const resynced = await syncUser({
      authId: "auth_123",
      email: "renamed@example.com",
    });
    expect(resynced.id).toBe(user.id);
    expect(resynced.email).toBe("renamed@example.com");
    expect(resynced.role).toBe("ADMIN"); // promotion persists across sync
  });

  it("never derives role from the identity (self-assignment is impossible)", async () => {
    // A hostile client controls at most what its auth provider asserts:
    // authId and email. Extra fields must be ignored by construction.
    const hostile = {
      authId: "auth_evil",
      email: "evil@example.com",
      role: "ADMIN",
      user_metadata: { role: "ADMIN" },
    } as unknown as { authId: string; email: string };
    const user = await syncUser(hostile);
    expect(user.role).toBe("USER");
  });
});
