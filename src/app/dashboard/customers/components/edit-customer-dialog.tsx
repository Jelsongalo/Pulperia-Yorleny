'use client';

import { useEffect } from 'react';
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
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { doc, updateDoc } from 'firebase/firestore';
import type { CustomerProfile } from '@/lib/types';
import { useCurrentDashboardUser } from '../../layout';
import { TrendingUp } from 'lucide-react';

const formSchema = z.object({
  fullName: z.string().min(1, 'El nombre es requerido.'),
  residence: z.string().optional(),
  birthDate: z.string().optional(),
  phoneNumber: z.string().optional(),
  email: z.string().email('Debe ser un correo válido.').optional().or(z.literal('')),
  creditLimit: z.coerce.number().min(0, 'El límite de crédito no puede ser negativo.'),
  isWholesaler: z.boolean().default(false),
});

interface EditCustomerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customer: CustomerProfile | null;
  onSuccess: () => void;
}

export function EditCustomerDialog({ open, onOpenChange, customer, onSuccess }: EditCustomerDialogProps) {
  const { toast } = useToast();
  const firestore = useFirestore();
  const { userProfile: currentUserProfile } = useCurrentDashboardUser();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
  });

  useEffect(() => {
    if (customer) {
      form.reset({
        fullName: customer.fullName,
        residence: customer.residence || '',
        birthDate: customer.birthDate || '',
        phoneNumber: customer.phoneNumber || '',
        email: customer.email || '',
        creditLimit: customer.creditLimit || 0,
        isWholesaler: !!customer.isWholesaler,
      });
    }
  }, [customer, form]);

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!firestore || !customer || !currentUserProfile) return;

    try {
      const customerRef = doc(firestore, 'customer_profiles', customer.id);
      await updateDoc(customerRef, { 
        ...values,
        updatedAt: new Date().toISOString(),
        updatedBy: currentUserProfile.id,
        updatedByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
      });
      toast({
        title: 'Cliente actualizado',
        description: `La información de ${values.fullName} ha sido actualizada.`,
      });
      onSuccess();
      onOpenChange(false);
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error al actualizar cliente',
        description: error.message || 'No se pudo actualizar el cliente.',
      });
    }
  }

  if (!customer) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <DialogHeader>
              <DialogTitle>Editar Cliente</DialogTitle>
              <DialogDescription>
                Actualice los detalles del cliente. El número de identidad no se puede cambiar.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4 max-h-[60vh] overflow-y-auto pr-4">
              <FormField control={form.control} name="fullName" render={({ field }) => (<FormItem><FormLabel>Nombre Completo</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>)} />
              <FormItem><FormLabel>Nº de Identidad</FormLabel><Input value={customer.identityNumber} disabled /></FormItem>
              <FormField control={form.control} name="email" render={({ field }) => (<FormItem><FormLabel>Correo Electrónico (Opcional)</FormLabel><FormControl><Input placeholder="Ej: juan.perez@email.com" {...field} /></FormControl><FormMessage /></FormItem>)} />
              <FormField control={form.control} name="phoneNumber" render={({ field }) => (<FormItem><FormLabel>Teléfono (Opcional)</FormLabel><FormControl><Input placeholder="Ej: 9988-7766" {...field} /></FormControl><FormMessage /></FormItem>)} />
              <FormField control={form.control} name="residence" render={({ field }) => (<FormItem><FormLabel>Residencia (Opcional)</FormLabel><FormControl><Input placeholder="Ej: Tegucigalpa, Honduras" {...field} /></FormControl><FormMessage /></FormItem>)} />
              <FormField control={form.control} name="birthDate" render={({ field }) => (<FormItem><FormLabel>Fecha de Nacimiento (Opcional)</FormLabel><FormControl><Input type="date" {...field} /></FormControl><FormMessage /></FormItem>)} />
              
              <div className="grid grid-cols-2 gap-4">
                <FormField control={form.control} name="creditLimit" render={({ field }) => (<FormItem><FormLabel>Límite de Crédito (L)</FormLabel><FormControl><Input type="number" {...field} /></FormControl><FormMessage /></FormItem>)} />
                <FormField
                    control={form.control}
                    name="isWholesaler"
                    render={({ field }) => (
                    <FormItem className="flex flex-row items-end space-x-3 space-y-0 pb-2">
                        <FormControl>
                        <Checkbox
                            checked={field.value}
                            onCheckedChange={field.onChange}
                        />
                        </FormControl>
                        <div className="space-y-1 leading-none">
                        <FormLabel className="flex items-center gap-2 cursor-pointer text-primary font-bold">
                            <TrendingUp className="h-4 w-4" />
                            ¿Mayorista?
                        </FormLabel>
                        </div>
                    </FormItem>
                    )}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? 'Guardando...' : 'Guardar Cambios'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
