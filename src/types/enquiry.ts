import type { LeadStatus } from "@prisma/client";

export interface PublicService {
  id: string;
  name: string;
  slug: string;
  description: string | null;
}

export interface EnquirySubmissionData {
  id: string;
  status: Extract<LeadStatus, "PENDING_ALLOCATION" | "ALLOCATED">;
}

export interface FieldValidationError {
  field: string;
  message: string;
}

export interface ApiSuccessResponse<T> {
  success: true;
  message?: string;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  message: string;
  errors?: FieldValidationError[];
}
