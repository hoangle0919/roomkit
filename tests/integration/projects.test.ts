import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import {
  getOwnedProject,
  listOwnedProjects,
  updateOwnedProject,
} from "@/lib/projects/queries";

async function makeUser(tag: string) {
  return prisma.user.create({
    data: { authId: `auth_${tag}`, email: `${tag}@example.com` },
  });
}

beforeEach(async () => {
  await prisma.project.deleteMany();
  await prisma.user.deleteMany();
});

describe("project ownership", () => {
  it("owner can read their project; others cannot (adversarial test 1)", async () => {
    const owner = await makeUser("owner");
    const attacker = await makeUser("attacker");
    const project = await prisma.project.create({
      data: { ownerId: owner.id, name: "My room" },
    });

    expect((await getOwnedProject(project.id, owner.id))?.id).toBe(project.id);
    expect(await getOwnedProject(project.id, attacker.id)).toBeNull();
  });

  it("updates are ownership-scoped and cannot touch foreign rows", async () => {
    const owner = await makeUser("owner2");
    const attacker = await makeUser("attacker2");
    const project = await prisma.project.create({
      data: { ownerId: owner.id, name: "Victim project" },
    });

    const stolen = await updateOwnedProject(project.id, attacker.id, {
      name: "Hacked",
    });
    expect(stolen).toBeNull();

    const intact = await prisma.project.findUnique({
      where: { id: project.id },
    });
    expect(intact?.name).toBe("Victim project");

    const updated = await updateOwnedProject(project.id, owner.id, {
      name: "Renamed",
    });
    expect(updated?.name).toBe("Renamed");
  });

  it("only DRAFT projects accept wizard updates", async () => {
    const owner = await makeUser("owner3");
    const submitted = await prisma.project.create({
      data: { ownerId: owner.id, name: "Locked", status: "SUBMITTED" },
    });
    const result = await updateOwnedProject(submitted.id, owner.id, {
      name: "Should not apply",
    });
    expect(result).toBeNull();
  });

  it("listOwnedProjects excludes other users, archived, and deleted", async () => {
    const owner = await makeUser("owner4");
    const other = await makeUser("other4");
    await prisma.project.createMany({
      data: [
        { ownerId: owner.id, name: "Visible" },
        { ownerId: owner.id, name: "Archived", status: "ARCHIVED" },
        { ownerId: owner.id, name: "Deleted", deletedAt: new Date() },
        { ownerId: other.id, name: "Foreign" },
      ],
    });
    const projects = await listOwnedProjects(owner.id);
    expect(projects.map((p) => p.name)).toEqual(["Visible"]);
  });
});
