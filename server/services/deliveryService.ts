import { asc, eq, ilike } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { deliveryZones, shippingSettings } from '../../src/db/schema.ts';
import { ensureStorefrontSeed } from '../../database/seed/storefrontSeed.ts';
import { AppError } from '../utils/errors.ts';

export async function getShippingSettings() {
  await ensureStorefrontSeed();
  const rows = await db.select().from(shippingSettings).limit(1);
  return rows[0];
}

export async function updateShippingSettings(data: {
  localCity: string;
  localAreas: string;
  localDeliveryCharge: number;
  localMinOrderAmount: number;
  localFreeDeliveryThreshold: number;
  localEstimatedTime: string;
  nationwideDefaultCharge: number;
  nationwideFreeThreshold: number;
  nationwideEstimatedTime: string;
  codEnabled: boolean;
  storefrontHeadline: string;
  storefrontBannerText: string;
}) {
  await ensureStorefrontSeed();
  const existing = await db.select().from(shippingSettings).limit(1);
  if (existing.length === 0) {
    throw new AppError('Shipping settings record missing.', 500);
  }

  const [updated] = await db
    .update(shippingSettings)
    .set({
      localCity: data.localCity.trim(),
      localAreas: data.localAreas.trim(),
      localDeliveryCharge: data.localDeliveryCharge.toFixed(2),
      localMinOrderAmount: data.localMinOrderAmount.toFixed(2),
      localFreeDeliveryThreshold: data.localFreeDeliveryThreshold.toFixed(2),
      localEstimatedTime: data.localEstimatedTime.trim(),
      nationwideDefaultCharge: data.nationwideDefaultCharge.toFixed(2),
      nationwideFreeThreshold: data.nationwideFreeThreshold.toFixed(2),
      nationwideEstimatedTime: data.nationwideEstimatedTime.trim(),
      codEnabled: data.codEnabled,
      storefrontHeadline: data.storefrontHeadline.trim(),
      storefrontBannerText: data.storefrontBannerText.trim(),
      updatedAt: new Date(),
    })
    .where(eq(shippingSettings.id, existing[0].id))
    .returning();

  return updated;
}

export async function listDeliveryZones(activeOnly = false) {
  await ensureStorefrontSeed();
  if (activeOnly) {
    return db
      .select()
      .from(deliveryZones)
      .where(eq(deliveryZones.isActive, true))
      .orderBy(asc(deliveryZones.deliveryType), asc(deliveryZones.city));
  }
  return db
    .select()
    .from(deliveryZones)
    .orderBy(asc(deliveryZones.deliveryType), asc(deliveryZones.city));
}

export async function createDeliveryZone(data: {
  city: string;
  deliveryType: 'local' | 'nationwide';
  deliveryCharge: number;
  freeDeliveryThreshold?: number | string | null;
  estimatedTime: string;
  courierName: string;
  isActive?: boolean;
}) {
  const existing = await db
    .select({ id: deliveryZones.id })
    .from(deliveryZones)
    .where(ilike(deliveryZones.city, data.city.trim()))
    .limit(1);

  if (existing.length > 0) {
    throw new AppError(`A delivery zone for "${data.city}" already exists.`, 409);
  }

  const freeThreshold =
    data.freeDeliveryThreshold === null ||
    data.freeDeliveryThreshold === undefined ||
    data.freeDeliveryThreshold === ''
      ? null
      : Number(data.freeDeliveryThreshold).toFixed(2);

  const [created] = await db
    .insert(deliveryZones)
    .values({
      city: data.city.trim(),
      deliveryType: data.deliveryType,
      deliveryCharge: data.deliveryCharge.toFixed(2),
      freeDeliveryThreshold: freeThreshold,
      estimatedTime: data.estimatedTime.trim(),
      courierName: data.courierName.trim(),
      isActive: data.isActive ?? true,
    })
    .returning();

  return created;
}

export async function updateDeliveryZone(
  id: string,
  data: {
    city: string;
    deliveryType: 'local' | 'nationwide';
    deliveryCharge: number;
    freeDeliveryThreshold?: number | string | null;
    estimatedTime: string;
    courierName: string;
    isActive?: boolean;
  }
) {
  const existing = await db.select().from(deliveryZones).where(eq(deliveryZones.id, id)).limit(1);
  if (existing.length === 0) {
    throw new AppError('Delivery zone not found.', 404);
  }

  const dup = await db
    .select({ id: deliveryZones.id })
    .from(deliveryZones)
    .where(ilike(deliveryZones.city, data.city.trim()))
    .limit(1);
  if (dup.length > 0 && dup[0].id !== id) {
    throw new AppError(`Another delivery zone already uses "${data.city}".`, 409);
  }

  const freeThreshold =
    data.freeDeliveryThreshold === null ||
    data.freeDeliveryThreshold === undefined ||
    data.freeDeliveryThreshold === ''
      ? null
      : Number(data.freeDeliveryThreshold).toFixed(2);

  const [updated] = await db
    .update(deliveryZones)
    .set({
      city: data.city.trim(),
      deliveryType: data.deliveryType,
      deliveryCharge: data.deliveryCharge.toFixed(2),
      freeDeliveryThreshold: freeThreshold,
      estimatedTime: data.estimatedTime.trim(),
      courierName: data.courierName.trim(),
      isActive: data.isActive ?? existing[0].isActive,
      updatedAt: new Date(),
    })
    .where(eq(deliveryZones.id, id))
    .returning();

  return updated;
}

export async function deleteDeliveryZone(id: string) {
  const deleted = await db
    .delete(deliveryZones)
    .where(eq(deliveryZones.id, id))
    .returning({ id: deliveryZones.id });
  if (deleted.length === 0) {
    throw new AppError('Delivery zone not found.', 404);
  }
  return { deleted: true, id };
}

export async function calculateDeliveryForCity(city: string, subtotalAfterDiscount: number) {
  const settings = await getShippingSettings();
  const normalizedCity = city.trim();

  const matchedZoneRows = await db
    .select()
    .from(deliveryZones)
    .where(ilike(deliveryZones.city, normalizedCity))
    .limit(1);

  const zone = matchedZoneRows[0];
  if (zone && !zone.isActive) {
    throw new AppError(`Online delivery to ${zone.city} is currently paused.`, 400);
  }

  const isLocal =
    zone?.deliveryType === 'local' ||
    normalizedCity.toLowerCase() === settings.localCity.trim().toLowerCase();

  const baseCharge = zone
    ? Number(zone.deliveryCharge)
    : isLocal
      ? Number(settings.localDeliveryCharge)
      : Number(settings.nationwideDefaultCharge);

  const freeThreshold = zone?.freeDeliveryThreshold
    ? Number(zone.freeDeliveryThreshold)
    : isLocal
      ? Number(settings.localFreeDeliveryThreshold)
      : Number(settings.nationwideFreeThreshold);

  const estimatedTime = zone?.estimatedTime
    ? zone.estimatedTime
    : isLocal
      ? settings.localEstimatedTime
      : settings.nationwideEstimatedTime;

  const courierName = zone?.courierName
    ? zone.courierName
    : isLocal
      ? 'StockPilot Express Rider'
      : 'TCS / Leopards Courier';

  const qualifiesFree = freeThreshold > 0 && subtotalAfterDiscount >= freeThreshold;
  const deliveryCharge = qualifiesFree ? 0 : Number(baseCharge.toFixed(2));

  return {
    city: zone?.city || normalizedCity,
    deliveryType: (isLocal ? 'local' : 'nationwide') as 'local' | 'nationwide',
    deliveryCharge,
    baseCharge: Number(baseCharge.toFixed(2)),
    freeDeliveryThreshold: freeThreshold,
    qualifiesFreeDelivery: qualifiesFree,
    estimatedTime,
    courierName,
    minOrderAmount: isLocal ? Number(settings.localMinOrderAmount) : 0,
  };
}
