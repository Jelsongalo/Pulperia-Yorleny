
'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { 
    DollarSign, 
    ShoppingCart, 
    Users, 
    PackageSearch, 
    AlertTriangle, 
    Clock, 
    ArrowUpRight, 
    TrendingUp, 
    Landmark, 
    Monitor, 
    ChevronRight,
    ArrowDown,
    ArrowUp,
    BarChart3,
    Package,
    ShieldAlert
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent, CardDescription, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Separator } from "@/components/ui/separator";
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, query, where } from 'firebase/firestore';
import type { ProductItem, CashFlowRecord, InventoryLote, SaleRecord, CashOpeningRecord, UserProfile } from '@/lib/types';
import { useBranch, useCurrentDashboardUser } from './layout';

export default function DashboardPage() {
  const firestore = useFirestore();
  const { activeBranchId, isBranchLoading, branches } = useBranch();
  const { isOwner, isManager, userProfile: currentUserProfile, isLoading: isUserLoading } = useCurrentDashboardUser();

  const isPrivileged = isOwner || isManager;

  // --- DATA FETCHING ---
  const productsQuery = useMemoFirebase(() => (firestore ? collection(firestore, 'product_items') : null), [firestore]);
  const cashFlowQuery = useMemoFirebase(() => (firestore ? collection(firestore, 'cash_flow_records') : null), [firestore]);
  const lotesQuery = useMemoFirebase(() => (firestore ? collection(firestore, 'inventory_lotes') : null), [firestore]);
  const salesQuery = useMemoFirebase(() => (firestore ? collection(firestore, 'sale_records') : null), [firestore]);
  const openingsQuery = useMemoFirebase(() => (firestore ? query(collection(firestore, 'cash_opening_records'), where('status', '==', 'open')) : null), [firestore]);
  const ownersQuery = useMemoFirebase(() => (firestore && isPrivileged ? query(collection(firestore, 'users'), where('role', '==', 'Owner')) : null), [firestore, isPrivileged]);

  const { data: allProducts, isLoading: isLoadingProducts } = useCollection<ProductItem>(productsQuery);
  const { data: allCashFlow, isLoading: isLoadingCashFlow } = useCollection<CashFlowRecord>(cashFlowQuery);
  const { data: allLotes, isLoading: isLoadingLotes } = useCollection<InventoryLote>(lotesQuery);
  const { data: allSales, isLoading: isLoadingSales } = useCollection<SaleRecord>(salesQuery);
  const { data: allOpenings, isLoading: isLoadingOpenings } = useCollection<CashOpeningRecord>(openingsQuery);
  const { data: allOwners } = useCollection<UserProfile>(ownersQuery);

  const isLoading = isLoadingProducts || isLoadingCashFlow || isLoadingLotes || isLoadingSales || isBranchLoading || isUserLoading || isLoadingOpenings;

  // --- CALCULATIONS FOR SELLERS ---
  const sellerSummary = useMemo(() => {
      if (isPrivileged || !currentUserProfile || !activeBranchId || !allOpenings || !allCashFlow) return null;

      const myActiveOpening = allOpenings.find(o => o.openedByUserId === currentUserProfile.id && o.branchId === activeBranchId);
      if (!myActiveOpening) return { hasActiveSession: false };

      const mySessionMovements = allCashFlow.filter(m => 
          m.cashRegisterId === myActiveOpening.cashRegisterId && 
          m.branchId === activeBranchId && 
          m.recordDate >= myActiveOpening.openingDate &&
          m.status !== 'annulled'
      );

      const netMovements = mySessionMovements.reduce((acc, m) => m.type === 'Income' ? acc + m.amount : acc - m.amount, 0);
      const expectedCash = myActiveOpening.initialFund + netMovements;

      return {
          hasActiveSession: true,
          registerName: myActiveOpening.openedByUserName, // Note: actually need register name but this is a proxy
          expectedCash,
          openingDate: myActiveOpening.openingDate,
          movementsCount: mySessionMovements.length
      };
  }, [allOpenings, allCashFlow, currentUserProfile, activeBranchId, isPrivileged]);

  const lowStock = useMemo(() => {
      if (!allProducts || !activeBranchId) return [];
      return allProducts
        .filter(p => p.branchId === activeBranchId && p.stockQuantity <= 5 && p.stockQuantity > 0)
        .sort((a,b) => a.stockQuantity - b.stockQuantity)
        .slice(0, 5);
  }, [allProducts, activeBranchId]);

  // --- CALCULATIONS FOR OWNERS ---
  const privilegedSummary = useMemo(() => {
    if (!isPrivileged || !allCashFlow || !allOpenings || !branches) return null;

    // 1. Bank
    const bankBalance = allCashFlow
        .filter(t => t.branchId === '__bank__' && t.status !== 'annulled')
        .reduce((acc, t) => t.type === 'Income' ? acc + t.amount : acc - t.amount, 0);

    // 2. Registers (Sum of all active sessions)
    const registerBalance = allOpenings.reduce((acc, session) => {
        const sessionMovements = allCashFlow.filter(m => 
            m.branchId === session.branchId && 
            m.cashRegisterId === session.cashRegisterId && 
            m.recordDate >= session.openingDate &&
            m.status !== 'annulled'
        );
        const movementsTotal = sessionMovements.reduce((sum, m) => m.type === 'Income' ? sum + m.amount : sum - m.amount, 0);
        return acc + session.initialFund + movementsTotal;
    }, 0);

    // 3. Owner Cash
    const ownerCash = (allOwners || []).map(owner => {
        const balance = allCashFlow
            .filter(t => t.branchId === `__owner_cash_${owner.id}__` && t.status !== 'annulled')
            .reduce((sum, t) => t.type === 'Income' ? sum + t.amount : sum - t.amount, 0);
        return { name: owner.firstName, balance };
    });

    const totalCashOnHand = bankBalance + registerBalance + ownerCash.reduce((acc, o) => acc + o.balance, 0);

    return { bankBalance, registerBalance, ownerCash, totalCashOnHand };
  }, [isPrivileged, allCashFlow, allOpenings, allOwners, branches]);

  const performanceSummary = useMemo(() => {
      if (!isPrivileged || !allSales || !activeBranchId) return null;
      const branchSales = allSales.filter(s => s.branchId === activeBranchId && s.status !== 'annulled');
      const totalVolume = branchSales.reduce((acc, s) => acc + s.total, 0);
      const discountVolume = branchSales.reduce((acc, s) => acc + s.discountApplied, 0);
      return { totalVolume, discountVolume, salesCount: branchSales.length };
  }, [allSales, activeBranchId, isPrivileged]);

  const formatCurrency = (v: number) => `L ${v.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;

  if (isLoading) {
      return (
          <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <Skeleton className="h-32 w-full" /><Skeleton className="h-32 w-full" /><Skeleton className="h-32 w-full" /><Skeleton className="h-32 w-full" />
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Skeleton className="h-96 w-full" /><Skeleton className="h-96 w-full" />
              </div>
          </div>
      );
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
        {/* Cabecera de Bienvenida */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div>
                <h1 className="text-3xl font-headline font-bold text-foreground">
                    Hola, {currentUserProfile?.firstName || 'Usuario'}
                </h1>
                <p className="text-muted-foreground">
                    {isPrivileged ? 'Resumen general de operaciones de Galo\'s Corp.' : 'Punto de venta y control de turno.'}
                </p>
            </div>
            {!isPrivileged && sellerSummary?.hasActiveSession && (
                <div className="bg-green-100 text-green-700 px-4 py-2 rounded-full flex items-center gap-2 text-xs font-bold border border-green-200">
                    <div className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />
                    TURNO ACTIVO DESDE {new Date(sellerSummary.openingDate!).toLocaleTimeString('es-HN', { hour: '2-digit', minute: '2-digit' })}
                </div>
            )}
        </div>

        {/* --- VISTA DE DUEÑO / GERENTE --- */}
        {isPrivileged && privilegedSummary && (
            <div className="space-y-8">
                {/* 1. Indicadores de Liquidez Real */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <Card className="bg-primary/5 border-primary/20 shadow-md">
                        <CardHeader className="pb-2">
                            <CardTitle className="text-xs font-bold uppercase text-muted-foreground flex items-center gap-2">
                                <Monitor className="h-4 w-4" /> Efectivo en Cajas (Total)
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="text-3xl font-black text-primary">{formatCurrency(privilegedSummary.registerBalance)}</div>
                            <p className="text-[10px] text-muted-foreground mt-1">Suma de todas las terminales con sesión abierta</p>
                        </CardContent>
                    </Card>
                    <Card className="shadow-md border-border">
                        <CardHeader className="pb-2">
                            <CardTitle className="text-xs font-bold uppercase text-muted-foreground flex items-center gap-2">
                                <Landmark className="h-4 w-4" /> Saldo en Bancos
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="text-3xl font-black">{formatCurrency(privilegedSummary.bankBalance)}</div>
                            <p className="text-[10px] text-muted-foreground mt-1">Recursos disponibles en cuenta bancaria</p>
                        </CardContent>
                    </Card>
                    <Card className="bg-foreground text-background shadow-xl border-none">
                        <CardHeader className="pb-2">
                            <CardTitle className="text-xs font-bold uppercase text-background/60 flex items-center gap-2">
                                <TrendingUp className="h-4 w-4" /> LIQUIDEZ TOTAL GALO'S
                            </CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="text-3xl font-black text-primary">{formatCurrency(privilegedSummary.totalCashOnHand)}</div>
                            <p className="text-[10px] text-background/40 mt-1">Consolidado Bancos + Cajas + Propietarios</p>
                        </CardContent>
                    </Card>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    {/* Rendimiento de Ventas */}
                    <Card className="border-border">
                        <CardHeader className="flex flex-row items-center justify-between">
                            <div>
                                <CardTitle className="flex items-center gap-2"><BarChart3 className="h-5 w-5 text-primary" /> Rendimiento Sucursal</CardTitle>
                                <CardDescription>Ventas realizadas hoy en {branches.find(b => b.id === activeBranchId)?.name}</CardDescription>
                            </div>
                            <Button variant="ghost" size="sm" asChild className="gap-1 text-primary"><Link href="/dashboard/reports">Detalles <ChevronRight className="h-4 w-4" /></Link></Button>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            <div className="flex justify-around text-center py-4 bg-muted/30 rounded-xl border">
                                <div>
                                    <p className="text-[10px] font-bold uppercase text-muted-foreground">Volumen Bruto</p>
                                    <p className="text-xl font-bold">{formatCurrency(performanceSummary?.totalVolume || 0)}</p>
                                </div>
                                <div className="h-10 w-[1px] bg-border" />
                                <div>
                                    <p className="text-[10px] font-bold uppercase text-muted-foreground">Transacciones</p>
                                    <p className="text-xl font-bold">{performanceSummary?.salesCount || 0}</p>
                                </div>
                                <div className="h-10 w-[1px] bg-border" />
                                <div>
                                    <p className="text-[10px] font-bold uppercase text-muted-foreground">Descuentos</p>
                                    <p className="text-xl font-bold text-destructive">{formatCurrency(performanceSummary?.discountVolume || 0)}</p>
                                </div>
                            </div>

                            <div className="space-y-4">
                                <h4 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Efectivo en manos de Propietarios</h4>
                                <div className="space-y-2">
                                    {privilegedSummary.ownerCash.map((o, i) => (
                                        <div key={i} className="flex justify-between items-center p-3 rounded-lg border bg-background hover:bg-muted/30 transition-colors">
                                            <div className="flex items-center gap-3">
                                                <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold">{o.name[0]}</div>
                                                <span className="text-sm font-medium">{o.name}</span>
                                            </div>
                                            <span className="font-bold">{formatCurrency(o.balance)}</span>
                                        </div>
                                    ))}
                                    {privilegedSummary.ownerCash.length === 0 && <p className="text-xs text-muted-foreground italic text-center py-4">No hay retiros registrados a dueños.</p>}
                                </div>
                            </div>
                        </CardContent>
                    </Card>

                    {/* Stock Crítico */}
                    <Card className="border-border">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2"><PackageSearch className="h-5 w-5 text-primary" /> Alerta de Inventario Crítico</CardTitle>
                            <CardDescription>Productos que requieren reabastecimiento inmediato.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Producto</TableHead>
                                        <TableHead className="text-right">Stock</TableHead>
                                        <TableHead className="text-right">Lote</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {lowStock.length > 0 ? lowStock.map(p => (
                                        <TableRow key={p.id}>
                                            <TableCell className="text-sm font-medium">{p.name}</TableCell>
                                            <TableCell className="text-right">
                                                <Badge variant="destructive" className="h-5 px-1.5 animate-pulse">{p.stockQuantity} unid.</Badge>
                                            </TableCell>
                                            <TableCell className="text-right text-[10px] text-muted-foreground uppercase">{p.inventoryLoteName}</TableCell>
                                        </TableRow>
                                    )) : (
                                        <TableRow>
                                            <TableCell colSpan={3} className="h-40 text-center text-muted-foreground border-2 border-dashed rounded-lg">
                                                <div className="flex flex-col items-center gap-2">
                                                    <Package className="h-10 w-10 opacity-10" />
                                                    <p className="text-xs">Todo el inventario está sobre los niveles mínimos.</p>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </CardContent>
                        <CardFooter>
                            <Button variant="outline" className="w-full h-10 border-dashed" asChild><Link href="/dashboard/inventory">Gestionar Inventario Completo</Link></Button>
                        </CardFooter>
                    </Card>
                </div>
            </div>
        )}

        {/* --- VISTA DE VENDEDOR --- */}
        {!isPrivileged && (
            <div className="space-y-8">
                {/* 1. Acciones Rápidas (Grandes Botones) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                    <Button asChild className="h-32 flex-col gap-3 rounded-2xl shadow-lg border-b-4 border-primary/40 hover:translate-y-[-2px] transition-all">
                        <Link href="/dashboard/sales">
                            <ShoppingCart className="h-8 w-8" />
                            <div className="text-center">
                                <p className="text-lg font-bold">NUEVA VENTA</p>
                                <p className="text-[10px] opacity-80 uppercase tracking-widest">Abrir punto de venta</p>
                            </div>
                        </Link>
                    </Button>
                    <Button asChild variant="outline" className="h-32 flex-col gap-3 rounded-2xl bg-white border-2 border-border hover:border-primary/40 hover:bg-primary/5 transition-all">
                        <Link href="/dashboard/customers">
                            <Users className="h-8 w-8 text-primary" />
                            <div className="text-center">
                                <p className="text-lg font-bold text-foreground">CLIENTES</p>
                                <p className="text-[10px] text-muted-foreground uppercase tracking-widest">Buscar perfiles o deudas</p>
                            </div>
                        </Link>
                    </Button>
                    <Button asChild variant="outline" className="h-32 flex-col gap-3 rounded-2xl bg-white border-2 border-border hover:border-primary/40 hover:bg-primary/5 transition-all lg:col-span-1 sm:col-span-2">
                        <Link href="/dashboard/inventory">
                            <PackageSearch className="h-8 w-8 text-primary" />
                            <div className="text-center">
                                <p className="text-lg font-bold text-foreground">VER PRECIOS</p>
                                <p className="text-[10px] text-muted-foreground uppercase tracking-widest">Consulta de stock y códigos</p>
                            </div>
                        </Link>
                    </Button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    {/* Resumen de Caja del Vendedor */}
                    <Card className="border-primary/20 bg-primary/5 shadow-xl relative overflow-hidden">
                        <div className="absolute top-0 right-0 p-4 opacity-10"><DollarSign className="h-24 w-24" /></div>
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-primary uppercase tracking-wider"><Monitor className="h-5 w-5" /> Mi Caja del Turno</CardTitle>
                            <CardDescription>Dinero real que debe haber en su gaveta de cobro.</CardDescription>
                        </CardHeader>
                        <CardContent className="pt-4">
                            {sellerSummary?.hasActiveSession ? (
                                <div className="space-y-6">
                                    <div className="text-center space-y-2">
                                        <p className="text-5xl font-black text-primary">{formatCurrency(sellerSummary.expectedCash!)}</p>
                                        <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Saldo Neto Esperado</p>
                                    </div>
                                    <Separator className="bg-primary/10" />
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="text-center p-3 bg-white/50 rounded-lg border border-primary/10">
                                            <p className="text-[9px] font-bold text-muted-foreground uppercase">Movimientos</p>
                                            <p className="text-lg font-bold">{sellerSummary.movementsCount}</p>
                                        </div>
                                        <div className="text-center p-3 bg-white/50 rounded-lg border border-primary/10">
                                            <p className="text-[9px] font-bold text-muted-foreground uppercase">Iniciado</p>
                                            <p className="text-sm font-bold">{new Date(sellerSummary.openingDate!).toLocaleTimeString('es-HN', { hour: '2-digit', minute: '2-digit' })}</p>
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <div className="flex flex-col items-center justify-center py-10 gap-4 text-center">
                                    <div className="p-4 bg-destructive/10 rounded-full text-destructive"><AlertTriangle className="h-8 w-8" /></div>
                                    <div>
                                        <p className="font-bold text-lg text-destructive uppercase">Sin Caja Abierta</p>
                                        <p className="text-xs text-muted-foreground px-10">Debe abrir sesión en una terminal desde el módulo de Ventas para ver este resumen.</p>
                                    </div>
                                    <Button variant="destructive" asChild className="h-8 px-6"><Link href="/dashboard/sales">Abrir Caja Ahora</Link></Button>
                                </div>
                            )}
                        </CardContent>
                    </Card>

                    {/* Recordatorio de Inventario */}
                    <Card className="border-border shadow-md">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2"><Package className="h-5 w-5 text-primary" /> Bajas Existencias</CardTitle>
                            <CardDescription>Artículos por agotarse en su sucursal.</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <Table>
                                <TableHeader><TableRow><TableHead>Artículo</TableHead><TableHead className="text-right">Stock</TableHead></TableRow></TableHeader>
                                <TableBody>
                                    {lowStock.length > 0 ? lowStock.map(p => (
                                        <TableRow key={p.id}>
                                            <TableCell className="text-sm">{p.name}</TableCell>
                                            <TableCell className="text-right"><Badge variant="outline" className="text-amber-600 border-amber-200">{p.stockQuantity} unid.</Badge></TableCell>
                                        </TableRow>
                                    )) : (
                                        <TableRow><TableCell colSpan={2} className="text-center py-10 text-muted-foreground italic text-xs">Inventario saludable.</TableCell></TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </div>
            </div>
        )}
    </div>
  );
}
