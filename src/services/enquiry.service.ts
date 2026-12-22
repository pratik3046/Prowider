import "server-only";
import { LeadStatus, Prisma } from "@prisma/client";
import { getPrismaClient } from "@/lib/prisma";
import { allocateLead } from "@/services/distribution.service";
import { publishRealtimeEventsAsync } from "@/services/realtime-emitter";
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

    // Lead insert has committed: emit minimal non-sensitive creation event asynchronously.
    publishRealtimeEventsAsync([
      {
        type: "lead:created",
        leadId: createdLead.id,
        serviceId: service.id,
        timestamp: new Date().toISOString(),
      },
    ]);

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
        return { ok: false, code: "DUPLICATE_ENQUIRY" };
      }
      if (error.code === "P2003") {
        return { ok: false, code: "SERVICE_NOT_FOUND" };
      }
    }
    throw error;
  }
}
