'use client';

import { useMemo } from 'react';
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, collectionGroup } from 'firebase/firestore';
import type { CustomerProfile, ProductItem, SaleRecord, ReturnRecord, CreditRecord } from '@/lib/types';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

type AuditLogEntry = {
    id: string;
    date: Date;
    user: string;
    action: string;
    description: string;
    link?: string;
};

export function AuditLog() {
    const firestore = useFirestore();

    // Fetch all relevant collections
    const { data: sales, isLoading: loadingSales } = useCollection<SaleRecord>(useMemoFirebase(() => firestore ? collection(firestore, 'sale_records') : null, [firestore]));
    const { data: returns, isLoading: loadingReturns } = useCollection<ReturnRecord>(useMemoFirebase(() => firestore ? collection(firestore, 'return_records') : null, [firestore]));
    const { data: products, isLoading: loadingProducts } = useCollection<ProductItem>(useMemoFirebase(() => firestore ? collection(firestore, 'product_items') : null, [firestore]));
    const { data: customers, isLoading: loadingCustomers } = useCollection<CustomerProfile>(useMemoFirebase(() => firestore ? collection(firestore, 'customer_profiles') : null, [firestore]));
    const { data: credits, isLoading: loadingCredits } = useCollection<CreditRecord>(useMemoFirebase(() => firestore ? collectionGroup(firestore, 'credit_records') : null, [firestore]));

    const isLoading = loadingSales || loadingReturns || loadingProducts || loadingCustomers || loadingCredits;

    const auditLog = useMemo((): AuditLogEntry[] => {
        const log: AuditLogEntry[] = [];

        // Who made the sale
        sales?.forEach(sale => {
            log.push({
                id: `sale-${sale.id}`,
                date: new Date(sale.saleDate),
                user: sale.sellerName,
                action: 'Venta Realizada',
                description: `Factura #${sale.id.substring(0, 6)} por L ${sale.total.toFixed(2)}`,
            });
        });

        // Who made a return (annulled a sale partially)
        returns?.forEach(ret => {
            log.push({
                id: `return-${ret.id}`,
                date: new Date(ret.returnDate),
                user: ret.returnedByName,
                action: 'Devolución Procesada',
                description: `Reembolso de L ${(Number(ret.totalRefundAmount) || 0).toFixed(2)} para venta #${ret.originalSaleId.substring(0, 6)}`,
            });
        });
        
        // Who created a credit (Sale or manual Loan)
        credits?.forEach(credit => {
            const isManual = credit.saleId.startsWith('LOAN-');
            log.push({
                id: `credit-created-${credit.id}`,
                date: new Date(credit.creditDate),
                user: credit.createdByName,
                action: isManual ? 'Préstamo Manual' : 'Crédito Otorgado',
                description: `Monto: L ${credit.amount.toFixed(2)} para cliente ${customers?.find(c => c.id === credit.customerProfileId)?.fullName || ''}`,
                link: `/dashboard/customers/${credit.customerProfileId}`
            });

            if (credit.isPaid && credit.paymentDate && credit.updatedAt && credit.updatedByName) {
                 log.push({
                    id: `credit-paid-${credit.id}-${credit.paymentDate}`,
                    date: new Date(credit.updatedAt),
                    user: credit.updatedByName,
                    action: 'Pago de Crédito',
                    description: `Crédito de L ${credit.amount.toFixed(2)} pagado por cliente ${customers?.find(c => c.id === credit.customerProfileId)?.fullName || ''}`,
                    link: `/dashboard/customers/${credit.customerProfileId}`
                });
            }
        });

        // Who changed a price or stock (Withdrawals)
        products?.forEach(product => {
            if (product.updatedAt && product.updatedByName) {
                log.push({
                    id: `product-${product.id}-${product.updatedAt}`,
                    date: new Date(product.updatedAt),
                    user: product.updatedByName,
                    action: 'Actualización Artículo',
                    description: `Artículo: ${product.name} (Stock/Precio)`,
                    link: `/dashboard/inventory/${product.inventoryLoteId}`
                });
            }
        });

        // Who modified a customer
        customers?.forEach(customer => {
            if (customer.updatedAt && customer.updatedByName) {
                 log.push({
                    id: `customer-${customer.id}-${customer.updatedAt}`,
                    date: new Date(customer.updatedAt),
                    user: customer.updatedByName,
                    action: 'Cliente Modificado',
                    description: `Cliente: ${customer.fullName}`,
                    link: `/dashboard/customers/${customer.id}`
                });
            }
        });

        // Sort all entries by date, descending
        return log.sort((a, b) => b.date.getTime() - a.date.getTime());
    }, [sales, returns, products, customers, credits]);


    return (
        <Card>
            <CardHeader>
                <CardTitle>Bitácora de Auditoría</CardTitle>
                <CardDescription>
                    Registro de acciones importantes realizadas en el sistema.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Fecha y Hora</TableHead>
                            <TableHead>Empleado</TableHead>
                            <TableHead>Acción</TableHead>
                            <TableHead>Detalles</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {isLoading && Array.from({ length: 10 }).map((_, i) => (
                            <TableRow key={i}>
                                <TableCell colSpan={4}><Skeleton className="h-8 w-full" /></TableCell>
                            </TableRow>
                        ))}
                        {!isLoading && auditLog.length > 0 ? (
                            auditLog.map(entry => (
                                <TableRow key={entry.id}>
                                    <TableCell>{entry.date.toLocaleString('es-HN')}</TableCell>
                                    <TableCell>{entry.user}</TableCell>
                                    <TableCell><Badge variant="outline">{entry.action}</Badge></TableCell>
                                    <TableCell>
                                        {entry.link ? <Button variant="link" asChild className="p-0 h-auto text-left"><Link href={entry.link}>{entry.description}</Link></Button> : entry.description}
                                    </TableCell>
                                </TableRow>
                            ))
                        ) : null}
                         {!isLoading && auditLog.length === 0 && (
                            <TableRow>
                                <TableCell colSpan={4} className="h-24 text-center">
                                    No hay registros de auditoría para mostrar.
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </CardContent>
        </Card>
    );
}
