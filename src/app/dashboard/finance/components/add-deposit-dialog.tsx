
'use client';

import { useState } from 'react';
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
import { Landmark, Monitor } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { collection, writeBatch, doc } from 'firebase/firestore';
import type { CashFlowRecord } from '@/lib/types';
import { useCurrentDashboardUser, useBranch } from '../../layout';
import Link from 'next/link';

const formSchema = z.object({
  amount: z.coerce.number().positive('El monto debe ser un número positivo.'),
  notes: z.string().optional(),
});

interface AddDepositDialogProps {
    onSuccess?: () => void;
}

export function AddDepositDialog({ onSuccess }: AddDepositDialogProps) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const firestore = useFirestore();
  const { userProfile: currentUserProfile } = useCurrentDashboardUser();
  const { activeBranchId, activeRegisterId, branches } = useBranch();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      amount: undefined,
      notes: '',
    },
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!firestore || !currentUserProfile || !activeBranchId) return;
    
    if (!activeRegisterId) {
        toast({ variant: 'destructive', title: 'Caja no seleccionada', description: 'Debe elegir una terminal física en Ventas para retirar el dinero del depósito.' });
        return;
    }

    try {
      const batch = writeBatch(firestore);
      const now = new Date().toISOString();
      const branchName = branches.find(b => b.id === activeBranchId)?.name || 'Sucursal Desconocida';

      // 1. Expense from cash register
      const cashFlowExpenseRef = doc(collection(firestore, 'cash_flow_records'));
      const expenseMovement: Omit<CashFlowRecord, 'id'> = {
        branchId: activeBranchId,
        cashRegisterId: activeRegisterId,
        description: `Transferencia a cuenta bancaria` + (values.notes ? `: ${values.notes}` : ''),
        amount: values.amount,
        type: 'Expense',
        recordDate: now,
        createdBy: currentUserProfile.id,
        createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
      };
      batch.set(cashFlowExpenseRef, expenseMovement);
      
      // 2. Income to bank account
      const cashFlowIncomeRef = doc(collection(firestore, 'cash_flow_records'));
      const incomeMovement: Omit<CashFlowRecord, 'id'> = {
        branchId: '__bank__', // Special ID for bank
        description: `Depósito desde ${branchName}` + (values.notes ? ` (${values.notes})` : ''),
        amount: values.amount,
        type: 'Income',
        recordDate: now,
        createdBy: currentUserProfile.id,
        createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
      };
      batch.set(cashFlowIncomeRef, incomeMovement);

      await batch.commit();

      toast({
        title: 'Depósito Registrado',
        description: `Se registró una transferencia de L ${values.amount.toFixed(2)} de la caja a la cuenta bancaria.`,
      });
      
      setOpen(false);
      form.reset();
      onSuccess?.();
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error al registrar depósito',
        description: error.message || 'No se pudo guardar el registro.',
      });
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Landmark className="mr-2 h-4 w-4" /> Depositar en Banco
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px]">
        {!activeRegisterId ? (
            <>
                <DialogHeader>
                    <DialogTitle>Caja no seleccionada</DialogTitle>
                    <DialogDescription>Debe elegir una terminal física para continuar.</DialogDescription>
                </DialogHeader>
                <div className="py-6 text-center space-y-4">
                    <Monitor className="h-12 w-12 mx-auto text-amber-500 opacity-50" />
                    <p className="text-sm text-muted-foreground">Para registrar un depósito a banco, primero debe seleccionar la caja física desde la cual saldrá el dinero en la sección de Ventas.</p>
                    <Button asChild variant="outline" className="w-full"><Link href="/dashboard/sales">Ir a Ventas</Link></Button>
                </div>
            </>
        ) : (
            <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)}>
                    <DialogHeader>
                    <DialogTitle>Registrar Depósito a Banco</DialogTitle>
                    <DialogDescription>
                        Esto registrará una salida de dinero de la caja actual y una entrada a su cuenta bancaria.
                    </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                    <FormField control={form.control} name="amount" render={({ field }) => (<FormItem><FormLabel>Monto a Depositar (L)</FormLabel><FormControl><Input type="number" step="0.01" {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="notes" render={({ field }) => (<FormItem><FormLabel>Referencia / Notas (Opcional)</FormLabel><FormControl><Textarea placeholder="Ej: Depósito fin de día, Transferencia #123" {...field} /></FormControl><FormMessage /></FormItem>)} />
                    </div>
                    <DialogFooter>
                    <Button type="submit" disabled={form.formState.isSubmitting}>
                        {form.formState.isSubmitting ? 'Guardando...' : 'Confirmar Depósito'}
                    </Button>
                    </DialogFooter>
                </form>
            </Form>
        )}
      </DialogContent>
    </Dialog>
  );
}
