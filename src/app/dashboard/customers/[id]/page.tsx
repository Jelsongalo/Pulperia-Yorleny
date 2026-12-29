'use client';

import { useParams } from 'next/navigation';
import Link from 'next/link';
import { useDoc, useFirestore, useMemoFirebase, useCollection } from '@/firebase';
import { doc, collection, query, where, writeBatch, getDoc, getDocs, arrayUnion, updateDoc } from 'firebase/firestore';
import type { CustomerProfile, CreditRecord, SaleRecord, CashFlowRecord, CalendarEvent, CompanyDebt, UserProfile, ProfileNote } from '@/lib/types';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Mail, Phone, Home, Cake, Gem, ShoppingBag, AlertCircle, AlertTriangle, HandCoins, Loader2, Printer, ShieldAlert, Star, Wallet, CheckCircle2, XCircle, Monitor, Briefcase, UserX, IdCard, Clock, CalendarClock, Eraser } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { useMemo, useState, useEffect } from 'react';
import { useToast } from '@/hooks/use-toast';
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
} from "@/components/ui/alert-dialog"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { generateInvoiceDataUrl, viewOrPrintInvoice, generateCreditPaymentReceipt } from '@/lib/invoice-generator';
import { generateCustomerStatusReport, viewOrPrintStatusReport } from '@/lib/customer-report-generator';
import { CustomerNotes } from '../components/customer-notes';
import { useCurrentDashboardUser, useBranch } from '../../layout';
import { add, isBefore, parseISO, startOfDay, differenceInDays, isAfter } from 'date-fns';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

const manualDebtSchema = z.object({
  amount: z.coerce.number().positive('El monto debe ser mayor a cero.'),
  description: z.string().min(5, 'La descripción debe tener al menos 5 caracteres.'),
});

const extensionSchema = z.object({
  months: z.coerce.number().min(1).max(3, 'Máximo 3 meses adicionales.'),
  reason: z.string().min(5, 'Debe justificar la prórroga.'),
});

const partialPaymentSchema = z.object({
  amount: z.coerce.number().positive('Monto inválido.'),
});

const AddManualDebtDialog = ({ customerId, customerName, onSuccess }: { customerId: string, customerName: string, onSuccess: () => void }) => {
    const [open, setOpen] = useState(false);
    const { toast } = useToast();
    const firestore = useFirestore();
    const { userProfile: currentUserProfile } = useCurrentDashboardUser();
    const { activeBranchId, activeRegisterId } = useBranch();

    const form = useForm<z.infer<typeof manualDebtSchema>>({
        resolver: zodResolver(manualDebtSchema),
        defaultValues: { amount: undefined, description: '' },
    });

    const onSubmit = async (values: z.infer<typeof manualDebtSchema>) => {
        if (!firestore || !currentUserProfile || !activeBranchId) return;
        if (!activeRegisterId) {
            toast({ variant: 'destructive', title: 'Caja no seleccionada', description: 'Debe elegir una terminal física en Ventas antes de realizar esta operación.' });
            return;
        }

        try {
            const batch = writeBatch(firestore);
            const now = new Date().toISOString();
            const dueDate = add(new Date(), { months: 1 }).toISOString();
            
            const creditRef = doc(collection(firestore, `customer_profiles/${customerId}/credit_records`));
            const newCredit: Omit<CreditRecord, 'id'> = {
                branchId: activeBranchId,
                customerProfileId: customerId,
                saleId: `LOAN-${Date.now()}`,
                description: values.description,
                creditDate: now,
                dueDate: dueDate,
                originalDueDate: dueDate,
                amount: values.amount,
                remainingAmount: values.amount,
                isPaid: false,
                createdBy: currentUserProfile.id,
                createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
                updatedAt: now,
                updatedBy: currentUserProfile.id,
                updatedByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
            };
            batch.set(creditRef, { ...newCredit, id: creditRef.id });

            const cashFlowRef = doc(collection(firestore, 'cash_flow_records'));
            const newCashFlow: Omit<CashFlowRecord, 'id'> = {
                branchId: activeBranchId,
                cashRegisterId: activeRegisterId,
                recordDate: now,
                type: 'Expense',
                description: `Préstamo manual a cliente: ${values.description}`,
                amount: values.amount,
                createdBy: currentUserProfile.id,
                createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
                status: 'active'
            };
            batch.set(cashFlowRef, { ...newCashFlow, id: cashFlowRef.id });

            const calendarEventRef = doc(collection(firestore, 'calendar_events'));
            const newCalendarEvent: Omit<CalendarEvent, 'id' | 'status'> = {
                branchId: activeBranchId,
                eventType: 'Payment Due',
                creditRecordId: creditRef.id,
                title: `Vencimiento de préstamo - ${customerName}`,
                description: `Monto: L ${values.amount.toFixed(2)} - Motivo: ${values.description}`,
                date: dueDate,
                isCompleted: false,
                createdBy: currentUserProfile.id,
                createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
            };
            batch.set(calendarEventRef, { ...newCalendarEvent, id: calendarEventRef.id });

            await batch.commit();

            toast({ title: "Préstamo Registrado", description: `Se han deducido L ${values.amount.toFixed(2)} de caja.` });
            setOpen(false);
            form.reset();
            onSuccess();
        } catch (error: any) {
            toast({ variant: 'destructive', title: "Error", description: error.message });
        }
    };

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button size="sm" variant="outline" className="gap-2"><HandCoins className="h-4 w-4" /> Registrar Préstamo</Button></DialogTrigger>
            <DialogContent>
                {!activeRegisterId ? (
                    <>
                        <DialogHeader>
                            <DialogTitle>Caja no seleccionada</DialogTitle>
                            <DialogDescription>Debe elegir una terminal física para continuar.</DialogDescription>
                        </DialogHeader>
                        <div className="py-6 text-center space-y-4">
                            <Monitor className="h-12 w-12 mx-auto text-amber-500 opacity-50" />
                            <p className="text-sm text-muted-foreground">Para registrar préstamos de efectivo, primero debe seleccionar una terminal de trabajo en la sección de Ventas.</p>
                            <Button asChild variant="outline" className="w-full"><Link href="/dashboard/sales">Ir a Ventas</Link></Button>
                        </div>
                    </>
                ) : (
                    <Form {...form}>
                        <form onSubmit={form.handleSubmit(onSubmit)}>
                            <DialogHeader><DialogTitle>Registrar Préstamo Manual</DialogTitle><DialogDescription>Esto creará una deuda para el cliente, registrará un egreso de caja y agendará el cobro (plazo de 1 mes).</DialogDescription></DialogHeader>
                            <div className="grid gap-4 py-4">
                                <FormField control={form.control} name="amount" render={({ field }) => (<FormItem><FormLabel>Monto a Prestar (L)</FormLabel><FormControl><Input type="number" step="0.01" {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>)} />
                                <FormField control={form.control} name="description" render={({ field }) => (<FormItem><FormLabel>Descripción / Motivo</FormLabel><FormControl><Textarea placeholder="Ej: Préstamo personal para emergencia..." {...field} /></FormControl><FormMessage /></FormItem>)} />
                            </div>
                            <DialogFooter><Button type="submit" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Confirmar Préstamo</Button></DialogFooter>
                        </form>
                    </Form>
                )}
            </DialogContent>
        </Dialog>
    );
};

const ExtensionDialog = ({ credit, customerId, onSuccess }: { credit: CreditRecord, customerId: string, onSuccess: () => void }) => {
    const [open, setOpen] = useState(false);
    const { toast } = useToast();
    const firestore = useFirestore();
    const { userProfile } = useCurrentDashboardUser();
    
    const form = useForm<z.infer<typeof extensionSchema>>({
        resolver: zodResolver(extensionSchema),
        defaultValues: { months: 1, reason: '' }
    });

    const currentExt = credit.extensionsCount || 0;
    const canExtend = currentExt < 3;

    const onSubmit = async (values: z.infer<typeof extensionSchema>) => {
        if (!firestore || !userProfile) return;
        try {
            const batch = writeBatch(firestore);
            const newDueDate = add(new Date(credit.dueDate), { months: values.months }).toISOString();
            const noteText = `PRÓRROGA DE ${values.months} MES(ES). Motivo: ${values.reason}. Autorizado por: ${userProfile.firstName}.`;

            const creditRef = doc(firestore, `customer_profiles/${customerId}/credit_records`, credit.id);
            batch.update(creditRef, {
                dueDate: newDueDate,
                extensionsCount: currentExt + values.months,
                updatedAt: new Date().toISOString(),
                updatedBy: userProfile.id,
                updatedByName: `${userProfile.firstName} ${userProfile.lastName}`,
            });

            const calendarQuery = query(collection(firestore, 'calendar_events'), where('creditRecordId', '==', credit.id));
            const calSnap = await getDocs(calendarQuery);
            calSnap.forEach(d => batch.update(d.ref, { date: newDueDate }));

            const customerRef = doc(firestore, 'customer_profiles', customerId);
            batch.update(customerRef, { notes: arrayUnion({ text: noteText, date: new Date().toISOString(), authorId: userProfile.id, authorName: userProfile.firstName }) });

            await batch.commit();
            toast({ title: 'Prórroga Asignada' });
            setOpen(false);
            onSuccess();
        } catch (e: any) { toast({ variant: 'destructive', title: 'Error', description: e.message }); }
    };

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button size="sm" variant="ghost" className="h-8 text-amber-600" disabled={!canExtend}><CalendarClock className="h-4 w-4 mr-1" /> Prórroga</Button></DialogTrigger>
            <DialogContent>
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)}>
                        <DialogHeader><DialogTitle>Asignar Prórroga</DialogTitle><DialogDescription>Extienda el plazo de cobro para este crédito. Máximo 4 meses en total.</DialogDescription></DialogHeader>
                        <div className="grid gap-4 py-4">
                            <FormField control={form.control} name="months" render={({ field }) => (<FormItem><FormLabel>Meses adicionales</FormLabel><FormControl><Input type="number" {...field} min={1} max={3 - currentExt} /></FormControl><FormMessage /></FormItem>)} />
                            <FormField control={form.control} name="reason" render={({ field }) => (<FormItem><FormLabel>Justificación</FormLabel><FormControl><Textarea {...field} /></FormControl><FormMessage /></FormItem>)} />
                        </div>
                        <DialogFooter><Button type="submit">Aplicar Prórroga</Button></DialogFooter>
                    </form>
                </Form>
            </DialogContent>
        </Dialog>
    );
};

const PayCreditDialog = ({ creditRecord, customerId, onSuccess, activeBranchId }: { creditRecord: CreditRecord, customerId: string, onSuccess: () => void, activeBranchId: string | null }) => {
    const { toast } = useToast();
    const firestore = useFirestore();
    const [isOpen, setIsOpen] = useState(false);
    const [isPartial, setIsPartial] = useState(false);
    const { userProfile: currentUserProfile } = useCurrentDashboardUser();
    const { activeRegisterId } = useBranch();
    
    const partialForm = useForm<z.infer<typeof partialPaymentSchema>>({
        resolver: zodResolver(partialPaymentSchema),
        defaultValues: { amount: creditRecord.remainingAmount ?? creditRecord.amount }
    });

    const handlePayment = async (values?: z.infer<typeof partialPaymentSchema>) => {
      if (!firestore || !currentUserProfile || !activeBranchId || !activeRegisterId) {
          toast({ variant: 'destructive', title: 'Error', description: 'Seleccione caja en Ventas.' });
          return;
      }
      
      const payAmount = values ? values.amount : (creditRecord.remainingAmount ?? creditRecord.amount);
      if (payAmount > (creditRecord.remainingAmount ?? creditRecord.amount) + 0.01) {
          toast({ variant: 'destructive', title: 'Exceso', description: 'No puede pagar más del saldo.' });
          return;
      }

      try {
        const batch = writeBatch(firestore);
        const now = new Date().toISOString();
        const isManualDebt = creditRecord.saleId.startsWith('LOAN-');
        const customerRef = doc(firestore, 'customer_profiles', customerId);
        const customerSnap = await getDoc(customerRef);
        if (!customerSnap.exists()) return;
        const customerData = customerSnap.data() as CustomerProfile;

        const newRemaining = Math.max(0, (creditRecord.remainingAmount ?? creditRecord.amount) - payAmount);
        const fullyPaid = newRemaining <= 0.01;

        const creditDocRef = doc(firestore, `customer_profiles/${customerId}/credit_records`, creditRecord.id);
        batch.update(creditDocRef, { 
            isPaid: fullyPaid, 
            remainingAmount: newRemaining,
            paymentDate: now, 
            updatedBy: currentUserProfile.id, 
            updatedByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`, 
            updatedAt: now 
        });

        const cashFlowRef = doc(collection(firestore, 'cash_flow_records'));
        batch.set(cashFlowRef, { id: cashFlowRef.id, branchId: activeBranchId, cashRegisterId: activeRegisterId, recordDate: now, type: 'Income', description: `Abono a crédito #${creditRecord.id.substring(0,6)}`, amount: payAmount, createdBy: currentUserProfile.id, createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`, status: 'active' });

        if (fullyPaid) {
            const calendarQuery = query(collection(firestore, 'calendar_events'), where('creditRecordId', '==', creditRecord.id));
            const calendarSnap = await getDocs(calendarQuery);
            calendarSnap.forEach((eventDoc) => batch.update(eventDoc.ref, { isCompleted: true }));
        }

        await batch.commit();
        toast({ title: fullyPaid ? "Crédito Liquidado" : "Abono Registrado" });
        
        const receiptDataUrl = await generateCreditPaymentReceipt({ ...creditRecord, amount: payAmount }, customerData);
        viewOrPrintInvoice(receiptDataUrl, true);
        
        onSuccess();
        setIsOpen(false);
      } catch (error: any) {
        toast({ variant: 'destructive', title: "Error", description: error.message });
      }
    }

    return (
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
            <DialogTrigger asChild><Button size="sm" variant="outline" className="gap-1"><Wallet className="h-3 w-3" /> Cobrar</Button></DialogTrigger>
            <DialogContent>
                <DialogHeader><DialogTitle>Registrar Pago / Abono</DialogTitle><DialogDescription>Saldo pendiente: <strong>{formatCurrency(creditRecord.remainingAmount ?? creditRecord.amount)}</strong></DialogDescription></DialogHeader>
                {!isPartial ? (
                    <div className="space-y-4 py-4">
                        <Button className="w-full h-12 text-lg" onClick={() => handlePayment()}>Cobrar Total: {formatCurrency(creditRecord.remainingAmount ?? creditRecord.amount)}</Button>
                        <Button variant="outline" className="w-full h-12" onClick={() => setIsPartial(true)}>Recibir Abono Parcial</Button>
                    </div>
                ) : (
                    <Form {...partialForm}>
                        <form onSubmit={partialForm.handleSubmit(handlePayment)}>
                            <div className="grid gap-4 py-4">
                                <FormField control={partialForm.control} name="amount" render={({ field }) => (<FormItem><FormLabel>Monto a Abonar (L)</FormLabel><FormControl><Input type="number" step="0.01" {...field} autoFocus /></FormControl></FormItem>)} />
                            </div>
                            <DialogFooter><Button variant="ghost" onClick={() => setIsPartial(false)}>Volver</Button><Button type="submit">Confirmar Abono</Button></DialogFooter>
                        </form>
                    </Form>
                )}
            </DialogContent>
        </Dialog>
    )
}

const ClearHistoryDialog = ({ customerId, onSuccess }: { customerId: string, onSuccess: () => void }) => {
    const [confirm, setConfirm] = useState('');
    const [reason, setReason] = useState('');
    const [open, setOpen] = useState(false);
    const firestore = useFirestore();
    const { userProfile } = useCurrentDashboardUser();
    const { toast } = useToast();

    const handleClear = async () => {
        if (!firestore || !userProfile) return;
        try {
            const now = new Date().toISOString();
            const noteText = `REHABILITACIÓN DE HISTORIAL CREDITICIO: ${reason}. Autorizado por Propietario: ${userProfile.firstName}. Las deudas previas se ignoran para calificación.`;
            
            const customerRef = doc(firestore, 'customer_profiles', customerId);
            await updateDoc(customerRef, {
                historyClearedAt: now,
                historyClearedReason: reason,
                historyClearedBy: userProfile.id,
                historyClearedByName: `${userProfile.firstName} ${userProfile.lastName}`,
                notes: arrayUnion({ 
                    text: noteText, 
                    date: now, 
                    authorId: userProfile.id, 
                    authorName: userProfile.firstName 
                })
            });

            toast({ title: 'Historial Rehabilitado', description: 'El cliente ahora califica como Pagador Excelente.' });
            setOpen(false);
            onSuccess();
        } catch (e: any) { 
            toast({ variant: 'destructive', title: 'Error', description: e.message }); 
        }
    };

    return (
        <AlertDialog open={open} onOpenChange={setOpen}>
            <AlertDialogTrigger asChild><Button size="sm" variant="ghost" className="text-amber-600 font-bold"><Eraser className="h-4 w-4 mr-1" /> Rehabilitar Historial</Button></AlertDialogTrigger>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>¿Rehabilitar historial de cumplimiento?</AlertDialogTitle>
                    <AlertDialogDescription>
                        Esta acción marcará un "borrón y cuenta nueva" para la calificación del cliente (Volverá a Categoría A). 
                        <strong> Las deudas actuales NO se borrarán</strong>, pero los atrasos pasados ya no afectarán su reputación.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <div className="space-y-4 py-2">
                    <div className="space-y-2">
                        <Label>Justificación del Indulto</Label>
                        <Textarea value={reason} onChange={e => setReason(e.target.value)} placeholder="Ej: Se llegó a un acuerdo, cliente fiel con problema puntual..." />
                    </div>
                    <div className="space-y-2">
                        <Label>Escriba 'confirmar' para proceder</Label>
                        <Input value={confirm} onChange={e => setConfirm(e.target.value)} />
                    </div>
                </div>
                <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction onClick={handleClear} disabled={confirm.toLowerCase() !== 'confirmar' || !reason} className="bg-amber-600 hover:bg-amber-700">
                        Confirmar Rehabilitación
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
};

const AnnulCreditDialog = ({ creditRecord, customerId, onSuccess }: { creditRecord: CreditRecord, customerId: string, onSuccess: () => void }) => {
    const [open, setOpen] = useState(false);
    const [confirmText, setConfirmText] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const { toast } = useToast();
    const firestore = useFirestore();
    const { userProfile: currentUserProfile } = useCurrentDashboardUser();
    const { activeBranchId, activeRegisterId } = useBranch();

    const handleAnnul = async () => {
        if (!firestore || !currentUserProfile || !activeBranchId) return;
        if (!activeRegisterId) {
            toast({ variant: 'destructive', title: 'Caja no seleccionada', description: 'Debe elegir una terminal física para devolver el dinero.' });
            return;
        }
        setIsSubmitting(true);

        try {
            const batch = writeBatch(firestore);
            const now = new Date().toISOString();

            // 1. Delete the CreditRecord
            const creditRef = doc(firestore, `customer_profiles/${customerId}/credit_records`, creditRecord.id);
            batch.delete(creditRef);

            // 2. Create a neutralizing CashFlowRecord (Income) to return the money to cash register
            const cashFlowRef = doc(collection(firestore, 'cash_flow_records'));
            const neutralizingCashFlow: Omit<CashFlowRecord, 'id'> = {
                branchId: activeBranchId,
                cashRegisterId: activeRegisterId,
                recordDate: now,
                type: 'Income',
                description: `Anulación de préstamo manual: ${creditRecord.description || 'Sin descripción'}`,
                amount: creditRecord.amount,
                createdBy: currentUserProfile.id,
                createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
                status: 'active'
            };
            batch.set(cashFlowRef, { ...neutralizingCashFlow, id: cashFlowRef.id });

            // 3. Delete the related CalendarEvent
            const calendarQuery = query(collection(firestore, 'calendar_events'), where('creditRecordId', '==', creditRecord.id));
            const calendarSnap = await getDocs(calendarQuery);
            calendarSnap.forEach((eventDoc) => batch.delete(eventDoc.ref));

            await batch.commit();

            toast({ title: "Préstamo Anulado", description: "Se ha eliminado la deuda y devuelto el monto a la caja." });
            setOpen(false);
            onSuccess();
        } catch (error: any) {
            toast({ variant: 'destructive', title: "Error", description: error.message });
        } finally {
            setIsSubmitting(false);
            setConfirmText('');
        }
    };

    return (
        <AlertDialog open={open} onOpenChange={setOpen}>
            <AlertDialogTrigger asChild>
                <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive hover:bg-destructive/10 h-8 ml-2">
                    <XCircle className="h-4 w-4 mr-1" /> Anular
                </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
                {!activeRegisterId ? (
                    <>
                        <AlertDialogHeader>
                            <AlertDialogTitle>Caja no seleccionada</AlertDialogTitle>
                            <AlertDialogDescription>Debe elegir una terminal física para continuar.</AlertDialogDescription>
                        </AlertDialogHeader>
                        <div className="py-4 text-center space-y-4">
                            <Monitor className="h-10 w-10 mx-auto text-amber-500 opacity-50" />
                            <p className="text-xs text-muted-foreground">Para anular y devolver efectivo, debe seleccionar una terminal física activa en Ventas.</p>
                            <AlertDialogCancel className="w-full">Entendido</AlertDialogCancel>
                        </div>
                    </>
                ) : (
                    <>
                        <AlertDialogHeader>
                            <AlertDialogTitle>¿Anular este préstamo manual?</AlertDialogTitle>
                            <AlertDialogDescription>
                                Esta acción eliminará la deuda de este cliente permanentemente y registrará un **ingreso** en su caja para devolver los L {creditRecord.amount.toFixed(2)} que salieron originalmente.
                                <br /><br />
                                Para confirmar, escriba <strong>anular</strong> a continuación:
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <div className="py-4">
                            <Input 
                                value={confirmText} 
                                onChange={(e) => setConfirmText(e.target.value)} 
                                placeholder="Escriba anular para confirmar"
                                autoFocus
                            />
                        </div>
                        <AlertDialogFooter>
                            <AlertDialogCancel onClick={() => setConfirmText('')}>Cancelar</AlertDialogCancel>
                            <AlertDialogAction 
                                onClick={handleAnnul} 
                                disabled={confirmText !== 'anular' || isSubmitting}
                                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            >
                                {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                Confirmar Anulación
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </>
                )}
            </AlertDialogContent>
        </AlertDialog>
    );
};

const DismissEmployeeDialog = ({ employee, customer, onSuccess }: { employee: UserProfile, customer: CustomerProfile, onSuccess: () => void }) => {
    const [open, setOpen] = useState(false);
    const [confirmText, setConfirmText] = useState('');
    const [dismissalReason, setDismissalReason] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const { toast } = useToast();
    const firestore = useFirestore();
    const { userProfile: currentUserProfile } = useCurrentDashboardUser();
    const [isMounted, setIsMounted] = useState(false);

    useEffect(() => {
        setIsMounted(true);
    }, []);

    const handleDismiss = async () => {
        if (!firestore || !currentUserProfile) return;
        setIsSubmitting(true);
        try {
            const batch = writeBatch(firestore);
            const now = new Date().toISOString();
            const authorName = `${currentUserProfile.firstName} ${currentUserProfile.lastName}`;

            // 1. Mark employee as dismissed and revoke role
            const employeeRef = doc(firestore, 'users', employee.id);
            batch.update(employeeRef, { 
                isDeleted: true, 
                dismissedAt: now,
                updatedAt: now,
                updatedBy: currentUserProfile.id,
                updatedByName: authorName
            });

            // 2. Delete access roles
            const roles = ['owner', 'manager', 'seller'];
            roles.forEach(role => {
                const roleRef = doc(firestore, `roles_${role}`, employee.id);
                batch.delete(roleRef);
            });

            // 3. Add global synchronized note
            const finalNoteText = `RELACIÓN LABORAL TERMINADA EL ${new Date(now).toLocaleDateString('es-HN')}. ${dismissalReason ? `MOTIVO: ${dismissalReason}. ` : ''}Registrado por ${authorName}.`;
            const dismissalNote: ProfileNote = {
                text: finalNoteText,
                date: now,
                authorId: currentUserProfile.id,
                authorName: authorName,
            };

            // Sync notes across all linked profiles
            const customersQuery = query(collection(firestore, 'customer_profiles'), where('identityNumber', '==', employee.identityNumber));
            const customersSnap = await getDocs(customersQuery);
            customersSnap.forEach(d => batch.update(d.ref, { notes: arrayUnion(dismissalNote) }));

            const usersQuery = query(collection(firestore, 'users'), where('identityNumber', '==', employee.identityNumber));
            const usersSnap = await getDocs(usersQuery);
            usersSnap.forEach(d => batch.update(d.ref, { notes: arrayUnion(dismissalNote) }));

            await batch.commit();

            toast({ title: "Empleado Despedido", description: "Se han revocado sus accesos y guardado la fecha en el historial." });
            setOpen(false);
            onSuccess();
        } catch (error: any) {
            toast({ variant: 'destructive', title: "Error", description: error.message });
        } finally {
            setIsSubmitting(false);
            setConfirmText('');
            setDismissalReason('');
        }
    };

    return (
        <AlertDialog open={open} onOpenChange={(val) => { setOpen(val); if(!val) { setConfirmText(''); setDismissalReason(''); } }}>
            <AlertDialogTrigger asChild>
                <Button size="sm" variant="destructive" className="gap-2">
                    <UserX className="h-4 w-4" /> Dar de Baja como Empleado
                </Button>
            </AlertDialogTrigger>
            <AlertDialogContent className="max-w-md">
                <AlertDialogHeader>
                    <AlertDialogTitle className="flex items-center gap-2">
                        <AlertTriangle className="h-5 w-5 text-destructive" />
                        ¿Confirmar despido de {employee.firstName}?
                    </AlertDialogTitle>
                    <AlertDialogDescription asChild>
                        <div className="text-sm text-muted-foreground">
                            Esta acción es de seguridad y tendrá las siguientes consecuencias:
                            <ul className="list-disc pl-5 mt-2 space-y-1 text-xs">
                                <li>Se revocarán todos sus accesos al sistema inmediatamente.</li>
                                <li>Se guardará la fecha de hoy ({isMounted ? new Date().toLocaleDateString('es-HN') : '...'}) como fecha de despido.</li>
                                <li>Se añadirá una nota permanente en su perfil de cliente y empleado vinculados.</li>
                            </ul>
                        </div>
                    </AlertDialogDescription>
                </AlertDialogHeader>
                
                <div className="py-4 space-y-4">
                    <div className="space-y-2">
                        <Label className="text-xs font-bold uppercase tracking-wider">Motivo de la baja (Opcional)</Label>
                        <Textarea 
                            placeholder="Escriba aquí el motivo o detalles de la baja..." 
                            value={dismissalReason}
                            onChange={(e) => setDismissalReason(e.target.value)}
                            className="text-xs h-20"
                        />
                    </div>
                    
                    <div className="space-y-2">
                        <Label className="text-xs font-bold uppercase tracking-wider">Palabra de Confirmación</Label>
                        <Input 
                            value={confirmText} 
                            onChange={(e) => setConfirmText(e.target.value)} 
                            placeholder="Escriba 'despedir' para confirmar"
                            className="h-9"
                        />
                        <p className="text-[10px] text-muted-foreground italic">Escriba exactamente la palabra <strong>despedir</strong> para habilitar el botón.</p>
                    </div>
                </div>

                <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction 
                        onClick={handleDismiss} 
                        disabled={confirmText.toLowerCase() !== 'despedir' || isSubmitting}
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    >
                        {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Confirmar Baja Laboral
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
};

const formatCurrency = (value?: number) => `L ${(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function CustomerProfilePage() {
  const params = useParams();
  const customerId = params.id as string;
  const firestore = useFirestore();
  const { toast } = useToast();
  const { branches, activeBranchId } = useBranch();
  const { isOwner, isManager } = useCurrentDashboardUser();
  const [isPrintingReport, setIsPrintingStatusReport] = useState(false);
  const [isReprinting, setIsReprinting] = useState<string | null>(null);

  const isPrivileged = isOwner || isManager;

  const customerDocRef = useMemoFirebase(() => (firestore && customerId ? doc(firestore, 'customer_profiles', customerId) : null), [firestore, customerId]);
  const { data: customer, isLoading: isLoadingCustomer, refetch: refetchCustomer } = useDoc<CustomerProfile>(customerDocRef);
  
  const creditsQuery = useMemoFirebase(() => (firestore && customerId ? collection(firestore, `customer_profiles/${customer?.id}/credit_records`) : null), [firestore, customer?.id]);
  const { data: creditRecords, isLoading: isLoadingCredits, refetch: refetchCredits } = useCollection<CreditRecord>(creditsQuery);

  const salesQuery = useMemoFirebase(() => (firestore && customerId ? query(collection(firestore, 'sale_records'), where('customerProfileId', '==', customerId)) : null), [firestore, customerId]);
  const { data: saleRecords, isLoading: isLoadingSales } = useCollection<SaleRecord>(salesQuery);

  const companyDebtsQuery = useMemoFirebase(() => (firestore && customerId ? query(collection(firestore, 'company_debts'), where('entityId', '==', customerId)) : null), [firestore, customerId]);
  const { data: companyDebts, isLoading: isLoadingDebts } = useCollection<CompanyDebt>(companyDebtsQuery);

  // Cross-sync: check if this customer is also an employee
  // CRITICAL FIX: Restricted this query to privileged users only to avoid Firestore Security Rules errors for Sellers.
  const employeeMatchQuery = useMemoFirebase(() => (firestore && customer?.identityNumber && isPrivileged ? query(collection(firestore, 'users'), where('identityNumber', '==', customer.identityNumber)) : null), [firestore, customer?.identityNumber, isPrivileged]);
  const { data: matchedEmployees, isLoading: isLoadingEmployeeMatch } = useCollection<UserProfile>(employeeMatchQuery);
  const employeeProfile = matchedEmployees?.[0];

  const { creditRating, moraInfo, unpaidCredits, paidCredits } = useMemo(() => {
    if (!creditRecords || !customer) return { 
        creditRating: { level: 'E - SIN HISTORIAL', color: 'bg-gray-100 text-gray-700' },
        moraInfo: null,
        unpaidCredits: [],
        paidCredits: []
    };
    
    const now = new Date();
    const todayStart = startOfDay(now);
    const clearDate = customer.historyClearedAt ? parseISO(customer.historyClearedAt) : new Date(0);
    
    let isDelinquent = false;
    let maxMoraDays = 0;
    let latePaidCount = 0;
    
    const unpaid = creditRecords.filter(credit => {
        if (!credit.isPaid) {
          const dueDate = startOfDay(parseISO(credit.dueDate));
          if (dueDate <= todayStart) {
              isDelinquent = true;
              const delay = differenceInDays(now, dueDate);
              if (delay > maxMoraDays) maxMoraDays = delay;
          }
          return true;
        }
        return false;
      });

    const paid = creditRecords.filter(c => c.isPaid).sort((a,b) => new Date(b.paymentDate!).getTime() - new Date(a.date).getTime());

    // Filter credits for rating (only those after rehabilitation)
    const ratingCredits = creditRecords.filter(c => parseISO(c.creditDate) > clearDate);
    const ratingPaid = ratingCredits.filter(c => c.isPaid);
    const ratingUnpaid = ratingCredits.filter(c => !c.isPaid);

    let isRatingDelinquent = ratingUnpaid.some(c => startOfDay(parseISO(c.dueDate)) <= todayStart);

    ratingPaid.forEach(c => {
        if (c.paymentDate && isAfter(startOfDay(parseISO(c.paymentDate)), startOfDay(parseISO(c.dueDate)))) {
            latePaidCount++;
        }
    });

    const totalPaid = ratingPaid.length;
    const lateRatio = totalPaid > 0 ? latePaidCount / totalPaid : 0;

    let rating = { level: 'E - SIN HISTORIAL', color: 'bg-gray-100 text-gray-700 border-gray-200' };
    
    if (ratingCredits.length > 0) {
        if (isRatingDelinquent) {
            rating = { level: 'D - MOROSO ACTIVO', color: 'bg-red-100 text-red-700 border-red-300' };
        } else if (lateRatio > 0.6) {
            rating = { level: 'C - PAGADOR RIESGOSO', color: 'bg-orange-100 text-orange-700 border-orange-200' };
        } else if (latePaidCount > 0) {
            rating = { level: 'B - PAGADOR REGULAR', color: 'bg-amber-100 text-amber-700 border-amber-200' };
        } else if (totalPaid > 0) {
            rating = { level: 'A - EXCELENTE PAGADOR', color: 'bg-green-100 text-green-700 border-green-200' };
        }
    } else if (customer.historyClearedAt) {
        // If history was cleared and no new credits, they are A by definition of rehabilitación
        rating = { level: 'A - EXCELENTE PAGADOR', color: 'bg-green-100 text-green-700 border-green-200' };
    }

    return { 
        creditRating: rating, 
        moraInfo: isDelinquent ? { days: maxMoraDays } : null,
        unpaidCredits: unpaid,
        paidCredits: paid
    };
  }, [creditRecords, customer]);

  const customerWithEffectivePoints = useMemo(() => {
    if (!customer) return null;
    const oneYearInMillis = 365 * 24 * 60 * 60 * 1000;
    const lastPurchaseDate = customer.lastPurchaseDate ? new Date(customer.lastPurchaseDate).getTime() : 0;
    const now = new Date().getTime();
    const isExpired = lastPurchaseDate > 0 && (now - lastPurchaseDate > oneYearInMillis);
    return { ...customer, effectivePoints: isExpired ? 0 : customer.accumulatedPoints };
  }, [customer]);

  const branchMap = useMemo(() => new Map(branches.map(b => [b.id, b.name])), [branches]);
  const transactions = useMemo(() => {
    if (!saleRecords) return [];
    return saleRecords.map(sale => ({
            id: sale.id,
            date: new Date(sale.saleDate),
            description: sale.items.map(item => `${item.quantity}x ${item.productName}`).join(', '),
            type: sale.paymentDetails?.method || 'N/A',
            amount: sale.total,
            branchName: branchMap.get(sale.branchId) || 'N/A',
        })).sort((a, b) => b.date.getTime() - a.date.getTime());
  }, [saleRecords, branchMap]);
  
  const formatDate = (date?: Date | string) => {
    if (!date) return 'No especificada';
    const d = typeof date === 'string' ? new Date(date) : date;
    if (isNaN(d.getTime())) return 'Fecha inválida';
    return d.toLocaleDateString('es-HN', { year: 'numeric', month: 'long', day: 'numeric' });
  }

  const handlePrintStatusReport = () => {
      if (!customer || !creditRecords || !saleRecords) return;
      setIsPrintingStatusReport(true);
      try {
          const reportDataUrl = generateCustomerStatusReport(customer, creditRecords, saleRecords);
          viewOrPrintStatusReport(reportDataUrl);
      } catch (error) { console.error(error); } finally { setIsPrintingStatusReport(false); }
  };

  const handleReprintReceipt = async (credit: CreditRecord) => {
      if (!customer || !firestore) return;
      setIsReprinting(credit.id);
      try {
          const isManualDebt = credit.saleId.startsWith('LOAN-');
          if (isManualDebt) {
              const receiptDataUrl = await generateCreditPaymentReceipt(credit, customer);
              viewOrPrintInvoice(receiptDataUrl, false);
          } else {
              const saleRef = doc(firestore, 'sale_records', credit.saleId);
              const saleSnap = await getDoc(saleRef);
              if (saleSnap.exists()) {
                  const saleData = saleSnap.data() as SaleRecord;
                  const invoiceDataUrl = await generateInvoiceDataUrl(saleData, customer, 'PAGADO');
                  viewOrPrintInvoice(invoiceDataUrl, false);
              } else {
                  toast({ variant: 'destructive', title: 'Error', description: 'No se encontró la factura original.' });
              }
          }
      } catch (error) {
          console.error(error);
          toast({ variant: 'destructive', title: 'Error al generar recibo' });
      } finally {
          setIsReprinting(null);
      }
  };

  const handleSuccess = () => { refetchCustomer(); refetchCredits(); };

  const totalWeOwe = companyDebts?.filter(d => d.status === 'active').reduce((acc, d) => acc + d.remainingBalance, 0) || 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Button asChild variant="outline" size="sm"><Link href="/dashboard/customers"><ArrowLeft className="mr-2 h-4 w-4" />Volver a Clientes</Link></Button>
        <div className="flex gap-2">
            {customer && (
                <Button onClick={handlePrintStatusReport} variant="outline" size="sm" className="gap-2" disabled={isPrintingReport}>
                    {isPrintingReport ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />} Imprimir Estado (Ticket)
                </Button>
            )}
            {(isOwner || isManager) && employeeProfile && !employeeProfile.isDeleted && customer && (
                <DismissEmployeeDialog employee={employeeProfile} customer={customer} onSuccess={() => { refetchCustomer(); }} />
            )}
            {isOwner && customer && (
                <ClearHistoryDialog customerId={customer.id} onSuccess={handleSuccess} />
            )}
        </div>
      </div>

      <Card>
        <CardHeader className="border-b">
          {isLoadingCustomer ? (
            <div className='flex items-center gap-4'><Skeleton className="h-20 w-20 rounded-full" /><div className='space-y-2'><Skeleton className="h-8 w-48" /><Skeleton className="h-5 w-64" /></div></div>
          ) : customer ? (
            <div className='flex flex-col sm:flex-row items-start sm:items-center gap-4'>
              <Avatar className="h-20 w-20"><AvatarFallback className="text-3xl">{customer.fullName.charAt(0)}</AvatarFallback></Avatar>
              <div className='space-y-1 flex-1'>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-3xl font-headline">{customer.fullName}</CardTitle>
                  <Badge variant="outline" className={`gap-1 border-2 px-3 py-1 font-bold ${creditRating.color}`}><ShieldAlert className='h-3 w-3'/> {creditRating.level}</Badge>
                  <Badge variant="secondary" className="gap-1 bg-primary/10 text-primary border-primary/20 border py-1"><ShoppingBag className="h-3 w-3" /> Gasto Total: {formatCurrency(customer.totalSpent)}</Badge>
                  {customer.historyClearedAt && (
                      <Badge variant="outline" className="gap-1 bg-amber-50 text-amber-700 border-amber-200 font-bold">
                          <Star className="h-3 w-3 fill-amber-500" /> HISTORIAL REHABILITADO
                      </Badge>
                  )}
                  {employeeProfile && !employeeProfile.isDeleted && <Badge variant="secondary" className="gap-1 bg-sidebar-background text-sidebar-foreground border-sidebar-border"><Briefcase className="h-3 w-3" /> Empleado de la Empresa</Badge>}
                  {employeeProfile?.isDeleted && employeeProfile.dismissedAt && <Badge variant="destructive" className="gap-1"><UserX className="h-3 w-3" /> EX-EMPLEADO (Baja: {new Date(employeeProfile.dismissedAt).toLocaleDateString()})</Badge>}
                </div>
                <CardDescription>ID: {customer.identityNumber} &bull; Miembro desde {formatDate(customer.createdAt)}</CardDescription>
              </div>
            </div>
          ) : <CardTitle>Cliente no encontrado</CardTitle>}
        </CardHeader>
        <CardContent className="pt-6">
            {moraInfo && (
                <Alert variant="destructive" className="mb-6 border-2 animate-pulse">
                    <AlertTriangle className="h-5 w-5" />
                    <AlertTitle className="font-bold">ADVERTENCIA DE MORA ACTIVA</AlertTitle>
                    <AlertDescription className="font-medium">
                        Este cliente tiene actualmente deudas vencidas con un retraso máximo de **{moraInfo.days} días**. Favor solicitar el pago inmediato antes de otorgar nuevos servicios.
                    </AlertDescription>
                </Alert>
            )}

            <div className="grid gap-6 md:grid-cols-3">
                {isLoadingCustomer ? (<> <div className='md:col-span-1 space-y-4'><Skeleton className='h-32 w-full'/><Skeleton className='h-32 w-full'/></div> <div className='md:col-span-2 space-y-4'><Skeleton className='h-72 w-full'/></div> </>
                ) : customerWithEffectivePoints ? (
                    <>
                    <div className="space-y-4 md:col-span-1">
                    <Card>
                            <CardHeader><CardTitle className='text-lg'>Información de Contacto</CardTitle></CardHeader>
                            <CardContent className="space-y-4 text-sm">
                                <div className="flex items-center"><Mail className="mr-3 h-5 w-5 text-muted-foreground" /><span>{customerWithEffectivePoints.email || 'No especificado'}</span></div>
                                <div className="flex items-center"><Phone className="mr-3 h-5 w-5 text-muted-foreground" /><span>{customerWithEffectivePoints.phoneNumber || 'No especificado'}</span></div>
                                <div className="flex items-center"><Home className="mr-3 h-5 w-5 text-muted-foreground" /><span>{customerWithEffectivePoints.residence || 'No especificada'}</span></div>
                                <div className="flex items-center"><Cake className="mr-3 h-5 w-5 text-muted-foreground" /><span>{formatDate(customerWithEffectivePoints.birthDate)}</span></div>
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader><CardTitle className='text-lg'>Puntos y Fidelidad</CardTitle></CardHeader>
                            <CardContent className='space-y-4 text-sm'>
                            <div className='flex items-center'><Gem className='mr-3 h-5 w-5 text-indigo-600'/><span>Puntos Disponibles: <span className='font-bold text-indigo-700'>{formatCurrency(customerWithEffectivePoints.effectivePoints)}</span></span></div>
                            <div className='flex items-center'><Clock className='mr-3 h-5 w-5 text-muted-foreground'/><span>Última Compra: {formatDate(customerWithEffectivePoints.lastPurchaseDate)}</span></div>
                            </CardContent>
                        </Card>
                        {totalWeOwe > 0 && (
                            <Card className="border-red-200 bg-red-50">
                                <CardHeader className="pb-2"><CardTitle className="text-sm font-bold text-red-800 flex items-center gap-2"><Wallet className="h-4 w-4" /> CUENTAS POR PAGAR</CardTitle></CardHeader>
                                <CardContent>
                                    <p className="text-xs text-red-700">Nosotros le debemos a este cliente:</p>
                                    <p className="text-2xl font-bold text-red-600">{formatCurrency(totalWeOwe)}</p>
                                    <p className="text-[10px] text-red-500 italic mt-1">* Gestionar pagos en Finanzas &gt; Deudas</p>
                                </CardContent>
                            </Card>
                        )}
                        <CustomerNotes 
                        customerId={customerId} 
                        identityNumber={customer.identityNumber}
                        notes={customer?.notes || []} 
                        onNoteAdded={refetchCustomer}
                        />
                    </div>
                    <div className="space-y-6 md:col-span-2">
                        <Card>
                            <CardHeader className='flex flex-row items-center justify-between space-y-0'>
                                <div><CardTitle className='text-lg'>Gestión de Créditos</CardTitle><CardDescription>Deudas actuales del cliente con nosotros.</CardDescription></div>
                                <AddManualDebtDialog customerId={customerId} customerName={customer.fullName} onSuccess={handleSuccess} />
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader><TableRow><TableHead>Descripción</TableHead><TableHead>Vencimiento</TableHead><TableHead>Monto Pendiente</TableHead><TableHead></TableHead></TableRow></TableHeader>
                                    <TableBody>
                                        {unpaidCredits.length > 0 ? (
                                            unpaidCredits.map(credit => {
                                                const isOverdue = startOfDay(parseISO(credit.dueDate)) <= startOfDay(new Date());
                                                const balance = credit.remainingAmount ?? credit.amount;
                                                return (
                                                <TableRow key={credit.id} className={isOverdue ? 'bg-destructive/10' : ''}>
                                                    <TableCell>
                                                        <div className="flex items-center gap-2">
                                                            <div className="font-mono text-xs font-bold">{credit.saleId.substring(0,8)}</div>
                                                            {isOverdue && <Badge variant="destructive" className="h-5 text-[8px] px-1 uppercase">Mora: {differenceInDays(new Date(), parseISO(credit.dueDate))} días</Badge>}
                                                        </div>
                                                        <div className="text-xs text-muted-foreground max-w-[200px] truncate">{credit.description || 'Venta a crédito'}</div>
                                                    </TableCell>
                                                    <TableCell className={isOverdue ? 'text-destructive font-bold' : ''}>{formatDate(credit.dueDate)}</TableCell>
                                                    <TableCell className='font-bold'>{formatCurrency(balance)}</TableCell>
                                                    <TableCell className='text-right'>
                                                        <div className="flex items-center justify-end gap-1">
                                                            <PayCreditDialog creditRecord={credit} customerId={customerId} onSuccess={handleSuccess} activeBranchId={activeBranchId} />
                                                            <ExtensionDialog credit={credit} customerId={customerId} onSuccess={handleSuccess} />
                                                            {credit.saleId.startsWith('LOAN-') && (
                                                                <AnnulCreditDialog creditRecord={credit} customerId={customerId} onSuccess={handleSuccess} />
                                                            )}
                                                        </div>
                                                    </TableCell>
                                                </TableRow>
                                            )})
                                        ) : <TableRow><TableCell colSpan={4} className="text-center py-4 text-muted-foreground">Sin deudas pendientes.</TableCell></TableRow>}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader>
                                <CardTitle className='text-lg'>Créditos Liquidados (Recibos)</CardTitle>
                                <CardDescription>Historial de deudas ya pagadas. Puede re-imprimir recibos aquí.</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader><TableRow><TableHead>ID/Ref</TableHead><TableHead>Pagado el</TableHead><TableHead className="text-right">Monto Original</TableHead><TableHead></TableHead></TableRow></TableHeader>
                                    <TableBody>
                                        {paidCredits.length > 0 ? (
                                            paidCredits.map(credit => (
                                                <TableRow key={credit.id}>
                                                    <TableCell><div className="text-xs font-bold">{credit.saleId.substring(0,8)}</div></TableCell>
                                                    <TableCell className="text-xs">{formatDate(credit.paymentDate)}</TableCell>
                                                    <TableCell className='font-bold text-right text-xs text-green-600'>{formatCurrency(credit.amount)}</TableCell>
                                                    <TableCell className='text-right'>
                                                        <Button 
                                                            size="sm" 
                                                            variant="ghost" 
                                                            onClick={() => handleReprintReceipt(credit)}
                                                            disabled={!!isReprinting}
                                                            className="h-8 gap-1 text-[10px] uppercase font-bold"
                                                        >
                                                            {isReprinting === credit.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Printer className="h-3.5 w-3.5" />} Recibo
                                                        </Button>
                                                    </TableCell>
                                                </TableRow>
                                            ))
                                        ) : <TableRow><TableCell colSpan={4} className="text-center py-4 text-muted-foreground italic text-xs">No hay historial de créditos pagados.</TableCell></TableRow>}
                                    </TableBody>
                                </Table>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader><CardTitle className='text-lg'>Historial de Compras</CardTitle></CardHeader>
                            <CardContent>
                                <Table>
                                    <TableHeader><TableRow><TableHead>Fecha</TableHead>
                                    <TableHead>Sucursal</TableHead>
                                    <TableHead>Artículos</TableHead>
                                    <TableHead>Pago</TableHead>
                                    <TableHead className="text-right">Monto</TableHead></TableRow></TableHeader>
                                    <TableBody>
                                        {isLoadingSales && <TableRow><TableCell colSpan={5}><Skeleton className='h-8 w-full' /></TableCell></TableRow>}
                                        {!isLoadingSales && transactions.map(tx => (<TableRow key={tx.id}><TableCell className='text-xs'>{formatDate(tx.date)}</TableCell><TableCell>{tx.branchName}</TableCell><TableCell className="text-xs text-muted-foreground max-w-[200px] truncate" title={tx.description}>{tx.description}</TableCell><TableCell><Badge variant="outline" className='text-[10px]'>{tx.type}</Badge></TableCell><TableCell className="text-right font-medium">{formatCurrency(tx.amount)}</TableCell></TableRow>))}
                                    </TableBody>
                                </Table>
                                {!isLoadingSales && transactions.length === 0 && <p className="text-center p-8 text-muted-foreground">No hay historial de compras.</p>}
                            </CardContent>
                        </Card>
                    </div>
                    </>
                ) : <p className="text-center md:col-span-3">Error al cargar cliente.</p>}
            </div>
        </CardContent>
      </Card>
    </div>
  );
}
