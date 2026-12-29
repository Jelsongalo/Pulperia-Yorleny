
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { PlusCircle, Monitor } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { collection, addDoc } from 'firebase/firestore';
import type { CashFlowRecord } from '@/lib/types';
import { format } from 'date-fns';
import { useCurrentDashboardUser, useBranch } from '../../layout';
import Link from 'next/link';

const formSchema = z.object({
  description: z.string().min(1, 'La descripción es requerida.'),
  amount: z.coerce.number().positive('El monto debe ser un número positivo.'),
  type: z.enum(['Income', 'Expense'], { required_error: 'Debe seleccionar un tipo.' }),
  recordDate: z.string().min(1, 'La fecha es requerida.'),
});

interface AddMovementDialogProps {
    onSuccess?: () => void;
}


export function AddMovementDialog({ onSuccess }: AddMovementDialogProps) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const firestore = useFirestore();
  const { userProfile: currentUserProfile } = useCurrentDashboardUser();
  const { activeBranchId, activeRegisterId } = useBranch();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      description: '',
      amount: undefined,
      type: 'Expense',
      recordDate: format(new Date(), 'yyyy-MM-dd'),
    },
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!firestore || !currentUserProfile || !activeBranchId) return;
    
    if (!activeRegisterId) {
        toast({ variant: 'destructive', title: 'Caja no seleccionada', description: 'Debe elegir una terminal física en Ventas antes de registrar movimientos de efectivo.' });
        return;
    }

    try {
      // Create a date object from the input (local time) and add current time parts for stable sorting
      const selectedDate = new Date(values.recordDate + 'T00:00:00');
      const now = new Date();
      selectedDate.setHours(now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds());

      const cashFlowCollection = collection(firestore, 'cash_flow_records');
      const newMovement: Omit<CashFlowRecord, 'id'> = {
        branchId: activeBranchId,
        cashRegisterId: activeRegisterId,
        description: values.description,
        amount: values.amount,
        type: values.type,
        recordDate: selectedDate.toISOString(),
        createdBy: currentUserProfile.id,
        createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
      };
      
      await addDoc(cashFlowCollection, newMovement);

      toast({
        title: 'Movimiento Registrado',
        description: `Se ha registrado un nuevo ${values.type === 'Income' ? 'ingreso' : 'gasto'}.`,
      });
      
      setOpen(false);
      form.reset();
      onSuccess?.();
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error al registrar movimiento',
        description: error.message || 'No se pudo guardar el registro.',
      });
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <PlusCircle className="mr-2 h-4 w-4" /> Registrar Movimiento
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
                    <p className="text-sm text-muted-foreground">Para registrar movimientos de efectivo, primero debe seleccionar una terminal de trabajo en la sección de Ventas.</p>
                    <Button asChild variant="outline" className="w-full"><Link href="/dashboard/sales">Ir a Ventas</Link></Button>
                </div>
            </>
        ) : (
            <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)}>
                <DialogHeader>
                <DialogTitle>Registrar Movimiento de Caja</DialogTitle>
                <DialogDescription>
                    Añada un ingreso o gasto extraordinario.
                </DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                <FormField control={form.control} name="type" render={({ field }) => (
                    <FormItem>
                        <FormLabel>Tipo de Movimiento</FormLabel>
                        <Select onValueChange={field.onChange} defaultValue={field.value}>
                        <FormControl><SelectTrigger><SelectValue placeholder="Seleccione un tipo" /></SelectTrigger></FormControl>
                        <SelectContent>
                            <SelectItem value="Expense">Gasto / Egreso</SelectItem>
                            <SelectItem value="Income">Ingreso</SelectItem>
                        </SelectContent>
                        </Select>
                        <FormMessage />
                    </FormItem>
                    )}
                />
                <FormField control={form.control} name="description" render={({ field }) => (<FormItem><FormLabel>Descripción</FormLabel><FormControl><Textarea {...field} /></FormControl><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="amount" render={({ field }) => (<FormItem><FormLabel>Monto (L)</FormLabel><FormControl><Input type="number" step="0.01" {...field} value={field.value ?? ''} /></FormControl><FormMessage /></FormItem>)} />
                <FormField control={form.control} name="recordDate" render={({ field }) => (<FormItem><FormLabel>Fecha</FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>)} />
                </div>
                <DialogFooter>
                <Button type="submit" disabled={form.formState.isSubmitting}>
                    {form.formState.isSubmitting ? 'Guardando...' : 'Guardar Movimiento'}
                </Button>
                </DialogFooter>
            </form>
            </Form>
        )}
      </DialogContent>
    </Dialog>
  );
}
