import type { Metadata } from "next";
import { LeadsTableClient } from "@/components/admin/LeadsTableClient";
import {
  getAdminLeads,
  getLeadFilterOptions,
} from "@/services/admin.service";
import {
  ADMIN_LEADS_DEFAULT_PAGE_SIZE,
  adminLeadsQuerySchema,
} from "@/validators/admin.schema";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Leads | Prowider Admin",
};

export default async function AdminLeadsPage() {
  const initialQuery = adminLeadsQuerySchema.parse({
    sort: "newest",
    page: 1,
    pageSize: ADMIN_LEADS_DEFAULT_PAGE_SIZE,
  });

  const [initialData, filterOptions] = await Promise.all([
    getAdminLeads(initialQuery),
    getLeadFilterOptions(),
  ]);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Lead Management
        </h1>
        <p className="text-sm text-slate-600">
          Search, filter, and inspect submitted enquiries, assigned providers,
          and recorded allocation reasons.
        </p>
      </div>

      <LeadsTableClient
        initialData={initialData}
        filterOptions={filterOptions}
      />
    </div>
  );
}
