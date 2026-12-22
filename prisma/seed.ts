import "dotenv/config";
import { PrismaClient, UserRole } from "@prisma/client";
import { hashPassword } from "../src/lib/password";

if (!process.env.DATABASE_URL || !process.env.DIRECT_URL) {
  console.error(
    "Missing required environment variables: DATABASE_URL and DIRECT_URL must be configured before seeding."
  );
  process.exit(1);
}

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DIRECT_URL,
    },
  },
});

const INITIAL_SERVICES = [
  {
    name: "Service 1",
    slug: "service-1",
    description: "Initial catalog entry for Service 1 enquiries.",
  },
  {
    name: "Service 2",
    slug: "service-2",
    description: "Initial catalog entry for Service 2 enquiries.",
  },
  {
    name: "Service 3",
    slug: "service-3",
    description: "Initial catalog entry for Service 3 enquiries.",
  },
] as const;

const INITIAL_PROVIDERS = [
  {
    name: "Provider 1",
    email: "provider1@prowider.test",
    phone: "+10000000001",
    monthlyLeadQuota: 10,
    serviceSlugs: ["service-1", "service-3"],
  },
  {
    name: "Provider 2",
    email: "provider2@prowider.test",
    phone: "+10000000002",
    monthlyLeadQuota: 10,
    serviceSlugs: ["service-1", "service-3"],
  },
  {
    name: "Provider 3",
    email: "provider3@prowider.test",
    phone: "+10000000003",
    monthlyLeadQuota: 10,
    serviceSlugs: ["service-1", "service-3"],
  },
  {
    name: "Provider 4",
    email: "provider4@prowider.test",
    phone: "+10000000004",
    monthlyLeadQuota: 10,
    serviceSlugs: ["service-1", "service-3"],
  },
  {
    name: "Provider 5",
    email: "provider5@prowider.test",
    phone: "+10000000005",
    monthlyLeadQuota: 10,
    serviceSlugs: ["service-2", "service-3"],
  },
  {
    name: "Provider 6",
    email: "provider6@prowider.test",
    phone: "+10000000006",
    monthlyLeadQuota: 10,
    serviceSlugs: ["service-2", "service-3"],
  },
  {
    name: "Provider 7",
    email: "provider7@prowider.test",
    phone: "+10000000007",
    monthlyLeadQuota: 10,
    serviceSlugs: ["service-2", "service-3"],
  },
  {
    name: "Provider 8",
    email: "provider8@prowider.test",
    phone: "+10000000008",
    monthlyLeadQuota: 10,
    serviceSlugs: ["service-2", "service-3"],
  },
] as const;

function getCurrentUtcMonthWindow(referenceDate = new Date()): {
  periodStart: Date;
  periodEnd: Date;
} {
  const year = referenceDate.getUTCFullYear();
  const month = referenceDate.getUTCMonth();

  return {
    periodStart: new Date(Date.UTC(year, month, 1)),
    periodEnd: new Date(Date.UTC(year, month + 1, 0)),
  };
}

async function seed(): Promise<void> {
  const servicesBySlug = new Map<string, string>();

  // 1. Upsert services idempotently using unique slugs.
  for (const serviceData of INITIAL_SERVICES) {
    const service = await prisma.service.upsert({
      where: { slug: serviceData.slug },
      update: {
        name: serviceData.name,
        description: serviceData.description,
      },
      create: {
        name: serviceData.name,
        slug: serviceData.slug,
        description: serviceData.description,
        isActive: true,
      },
    });
    servicesBySlug.set(service.slug, service.id);
  }

  // 2. Ensure exactly one AllocationState record exists per service without resetting existing rotation state.
  for (const serviceId of servicesBySlug.values()) {
    await prisma.allocationState.upsert({
      where: { serviceId },
      update: {},
      create: {
        serviceId,
        lastAssignedProviderId: null,
      },
    });
  }

  // 3. Upsert providers, their service mappings, and current UTC month usage records.
  const { periodStart, periodEnd } = getCurrentUtcMonthWindow();
  let mappingCount = 0;

  for (const providerData of INITIAL_PROVIDERS) {
    const provider = await prisma.provider.upsert({
      where: { email: providerData.email },
      update: {
        name: providerData.name,
        phone: providerData.phone,
        monthlyLeadQuota: providerData.monthlyLeadQuota,
      },
      create: {
        name: providerData.name,
        email: providerData.email,
        phone: providerData.phone,
        isActive: true,
        monthlyLeadQuota: providerData.monthlyLeadQuota,
      },
    });

    for (const serviceSlug of providerData.serviceSlugs) {
      const serviceId = servicesBySlug.get(serviceSlug);
      if (!serviceId) {
        throw new Error(`Expected seeded service slug "${serviceSlug}" not found.`);
      }

      await prisma.providerService.upsert({
        where: {
          providerId_serviceId: {
            providerId: provider.id,
            serviceId,
          },
        },
        update: {},
        create: {
          providerId: provider.id,
          serviceId,
        },
      });
      mappingCount += 1;
    }

    // Preserve any existing allocatedLeadCount on re-runs.
    await prisma.monthlyProviderUsage.upsert({
      where: {
        providerId_periodStart: {
          providerId: provider.id,
          periodStart,
        },
      },
      update: {},
      create: {
        providerId: provider.id,
        periodStart,
        periodEnd,
        allocatedLeadCount: 0,
      },
    });
  }

  console.log(
    `Seed completed: ${INITIAL_SERVICES.length} services, ${INITIAL_PROVIDERS.length} providers, ${mappingCount} provider-service mappings, ${servicesBySlug.size} allocation states, and current month usage initialized (${periodStart.toISOString().slice(0, 10)} to ${periodEnd.toISOString().slice(0, 10)}).`
  );

  // 4. Optional environment-driven admin account provisioning (no hardcoded default password).
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  const adminName = process.env.ADMIN_NAME?.trim() || "Prowider Administrator";

  if (adminEmail && adminPassword) {
    if (adminPassword.length < 12) {
      throw new Error("ADMIN_PASSWORD must be at least 12 characters long.");
    }
    const passwordHash = await hashPassword(adminPassword);
    await prisma.adminUser.upsert({
      where: { email: adminEmail },
      update: {
        name: adminName,
        passwordHash,
        role: UserRole.ADMIN,
        isActive: true,
      },
      create: {
        email: adminEmail,
        name: adminName,
        passwordHash,
        role: UserRole.ADMIN,
        isActive: true,
      },
    });
    console.log("Admin user provisioned from environment configuration.");
  }
}

seed()
  .catch((error: unknown) => {
    console.error("Database seed failed.");
    if (error instanceof Error) {
      console.error(`Error type: ${error.name}`);
    }
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
