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
    <div className="flex flex-col gap-4">
      {servicesError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger-fg"
        >
          <span>{servicesError}</span>
          <button
            type="button"
            onClick={retryLoadServices}
            disabled={isLoadingServices}
            className="rounded-control border border-danger-border bg-surface px-3 py-1 text-xs font-medium text-danger-fg transition-colors duration-150 hover:bg-danger-bg disabled:opacity-60"
          >
            {isLoadingServices ? "Retrying..." : "Retry"}
          </button>
        </div>
      )}

      {noServicesAvailable && (
        <div
          role="alert"
          className="rounded-card border border-warning-border bg-warning-bg px-4 py-3 text-sm text-warning-fg"
        >
          No services are currently available for enquiries. Please check back
          later.
        </div>
      )}

      {submitSuccess && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col gap-2 rounded-card border border-success-border bg-success-bg p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-success-fg">
              {submitSuccess.message}
            </span>
            <span className="inline-flex items-center rounded-pill border border-success-border bg-surface px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-success-fg">
              {submitSuccess.status === "ALLOCATED" ? "Allocated" : "Pending"}
            </span>
          </div>
          <p className="text-xs text-success-fg tabular-nums">
            Reference{" "}
            <span className="font-mono">{submitSuccess.leadId}</span>
            {submitSuccess.status === "ALLOCATED"
              ? " · Assigned to 3 active providers."
              : " · Queued for allocation."}
          </p>
        </div>
      )}

      {submitError && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-card border border-danger-border bg-danger-bg px-4 py-3 text-sm text-danger-fg"
        >
          {submitError}
        </div>
      )}

      <section className="rounded-card border border-border bg-surface p-5 sm:p-8">
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="customerName"
                className="text-sm font-medium text-text"
              >
                Customer Name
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
                placeholder="e.g. Priya Sharma"
                className="h-11 w-full rounded-control border border-border bg-surface px-3 text-base text-text placeholder:text-text-subtle transition-colors duration-150 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 disabled:bg-surface-subtle disabled:text-text-muted sm:h-10 sm:text-sm"
              />
              {fieldErrors.customerName && (
                <p id="customerName-error" className="text-xs text-danger-fg">
                  {fieldErrors.customerName}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="mobileNumber"
                className="text-sm font-medium text-text"
              >
                Mobile Number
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
                placeholder="10-digit mobile number"
                className="h-11 w-full rounded-control border border-border bg-surface px-3 text-base text-text placeholder:text-text-subtle tabular-nums transition-colors duration-150 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 disabled:bg-surface-subtle disabled:text-text-muted sm:h-10 sm:text-sm"
              />
              {fieldErrors.mobileNumber ? (
                <p id="mobileNumber-error" className="text-xs text-danger-fg">
                  {fieldErrors.mobileNumber}
                </p>
              ) : (
                <p id="mobileNumber-hint" className="text-xs text-text-muted">
                  Indian mobile format (e.g. 9876543210 or +91 98765 43210)
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="city" className="text-sm font-medium text-text">
                City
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
                placeholder="e.g. Bengaluru"
                className="h-11 w-full rounded-control border border-border bg-surface px-3 text-base text-text placeholder:text-text-subtle transition-colors duration-150 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 disabled:bg-surface-subtle disabled:text-text-muted sm:h-10 sm:text-sm"
              />
              {fieldErrors.city && (
                <p id="city-error" className="text-xs text-danger-fg">
                  {fieldErrors.city}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="serviceId"
                className="text-sm font-medium text-text"
              >
                Service Type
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
                className="h-11 w-full rounded-control border border-border bg-surface px-3 text-base text-text transition-colors duration-150 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 disabled:bg-surface-subtle disabled:text-text-muted sm:h-10 sm:text-sm"
              >
                <option value="">Select a service</option>
                {services.map((service) => (
                  <option key={service.id} value={service.id}>
                    {service.name}
                  </option>
                ))}
              </select>
              {fieldErrors.serviceId && (
                <p id="serviceId-error" className="text-xs text-danger-fg">
                  {fieldErrors.serviceId}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="description"
                className="text-sm font-medium text-text"
              >
                Description
              </label>
              <span className="text-xs text-text-muted tabular-nums">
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
                fieldErrors.description
                  ? "description-error"
                  : "description-hint"
              }
              placeholder="Briefly describe the issue, preferred timing, or site details..."
              className="w-full resize-y rounded-control border border-border bg-surface p-3 text-base text-text placeholder:text-text-subtle transition-colors duration-150 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15 disabled:bg-surface-subtle disabled:text-text-muted sm:text-sm"
            />
            {fieldErrors.description ? (
              <p id="description-error" className="text-xs text-danger-fg">
                {fieldErrors.description}
              </p>
            ) : (
              <p id="description-hint" className="text-xs text-text-muted">
                Minimum {ENQUIRY_LIMITS.descriptionMin} characters. One active
                enquiry per mobile number and service.
              </p>
            )}
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={formDisabled}
              aria-busy={isSubmitting}
              className="inline-flex h-11 w-full items-center justify-center rounded-control bg-primary text-sm font-medium text-primary-fg transition-colors duration-150 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-border-strong disabled:text-text-subtle"
            >
              {isSubmitting ? "Submitting..." : "Submit Service Request"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
