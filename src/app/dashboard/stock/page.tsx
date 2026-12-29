'use client';

import { useState, useEffect, useMemo } from 'react';
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { MoreHorizontal, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { EditProductDialog } from "./components/edit-product-dialog";
import { DeleteProductAlert } from "./components/delete-product-alert";
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, query, where } from 'firebase/firestore';
import type { ProductItem } from '@/lib/types';
import { Skeleton } from '@/components/ui/skeleton';
import { useCurrentDashboardUser, useBranch } from '../layout';
import { WithdrawStockDialog } from './components/withdraw-stock-dialog';

const LOW_STOCK_THRESHOLD = 5;

export default function StockPage() {
    const [isMounted, setIsMounted] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [editingProduct, setEditingProduct] = useState<ProductItem | null>(null);
    const [deletingProduct, setDeletingProduct] = useState<ProductItem | null>(null);
    const [withdrawingProduct, setWithdrawingProduct] = useState<ProductItem | null>(null);
    const firestore = useFirestore();
    const { isOwner, isManager, isLoading: isUserLoading } = useCurrentDashboardUser();
    const { activeBranchId, isBranchLoading } = useBranch();

    const productsQuery = useMemoFirebase(() => {
        if (!firestore) return null;
        if (isOwner) return collection(firestore, 'product_items');
        if (activeBranchId) return query(collection(firestore, 'product_items'), where('branchId', '==', activeBranchId));
        return null;
      }, [firestore, activeBranchId, isOwner]);
    const { data: allProductList, isLoading: isLoadingProducts, refetch } = useCollection<ProductItem>(productsQuery);

    const productList = useMemo(() => {
      if (!allProductList) return [];
      if (isOwner) return allProductList.filter(p => p.branchId === activeBranchId || (!p.branchId && activeBranchId === 'main'));
      return allProductList;
    }, [allProductList, activeBranchId, isOwner]);

    useEffect(() => { setIsMounted(true); }, []);

    const filteredProducts = useMemo(() => {
        if (!productList) return [];
        const lowerSearch = searchTerm.toLowerCase();
        return productList.filter(p => 
            p.name.toLowerCase().includes(lowerSearch) ||
            p.barcodes?.some(bc => bc.toLowerCase().includes(lowerSearch))
        );
    }, [productList, searchTerm]);

    const handleSuccess = () => refetch();
    const isLoading = isLoadingProducts || isBranchLoading || isUserLoading;

    return (
      <>
        <div className="flex flex-col gap-4">
            <div className="flex items-center">
                <div className="flex-1"><h1 className="font-bold text-2xl">Inventario</h1></div>
                <div className="ml-auto flex items-center gap-2">
                     <div className="relative">
                        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                        <Input placeholder="Buscar por nombre o código..." className="w-64 pl-8" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
                    </div>
                </div>
            </div>
            <Card>
                <CardHeader><CardTitle>Todos los artículos</CardTitle><CardDescription>Administre los productos de su inventario para la sucursal actual.</CardDescription></CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Nombre</TableHead>
                                <TableHead>Códigos</TableHead>
                                <TableHead>Lote</TableHead>
                                <TableHead>Cantidad</TableHead>
                                <TableHead>Precio</TableHead>
                                <TableHead>Desc. Máx</TableHead>
                                <TableHead><span className="sr-only">Acciones</span></TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {isLoading && Array.from({ length: 5 }).map((_, i) => (
                              <TableRow key={i}><TableCell colSpan={7}><Skeleton className="h-9 w-full" /></TableCell></TableRow>
                            ))}
                            {filteredProducts?.map((product) => (
                                <TableRow key={product.id} className={product.stockQuantity <= LOW_STOCK_THRESHOLD ? 'bg-amber-100/70 dark:bg-amber-900/20' : ''}>
                                    <TableCell className="font-medium">{product.name}</TableCell>
                                    <TableCell>
                                        <div className="flex flex-wrap gap-1 max-w-[150px]">
                                            {product.barcodes?.map(bc => <Badge key={bc} variant="outline" className="text-[10px]">{bc}</Badge>)}
                                            {(!product.barcodes || product.barcodes.length === 0) && <span className="text-muted-foreground text-xs">N/A</span>}
                                        </div>
                                    </TableCell>
                                    <TableCell><Badge variant="secondary">{product.inventoryLoteName}</Badge></TableCell>
                                    <TableCell>
                                      <div className="flex items-center gap-2 font-bold">
                                        {product.stockQuantity}
                                        {product.stockQuantity <= LOW_STOCK_THRESHOLD && (
                                          <Badge variant={product.stockQuantity === 0 ? "destructive" : "secondary"} className={product.stockQuantity === 0 ? '' : 'bg-amber-500 text-white'}>
                                            {product.stockQuantity === 0 ? "Agotado" : "Bajo Stock"}
                                          </Badge>
                                        )}
                                      </div>
                                    </TableCell>
                                    <TableCell>L {product.price.toFixed(2)}</TableCell>
                                    <TableCell>{product.maxDiscountPercentage || 0}%</TableCell>
                                    <TableCell>
                                      {isMounted && (
                                        <DropdownMenu>
                                        <DropdownMenuTrigger asChild><Button size="icon" variant="ghost"><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                                        <DropdownMenuContent align="end" className="font-body">
                                            <DropdownMenuLabel>Acciones</DropdownMenuLabel>
                                            <DropdownMenuItem onSelect={() => setWithdrawingProduct(product)}>Retirar Stock</DropdownMenuItem>
                                            {(isOwner || isManager) ? (
                                                <>
                                                    <DropdownMenuItem onSelect={() => setEditingProduct(product)}>Editar Artículo / Stock</DropdownMenuItem>
                                                    <DropdownMenuSeparator />
                                                    <DropdownMenuItem className="text-red-500 focus:text-red-600 focus:bg-red-50" onSelect={() => setDeletingProduct(product)}>Eliminar</DropdownMenuItem>
                                                </>
                                            ) : <DropdownMenuItem onSelect={() => setEditingProduct(product)}>Ver Detalles</DropdownMenuItem>}
                                        </DropdownMenuContent>
                                        </DropdownMenu>
                                      )}
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                    {!isLoading && filteredProducts?.length === 0 && <div className="text-center p-8 text-muted-foreground">Sin resultados.</div>}
                </CardContent>
            </Card>
        </div>
         {isMounted && (
          <>
            <EditProductDialog open={!!editingProduct} onOpenChange={(isOpen) => !isOpen && setEditingProduct(null)} productGroup={editingProduct ? [editingProduct] : null} onSuccess={handleSuccess} />
            <WithdrawStockDialog open={!!withdrawingProduct} onOpenChange={(isOpen) => !isOpen && setWithdrawingProduct(null)} productGroup={withdrawingProduct ? [withdrawingProduct] : null} onSuccess={handleSuccess} />
            <DeleteProductAlert open={!!deletingProduct} onOpenChange={(isOpen) => !isOpen && setDeletingProduct(null)} product={deletingProduct} onSuccess={handleSuccess} />
          </>
         )}
      </>
    );
}
