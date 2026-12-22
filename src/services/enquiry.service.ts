import "server-only";
import { LeadStatus, Prisma } from "@prisma/client";
import { logStructured } from "@/lib/logger";
import { getPrismaClient } from "@/lib/prisma";
import { allocateLead } from "@/services/distribution.service";
import type {
  EnquirySubmissionData,
  PublicService,
} from "@/types/enquiry";
import type { CreateEnquiryInput } from "@/validators/enquiry.schema";

export type CreateEnquiryResult =
  | {
      ok: true;
      message: string;
      data: EnquirySubmissionData;
    }
  | { ok: false; code: "SERVICE_NOT_FOUND" | "DUPLICATE_ENQUIRY" };

/**
 * Returns active services with only the public fields required by the enquiry form.
 */
export async function listActiveServices(): Promise<PublicService[]> {
  const prisma = getPrismaClient();

  return prisma.service.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
    },
  });
}

/**
 * Validates service availability, checks duplicate enquiries, and persists a new lead
 * with status PENDING_ALLOCATION. Expects already-normalized CreateEnquiryInput.
 *
 * Relies on PostgreSQL's unique (mobile_number, service_id) constraint as the
 * authoritative guard against concurrent duplicate submissions.
 */
export async function createEnquiry(
  input: CreateEnquiryInput
): Promise<CreateEnquiryResult> {
  const prisma = getPrismaClient();

  // 1. Verify the referenced service exists and is active.
  const service = await prisma.service.findFirst({
    where: {
      id: input.serviceId,
      isActive: true,
    },
    select: { id: true },
  });

  if (!service) {
    logStructured("warn", "lead.service_not_found", {
      serviceId: input.serviceId,
    });
    return { ok: false, code: "SERVICE_NOT_FOUND" };
  }

  // 2. Application-level duplicate pre-check for fast feedback.
  const existingLead = await prisma.lead.findUnique({
    where: {
      mobileNumber_serviceId: {
        mobileNumber: input.mobileNumber,
        serviceId: service.id,
      },
    },
    select: { id: true },
  });

  if (existingLead) {
    logStructured("info", "lead.duplicate_rejected", {
      serviceId: service.id,
      reason: "APP_PRECHECK",
    });
    return { ok: false, code: "DUPLICATE_ENQUIRY" };
  }

  // 3. Atomic single insert using explicit field selection to prevent mass assignment.
  try {
    const createdLead = await prisma.lead.create({
      data: {
        customerName: input.customerName,
        mobileNumber: input.mobileNumber,
        city: input.city,
        serviceId: service.id,
        description: input.description,
        status: LeadStatus.PENDING_ALLOCATION,
      },
      select: {
        id: true,
        status: true,
      },
    });

    logStructured("info", "lead.created", {
      leadId: createdLead.id,
      serviceId: service.id,
    });

    // Persist the lead first so it is never lost if allocation is unavailable or fails.
    const allocation = await allocateLead(createdLead.id);

    if (allocation.outcome === "ALLOCATED") {
      return {
        ok: true,
        message:
          "Your enquiry has been submitted and assigned to eligible service providers.",
        data: {
          id: createdLead.id,
          status: "ALLOCATED",
        },
      };
    }

    return {
      ok: true,
      message:
        "Your enquiry has been submitted and is pending provider allocation.",
      data: {
        id: createdLead.id,
        status: "PENDING_ALLOCATION",
      },
    };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        logStructured("info", "lead.duplicate_rejected", {
          serviceId: service.id,
          errorCode: "P2002",
        });
        return { ok: false, code: "DUPLICATE_ENQUIRY" };
      }
      if (error.code === "P2003") {
        logStructured("warn", "lead.service_not_found", {
          serviceId: service.id,
          errorCode: "P2003",
        });
        return { ok: false, code: "SERVICE_NOT_FOUND" };
      }
    }
    throw error;
  }
}
