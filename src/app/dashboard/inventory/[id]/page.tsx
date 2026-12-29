'use client';

import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useDoc, useFirestore, useMemoFirebase, useCollection } from '@/firebase';
import { doc, collection, query, where } from 'firebase/firestore';
import type { InventoryLote, ProductItem } from '@/lib/types';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { ArrowLeft, MoreHorizontal, Printer, Settings2, Pencil, Trash2, FileSpreadsheet } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { useMemo, useState, useEffect } from 'react';
import { EditProductDialog } from '../../stock/components/edit-product-dialog';
import { DeleteProductAlert } from '../../stock/components/delete-product-alert';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useCurrentDashboardUser, useBranch } from '../../layout';
import { WithdrawStockDialog } from '../../stock/components/withdraw-stock-dialog';
import { EditLoteDialog } from '../components/edit-lote-dialog';
import { DeleteLoteAlert } from '../components/delete-lote-alert';
import { PrintLabelsDialog } from '../components/print-labels-dialog';
import { generateInventoryBackupPdf, viewOrPrintInventoryBackup } from '@/lib/inventory-backup-generator';

export default function LoteDetailPage() {
  const params = useParams();
  const router = useRouter();
  const loteId = params.id as string;
  const firestore = useFirestore();
  const { toast } = useToast();
  const { isOwner, isManager } = useCurrentDashboardUser();
  const { branches } = useBranch();

  const [isMounted, setIsMounted] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductItem | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<ProductItem | null>(null);
  const [withdrawingProduct, setWithdrawingProduct] = useState<ProductItem | null>(null);
  
  const [isEditingLote, setIsEditingLote] = useState(false);
  const [isDeletingLote, setIsDeletingLote] = useState(false);
  const [isPrintLabelsDialogOpen, setIsPrintLabelsDialogOpen] = useState(false);
  
  useEffect(() => { setIsMounted(true); }, []);

  const loteDocRef = useMemoFirebase(() => (firestore && loteId ? doc(firestore, 'inventory_lotes', loteId) : null), [firestore, loteId]);
  const { data: lote, isLoading: isLoadingLote, refetch: refetchLote } = useDoc<InventoryLote>(loteDocRef);

  const productsQuery = useMemoFirebase(() => (firestore && loteId ? query(collection(firestore, 'product_items'), where('inventoryLoteId', '==', loteId)) : null), [firestore, loteId]);
  const { data: products, isLoading: isLoadingProducts, refetch: refetchProducts } = useCollection<ProductItem>(productsQuery);

  const isLoading = isLoadingLote || isLoadingProducts;

  const formatCurrency = (value?: number) => `L ${(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  
  const handleSuccess = () => {
      refetchProducts();
      refetchLote();
  }

  const handlePrintLabelsClick = () => {
    if (!products || products.length === 0) {
        toast({ title: "No hay productos", description: "Este lote está vacío.", variant: "destructive" });
        return;
    }
    setIsPrintLabelsDialogOpen(true);
  };

  const handleContingencyPdf = () => {
    if (!products || products.length === 0) return;
    const branchName = branches.find(b => b.id === lote?.branchId)?.name || 'Sucursal';
    const dataUrl = generateInventoryBackupPdf(products, branchName, `Respaldo Lote: ${lote?.name}`);
    viewOrPrintInventoryBackup(dataUrl);
  };

  return (
    <>
    <div className="space-y-6">
       <div className='flex items-center justify-between'>
         <div className='flex items-center gap-4'>
            <Button asChild variant="outline" size="sm"><Link href="/dashboard/inventory"><ArrowLeft className="mr-2 h-4 w-4" />Volver a Lotes</Link></Button>
            {isMounted && products && products.length > 0 && (
                <div className='flex gap-2'>
                    <Button onClick={handlePrintLabelsClick} variant="outline" size="sm">
                        <Printer className="mr-2 h-4 w-4" /> Generar Etiquetas
                    </Button>
                    <Button onClick={handleContingencyPdf} variant="outline" size="sm">
                        <FileSpreadsheet className="mr-2 h-4 w-4" /> Lista de Contingencia
                    </Button>
                </div>
            )}
         </div>
         {isMounted && isOwner && (
             <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm"><Settings2 className="mr-2 h-4 w-4" /> Administrar Lote</Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                    <DropdownMenuLabel>Acciones de Dueño</DropdownMenuLabel>
                    <DropdownMenuItem onClick={() => setIsEditingLote(true)}>
                        <Pencil className="mr-2 h-4 w-4" /> Editar Nombre
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => setIsDeletingLote(true)} className="text-red-600 focus:text-red-600 focus:bg-red-50">
                        <Trash2 className="mr-2 h-4 w-4" /> Eliminar Lote Completo
                    </DropdownMenuItem>
                </DropdownMenuContent>
             </DropdownMenu>
         )}
       </div>

       <Card>
            <CardHeader>
                {isLoadingLote || !lote ? (
                    <><Skeleton className="h-8 w-1/2" /><Skeleton className="h-5 w-1/3" /></>
                ) : (
                    <><CardTitle className="text-3xl font-headline">{lote.name}</CardTitle>
                    <CardDescription>Registrado el: {new Date(lote.registrationDate).toLocaleDateString('es-HN', { year: 'numeric', month: 'long', day: 'numeric' })}</CardDescription></>
                )}
            </CardHeader>
            <CardContent>
                <Table>
                      <TableHeader>
                          <TableRow>
                              <TableHead>Nombre</TableHead>
                              <TableHead>Códigos de Barras</TableHead>
                              <TableHead>Cantidad</TableHead>
                              <TableHead>Precio</TableHead>
                              <TableHead>Desc. Máx</TableHead>
                              <TableHead><span className="sr-only">Acciones</span></TableHead>
                          </TableRow>
                      </TableHeader>
                      <TableBody>
                          {isLoadingProducts && Array.from({ length: 5 }).map((_, i) => (
                            <TableRow key={i}><TableCell colSpan={6}><Skeleton className="h-9 w-full" /></TableCell></TableRow>
                          ))}
                          {products?.map((product) => (
                              <TableRow key={product.id}>
                                  <TableCell className="font-medium">{product.name}</TableCell>
                                  <TableCell>
                                    <div className="flex flex-wrap gap-1 max-w-[200px]">
                                        {product.barcodes?.map((bc, idx) => (
                                            <Badge key={bc} variant="outline" className="text-[10px]">
                                                {bc}
                                                {idx === 0 && !product.isBarcodeGenerated && <span className="ml-1 text-[8px] opacity-50">(Fábrica)</span>}
                                            </Badge>
                                        ))}
                                        {(!product.barcodes || product.barcodes.length === 0) && <span className="text-muted-foreground text-xs">Sin códigos</span>}
                                    </div>
                                  </TableCell>
                                  <TableCell className="font-bold">{product.stockQuantity}</TableCell>
                                  <TableCell>{formatCurrency(product.price)}</TableCell>
                                  <TableCell>{product.maxDiscountPercentage || 0}%</TableCell>
                                  <TableCell>
                                    {isMounted && (
                                      <DropdownMenu>
                                      <DropdownMenuTrigger asChild><Button size="icon" variant="ghost"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                                      <DropdownMenuContent align="end" className="font-body">
                                        <DropdownMenuLabel>Acciones</DropdownMenuLabel>
                                        {(isOwner || isManager) ? (
                                            <>
                                                <DropdownMenuItem onSelect={() => setEditingProduct(product)}>Editar Artículo / Stock</DropdownMenuItem>
                                                <DropdownMenuItem onSelect={() => setWithdrawingProduct(product)}>Retirar Stock (Derrame/Daño)</DropdownMenuItem>
                                                <DropdownMenuSeparator />
                                                <DropdownMenuItem className="text-red-500 focus:text-red-600 focus:bg-red-50" onSelect={() => setDeletingProduct(product)}>Eliminar del Sistema</DropdownMenuItem>
                                            </>
                                        ) : (
                                            <DropdownMenuItem onSelect={() => setEditingProduct(product)}>Ver Detalles</DropdownMenuItem>
                                        )}
                                      </DropdownMenuContent>
                                      </DropdownMenu>
                                    )}
                                  </TableCell>
                              </TableRow>
                          ))}
                      </TableBody>
                  </Table>
                  {!isLoadingProducts && products?.length === 0 && <div className="text-center p-8 text-muted-foreground">Vacio.</div>}
            </CardContent>
            {lote && (
                 <CardFooter className="flex justify-end space-x-8 bg-muted/50 p-4">
                    <div className='text-right'><p className='text-sm text-muted-foreground'>Items Totales</p><p className='font-bold text-lg'>{lote.totalItems}</p></div>
                    <div className='text-right'><p className='text-sm text-muted-foreground'>Valor del Lote</p><p className='font-bold text-lg'>{formatCurrency(lote.totalValueWithoutDiscount)}</p></div>
                    <div className='text-right'><p className='text-sm text-muted-foreground'>Ingreso Mínimo Esperado</p><p className='font-bold text-lg text-green-600'>{formatCurrency(lote.totalValueWithDiscount)}</p></div>
                 </CardFooter>
            )}
       </Card>
    </div>
    {isMounted && (
        <>
          <EditProductDialog open={!!editingProduct} onOpenChange={(isOpen) => !isOpen && setEditingProduct(null)} productGroup={editingProduct ? [editingProduct] : null} onSuccess={handleSuccess} />
          <DeleteProductAlert open={!!deletingProduct} onOpenChange={(isOpen) => !isOpen && setDeletingProduct(null)} product={deletingProduct} onSuccess={handleSuccess} />
          <WithdrawStockDialog open={!!withdrawingProduct} onOpenChange={(isOpen) => !isOpen && setWithdrawingProduct(null)} productGroup={withdrawingProduct ? [withdrawingProduct] : null} onSuccess={handleSuccess} />
          
          <EditLoteDialog open={isEditingLote} onOpenChange={setIsEditingLote} lote={lote || null} onSuccess={refetchLote} />
          <DeleteLoteAlert 
            open={isDeletingLote} 
            onOpenChange={setIsDeletingLote} 
            lote={lote || null} 
            onSuccess={() => router.push('/dashboard/inventory')} 
          />
          <PrintLabelsDialog 
            open={isPrintLabelsDialogOpen}
            onOpenChange={setIsPrintLabelsDialogOpen}
            products={products || []}
          />
        </>
    )}
    </>
  );
}
