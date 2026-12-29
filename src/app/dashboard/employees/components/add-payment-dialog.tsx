'use client';

import { useState, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Form } from '@/components/ui/form';
import { Wallet, Loader2, Monitor } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { collection, doc, writeBatch } from 'firebase/firestore';
import type { PaymentRecord, CashFlowRecord, UserProfile } from '@/lib/types';
import { useCurrentDashboardUser, useBranch } from '../../layout';
import { generatePaymentReceiptDataUrl, viewOrPrintPaymentReceipt } from '@/lib/payment-receipt-generator';
import Link from 'next/link';

const formSchema = z.object({});

interface AddPaymentDialogProps {
  employee: UserProfile;
  advances: CashFlowRecord[];
  onSuccess: () => void;
}

export function AddPaymentDialog({ employee, advances, onSuccess }: AddPaymentDialogProps) {
  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();
  const firestore = useFirestore();
  const { userProfile: currentUserProfile } = useCurrentDashboardUser();
  const { activeBranchId, activeRegisterId } = useBranch();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
  });

  const salary = useMemo(() => employee.salary || 0, [employee]);
  const totalAdvances = useMemo(() => advances.reduce((acc, adv) => acc + adv.amount, 0), [advances]);
  const finalAmount = useMemo(() => salary - totalAdvances, [salary, totalAdvances]);
  
  const formatCurrency = (value: number) => `L ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  async function onSubmit() {
    if (!firestore || !currentUserProfile || !activeBranchId || finalAmount < 0) {
        toast({ variant: 'destructive', title: 'Error', description: 'No se puede procesar un pago negativo.' });
        return;
    }

    if (finalAmount > 0 && !activeRegisterId) {
        toast({ 
            variant: 'destructive', 
            title: 'Caja no seleccionada', 
            description: 'Debe elegir una terminal física en Ventas para liquidar el salario en efectivo.' 
        });
        return;
    }
    
    setIsSubmitting(true);

    try {
      const batch = writeBatch(firestore);
      const now = new Date();
      const paymentDateISO = now.toISOString();

      const paymentRecordRef = doc(collection(firestore, `users/${employee.id}/payment_records`));
      
      const advancesForRecord = advances.map(adv => ({
        date: adv.recordDate,
        amount: adv.amount,
        reason: adv.description.replace('Adelanto de salario: ', ''),
      }));

      const newPayment: Omit<PaymentRecord, 'id'> = {
        branchId: activeBranchId,
        userProfileId: employee.id,
        paymentDate: paymentDateISO,
        baseSalary: salary,
        advancesDeducted: totalAdvances,
        advances: advancesForRecord,
        amount: finalAmount,
        createdBy: currentUserProfile.id,
        createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
      };

      if (finalAmount > 0 && activeRegisterId) {
        const cashFlowRef = doc(collection(firestore, 'cash_flow_records'));
        const newCashFlow: Omit<CashFlowRecord, 'id'> = {
            branchId: activeBranchId,
            cashRegisterId: activeRegisterId,
            recordDate: paymentDateISO,
            type: 'Expense',
            description: `Pago de salario a ${employee.firstName} ${employee.lastName}`,
            amount: finalAmount,
            createdBy: currentUserProfile.id,
            createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
            status: 'active'
        };
        batch.set(cashFlowRef, { ...newCashFlow, id: cashFlowRef.id });
      }

      advances.forEach(adv => {
        const advanceRef = doc(firestore, 'cash_flow_records', adv.id);
        batch.update(advanceRef, { processedInPaymentId: paymentRecordRef.id });
      });

      batch.set(paymentRecordRef, { ...newPayment, id: paymentRecordRef.id });
      
      await batch.commit();

      toast({
        title: 'Pago Registrado',
        description: `Se registró un pago de ${formatCurrency(finalAmount)} para ${employee.firstName}.`,
      });
      
      // Generación sincronizada del recibo
      const receiptUrl = await generatePaymentReceiptDataUrl({ ...newPayment, id: paymentRecordRef.id } as PaymentRecord, employee);
      viewOrPrintPaymentReceipt(receiptUrl, true);
      
      setOpen(false);
      onSuccess();
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error al registrar el pago',
        description: error.message || 'No se pudo guardar el registro.',
      });
      console.error(error);
    } finally {
        setIsSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button disabled={!employee.salary || employee.salary <= 0}><Wallet className="mr-2 h-4 w-4" /> Pagar Salario</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px]">
        {finalAmount > 0 && !activeRegisterId ? (
            <>
                <DialogHeader>
                    <DialogTitle>Caja no seleccionada</DialogTitle>
                    <DialogDescription>Debe elegir una terminal física para continuar.</DialogDescription>
                </DialogHeader>
                <div className="py-6 text-center space-y-4">
                    <Monitor className="h-12 w-12 mx-auto text-amber-500 opacity-50" />
                    <p className="text-sm text-muted-foreground">Para liquidar pagos de salario en efectivo, primero debe seleccionar una terminal de trabajo en la sección de Ventas.</p>
                    <Button asChild variant="outline" className="w-full"><Link href="/dashboard/sales">Ir a Ventas</Link></Button>
                </div>
            </>
        ) : (
            <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)}>
                    <DialogHeader>
                    <DialogTitle>Liquidar y Pagar Salario</DialogTitle>
                    <DialogDescription>
                        Se deducirán los adelantos pendientes del salario de {employee.firstName} y se generará un recibo.
                    </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                        <div className="flex justify-between items-center text-sm">
                            <span className="text-muted-foreground">Salario Base Mensual</span>
                            <span>{formatCurrency(salary)}</span>
                        </div>
                        <div className="flex justify-between items-center text-sm">
                            <span className="text-muted-foreground">Total Adelantos Pendientes</span>
                            <span className="text-red-500">- {formatCurrency(totalAdvances)}</span>
                        </div>
                        <div className="flex justify-between items-center text-lg font-bold border-t pt-2">
                            <span>Total a Pagar Hoy</span>
                            <span className="text-primary">{formatCurrency(finalAmount)}</span>
                        </div>
                    </div>
                    <DialogFooter>
                    <Button type="submit" disabled={isSubmitting || finalAmount < 0}>
                        {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        {finalAmount < 0 ? 'Pago no puede ser negativo' : 'Confirmar y Pagar'}
                    </Button>
                    </DialogFooter>
                </form>
            </Form>
        )}
      </DialogContent>
    </Dialog>
  );
}
