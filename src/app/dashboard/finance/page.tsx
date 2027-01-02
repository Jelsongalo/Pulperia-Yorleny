'use client';
import { useMemo, useState } from 'react';
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, collectionGroup, query, where, writeBatch, doc, getDoc, getDocs, updateDoc } from 'firebase/firestore';
import type { CashFlowRecord, CreditRecord, CustomerProfile, SaleRecord, CompanyDebt, UserProfile, CashOpeningRecord, ReturnRecord } from '@/lib/types';
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, Loader2, Landmark, Ban, Wallet, Monitor, User, Undo2, MessageSquare, History } from 'lucide-react';
import { viewOrPrintInvoice, generateInvoiceDataUrl } from '@/lib/invoice-generator';
import { useToast } from '@/hooks/use-toast';
import Link from 'next/link';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { differenceInDays } from 'date-fns';
import { useBranch, useCurrentDashboardUser } from '../layout';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AddDepositDialog } from './components/add-deposit-dialog';
import { AddBankMovementDialog } from './components/add-bank-movement-dialog';
import { AddCompanyDebtDialog } from './components/add-company-debt-dialog';
import { CompanyDebtPaymentsDialog } from './components/company-debt-payments-dialog';
import { AddMovementDialog } from './components/add-movement-dialog';
import { Separator } from '@/components/ui/separator';


export default function FinancePage() {
  const firestore = useFirestore();
  const [invoiceSearchTerm, setInvoiceSearchTerm] = useState('');
  const [processingSaleId, setProcessingSaleId] = useState<string | null>(null);
  const [annullingSale, setAnnullingSale] = useState<SaleRecord | null>(null);
  const [annullingBankRecord, setAnnullingBankRecord] = useState<CashFlowRecord | null>(null);
  const [annulConfirmationText, setAnnulConfirmationText] = useState('');
  const [managingDebt, setManagingDebt] = useState<CompanyDebt | null>(null);

  const { toast } = useToast();
  const { activeBranchId, isBranchLoading, branches } = useBranch();
  const { isOwner, isManager, isLoading: isUserLoading, userProfile: currentUserProfile } = useCurrentDashboardUser();

  const isPrivileged = isOwner || isManager;

  const cashFlowQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    return collection(firestore, 'cash_flow_records');
  }, [firestore]);

  const activeSessionsQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    return query(collection(firestore, 'cash_opening_records'), where('status', '==', 'open'));
  }, [firestore]);

  const ownersQuery = useMemoFirebase(() => {
    if (!firestore || !isPrivileged) return null;
    return query(collection(firestore, 'users'), where('role', '==', 'Owner'));
  }, [firestore, isPrivileged]);

  const creditsQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    if (isOwner) return collectionGroup(firestore, 'credit_records');
    if (activeBranchId) return query(collectionGroup(firestore, 'credit_records'), where('branchId', '==', activeBranchId));
    return null;
  }, [firestore, activeBranchId, isOwner]);

  const companyDebtsQuery = useMemoFirebase(() => {
      if (!firestore) return null;
      if (isOwner) return collection(firestore, 'company_debts');
      if (activeBranchId) return query(collection(firestore, 'company_debts'), where('branchId', '==', activeBranchId));
      return null;
  }, [firestore, activeBranchId, isOwner]);

  const customerProfilesQuery = useMemoFirebase(() => (
    firestore ? collection(firestore, 'customer_profiles') : null
  ), [firestore]);

  const salesQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    if (isOwner) return collection(firestore, 'sale_records');
    if (activeBranchId) return query(collection(firestore, 'sale_records'), where('branchId', '==', activeBranchId));
    return null;
  }, [firestore, activeBranchId, isOwner]);

  const returnsQuery = useMemoFirebase(() => {
      if (!firestore) return null;
      if (isOwner) return collection(firestore, 'return_records');
      if (activeBranchId) return query(collection(firestore, 'return_records'), where('branchId', '==', activeBranchId));
      return null;
  }, [firestore, activeBranchId, isOwner]);

  const { data: allCashFlowRecords, isLoading: isLoadingCashFlow, refetch: refetchCashFlow } = useCollection<CashFlowRecord>(cashFlowQuery);
  const { data: activeSessions, isLoading: isLoadingSessions } = useCollection<CashOpeningRecord>(activeSessionsQuery);
  const { data: owners, isLoading: isLoadingOwners } = useCollection<UserProfile>(ownersQuery);
  const { data: allCreditRecords, isLoading: isLoadingCredits } = useCollection<CreditRecord>(creditsQuery);
  const { data: customerProfiles, isLoading: isLoadingCustomers } = useCollection<CustomerProfile>(customerProfilesQuery);
  const { data: allSales, isLoading: isLoadingSales, refetch: refetchSales } = useCollection<SaleRecord>(salesQuery);
  const { data: allCompanyDebts, isLoading: isLoadingCompanyDebts, refetch: refetchCompanyDebts } = useCollection<CompanyDebt>(companyDebtsQuery);
  const { data: returnRecords, isLoading: isLoadingReturns } = useCollection<ReturnRecord>(returnsQuery);
  
  // --- CASH FUND CALCULATIONS ---
  const efectivoSummary = useMemo(() => {
    if (!allCashFlowRecords || !activeSessions || !branches) return { bank: 0, registers: 0, owners: [], total: 0, registerDetails: [] };

    const bankBalance = allCashFlowRecords
        .filter(t => t.branchId === '__bank__' && t.status !== 'annulled')
        .reduce((acc, t) => t.type === 'Income' ? acc + t.amount : acc - t.amount, 0);

    const ownerBalances = (owners || []).map(owner => {
        const balance = allCashFlowRecords
            .filter(t => t.branchId === `__owner_cash_${owner.id}__` && t.status !== 'annulled')
            .reduce((acc, t) => t.type === 'Income' ? acc + t.amount : acc - t.amount, 0);
        return { ...owner, balance };
    });

    const registerDetails = activeSessions
        .filter(session => !!session.cashRegisterId)
        .map(session => {
            const sessionMovements = allCashFlowRecords.filter(m => 
                m.branchId === session.branchId && 
                m.cashRegisterId === session.cashRegisterId && 
                m.recordDate >= session.openingDate &&
                m.status !== 'annulled'
            );
            const movementsTotal = sessionMovements.reduce((acc, m) => m.type === 'Income' ? acc + m.amount : acc - m.amount, 0);
            const currentCash = session.initialFund + movementsTotal;
            const branchName = branches.find(b => b.id === session.branchId)?.name || 'N/A';
            return { branchName, registerId: session.cashRegisterId, amount: currentCash };
        });

    const totalInRegisters = registerDetails.reduce((acc, r) => acc + r.amount, 0);
    const totalInOwners = ownerBalances.reduce((acc, o) => acc + o.balance, 0);
    const grandTotal = bankBalance + totalInRegisters + totalInOwners;

    return { 
        bank: bankBalance, 
        registers: totalInRegisters, 
        owners: ownerBalances, 
        total: grandTotal,
        registerDetails
    };
  }, [allCashFlowRecords, activeSessions, branches, owners]);

  const extraordinaryMovements = useMemo(() => {
    if (!allCashFlowRecords || !activeBranchId) return [];
    return allCashFlowRecords
        .filter(cf => cf.branchId === activeBranchId && cf.type === 'Expense' && cf.status !== 'annulled' && !cf.description.startsWith('Pago de salario') && !cf.description.startsWith('Devolución de venta') && !cf.description.startsWith('Transferencia a cuenta bancaria'))
        .sort((a,b) => new Date(b.recordDate).getTime() - new Date(a.recordDate).getTime());
  }, [allCashFlowRecords, activeBranchId]);

  const bankTransactions = useMemo(() => {
    if (!allCashFlowRecords) return [];
    return allCashFlowRecords
        .filter(t => t.branchId === '__bank__')
        .sort((a,b) => new Date(b.recordDate).getTime() - new Date(a.recordDate).getTime());
  }, [allCashFlowRecords]);

  const pendingCreditRecords = useMemo(() => {
    if (!allCreditRecords || !activeBranchId) return [];
    return allCreditRecords.filter(cr => !cr.isPaid && (cr.branchId === activeBranchId || (!cr.branchId && activeBranchId === 'main')));
  }, [allCreditRecords, activeBranchId]);

  const totalCreditsAmount = useMemo(() => {
    return pendingCreditRecords.reduce((acc, cr) => acc + (cr.remainingAmount ?? cr.amount), 0);
  }, [pendingCreditRecords]);

  const companyDebts = useMemo(() => {
    if (!allCompanyDebts) return [];
    if (isOwner && activeBranchId) {
        return allCompanyDebts.filter(d => d.branchId === activeBranchId || (!d.branchId && activeBranchId === 'main'));
    }
    return allCompanyDebts;
  }, [allCompanyDebts, activeBranchId, isOwner]);

  const totalCompanyDebt = useMemo(() => {
    return companyDebts
        .filter(d => d.status === 'active')
        .reduce((acc, d) => acc + d.remainingBalance, 0);
  }, [companyDebts]);

  const customerMap = useMemo(() => {
    if (!customerProfiles) return new Map();
    return new Map(customerProfiles.map(c => [c.id, c]));
  }, [customerProfiles]);
  
  const branchMap = useMemo(() => new Map(branches.map(b => [b.id, b.name])), [branches]);

  const creditsWithCustomerNames = useMemo(() => {
    return pendingCreditRecords?.map(cr => ({
      ...cr,
      customerName: customerMap.get(cr.customerProfileId)?.fullName || 'Cliente Desconocido'
    })) || [];
  }, [pendingCreditRecords, customerMap]);

  const filteredSales = useMemo(() => {
    if (!allSales || !activeBranchId) return [];
    const sales = allSales.filter(s => s.branchId === activeBranchId || (!s.branchId && activeBranchId === 'main'));
    const sortedSales = [...sales].sort((a,b) => new Date(b.saleDate).getTime() - new Date(a.saleDate).getTime());

    if (!invoiceSearchTerm) return sortedSales;

    return sortedSales.filter(sale => {
      const customerName = sale.customerProfileId ? customerMap.get(sale.customerProfileId)?.fullName : 'Cliente Anónimo';
      return customerName?.toLowerCase().includes(invoiceSearchTerm.toLowerCase()) || sale.id.toLowerCase().includes(invoiceSearchTerm.toLowerCase());
    })

  }, [allSales, activeBranchId, invoiceSearchTerm, customerMap]);
  
  const sortedReturns = useMemo(() => {
      if (!returnRecords) return [];
      return [...returnRecords].sort((a, b) => new Date(b.returnDate).getTime() - new Date(a.returnDate).getTime());
  }, [returnRecords]);

  const handleViewInvoice = async (sale: SaleRecord) => {
    if (!sale) return;
    setProcessingSaleId(sale.id);
    
    try {
        const customer = sale.customerProfileId ? (customerMap.get(sale.customerProfileId) || null) : null;
        
        let status: 'PAGADO' | 'PENDIENTE DE PAGO' | 'ANULADA' | undefined = undefined;
        if (sale.status === 'annulled') {
            status = 'ANULADA';
        } else if (sale.paymentDetails.amountOnCredit > 0) {
            const creditForSale = allCreditRecords?.find(cr => cr.saleId === sale.id);
            if (creditForSale) {
                status = creditForSale.isPaid ? 'PAGADO' : 'PENDIENTE DE PAGO';
            } else {
                status = 'PENDIENTE DE PAGO';
            }
        } else {
            status = 'PAGADO';
        }

        const invoiceDataUrl = await generateInvoiceDataUrl(sale, customer, status);
        viewOrPrintInvoice(invoiceDataUrl, false);
    } catch (error) {
        console.error("Failed to generate invoice:", error);
        toast({
            variant: "destructive",
            title: "Error al generar factura",
            description: "No se pudo crear el PDF. Intente de nuevo.",
        });
    } finally {
        setProcessingSaleId(null);
    }
  };

  const handleAnnulSale = async () => {
    if (!firestore || !annullingSale || !currentUserProfile || !activeBranchId) {
        toast({ variant: 'destructive', title: 'Error', description: 'No se puede anular la venta. Falta información.' });
        return;
    }

    setProcessingSaleId(annullingSale.id);

    try {
        const batch = writeBatch(firestore);
        const now = new Date().toISOString();
        const auditInfo = {
            updatedAt: now,
            updatedBy: currentUserProfile.id,
            updatedByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
        };

        const saleRef = doc(firestore, 'sale_records', annullingSale.id);
        batch.update(saleRef, { status: 'annulled', ...auditInfo });

        for (const item of annullingSale.items) {
            const productRef = doc(firestore, 'product_items', item.productItemId);
            const productDoc = await getDoc(productRef);
            if (productDoc.exists()) {
                const currentStock = productDoc.data().stockQuantity;
                batch.update(productRef, { stockQuantity: currentStock + (item.unitsInvolved || item.quantity) });
            }
        }

        const cashFlowRef = doc(collection(firestore, 'cash_flow_records'));
        batch.set(cashFlowRef, {
            id: cashFlowRef.id,
            branchId: annullingSale.branchId,
            cashRegisterId: annullingSale.cashRegisterId,
            recordDate: now,
            type: 'Expense',
            description: `Anulación de venta #${annullingSale.id.substring(0, 6)}`,
            amount: annullingSale.total,
            createdBy: currentUserProfile.id,
            createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
            saleId: annullingSale.id,
            status: 'active'
        } as Omit<CashFlowRecord, 'id'>);

        if (annullingSale.customerProfileId) {
            const customerRef = doc(firestore, 'customer_profiles', annullingSale.customerProfileId);
            const customerDoc = await getDoc(customerRef);
            if (customerDoc.exists()) {
                const customerData = customerDoc.data() as CustomerProfile;
                const pointsUsed = annullingSale.paymentDetails.pointsUsedValue || 0;
                
                const hadDiscount = annullingSale.discountApplied > 0;
                const wasCreditSale = annullingSale.paymentDetails.amountOnCredit > 0;
                const wasUsingPoints = pointsUsed > 0;
                const couldAccumulatePoints = !hadDiscount && !wasCreditSale && !wasUsingPoints;
                
                const pointsEarned = couldAccumulatePoints ? Math.floor(annullingSale.total * 0.05) : 0;
                
                const newTotalSpent = (customerData.totalSpent || 0) - annullingSale.total;
                const newPoints = (customerData.accumulatedPoints || 0) + pointsUsed - pointsEarned;

                batch.update(customerRef, {
                    totalSpent: Math.max(0, newTotalSpent),
                    accumulatedPoints: Math.max(0, newPoints),
                });
            }
        }

        if (annullingSale.paymentDetails.amountOnCredit > 0 && annullingSale.customerProfileId) {
            const creditQuery = query(
                collection(firestore, `customer_profiles/${annullingSale.customerProfileId}/credit_records`),
                where('saleId', '==', annullingSale.id)
            );
            const creditSnap = await getDocs(creditQuery);
            if (!creditSnap.empty) {
                const creditDoc = creditSnap.docs[0];
                batch.delete(creditDoc.ref);

                const calendarQuery = query(
                    collection(firestore, 'calendar_events'),
                    where('creditRecordId', '==', creditDoc.id)
                );
                const calendarSnap = await getDocs(calendarQuery);
                if (!calendarSnap.empty) {
                    batch.delete(calendarSnap.docs[0].ref);
                }
            }
        }

        await batch.commit();
        toast({ title: "Venta Anulada", description: `La venta #${annullingSale.id.substring(0, 8)} ha sido anulada.` });
        refetchSales();
    } catch (error: any) {
        toast({ variant: 'destructive', title: 'Error al anular', description: error.message });
    } finally {
        setProcessingSaleId(null);
        setAnnullingSale(null);
        setAnnulConfirmationText('');
    }
  };

  const handleAnnulBankRecord = async () => {
    if (!firestore || !annullingBankRecord) return;
    try {
        const recordRef = doc(firestore, 'cash_flow_records', annullingBankRecord.id);
        await updateDoc(recordRef, { status: 'annulled' });
        toast({ title: "Movimiento Anulado" });
        refetchCashFlow();
    } catch (error: any) {
        toast({ variant: 'destructive', title: 'Error al anular', description: error.message });
    } finally {
        setAnnullingBankRecord(null);
        setAnnulConfirmationText('');
    }
  };

  const formatCurrency = (value: number) => `L ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  
  const formatSafeDate = (dateString: string) => {
    const d = new Date(dateString);
    if (dateString.includes('T00:00:00.000Z')) {
        return new Date(d.getTime() + d.getTimezoneOffset() * 60000).toLocaleDateString('es-HN');
    }
    return d.toLocaleDateString('es-HN');
  };

  const isLoading = isLoadingCashFlow || isLoadingCredits || isLoadingCustomers || isLoadingSales || isBranchLoading || isUserLoading || isLoadingCompanyDebts || isLoadingSessions || isLoadingOwners || isLoadingReturns;

  return (
    <>
    <Tabs defaultValue="balance" className="w-full">
      <TabsList className="flex flex-wrap h-auto w-full justify-start bg-muted p-1 gap-1">
        <TabsTrigger value="balance" className="flex-1 min-w-[80px]">Saldo</TabsTrigger>
        <TabsTrigger value="credits" className="flex-1 min-w-[80px]">Créditos</TabsTrigger>
        <TabsTrigger value="company_debts" className="flex-1 min-w-[80px]">Deudas</TabsTrigger>
        <TabsTrigger value="movements" className="flex-1 min-w-[80px]">Movimientos</TabsTrigger>
        <TabsTrigger value="invoices" className="flex-1 min-w-[80px]">Facturas</TabsTrigger>
        <TabsTrigger value="returns" className="flex-1 min-w-[80px]">Devoluciones</TabsTrigger>
        {isOwner && <TabsTrigger value="fund" className="flex-1 min-w-[100px]">Fondo Efectivo</TabsTrigger>}
      </TabsList>
      
      <TabsContent value="balance" className="mt-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Saldo de Caja Local</CardTitle>
              <CardDescription>Historial de ingresos y gastos de la sucursal activa.</CardDescription>
            </div>
            <div className="flex items-center gap-2">
              {isOwner && <AddDepositDialog onSuccess={refetchCashFlow} />}
              <AddMovementDialog onSuccess={refetchCashFlow} />
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Descripción</TableHead>
                  <TableHead>Registrado por</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead className="text-right">Monto</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading && Array.from({ length: 3 }).map((_, i) => (
                  <TableRow key={i}><TableCell colSpan={5}><Skeleton className="h-9 w-full" /></TableCell></TableRow>
                ))}
                {!isLoading && allCashFlowRecords?.filter(cf => cf.branchId === activeBranchId && cf.status !== 'annulled').sort((a,b) => new Date(b.recordDate).getTime() - new Date(a.recordDate).getTime()).map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>{formatSafeDate(item.recordDate)}</TableCell>
                    <TableCell className="font-medium">{item.description}</TableCell>
                    <TableCell>{item.createdByName || 'Sistema'}</TableCell>
                    <TableCell>
                      <Badge variant={item.type === 'Income' ? 'outline' : 'destructive'}>{item.type === 'Income' ? 'Ingreso': 'Gasto'}</Badge>
                    </TableCell>
                    <TableCell className={`text-right ${item.type === 'Income' ? 'text-green-600' : 'text-red-600'}`}>{formatCurrency(item.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="credits" className="mt-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Créditos Pendientes</CardTitle>
              <CardDescription>Dinero que los clientes deben a la empresa.</CardDescription>
            </div>
            {!isLoading && pendingCreditRecords.length > 0 && (
                <div className="text-right bg-destructive/5 px-4 py-2 rounded-lg border border-destructive/20">
                    <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">Deuda Total en Sucursal</p>
                    <p className="text-2xl font-bold text-destructive">{formatCurrency(totalCreditsAmount)}</p>
                </div>
            )}
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Otorgado por</TableHead>
                  <TableHead>Fecha de Vencimiento</TableHead>
                  <TableHead className="text-right">Monto Pendiente</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading && Array.from({ length: 3 }).map((_, i) => (
                  <TableRow key={i}><TableCell colSpan={4}><Skeleton className="h-9 w-full" /></TableCell></TableRow>
                ))}
                {!isLoading && creditsWithCustomerNames.map((credit) => (
                  <TableRow key={credit.id}>
                    <TableCell className="font-medium">{credit.customerName}</TableCell>
                    <TableCell>{credit.createdByName || 'Sistema'}</TableCell>
                    <TableCell>{formatSafeDate(credit.dueDate)}</TableCell>
                    <TableCell className="text-right">{formatCurrency(credit.remainingAmount ?? credit.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="company_debts" className="mt-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Deudas de la Empresa</CardTitle>
              <CardDescription>Compromisos económicos del negocio con proveedores o clientes.</CardDescription>
            </div>
            <div className="flex items-center gap-4">
                {!isLoading && totalCompanyDebt > 0 && (
                    <div className="text-right bg-red-50 px-4 py-2 rounded-lg border border-red-200">
                        <p className="text-[10px] text-red-700 uppercase font-bold tracking-wider">Total por Pagar</p>
                        <p className="text-2xl font-bold text-red-600">{formatCurrency(totalCompanyDebt)}</p>
                    </div>
                )}
                {isPrivileged && <AddCompanyDebtDialog onSuccess={refetchCompanyDebts} />}
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Acreedor</TableHead>
                  <TableHead>Descripción</TableHead>
                  <TableHead className="text-right">Total Inicial</TableHead>
                  <TableHead className="text-right">Saldo Pendiente</TableHead>
                  <TableHead className="text-right">Estado</TableHead>
                  <TableHead className="text-right">Acción</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading && Array.from({ length: 3 }).map((_, i) => (
                  <TableRow key={i}><TableCell colSpan={6}><Skeleton className="h-9 w-full" /></TableCell></TableRow>
                ))}
                {!isLoading && companyDebts.map((debt) => (
                  <TableRow key={debt.id} className={debt.status === 'paid' ? 'opacity-50' : ''}>
                    <TableCell>
                        <div className="font-bold">{debt.entityName}</div>
                        <Badge variant="outline" className="text-[9px] py-0">{debt.entityType === 'customer' ? 'Cliente' : 'Proveedor'}</Badge>
                    </TableCell>
                    <TableCell className="max-w-[200px]">
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <div className="truncate text-xs cursor-help border-b border-dotted border-muted-foreground/30 hover:text-primary transition-colors">
                              {debt.description}
                            </div>
                          </TooltipTrigger>
                          <TooltipContent className="max-w-xs">
                            <p className="text-xs leading-relaxed">{debt.description}</p>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    </TableCell>
                    <TableCell className="text-right">{formatCurrency(debt.totalAmount)}</TableCell>
                    <TableCell className="text-right font-bold text-red-600">{formatCurrency(debt.remainingBalance)}</TableCell>
                    <TableCell className="text-right">
                        <Badge variant={debt.status === 'paid' ? 'outline' : 'destructive'} className={debt.status === 'paid' ? 'bg-green-50 text-green-700 border-green-200' : ''}>
                            {debt.status === 'paid' ? 'Liquidada' : 'Pendiente'}
                        </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                        <Button size="sm" variant="outline" onClick={() => setManagingDebt(debt)}>
                            {(debt.status === 'paid' || !isPrivileged) ? 'Ver Detalles' : 'Pagar / Abonar'}
                        </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="movements" className="mt-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
                <CardTitle>Movimientos Extraordinarios</CardTitle>
                <CardDescription>Gastos no relacionados con ventas, salarios o devoluciones.</CardDescription>
            </div>
             <AddMovementDialog onSuccess={refetchCashFlow} />
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Descripción</TableHead>
                  <TableHead>Registrado por</TableHead>
                  <TableHead className="text-right">Monto</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                 {isLoading && Array.from({ length: 2 }).map((_, i) => (
                  <TableRow key={i}><TableCell colSpan={4}><Skeleton className="h-9 w-full" /></TableCell></TableRow>
                ))}
                {!isLoading && extraordinaryMovements.map((movement) => (
                  <TableRow key={movement.id}>
                    <TableCell>{formatSafeDate(movement.recordDate)}</TableCell>
                    <TableCell className="font-medium">{movement.description}</TableCell>
                    <TableCell>{movement.createdByName || 'Sistema'}</TableCell>
                    <TableCell className="text-right text-red-600">{formatCurrency(movement.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="invoices" className="mt-4">
        <Card>
          <CardHeader>
            <CardTitle>Historial de Facturas</CardTitle>
            <CardDescription>Busque y descargue facturas de ventas pasadas.</CardDescription>
            <div className="pt-4">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Buscar por nombre de cliente o ID de factura..."
                  className="w-full rounded-lg bg-background pl-8 md:w-[300px]"
                  value={invoiceSearchTerm}
                  onChange={(e) => setInvoiceSearchTerm(e.target.value)}
                />
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Factura #</TableHead>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Vendedor</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading && Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}><TableCell colSpan={6}><Skeleton className="h-9 w-full" /></TableCell></TableRow>
                ))}
                {!isLoading && filteredSales.map((sale) => {
                  const isReturnPeriodExpired = differenceInDays(new Date(), new Date(sale.saleDate)) > 30;
                  const allItemsReturned = sale.items.every(item => (item.returnedQuantity || 0) >= item.quantity);
                  const canAnnul = sale.status !== 'annulled' && (!sale.returnIds || sale.returnIds.length === 0);
                  const canReturn = sale.status !== 'annulled' && !isReturnPeriodExpired && !allItemsReturned;

                  return (
                  <TableRow key={sale.id} className={sale.status === 'annulled' ? 'bg-muted/50 text-muted-foreground' : ''}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs">{sale.id.substring(0,8).toUpperCase()}</span>
                        {sale.status === 'annulled' && <Badge variant="destructive">ANULADA</Badge>}
                      </div>
                    </TableCell>
                    <TableCell>{formatSafeDate(sale.saleDate)}</TableCell>
                    <TableCell className="font-medium">{sale.customerProfileId ? customerMap.get(sale.customerProfileId)?.fullName : 'Cliente Anónimo'}</TableCell>
                    <TableCell>{sale.sellerName}</TableCell>
                    <TableCell className="text-right">{formatCurrency(sale.total)}</TableCell>
                    <TableCell className="text-right space-x-2">
                       <Button 
                        variant="outline" 
                        size="sm"
                        disabled={processingSaleId === sale.id}
                        onClick={() => handleViewInvoice(sale)}
                      >
                         {processingSaleId === sale.id ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Ver Factura'}
                      </Button>
                      {canReturn && (
                          <Button variant="outline" size="sm" asChild className="text-amber-600 border-amber-200 hover:bg-amber-50">
                              <Link href={`/dashboard/returns/new/${sale.id}`}>Devolver</Link>
                          </Button>
                      )}
                      {canAnnul && (
                          <Button variant="destructive" size="sm" onClick={() => setAnnullingSale(sale)}>
                            Anular
                          </Button>
                      )}
                    </TableCell>
                  </TableRow>
                )})}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="returns" className="mt-4">
          <Card>
              <CardHeader>
                  <CardTitle>Bitácora de Devoluciones</CardTitle>
                  <CardDescription>Registro histórico de mercancía retornada y reembolsos efectuados.</CardDescription>
              </CardHeader>
              <CardContent>
                  <Table>
                      <TableHeader>
                          <TableRow>
                              <TableHead>Fecha</TableHead>
                              <TableHead>Original #</TableHead>
                              <TableHead>Artículos</TableHead>
                              <TableHead>Justificación</TableHead>
                              <TableHead className="text-right">Reembolso</TableHead>
                          </TableRow>
                      </TableHeader>
                      <TableBody>
                          {isLoadingReturns && Array.from({ length: 3 }).map((_, i) => <TableRow key={i}><TableCell colSpan={5}><Skeleton className="h-9 w-full" /></TableCell></TableRow>)}
                          {!isLoadingReturns && sortedReturns.map(ret => (
                              <TableRow key={ret.id}>
                                  <TableCell className="text-xs">{new Date(ret.returnDate).toLocaleString('es-HN')}</TableCell>
                                  <TableCell className="font-mono text-xs">{ret.originalSaleId.substring(0,8)}</TableCell>
                                  <TableCell>
                                      <div className="flex flex-col gap-1">
                                          {ret.returnedItems.map((item, idx) => (
                                              <span key={idx} className="text-[10px] bg-muted px-1.5 py-0.5 rounded w-fit">
                                                  {item.quantity}x {item.productName || 'Producto'}
                                              </span>
                                          ))}
                                      </div>
                                  </TableCell>
                                  <TableCell className="max-w-[200px]">
                                      <div className="flex items-start gap-2 text-xs italic text-muted-foreground">
                                          <MessageSquare className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                                          <span className="line-clamp-2" title={ret.justification}>{ret.justification}</span>
                                      </div>
                                  </TableCell>
                                  <TableCell className="text-right font-bold text-amber-600">{formatCurrency(ret.totalRefundAmount)}</TableCell>
                              </TableRow>
                          ))}
                          {!isLoadingReturns && sortedReturns.length === 0 && (
                              <TableRow><TableCell colSpan={5} className="text-center py-12 text-muted-foreground italic">No se han procesado devoluciones aún.</TableCell></TableRow>
                          )}
                      </TableBody>
                  </Table>
              </CardContent>
          </Card>
      </TabsContent>

      {isOwner && (
        <TabsContent value="fund" className="mt-4">
          <div className="space-y-6">
              <div className="grid gap-6 md:grid-cols-3">
                  <Card className="bg-primary/5 border-primary/20">
                      <CardHeader className="pb-2"><CardTitle className="text-xs font-bold uppercase text-primary tracking-widest">Total Recursos Efectivo</CardTitle></CardHeader>
                      <CardContent>
                          <div className="text-3xl font-bold text-primary">{formatCurrency(efectivoSummary.total)}</div>
                          <p className="text-[10px] text-muted-foreground mt-1">Suma de Cajas, Bancos y Propietarios</p>
                      </CardContent>
                  </Card>
                  <Card>
                      <CardHeader className="pb-2"><CardTitle className="text-xs font-bold uppercase text-muted-foreground tracking-widest">Saldo en Bancos</CardTitle></CardHeader>
                      <CardContent>
                          <div className="text-2xl font-bold">{formatCurrency(efectivoSummary.bank)}</div>
                          <div className="flex items-center gap-1 mt-2 text-[10px] text-primary font-bold">
                              <Landmark className="h-3 w-3" /> CUENTA EMPRESARIAL
                          </div>
                      </CardContent>
                  </Card>
                  <Card>
                      <CardHeader className="pb-2"><CardTitle className="text-xs font-bold uppercase text-muted-foreground tracking-widest">Saldo en Cajas (Activas)</CardTitle></CardHeader>
                      <CardContent>
                          <div className="text-2xl font-bold">{formatCurrency(efectivoSummary.registers)}</div>
                          <div className="flex items-center gap-1 mt-2 text-[10px] text-green-600 font-bold">
                              <Monitor className="h-3 w-3" /> TERMINALES OPERATIVAS
                          </div>
                      </CardContent>
                  </Card>
              </div>

              <div className="grid gap-6 md:grid-cols-2">
                  <Card>
                      <CardHeader className="flex flex-row items-center justify-between">
                          <div>
                              <CardTitle>Cajas por Sucursal</CardTitle>
                              <CardDescription>Efectivo disponible en las gavetas de cobro.</CardDescription>
                          </div>
                      </CardHeader>
                      <CardContent>
                          <Table>
                              <TableHeader><TableRow><TableHead>Sucursal / Caja</TableHead><TableHead className="text-right">Monto</TableHead></TableRow></TableHeader>
                              <TableBody>
                                  {efectivoSummary.registerDetails.map((reg, i) => (
                                      <TableRow key={i}>
                                          <TableCell>
                                              <div className="font-bold text-sm">{reg.branchName}</div>
                                              <div className="text-[10px] text-muted-foreground uppercase">{reg.registerId}</div>
                                          </TableCell>
                                          <TableCell className="text-right font-bold">{formatCurrency(reg.amount)}</TableCell>
                                      </TableRow>
                                  ))}
                                  {efectivoSummary.registerDetails.length === 0 && (
                                      <TableRow><TableCell colSpan={2} className="text-center py-6 italic text-muted-foreground">No hay cajas con sesión abierta.</TableCell></TableRow>
                                  )}
                              </TableBody>
                          </Table>
                      </CardContent>
                  </Card>

                  <Card>
                      <CardHeader className="flex flex-row items-center justify-between">
                          <div>
                              <CardTitle>Efectivo en manos de Propietarios</CardTitle>
                              <CardDescription>Recursos retirados de caja por los dueños.</CardDescription>
                          </div>
                          <AddBankMovementDialog onSuccess={refetchCashFlow} />
                      </CardHeader>
                      <CardContent>
                          <Table>
                              <TableHeader><TableRow><TableHead>Propietario</TableHead><TableHead className="text-right">Saldo en Mano</TableHead></TableRow></TableHeader>
                              <TableBody>
                                  {efectivoSummary.owners.map((owner) => (
                                      <TableRow key={owner.id}>
                                          <TableCell>
                                              <div className="flex items-center gap-3">
                                                  <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold">{owner.firstName[0]}</div>
                                                  <div className="font-bold text-sm">{owner.firstName} {owner.lastName}</div>
                                              </div>
                                          </TableCell>
                                          <TableCell className="text-right font-bold text-primary">{formatCurrency(owner.balance)}</TableCell>
                                      </TableRow>
                                  ))}
                              </TableBody>
                          </Table>
                      </CardContent>
                  </Card>
              </div>

              <Card>
                  <CardHeader><CardTitle>Historial de Movimientos de Fondos (Bancos / Propietarios)</CardTitle></CardHeader>
                  <CardContent>
                      <Table>
                          <TableHeader><TableRow><TableHead>Fecha</TableHead><TableHead>Origen/Destino</TableHead><TableHead>Descripción</TableHead><TableHead>Tipo</TableHead><TableHead className="text-right">Monto</TableHead><TableHead></TableHead></TableRow></TableHeader>
                          <TableBody>
                              {allCashFlowRecords?.filter(t => t.branchId === '__bank__' || t.branchId.startsWith('__owner_cash_')).sort((a,b) => new Date(b.recordDate).getTime() - new Date(a.recordDate).getTime()).map(item => (
                                  <TableRow key={item.id} className={item.status === 'annulled' ? 'opacity-40 line-through' : ''}>
                                      <TableCell className="text-xs">{formatSafeDate(item.recordDate)}</TableCell>
                                      <TableCell>
                                          <Badge variant="outline" className="text-[9px]">
                                              {item.branchId === '__bank__' ? 'BANCO' : 'PROPIETARIO'}
                                          </Badge>
                                      </TableCell>
                                      <TableCell className="text-sm font-medium">{item.description}</TableCell>
                                      <TableCell><Badge variant={item.type === 'Income' ? 'outline' : 'destructive'}>{item.type === 'Income' ? 'Entrada' : 'Salida'}</Badge></TableCell>
                                      <TableCell className={`text-right font-bold ${item.type === 'Income' ? 'text-green-600' : 'text-red-600'}`}>{formatCurrency(item.amount)}</TableCell>
                                      <TableCell className="text-right">
                                          {item.status !== 'annulled' && (
                                              <Button variant="ghost" size="icon" onClick={() => setAnnullingBankRecord(item)}>
                                                  <Ban className="h-4 w-4 text-destructive" />
                                              </Button>
                                          )}
                                      </TableCell>
                                  </TableRow>
                              ))}
                          </TableBody>
                      </Table>
                  </CardContent>
              </Card>
          </div>
        </TabsContent>
      )}
    </Tabs>

    {(annullingSale || annullingBankRecord) && (
        <AlertDialog open={!!annullingSale || !!annullingBankRecord} onOpenChange={(isOpen) => { if (!isOpen) { setAnnullingSale(null); setAnnullingBankRecord(null); } }}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>¿Está seguro que desea anular este registro?</AlertDialogTitle>
                    <AlertDialogDescription>
                        Esta acción es irreversible y el saldo se ajustará automáticamente. Para confirmar, escriba <strong>anular</strong> a continuación.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <div className="py-4">
                    <Input
                        value={annulConfirmationText}
                        onChange={(e) => setAnnullingBankRecord ? setAnnulConfirmationText(e.target.value) : setAnnulConfirmationText(e.target.value)}
                        placeholder="Escriba anular para confirmar"
                        autoFocus
                    />
                </div>
                <AlertDialogFooter>
                    <AlertDialogCancel onClick={() => setAnnulConfirmationText('')}>Cancelar</AlertDialogCancel>
                    <AlertDialogAction
                        onClick={annullingSale ? handleAnnulSale : handleAnnulBankRecord}
                        disabled={annulConfirmationText !== 'anular'}
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    >
                        Confirmar Anulación
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    )}
    <CompanyDebtPaymentsDialog 
        open={!!managingDebt} 
        onOpenChange={(v) => !v && setManagingDebt(null)} 
        debt={managingDebt} 
        onSuccess={() => {
            refetchCompanyDebts();
            refetchCashFlow();
        }} 
    />
    </>
  );
}
