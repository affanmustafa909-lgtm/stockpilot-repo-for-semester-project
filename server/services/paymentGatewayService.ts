import { AppError } from '../utils/errors.ts';

export type PaymentProviderId = 'cod' | 'bank_transfer';

export type OnlinePaymentMethod = 'COD' | 'Bank Transfer';

export const BANK_TRANSFER_DETAILS = {
  bankName: 'Meezan Bank Ltd',
  accountTitle: 'StockPilot General Store',
  accountNumber: '02810104829103',
  iban: 'PK42MEZN0002810104829103',
  raastId: '03079800829',
  instructions:
    'Transfer the exact payable total via your banking app, IBAN, or Raast ID, save a screenshot or PDF of the confirmation receipt, and upload it in the next checkout step for store verification.',
} as const;

export interface PaymentGatewayOption {
  id: PaymentProviderId;
  method: OnlinePaymentMethod;
  label: string;
  configured: boolean;
  isSimulation: boolean;
  instantOnlineSettlement: boolean;
  statusNote: string;
}

export interface CheckoutPaymentDetailsInput {
  mode?: 'manual';
  receiptId?: string;
  bankName?: string;
  accountTitle?: string;
  referenceNumber?: string;
}

export interface CheckoutPaymentExecutionResult {
  paymentStatus: 'unpaid' | 'PENDING_VERIFICATION' | 'paid';
  providerReference: string;
  verifiedAt: Date | null;
  changedByType: 'customer' | 'gateway';
  historyNote: string;
}

export interface GatewayWebhookVerification {
  valid: boolean;
  orderNumber: string;
  providerReference: string;
  amountPkr: number;
  settled: boolean;
}

export interface PaymentGatewayAdapter {
  readonly providerId: string;
  isConfigured(): boolean;
  verifyWebhook(
    payload: Record<string, unknown>,
    signatureHeader?: string
  ): GatewayWebhookVerification;
}

export function mapPaymentMethodToProvider(method: OnlinePaymentMethod): PaymentProviderId {
  return method === 'Bank Transfer' ? 'bank_transfer' : 'cod';
}

export function getPaymentGatewayOptions(codEnabled: boolean): PaymentGatewayOption[] {
  return [
    {
      id: 'cod',
      method: 'COD',
      label: 'Cash on Delivery (COD)',
      configured: codEnabled,
      isSimulation: false,
      instantOnlineSettlement: false,
      statusNote: codEnabled
        ? 'Pay cash to the rider upon parcel arrival. Order remains Unpaid until cash is collected.'
        : 'Temporarily disabled by store administration.',
    },
    {
      id: 'bank_transfer',
      method: 'Bank Transfer',
      label: 'Bank / Raast Transfer',
      configured: true,
      isSimulation: false,
      instantOnlineSettlement: false,
      statusNote:
        'Transfer to our Meezan Bank / Raast account and upload your transfer receipt screenshot or PDF on the next step for verification.',
    },
  ];
}

export function executeCheckoutPayment(params: {
  method: OnlinePaymentMethod;
  orderNumber: string;
  amountPkr: number;
  customerPhone: string;
  customerEmail: string;
  details?: CheckoutPaymentDetailsInput;
}): CheckoutPaymentExecutionResult {
  const details = params.details || {};

  if (params.method === 'COD') {
    return {
      paymentStatus: 'unpaid',
      providerReference: '',
      verifiedAt: null,
      changedByType: 'customer',
      historyNote:
        'Order placed via Cash on Delivery (Unpaid until cash collected); stock reserved.',
    };
  }

  if (params.method === 'Bank Transfer') {
    if (!details.receiptId || !details.receiptId.trim()) {
      throw new AppError(
        'Payment receipt upload is required before confirming a Bank / Raast Transfer order.',
        400
      );
    }
    const bankLabel = details.bankName?.trim() || '';
    const ref = details.referenceNumber?.trim() || '';
    const combinedRef = [bankLabel, ref].filter(Boolean).join(' · ');
    return {
      paymentStatus: 'PENDING_VERIFICATION',
      providerReference: combinedRef,
      verifiedAt: null,
      changedByType: 'customer',
      historyNote: combinedRef
        ? `Order placed via Bank / Raast Transfer (${combinedRef}) with uploaded receipt; pending admin verification.`
        : 'Order placed via Bank / Raast Transfer with uploaded receipt; pending admin verification.',
    };
  }

  throw new AppError(
    'Unsupported payment method. Only Cash on Delivery (COD) and Bank / Raast Transfer are available.',
    400
  );
}

export function getGatewayAdapter(_provider: string): PaymentGatewayAdapter | null {
  return null;
}
