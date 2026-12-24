import axios, { type AxiosInstance } from "axios";

import { CliError } from "../../utils/errors.js";
import type {
  AdminOrderQuery,
  Address,
  Carrier,
  Coupon,
  CouponRequest,
  Customer,
  CustomerStatistics,
  CustomerStatus,
  DailyStatistics,
  Discount,
  DiscountRequest,
  FulfillmentReportRequest,
  FulfillmentReportResponse,
  FulfillmentRequest,
  MarkOrderAsPaidRequest,
  Order,
  OrderCreateRequest,
  OrderExportOptions,
  OrderExportRequest,
  OrderFulfillment,
  OrderLogistics,
  OrderRefund,
  OrderStatistics,
  OrderTimelineEntry,
  Page,
  PaymentSession,
  PaymentSessionDiagnostic,
  Product,
  ProductBulkResult,
  ProductBulkStatusRequest,
  ProductCategory,
  ProductCategoryPositionRequest,
  ProductCategoryRequest,
  ProductRelatedProductsRequest,
  ProductRequest,
  ProductStatistics,
  ProductShippingProfileRequest,
  ProductShippingProfileBatchResponse,
  ProductTag,
  ProductTagRequest,
  ProductTagUpdateRequest,
  ShipmentTracking,
  ShippingProfile,
  ShippingProfileRequest,
  ShopSetting,
  SubscriptionStatistics,
  TrackingEventCreateRequest,
} from "./types.js";

const SHOP_API_BASE = "/apis/console.api.ecommerce.halo.run/v1alpha1";

export interface ProductListQuery {
  page?: number;
  size?: number;
  keyword?: string;
  categoryId?: number;
  statuses?: string[];
  types?: string[];
  tagIds?: number[];
  sort?: string;
}

export interface ProductTagListQuery {
  page?: number;
  size?: number;
  keyword?: string;
  usage?: string;
  sort?: string;
}

export interface OrderListQuery extends AdminOrderQuery {
  page?: number;
  size?: number;
  sort?: string;
}

export interface CustomerListQuery {
  page?: number;
  size?: number;
  keyword?: string;
  status?: string;
  type?: string;
  sort?: string;
}

export interface CouponListQuery {
  page?: number;
  size?: number;
  keyword?: string;
  isEnabled?: boolean;
  sort?: string;
}

export interface DiscountListQuery {
  page?: number;
  size?: number;
  keyword?: string;
  isEnabled?: boolean;
  sort?: string;
}

interface RequestOptions {
  params?: Record<string, unknown>;
  data?: unknown;
}

function isMissingShopApi(data: unknown): boolean {
  if (!data || typeof data !== "object") {
    return false;
  }

  const detail = (data as Record<string, unknown>).detail;
  if (typeof detail !== "string") {
    return false;
  }

  // Spring reports an unknown route as "No static resource <path>". Resource-level
  // 404s from the shop API do not mention the API group.
  return /no static resource/i.test(detail) || detail.includes("console.api.ecommerce.halo.run");
}

function decodeBinaryErrorData(data: unknown): unknown {
  let bytes: Buffer | undefined;

  if (data instanceof ArrayBuffer) {
    bytes = Buffer.from(data);
  } else if (ArrayBuffer.isView(data)) {
    bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  }

  if (!bytes) {
    return data;
  }

  try {
    return JSON.parse(bytes.toString("utf8"));
  } catch {
    return data;
  }
}

function translateShopApiError(error: unknown): unknown {
  if (axios.isAxiosError(error) && error.response) {
    error.response.data = decodeBinaryErrorData(error.response.data);

    if (error.response.status === 404) {
      if (isMissingShopApi(error.response.data)) {
        return new CliError(
          "Shop API is not available on this Halo instance. The shop commands require Halo Pro or Halo Commercial with the shop feature enabled.",
        );
      }
    }
  }

  return error;
}

export class ShopApi {
  constructor(private readonly axios: AxiosInstance) {}

  private async request<T>(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    options: RequestOptions = {},
  ): Promise<T> {
    try {
      const response = await this.axios.request<T>({
        method,
        url: `${SHOP_API_BASE}${path}`,
        params: options.params,
        paramsSerializer: { indexes: null },
        data: options.data,
        ...(options.data === undefined && method !== "GET" && method !== "DELETE"
          ? { headers: { "Content-Type": "application/json" } }
          : {}),
      });
      const data = response.data;
      return (data === "" || data === null ? undefined : data) as T;
    } catch (error) {
      throw translateShopApiError(error);
    }
  }

  private async getResource<T>(path: string, label: string): Promise<T> {
    const value = await this.request<T | undefined>("GET", path);
    if (value === undefined) {
      throw new CliError(`${label} was not found.`);
    }
    return value;
  }

  private async requestBinary(
    method: "GET" | "POST",
    path: string,
    options: RequestOptions = {},
  ): Promise<Buffer> {
    try {
      const response = await this.axios.request<unknown>({
        method,
        url: `${SHOP_API_BASE}${path}`,
        params: options.params,
        paramsSerializer: { indexes: null },
        data: options.data,
        responseType: "arraybuffer",
      });

      if (response.data instanceof ArrayBuffer) {
        return Buffer.from(response.data);
      }
      if (ArrayBuffer.isView(response.data)) {
        return Buffer.from(
          response.data.buffer,
          response.data.byteOffset,
          response.data.byteLength,
        );
      }
      if (typeof response.data === "string") {
        return Buffer.from(response.data);
      }

      throw new CliError("The order export response did not contain binary data.");
    } catch (error) {
      throw translateShopApiError(error);
    }
  }

  listProducts(query: ProductListQuery = {}): Promise<Page<Product>> {
    return this.request("GET", "/products", { params: { ...query } });
  }

  getProduct(id: number): Promise<Product> {
    return this.getResource(`/products/${id}`, `Product ${id}`);
  }

  createProduct(payload: ProductRequest): Promise<Product> {
    return this.request("POST", "/products", { data: payload });
  }

  updateProduct(id: number, payload: ProductRequest): Promise<Product> {
    return this.request("PUT", `/products/${id}`, { data: payload });
  }

  updateProductBasicInfo(
    id: number,
    payload: { title: string; handle?: string; description?: string; categoryId?: number },
  ): Promise<Product> {
    return this.request("PUT", `/products/${id}/basic-info`, { data: payload });
  }

  updateProductContent(
    id: number,
    payload: { content?: string; images?: string[] },
  ): Promise<Product> {
    return this.request("PUT", `/products/${id}/content`, { data: payload });
  }

  updateProductSpecifications(
    id: number,
    payload: Pick<ProductRequest, "specDefinition" | "productVariants">,
  ): Promise<Product> {
    return this.request("PUT", `/products/${id}/specifications`, { data: payload });
  }

  updateProductStatus(id: number, status: ProductRequest["status"]): Promise<Product> {
    return this.request("PUT", `/products/${id}/status`, { data: { status } });
  }

  updateProductTags(id: number, tagIds: number[]): Promise<Product> {
    return this.request("PUT", `/products/${id}/tags`, { data: { tagIds } });
  }

  updateRelatedProducts(id: number, payload: ProductRelatedProductsRequest): Promise<Product> {
    return this.request("PUT", `/products/${id}/related-products`, { data: payload });
  }

  updateProductShippingProfile(id: number, shippingProfileId: number | null): Promise<Product> {
    const payload: ProductShippingProfileRequest = { shippingProfileId };
    return this.request("PUT", `/products/${id}/shipping-profile`, { data: payload });
  }

  bulkUpdateProductStatus(payload: ProductBulkStatusRequest): Promise<ProductBulkResult> {
    return this.request("PUT", "/products/-/bulk-status", { data: payload });
  }

  bulkDeleteProducts(ids: number[]): Promise<ProductBulkResult> {
    return this.request("DELETE", "/products/-/bulk", { data: { ids } });
  }

  deleteProduct(id: number): Promise<void> {
    return this.request("DELETE", `/products/${id}`);
  }

  listProductTags(query: ProductTagListQuery = {}): Promise<Page<ProductTag>> {
    return this.request("GET", "/product-tags", { params: { ...query } });
  }

  getProductTag(id: number): Promise<ProductTag> {
    return this.getResource(`/product-tags/${id}`, `Product tag ${id}`);
  }

  createProductTag(payload: ProductTagRequest): Promise<ProductTag> {
    return this.request("POST", "/product-tags", { data: payload });
  }

  updateProductTag(id: number, payload: ProductTagUpdateRequest): Promise<ProductTag> {
    return this.request("PUT", `/product-tags/${id}`, { data: payload });
  }

  deleteProductTag(id: number): Promise<void> {
    return this.request("DELETE", `/product-tags/${id}`);
  }

  listCategories(tree = false): Promise<ProductCategory[]> {
    return this.request("GET", "/product-categories", { params: tree ? { tree: true } : {} });
  }

  getCategory(id: number): Promise<ProductCategory> {
    return this.getResource(`/product-categories/${id}`, `Product category ${id}`);
  }

  createCategory(payload: ProductCategoryRequest): Promise<ProductCategory> {
    return this.request("POST", "/product-categories", { data: payload });
  }

  updateCategory(id: number, payload: ProductCategoryRequest): Promise<ProductCategory> {
    return this.request("PUT", `/product-categories/${id}`, { data: payload });
  }

  updateCategoryPosition(
    id: number,
    payload: ProductCategoryPositionRequest,
  ): Promise<ProductCategory[]> {
    return this.request("PUT", `/product-categories/${id}/position`, { data: payload });
  }

  updateCategoryShippingProfile(
    id: number,
    shippingProfileId: number | null,
  ): Promise<ProductShippingProfileBatchResponse> {
    const payload: ProductShippingProfileRequest = { shippingProfileId };
    return this.request("PUT", `/product-categories/${id}/shipping-profile`, { data: payload });
  }

  deleteCategory(id: number): Promise<void> {
    return this.request("DELETE", `/product-categories/${id}`);
  }

  listShippingProfiles(): Promise<ShippingProfile[]> {
    return this.request("GET", "/shipping-profiles");
  }

  getShippingProfile(id: number): Promise<ShippingProfile> {
    return this.getResource(`/shipping-profiles/${id}`, `Shipping profile ${id}`);
  }

  createShippingProfile(payload: ShippingProfileRequest): Promise<ShippingProfile> {
    return this.request("POST", "/shipping-profiles", { data: payload });
  }

  updateShippingProfile(id: number, payload: ShippingProfileRequest): Promise<void> {
    return this.request("PUT", `/shipping-profiles/${id}`, { data: payload });
  }

  deleteShippingProfile(id: number): Promise<void> {
    return this.request("DELETE", `/shipping-profiles/${id}`);
  }

  listOrders(query: OrderListQuery = {}): Promise<Page<Order>> {
    return this.request("GET", "/orders", { params: { ...query } });
  }

  getOrder(id: number): Promise<Order> {
    return this.getResource(`/orders/${id}`, `Order ${id}`);
  }

  createOrder(payload: OrderCreateRequest): Promise<Order> {
    return this.request("POST", "/orders", { data: payload });
  }

  cancelOrder(id: number): Promise<void> {
    return this.request("POST", `/orders/${id}/cancel`);
  }

  markOrderAsPaid(id: number, payload?: MarkOrderAsPaidRequest): Promise<void> {
    return this.request("POST", `/orders/${id}/mark-as-paid`, { data: payload });
  }

  fulfillOrder(id: number, payload: FulfillmentRequest): Promise<unknown> {
    return this.request("POST", `/orders/${id}/request-fulfillment`, { data: payload });
  }

  listOrderRefunds(orderId: number): Promise<OrderRefund[]> {
    return this.request("GET", `/orders/${orderId}/refunds`);
  }

  completeOrderRefund(
    orderId: number,
    refundId: number,
    adminNotes?: string,
  ): Promise<OrderRefund> {
    return this.request("POST", `/orders/${orderId}/refunds/${refundId}/complete`, {
      data: adminNotes === undefined ? undefined : { adminNotes },
    });
  }

  rejectOrderRefund(orderId: number, refundId: number, reason?: string): Promise<OrderRefund> {
    return this.request("POST", `/orders/${orderId}/refunds/${refundId}/reject`, {
      data: reason === undefined ? undefined : { reason },
    });
  }

  listOrderFulfillments(orderId: number): Promise<OrderFulfillment[]> {
    return this.request("GET", `/orders/${orderId}/fulfillments`);
  }

  getOrderLogistics(orderId: number): Promise<OrderLogistics> {
    return this.request("GET", `/orders/${orderId}/logistics`);
  }

  listCarriers(): Promise<Carrier[]> {
    return this.request("GET", "/carriers");
  }

  listOrderPaymentSessions(orderId: number): Promise<PaymentSession[]> {
    return this.request("GET", `/orders/${orderId}/payment-sessions`);
  }

  getOrderPaymentDiagnostic(orderId: number, sessionId: number): Promise<PaymentSessionDiagnostic> {
    return this.request("GET", `/orders/${orderId}/payment-diagnostics/${sessionId}`);
  }

  listOrderTimeline(orderId: number): Promise<OrderTimelineEntry[]> {
    return this.request("GET", `/orders/${orderId}/timeline`);
  }

  reportOrderFulfillment(
    orderId: number,
    payload: FulfillmentReportRequest,
  ): Promise<FulfillmentReportResponse> {
    return this.request("POST", `/orders/${orderId}/fulfillment-reports`, { data: payload });
  }

  requestOrderFulfillment(orderId: number): Promise<void> {
    return this.request("POST", `/orders/${orderId}/fulfillment-requests`);
  }

  retryFulfillment(id: number): Promise<OrderFulfillment> {
    return this.request("POST", `/fulfillments/${id}/retry`);
  }

  refreshFulfillmentLabel(id: number): Promise<ShipmentTracking> {
    return this.request("POST", `/fulfillment-labels/${id}/refresh`);
  }

  addFulfillmentLabelTrackingEvent(
    id: number,
    payload: TrackingEventCreateRequest,
  ): Promise<ShipmentTracking> {
    return this.request("POST", `/fulfillment-labels/${id}/tracking-events`, { data: payload });
  }

  addOrderNote(id: number, message: string, payload?: string): Promise<unknown> {
    return this.request("POST", `/orders/${id}/timeline/notes`, {
      data: payload === undefined ? { message } : { message, payload },
    });
  }

  listCustomers(query: CustomerListQuery = {}): Promise<Page<Customer>> {
    return this.request("GET", "/customers", { params: { ...query } });
  }

  getCustomer(id: number): Promise<Customer> {
    return this.getResource(`/customers/${id}`, `Customer ${id}`);
  }

  updateCustomer(
    id: number,
    payload: { note?: string; status?: CustomerStatus },
  ): Promise<Customer> {
    return this.request("PATCH", `/customers/${id}`, { data: payload });
  }

  listCustomerAddresses(id: number): Promise<Address[]> {
    return this.request("GET", `/customers/${id}/addresses`);
  }

  getCustomerEntitlements(customerId: number, productId: number): Promise<unknown> {
    return this.request("GET", `/customers/${customerId}/entitlements`, {
      params: { productId },
    });
  }

  listCoupons(query: CouponListQuery = {}): Promise<Page<Coupon>> {
    return this.request("GET", "/coupons", { params: { ...query } });
  }

  getCoupon(id: number): Promise<Coupon> {
    return this.getResource(`/coupons/${id}`, `Coupon ${id}`);
  }

  createCoupon(payload: CouponRequest): Promise<Coupon> {
    return this.request("POST", "/coupons", { data: payload });
  }

  updateCoupon(id: number, payload: CouponRequest): Promise<Coupon> {
    return this.request("PUT", `/coupons/${id}`, { data: payload });
  }

  deleteCoupon(id: number): Promise<void> {
    return this.request("DELETE", `/coupons/${id}`);
  }

  distributeCoupon(
    id: number,
    payload: { allCustomers?: boolean; usernames?: string[] },
  ): Promise<unknown> {
    return this.request("POST", `/coupons/${id}/auto-distribute`, { data: payload });
  }

  listDiscounts(query: DiscountListQuery = {}): Promise<Page<Discount>> {
    return this.request("GET", "/discounts", { params: { ...query } });
  }

  getDiscount(id: number): Promise<Discount> {
    return this.getResource(`/discounts/${id}`, `Discount ${id}`);
  }

  createDiscount(payload: DiscountRequest): Promise<Discount> {
    return this.request("POST", "/discounts", { data: payload });
  }

  updateDiscount(id: number, payload: DiscountRequest): Promise<Discount> {
    return this.request("PUT", `/discounts/${id}`, { data: payload });
  }

  deleteDiscount(id: number): Promise<void> {
    return this.request("DELETE", `/discounts/${id}`);
  }

  getDailyStatistics(startDate?: string, endDate?: string): Promise<DailyStatistics[]> {
    return this.request("GET", "/statistics/orders/daily", {
      params: { startDate, endDate },
    });
  }

  getOrderStatistics(query: AdminOrderQuery = {}): Promise<OrderStatistics> {
    return this.request("GET", "/orders/stats", { params: { ...query } });
  }

  getProductStatistics(
    query: Omit<ProductListQuery, "page" | "size" | "statuses" | "sort"> = {},
  ): Promise<ProductStatistics> {
    return this.request("GET", "/products/stats", { params: { ...query } });
  }

  getCustomerStatistics(
    query: Omit<CustomerListQuery, "page" | "size" | "status" | "sort"> = {},
  ): Promise<CustomerStatistics> {
    return this.request("GET", "/customers/stats", { params: { ...query } });
  }

  getSubscriptionStatistics(
    query: {
      productId?: number;
      keyword?: string;
    } = {},
  ): Promise<SubscriptionStatistics> {
    return this.request("GET", "/subscriptions/stats", { params: { ...query } });
  }

  getOrderExportOptions(): Promise<OrderExportOptions> {
    return this.request("GET", "/order-export-options");
  }

  exportOrders(payload: OrderExportRequest): Promise<Buffer> {
    return this.requestBinary("POST", "/order-exports", { data: payload });
  }

  getShopConfig(): Promise<ShopSetting> {
    return this.request("GET", "/ecommerceconfigs/shop");
  }

  updateShopConfig(payload: ShopSetting): Promise<ShopSetting | undefined> {
    return this.request("PUT", "/ecommerceconfigs/shop", { data: payload });
  }

  getConfigGroup(group: string): Promise<unknown> {
    return this.request("GET", `/ecommerceconfigs/${encodeURIComponent(group)}`);
  }

  updateConfigGroup(group: string, payload: unknown): Promise<unknown> {
    return this.request("PUT", `/ecommerceconfigs/${encodeURIComponent(group)}`, {
      data: payload,
    });
  }
}
