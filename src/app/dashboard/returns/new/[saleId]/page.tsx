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
import { ArrowLeft, Loader2, AlertTriangle, Info, MessageSquare, CheckCircle2 } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Textarea } from '@/components/ui/textarea';
import { useBranch } from '../../../layout';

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
  justification: z.string().min(5, 'Debe proporcionar una justificación de al menos 5 caracteres.'),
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
    const { activeRegisterId } = useBranch();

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
            justification: '',
        },
        mode: 'onChange'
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

    const pointsToDeduct = useMemo(() => {
        const valueOfItems = valueOfReturnedItems;
        if (!customer || !valueOfItems || valueOfItems <= 0 || !customer.accumulatedPoints || customer.accumulatedPoints <= 0) {
            return 0;
        }
        const calculatedDeduction = valueOfItems * 0.05;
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
            const authorName = `${currentUserProfile.firstName} ${currentUserProfile.lastName}`;
            const auditInfo = {
                updatedAt: now,
                updatedBy: currentUserProfile.id,
                updatedByName: authorName,
            };

            const itemsToReturn = values.items.filter(item => Number(item.returnQuantity || 0) > 0);

            const newReturn: ReturnRecord = {
                id: returnRef.id,
                branchId: sale.branchId,
                originalSaleId: sale.id,
                returnDate: now,
                returnedById: user.uid,
                returnedByName: authorName,
                returnedItems: itemsToReturn.map(item => ({
                    productItemId: item.productItemId,
                    productName: item.productName,
                    quantity: Number(item.returnQuantity) || 0,
                    refundAmount: 0,
                })),
                totalRefundAmount: totalRefund,
                pointsDeducted: pointsToDeduct,
                justification: values.justification,
                ...(sale.customerProfileId && { customerProfileId: sale.customerProfileId }),
            };

            batch.set(returnRef, newReturn);

            if (totalRefund > 0) {
                const cashFlowRef = doc(collection(firestore, 'cash_flow_records'));
                const cashFlowData: any = {
                    id: cashFlowRef.id,
                    branchId: sale.branchId,
                    recordDate: now,
                    type: 'Expense',
                    description: `Devolución de venta #${sale.id.substring(0, 6)}: ${values.justification}`,
                    amount: totalRefund,
                    createdBy: user.uid,
                    createdByName: authorName,
                    saleId: sale.id,
                    status: 'active'
                };

                if (activeRegisterId) {
                    cashFlowData.cashRegisterId = activeRegisterId;
                }

                batch.set(cashFlowRef, cashFlowData);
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

        if (data.totalRefundAmount === 0 && !confirm('¿Está seguro de procesar una devolución con reembolso de L 0.00?')) {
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
                    <div className="flex items-center gap-4">
                        <Button asChild variant="outline" size="icon" type="button" onClick={() => router.back()}><ArrowLeft /></Button>
                        <div>
                            <h1 className="text-2xl font-bold font-headline">Nueva Devolución</h1>
                            <p className="text-muted-foreground text-sm">Venta #{sale.id.substring(0,8)}</p>
                        </div>
                    </div>
                    <Button type="submit" disabled={isSubmitting} className="h-12 px-8">
                        {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                        Finalizar Devolución
                    </Button>
                </div>

                <div className="grid gap-6 md:grid-cols-3">
                    <div className="md:col-span-2 space-y-6">
                        <Card>
                            <CardHeader>
                                <CardTitle>Selección de Artículos</CardTitle>
                                <CardDescription>Indique la cantidad física de artículos que el cliente está entregando.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Artículo</TableHead>
                                            <TableHead>Precio Unit.</TableHead>
                                            <TableHead className="text-center">Vendido</TableHead>
                                            <TableHead className="text-center">Devuelto</TableHead>
                                            <TableHead className="w-[120px] text-center">A Devolver</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {fields.map((item, index) => {
                                            const maxReturnable = item.originalQuantity - item.alreadyReturned;
                                            const isFullyReturned = maxReturnable === 0;
                                            return (
                                                <TableRow key={item.productItemId} className={isFullyReturned ? 'bg-muted/50 opacity-60' : ''}>
                                                    <TableCell className={isFullyReturned ? 'line-through' : 'font-medium'}>{item.productName}</TableCell>
                                                    <TableCell>L {item.salePrice.toFixed(2)}</TableCell>
                                                    <TableCell className="text-center">{item.originalQuantity}</TableCell>
                                                    <TableCell className="text-center">{item.alreadyReturned}</TableCell>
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
                                                                    className="h-9 text-center font-bold border-primary/20"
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
                                <CardTitle className="flex items-center gap-2">
                                    <MessageSquare className="h-5 w-5 text-primary" />
                                    Justificación de la Devolución
                                </CardTitle>
                                <CardDescription>Explique por qué se está realizando este movimiento para auditoría futura.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <FormField
                                    control={form.control}
                                    name="justification"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormControl>
                                                <Textarea 
                                                    placeholder="Ej: El producto presentaba un defecto de fábrica, El cliente se equivocó de talla..." 
                                                    className="min-h-[120px]"
                                                    {...field} 
                                                />
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />
                            </CardContent>
                        </Card>
                    </div>

                    <div className="md:col-span-1 space-y-6">
                        <Card className="border-primary/20 bg-primary/5 sticky top-24">
                            <CardHeader>
                                <CardTitle>Resumen Financiero</CardTitle>
                                <CardDescription>Cálculo del reembolso según precios de venta.</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-6">
                                <div className="space-y-2">
                                    <div className="flex justify-between text-sm">
                                        <span className="text-muted-foreground">Valor de artículos:</span>
                                        <span className="font-medium">L {valueOfReturnedItems.toFixed(2)}</span>
                                    </div>
                                    {pointsToDeduct > 0 && (
                                        <div className="flex justify-between text-sm text-amber-700 font-medium">
                                            <span>Puntos a deducir:</span>
                                            <span>-{pointsToDeduct.toFixed(2)} pts</span>
                                        </div>
                                    )}
                                </div>
                                
                                <Separator />

                                <FormField
                                    control={form.control}
                                    name="totalRefundAmount"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel className="font-bold uppercase text-[10px] tracking-widest text-muted-foreground">Monto Total a Reembolsar (L)</FormLabel>
                                            <FormControl>
                                                <div className="relative">
                                                    <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-primary">L</span>
                                                    <Input
                                                        type="number"
                                                        placeholder="0.00"
                                                        step="0.01"
                                                        className="pl-8 text-2xl h-14 font-black border-primary/30 bg-background"
                                                        {...field}
                                                        value={field.value}
                                                        onChange={e => field.onChange(parseFloat(e.target.value) || 0)}
                                                    />
                                                </div>
                                            </FormControl>
                                            <FormMessage />
                                        </FormItem>
                                    )}
                                />

                                <Alert variant="default" className="bg-background border-border">
                                    <Info className="h-4 w-4" />
                                    <AlertDescription className="text-[11px] leading-relaxed">
                                        El monto se descontará de la terminal seleccionada actualmente en el Arqueo de Caja.
                                    </AlertDescription>
                                </Alert>
                            </CardContent>
                        </Card>
                    </div>
                </div>
            </form>
        </Form>
    );
}

function Separator() {
    return <div className="h-[1px] w-full bg-border my-4" />;
}
