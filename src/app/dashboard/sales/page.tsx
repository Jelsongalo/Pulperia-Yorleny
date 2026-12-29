
'use client';

import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, doc, writeBatch, query, where, getDoc, setDoc, arrayUnion, arrayRemove, getDocs } from 'firebase/firestore';
import type { CustomerProfile, ProductItem, SaleRecord, CartItem, CashFlowRecord, CashRegister, CreditRecord, Quotation, ProfileNote, ProductCategory } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { Barcode, Trash2, Loader2, AlertCircle, Monitor, Wallet, Gem, ClipboardList, Plus, AlertTriangle, UserCheck, ShieldAlert, TrendingUp, ShoppingBag, Star, MessageSquare, HandCoins, PlayCircle, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, CornerDownLeft, ChevronLeft, ChevronRight, CheckCircle2 } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { CustomerCombobox } from './components/customer-combobox';
import { OpenCashRegisterDialog } from './components/open-cash-register-dialog';
import { generateInvoiceDataUrl, viewOrPrintInvoice } from '@/lib/invoice-generator';
import { generateQuotationDataUrl, viewOrPrintQuotation } from '@/lib/quotation-generator';
import { add, parseISO, isAfter, startOfDay, differenceInDays } from 'date-fns';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { useCurrentDashboardUser, useBranch } from '../layout';
import { MissingProductDialog } from './components/missing-product-dialog';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { SessionMovementsSheet } from './components/session-movements-sheet';
import { AgGridReact } from 'ag-grid-react';
import { AllCommunityModule, ModuleRegistry, themeQuartz } from 'ag-grid-community';
import type { ColDef, CellValueChangedEvent, ICellRendererParams, GridReadyEvent, CellFocusedEvent, SuppressKeyboardEventParams } from 'ag-grid-community';
import { cn } from '@/lib/utils';

ModuleRegistry.registerModules([AllCommunityModule]);

const DEFAULT_CREDIT_LIMIT = 1000;
const WHOLESALE_MIN_QTY = 4;
const MIN_PROFIT_MARGIN = 1.04; // 4% sobre costo
const MAX_EMPTY_ROWS = 10;
const NO_POINTS_CATEGORIES = ['Abarrotería y Comestibles', 'Papelería y Oficina', 'Otros Artículos'];

export default function SalesPage() {
  const { toast } = useToast();
  const firestore = useFirestore();
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const scanBuffer = useRef('');
  const lastKeyTime = useRef(0);
  const gridApiRef = useRef<any>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGeneratingQuotation, setIsGeneratingQuotation] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [barcode, setBarcode] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('anonymous');
  const [amountReceived, setAmountReceived] = useState<number | string>('');
  const [cashDownPayment, setCashDownPayment] = useState<number | string>('0');
  const [paymentMethod, setPaymentMethod] = useState<'Contado' | 'Crédito'>('Contado');
  const [usePoints, setUsePoints] = useState(false);
  const [isOpeningCash, setIsOpeningCash] = useState(false);
  const [isMovementsSheetOpen, setIsMovementsSheetOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  // Estados para notas de cliente
  const [newNoteText, setNewNoteText] = useState('');
  const [isNoteSubmitting, setIsNoteSubmitting] = useState(false);
  const [noteToDelete, setNoteToDelete] = useState<ProfileNote | null>(null);
  const [noteDeleteConfirm, setNoteDeleteConfirm] = useState('');

  const { 
    user, 
    userProfile: currentUserProfile, 
    isLoading: isLoadingCurrentUser,
    isOwner,
    isManager
  } = useCurrentDashboardUser();
  
  const { activeBranchId, isBranchLoading, activeRegisterId, setActiveRegisterId, activeSession } = useBranch();

  // --- CONSULTAS DATA ---
  const productsQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    if (isOwner) return collection(firestore, 'product_items');
    if (activeBranchId) return query(collection(firestore, 'product_items'), where('branchId', '==', activeBranchId));
    return null;
  }, [firestore, activeBranchId, isOwner]);

  const customersQuery = useMemoFirebase(() => (firestore ? collection(firestore, 'customer_profiles') : null), [firestore]);
  const categoriesQuery = useMemoFirebase(() => (firestore ? collection(firestore, 'product_categories') : null), [firestore]);
  const registersQuery = useMemoFirebase(() => (
      firestore && activeBranchId ? query(collection(firestore, 'cash_registers'), where('branchId', '==', activeBranchId), where('isActive', '==', true)) : null
  ), [firestore, activeBranchId]);

  const cashFlowQuery = useMemoFirebase(() => (
    firestore && activeBranchId && activeRegisterId && activeSession ? query(
        collection(firestore, 'cash_flow_records'),
        where('branchId', '==', activeBranchId),
        where('cashRegisterId', '==', activeRegisterId),
        where('recordDate', '>=', activeSession.openingDate)
    ) : null
  ), [firestore, activeBranchId, activeRegisterId, activeSession]);

  const { data: allProducts, isLoading: isLoadingProducts } = useCollection<ProductItem>(productsQuery);
  const { data: customers, isLoading: isLoadingCustomers } = useCollection<CustomerProfile>(customersQuery);
  const { data: registers } = useCollection<CashRegister>(registersQuery);
  const { data: sessionMovements } = useCollection<CashFlowRecord>(cashFlowQuery);
  const { data: dbCategories } = useCollection<ProductCategory>(categoriesQuery);

  const products = useMemo(() => {
    if (!allProducts) return [];
    if (isOwner) {
      return allProducts.filter(p => p.branchId === activeBranchId || (!p.branchId && activeBranchId === 'main'));
    }
    return allProducts;
  }, [allProducts, activeBranchId, isOwner]);

  const categoryMap = useMemo(() => {
    if (!dbCategories) return new Map<string, string>();
    return new Map(dbCategories.map(c => [c.id, c.name]));
  }, [dbCategories]);

  const activeCustomers = useMemo(() => customers?.filter((c) => !c.isDeleted) || [], [customers]);
  const selectedCustomer = useMemo(() => activeCustomers.find(c => c.id === selectedCustomerId), [activeCustomers, selectedCustomerId]);
  
  const customerCreditsQuery = useMemoFirebase(
    () => (firestore && selectedCustomer ? collection(firestore, `customer_profiles/${selectedCustomer.id}/credit_records`) : null), 
    [firestore, selectedCustomer]
  );
  const { data: currentCustomerCredits } = useCollection<CreditRecord>(customerCreditsQuery);

  // --- CÁLCULO DE EFECTIVO ---
  const currentRegisterCash = useMemo(() => {
      if (!activeSession) return 0;
      const movements = sessionMovements?.filter(m => m.status !== 'annulled') || [];
      const balance = movements.reduce((acc, m) => m.type === 'Income' ? acc + m.amount : acc - m.amount, 0);
      return activeSession.initialFund + balance;
  }, [activeSession, sessionMovements]);

  // --- AUXILIARES ---
  const formatCurrency = (value: number) => `L ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const calculateAutoPrice = (item: ProductItem, qty: number): { price: number; mode: 'unit' | 'set' | 'wholesale' } => {
    if (item.isSet && item.unitsPerSet && item.unitsPerSet > 1) {
        if (qty >= item.unitsPerSet) {
            const setsCount = Math.floor(qty / item.unitsPerSet);
            const extraUnits = qty % item.unitsPerSet;
            const totalForItems = (setsCount * (item.setPrice || 0)) + (extraUnits * (item.unitPrice || item.price));
            return { price: totalForItems / qty, mode: 'set' };
        }
    }
    
    if (item.hasWholesale && qty >= (item.wholesaleMinQuantity || WHOLESALE_MIN_QTY)) {
        return { price: item.wholesalePrice || item.price, mode: 'wholesale' };
    }

    return { price: item.isSet ? (item.unitPrice || item.price) : item.price, mode: 'unit' };
  };

  const handleBarcodeScan = async (scannedValue: string) => {
    if (!scannedValue.trim() || !products) return;
    const cleanBarcode = scannedValue.trim();

    if (cleanBarcode.startsWith('COT-')) {
        const quoteId = cleanBarcode.replace('COT-', '');
        await loadQuotation(quoteId);
        return;
    }

    const matchingLots = products.filter((p) => p.barcodes?.includes(cleanBarcode));
    
    if (matchingLots.length === 0) {
      toast({ variant: 'destructive', title: 'Producto no encontrado' });
      return;
    }

    const lotToProcess = matchingLots.find(lot => {
        const itemInCart = cart.find(item => item.id === lot.id);
        const qtyInCart = itemInCart ? Number(itemInCart.quantity) : 0;
        return qtyInCart + 1 <= lot.stockQuantity;
    }) || matchingLots[0];

    if (lotToProcess) {
      const existingItem = cart.find((item) => item.id === lotToProcess.id);
      
      if (existingItem) {
        const newQty = Number(existingItem.quantity) + 1;
        if (newQty > lotToProcess.stockQuantity) {
            toast({ variant: 'destructive', title: 'Stock insuficiente', description: `No hay más unidades en el lote ${lotToProcess.inventoryLoteName}.` });
            return;
        }
        const { price: newPrice } = calculateAutoPrice(lotToProcess, newQty);
        setCart(prev => prev.map(item => item.id === lotToProcess.id ? { ...item, quantity: newQty, currentUnitPrice: newPrice, price: newPrice } : item));
      } else {
        if (lotToProcess.stockQuantity < 1) {
            toast({ variant: 'destructive', title: 'Agotado', description: 'Este lote no tiene existencias.' });
            return;
        }
        const { price: initialPrice } = calculateAutoPrice(lotToProcess, 1);
        setCart(prev => [...prev, { ...lotToProcess, quantity: 1, appliedDiscount: 0, currentUnitPrice: initialPrice, price: initialPrice }]);
      }
    }
  };

  const loadQuotation = async (id: string) => {
    if (!firestore) return;
    try {
        const quoteDoc = await getDoc(doc(firestore, 'quotations', id));
        if (!quoteDoc.exists()) {
            toast({ variant: 'destructive', title: 'Cotización no encontrada', description: `El código ${id} no existe en el sistema.` });
            return;
        }

        const data = quoteDoc.data() as Quotation;
        const now = new Date();
        const expiry = parseISO(data.expiryDate);

        if (isAfter(now, expiry)) {
            toast({ 
                variant: 'destructive', 
                title: 'Cotización Vencida', 
                description: `Este presupuesto expiró el ${expiry.toLocaleDateString('es-HN')}. Los precios deben ser recalculados.` 
            });
            return;
        }

        const itemsToLoad: CartItem[] = [];
        for (const item of data.items) {
            const prodRef = doc(firestore, 'product_items', item.id);
            const prodSnap = await getDoc(prodRef);
            if (prodSnap.exists()) {
                const currentProd = prodSnap.data() as ProductItem;
                if (currentProd.stockQuantity >= Number(item.quantity)) {
                    itemsToLoad.push(item);
                } else {
                    toast({ variant: 'destructive', title: 'Stock insuficiente para cotización', description: `El artículo ${item.name} solo tiene ${currentProd.stockQuantity} disponibles.` });
                }
            }
        }

        if (itemsToLoad.length > 0) {
            setCart(itemsToLoad);
            if (data.customerProfileId) {
                setSelectedCustomerId(data.customerProfileId);
            }
            toast({ title: 'Cotización Rescatada', description: `Se han cargado ${itemsToLoad.length} artículos con los precios originales.` });
        }
    } catch (e: any) {
        toast({ variant: 'destructive', title: 'Error al recuperar cotización', description: e.message });
    }
  };

  // Lector de código de barras físico
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const activeElement = document.activeElement;
      if (activeElement && (activeElement.tagName === 'INPUT' || activeElement.tagName === 'TEXTAREA')) {
        if (activeElement !== barcodeInputRef.current) return;
      }

      const now = Date.now();
      const diff = now - lastKeyTime.current;
      lastKeyTime.current = now;

      if (e.key === 'Enter') {
        if (scanBuffer.current.length > 2) {
          handleBarcodeScan(scanBuffer.current);
          scanBuffer.current = '';
          e.preventDefault();
          e.stopPropagation();
        } else {
          scanBuffer.current = '';
        }
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (diff < 50) {
            if (activeElement instanceof HTMLInputElement && scanBuffer.current.length === 1) {
                const val = activeElement.value;
                if (val.endsWith(scanBuffer.current)) {
                    activeElement.value = val.slice(0, -1);
                    const event = new Event('input', { bubbles: true });
                    activeElement.dispatchEvent(event);
                }
            }
            scanBuffer.current += e.key;
            e.preventDefault();
            e.stopPropagation();
        } else {
          scanBuffer.current = e.key;
        }
      }

      setTimeout(() => {
        if (Date.now() - lastKeyTime.current > 150) {
          scanBuffer.current = '';
        }
      }, 200);
    };

    window.addEventListener('keydown', handleGlobalKeyDown, true);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown, true);
  }, [products, cart]);

  const { totalDebt, isDelinquent, customerRating, maxMoraDays } = useMemo(() => {
    if (!currentCustomerCredits || !selectedCustomer) return { totalDebt: 0, isDelinquent: false, customerRating: { level: 'E - SIN HISTORIAL', color: 'bg-gray-100 text-gray-700 border-gray-200' }, maxMoraDays: 0 };
    
    const now = new Date();
    const todayStart = startOfDay(now);
    const clearDate = selectedCustomer.historyClearedAt ? parseISO(selectedCustomer.historyClearedAt) : new Date(0);
    
    let delinquent = false;
    let maxMora = 0;
    let latePaidCount = 0;
    
    const unpaid = currentCustomerCredits.filter(c => !c.isPaid);
    const debt = unpaid.reduce((acc, credit) => {
        const dueDate = startOfDay(parseISO(credit.dueDate));
        if (dueDate <= todayStart) {
            delinquent = true;
            const days = differenceInDays(now, dueDate);
            if (days > maxMora) maxMora = days;
        }
        return acc + credit.amount;
    }, 0);

    const ratingCredits = currentCustomerCredits.filter(c => parseISO(c.creditDate) > clearDate);
    const ratingUnpaid = ratingCredits.filter(c => !c.isPaid);
    const ratingPaid = ratingCredits.filter(c => c.isPaid);

    let isRatingDelinquent = ratingUnpaid.some(c => startOfDay(parseISO(c.dueDate)) <= todayStart);

    ratingPaid.forEach(c => {
        if (c.paymentDate && isAfter(startOfDay(parseISO(c.paymentDate)), startOfDay(parseISO(c.dueDate)))) {
            latePaidCount++;
        }
    });

    const totalPaid = ratingPaid.length;
    const lateRatio = totalPaid > 0 ? latePaidCount / totalPaid : 0;

    let rating = { level: 'E - SIN HISTORIAL', color: 'bg-gray-100 text-gray-700 border-gray-200' };
    
    if (ratingCredits.length > 0) {
        if (isRatingDelinquent) {
            rating = { level: 'D - MOROSO ACTIVO', color: 'bg-red-100 text-red-700 border-red-300' };
        } else if (lateRatio > 0.6) {
            rating = { level: 'C - PAGADOR RIESGOSO', color: 'bg-orange-100 text-orange-700 border-orange-200' };
        } else if (latePaidCount > 0) {
            rating = { level: 'B - PAGADOR REGULAR', color: 'bg-amber-100 text-amber-700 border-amber-200' };
        } else if (totalPaid > 0) {
            rating = { level: 'A - EXCELENTE PAGADOR', color: 'bg-green-100 text-green-700 border-green-200' };
        }
    } else if (selectedCustomer.historyClearedAt) {
        rating = { level: 'A - EXCELENTE PAGADOR', color: 'bg-green-100 text-green-700 border-green-200' };
    }

    return { totalDebt: debt, isDelinquent: delinquent, customerRating: rating, maxMoraDays: maxMora };
  }, [currentCustomerCredits, selectedCustomer]);

  const selectedCustomerWithPoints = useMemo(() => {
      if (!selectedCustomer) return null;
      const oneYearInMillis = 365 * 24 * 60 * 60 * 1000;
      const lastPurchaseDate = selectedCustomer.lastPurchaseDate ? new Date(selectedCustomer.lastPurchaseDate).getTime() : 0;
      const now = new Date().getTime();
      const isExpired = lastPurchaseDate > 0 && (now - lastPurchaseDate > oneYearInMillis);
      return { ...selectedCustomer, effectivePoints: isExpired ? 0 : selectedCustomer.accumulatedPoints };
  }, [selectedCustomer]);

  const subtotal = useMemo(() => cart.reduce((acc, item) => acc + item.currentUnitPrice * (Number(item.quantity) || 0), 0), [cart]);
  const hasManualDiscount = useMemo(() => cart.some(item => (Number(item.appliedDiscount) || 0) > 0), [cart]);
  
  const canUsePoints = selectedCustomerWithPoints && selectedCustomerWithPoints.effectivePoints > 0 && !hasManualDiscount && paymentMethod === 'Contado' && totalDebt <= 0;
  const canUseCredit = selectedCustomerId !== 'anonymous' && !hasManualDiscount && !usePoints;
  const canApplyDiscount = paymentMethod === 'Contado' && !usePoints;

  // --- DATOS PARA AG GRID (FILAS REALES + FILAS DE RELLENO VACÍAS) ---
  const gridData = useMemo(() => {
    const realRows = cart.map((item, index) => ({
      ...item,
      rowNumber: index + 1,
      isEmpty: false,
    }));

    const neededEmptyRows = Math.max(0, MAX_EMPTY_ROWS - realRows.length);
    const emptyRows = Array.from({ length: neededEmptyRows }, (_, i) => ({
      id: `empty_${realRows.length + i + 1}`,
      rowNumber: realRows.length + i + 1,
      isEmpty: true,
      name: '',
      inventoryLoteName: '',
      stockQuantity: 0,
      quantity: 0,
      appliedDiscount: 0,
      currentUnitPrice: 0,
      price: 0,
      costPrice: 0,
      isSet: false,
      hasWholesale: false,
    }));

    return [...realRows, ...emptyRows];
  }, [cart]);

  const getMaxDiscountForItem = (item: CartItem) => {
    const isWholesaler = selectedCustomer?.isWholesaler;
    let maxDiscountLimit = Number(item.maxDiscountPercentage) || 0;

    if (isWholesaler && item.costPrice > 0) {
      const maxPossibleDisc =
        (1 - (item.costPrice * MIN_PROFIT_MARGIN / item.currentUnitPrice)) * 100;
      maxDiscountLimit = Math.max(maxDiscountLimit, Math.floor(maxPossibleDisc));
    }

    return Math.max(0, maxDiscountLimit);
  };

  const handleSalesGridCellChanged = (event: CellValueChangedEvent<any>) => {
    const item = event.data;
    if (!item || item.isEmpty) return;

    if (event.colDef.field === 'quantity') {
      const rawQty = Number(event.newValue);
      const val = Number.isFinite(rawQty) ? Math.floor(rawQty) : 1;
      const maxAllowed = Number(item.stockQuantity) || 0;
      const qty = Math.max(1, Math.min(val, maxAllowed));

      if (val > maxAllowed) {
        toast({
          variant: 'destructive',
          title: 'Stock insuficiente',
          description: `Solo hay ${maxAllowed} unidades disponibles.`,
        });
      }

      const { price: newPrice } = calculateAutoPrice(item, qty);

      setCart(prev =>
        prev.map(c =>
          c.id === item.id
            ? { ...c, quantity: qty, currentUnitPrice: newPrice, price: newPrice }
            : c
        )
      );
      return;
    }

    if (event.colDef.field === 'appliedDiscount') {
      const rawDiscount = Number(event.newValue);
      const val = Number.isFinite(rawDiscount) ? rawDiscount : 0;
      const maxDiscountLimit = getMaxDiscountForItem(item);
      const discount = Math.max(0, Math.min(val, maxDiscountLimit));

      setCart(prev =>
        prev.map(c =>
          c.id === item.id ? { ...c, appliedDiscount: discount } : c
        )
      );
    }
  };

  // --- NAVEGACIÓN Y TECLADO EN LA GRILLA ---
  const handleSuppressKeyboardEvent = useCallback((params: SuppressKeyboardEventParams) => {
    const { event, editing } = params;
    const key = event.key;

    if (key === 'Enter') {
      if (editing) {
        gridApiRef.current?.stopEditing();
        return true; 
      }
    }
    return false;
  }, []);

  const salesGridColumnDefs = useMemo<ColDef<any>[]>(() => [
    {
      headerName: '#',
      field: 'rowNumber',
      width: 45,
      minWidth: 45,
      maxWidth: 50,
      sortable: false,
      filter: false,
      resizable: false,
      cellClass: 'font-bold text-center bg-muted/20 border-r border-border flex items-center justify-center text-foreground',
      valueGetter: params => params.data?.rowNumber,
    },
    {
      headerName: 'Producto / Lote',
      field: 'name',
      flex: 4,
      minWidth: 220,
      sortable: false,
      filter: false,
      resizable: true,
      cellRenderer: (params: ICellRendererParams<any>) => {
        const item = params.data;
        if (!item || item.isEmpty) return <div className="h-full w-full"></div>;

        const catName = categoryMap.get(item.productCategoryId);
        const noPoints = catName && NO_POINTS_CATEGORIES.includes(catName);

        return (
          <div className="leading-tight py-1 flex flex-col justify-center h-full">
            <div className="font-bold text-foreground text-xs truncate">{item.name}</div>
            <div className="text-[10px] text-muted-foreground truncate">
              Lote: {item.inventoryLoteName} (Stock: {item.stockQuantity})
            </div>
            {noPoints && (
                <div className="text-[9px] text-amber-600 font-bold mt-0.5 font-sans">
                  ⚠️ Este producto no acumula puntos
                </div>
            )}
          </div>
        );
      },
    },
    {
      headerName: 'Tarifa',
      flex: 2,
      minWidth: 100,
      sortable: false,
      filter: false,
      resizable: true,
      cellRenderer: (params: ICellRendererParams<any>) => {
        const item = params.data;
        if (!item || item.isEmpty) return null;

        const { mode } = calculateAutoPrice(item, Number(item.quantity));
        const badgeClass =
          mode === 'set'
            ? 'bg-primary hover:bg-primary text-[9px] px-1.5 py-0 font-sans'
            : mode === 'wholesale'
              ? 'bg-amber-100 text-amber-800 border-amber-200 text-[9px] px-1.5 py-0 font-sans'
              : 'text-[9px] px-1.5 py-0 font-sans';

        return (
          <div className="flex items-center justify-center h-full">
            <Badge
              variant={mode === 'unit' ? 'outline' : mode === 'wholesale' ? 'secondary' : 'default'}
              className={badgeClass}
            >
              {mode === 'set' ? 'Set' : mode === 'wholesale' ? 'Mayorista' : 'Unidad'}
            </Badge>
          </div>
        );
      },
    },
    {
      headerName: 'Desc. %',
      field: 'appliedDiscount',
      flex: 2,
      minWidth: 90,
      editable: (params) => !params.data?.isEmpty && canApplyDiscount,
      type: 'numericColumn',
      cellEditor: 'agNumberCellEditor',
      cellEditorParams: {
        min: 0,
        precision: 2,
      },
      valueFormatter: params => {
        if (params.data?.isEmpty) return '';
        return params.value == null ? '0%' : `${Number(params.value).toFixed(0)}%`;
      },
      cellRenderer: (params: ICellRendererParams<any>) => {
        const item = params.data;
        if (!item || item.isEmpty) return null;

        const maxDiscountLimit = getMaxDiscountForItem(item);
        return (
          <div className="flex flex-col items-center justify-center h-full leading-none">
            <span className="font-bold text-xs">{Number(item.appliedDiscount || 0)}%</span>
            <span className="text-[9px] text-muted-foreground mt-0.5">Máx: {maxDiscountLimit}%</span>
          </div>
        );
      },
      cellClass: params => {
        if (params.data?.isEmpty) return '';
        const item = params.data;
        return item && selectedCustomer?.isWholesaler
          ? 'font-bold border-l-2 border-primary flex items-center justify-center'
          : 'flex items-center justify-center';
      },
    },
    {
      headerName: 'Cant.',
      field: 'quantity',
      flex: 1.5,
      minWidth: 70,
      editable: (params) => !params.data?.isEmpty,
      type: 'numericColumn',
      cellEditor: 'agNumberCellEditor',
      cellEditorParams: (params: any) => ({
        min: 1,
        max: Number(params.data?.stockQuantity) || 1,
        precision: 0,
      }),
      valueFormatter: params => params.data?.isEmpty ? '' : String(params.value || 1),
      cellClass: params => params.data?.isEmpty ? '' : 'font-bold text-center flex items-center justify-center text-sm',
    },
    {
      headerName: 'Precio Unit.',
      field: 'currentUnitPrice',
      flex: 2,
      minWidth: 100,
      sortable: false,
      filter: false,
      type: 'numericColumn',
      valueFormatter: params => params.data?.isEmpty ? '' : `L ${Number(params.value || 0).toFixed(2)}`,
      cellClass: params => params.data?.isEmpty ? '' : 'font-medium text-right flex items-center justify-end pr-3',
    },
    {
      headerName: 'Subtotal',
      flex: 2,
      minWidth: 110,
      sortable: false,
      filter: false,
      type: 'numericColumn',
      valueGetter: params => {
        const item = params.data;
        if (!item || item.isEmpty) return null;
        return (
          Number(item.currentUnitPrice) *
          Number(item.quantity || 0) *
          (1 - Number(item.appliedDiscount || 0) / 100)
        );
      },
      valueFormatter: params => params.data?.isEmpty || params.value == null ? '' : `L ${Number(params.value || 0).toFixed(2)}`,
      cellClass: params => params.data?.isEmpty ? '' : 'font-bold text-right flex items-center justify-end pr-3',
    },
    {
      headerName: 'Acción',
      flex: 1,
      minWidth: 65,
      maxWidth: 75,
      sortable: false,
      filter: false,
      resizable: false,
      cellRenderer: (params: ICellRendererParams<any>) => {
        const item = params.data;
        if (!item || item.isEmpty) return null;

        return (
          <div className="flex items-center justify-center h-full">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-destructive hover:bg-destructive/10"
              onClick={() => setCart(prev => prev.filter(c => c.id !== item.id))}
              aria-label={`Eliminar ${item.name}`}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        );
      },
    },
  ], [selectedCustomer, canApplyDiscount, toast, categoryMap]);

  useEffect(() => {
      if (hasManualDiscount) {
          setPaymentMethod('Contado');
          setUsePoints(false);
      }
  }, [hasManualDiscount]);

  useEffect(() => {
      if (usePoints) {
          setPaymentMethod('Contado');
      }
  }, [usePoints]);

  useEffect(() => {
      if (paymentMethod === 'Crédito') {
          setUsePoints(false);
      }
  }, [paymentMethod]);

  const totalDiscount = useMemo(() => cart.reduce((acc, item) => acc + (item.currentUnitPrice * (Number(item.quantity) || 0) * ((Number(item.appliedDiscount) || 0) / 100)), 0), [cart]);
  const totalAfterDiscount = subtotal - totalDiscount;
  const pointsToUseValue = useMemo(() => (usePoints && selectedCustomerWithPoints) ? Math.min(selectedCustomerWithPoints.effectivePoints, totalAfterDiscount) : 0, [usePoints, selectedCustomerWithPoints, totalAfterDiscount]);
  const finalTotal = Math.max(0, totalAfterDiscount - pointsToUseValue);

  const { amountOnCredit, amountInCash } = useMemo(() => {
    if (paymentMethod === 'Contado') return { amountOnCredit: 0, amountInCash: finalTotal };
    const downPayment = Number(cashDownPayment) || 0;
    const creditRequested = Math.max(0, finalTotal - downPayment);
    return { amountOnCredit: creditRequested, amountInCash: Math.min(downPayment, finalTotal) };
  }, [paymentMethod, finalTotal, cashDownPayment]);

  const change = useMemo(() => {
    const received = parseFloat(amountReceived.toString());
    return (!isNaN(received) && received >= amountInCash) ? received - amountInCash : 0;
  }, [amountReceived, amountInCash]);

  const isVenderDisabled = useMemo(() => {
      if (cart.length === 0 || isSubmitting) return true;
      
      if (paymentMethod === 'Contado') {
          if (amountInCash > 0) {
              return !amountReceived || Number(amountReceived) < amountInCash - 0.01;
          }
      } else { 
          if (selectedCustomerId === 'anonymous') return true;
          const limit = selectedCustomer?.creditLimit ?? DEFAULT_CREDIT_LIMIT;
          if (totalDebt + amountOnCredit > limit + 0.01) return true;
      }
      
      return false; 
  }, [cart, isSubmitting, amountReceived, amountInCash, paymentMethod, selectedCustomerId, selectedCustomer, totalDebt, amountOnCredit]);

  const handleFinalizeSale = async () => {
    if (!firestore || !user || !currentUserProfile || !activeBranchId || !activeRegisterId) return;
    setIsSubmitting(true);
    const saleId = Date.now().toString().slice(-9);
    const batch = writeBatch(firestore);

    try {
      const now = new Date().toISOString();

      let totalEligibleForPoints = 0;
      cart.forEach(item => {
          const catName = categoryMap.get(item.productCategoryId);
          if (catName && !NO_POINTS_CATEGORIES.includes(catName)) {
              const itemSubtotal = (item.currentUnitPrice * Number(item.quantity)) * (1 - (Number(item.appliedDiscount) / 100));
              totalEligibleForPoints += itemSubtotal;
          }
      });

      const newSale: SaleRecord = {
        id: saleId,
        branchId: activeBranchId,
        cashRegisterId: activeRegisterId,
        saleDate: now,
        sellerId: user.uid,
        sellerName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
        items: cart.map(item => ({
            productItemId: item.id,
            quantity: Number(item.quantity),
            salePrice: item.currentUnitPrice,
            productName: item.name,
            discountApplied: (item.currentUnitPrice * Number(item.quantity) * (Number(item.appliedDiscount)/100)),
            unitsInvolved: Number(item.quantity)
        })),
        subtotal,
        discountApplied: totalDiscount,
        total: finalTotal,
        paymentDetails: {
          method: amountOnCredit > 0 && amountInCash > 0 ? 'Mixto' : paymentMethod,
          amountPaidInCash: amountInCash,
          amountOnCredit,
          pointsUsedValue: pointsToUseValue,
          amountReceived: paymentMethod === 'Contado' ? (Number(amountReceived) || amountInCash) : amountInCash,
          changeGiven: paymentMethod === 'Contado' ? change : 0
        },
        status: 'active',
        customerProfileId: selectedCustomerId === 'anonymous' ? null : selectedCustomerId
      };
      
      batch.set(doc(firestore, 'sale_records', saleId), newSale);
      
      cart.forEach(item => {
        batch.update(doc(firestore, 'product_items', item.id), { stockQuantity: item.stockQuantity - Number(item.quantity) });
      });

      if (amountInCash > 0) {
        const flowRef = doc(collection(firestore, 'cash_flow_records'));
        batch.set(flowRef, {
            id: flowRef.id,
            branchId: activeBranchId,
            cashRegisterId: activeRegisterId,
            type: 'Income',
            amount: amountInCash,
            recordDate: now,
            description: `Venta #${saleId.substring(0, 6)}`,
            createdBy: user.uid,
            createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
            saleId: saleId,
        });
      }

      if (amountOnCredit > 0 && selectedCustomerId !== 'anonymous') {
          const creditRef = doc(collection(firestore, `customer_profiles/${selectedCustomerId}/credit_records`));
          const dueDate = add(new Date(), { months: 1 }).toISOString();
          const newCredit: Omit<CreditRecord, 'id'> = {
              branchId: activeBranchId,
              customerProfileId: selectedCustomerId,
              saleId: saleId,
              creditDate: now,
              dueDate: dueDate,
              amount: amountOnCredit,
              isPaid: false,
              createdBy: user.uid,
              createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
          };
          batch.set(creditRef, { ...newCredit, id: creditRef.id });

          const eventRef = doc(collection(firestore, 'calendar_events'));
          batch.set(eventRef, {
              id: eventRef.id,
              branchId: activeBranchId,
              eventType: 'Payment Due',
              creditRecordId: creditRef.id,
              title: `Cobro: ${selectedCustomer?.fullName}`,
              description: `Venta #${saleId.substring(0,6)} - L ${amountOnCredit.toFixed(2)}`,
              date: dueDate,
              isCompleted: false,
              createdBy: user.uid,
              createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
          });
      }

      if (selectedCustomerId !== 'anonymous' && selectedCustomer) {
          const customerRef = doc(firestore, 'customer_profiles', selectedCustomerId);
          const couldEarnPoints = !hasManualDiscount && paymentMethod === 'Contado' && !usePoints;
          const pointsEarned = couldEarnPoints ? Math.floor(totalEligibleForPoints * 0.05) : 0;
          
          batch.update(customerRef, {
              totalSpent: (selectedCustomer.totalSpent || 0) + finalTotal,
              accumulatedPoints: Math.max(0, (selectedCustomer.accumulatedPoints || 0) - pointsToUseValue + pointsEarned),
              lastPurchaseDate: now,
              updatedAt: now,
              updatedBy: user.uid,
              updatedByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
          });
      }

      await batch.commit();
      const invoiceDataUrl = await generateInvoiceDataUrl(newSale, selectedCustomer || null);
      viewOrPrintInvoice(invoiceDataUrl, true);
      setCart([]); setAmountReceived(''); setSelectedCustomerId('anonymous'); setUsePoints(false); setPaymentMethod('Contado'); setCashDownPayment('0');
      toast({ title: 'Venta Finalizada' });
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGenerateQuotation = async () => {
    if (!firestore || cart.length === 0 || !currentUserProfile) return;
    setIsGeneratingQuotation(true);

    try {
        const now = new Date();
        const expiry = add(now, { days: 10 });
        const quoteId = Math.random().toString(36).substring(2, 8).toUpperCase();
        
        const quotation: Quotation = {
            id: quoteId,
            branchId: activeBranchId || 'main',
            customerProfileId: selectedCustomerId === 'anonymous' ? null : selectedCustomerId,
            items: cart,
            createdAt: now.toISOString(),
            expiryDate: expiry.toISOString(),
            subtotal,
            discountApplied: totalDiscount,
            total: finalTotal,
            createdById: currentUserProfile.id,
            createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`
        };

        await setDoc(doc(firestore, 'quotations', quoteId), quotation);

        const quotationUrl = await generateQuotationDataUrl(quotation, selectedCustomer || null);
        viewOrPrintQuotation(quotationUrl);
        toast({ title: 'Cotización Generada', description: `Presupuesto ${quoteId} válido por 10 días.` });
    } catch (e: any) {
        toast({ variant: 'destructive', title: 'Error', description: e.message });
    } finally {
        setIsGeneratingQuotation(false);
    }
  };

  // --- GESTIÓN DE NOTAS DE CLIENTE ---
  const handleAddNote = async () => {
    if (!firestore || !currentUserProfile || !selectedCustomer || !newNoteText.trim()) return;
    setIsNoteSubmitting(true);
    try {
      const batch = writeBatch(firestore);
      const newNote: ProfileNote = {
        text: newNoteText.trim(),
        date: new Date().toISOString(),
        authorId: currentUserProfile.id,
        authorName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
      };

      const identity = selectedCustomer.identityNumber;
      
      const customersQuery = query(collection(firestore, 'customer_profiles'), where('identityNumber', '==', identity));
      const customersSnap = await getDocs(customersQuery);
      customersSnap.forEach(d => batch.update(d.ref, { notes: arrayUnion(newNote) }));

      const usersQuery = query(collection(firestore, 'users'), where('identityNumber', '==', identity));
      const usersSnap = await getDocs(usersQuery);
      usersSnap.forEach(d => batch.update(d.ref, { notes: arrayUnion(newNote) }));

      await batch.commit();
      toast({ title: 'Nota agregada y sincronizada' });
      setNewNoteText('');
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error al agregar nota', description: e.message });
    } finally {
      setIsNoteSubmitting(false);
    }
  };

  const handleDeleteNote = async () => {
    if (!firestore || !noteToDelete || !selectedCustomer) return;
    try {
      const batch = writeBatch(firestore);
      const identity = selectedCustomer.identityNumber;

      const customersQuery = query(collection(firestore, 'customer_profiles'), where('identityNumber', '==', identity));
      const customersSnap = await getDocs(customersQuery);
      customersSnap.forEach(d => batch.update(d.ref, { notes: arrayRemove(noteToDelete) }));

      const usersQuery = query(collection(firestore, 'users'), where('identityNumber', '==', identity));
      const usersSnap = await getDocs(usersQuery);
      usersSnap.forEach(d => batch.update(d.ref, { notes: arrayRemove(noteToDelete) }));

      await batch.commit();
      toast({ title: 'Nota eliminada globalmente' });
      setNoteToDelete(null);
      setNoteDeleteConfirm('');
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error al eliminar nota', description: e.message });
    }
  };

  const isLoading = isLoadingProducts || isLoadingCustomers || isLoadingCurrentUser || isBranchLoading;
  if (isLoading) return <div className="p-6"><Skeleton className="h-screen w-full" /></div>;

  if (!activeRegisterId) {
      return (
        <div className="flex justify-center items-center h-[calc(100vh-200px)]">
            <Card className="w-full max-w-md border-primary/20 shadow-lg">
                <CardHeader className="text-center">
                    <Monitor className="h-12 w-12 mx-auto text-primary mb-4" />
                    <CardTitle className="text-2xl font-headline">Seleccionar Caja</CardTitle>
                    <CardDescription>Elija la terminal física donde va a trabajar hoy.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    {registers && registers.length > 0 ? (
                        registers.map(reg => (
                            <Button key={reg.id} variant="outline" className="w-full h-14 justify-between text-lg" onClick={() => setActiveRegisterId(reg.id)}>
                                {reg.name}
                                <Monitor className="h-4 w-4 opacity-50" />
                            </Button>
                        ))
                    ) : (
                        <Alert variant="destructive"><AlertCircle className="h-4 w-4" /><AlertTitle>No hay cajas configuradas</AlertTitle><AlertDescription>Un administrador debe crear cajas en Ajustes.</AlertDescription></Alert>
                    )}
                </CardContent>
            </Card>
        </div>
      );
  }

  return (
    <div className="space-y-3 font-mono text-xs">
        {/* Encabezado POS */}
        <div className="flex flex-wrap items-center justify-between bg-muted/40 p-2.5 rounded-md border border-border divide-x divide-border">
            <div className="flex items-center gap-3 pr-4">
                <Monitor className="h-5 w-5 text-primary" />
                <span className="font-bold text-sm tracking-wider uppercase">{registers?.find(r => r.id === activeRegisterId)?.name}</span>
                {activeSession ? (
                    <Badge variant="outline" className="bg-green-50 text-green-700 border-green-300 font-sans">SESIÓN ABIERTA</Badge>
                ) : (
                    <div className="flex items-center gap-2">
                        <Badge variant="destructive" className="font-sans">CAJA CERRADA (Solo Cotizaciones)</Badge>
                        <Button size="sm" onClick={() => setIsOpeningCash(true)} className="h-7 gap-1 font-sans">
                            <PlayCircle className="h-3 w-3" /> ABRIR CAJA
                        </Button>
                    </div>
                )}
            </div>
            <div className="flex items-center gap-3 pl-4">
                {activeSession && (
                    <div 
                        onClick={() => setIsMovementsSheetOpen(true)}
                        className="flex items-center gap-2 px-3 py-1 bg-background border border-border rounded cursor-pointer hover:border-primary transition-all shadow-sm"
                    >
                        <Wallet className="h-4 w-4 text-primary" />
                        <span className="font-bold text-xs">Caja: {formatCurrency(currentRegisterCash)}</span>
                    </div>
                )}
                <Button variant="outline" size="sm" onClick={() => setActiveRegisterId(null)} className="h-7 text-[10px] uppercase font-bold font-sans">Cambiar Terminal</Button>
            </div>
        </div>

        {/* Panel Principal */}
        <div className="flex flex-col lg:flex-row border border-border rounded-lg shadow-sm bg-border gap-[1px] overflow-hidden min-h-[650px]">
            
            {/* COLUMNA IZQUIERDA (Escáner, Grilla y Cliente) */}
            <div className={cn(
                "bg-background flex flex-col divide-y divide-border transition-all duration-300 ease-in-out",
                isSidebarCollapsed ? "flex-1" : "lg:w-2/3"
            )}>
                
                {/* 1. SECCIÓN ESCÁNER */}
                <div className="p-2.5 bg-muted/20 flex flex-col sm:flex-row items-center gap-3">
                    <div className="relative flex-1 w-full">
                        <Barcode className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
                        <Input 
                            ref={barcodeInputRef} 
                            placeholder="Escanee código de producto o cotización..." 
                            className="pl-10 h-10 text-sm font-mono border-border bg-background" 
                            value={barcode} 
                            onChange={(e) => setBarcode(e.target.value)} 
                            onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                    handleBarcodeScan(barcode);
                                    setBarcode('');
                                }
                            }} 
                        />
                    </div>
                    <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                        <MissingProductDialog />
                        <Button variant="outline" size="sm" className="gap-2 h-10 border-border font-sans" onClick={() => setCart([])} disabled={cart.length === 0}>
                            <Trash2 className="h-4 w-4 text-destructive" /> Vaciar
                        </Button>
                    </div>
                </div>

                {/* 2. GRILLA TIPO TABLA DEFINIDA (AG GRID POS) */}
                <div className="flex-1 bg-background flex flex-col min-h-[400px]">
                    <div className="ag-theme-quartz w-full flex-1 font-sans" style={{ height: '100%' }}>
                      <AgGridReact
                        rowData={gridData}
                        columnDefs={salesGridColumnDefs}
                        theme={themeQuartz}
                        defaultColDef={{
                          sortable: false,
                          filter: false,
                          resizable: true,
                          suppressHeaderMenuButton: true,
                        }}
                        headerHeight={32}
                        rowHeight={48}
                        animateRows={false}
                        stopEditingWhenCellsLoseFocus={true}
                        singleClickEdit={true}
                        suppressCellFocus={false}
                        suppressKeyboardEvent={handleSuppressKeyboardEvent}
                        navigateToNextCell={(params) => {
                          const { key, currentCellPosition } = params;
                          if (!currentCellPosition) return null;

                          let nextRowIndex = currentCellPosition.rowIndex;
                          let nextColumn = currentCellPosition.column;

                          if (key === 'ArrowUp') {
                            nextRowIndex = Math.max(0, currentCellPosition.rowIndex - 1);
                          } else if (key === 'ArrowDown' || key === 'Enter') {
                            nextRowIndex = Math.min(gridData.length - 1, currentCellPosition.rowIndex + 1);
                          }

                          return {
                            rowIndex: nextRowIndex,
                            column: nextColumn,
                            rowPinned: currentCellPosition.rowPinned,
                          };
                        }}
                        onGridReady={(params: GridReadyEvent) => {
                          gridApiRef.current = params.api;
                        }}
                        onCellValueChanged={handleSalesGridCellChanged}
                        getRowId={params => params.data.id}
                        rowClassRules={{
                          'bg-sky-50/40': params => !params.data?.isEmpty && params.rowIndex % 2 === 0,
                          'bg-background': params => !params.data?.isEmpty && params.rowIndex % 2 !== 0,
                          'bg-muted/10 text-muted-foreground/40': params => params.data?.isEmpty,
                        }}
                      />
                    </div>

                    {/* Barra Inferior Informativa de Atajos de Teclado */}
                    {!isSidebarCollapsed && (
                        <div className="bg-amber-50/50 border-t border-border px-3 py-1.5 flex flex-wrap items-center justify-between text-[11px] font-sans text-amber-900/80 select-none">
                            <div className="flex items-center gap-4">
                            <span className="flex items-center gap-1 font-semibold">
                                Navegación:
                                <span className="inline-flex gap-0.5 bg-background border border-amber-200 rounded px-1 text-[10px]">
                                <ArrowUp className="h-3 w-3 inline" />
                                <ArrowDown className="h-3 w-3 inline" />
                                <ArrowLeft className="h-3 w-3 inline" />
                                <ArrowRight className="h-3 w-3 inline" />
                                </span>
                            </span>
                            <span className="flex items-center gap-1">
                                Editar celda: <kbd className="bg-background border border-amber-200 rounded px-1 font-mono text-[10px] shadow-xs">Enter</kbd>
                            </span>
                            </div>
                            <div className="flex items-center gap-3">
                            <span className="flex items-center gap-1">
                                Siguiente: <kbd className="bg-background border border-amber-200 rounded px-1 font-mono text-[10px] shadow-xs">Tab</kbd>
                            </span>
                            </div>
                        </div>
                    )}
                </div>

                {/* 3. PERFIL DE CLIENTE Y NOTAS (Oculto si colapsado para ocupar todo el espacio) */}
                {selectedCustomer && !isSidebarCollapsed && (
                    <div className="p-3 bg-muted/10 divide-y divide-border space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                            <div className="flex items-center gap-2 font-bold font-sans text-sm text-primary">
                                <UserCheck className="h-4 w-4" />
                                <span>CLIENTE: {selectedCustomer.fullName}</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <Badge variant="outline" className={`px-2 py-0.5 text-[10px] font-bold ${customerRating.color}`}>{customerRating.level}</Badge>
                                {selectedCustomer.isWholesaler && <Badge variant="secondary" className="bg-primary/20 text-primary border-primary/30 text-[10px]">MAYORISTA</Badge>}
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3">
                            <div className="space-y-2">
                                {isDelinquent && (
                                    <div className="bg-destructive/10 text-destructive p-2 rounded border border-destructive/20 text-[10px] font-bold animate-pulse flex items-center gap-2 uppercase">
                                        <AlertTriangle className="h-3 w-3" /> Mora Activa: {maxMoraDays} días
                                    </div>
                                )}
                                <div className="p-2 bg-background rounded border border-border">
                                    <p className="text-[10px] text-muted-foreground uppercase font-bold">Deuda Actual</p>
                                    <p className={`text-xl font-bold ${totalDebt > 0 ? 'text-destructive' : 'text-green-600'}`}>{formatCurrency(totalDebt)}</p>
                                </div>
                            </div>
                            <div className="space-y-2">
                                <p className="text-[10px] font-bold uppercase text-muted-foreground flex items-center gap-1"><MessageSquare className="h-3 w-3" /> Notas Rápidas</p>
                                <div className="flex gap-2">
                                  <Textarea 
                                    placeholder="Anotación..." 
                                    className="text-xs h-10 min-h-[30px] resize-none border-border bg-background"
                                    value={newNoteText}
                                    onChange={(e) => setNewNoteText(e.target.value)}
                                  />
                                  <Button size="icon" className="h-10 w-10 shrink-0" onClick={handleAddNote} disabled={!newNoteText.trim() || isNoteSubmitting}>
                                    {isNoteSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                                  </Button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

            </div>

            {/* COLUMNA DERECHA (Panel de Liquidación / Totales) */}
            <div className={cn(
                "bg-background flex flex-col divide-y divide-border transition-all duration-300 ease-in-out shrink-0",
                isSidebarCollapsed ? "lg:w-[120px]" : "lg:w-1/3"
            )}>
                
                {/* Cabecera del Panel */}
                <div className="p-3 bg-muted/40 flex items-center justify-between border-b border-border">
                    {!isSidebarCollapsed && (
                        <div>
                            <h3 className="font-sans font-bold text-sm tracking-wide uppercase text-foreground">CÁLCULO Y LIQUIDACIÓN</h3>
                            <p className="text-[10px] text-muted-foreground leading-none">Cierre de operación</p>
                        </div>
                    )}
                    <Button 
                        variant="ghost" 
                        size="icon" 
                        className={cn("h-8 w-8 ml-auto", isSidebarCollapsed && "mx-auto")} 
                        onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
                    >
                        {isSidebarCollapsed ? <ChevronLeft className="h-5 w-5" /> : <ChevronRight className="h-5 w-5" />}
                    </Button>
                </div>

                {/* SECCIONES COMPLETAS (Solo si expandido) */}
                {!isSidebarCollapsed ? (
                    <>
                        {/* Selección de Cliente */}
                        <div className="p-3 space-y-1.5 bg-background">
                            <Label className="text-[11px] uppercase font-bold text-muted-foreground">Cliente</Label>
                            <CustomerCombobox customers={activeCustomers} value={selectedCustomerId} onChange={setSelectedCustomerId} />
                        </div>

                        {/* Canje de Puntos */}
                        {selectedCustomerWithPoints && (
                            <div className="p-3 bg-indigo-50/50 space-y-2">
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-1.5">
                                        <Gem className="h-4 w-4 text-indigo-600" />
                                        <Label className="text-[10px] font-bold text-indigo-700 uppercase">Canjear Puntos</Label>
                                    </div>
                                    <Switch checked={usePoints} onCheckedChange={setUsePoints} disabled={!canUsePoints} />
                                </div>
                                <div className="flex justify-between items-center text-[10px]">
                                    <span className="text-indigo-600">Disp: {formatCurrency(selectedCustomerWithPoints.effectivePoints)}</span>
                                    {usePoints && <span className="font-bold text-indigo-700">-{formatCurrency(pointsToUseValue)}</span>}
                                </div>
                            </div>
                        )}

                        {/* Modo de Pago */}
                        <div className="p-3 bg-orange-50/30 space-y-2">
                            <div className="flex items-center gap-1.5">
                                <HandCoins className="h-4 w-4 text-orange-600" />
                                <Label className="text-[10px] font-bold text-orange-700 uppercase">Modo de Pago</Label>
                            </div>
                            <RadioGroup value={paymentMethod} onValueChange={(v) => setPaymentMethod(v as any)} className="flex gap-4 pt-1">
                                <div className="flex items-center space-x-1.5"><RadioGroupItem value="Contado" id="r1" /><Label htmlFor="r1" className="text-xs">Contado</Label></div>
                                <div className="flex items-center space-x-1.5"><RadioGroupItem value="Crédito" id="r2" disabled={!canUseCredit} /><Label htmlFor="r2" className={cn("text-xs", !canUseCredit && "opacity-50")}>Crédito</Label></div>
                            </RadioGroup>
                            {paymentMethod === 'Crédito' && (
                                <div className="space-y-1 pt-2 border-t border-orange-200">
                                    <Label className="text-[10px]">Prima (L)</Label>
                                    <Input type="number" value={cashDownPayment} onChange={(e) => setCashDownPayment(e.target.value)} className="h-7 text-xs" />
                                </div>
                            )}
                        </div>

                        {/* Desglose de Totales */}
                        <div className="p-3 space-y-1.5 bg-background divide-y divide-border">
                            <div className="flex justify-between text-xs pb-1"><span className="text-muted-foreground">Subtotal:</span><span className="font-bold">{formatCurrency(subtotal)}</span></div>
                            <div className="flex justify-between text-xs py-1 text-destructive"><span>Descuentos:</span><span>- {formatCurrency(totalDiscount)}</span></div>
                            {usePoints && <div className="flex justify-between text-xs py-1 text-indigo-600"><span>Puntos:</span><span>- {formatCurrency(pointsToUseValue)}</span></div>}
                            <div className="flex justify-between text-base font-bold pt-2 text-primary"><span>Total:</span><span>{formatCurrency(finalTotal)}</span></div>
                        </div>
                    </>
                ) : (
                    /* MODO COMPACTO (Aprovechamiento de Espacio) */
                    <div className="flex-1 flex flex-col divide-y divide-border/30 bg-primary/5">
                        <div className="p-2 text-center w-full bg-background/50 border-b">
                            <p className="text-[8px] font-bold uppercase text-muted-foreground">Total Neto</p>
                            <p className="text-sm font-black text-primary leading-tight">{formatCurrency(finalTotal).replace('L ', 'L')}</p>
                        </div>
                        
                        {/* Bloques de Información de Cobro Proporcional */}
                        {paymentMethod === 'Contado' && (
                            <div className="flex-1 flex flex-col divide-y divide-border/30">
                                <div className="flex-1 flex flex-col items-center justify-center p-2 text-center">
                                    <p className="text-[9px] font-bold uppercase text-muted-foreground mb-1">Recibido</p>
                                    <p className="text-sm font-bold font-mono">
                                        {amountReceived ? `L ${Number(amountReceived).toFixed(0)}` : 'L 0'}
                                    </p>
                                </div>
                                <div className="flex-1 flex flex-col items-center justify-center p-2 text-center bg-green-500/10">
                                    <p className="text-[9px] font-bold uppercase text-green-700 mb-1">Cambio</p>
                                    <p className="text-base font-black font-mono text-green-600 leading-none">
                                        {change > 0 ? `L ${change.toFixed(0)}` : 'L 0'}
                                    </p>
                                </div>
                            </div>
                        )}
                        
                        {paymentMethod === 'Crédito' && (
                            <div className="flex-1 flex items-center justify-center p-2">
                                <Badge variant="outline" className="text-[8px] py-0.5 bg-orange-50 border-orange-200 text-orange-700 font-bold uppercase">A CRÉDITO</Badge>
                            </div>
                        )}

                        {(totalDiscount > 0 || usePoints) && (
                            <div className="p-2 space-y-1">
                                {totalDiscount > 0 && (
                                    <div className="flex justify-between items-center text-[8px] font-bold text-destructive">
                                        <span>DESC:</span>
                                        <span>-{totalDiscount.toFixed(0)}</span>
                                    </div>
                                )}
                                {usePoints && (
                                     <div className="flex justify-between items-center text-[8px] font-bold text-indigo-600">
                                        <span>PTS:</span>
                                        <span>-{pointsToUseValue.toFixed(0)}</span>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )}

                {/* SECCIÓN DE ACCIÓN (Siempre visible abajo) */}
                <div className={cn("bg-background mt-auto", isSidebarCollapsed ? "p-2 space-y-2" : "p-3 space-y-3")}>
                    
                    {paymentMethod === 'Contado' && (
                        <div className="space-y-1.5">
                            {!isSidebarCollapsed && <Label className="text-[11px] uppercase font-bold text-muted-foreground">Efectivo Recibido</Label>}
                            <Input 
                                type="number" 
                                step="0.01" 
                                placeholder={isSidebarCollapsed ? "Recibí" : "L 0.00"}
                                value={amountReceived} 
                                onChange={(e) => setAmountReceived(e.target.value)} 
                                className={cn(
                                    "font-bold font-mono border-border transition-all",
                                    isSidebarCollapsed ? "h-10 text-xs text-center p-1" : "h-10 text-base",
                                    Number(amountReceived) < amountInCash - 0.01 && amountInCash > 0 && 'border-destructive ring-destructive'
                                )}
                            />
                            {!isSidebarCollapsed && amountInCash > 0 && (
                                <div className="flex justify-between items-center text-lg font-bold text-green-600 bg-green-50 p-2.5 rounded border border-green-200">
                                    <span>Cambio:</span>
                                    <span>{formatCurrency(change)}</span>
                                </div>
                            )}
                        </div>
                    )}

                    <div className="space-y-2">
                        <Button 
                            className={cn(
                                "w-full font-sans font-bold tracking-wider uppercase transition-all shadow-md",
                                isSidebarCollapsed ? "h-14 text-[10px] leading-tight px-1" : "h-12 text-sm"
                            )} 
                            onClick={handleFinalizeSale} 
                            disabled={isVenderDisabled || !activeSession}
                        >
                            {isSubmitting ? (
                                <Loader2 className="animate-spin h-5 w-5" />
                            ) : isSidebarCollapsed ? (
                                <div className="flex flex-col items-center">
                                    <CornerDownLeft className="h-4 w-4 mb-0.5" />
                                    VENDER
                                </div>
                            ) : "VENDER (FINALIZAR)"}
                        </Button>
                        
                        {!isSidebarCollapsed ? (
                            <Button 
                                variant="outline" 
                                className="w-full h-10 gap-2 border-border font-sans text-xs" 
                                onClick={handleGenerateQuotation} 
                                disabled={cart.length === 0 || isGeneratingQuotation}
                            >
                                {isGeneratingQuotation ? <Loader2 className="animate-spin h-4 w-4" /> : <ClipboardList className="h-4 w-4" />}
                                GENERAR COTIZACIÓN
                            </Button>
                        ) : (
                            <Button 
                                variant="outline" 
                                size="icon"
                                title="Cotización"
                                className="w-full h-10 border-border" 
                                onClick={handleGenerateQuotation} 
                                disabled={cart.length === 0 || isGeneratingQuotation}
                            >
                                <ClipboardList className="h-4 w-4" />
                            </Button>
                        )}
                    </div>
                </div>

            </div>

        </div>

        {/* Diálogos */}
        <OpenCashRegisterDialog 
            open={isOpeningCash} 
            onOpenChange={setIsOpeningCash} 
            registerId={activeRegisterId || ''} 
            onSuccess={() => {}} 
        />
        <SessionMovementsSheet 
            open={isMovementsSheetOpen} 
            onOpenChange={setIsMovementsSheetOpen} 
            movements={sessionMovements || []} 
            session={activeSession}
            registerName={registers?.find(r => r.id === activeRegisterId)?.name || 'N/A'}
        />
    </div>
  );
}
