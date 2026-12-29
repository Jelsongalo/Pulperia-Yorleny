'use client';

import { useState, useMemo, useEffect } from 'react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { 
    PlusCircle, 
    ChevronRight, 
    MoreHorizontal, 
    Search, 
    Pencil, 
    Trash2, 
    FileSpreadsheet, 
    ArrowRightLeft, 
    ClipboardCheck, 
    History,
    AlertTriangle,
    CheckCircle2,
    PlayCircle,
    MessageSquare
} from 'lucide-react';
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, query, where, deleteDoc, doc } from 'firebase/firestore';
import type { InventoryLote, ProductItem, InventoryAudit } from '@/lib/types';
import { Skeleton } from '@/components/ui/skeleton';
import Link from 'next/link';
import { useBranch, useCurrentDashboardUser } from '../layout';
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { EditProductDialog } from "../stock/components/edit-product-dialog";
import { WithdrawStockDialog } from '../stock/components/withdraw-stock-dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EditLoteDialog } from './components/edit-lote-dialog';
import { DeleteLoteAlert } from './components/delete-lote-alert';
import { generateInventoryBackupPdf, viewOrPrintInventoryBackup } from '@/lib/inventory-backup-generator';
import { TransferStockDialog } from './components/transfer-stock-dialog';
import { AuditDialog } from './components/audit-dialog';
import { useToast } from '@/hooks/use-toast';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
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
} from "@/components/ui/alert-dialog";

const LOW_STOCK_THRESHOLD = 5;

type ProductGroup = {
    id: string;
    name: string;
    totalStock: number;
    items: ProductItem[];
};


export default function InventoryPage() {
    const [isMounted, setIsMounted] = useState(false);
    const firestore = useFirestore();
    const { toast } = useToast();
    const { activeBranchId, isBranchLoading, branches } = useBranch();
    const { isOwner, isManager, isLoading: isUserLoading } = useCurrentDashboardUser();
    
    // State and hooks for the "Items" tab
    const [searchTerm, setSearchTerm] = useState('');
    const [editingProductGroup, setEditingProductGroup] = useState<ProductItem[] | null>(null);
    const [withdrawingProductGroup, setWithdrawingProductGroup] = useState<ProductItem[] | null>(null);
    const [transferringProduct, setTransferringProduct] = useState<ProductItem | null>(null);

    // State for Lote actions
    const [loteToEdit, setLoteToEdit] = useState<InventoryLote | null>(null);
    const [loteToDelete, setLoteToEditDelete] = useState<InventoryLote | null>(null);

    // State for Audits
    const [isAuditDialogOpen, setIsAuditDialogOpen] = useState(false);
    const [resumingAudit, setResumingAudit] = useState<InventoryAudit | null>(null);
    const [isDeletingAudit, setIsDeletingAudit] = useState<string | null>(null);

    // --- DATA FETCHING ---
    const productsQuery = useMemoFirebase(() => (firestore ? collection(firestore, 'product_items') : null), [firestore]);
    const { data: allProductList, isLoading: isLoadingProducts, refetch: refetchProducts } = useCollection<ProductItem>(productsQuery);

    const productList = useMemo(() => {
      if (!allProductList) return [];
      if (activeBranchId) {
          return allProductList.filter(p => p.branchId === activeBranchId || (!p.branchId && activeBranchId === 'main'));
      }
      return []; 
    }, [allProductList, activeBranchId]);


    const lotesQuery = useMemoFirebase(() => {
        if (!firestore) return null;
        if (isOwner) return collection(firestore, 'inventory_lotes');
        if (activeBranchId) return query(collection(firestore, 'inventory_lotes'), where('branchId', '==', activeBranchId));
        return null;
      }, [firestore, activeBranchId, isOwner]);
    const { data: allLotes, isLoading: isLoadingLotes, refetch: refetchLotes } = useCollection<InventoryLote>(lotesQuery);
    
    const auditsQuery = useMemoFirebase(() => {
        if (!firestore || !activeBranchId) return null;
        return query(collection(firestore, 'inventory_audits'), where('branchId', '==', activeBranchId));
    }, [firestore, activeBranchId]);
    const { data: allAudits, isLoading: isLoadingAudits, refetch: refetchAudits } = useCollection<InventoryAudit>(auditsQuery);

    const lotes = useMemo(() => {
        if (!allLotes) return [];
        if (isOwner) {
            return allLotes.filter(l => l.branchId === activeBranchId || (!l.branchId && activeBranchId === 'main'));
        }
        return allLotes;
      }, [allLotes, activeBranchId, isOwner]);


    useEffect(() => {
        setIsMounted(true);
    }, []);

    const handleSuccess = () => {
      refetchProducts();
    }

    const handleDeleteAudit = async (id: string) => {
        if (!firestore) return;
        try {
            await deleteDoc(doc(firestore, 'inventory_audits', id));
            toast({ title: 'Borrador eliminado' });
            refetchAudits();
        } catch (e: any) {
            toast({ variant: 'destructive', title: 'Error', description: e.message });
        } finally {
            setIsDeletingAudit(null);
        }
    };
    
    const isLoading = isLoadingProducts || isLoadingLotes || isBranchLoading || isUserLoading || isLoadingAudits;

    const groupedAndFilteredProducts = useMemo(() => {
        if (!productList) return [];
        const groups: Map<string, ProductGroup> = new Map();
        productList.forEach(product => {
            const key = `${product.name}|${product.size || ''}|${product.color || ''}|${product.material || ''}`;
            if (!groups.has(key)) {
                groups.set(key, { id: key, name: product.name, totalStock: 0, items: [] });
            }
            const group = groups.get(key)!;
            group.totalStock += product.stockQuantity;
            group.items.push(product);
        });
        groups.forEach(group => group.items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
        const allGroups = Array.from(groups.values());
        if (!searchTerm) return allGroups;
        const lowerSearch = searchTerm.toLowerCase();
        return allGroups.filter(g => g.name.toLowerCase().includes(lowerSearch) || g.items.some(item => item.barcodes?.some(bc => bc.toLowerCase().includes(lowerSearch))));
    }, [productList, searchTerm]);
    
    const drafts = useMemo(() => allAudits?.filter(a => a.status === 'draft') || [], [allAudits]);
    const completedAudits = useMemo(() => allAudits?.filter(a => a.status === 'completed') || [], [allAudits]);

    const sortedAudits = useMemo(() => {
        return [...completedAudits].sort((a, b) => new Date(b.auditDate).getTime() - new Date(a.auditDate).getTime());
    }, [completedAudits]);

    const formatCurrency = (value: number) => `L ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    return (
        <>
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-3xl font-bold font-headline tracking-tight">Inventario</h1>
                  <p className="text-muted-foreground">Administre sus lotes, artículos y auditorías de inventario.</p>
                </div>
                {isMounted && productList.length > 0 && (
                    <Button onClick={() => {
                        const branchName = branches.find(b => b.id === activeBranchId)?.name || 'Sucursal Activa';
                        const representativeProducts = groupedAndFilteredProducts.map(group => {
                            const newest = group.items[0];
                            const allBarcodes = Array.from(new Set(group.items.flatMap(i => i.barcodes || [])));
                            return { ...newest, barcodes: allBarcodes, stockQuantity: group.totalStock };
                        });
                        const dataUrl = generateInventoryBackupPdf(representativeProducts, branchName, 'Hoja de Contingencia - Inventario Consolidado');
                        viewOrPrintInventoryBackup(dataUrl);
                    }} variant="outline" className="gap-2">
                        <FileSpreadsheet className="h-4 w-4" />
                        Hoja de Contingencia
                    </Button>
                )}
            </div>

            <Tabs defaultValue="items">
                <TabsList className="grid w-full grid-cols-3">
                    <TabsTrigger value="items">Artículos</TabsTrigger>
                    <TabsTrigger value="lotes">Lotes</TabsTrigger>
                    <TabsTrigger value="audits">Auditorías</TabsTrigger>
                </TabsList>

                <TabsContent value="items">
                    <Card>
                        <CardHeader className="flex flex-row items-center">
                            <div className="grid gap-2 flex-1">
                                <CardTitle>Artículos en Stock (Consolidado)</CardTitle>
                                <CardDescription>Vista agrupada de todos los productos por características.</CardDescription>
                            </div>
                            <div className="ml-auto flex items-center gap-2">
                                <div className="relative">
                                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                    <Input placeholder="Buscar..." className="w-64 pl-8" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
                                </div>
                            </div>
                        </CardHeader>
                        <CardContent>
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Producto</TableHead>
                                        <TableHead>Último Código</TableHead>
                                        <TableHead>Stock Total</TableHead>
                                        <TableHead>Precio (reciente)</TableHead>
                                        <TableHead><span className="sr-only">Acciones</span></TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {isLoading && Array.from({ length: 5 }).map((_, i) => (
                                    <TableRow key={i}><TableCell colSpan={5}><Skeleton className="h-9 w-full" /></TableCell></TableRow>
                                    ))}
                                    {!isLoading && groupedAndFilteredProducts?.map((group) => {
                                        const newestItem = group.items[0];
                                        const primaryBarcode = newestItem.barcodes?.[0] || 'N/A';
                                        return (
                                        <TableRow key={group.id} className={group.totalStock <= LOW_STOCK_THRESHOLD ? 'bg-amber-100/70 dark:bg-amber-900/20' : ''}>
                                            <TableCell className="font-medium">{group.name}</TableCell>
                                            <TableCell><Badge variant="outline">{primaryBarcode}</Badge></TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-2">
                                                    {group.totalStock}
                                                    {group.totalStock <= LOW_STOCK_THRESHOLD && (
                                                    <Badge variant={group.totalStock === 0 ? "destructive" : "secondary"} className={group.totalStock === 0 ? '' : 'bg-amber-500 text-white'}>
                                                        {group.totalStock === 0 ? "Agotado" : "Bajo Stock"}
                                                    </Badge>
                                                    )}
                                                </div>
                                            </TableCell>
                                            <TableCell>L {newestItem.price.toFixed(2)}</TableCell>
                                            <TableCell>
                                                {isMounted && (
                                                    <DropdownMenu>
                                                    <DropdownMenuTrigger asChild><Button aria-haspopup="true" size="icon" variant="ghost"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                                                    <DropdownMenuContent align="end" className="font-body">
                                                        <DropdownMenuLabel>Acciones</DropdownMenuLabel>
                                                        <DropdownMenuItem onSelect={() => setEditingProductGroup(group.items)}>Ver Detalles / Historial</DropdownMenuItem>
                                                        {(isOwner || isManager) && (
                                                          <>
                                                              <DropdownMenuItem onSelect={() => setWithdrawingProductGroup(group.items)}>Retirar Stock</DropdownMenuItem>
                                                              <DropdownMenuItem onSelect={() => setTransferringProduct(group.items[0])}>Trasladar a otra Sucursal</DropdownMenuItem>
                                                          </>
                                                        )}
                                                    </DropdownMenuContent>
                                                    </DropdownMenu>
                                                )}
                                            </TableCell>
                                        </TableRow>
                                    )})}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="lotes">
                    <Card>
                        <CardHeader className="flex flex-row items-center justify-between">
                            <div><CardTitle>Lotes de Inventario</CardTitle><CardDescription>Cada lote representa una entrada de mercancía.</CardDescription></div>
                            {isMounted && <Button asChild><Link href="/dashboard/inventory/new"><PlusCircle className="mr-2 h-4 w-4" /> Nuevo Lote</Link></Button>}
                        </CardHeader>
                        <CardContent>
                          <div className="space-y-4">
                            {!isLoading && lotes.length > 0 ? lotes.map(lote => (
                              <Card key={lote.id} className="hover:bg-muted/50 transition-colors relative group">
                                 <div className="absolute right-4 top-4 z-10 opacity-0 group-hover:opacity-100 transition-opacity">
                                    {isOwner && (
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                                            <DropdownMenuContent align="end">
                                                <DropdownMenuItem onClick={() => setLoteToEdit(lote)}><Pencil className="mr-2 h-4 w-4" /> Editar Nombre</DropdownMenuItem>
                                                <DropdownMenuSeparator />
                                                <DropdownMenuItem onClick={() => setLoteToEditDelete(lote)} className="text-red-600"><Trash2 className="mr-2 h-4 w-4" /> Eliminar Lote</DropdownMenuItem>
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    )}
                                 </div>
                                 <Link href={`/dashboard/inventory/${lote.id}`} className="block">
                                    <div className="p-4 flex items-center justify-between">
                                      <div>
                                          <p className="font-semibold text-lg">{lote.name}</p>
                                          <p className="text-sm text-muted-foreground">Registrado: {new Date(lote.registrationDate).toLocaleDateString('es-HN')}</p>
                                          <div className="flex items-center gap-4 mt-2 text-sm"><span><span className="font-semibold">Items:</span> {lote.totalItems}</span><span><span className="font-semibold">Valor:</span> {formatCurrency(lote.totalValueWithoutDiscount)}</span></div>
                                      </div>
                                      <ChevronRight className="h-5 w-5 text-muted-foreground" />
                                    </div>
                                 </Link>
                              </Card>
                            )) : !isLoading && <div className="text-center py-12 text-muted-foreground italic">No hay lotes en esta sucursal.</div>}
                          </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="audits">
                    <div className="space-y-6">
                        {drafts.length > 0 && (
                            <Card className="border-primary/50 bg-primary/5">
                                <CardHeader>
                                    <CardTitle className="text-lg flex items-center gap-2">
                                        <PlayCircle className="h-5 w-5 text-primary" />
                                        Auditorías en Curso
                                    </CardTitle>
                                    <CardDescription>Hay procesos de auditoría pendientes de finalizar.</CardDescription>
                                </CardHeader>
                                <CardContent className="space-y-2">
                                    {drafts.map(draft => (
                                        <div key={draft.id} className="flex items-center justify-between p-3 bg-background border rounded-lg shadow-sm">
                                            <div>
                                                <p className="text-sm font-bold">{draft.performedByUserName}</p>
                                                <p className="text-[10px] text-muted-foreground uppercase">Actualizado: {new Date(draft.auditDate).toLocaleString('es-HN')}</p>
                                            </div>
                                            <div className="flex gap-2">
                                                <AlertDialog>
                                                    <AlertDialogTrigger asChild>
                                                        <Button size="icon" variant="ghost" className="text-destructive">
                                                            <Trash2 className="h-4 w-4" />
                                                        </Button>
                                                    </AlertDialogTrigger>
                                                    <AlertDialogContent>
                                                        <AlertDialogHeader>
                                                            <AlertDialogTitle>¿Eliminar este borrador?</AlertDialogTitle>
                                                            <AlertDialogDescription>Se perderá todo el progreso del conteo realizado hasta ahora.</AlertDialogDescription>
                                                        </AlertDialogHeader>
                                                        <AlertDialogFooter>
                                                            <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                                            <AlertDialogAction onClick={() => handleDeleteAudit(draft.id)} className="bg-destructive text-destructive-foreground">Eliminar Borrador</AlertDialogAction>
                                                        </AlertDialogFooter>
                                                    </AlertDialogContent>
                                                </AlertDialog>
                                                <Button size="sm" variant="outline" className="gap-2" onClick={() => {
                                                    setResumingAudit(draft);
                                                    setIsAuditDialogOpen(true);
                                                }}>
                                                    Continuar <ChevronRight className="h-4 w-4" />
                                                </Button>
                                            </div>
                                        </div>
                                    ))}
                                </CardContent>
                            </Card>
                        )}

                        <Card>
                            <CardHeader className="flex flex-row items-center justify-between">
                                <div>
                                    <CardTitle>Auditorías de Existencias</CardTitle>
                                    <CardDescription>Historial de conteos físicos finalizados.</CardDescription>
                                </div>
                                {(isOwner || isManager) && (
                                    <Button onClick={() => {
                                        setResumingAudit(null);
                                        setIsAuditDialogOpen(true);
                                    }} className="gap-2 shadow-lg">
                                        <ClipboardCheck className="h-4 w-4" />
                                        Iniciar Nueva Auditoría
                                    </Button>
                                )}
                            </CardHeader>
                            <CardContent>
                                <div className="space-y-4">
                                    {isLoadingAudits && Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}
                                    {!isLoadingAudits && sortedAudits.length > 0 ? (
                                        <Accordion type="single" collapsible className="w-full">
                                            {sortedAudits.map((audit) => {
                                                const totalDiscrepancies = audit.items.filter(i => i.difference !== 0).length;
                                                return (
                                                    <AccordionItem key={audit.id} value={audit.id} className="border rounded-lg mb-2 px-4 hover:bg-muted/30">
                                                        <AccordionTrigger className="hover:no-underline">
                                                            <div className="flex items-center gap-4 text-left w-full">
                                                                <div className="bg-primary/10 p-2 rounded-full"><History className="h-4 w-4 text-primary" /></div>
                                                                <div className="flex-1">
                                                                    <p className="font-bold">{new Date(audit.auditDate).toLocaleString('es-HN', { dateStyle: 'medium', timeStyle: 'short' })}</p>
                                                                    <p className="text-xs text-muted-foreground">Por: {audit.performedByUserName}</p>
                                                                </div>
                                                                <div className="text-right mr-4">
                                                                    {totalDiscrepancies === 0 ? (
                                                                        <Badge variant="outline" className="text-green-600 bg-green-50 border-green-200"><CheckCircle2 className="h-3 w-3 mr-1" /> Todo Cuadra</Badge>
                                                                    ) : (
                                                                        <Badge variant="outline" className="text-amber-600 bg-amber-50 border-amber-200"><AlertTriangle className="h-3 w-3 mr-1" /> {totalDiscrepancies} Discrepancias</Badge>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </AccordionTrigger>
                                                        <AccordionContent className="pt-2 pb-4">
                                                            <div className="space-y-4">
                                                                {audit.notes && <div className="bg-muted/50 p-3 rounded text-sm italic"><strong>Nota del auditor:</strong> "{audit.notes}"</div>}
                                                                <Table>
                                                                    <TableHeader><TableRow><TableHead>Producto (Lote)</TableHead><TableHead className="text-right">Sistema</TableHead><TableHead className="text-right">Contado</TableHead><TableHead className="text-right">Diferencia</TableHead><TableHead>Observación</TableHead></TableRow></TableHeader>
                                                                    <TableBody>
                                                                        {audit.items.filter(i => i.difference !== 0).map((item, idx) => (
                                                                            <TableRow key={idx} className="text-xs bg-destructive/5">
                                                                                <TableCell>
                                                                                    <div className="font-bold">{item.productName}</div>
                                                                                    <div className="opacity-60 text-[10px] uppercase">{item.loteName}</div>
                                                                                </TableCell>
                                                                                <TableCell className="text-right">{item.systemStock}</TableCell>
                                                                                <TableCell className="text-right">{item.countedStock}</TableCell>
                                                                                <TableCell className={`text-right font-bold ${item.difference > 0 ? 'text-blue-600' : 'text-destructive'}`}>{item.difference > 0 ? `+${item.difference}` : item.difference}</TableCell>
                                                                                <TableCell className="italic text-muted-foreground">{item.itemNotes || '-'}</TableCell>
                                                                            </TableRow>
                                                                        ))}
                                                                        {totalDiscrepancies === 0 && <TableRow><TableCell colSpan={5} className="text-center py-6 italic text-muted-foreground">No se detectaron faltantes ni sobrantes.</TableCell></TableRow>}
                                                                    </TableBody>
                                                                </Table>
                                                            </div>
                                                        </AccordionContent>
                                                    </AccordionItem>
                                                );
                                            })}
                                        </Accordion>
                                    ) : !isLoadingAudits && <div className="text-center py-12 text-muted-foreground border border-dashed rounded-lg">No hay auditorías registradas.</div>}
                                </div>
                            </CardContent>
                        </Card>
                    </div>
                </TabsContent>
            </Tabs>
        </div>

        {isMounted && (
          <>
            <EditProductDialog open={!!editingProductGroup} onOpenChange={(isOpen) => !isOpen && setEditingProductGroup(null)} productGroup={editingProductGroup} onSuccess={handleSuccess} />
            <WithdrawStockDialog open={!!withdrawingProductGroup} onOpenChange={(isOpen) => !isOpen && setWithdrawingProductGroup(null)} productGroup={withdrawingProductGroup} onSuccess={handleSuccess} />
            <TransferStockDialog open={!!transferringProduct} onOpenChange={(v) => !v && setTransferringProduct(null)} product={transferringProduct} onSuccess={handleSuccess} />
            <EditLoteDialog open={!!loteToEdit} onOpenChange={(isOpen) => !isOpen && setLoteToEdit(null)} lote={loteToEdit} onSuccess={refetchLotes} />
            <DeleteLoteAlert open={!!loteToDelete} onOpenChange={(isOpen) => !isOpen && setLoteToEditDelete(null)} lote={loteToDelete} onSuccess={refetchLotes} />
            <AuditDialog 
                open={isAuditDialogOpen} 
                onOpenChange={setIsAuditDialogOpen} 
                products={productList} 
                existingAudit={resumingAudit}
                onSuccess={refetchAudits} 
            />
          </>
        )}
        </>
    );
}
