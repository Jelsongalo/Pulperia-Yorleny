'use client';

export type ProfileNote = {
  text: string;
  date: string;
  authorId: string;
  authorName: string;
};

export type Branch = {
  id: string;
  name: string;
  address: string;
  createdAt: string;
  createdBy: string;
  createdByName: string;
};

export type CashRegister = {
  id: string;
  branchId: string;
  name: string;
  description?: string;
  isActive: boolean;
  createdAt: string;
};

export type PriceHistoryEntry = {
    price: number;
    updatedAt: string;
    updatedBy: string;
    updatedByName: string;
};

export type CustomerProfile = {
  id: string;
  branchId: string;
  fullName: string;
  identityNumber: string;
  residence?: string;
  birthDate?: string;
  phoneNumber?: string;
  email?: string;
  accumulatedPoints: number;
  totalSpent: number;
  creditLimit: number;
  isWholesaler?: boolean;
  lastPurchaseDate?: string;
  isDeleted?: boolean;
  notes: ProfileNote[];
  createdAt: string;
  createdBy: string;
  createdByName: string;
  updatedAt?: string;
  updatedBy?: string;
  updatedByName?: string;
  // Rehabilitation fields
  historyClearedAt?: string;
  historyClearedReason?: string;
  historyClearedBy?: string;
  historyClearedByName?: string;
};

export type UserProfile = {
  id: string;
  assignedBranchId: string;
  firstName: string;
  lastName: string;
  identityNumber: string;
  email: string;
  role: 'Owner' | 'Manager' | 'Seller';
  salary?: number;
  paymentDayOfMonth?: number;
  phoneNumber?: string;
  profilePictureUrl?: string;
  notes?: ProfileNote[];
  isDeleted?: boolean;
  dismissedAt?: string;
  updatedAt?: string;
  updatedBy?: string;
  updatedByName?: string;
};

export type SalaryAdvanceForRecord = {
    date: string;
    amount: number;
    reason: string;
};

export type PaymentRecord = {
  id: string;
  branchId: string;
  userProfileId: string;
  paymentDate: string;
  amount: number;
  baseSalary: number;
  advancesDeducted: number;
  advances: SalaryAdvanceForRecord[];
  paymentReceiptUrl?: string;
  createdBy: string;
  createdByName: string;
};

export type ProductCategory = {
  id: string;
  name: string;
  description?: string;
};

export type InventoryLote = {
  id: string;
  branchId: string;
  name: string;
  registrationDate: string;
  totalItems: number;
  totalValueWithoutDiscount: number;
  totalValueWithDiscount: number;
  createdBy: string;
  createdByName: string;
  updatedAt?: string;
};

export type ProductItem = {
    id: string;
    branchId: string;
    name: string;
    barcodes: string[];
    isBarcodeGenerated?: boolean;
    stockQuantity: number;
    price: number;
    costPrice: number;
    productCategoryId: string;
    maxDiscountPercentage?: number;
    inventoryLoteId: string;
    inventoryLoteName: string;
    size?: string;
    color?: string;
    material?: string;
    createdAt: string;
    createdBy: string;
    createdByName: string;
    updatedAt?: string;
    updatedBy?: string;
    updatedByName?: string;
    priceHistory?: PriceHistoryEntry[];
    isSet?: boolean;
    unitsPerSet?: number;
    setPrice?: number;
    unitPrice?: number;
    hasWholesale?: boolean;
    wholesalePrice?: number;
    wholesaleMinQuantity?: number;
};

export type CartItem = ProductItem & { 
  quantity: number | string;
  appliedDiscount: number | string;
  sellAs?: 'set' | 'unit';
  currentUnitPrice: number;
};

export type Quotation = {
    id: string;
    branchId: string;
    customerProfileId: string | null;
    items: CartItem[];
    createdAt: string;
    expiryDate: string;
    subtotal: number;
    discountApplied: number;
    total: number;
    createdById: string;
    createdByName: string;
};

export type SaleItem = {
  productItemId: string;
  quantity: number;
  returnedQuantity?: number;
  salePrice: number;
  productName: string;
  discountApplied: number;
  sellAs?: 'set' | 'unit';
  unitsInvolved: number;
};

export type SalePaymentDetails = {
  method: 'Contado' | 'Crédito' | 'Mixto';
  amountPaidInCash: number;
  amountOnCredit: number;
  pointsUsedValue: number;
  amountReceived?: number;
  changeGiven?: number;
};

export type SaleRecord = {
  id: string;
  branchId: string;
  cashRegisterId?: string;
  customerProfileId?: string | null;
  sellerId: string;
  sellerName: string;
  saleDate: string;
  items: SaleItem[];
  subtotal: number;
  discountApplied: number;
  total: number;
  paymentDetails: SalePaymentDetails;
  status?: 'active' | 'annulled';
  returnIds?: string[];
  updatedAt?: string;
  updatedBy?: string;
  updatedByName?: string;
};


export type CreditRecord = {
  id: string;
  branchId: string;
  customerProfileId: string;
  saleId: string;
  description?: string;
  creditDate: string;
  dueDate: string;
  originalDueDate?: string;
  amount: number;
  remainingAmount?: number;
  isPaid: boolean;
  paymentDate?: string;
  createdBy: string;
  createdByName: string;
  updatedAt?: string;
  updatedBy?: string;
  updatedByName?: string;
  lastReminderSentAt?: string;
  extensionsCount?: number;
};

export type CashFlowRecord = {
  id: string;
  branchId: string;
  cashRegisterId?: string;
  recordDate: string;
  type: 'Income' | 'Expense';
  description: string;
  amount: number;
  createdBy: string;
  createdByName: string;
  employeeId?: string;
  isSalaryAdvance?: boolean;
  processedInPaymentId?: string;
  saleId?: string;
  status?: 'active' | 'annulled';
  ownerId?: string; // If money is in hands of an owner
};

export type CalendarEvent = {
  id: string;
  branchId: string;
  eventType: string;
  creditRecordId?: string;
  title: string;
  description: string;
  date: string;
  isCompleted: boolean;
  createdBy: string;
  createdByName: string;
};

export type ReturnedItem = {
  productItemId: string;
  productName?: string;
  quantity: number;
  refundAmount: number;
};

export type ReturnRecord = {
  id: string;
  branchId: string;
  originalSaleId: string;
  returnDate: string;
  returnedById: string;
  returnedByName: string;
  customerProfileId?: string;
  returnedItems: ReturnedItem[];
  totalRefundAmount: number;
  pointsDeducted: number;
  justification: string;
};

export type GeneralNote = {
  id: string;
  text: string;
  date: string;
  authorId: string;
  authorName: string;
};

export type CashOpeningRecord = {
  id: string;
  branchId: string;
  cashRegisterId: string;
  openingDate: string;
  openedByUserId: string;
  openedByUserName: string;
  initialFund: number;
  status: 'open' | 'closed';
  closingId?: string;
};

export type CashClosingRecord = {
  id: string;
  branchId: string;
  cashRegisterId: string;
  openingDate: string;
  closingDate: string;
  closedByUserId: string;
  closedByUserName: string;
  initialFund: number;
  systemExpectedCash: number;
  actualCashCounted: number;
  difference: number;
  notes?: string;
  relatedCashFlowIds: string[];
  denominations?: {
    [key: string]: number;
  };
};

export type MissingProductRequest = {
  id: string;
  productName: string;
  requestedAt: string;
  branchId: string;
  requestedBy: string;
  requestedByName: string;
};

export type Supplier = {
  id: string;
  name: string;
  phone?: string;
  emails?: string[];
  website?: string;
  whatsapp?: string;
  notes?: ProfileNote[];
  createdAt: string;
  createdBy: string;
  createdByName: string;
  updatedAt?: string;
  updatedBy?: string;
  updatedByName?: string;
};

export type DebtPayment = {
    id: string;
    date: string;
    amount: number;
    description?: string;
    source: 'cash' | 'bank';
    paidBy: string;
    paidByName: string;
};

export type CompanyDebt = {
    id: string;
    branchId: string;
    entityId: string;
    entityType: 'customer' | 'supplier';
    entityName: string;
    description: string;
    totalAmount: number;
    remainingBalance: number;
    status: 'active' | 'paid';
    createdAt: string;
    createdBy: string;
    createdByName: string;
    payments: DebtPayment[];
    updatedAt?: string;
};

export type AuditItem = {
    productId: string;
    productName: string;
    systemStock: number;
    countedStock: number;
    difference: number;
    loteName: string;
    isAudited?: boolean;
    itemNotes?: string;
};

export type InventoryAudit = {
    id: string;
    branchId: string;
    auditDate: string;
    performedByUserId: string;
    performedByUserName: string;
    items: AuditItem[];
    notes?: string;
    status: 'draft' | 'completed';
    lastUpdatedIndex?: number;
};
