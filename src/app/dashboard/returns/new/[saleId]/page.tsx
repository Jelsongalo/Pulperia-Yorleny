'use client';

import { useState, useMemo, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useForm, useFieldArray, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { differenceInDays } from 'date-fns';

import { useDoc, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { doc, collection, writeBatch, getDoc, arrayUnion } from 'firebase/firestore';
import type { SaleRecord, CustomerProfile, UserProfile, ReturnRecord, CashFlowRecord } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';

import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ArrowLeft, Loader2, AlertTriangle, Info } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';

// Schema for a single item in the return list
const returnItemSchema = z.object({
  productItemId: z.string(),
  productName: z.string(),
  originalQuantity: z.number(),
  alreadyReturned: z.number(),
  salePrice: z.number(),
  returnQuantity: z.coerce.number().min(0).default(0),
});

// Main schema for the return form
const returnSchema = z.object({
  items: z.array(returnItemSchema),
  totalRefundAmount: z.coerce.number().min(0, 'El monto a reembolsar no puede ser negativo.'),
});


function useCurrentUserProfile() {
    const { user } = useUser();
    const firestore = useFirestore();
    const userProfileRef = useMemoFirebase(() => (firestore && user ? doc(firestore, 'users', user.uid) : null), [firestore, user]);
    const { data: userProfile } = useDoc<UserProfile>(userProfileRef);
    return { user, userProfile };
}

export default function NewReturnPage() {
    const router = useRouter();
    const params = useParams();
    const saleId = params.saleId as string;
    
    const firestore = useFirestore();
    const { toast } = useToast();
    const { user, userProfile: currentUserProfile } = useCurrentUserProfile();

    const [isSubmitting, setIsSubmitting] = useState(false);

    const saleDocRef = useMemoFirebase(() => (firestore && saleId ? doc(firestore, 'sale_records', saleId) : null), [firestore, saleId]);
    const { data: sale, isLoading: isLoadingSale } = useDoc<SaleRecord>(saleDocRef);
    
    const customerDocRef = useMemoFirebase(() => (firestore && sale?.customerProfileId ? doc(firestore, 'customer_profiles', sale.customerProfileId) : null), [firestore, sale]);
    const { data: customer, isLoading: isLoadingCustomer } = useDoc<CustomerProfile>(customerDocRef);
    
    const form = useForm<z.infer<typeof returnSchema>>({
        resolver: zodResolver(returnSchema),
        defaultValues: {
            items: [],
            totalRefundAmount: 0,
        },
        mode: 'onChange' // Validate on change to provide immediate feedback
    });

    const { fields, replace } = useFieldArray({
        control: form.control,
        name: "items",
    });

    useEffect(() => {
        if (sale) {
            const saleItemsForForm = sale.items.map(item => ({
                productItemId: item.productItemId,
                productName: item.productName,
                originalQuantity: item.quantity,
                alreadyReturned: item.returnedQuantity || 0,
                salePrice: item.salePrice,
                returnQuantity: 0,
            }));
            replace(saleItemsForForm);
        }
    }, [sale, replace]);

    const valueOfReturnedItems = useMemo(() => {
        const items = form.watch('items');
        if (!sale || !items) return 0;
        
        const saleDiscountProportion = sale.subtotal > 0 ? sale.discountApplied / sale.subtotal : 0;

        return items.reduce((acc, item) => {
            const qty = Number(item.returnQuantity) || 0;
            if (qty > 0) {
                const itemSubtotal = item.salePrice * qty;
                const itemDiscount = itemSubtotal * saleDiscountProportion;
                return acc + (itemSubtotal - itemDiscount);
            }
            return acc;
        }, 0);
    }, [form, sale]);

    const watchedRefundAmount = form.watch('totalRefundAmount');
    const pointsToDeduct = useMemo(() => {
        const valueOfItems = valueOfReturnedItems;
        if (!customer || !valueOfItems || valueOfItems <= 0 || !customer.accumulatedPoints || customer.accumulatedPoints <= 0) {
            return 0;
        }
        const calculatedDeduction = valueOfItems * 0.05;
        // We can only deduct up to the points the customer actually has.
        return Math.min(customer.accumulatedPoints, calculatedDeduction);
    }, [valueOfReturnedItems, customer]);
    
    const processReturn = async (values: z.infer<typeof returnSchema>) => {
        if (!firestore || !sale || !user || !currentUserProfile) return;
        
        setIsSubmitting(true);
        const totalRefund = Number(values.totalRefundAmount);
        
        try {
            const batch = writeBatch(firestore);
            const returnRef = doc(collection(firestore, 'return_records'));
            const now = new Date().toISOString();
            const auditInfo = {
                updatedAt: now,
                updatedBy: currentUserProfile.id,
                updatedByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
            };

            const itemsToReturn = values.items.filter(item => Number(item.returnQuantity || 0) > 0);

            const newReturn: Omit<ReturnRecord, 'id'> = {
                branchId: sale.branchId,
                originalSaleId: sale.id,
                returnDate: now,
                returnedById: user.uid,
                returnedByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
                returnedItems: itemsToReturn.map(item => ({
                    productItemId: item.productItemId,
                    quantity: Number(item.returnQuantity) || 0,
                    refundAmount: 0,
                })),
                totalRefundAmount: totalRefund,
                pointsDeducted: pointsToDeduct,
                ...(sale.customerProfileId && { customerProfileId: sale.customerProfileId }),
            };

            batch.set(returnRef, { ...newReturn, id: returnRef.id });

            if (totalRefund > 0) {
                const cashFlowRef = doc(collection(firestore, 'cash_flow_records'));
                batch.set(cashFlowRef, {
                    id: cashFlowRef.id,
                    branchId: sale.branchId,
                    recordDate: now,
                    type: 'Expense',
                    description: `Devolución de venta #${sale.id.substring(0, 6)}`,
                    amount: totalRefund,
                    createdBy: user.uid,
                    createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
                    saleId: sale.id,
                } as Omit<CashFlowRecord, 'id'>);
            }

            for (const item of itemsToReturn) {
                const productRef = doc(firestore, 'product_items', item.productItemId);
                const productDoc = await getDoc(productRef);

                if (productDoc.exists()) {
                    const currentStock = productDoc.data().stockQuantity;
                    batch.update(productRef, {
                        stockQuantity: currentStock + Number(item.returnQuantity || 0),
                        ...auditInfo,
                    });
                }
            }

            const updatedSaleItems = sale.items.map(originalItem => {
                const returnedItem = itemsToReturn.find(ri => ri.productItemId === originalItem.productItemId);
                if (returnedItem) {
                    return {
                        ...originalItem,
                        returnedQuantity: (originalItem.returnedQuantity || 0) + Number(returnedItem.returnQuantity || 0)
                    };
                }
                return originalItem;
            });

            batch.update(saleDocRef, {
                items: updatedSaleItems,
                returnIds: arrayUnion(returnRef.id),
                ...auditInfo,
            });

            if (customer) {
                const customerRef = doc(firestore, 'customer_profiles', customer.id);
                const newTotalSpent = (customer.totalSpent || 0) - valueOfReturnedItems;
                const newPoints = (customer.accumulatedPoints || 0) - pointsToDeduct;

                batch.update(customerRef, {
                    totalSpent: Math.max(0, newTotalSpent),
                    accumulatedPoints: Math.max(0, newPoints),
                    ...auditInfo,
                });
            }

            await batch.commit();

            toast({
                title: 'Devolución Procesada',
                description: `Se ha procesado una devolución por L ${totalRefund.toFixed(2)}.`
            });

            router.push('/dashboard/finance');

        } catch (error: any) {
            toast({
                variant: 'destructive',
                title: 'Error al procesar la devolución',
                description: error.message
            });
        } finally {
            setIsSubmitting(false);
        }
    };
    
    const onSubmit = (data: z.infer<typeof returnSchema>) => {
        const hasItemsToReturn = data.items.some(item => (item.returnQuantity || 0) > 0);
        if (!hasItemsToReturn) {
            toast({
                variant: 'destructive',
                title: 'No hay artículos para devolver',
                description: 'Debe ingresar una cantidad mayor a cero para al menos un artículo.',
            });
            return;
        }

        if (data.totalRefundAmount === 0) {
            toast({
                variant: 'destructive',
                title: 'Monto de Reembolso Inválido',
                description: 'El total a reembolsar no puede ser cero. Ingrese un monto mayor a cero.',
            });
            return;
        }

        processReturn(data);
    };
    
    const isLoading = isLoadingSale || isLoadingCustomer;
    const hadDiscount = sale?.discountApplied && sale.discountApplied > 0;
    const wasCreditSale = sale?.paymentDetails.amountOnCredit && sale.paymentDetails.amountOnCredit > 0;

    if (isLoading) {
        return <div className="p-6"><Skeleton className="h-96 w-full" /></div>;
    }

    if (!sale) {
        return <div className="p-6 text-center">Venta no encontrada.</div>;
    }

    if (sale.status === 'annulled') {
        return (
            <div className="space-y-6 p-6">
                 <div className="flex items-center justify-between">
                    <Button asChild variant="outline" size="sm"><Link href="/dashboard/finance"><ArrowLeft className="mr-2 h-4 w-4" />Volver a Finanzas</Link></Button>
                 </div>
                <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>No se puede procesar la devolución</AlertTitle>
                    <AlertDescription>
                        Esta venta ha sido anulada y no puede ser modificada.
                    </AlertDescription>
                </Alert>
            </div>
        );
    }

    const isReturnPeriodExpired = differenceInDays(new Date(), new Date(sale.saleDate)) > 30;
    
    if (isReturnPeriodExpired) {
        return (
            <div className="space-y-6 p-6">
                 <div className="flex items-center justify-between">
                    <Button asChild variant="outline" size="sm"><Link href="/dashboard/finance"><ArrowLeft className="mr-2 h-4 w-4" />Volver a Finanzas</Link></Button>
                 </div>
                <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>No se puede procesar la devolución</AlertTitle>
                    <AlertDescription>
                        El período de 30 días para devoluciones ha finalizado.
                    </AlertDescription>
                </Alert>
            </div>
        );
    }

    return (
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                <div className="flex items-center justify-between">
                    <div>
                        <Button asChild variant="outline" size="sm"><Link href="/dashboard/finance"><ArrowLeft className="mr-2 h-4 w-4" />Volver a Finanzas</Link></Button>
                    </div>
                    <Button type="submit" disabled={isSubmitting}>
                        {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Confirmar Devolución
                    </Button>
                </div>

                <Card>
                    <CardHeader>
                        <CardTitle>Procesar Devolución</CardTitle>
                        <CardDescription>Venta #{sale.id.substring(0,8)}. Ingrese la cantidad de artículos a devolver.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Artículo</TableHead>
                                    <TableHead>Precio Unit.</TableHead>
                                    <TableHead>Cant. Comprada</TableHead>
                                    <TableHead>Cant. Ya Devuelta</TableHead>
                                    <TableHead className="w-[120px]">A Devolver</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {fields.map((item, index) => {
                                    const maxReturnable = item.originalQuantity - item.alreadyReturned;
                                    const isFullyReturned = maxReturnable === 0;
                                    return (
                                        <TableRow key={item.productItemId} className={isFullyReturned ? 'bg-muted/50 opacity-60' : ''}>
                                            <TableCell className={isFullyReturned ? 'line-through' : ''}>{item.productName}</TableCell>
                                            <TableCell>L {item.salePrice.toFixed(2)}</TableCell>
                                            <TableCell>{item.originalQuantity}</TableCell>
                                            <TableCell>{item.alreadyReturned}</TableCell>
                                            <TableCell>
                                                <Controller
                                                    control={form.control}
                                                    name={`items.${index}.returnQuantity`}
                                                    render={({ field }) => (
                                                        <Input
                                                            type="number"
                                                            min={0}
                                                            max={maxReturnable}
                                                            {...field}
                                                            onChange={e => field.onChange(Math.max(0, Math.min(Number(e.target.value), maxReturnable)))}
                                                            className="h-8 text-center"
                                                            disabled={isFullyReturned}
                                                        />
                                                    )}
                                                />
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader>
                        <CardTitle>Resumen de Devolución</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <FormField
                            control={form.control}
                            name="totalRefundAmount"
                            render={({ field }) => (
                                <FormItem>
                                    <FormLabel className="font-bold text-lg">Total a Reembolsar (L)</FormLabel>
                                    <FormControl>
                                        <Input
                                            type="number"
                                            placeholder="0.00"
                                            step="0.01"
                                            className="text-lg font-bold"
                                            {...field}
                                            value={field.value}
                                            onChange={e => field.onChange(parseFloat(e.target.value))}
                                        />
                                    </FormControl>
                                    <FormMessage />
                                </FormItem>
                            )}
                        />
                        {pointsToDeduct > 0 && (
                            <Alert variant="default" className="text-amber-800 bg-amber-50 border-amber-200 [&>svg]:text-amber-600">
                                <AlertTriangle className="h-4 w-4" />
                                <AlertDescription>
                                    Se deducirán **{pointsToDeduct.toFixed(2)} puntos** del perfil del cliente como parte de esta devolución.
                                </AlertDescription>
                            </Alert>
                        )}
                         {(hadDiscount || wasCreditSale) && (
                            <Alert variant="default" className="text-blue-800 bg-blue-50 border-blue-200 [&>svg]:text-blue-600">
                                <Info className="h-4 w-4" />
                                <AlertDescription>
                                    El valor real de los artículos devueltos es de **L {valueOfReturnedItems.toFixed(2)}**. Use este valor como referencia para el reembolso y para ajustar cualquier deuda de crédito pendiente.
                                </AlertDescription>
                            </Alert>
                        )}
                    </CardContent>
                </Card>
            </form>
        </Form>
    );
}
