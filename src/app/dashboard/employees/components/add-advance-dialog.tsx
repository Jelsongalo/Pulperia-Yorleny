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
import { PlusCircle, Monitor } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { collection, addDoc } from 'firebase/firestore';
import type { CashFlowRecord, UserProfile } from '@/lib/types';
import { useCurrentDashboardUser, useBranch } from '../../layout';
import Link from 'next/link';

const formSchema = z.object({
  amount: z.coerce.number().positive('El monto debe ser mayor a cero.'),
  reason: z.string().min(1, 'El motivo es requerido.'),
});

interface AddAdvanceDialogProps {
  employee: UserProfile;
  onSuccess: () => void;
}

export function AddAdvanceDialog({ employee, onSuccess }: AddAdvanceDialogProps) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const firestore = useFirestore();
  const { userProfile: currentUserProfile } = useCurrentDashboardUser();
  const { activeBranchId, activeRegisterId } = useBranch();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      amount: undefined,
      reason: '',
    },
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!firestore || !currentUserProfile || !activeBranchId) return;

    if (!activeRegisterId) {
        toast({ 
            variant: 'destructive', 
            title: 'Caja no seleccionada', 
            description: 'Debe elegir una terminal física en Ventas antes de registrar el adelanto.' 
        });
        return;
    }

    try {
      const cashFlowCollection = collection(firestore, 'cash_flow_records');
      const newCashFlow: Omit<CashFlowRecord, 'id'> = {
        branchId: activeBranchId,
        cashRegisterId: activeRegisterId,
        recordDate: new Date().toISOString(),
        type: 'Expense',
        description: `Adelanto de salario: ${values.reason}`,
        amount: values.amount,
        createdBy: currentUserProfile.id,
        createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
        employeeId: employee.id,
        isSalaryAdvance: true,
        status: 'active'
      };
      
      await addDoc(cashFlowCollection, newCashFlow);

      toast({
        title: 'Adelanto Registrado',
        description: `Se registró un adelanto de L ${values.amount.toFixed(2)} para ${employee.firstName}.`,
      });
      
      setOpen(false);
      form.reset();
      onSuccess();
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error al registrar adelanto',
        description: error.message || 'No se pudo guardar el registro.',
      });
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary"><PlusCircle className="mr-2 h-4 w-4" /> Adelanto</Button>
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
                    <p className="text-sm text-muted-foreground">Para registrar adelantos de efectivo, primero debe seleccionar una terminal de trabajo en la sección de Ventas.</p>
                    <Button asChild variant="outline" className="w-full"><Link href="/dashboard/sales">Ir a Ventas</Link></Button>
                </div>
            </>
        ) : (
            <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)}>
                    <DialogHeader>
                    <DialogTitle>Registrar Adelanto de Salario</DialogTitle>
                    <DialogDescription>
                        Registre un retiro de dinero para {employee.firstName} {employee.lastName}. Esto creará un gasto en caja y se descontará del próximo pago.
                    </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                    <FormField control={form.control} name="amount" render={({ field }) => (<FormItem><FormLabel>Monto (L)</FormLabel><FormControl><Input type="number" step="0.01" {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="reason" render={({ field }) => (<FormItem><FormLabel>Motivo del Adelanto</FormLabel><FormControl><Input placeholder="Ej: Emergencia familiar" {...field} /></FormControl><FormMessage /></FormItem>)} />
                    </div>
                    <DialogFooter>
                    <Button type="submit" disabled={form.formState.isSubmitting}>
                        {form.formState.isSubmitting ? 'Guardando...' : 'Guardar Adelanto'}
                    </Button>
                    </DialogFooter>
                </form>
            </Form>
        )}
      </DialogContent>
    </Dialog>
  );
}
