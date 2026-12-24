export interface Page<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
  first?: boolean;
  last?: boolean;
  empty?: boolean;
}

export type ProductType = "PHYSICAL" | "VIRTUAL" | "EXTERNAL" | "SUBSCRIPTION";
export type ProductStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
export type PricingType = "FIXED" | "INQUIRY";
export type OrderStatus = "OPEN" | "ARCHIVED" | "CANCELLED";
export type PaymentStatus =
  | "PENDING"
  | "AUTHORIZING"
  | "PAID"
  | "REFUNDED"
  | "FAILED"
  | "EXPIRED"
  | "CANCELLED";
export type FulfillmentStatus = "PENDING" | "PROCESSING" | "FULFILLED";
export type RefundStatus = "NONE" | "REQUESTED" | "PARTIAL" | "FULL";
export type CustomerStatus = "ACTIVE" | "BLOCKED";
export type CustomerType = "USER" | "GUEST";
export type CalculationType = "AMOUNT" | "PERCENTAGE";
export type DiscountScope = "ALL" | "QUALIFYING_ITEMS";
export type DiscountApplication = "AUTOMATIC" | "CODE";

export interface SpecDefinitionValue {
  value: string;
}

export interface SpecDefinition {
  id?: string;
  name: string;
  usedForSku?: boolean;
  values?: SpecDefinitionValue[];
}

export interface SpecValue {
  specId?: string;
  name?: string;
  value: string;
}

export interface ProductVariant {
  id?: number;
  productId?: number;
  specValues?: SpecValue[];
  price?: number;
  originalPrice?: number;
  pricingType?: PricingType;
  trackInventory?: boolean;
  stock?: number;
  maxPerOrder?: number;
  maxPerUser?: number;
  skuCode?: string;
  barcode?: string;
  shippingRequired?: boolean;
  weightG?: number;
  lengthMm?: number;
  widthMm?: number;
  heightMm?: number;
  imageUrl?: string;
  status?: ProductStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductTagSummary {
  id: number;
  name: string;
  slug: string;
}

export type ProductTagUsage = "ALL" | "USED" | "UNUSED";

export interface ProductTag extends ProductTagSummary {
  productCount: number;
  publishedProductCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductTagRequest {
  name: string;
  slug: string;
}

export interface ProductTagUpdateRequest {
  name: string;
}

export interface Product {
  id: number;
  handle?: string;
  permalink?: string;
  title: string;
  description?: string;
  coverImageUrl?: string;
  productType: ProductType;
  specDefinition?: SpecDefinition[];
  categoryId?: number;
  shippingProfileId?: number;
  relatedProductIds?: number[];
  status: ProductStatus;
  externalLinkUrl?: string;
  externalLinkButtonText?: string;
  createdAt?: string;
  updatedAt?: string;
  content?: string;
  images?: string[];
  tags?: ProductTagSummary[];
  productVariants?: ProductVariant[];
  minPrice?: number;
  maxPrice?: number;
  minOriginalPrice?: number;
  maxOriginalPrice?: number;
}

export interface ProductRequest {
  title: string;
  productType: ProductType;
  status: ProductStatus;
  handle?: string;
  description?: string;
  categoryId?: number;
  externalLinkUrl?: string;
  externalLinkButtonText?: string;
  content?: string;
  images?: string[];
  specDefinition?: SpecDefinition[];
  productVariants?: ProductVariant[];
  tagIds?: number[];
}

export interface ProductRelatedProductsRequest {
  productIds: number[];
  bidirectional?: boolean;
}

export interface ProductShippingProfileRequest {
  shippingProfileId: number | null;
}

export interface ProductBulkStatusRequest {
  ids: number[];
  status: ProductStatus;
}

export interface ProductBulkResult {
  succeeded: number[];
  failed: Array<{
    id: number;
    reason?: string;
  }>;
}

export interface ProductCategory {
  id: number;
  name: string;
  slug: string;
  description?: string;
  image?: string;
  parentId?: number;
  sortOrder?: number;
  children?: ProductCategory[];
  createdAt?: string;
  updatedAt?: string;
}

export interface ProductCategoryRequest {
  name: string;
  slug: string;
  description?: string;
  image?: string;
  parentId?: number;
}

export interface ProductCategoryPositionRequest {
  parentId: number | null;
  beforeId?: number | null;
}

export interface ProductShippingProfileBatchResponse {
  affectedCount: number;
}

export type ShippingBillingType = "FLAT" | "BY_ITEM" | "BY_WEIGHT";

export interface ShippingZone {
  id?: number;
  name?: string;
  description?: string;
  provinceCodes?: string[];
  billingType?: ShippingBillingType;
  firstUnit?: number;
  firstPrice?: number;
  additionalUnit?: number;
  additionalPrice?: number;
}

export interface ShippingProfile {
  id: number;
  name: string;
  description?: string;
  isDefault?: boolean;
  productCount?: number;
  createdAt?: string;
  updatedAt?: string;
  shippingZones: ShippingZone[];
}

export interface ShippingProfileRequest {
  name: string;
  description?: string;
  isDefault?: boolean;
  shippingZones: ShippingZone[];
}

export interface OrderItem {
  id: number;
  productVariantId?: number;
  productId?: number;
  quantity: number;
  refundedQuantity?: number;
  fulfilledQuantity?: number;
  unitPrice?: number;
  subtotal?: number;
  discountAmount?: number;
  itemTitle?: string;
  itemImageUrl?: string;
  subscriptionMetadata?: Record<string, unknown> | null;
}

export interface OrderShippingAddress {
  firstName?: string;
  lastName?: string;
  contactPhone?: string;
  province?: string;
  city?: string;
  district?: string;
  streetAddress?: string;
  postalCode?: string;
}

export interface ShippingFeeDetail {
  shippingProfileId?: number;
  shippingProfileName?: string;
  shippingZoneId?: number;
  shippingZoneName?: string;
  shippingFee?: number;
}

export interface Customer {
  id: number;
  userId?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  avatar?: string;
  phone?: string;
  note?: string;
  tags?: string[];
  acceptsMarketing?: boolean;
  ordersCount?: number;
  totalSpent?: number;
  type?: CustomerType;
  status?: CustomerStatus;
  createdAt?: string;
  lastOrderAt?: string;
  lastSeenAt?: string;
}

export interface Order {
  id: number;
  orderCode?: string;
  customerId?: number;
  totalAmount?: number;
  subtotalAmount?: number;
  discountAmount?: number;
  shippingAmount?: number;
  shippingDetails?: ShippingFeeDetail[];
  payableAmount?: number;
  paidAmount?: number;
  status: OrderStatus;
  paymentStatus?: PaymentStatus;
  fulfillmentStatus?: FulfillmentStatus;
  refundStatus?: RefundStatus;
  customerNotes?: string;
  ipAddress?: string;
  shippingAddress?: OrderShippingAddress;
  items?: OrderItem[];
  customer?: Customer;
  discountCode?: string;
  discountName?: string;
  couponDiscountAmount?: number;
  paidAt?: string;
  refundDeadlineAt?: string;
  canRequestRefund?: boolean;
  fulfilledAt?: string;
  autoConfirmAt?: string;
  confirmAt?: string;
  deliveredAt?: string;
  expireAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface OrderCreateItem {
  productVariantId: number;
  quantity: number;
  customPrice: number;
  subscriptionTrial?: boolean;
}

export interface OrderCreateRequest {
  username: string;
  items: OrderCreateItem[];
  customerNotes?: string;
  trackInventory?: boolean;
}

export interface FulfillmentItemRequest {
  orderItemId: number;
  quantity: number;
}

export interface FulfillmentLabelRequest {
  carrier?: string;
  carrierCode?: string;
  trackingNumber?: string;
  trackingUrl?: string;
  labelUrl?: string;
}

export type ManualMarkPaymentMethod = "MANUAL" | "CASH_ON_DELIVERY";

export interface MarkOrderAsPaidRequest {
  paymentMethod: ManualMarkPaymentMethod;
}

export interface FulfillmentRequest {
  provider?: "MANUAL" | "VIRTUAL";
  items: FulfillmentItemRequest[];
  labels?: FulfillmentLabelRequest[];
}

export type RefundRecordStatus =
  | "REQUESTED"
  | "APPROVED"
  | "REJECTED"
  | "PROCESSING"
  | "COMPLETED"
  | "FAILED";

export interface OrderRefund {
  id: number;
  refundCode?: string;
  orderId?: number;
  orderCode?: string;
  customerId?: number;
  totalAmount?: number;
  status: RefundRecordStatus;
  reason?: string;
  adminNotes?: string;
  requestedAt?: string;
  completedAt?: string;
}

export type FulfillmentRecordStatus =
  | "PENDING"
  | "READY"
  | "PROCESSING"
  | "SHIPPED"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

export type FulfillmentType = "SHIPPING" | "PICKUP" | "LOCAL_DELIVERY" | "VIRTUAL";

export type FulfillmentLabelStatus = "PENDING" | "SHIPPED" | "DELIVERED" | "CANCELED";

export type ShipmentTrackingStatus =
  | "PENDING"
  | "PICKED_UP"
  | "IN_TRANSIT"
  | "DELIVERED"
  | "EXCEPTION";

export interface FulfillmentItem {
  quantity: number;
  instructions?: string;
  digitalResources?: unknown[];
  cdks?: unknown[];
}

export interface OrderFulfillmentLabel {
  id: number;
  carrier?: string;
  carrierCode?: string;
  trackingNumber?: string;
  trackingUrl?: string;
  labelUrl?: string;
  status?: FulfillmentLabelStatus;
  trackingStatus?: ShipmentTrackingStatus;
  trackingEventAt?: string;
  trackingProvider?: string;
  trackingSyncedAt?: string;
  shippedAt?: string;
  deliveredAt?: string;
  canceledAt?: string;
}

export interface OrderFulfillment {
  id: number;
  orderId?: number;
  type?: FulfillmentType;
  status: FulfillmentRecordStatus;
  failureMessage?: string;
  retryCount?: number;
  nextRetryAt?: string;
  items?: FulfillmentItem[];
  labels?: OrderFulfillmentLabel[];
  processedAt?: string;
  completedAt?: string;
  updatedAt?: string;
}

export interface TrackingEvent {
  status: ShipmentTrackingStatus;
  description: string;
  location?: string;
  occurredAt?: string;
}

export interface ShipmentTracking {
  fulfillmentId?: number;
  labelId?: number;
  carrier?: string;
  carrierCode?: string;
  trackingNumber?: string;
  trackingUrl?: string;
  status?: ShipmentTrackingStatus;
  labelStatus?: FulfillmentLabelStatus;
  eventAt?: string;
  deliveredAt?: string;
  syncedAt?: string;
  degraded: boolean;
  events?: TrackingEvent[];
}

export interface OrderLogistics {
  orderCode?: string;
  status?: ShipmentTrackingStatus;
  updatedAt?: string;
  degraded: boolean;
  shipments?: ShipmentTracking[];
}

export interface Carrier {
  code: string;
  name: string;
  trackingUrlTemplate?: string;
}

export interface PaymentMethodSummary {
  id?: number;
  provider?: string;
  icon?: string;
  providerDisplayName?: string;
  providerIconUrl?: string;
  scene?: string;
  name?: string;
  enabled?: boolean;
}

export type PaymentSessionStatus =
  | "PENDING"
  | "AUTHORIZED"
  | "SUCCESS"
  | "FAILED"
  | "EXPIRED"
  | "CANCELLED";

export interface PaymentSession {
  id: number;
  sessionCode?: string;
  orderId?: number;
  paymentMethodId?: number;
  amount?: number;
  status?: PaymentSessionStatus;
  gatewayTradeNo?: string;
  expireAt?: string;
  paidAt?: string;
  createdAt?: string;
  updatedAt?: string;
  paymentMethod?: PaymentMethodSummary;
  manualPaymentMethod?: ManualMarkPaymentMethod;
  operator?: string;
}

export interface PaymentSessionDiagnostic {
  id: number;
  sessionCode?: string;
  gatewayPayload?: string;
  gatewayNotifyPayload?: string;
}

export interface OrderTimelineEntry {
  id: number;
  orderId?: number;
  action?: string;
  category?: string;
  statusBefore?: string;
  statusAfter?: string;
  message?: string;
  payload?: string;
  operator?: string;
  createdAt?: string;
}

export interface FulfillmentReportItem {
  orderItemId: number;
  quantity: number;
  deliveryMessage?: string;
}

export interface FulfillmentReportRequest {
  items?: FulfillmentReportItem[];
  externalReference?: string;
  deliveryMessage?: string;
  internalNote?: string;
}

export interface FulfillmentReportResponse {
  orderId: number;
  orderCode?: string;
  fulfillmentStatus?: FulfillmentStatus;
  items?: Array<{
    orderItemId: number;
    quantity: number;
    appliedQuantity: number;
    fulfilledQuantity: number;
  }>;
}

export interface TrackingEventCreateRequest {
  status: ShipmentTrackingStatus;
  description: string;
  location?: string;
  occurredAt?: string;
}

export interface AdminOrderQuery {
  keyword?: string;
  customerId?: number;
  username?: string;
  orderCode?: string;
  statuses?: string[];
  paymentStatuses?: string[];
  fulfillmentStatuses?: string[];
  refundStatuses?: string[];
  startDate?: string;
  endDate?: string;
  productId?: number;
  productTypes?: string[];
}

export interface OrderStatistics {
  total: number;
  open: number;
  archived: number;
  cancelled: number;
}

export interface ProductStatistics {
  total: number;
  published: number;
  draft: number;
  archived: number;
}

export interface CustomerStatistics {
  total: number;
  active: number;
  blocked: number;
}

export interface SubscriptionStatistics {
  total: number;
  trialing: number;
  active: number;
  pastDue: number;
  cancelled: number;
  expired: number;
}

export interface OrderExportFieldOption {
  id: string;
  group: string;
  defaultSelected: boolean;
  required: boolean;
}

export interface OrderExportOptions {
  maxOrders: number;
  fields: OrderExportFieldOption[];
}

export type OrderExportScope = "FILTERED" | "CURRENT_PAGE";
export type OrderExportSort = "id,desc" | "createdAt,asc" | "createdAt,desc";

export interface OrderExportRequest {
  scope: OrderExportScope;
  fields: string[];
  query?: AdminOrderQuery;
  orderIds?: number[];
  sort?: OrderExportSort;
  timeZone: string;
}

export interface Address {
  id: number;
  customerId?: number;
  firstName?: string;
  lastName?: string;
  contactPhone?: string;
  province?: string;
  provinceCode?: string;
  city?: string;
  cityCode?: string;
  district?: string;
  districtCode?: string;
  streetAddress?: string;
  postalCode?: string;
  isDefault?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface Coupon {
  id: number;
  name: string;
  description?: string;
  calculationType: CalculationType;
  discountValue: number;
  maxDiscountAmount?: number;
  scope: DiscountScope;
  qualifyingProductIds?: number[];
  qualifyingCategoryIds?: number[];
  excludedProductIds?: number[];
  excludedCategoryIds?: number[];
  excludeSaleItems?: boolean;
  minOrderAmount?: number;
  totalCount?: number;
  issuedCount?: number;
  perCustomerLimit?: number;
  isEnabled?: boolean;
  startsAt?: string;
  endsAt?: string;
  validDays: number;
  combineWithCoupons?: boolean;
  combineWithOrderDiscount?: boolean;
  distributionProcessedCount?: number;
  distributionStartedAt?: string;
  distributionCompletedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CouponRequest {
  name: string;
  description?: string;
  calculationType: CalculationType;
  discountValue: number;
  maxDiscountAmount?: number;
  scope: DiscountScope;
  qualifyingProductIds?: number[];
  qualifyingCategoryIds?: number[];
  excludedProductIds?: number[];
  excludedCategoryIds?: number[];
  excludeSaleItems?: boolean;
  minOrderAmount?: number;
  totalCount?: number;
  perCustomerLimit?: number;
  isEnabled?: boolean;
  startsAt?: string;
  endsAt?: string;
  validDays: number;
  combineWithCoupons?: boolean;
  combineWithOrderDiscount?: boolean;
}

export interface Discount {
  id: number;
  name: string;
  description?: string;
  application: DiscountApplication;
  calculationType: CalculationType;
  discountValue: number;
  maxDiscountAmount?: number;
  scope: DiscountScope;
  code?: string;
  productIds?: number[];
  categoryIds?: number[];
  excludedProductIds?: number[];
  excludedCategoryIds?: number[];
  excludeSaleItems?: boolean;
  minOrderAmount?: number;
  totalUsageLimit?: number;
  usageLimitPerCustomer?: number;
  usageCount?: number;
  isEnabled?: boolean;
  startsAt?: string;
  endsAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface DiscountRequest {
  name: string;
  description?: string;
  application: DiscountApplication;
  calculationType: CalculationType;
  discountValue: number;
  maxDiscountAmount?: number;
  scope: DiscountScope;
  code?: string;
  productIds?: number[];
  categoryIds?: number[];
  excludedProductIds?: number[];
  excludedCategoryIds?: number[];
  excludeSaleItems?: boolean;
  minOrderAmount?: number;
  totalUsageLimit?: number;
  usageLimitPerCustomer?: number;
  isEnabled?: boolean;
  startsAt?: string;
  endsAt?: string;
}

export interface DailyStatistics {
  date: string;
  orders: number;
  sales: number;
  productsSold: number;
  customers: number;
}

export interface ContactInformation {
  label: string;
  icon?: string;
  type?: "LINK" | "IMAGE";
  linkLabel?: string;
  linkUrl?: string;
  image?: string;
  imageHref?: string;
  help?: string;
}

export interface ShopSetting {
  contacts?: ContactInformation[];
  inquiryRedirectUrl?: string;
  guestCheckoutEnabled?: boolean;
  subscriptionMenuEnabled?: boolean;
  relatedProductsFallbackEnabled?: boolean;
}

export interface LicenseActivation {
  spec?: {
    productName?: string;
  };
  status?: {
    state?: string;
  };
}
