export type UUID = string;
export type IsoDateTime = string;
export type DecimalString = string;

export type DataScope = "own" | "team" | "organization";

export type RoleKey =
  | "platform_super_admin"
  | "owner"
  | "admin"
  | "sales_manager"
  | "sales_representative"
  | "accountant"
  | "warehouse"
  | "viewer";

export interface MembershipContext {
  userId: UUID;
  profileId: UUID;
  organizationId: UUID;
  organizationSlug: string;
  organizationName: string;
  organizationLogoPath: string | null;
  roleId: UUID;
  roleKey: RoleKey;
  dataScope: DataScope;
  teamIds: UUID[];
  permissions: string[];
}

export interface CustomerListItem {
  id: UUID;
  code: string;
  name: string;
  shortName: string | null;
  customerType: string;
  taxCode: string | null;
  phone: string | null;
  email: string | null;
  industry: string | null;
  province: string | null;
  status: string;
  ownerName: string | null;
  lastInteractionAt: IsoDateTime | null;
  totalOrderValue: DecimalString;
  receivableBalance: DecimalString;
  createdAt: IsoDateTime;
}

export interface CustomerDetail extends CustomerListItem {
  tradingName: string | null;
  website: string | null;
  source: string | null;
  teamId: UUID | null;
  ownerId: UUID | null;
  estimatedRevenue: DecimalString | null;
  employeeCount: number | null;
  notes: string | null;
  country: string | null;
  district: string | null;
  ward: string | null;
  postalCode: string | null;
  latitude: DecimalString | null;
  longitude: DecimalString | null;
}

export interface ContactListItem {
  id: UUID;
  customerId: UUID;
  customerName: string;
  fullName: string;
  jobTitle: string | null;
  department: string | null;
  phone: string | null;
  email: string | null;
  isPrimary: boolean;
  status: string;
  birthday: string | null;
}

export interface OpportunityListItem {
  id: UUID;
  code: string;
  name: string;
  customerId: UUID;
  customerName: string;
  stageId: UUID;
  stageName: string;
  probability: number;
  value: DecimalString;
  weightedValue: DecimalString;
  expectedCloseDate: string | null;
  ownerName: string | null;
  status: "open" | "won" | "lost";
}

export interface ProductListItem {
  id: UUID;
  sku: string;
  name: string;
  brandName: string | null;
  categoryName: string | null;
  unit: string;
  listPrice: DecimalString;
  vatRate: DecimalString;
  leadTimeDays: number | null;
  status: string;
}

export interface QuotationListItem {
  id: UUID;
  number: string;
  customerId: UUID;
  customerName: string;
  versionNumber: number;
  status: string;
  issueDate: string;
  expiryDate: string | null;
  total: DecimalString;
  currency: string;
  ownerName: string | null;
}

export interface OrderListItem {
  id: UUID;
  number: string;
  customerId: UUID;
  customerName: string;
  status: string;
  deliveryStatus: string;
  paymentStatus: string;
  orderDate: string;
  total: DecimalString;
  paidAmount: DecimalString;
  balanceDue: DecimalString;
  currency: string;
}

export interface PaymentListItem {
  id: UUID;
  number: string;
  orderId: UUID | null;
  orderNumber: string | null;
  customerId: UUID;
  customerName: string;
  paymentDate: string;
  amount: DecimalString;
  method: string;
  reference: string | null;
  status: string;
}

export interface DashboardMetrics {
  orderCount: number;
  orderValue: DecimalString;
  recognizedRevenue: DecimalString;
  collectedAmount: DecimalString;
  receivableAmount: DecimalString;
  quotationValue: DecimalString;
  pipelineValue: DecimalString;
  conversionRate: number;
  newCustomers: number;
  repeatCustomers: number;
  overdueOrders: number;
}

export interface ChartDatum {
  label: string;
  value: number;
  secondaryValue?: number;
}
