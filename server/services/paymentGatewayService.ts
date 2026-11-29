import { createHmac, timingSafeEqual } from 'node:crypto';
import { AppError } from '../utils/errors.ts';

export type PaymentProviderId = 'cod' | 'bank_transfer' | 'jazzcash' | 'easypaisa';

export interface PaymentGatewayOption {
  id: PaymentProviderId;
  method: 'COD' | 'Bank Transfer' | 'JazzCash' | 'Easypaisa';
  label: string;
  configured: boolean;
  instantOnlineSettlement: boolean;
  statusNote: string;
}

export interface PaymentIntentRequest {
  orderId: string;
  orderNumber: string;
  amountPkr: number;
  customerPhone: string;
  customerEmail: string;
}

export interface PaymentIntentResult {
  provider: PaymentProviderId;
  configured: boolean;
  requiresManualVerification: boolean;
  gatewayReference: string;
  redirectUrl: string | null;
  statusMessage: string;
}

export interface GatewayWebhookVerification {
  valid: boolean;
  orderNumber: string;
  providerReference: string;
  amountPkr: number;
  settled: boolean;
}

export interface PaymentGatewayAdapter {
  readonly providerId: Exclude<PaymentProviderId, 'cod' | 'bank_transfer'>;
  isConfigured(): boolean;
  createPaymentIntent(req: PaymentIntentRequest): PaymentIntentResult;
  verifyWebhook(payload: Record<string, unknown>, signatureHeader?: string): GatewayWebhookVerification;
}

class JazzCashGatewayAdapter implements PaymentGatewayAdapter {
  readonly providerId = 'jazzcash' as const;

  private getCredentials() {
    const merchantId = (process.env.JAZZCASH_MERCHANT_ID || '').trim();
    const password = (process.env.JAZZCASH_PASSWORD || '').trim();
    const integritySalt = (process.env.JAZZCASH_INTEGRITY_SALT || '').trim();
    return { merchantId, password, integritySalt };
  }

  isConfigured(): boolean {
    const { merchantId, password, integritySalt } = this.getCredentials();
    return Boolean(merchantId && password && integritySalt);
  }

  createPaymentIntent(req: PaymentIntentRequest): PaymentIntentResult {
    if (!this.isConfigured()) {
      return {
        provider: 'jazzcash',
        configured: false,
        requiresManualVerification: true,
        gatewayReference: '',
        redirectUrl: null,
        statusMessage:
          'JazzCash online checkout requires merchant credentials. Order stays Unpaid until verified by store administration.',
      };
    }

    const txnRef = `JC-${req.orderNumber}-${Date.now()}`;
    return {
      provider: 'jazzcash',
      configured: true,
      requiresManualVerification: false,
      gatewayReference: txnRef,
      redirectUrl: null,
      statusMessage: 'JazzCash payment intent initialized and awaiting signed gateway callback.',
    };
  }

  verifyWebhook(payload: Record<string, unknown>, signatureHeader?: string): GatewayWebhookVerification {
    const { integritySalt } = this.getCredentials();
    if (!integritySalt) {
      throw new AppError('JazzCash merchant integrity salt is not configured.', 503);
    }

    const receivedHash = String(signatureHeader || payload.pp_SecureHash || '').trim().toLowerCase();
    const orderNumber = String(payload.pp_BillReference || payload.orderNumber || '').trim();
    const providerReference = String(payload.pp_TxnRefNo || payload.transactionId || '').trim();
    const rawAmount = Number(payload.pp_Amount || 0);
    const amountPkr = rawAmount > 0 ? Number((rawAmount / 100).toFixed(2)) : 0;
    const responseCode = String(payload.pp_ResponseCode || '').trim();

    if (!receivedHash || !orderNumber || !providerReference) {
      throw new AppError('Incomplete JazzCash webhook payload.', 400);
    }

    const sortedKeys = Object.keys(payload)
      .filter((k) => k !== 'pp_SecureHash' && payload[k] !== undefined && payload[k] !== null && payload[k] !== '')
      .sort();
    const hashString = `${integritySalt}&${sortedKeys.map((k) => String(payload[k])).join('&')}`;
    const expectedHash = createHmac('sha256', integritySalt).update(hashString).digest('hex').toLowerCase();

    const providedBuf = Buffer.from(receivedHash, 'utf8');
    const expectedBuf = Buffer.from(expectedHash, 'utf8');
    const valid = providedBuf.length === expectedBuf.length && timingSafeEqual(providedBuf, expectedBuf);

    return {
      valid,
      orderNumber,
      providerReference,
      amountPkr,
      settled: valid && responseCode === '000',
    };
  }
}

class EasypaisaGatewayAdapter implements PaymentGatewayAdapter {
  readonly providerId = 'easypaisa' as const;

  private getCredentials() {
    const storeId = (process.env.EASYPAISA_STORE_ID || '').trim();
    const hashKey = (process.env.EASYPAISA_HASH_KEY || '').trim();
    return { storeId, hashKey };
  }

  isConfigured(): boolean {
    const { storeId, hashKey } = this.getCredentials();
    return Boolean(storeId && hashKey);
  }

  createPaymentIntent(req: PaymentIntentRequest): PaymentIntentResult {
    if (!this.isConfigured()) {
      return {
        provider: 'easypaisa',
        configured: false,
        requiresManualVerification: true,
        gatewayReference: '',
        redirectUrl: null,
        statusMessage:
          'Easypaisa gateway credentials are not configured. Order stays Unpaid until verified by store administration.',
      };
    }

    const txnRef = `EP-${req.orderNumber}-${Date.now()}`;
    return {
      provider: 'easypaisa',
      configured: true,
      requiresManualVerification: false,
      gatewayReference: txnRef,
      redirectUrl: null,
      statusMessage: 'Easypaisa payment intent initialized and awaiting signed gateway callback.',
    };
  }

  verifyWebhook(payload: Record<string, unknown>, signatureHeader?: string): GatewayWebhookVerification {
    const { hashKey } = this.getCredentials();
    if (!hashKey) {
      throw new AppError('Easypaisa merchant hash key is not configured.', 503);
    }

    const receivedHash = String(signatureHeader || payload.encryptedHashRequest || '').trim().toLowerCase();
    const orderNumber = String(payload.orderRefNum || payload.orderNumber || '').trim();
    const providerReference = String(payload.transactionId || payload.paymentToken || '').trim();
    const amountPkr = Number(payload.transactionAmount || 0);
    const statusCode = String(payload.transactionStatus || '').trim().toUpperCase();

    if (!receivedHash || !orderNumber || !providerReference) {
      throw new AppError('Incomplete Easypaisa webhook payload.', 400);
    }

    const canonical = `${orderNumber}&${amountPkr.toFixed(2)}&${providerReference}&${statusCode}`;
    const expectedHash = createHmac('sha256', hashKey).update(canonical).digest('hex').toLowerCase();

    const providedBuf = Buffer.from(receivedHash, 'utf8');
    const expectedBuf = Buffer.from(expectedHash, 'utf8');
    const valid = providedBuf.length === expectedBuf.length && timingSafeEqual(providedBuf, expectedBuf);

    return {
      valid,
      orderNumber,
      providerReference,
      amountPkr,
      settled: valid && (statusCode === 'PAID' || statusCode === 'SUCCESS'),
    };
  }
}

const jazzCashAdapter = new JazzCashGatewayAdapter();
const easypaisaAdapter = new EasypaisaGatewayAdapter();

export function mapPaymentMethodToProvider(
  method: 'COD' | 'JazzCash' | 'Easypaisa' | 'Bank Transfer'
): PaymentProviderId {
  switch (method) {
    case 'JazzCash':
      return 'jazzcash';
    case 'Easypaisa':
      return 'easypaisa';
    case 'Bank Transfer':
      return 'bank_transfer';
    default:
      return 'cod';
  }
}

export function getPaymentGatewayOptions(codEnabled: boolean): PaymentGatewayOption[] {
  return [
    {
      id: 'cod',
      method: 'COD',
      label: 'Cash on Delivery (COD)',
      configured: codEnabled,
      instantOnlineSettlement: false,
      statusNote: codEnabled
        ? 'Pay cash to the rider upon parcel arrival. Order remains Unpaid until cash is collected and settled.'
        : 'Temporarily disabled by store administration.',
    },
    {
      id: 'bank_transfer',
      method: 'Bank Transfer',
      label: 'Bank / Raast Transfer',
      configured: true,
      instantOnlineSettlement: false,
      statusNote: 'Transfer manually via Raast/IBAN; order stays Unpaid until admin verifies receipt.',
    },
    {
      id: 'jazzcash',
      method: 'JazzCash',
      label: 'JazzCash Mobile Wallet',
      configured: jazzCashAdapter.isConfigured(),
      instantOnlineSettlement: jazzCashAdapter.isConfigured(),
      statusNote: jazzCashAdapter.isConfigured()
        ? 'Verified JazzCash merchant checkout enabled.'
        : 'Integration ready for merchant credentials (not simulated; manual verification required if selected).',
    },
    {
      id: 'easypaisa',
      method: 'Easypaisa',
      label: 'Easypaisa Mobile Wallet',
      configured: easypaisaAdapter.isConfigured(),
      instantOnlineSettlement: easypaisaAdapter.isConfigured(),
      statusNote: easypaisaAdapter.isConfigured()
        ? 'Verified Easypaisa merchant checkout enabled.'
        : 'Integration ready for merchant credentials (not simulated; manual verification required if selected).',
    },
  ];
}

export function getGatewayAdapter(provider: string): PaymentGatewayAdapter | null {
  if (provider === 'jazzcash') return jazzCashAdapter;
  if (provider === 'easypaisa') return easypaisaAdapter;
  return null;
}
