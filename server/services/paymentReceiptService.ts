import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { onlineOrders, onlineOrderStatusHistory, paymentReceipts } from '../../src/db/schema.ts';
import { AppError } from '../utils/errors.ts';

export const MAX_RECEIPT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const RECEIPT_STORAGE_DIR = path.resolve(process.cwd(), 'storage', 'receipts');

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

const ALLOWED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.pdf']);

export type ReceiptVerificationStatus = 'PENDING_VERIFICATION' | 'APPROVED' | 'REJECTED';

export interface ReceiptDto {
  id: string;
  orderId: string | null;
  paymentMethod: string;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  senderBank: string;
  transactionReference: string;
  verificationStatus: ReceiptVerificationStatus;
  rejectionReason: string;
  reviewedAt: Date | null;
  uploadedAt: Date;
  fileUrl: string;
}

export function toReceiptDto(
  row: typeof paymentReceipts.$inferSelect,
  scope: 'customer' | 'admin'
): ReceiptDto {
  return {
    id: row.id,
    orderId: row.orderId,
    paymentMethod: row.paymentMethod,
    originalFilename: row.originalFilename,
    mimeType: row.mimeType,
    fileSize: row.fileSize,
    senderBank: row.senderBank,
    transactionReference: row.transactionReference,
    verificationStatus: row.verificationStatus as ReceiptVerificationStatus,
    rejectionReason: row.rejectionReason,
    reviewedAt: row.reviewedAt,
    uploadedAt: row.uploadedAt,
    fileUrl:
      scope === 'admin'
        ? `/api/admin/payment-receipts/${row.id}/file`
        : `/api/customer/payment-receipts/${row.id}/file`,
  };
}

function detectMimeFromMagicBytes(buf: Buffer): string | null {
  if (buf.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }

  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp';
  }

  // PDF: %PDF-
  if (
    buf[0] === 0x25 &&
    buf[1] === 0x50 &&
    buf[2] === 0x44 &&
    buf[3] === 0x46 &&
    buf[4] === 0x2d
  ) {
    return 'application/pdf';
  }

  return null;
}

function sanitizeOriginalFilename(rawName: string): string {
  const base = path.basename(rawName || 'receipt').replace(/[\x00-\x1f\x7f<>:"/\\|?*]+/g, '_').trim();
  if (!base) return 'receipt';
  return base.slice(0, 140);
}

function validateReceiptFile(file: {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}) {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    throw new AppError('Please attach a valid non-empty payment receipt file.', 400);
  }
  if (file.buffer.length > MAX_RECEIPT_SIZE_BYTES || file.size > MAX_RECEIPT_SIZE_BYTES) {
    throw new AppError('Receipt file size must be 5 MB or smaller.', 400);
  }

  const normalizedMime = (file.mimetype || '').toLowerCase().trim();
  const mappedMime = normalizedMime === 'image/jpg' ? 'image/jpeg' : normalizedMime;
  const extFromName = path.extname(file.originalname || '').toLowerCase();

  if (!ALLOWED_MIME_TO_EXT[mappedMime]) {
    throw new AppError(
      'Unsupported file format. Please upload a PNG, JPG/JPEG, WebP image, or PDF receipt.',
      400
    );
  }
  if (extFromName && !ALLOWED_EXTENSIONS.has(extFromName)) {
    throw new AppError(
      'Unsupported file extension. Only .png, .jpg, .jpeg, .webp, or .pdf files are accepted.',
      400
    );
  }

  const detectedMime = detectMimeFromMagicBytes(file.buffer);
  if (!detectedMime || detectedMime !== mappedMime) {
    throw new AppError(
      'File contents do not match a valid PNG, JPEG, WebP, or PDF payment receipt.',
      400
    );
  }

  const safeExtension = ALLOWED_MIME_TO_EXT[detectedMime];
  return {
    safeExtension,
    mimeType: detectedMime,
    originalFilename: sanitizeOriginalFilename(file.originalname),
    fileSize: file.buffer.length,
  };
}

function resolveSafeReceiptPath(fileReference: string): string {
  const safeBase = path.basename(fileReference);
  if (!safeBase || safeBase !== fileReference || safeBase.includes('..')) {
    throw new AppError('Invalid receipt file reference.', 400);
  }
  const resolved = path.resolve(RECEIPT_STORAGE_DIR, safeBase);
  if (!resolved.startsWith(`${RECEIPT_STORAGE_DIR}${path.sep}`)) {
    throw new AppError('Invalid receipt file storage path.', 400);
  }
  return resolved;
}

async function persistReceiptBufferToDisk(buffer: Buffer, safeExtension: string): Promise<string> {
  await fs.mkdir(RECEIPT_STORAGE_DIR, { recursive: true });
  const fileReference = `${randomUUID()}${safeExtension}`;
  const fullPath = resolveSafeReceiptPath(fileReference);
  await fs.writeFile(fullPath, buffer, { mode: 0o600 });
  return fileReference;
}

async function removeReceiptFileBestEffort(fileReference: string) {
  try {
    const fullPath = resolveSafeReceiptPath(fileReference);
    await fs.unlink(fullPath);
  } catch {
    // Best-effort cleanup
  }
}

export async function uploadPreCheckoutReceipt(
  customerId: string,
  file: { originalname: string; mimetype: string; size: number; buffer: Buffer },
  metadata?: { senderBank?: string; transactionReference?: string }
): Promise<ReceiptDto> {
  const validated = validateReceiptFile(file);
  const fileReference = await persistReceiptBufferToDisk(file.buffer, validated.safeExtension);

  try {
    const [created] = await db
      .insert(paymentReceipts)
      .values({
        orderId: null,
        customerId,
        paymentMethod: 'Bank Transfer',
        fileReference,
        originalFilename: validated.originalFilename,
        mimeType: validated.mimeType,
        fileSize: validated.fileSize,
        senderBank: (metadata?.senderBank || '').trim().slice(0, 80),
        transactionReference: (metadata?.transactionReference || '').trim().slice(0, 80),
        verificationStatus: 'PENDING_VERIFICATION',
        rejectionReason: '',
      })
      .returning();

    return toReceiptDto(created, 'customer');
  } catch (err) {
    await removeReceiptFileBestEffort(fileReference);
    throw err;
  }
}

export async function uploadCorrectedOrderReceipt(
  customerId: string,
  orderId: string,
  file: { originalname: string; mimetype: string; size: number; buffer: Buffer },
  metadata?: { senderBank?: string; transactionReference?: string }
): Promise<ReceiptDto> {
  const validated = validateReceiptFile(file);
  const fileReference = await persistReceiptBufferToDisk(file.buffer, validated.safeExtension);

  try {
    const created = await db.transaction(async (tx) => {
      const orderRows = await tx
        .select()
        .from(onlineOrders)
        .where(and(eq(onlineOrders.id, orderId), eq(onlineOrders.customerId, customerId)))
        .for('update');

      if (orderRows.length === 0) {
        throw new AppError('Order not found.', 404);
      }

      const order = orderRows[0];
      if (order.paymentMethod !== 'Bank Transfer') {
        throw new AppError('Payment receipts can only be uploaded for Bank Transfer orders.', 400);
      }
      if (order.paymentStatus === 'paid' || order.paymentStatus === 'refunded') {
        throw new AppError('Payment for this order is already finalized.', 400);
      }
      if (
        order.orderStatus === 'Cancelled' ||
        order.orderStatus === 'Rejected' ||
        order.orderStatus === 'Returned'
      ) {
        throw new AppError(`Cannot upload a receipt for a ${order.orderStatus.toLowerCase()} order.`, 400);
      }

      const existingReceipts = await tx
        .select()
        .from(paymentReceipts)
        .where(eq(paymentReceipts.orderId, order.id))
        .orderBy(desc(paymentReceipts.uploadedAt));

      const blockingReceipt = existingReceipts.find(
        (r) =>
          r.verificationStatus === 'PENDING_VERIFICATION' || r.verificationStatus === 'APPROVED'
      );
      if (blockingReceipt) {
        throw new AppError(
          blockingReceipt.verificationStatus === 'APPROVED'
            ? 'This order already has an approved payment receipt.'
            : 'A receipt for this order is already pending verification. Duplicate uploads are not allowed.',
          409
        );
      }

      const cleanBank = (metadata?.senderBank || '').trim().slice(0, 80);
      const cleanRef = (metadata?.transactionReference || '').trim().slice(0, 80);

      const [inserted] = await tx
        .insert(paymentReceipts)
        .values({
          orderId: order.id,
          customerId,
          paymentMethod: 'Bank Transfer',
          fileReference,
          originalFilename: validated.originalFilename,
          mimeType: validated.mimeType,
          fileSize: validated.fileSize,
          senderBank: cleanBank,
          transactionReference: cleanRef,
          verificationStatus: 'PENDING_VERIFICATION',
          rejectionReason: '',
        })
        .returning();

      const combinedRef = [cleanBank, cleanRef].filter(Boolean).join(' · ') || order.paymentProviderReference;

      await tx
        .update(onlineOrders)
        .set({
          paymentStatus: 'PENDING_VERIFICATION',
          paymentProviderReference: combinedRef,
          paymentVerifiedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(onlineOrders.id, order.id));

      await tx.insert(onlineOrderStatusHistory).values({
        orderId: order.id,
        previousStatus: order.orderStatus,
        newStatus: order.orderStatus,
        previousPaymentStatus: order.paymentStatus,
        newPaymentStatus: 'PENDING_VERIFICATION',
        changedByType: 'customer',
        changedById: customerId,
        note: `Customer uploaded corrected Bank Transfer receipt (${validated.originalFilename}); pending admin verification.`,
      });

      return inserted;
    });

    return toReceiptDto(created, 'customer');
  } catch (err) {
    await removeReceiptFileBestEffort(fileReference);
    if (err instanceof AppError) throw err;
    console.error('uploadCorrectedOrderReceipt error:', err);
    throw new AppError('Failed to upload payment receipt. Please try again.', 500, { cause: err });
  }
}

export async function getAuthorizedReceiptFile(params: {
  receiptId: string;
  customerId?: string;
  isAdmin: boolean;
}) {
  const rows = await db
    .select()
    .from(paymentReceipts)
    .where(eq(paymentReceipts.id, params.receiptId))
    .limit(1);

  if (rows.length === 0) {
    throw new AppError('Payment receipt not found.', 404);
  }

  const receipt = rows[0];
  if (!params.isAdmin) {
    if (!params.customerId || receipt.customerId !== params.customerId) {
      throw new AppError('You are not authorized to access this payment receipt.', 403);
    }
  }

  const fullPath = resolveSafeReceiptPath(receipt.fileReference);
  let buffer: Buffer;
  try {
    buffer = await fs.readFile(fullPath);
  } catch {
    throw new AppError('Receipt file is missing from secure storage.', 404);
  }

  return {
    buffer,
    mimeType: receipt.mimeType,
    originalFilename: receipt.originalFilename,
  };
}

export async function reviewOrderPaymentReceipt(
  orderId: string,
  payload: {
    decision: 'approve' | 'reject';
    rejectionReason?: string;
    referenceNote?: string;
  },
  adminId: string
) {
  const cleanReason = (payload.rejectionReason || '').trim();
  if (payload.decision === 'reject' && cleanReason.length < 3) {
    throw new AppError('Please provide a clear rejection reason (at least 3 characters).', 400);
  }

  return db.transaction(async (tx) => {
    const orderRows = await tx
      .select()
      .from(onlineOrders)
      .where(eq(onlineOrders.id, orderId))
      .for('update');

    if (orderRows.length === 0) {
      throw new AppError('Online order not found.', 404);
    }

    const order = orderRows[0];
    if (order.paymentMethod !== 'Bank Transfer') {
      throw new AppError('Receipt verification is only applicable to Bank Transfer orders.', 400);
    }

    const receipts = await tx
      .select()
      .from(paymentReceipts)
      .where(eq(paymentReceipts.orderId, order.id))
      .orderBy(desc(paymentReceipts.uploadedAt))
      .for('update');

    if (receipts.length === 0) {
      throw new AppError('No Bank Transfer receipt has been uploaded for this order.', 400);
    }

    const latestReceipt = receipts[0];
    if (latestReceipt.verificationStatus !== 'PENDING_VERIFICATION') {
      throw new AppError(
        `Latest payment receipt has already been ${latestReceipt.verificationStatus.toLowerCase()}.`,
        400
      );
    }

    const now = new Date();

    if (payload.decision === 'approve') {
      if (order.orderStatus === 'Cancelled' || order.orderStatus === 'Rejected') {
        throw new AppError('Cancelled or rejected orders cannot have payments marked as Paid.', 400);
      }

      const [updatedReceipt] = await tx
        .update(paymentReceipts)
        .set({
          verificationStatus: 'APPROVED',
          rejectionReason: '',
          reviewedBy: adminId,
          reviewedAt: now,
          updatedAt: now,
        })
        .where(eq(paymentReceipts.id, latestReceipt.id))
        .returning();

      const nextProviderRef =
        (payload.referenceNote || '').trim() ||
        order.paymentProviderReference ||
        [latestReceipt.senderBank, latestReceipt.transactionReference].filter(Boolean).join(' · ') ||
        `BANK-VERIFIED-${order.orderNumber}`;

      const nextOrderStatus = order.orderStatus === 'Pending' ? 'Confirmed' : order.orderStatus;

      const [updatedOrder] = await tx
        .update(onlineOrders)
        .set({
          paymentStatus: 'paid',
          paymentProviderReference: nextProviderRef,
          paymentVerifiedAt: now,
          orderStatus: nextOrderStatus,
          confirmedAt: nextOrderStatus === 'Confirmed' && !order.confirmedAt ? now : order.confirmedAt,
          updatedAt: now,
        })
        .where(eq(onlineOrders.id, order.id))
        .returning();

      await tx.insert(onlineOrderStatusHistory).values({
        orderId: order.id,
        previousStatus: order.orderStatus,
        newStatus: nextOrderStatus,
        previousPaymentStatus: order.paymentStatus,
        newPaymentStatus: 'paid',
        changedByType: 'admin',
        changedById: adminId,
        note: `Bank Transfer receipt verified and approved (${latestReceipt.originalFilename}). Ref: ${nextProviderRef}`,
      });

      return {
        order: updatedOrder,
        receipt: toReceiptDto(updatedReceipt, 'admin'),
      };
    }

    // Reject flow
    const [updatedReceipt] = await tx
      .update(paymentReceipts)
      .set({
        verificationStatus: 'REJECTED',
        rejectionReason: cleanReason,
        reviewedBy: adminId,
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(paymentReceipts.id, latestReceipt.id))
      .returning();

    const [updatedOrder] = await tx
      .update(onlineOrders)
      .set({
        paymentStatus: 'rejected',
        paymentVerifiedAt: null,
        updatedAt: now,
      })
      .where(eq(onlineOrders.id, order.id))
      .returning();

    await tx.insert(onlineOrderStatusHistory).values({
      orderId: order.id,
      previousStatus: order.orderStatus,
      newStatus: order.orderStatus,
      previousPaymentStatus: order.paymentStatus,
      newPaymentStatus: 'rejected',
      changedByType: 'admin',
      changedById: adminId,
      note: `Bank Transfer receipt rejected by admin: ${cleanReason}`,
    });

    return {
      order: updatedOrder,
      receipt: toReceiptDto(updatedReceipt, 'admin'),
    };
  });
}
