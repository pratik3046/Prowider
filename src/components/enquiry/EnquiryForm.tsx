"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import type {
  ApiErrorResponse,
  ApiSuccessResponse,
  EnquirySubmissionData,
  PublicService,
} from "@/types/enquiry";
import {
  createEnquirySchema,
  ENQUIRY_LIMITS,
  formatZodIssues,
} from "@/validators/enquiry.schema";

interface EnquiryFormProps {
  initialServices: PublicService[];
  initialLoadError: string | null;
}

interface FormValues {
  customerName: string;
  mobileNumber: string;
  city: string;
  serviceId: string;
  description: string;
}

const EMPTY_FORM: FormValues = {
  customerName: "",
  mobileNumber: "",
  city: "",
  serviceId: "",
  description: "",
};

type FieldName = keyof FormValues;

export function EnquiryForm({
  initialServices,
  initialLoadError,
}: EnquiryFormProps) {
  const [services, setServices] = useState<PublicService[]>(initialServices);
  const [servicesError, setServicesError] = useState<string | null>(
    initialLoadError
  );
  const [isLoadingServices, setIsLoadingServices] = useState(false);

  const [values, setValues] = useState<FormValues>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<FieldName, string>>
  >({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<{
    message: string;
    leadId: string;
    status: EnquirySubmissionData["status"];
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Synchronous guard prevents accidental rapid double submissions before state re-renders.
  const submittingRef = useRef(false);

  async function retryLoadServices() {
    setIsLoadingServices(true);
    setServicesError(null);

    try {
      const response = await fetch("/api/services", {
        method: "GET",
        cache: "no-store",
      });
      const payload = (await response.json()) as
        | ApiSuccessResponse<PublicService[]>
        | ApiErrorResponse;

      if (!response.ok || !payload.success) {
        setServicesError(
          payload.success
            ? "Unable to load available services."
            : payload.message
        );
        return;
      }

      setServices(payload.data);
    } catch {
      setServicesError("Unable to load available services. Please try again.");
    } finally {
      setIsLoadingServices(false);
    }
  }

  function handleChange(
    event: ChangeEvent<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >
  ) {
    const field = event.target.name as FieldName;
    const nextValue = event.target.value;

    setValues((prev) => ({ ...prev, [field]: nextValue }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const updated = { ...prev };
        delete updated[field];
        return updated;
      });
    }
    if (submitError) {
      setSubmitError(null);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (submittingRef.current) {
      return;
    }

    setSubmitError(null);
    setSubmitSuccess(null);

    const parsed = createEnquirySchema.safeParse(values);
    if (!parsed.success) {
      const nextErrors: Partial<Record<FieldName, string>> = {};
      for (const issue of formatZodIssues(parsed.error)) {
        if (issue.field in EMPTY_FORM && !nextErrors[issue.field as FieldName]) {
          nextErrors[issue.field as FieldName] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      setSubmitError("Please fix the highlighted fields before submitting.");
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setFieldErrors({});

    try {
      const response = await fetch("/api/enquiries", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          customerName: values.customerName,
          mobileNumber: values.mobileNumber,
          city: values.city,
          serviceId: values.serviceId,
          description: values.description,
        }),
      });

      let payload:
        | ApiSuccessResponse<EnquirySubmissionData>
        | ApiErrorResponse
        | null = null;

      try {
        payload = (await response.json()) as
          | ApiSuccessResponse<EnquirySubmissionData>
          | ApiErrorResponse;
      } catch {
        payload = null;
      }

      if (!response.ok || !payload || !payload.success) {
        if (payload && !payload.success && payload.errors) {
          const serverErrors: Partial<Record<FieldName, string>> = {};
          for (const issue of payload.errors) {
            if (
              issue.field in EMPTY_FORM &&
              !serverErrors[issue.field as FieldName]
            ) {
              serverErrors[issue.field as FieldName] = issue.message;
            }
          }
          setFieldErrors(serverErrors);
        }

        setSubmitError(
          payload && !payload.success
            ? payload.message
            : "Unable to submit your enquiry right now. Please try again."
        );
        return;
      }

      setValues(EMPTY_FORM);
      setFieldErrors({});
      setSubmitSuccess({
        message:
          payload.message ?? "Your enquiry has been submitted successfully.",
        leadId: payload.data.id,
        status: payload.data.status,
      });
    } catch {
      setSubmitError(
        "A network error occurred while submitting your enquiry. Your entered details have been preserved."
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  const noServicesAvailable = !servicesError && services.length === 0;
  const formDisabled = isSubmitting || Boolean(servicesError) || noServicesAvailable;

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
    >
      {servicesError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <span>{servicesError}</span>
          <button
            type="button"
            onClick={retryLoadServices}
            disabled={isLoadingServices}
            className="rounded-md border border-rose-300 bg-white px-3 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-60"
          >
            {isLoadingServices ? "Retrying..." : "Retry"}
          </button>
        </div>
      )}

      {noServicesAvailable && (
        <div
          role="alert"
          className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          No services are currently available for enquiries. Please check back
          later.
        </div>
      )}

      {submitSuccess && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <p className="font-medium">{submitSuccess.message}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-emerald-800">
            <span>
              Reference ID:{" "}
              <span className="font-mono">{submitSuccess.leadId}</span>
            </span>
            <span>
              Status:{" "}
              <span className="font-medium">
                {submitSuccess.status === "ALLOCATED"
                  ? "Allocated"
                  : "Pending Allocation"}
              </span>
            </span>
          </p>
        </div>
      )}

      {submitError && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {submitError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label
            htmlFor="customerName"
            className="block text-sm font-medium text-slate-700"
          >
            Customer Name <span className="text-rose-600">*</span>
          </label>
          <input
            id="customerName"
            name="customerName"
            type="text"
            autoComplete="name"
            required
            maxLength={ENQUIRY_LIMITS.customerNameMax}
            value={values.customerName}
            onChange={handleChange}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.customerName)}
            aria-describedby={
              fieldErrors.customerName ? "customerName-error" : undefined
            }
            placeholder="Enter your full name"
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 disabled:bg-slate-50 disabled:text-slate-500"
          />
          {fieldErrors.customerName && (
            <p id="customerName-error" className="text-xs text-rose-600">
              {fieldErrors.customerName}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="mobileNumber"
            className="block text-sm font-medium text-slate-700"
          >
            Mobile Number <span className="text-rose-600">*</span>
          </label>
          <input
            id="mobileNumber"
            name="mobileNumber"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            required
            maxLength={25}
            value={values.mobileNumber}
            onChange={handleChange}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.mobileNumber)}
            aria-describedby={
              fieldErrors.mobileNumber
                ? "mobileNumber-error"
                : "mobileNumber-hint"
            }
            placeholder="+91 98765 43210"
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 disabled:bg-slate-50 disabled:text-slate-500"
          />
          {fieldErrors.mobileNumber ? (
            <p id="mobileNumber-error" className="text-xs text-rose-600">
              {fieldErrors.mobileNumber}
            </p>
          ) : (
            <p id="mobileNumber-hint" className="text-xs text-slate-500">
              Indian mobile format (e.g., 9876543210 or +91 98765 43210)
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label
            htmlFor="city"
            className="block text-sm font-medium text-slate-700"
          >
            City <span className="text-rose-600">*</span>
          </label>
          <input
            id="city"
            name="city"
            type="text"
            autoComplete="address-level2"
            required
            maxLength={ENQUIRY_LIMITS.cityMax}
            value={values.city}
            onChange={handleChange}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.city)}
            aria-describedby={fieldErrors.city ? "city-error" : undefined}
            placeholder="Enter your city"
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 disabled:bg-slate-50 disabled:text-slate-500"
          />
          {fieldErrors.city && (
            <p id="city-error" className="text-xs text-rose-600">
              {fieldErrors.city}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="serviceId"
            className="block text-sm font-medium text-slate-700"
          >
            Service Type <span className="text-rose-600">*</span>
          </label>
          <select
            id="serviceId"
            name="serviceId"
            required
            value={values.serviceId}
            onChange={handleChange}
            disabled={formDisabled}
            aria-invalid={Boolean(fieldErrors.serviceId)}
            aria-describedby={
              fieldErrors.serviceId ? "serviceId-error" : undefined
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 disabled:bg-slate-50 disabled:text-slate-500"
          >
            <option value="">Select a service</option>
            {services.map((service) => (
              <option key={service.id} value={service.id}>
                {service.name}
              </option>
            ))}
          </select>
          {fieldErrors.serviceId && (
            <p id="serviceId-error" className="text-xs text-rose-600">
              {fieldErrors.serviceId}
            </p>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="description"
            className="block text-sm font-medium text-slate-700"
          >
            Description of Requirement <span className="text-rose-600">*</span>
          </label>
          <span className="text-xs text-slate-500">
            {values.description.length} / {ENQUIRY_LIMITS.descriptionMax}
          </span>
        </div>
        <textarea
          id="description"
          name="description"
          rows={4}
          required
          maxLength={ENQUIRY_LIMITS.descriptionMax}
          value={values.description}
          onChange={handleChange}
          disabled={isSubmitting}
          aria-invalid={Boolean(fieldErrors.description)}
          aria-describedby={
            fieldErrors.description ? "description-error" : "description-hint"
          }
          placeholder="Briefly describe the service you need..."
          className="w-full resize-y rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 disabled:bg-slate-50 disabled:text-slate-500"
        />
        {fieldErrors.description ? (
          <p id="description-error" className="text-xs text-rose-600">
            {fieldErrors.description}
          </p>
        ) : (
          <p id="description-hint" className="text-xs text-slate-500">
            Minimum {ENQUIRY_LIMITS.descriptionMin} characters.
          </p>
        )}
      </div>

      <div className="flex flex-col-reverse items-stretch justify-between gap-3 pt-2 sm:flex-row sm:items-center">
        <p className="text-xs text-slate-500">
          One active enquiry is allowed per mobile number and service.
        </p>
        <button
          type="submit"
          disabled={formDisabled}
          aria-busy={isSubmitting}
          className="inline-flex items-center justify-center rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/20 disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          {isSubmitting ? "Submitting..." : "Submit Enquiry"}
        </button>
      </div>
    </form>
  );
}
