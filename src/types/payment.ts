import type {
  BillingInterval,
  PaymentStatus,
  SubscriptionStatus,
} from "@prisma/client";

export interface SubscribeResponseData {
  subscription: {
    id: string;
    providerId: string;
    planCode: string;
    planName: string;
    amount: number;
    currency: string;
    billingInterval: BillingInterval;
    status: SubscriptionStatus;
  };
  payment: {
    id: string;
    internalReference: string;
    amount: number;
    currency: string;
    status: PaymentStatus;
    paymentMethod: string;
  };
  simulationMode: true;
}

export interface AdminPaymentListItem {
  id: string;
  internalReference: string;
  externalReference: string | null;
  amount: number;
  currency: string;
  status: PaymentStatus;
  paymentMethod: string;
  webhookEventId: string | null;
  createdAt: string;
  updatedAt: string;
  provider: {
    id: string;
    name: string;
    email: string;
  };
  subscription: {
    id: string;
    planCode: string;
    planName: string;
    billingInterval: BillingInterval;
    status: SubscriptionStatus;
    startDate: string | null;
    expiryDate: string | null;
  };
}

export interface AdminPaymentDetail extends AdminPaymentListItem {
  webhookEvents: Array<{
    id: string;
    eventId: string;
    eventType: string;
    status: string;
    resultMessage: string | null;
    processedAt: string;
  }>;
}
