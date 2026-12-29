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
import { PlusCircle, Landmark, User } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, addDoc, query, where } from 'firebase/firestore';
import type { CashFlowRecord, UserProfile } from '@/lib/types';
import { format } from 'date-fns';
import { useCurrentDashboardUser } from '../../layout';

const formSchema = z.object({
  description: z.string().min(1, 'La descripción es requerida.'),
  amount: z.coerce.number().positive('El monto debe ser un número positivo.'),
  type: z.enum(['Income', 'Expense'], { required_error: 'Debe seleccionar un tipo.' }),
  target: z.string().min(1, 'Debe seleccionar un destino de los fondos.'),
  recordDate: z.string().min(1, 'La fecha es requerida.'),
});

interface AddBankMovementDialogProps {
    onSuccess?: () => void;
}

export function AddBankMovementDialog({ onSuccess }: AddBankMovementDialogProps) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const firestore = useFirestore();
  const { userProfile: currentUserProfile, isOwner, isManager } = useCurrentDashboardUser();

  const isPrivileged = isOwner || isManager;

  const ownersQuery = useMemoFirebase(() => {
    // CRITICAL FIX: Only run this query if the user is privileged (Owner/Manager)
    // to avoid Firestore Security Rules permission-denied error for Sellers.
    if (!firestore || !isPrivileged) return null;
    return query(collection(firestore, 'users'), where('role', '==', 'Owner'));
  }, [firestore, isPrivileged]);
  const { data: owners } = useCollection<UserProfile>(ownersQuery);

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      description: '',
      amount: undefined,
      type: 'Expense',
      target: 'bank',
      recordDate: format(new Date(), 'yyyy-MM-dd'),
    },
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!firestore || !currentUserProfile) return;

    try {
      const selectedDate = new Date(values.recordDate + 'T00:00:00');
      const now = new Date();
      selectedDate.setHours(now.getHours(), now.getMinutes(), now.getSeconds(), now.getMilliseconds());

      const targetBranchId = values.target === 'bank' ? '__bank__' : `__owner_cash_${values.target}__`;

      const cashFlowCollection = collection(firestore, 'cash_flow_records');
      const newMovement: Omit<CashFlowRecord, 'id'> = {
        branchId: targetBranchId,
        description: values.description,
        amount: values.amount,
        type: values.type,
        recordDate: selectedDate.toISOString(),
        createdBy: currentUserProfile.id,
        createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
      };
      
      await addDoc(cashFlowCollection, newMovement);

      toast({
        title: 'Movimiento de Fondos Registrado',
        description: `Se ha registrado el movimiento en ${values.target === 'bank' ? 'el banco' : 'manos del propietario'}.`,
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
          <PlusCircle className="mr-2 h-4 w-4" /> Nuevo Movimiento de Fondos
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px]">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <DialogHeader>
              <DialogTitle>Movimiento de Fondos Externos</DialogTitle>
              <DialogDescription>
                Registre ingresos o egresos en Bancos o Propietarios.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <FormField control={form.control} name="target" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Ubicación de Fondos</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl><SelectTrigger><SelectValue placeholder="Seleccione destino" /></SelectTrigger></FormControl>
                      <SelectContent>
                        <SelectItem value="bank">Cuenta Bancaria Empresarial</SelectItem>
                        {owners?.map(o => (
                            <SelectItem key={o.id} value={o.id}>Propietario: {o.firstName}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormItem>
                )}
              />
              <FormField control={form.control} name="type" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Tipo de Movimiento</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl><SelectTrigger><SelectValue placeholder="Seleccione un tipo" /></SelectTrigger></FormControl>
                      <SelectContent>
                        <SelectItem value="Expense">Salida (Gasto/Inversión)</SelectItem>
                        <SelectItem value="Income">Entrada (Depósito/Aporte)</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField control={form.control} name="description" render={({ field }) => (<FormItem><FormLabel>Descripción</FormLabel><FormControl><Textarea placeholder="Ej: Pago a proveedor X desde el banco, Retiro personal de dueño..." {...field} /></FormControl><FormMessage /></FormItem>)} />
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
      </DialogContent>
    </Dialog>
  );
}
