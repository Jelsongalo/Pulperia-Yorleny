'use client';

import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { DollarSign, Receipt, ArrowDown, ArrowUp, Users, Tag, Gem, CreditCard, Undo2, Ban } from 'lucide-react';
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, query, where } from 'firebase/firestore';
import type { ProductItem, CashFlowRecord, InventoryLote, SaleRecord } from '@/lib/types';
import { Skeleton } from '@/components/ui/skeleton';
import { useMemo } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Separator } from "@/components/ui/separator";
import { useBranch } from '../layout';

export default function DashboardPage() {
  const firestore = useFirestore();
  const { activeBranchId, isBranchLoading } = useBranch();

  // Data Fetching
  const productsQuery = useMemoFirebase(() => (firestore && activeBranchId ? query(collection(firestore, 'product_items'), where('branchId', '==', activeBranchId)) : null), [firestore, activeBranchId]);
  const cashFlowQuery = useMemoFirebase(() => (firestore && activeBranchId ? query(collection(firestore, 'cash_flow_records'), where('branchId', '==', activeBranchId)) : null), [firestore, activeBranchId]);
  const lotesQuery = useMemoFirebase(() => (firestore && activeBranchId ? query(collection(firestore, 'inventory_lotes'), where('branchId', '==', activeBranchId)) : null), [firestore, activeBranchId]);
  const salesQuery = useMemoFirebase(() => (firestore && activeBranchId ? query(collection(firestore, 'sale_records'), where('branchId', '==', activeBranchId)) : null), [firestore, activeBranchId]);

  const { data: products, isLoading: isLoadingProducts } = useCollection<ProductItem>(productsQuery);
  const { data: cashFlow, isLoading: isLoadingCashFlow } = useCollection<CashFlowRecord>(cashFlowQuery);
  const { data: lotes, isLoading: isLoadingLotes } = useCollection<InventoryLote>(lotesQuery);
  const { data: sales, isLoading: isLoadingSales } = useCollection<SaleRecord>(salesQuery);
  
  const isLoading = isLoadingProducts || isLoadingCashFlow || isLoadingLotes || isLoadingSales || isBranchLoading;

  // Financial Breakdown Logic
  const financialBreakdown = useMemo(() => {
    if (!cashFlow) return { incomeSales: 0, incomeCredits: 0, incomeOther: 0, expenseSalaries: 0, expenseReturns: 0, expenseAnnulments: 0, expenseOther: 0, totalIn: 0, totalOut: 0, net: 0 };

    let incomeSales = 0;
    let incomeCredits = 0;
    let incomeOther = 0;
    let expenseSalaries = 0;
    let expenseReturns = 0;
    let expenseAnnulments = 0;
    let expenseOther = 0;

    // Filter annulled sales from the total flow to avoid double subtraction if they were in the same period
    const annulledSaleIds = new Set(sales?.filter(s => s.status === 'annulled').map(s => s.id) || []);

    cashFlow.forEach(record => {
        if (record.type === 'Income') {
            // If this is an income from a sale that is now annulled, we ignore it 
            // ONLY IF the annulment expense is also present in this dataset.
            // For simplicity in the dashboard, we show everything but mark anulments clearly.
            if (record.description.startsWith('Venta #')) {
                incomeSales += record.amount;
            } else if (record.description.startsWith('Pago de crédito #')) {
                incomeCredits += record.amount;
            } else {
                incomeOther += record.amount;
            }
        } else { // Expense
            if (record.description.startsWith('Pago de salario a')) {
                expenseSalaries += record.amount;
            } else if (record.description.startsWith('Devolución de venta')) {
                expenseReturns += record.amount;
            } else if (record.description.startsWith('Anulación de venta')) {
                expenseAnnulments += record.amount;
            } else {
                expenseOther += record.amount;
            }
        }
    });

    const totalIn = incomeSales + incomeCredits + incomeOther;
    const totalOut = expenseSalaries + expenseReturns + expenseAnnulments + expenseOther;
    const net = totalIn - totalOut;

    return { incomeSales, incomeCredits, incomeOther, expenseSalaries, expenseReturns, expenseAnnulments, expenseOther, totalIn, totalOut, net };
  }, [cashFlow, sales]);

  // Value Adjustments (Non-cash) Logic
  const valueAdjustments = useMemo(() => {
    if (!sales) return { totalDiscounts: 0, totalPointsUsed: 0, totalCreditGiven: 0 };
    
    let totalDiscounts = 0;
    let totalPointsUsed = 0;
    let totalCreditGiven = 0;

    sales.forEach(sale => {
      if (sale.status === 'annulled') return;
      totalDiscounts += sale.discountApplied || 0;
      totalPointsUsed += sale.paymentDetails.pointsUsedValue || 0;
      totalCreditGiven += sale.paymentDetails.amountOnCredit || 0;
    });

    return { totalDiscounts, totalPointsUsed, totalCreditGiven };
  }, [sales]);


  // Inventory Breakdown Logic
  const inventoryBreakdown = useMemo(() => {
    if (!lotes || !products || !sales) return [];

    const productLoteMap = new Map(products.map(p => [p.id, p.inventoryLoteId]));
    
    const soldValuePerLote = new Map<string, number>();
    sales.forEach(sale => {
        if (sale.status === 'annulled') return;
        sale.items.forEach(item => {
            const lotId = productLoteMap.get(item.productItemId);
            if (lotId) {
                const itemValue = (item.salePrice * item.quantity) - item.discountApplied;
                soldValuePerLote.set(lotId, (soldValuePerLote.get(lotId) || 0) + itemValue);
            }
        });
    });

    return lotes.map(lote => {
        const remainingProducts = products.filter(p => p.inventoryLoteId === lote.id);
        
        const remainingValueMax = remainingProducts.reduce((sum, p) => sum + (p.price * p.stockQuantity), 0);
        const remainingValueMin = remainingProducts.reduce((sum, p) => sum + (p.price * (1 - (p.maxDiscountPercentage || 0) / 100) * p.stockQuantity), 0);
        
        const soldValue = soldValuePerLote.get(lote.id) || 0;

        return {
            id: lote.id,
            name: lote.name,
            soldValue,
            remainingValueMin,
            remainingValueMax,
        };
    }).sort((a,b) => new Date(b.id).getTime() - new Date(a.id).getTime()); 
  }, [lotes, products, sales]);


  const formatCurrency = (value: number) => `L ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const breakdownItem = (label: string, value: number, Icon: React.ElementType, isExpense = false) => (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${isExpense ? 'bg-red-100' : 'bg-green-100'}`}>
          <Icon className={`h-4 w-4 ${isExpense ? 'text-red-600' : 'text-green-600'}`} />
        </div>
        <span>{label}</span>
      </div>
      <span className={`font-medium ${isExpense ? 'text-red-600' : 'text-green-600'}`}>
        {isExpense ? '-' : '+'} {formatCurrency(value)}
      </span>
    </div>
  );

   const adjustmentItem = (label: string, value: number, Icon: React.ElementType) => (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <div className={`flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-100`}>
          <Icon className={`h-4 w-4 text-indigo-600`} />
        </div>
        <span>{label}</span>
      </div>
      <span className={`font-medium text-indigo-600`}>
        - {formatCurrency(value)}
      </span>
    </div>
  );

  if (isLoading) {
      return (
          <div className="grid gap-6 lg:grid-cols-3">
              <Skeleton className="h-[400px] w-full lg:col-span-1" />
              <Skeleton className="h-[250px] w-full" />
              <Skeleton className="h-[400px] w-full lg:col-span-1" />
          </div>
      )
  }
  
  if (!activeBranchId) {
      return (
        <div className="flex h-full items-center justify-center">
            <Card className="w-full max-w-md">
                <CardHeader>
                    <CardTitle>Bienvenido</CardTitle>
                    <CardDescription>Seleccione una sucursal para empezar a ver los datos.</CardDescription>
                </CardHeader>
                <CardContent>
                    <p className="text-center text-muted-foreground">Utilice el selector en la parte superior para elegir una sucursal.</p>
                </CardContent>
            </Card>
        </div>
      )
  }

  return (
    <div className="grid gap-6 md:grid-cols-1 lg:grid-cols-3">
       <Card className="lg:col-span-1">
        <CardHeader>
          <CardTitle>Flujo de Efectivo Detallado</CardTitle>
          <CardDescription>Un resumen de todas las entradas y salidas de dinero.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
            <div className="space-y-3 rounded-md border p-4">
                {breakdownItem("Ventas de Contado", financialBreakdown.incomeSales, DollarSign)}
                {breakdownItem("Créditos Pagados", financialBreakdown.incomeCredits, Receipt)}
                {breakdownItem("Otros Ingresos", financialBreakdown.incomeOther, ArrowDown)}
                 <Separator />
                 <div className="flex items-center justify-between font-semibold">
                    <span>Total Ingresos</span>
                    <span>{formatCurrency(financialBreakdown.totalIn)}</span>
                 </div>
            </div>
             <div className="space-y-3 rounded-md border p-4">
                {breakdownItem("Pago de Salarios", financialBreakdown.expenseSalaries, Users, true)}
                {breakdownItem("Devoluciones", financialBreakdown.expenseReturns, Undo2, true)}
                {breakdownItem("Anulaciones de Venta", financialBreakdown.expenseAnnulments, Ban, true)}
                {breakdownItem("Otros Gastos / Depósitos", financialBreakdown.expenseOther, ArrowUp, true)}
                 <Separator />
                <div className="flex items-center justify-between font-semibold">
                    <span>Total Egresos</span>
                    <span className="text-destructive">{formatCurrency(financialBreakdown.totalOut)}</span>
                 </div>
            </div>
            <Card className="bg-muted/50 p-4">
                <div className="flex items-center justify-between">
                    <CardTitle className="text-lg">Saldo Neto Real</CardTitle>
                    <span className="text-2xl font-bold text-primary">{formatCurrency(financialBreakdown.net)}</span>
                </div>
            </Card>
        </CardContent>
      </Card>
      
       <Card>
        <CardHeader>
          <CardTitle>Ajustes de Valor (No-Efectivo)</CardTitle>
          <CardDescription>Reducciones al valor de venta que no son salidas de caja.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
            <div className="space-y-3 rounded-md border p-4">
                {adjustmentItem("Descuentos Otorgados", valueAdjustments.totalDiscounts, Tag)}
                {adjustmentItem("Puntos Canjeados", valueAdjustments.totalPointsUsed, Gem)}
                {adjustmentItem("Crédito Otorgado", valueAdjustments.totalCreditGiven, CreditCard)}
                 <Separator />
                 <div className="flex items-center justify-between font-semibold">
                    <span>Total de Ajustes</span>
                    <span className="text-destructive">{formatCurrency(valueAdjustments.totalDiscounts + valueAdjustments.totalPointsUsed + valueAdjustments.totalCreditGiven)}</span>
                 </div>
            </div>
            <div className="p-2 text-center text-xs text-muted-foreground">
                Estos valores explican la diferencia entre el total bruto vendido y el efectivo realmente recibido.
            </div>
        </CardContent>
      </Card>

       <Card className="lg:col-span-1">
        <CardHeader>
          <CardTitle>Rendimiento por Lote de Inventario</CardTitle>
          <CardDescription>Cuánto se ha vendido y el valor estimado del stock restante.</CardDescription>
        </CardHeader>
        <CardContent>
            <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Lote</TableHead>
                    <TableHead className="text-right">Vendido</TableHead>
                    <TableHead className="text-right">Stock (Min/Max)</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {inventoryBreakdown.length > 0 ? inventoryBreakdown.map(lote => (
                    <TableRow key={lote.id}>
                      <TableCell className="font-medium">{lote.name}</TableCell>
                      <TableCell className="text-right font-medium text-green-600">{formatCurrency(lote.soldValue)}</TableCell>
                      <TableCell className="text-right">
                          <div className="text-xs">{formatCurrency(lote.remainingValueMin)}</div>
                          <div className="text-[10px] text-muted-foreground">{formatCurrency(lote.remainingValueMax)}</div>
                      </TableCell>
                    </TableRow>
                  )) : (
                    <TableRow>
                        <TableCell colSpan={3} className="text-center h-24 text-muted-foreground">
                            No hay datos de inventario para mostrar.
                        </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
        </CardContent>
      </Card>
    </div>
  );
}
