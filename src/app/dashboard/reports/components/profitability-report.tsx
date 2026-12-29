'use client';

import { useMemo, useState } from 'react';
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, collectionGroup, query, where } from 'firebase/firestore';
import type { ProductItem, SaleRecord, CreditRecord } from '@/lib/types';
import { useBranch, useCurrentDashboardUser } from '../../layout';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { DollarSign, TrendingUp, AlertTriangle, Search, CalendarDays } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { startOfDay, endOfDay, isSameDay, isSameWeek, isSameMonth, parseISO } from 'date-fns';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';

type ProfitabilityData = {
    productId: string;
    productName: string;
    costPrice: number;
    salePrice: number;
    unitsSold: number;
    totalRevenue: number;
    totalCost: number;
    totalProfit: number;
    profitMargin: number;
};

type ViewType = 'day' | 'week' | 'month' | 'all';

export function ProfitabilityReport() {
    const firestore = useFirestore();
    const { activeBranchId, isBranchLoading } = useBranch();
    const { isOwner, isManager, isLoading: isUserLoading } = useCurrentDashboardUser();
    
    const [selectedDate, setSelectedDate] = useState<Date>(new Date());
    const [viewType, setViewType] = useState<ViewType>('day');
    const [searchTerm, setSearchTerm] = useState('');

    const productsQuery = useMemoFirebase(() => {
        if (!firestore) return null;
        if (isOwner) return collection(firestore, 'product_items');
        if (activeBranchId) return query(collection(firestore, 'product_items'), where('branchId', '==', activeBranchId));
        return null;
    }, [firestore, activeBranchId, isOwner]);

    const salesQuery = useMemoFirebase(() => {
        if (!firestore) return null;
        return collection(firestore, 'sale_records');
    }, [firestore]);

    const creditsQuery = useMemoFirebase(() => {
        if (!firestore) return null;
        return collectionGroup(firestore, 'credit_records');
    }, [firestore]);

    const { data: allProducts, isLoading: isLoadingProducts } = useCollection<ProductItem>(productsQuery);
    const { data: allSales, isLoading: isLoadingSales } = useCollection<SaleRecord>(salesQuery);
    const { data: allCredits, isLoading: isLoadingCredits } = useCollection<CreditRecord>(creditsQuery);
    
    const products = useMemo(() => isOwner ? allProducts?.filter(p => p.branchId === activeBranchId || (!p.branchId && activeBranchId === 'main')) : allProducts, [isOwner, activeBranchId, allProducts]);

    const isLoading = isLoadingProducts || isLoadingSales || isLoadingCredits || isBranchLoading || isUserLoading;

    const { reportData, totals } = useMemo(() => {
        if (!products || !allSales || !allCredits) {
            return { reportData: [], totals: { revenue: 0, cost: 0, profit: 0 } };
        }

        const dataMap = new Map<string, ProfitabilityData>();

        const isInRange = (date: Date) => {
            if (viewType === 'all') return true;
            if (viewType === 'day') return isSameDay(date, selectedDate);
            if (viewType === 'week') return isSameWeek(date, selectedDate, { weekStartsOn: 1 });
            if (viewType === 'month') return isSameMonth(date, selectedDate);
            return false;
        };

        allSales.forEach(sale => {
            if (sale.status === 'annulled') return;
            if (isOwner && sale.branchId !== activeBranchId && !(activeBranchId === 'main' && !sale.branchId)) return;

            const isContado = sale.paymentDetails.amountOnCredit === 0;
            const saleDate = parseISO(sale.saleDate);
            
            let isRealizedInRange = false;
            
            if (isContado) {
                // Ventas al contado: se realizan en la fecha de la venta
                isRealizedInRange = isInRange(saleDate);
            } else {
                // Ventas al crédito: se realizan cuando se paga el crédito
                const credit = allCredits.find(c => c.saleId === sale.id);
                if (credit && credit.isPaid && credit.paymentDate) {
                    const paymentDate = parseISO(credit.paymentDate);
                    isRealizedInRange = isInRange(paymentDate);
                }
            }

            if (isRealizedInRange) {
                sale.items.forEach(item => {
                    const productInfo = products.find(p => p.id === item.productItemId);
                    const costPrice = productInfo?.costPrice || 0;
                    
                    const revenue = item.salePrice * item.quantity - item.discountApplied;
                    const cost = costPrice * item.quantity;
                    
                    const existing = dataMap.get(item.productItemId);
                    if (existing) {
                        existing.unitsSold += item.quantity;
                        existing.totalRevenue += revenue;
                        existing.totalCost += cost;
                        existing.totalProfit += (revenue - cost);
                        existing.profitMargin = existing.totalRevenue > 0 ? (existing.totalProfit / existing.totalRevenue) * 100 : 0;
                    } else {
                        dataMap.set(item.productItemId, {
                            productId: item.productItemId,
                            productName: item.productName,
                            costPrice: costPrice,
                            salePrice: item.salePrice,
                            unitsSold: item.quantity,
                            totalRevenue: revenue,
                            totalCost: cost,
                            totalProfit: (revenue - cost),
                            profitMargin: revenue > 0 ? ((revenue - cost) / revenue) * 100 : 0,
                        });
                    }
                });
            }
        });
        
        let reportData = Array.from(dataMap.values());

        if (searchTerm) {
            const lowerSearch = searchTerm.toLowerCase();
            reportData = reportData.filter(d => d.productName.toLowerCase().includes(lowerSearch));
        }
        
        const totals = reportData.reduce((acc, item) => ({
            revenue: acc.revenue + item.totalRevenue,
            cost: acc.cost + item.totalCost,
            profit: acc.profit + item.totalProfit,
        }), { revenue: 0, cost: 0, profit: 0 });

        return { reportData, totals };

    }, [products, allSales, allCredits, selectedDate, viewType, searchTerm, isOwner, activeBranchId]);
    
    const formatCurrency = (value: number) => `L ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    if (!isOwner && !isManager) {
        return <div className="p-10 text-center">Acceso restringido.</div>;
    }

    return (
        <div className="space-y-6">
            <Card>
                <CardHeader className="flex flex-col md:flex-row items-center justify-between gap-4">
                    <div>
                        <CardTitle className="font-headline text-2xl">Rentabilidad Realizada (Cobra y Venta Contado)</CardTitle>
                        <CardDescription>
                            Utilidad basada en dinero realmente ingresado en el periodo seleccionado.
                        </CardDescription>
                    </div>
                    <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto">
                        <Tabs value={viewType} onValueChange={(v) => setViewType(v as ViewType)} className="w-full sm:w-auto">
                            <TabsList className="grid w-full grid-cols-4 sm:w-[300px]">
                                <TabsTrigger value="day">Día</TabsTrigger>
                                <TabsTrigger value="week">Semana</TabsTrigger>
                                <TabsTrigger value="month">Mes</TabsTrigger>
                                <TabsTrigger value="all">Todo</TabsTrigger>
                            </TabsList>
                        </Tabs>

                        {viewType !== 'all' && (
                            <Popover>
                                <PopoverTrigger asChild>
                                    <Button variant="outline" className="w-full sm:w-[200px] justify-start text-left font-normal">
                                        <CalendarDays className="mr-2 h-4 w-4" />
                                        {selectedDate ? format(selectedDate, "PPP", { locale: es }) : <span>Seleccionar</span>}
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent className="w-auto p-0">
                                    <Calendar
                                        mode="single"
                                        selected={selectedDate}
                                        onSelect={(d) => d && setSelectedDate(d)}
                                        initialFocus
                                        locale={es}
                                    />
                                </PopoverContent>
                            </Popover>
                        )}
                        
                        <div className="relative w-full sm:w-64">
                            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                            <Input 
                                placeholder="Filtrar artículo..." 
                                className="pl-8" 
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                            />
                        </div>
                    </div>
                </CardHeader>
                <CardContent>
                    {isLoading ? <Skeleton className="h-24 w-full" /> : (
                        <div className="grid gap-4 md:grid-cols-3">
                            <Card className="bg-primary/5 border-primary/20">
                                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                                    <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Ingreso Realizado</CardTitle>
                                    <DollarSign className="h-4 w-4 text-primary" />
                                </CardHeader>
                                <CardContent>
                                    <div className="text-2xl font-bold">{formatCurrency(totals.revenue)}</div>
                                    <p className="text-[10px] text-muted-foreground mt-1">Efectivo total que entró a caja</p>
                                </CardContent>
                            </Card>
                            <Card className="bg-amber-50/50 border-amber-200">
                                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                                    <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Costo de Mercancía</CardTitle>
                                    <TrendingUp className="h-4 w-4 text-amber-600 rotate-180" />
                                </CardHeader>
                                <CardContent>
                                    <div className="text-2xl font-bold">{formatCurrency(totals.cost)}</div>
                                    <p className="text-[10px] text-muted-foreground mt-1">Inversión en los productos vendidos</p>
                                </CardContent>
                            </Card>
                            <Card className="bg-green-50/50 border-green-200">
                                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                                    <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Utilidad Realizada</CardTitle>
                                    <TrendingUp className="h-4 w-4 text-green-600" />
                                </CardHeader>
                                <CardContent>
                                    <div className="text-2xl font-bold text-green-700">{formatCurrency(totals.profit)}</div>
                                    <p className="text-[10px] text-muted-foreground mt-1">Ganancia neta sobre lo cobrado</p>
                                </CardContent>
                            </Card>
                        </div>
                    )}
                </CardContent>
            </Card>

            <Card>
                <CardContent className="pt-6">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Producto</TableHead>
                                <TableHead className="text-right">Vendidos</TableHead>
                                <TableHead className="text-right">Ingreso</TableHead>
                                <TableHead className="text-right">Costo</TableHead>
                                <TableHead className="text-right">Utilidad</TableHead>
                                <TableHead className="text-right">Margen</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {isLoading ? (
                                Array.from({ length: 5 }).map((_, i) => (
                                    <TableRow key={i}><TableCell colSpan={6}><Skeleton className="h-8 w-full" /></TableCell></TableRow>
                                ))
                            ) : reportData.length > 0 ? (
                                reportData.map(item => (
                                    <TableRow key={item.productId} className={item.costPrice === 0 ? "bg-red-50" : ""}>
                                        <TableCell>
                                            <div className="font-medium text-sm">{item.productName}</div>
                                            <div className="text-[10px] text-muted-foreground">Costo: {formatCurrency(item.costPrice)}</div>
                                        </TableCell>
                                        <TableCell className="text-right">{item.unitsSold}</TableCell>
                                        <TableCell className="text-right">{formatCurrency(item.totalRevenue)}</TableCell>
                                        <TableCell className="text-right">{formatCurrency(item.totalCost)}</TableCell>
                                        <TableCell className="text-right font-bold text-green-600">{formatCurrency(item.totalProfit)}</TableCell>
                                        <TableCell className="text-right font-mono text-xs">{item.profitMargin.toFixed(1)}%</TableCell>
                                    </TableRow>
                                ))
                            ) : (
                                 <TableRow>
                                    <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
                                        No hay datos de rentabilidad para el periodo seleccionado.
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                     {!isLoading && reportData.some(item => item.costPrice === 0) && (
                        <Alert className="mt-4 border-red-200 bg-red-50 text-red-800">
                            <AlertTriangle className="h-4 w-4" />
                            <AlertTitle>Precios de Costo Faltantes</AlertTitle>
                            <AlertDescription className="text-xs">
                                Algunos productos no tienen precio de costo registrado. La utilidad mostrada puede ser inexacta.
                            </AlertDescription>
                        </Alert>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}
