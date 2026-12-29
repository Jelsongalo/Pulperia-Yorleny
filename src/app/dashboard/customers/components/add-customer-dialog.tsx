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
import { Checkbox } from '@/components/ui/checkbox';
import { PlusCircle, Loader2, TrendingUp } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import {
  collection,
  addDoc,
  query,
  where,
  getDocs,
  doc,
  updateDoc,
} from 'firebase/firestore';
import type { CustomerProfile } from '@/lib/types';
import { useCurrentDashboardUser, useBranch } from '../../layout';

const formSchema = z.object({
  fullName: z.string().min(1, 'El nombre es requerido.'),
  identityNumber: z.string().min(1, 'La identidad es requerida.'),
  residence: z.string().optional(),
  birthDate: z.string().optional(),
  phoneNumber: z.string().optional(),
  email: z.string().email('Debe ser un correo válido.').optional().or(z.literal('')),
  creditLimit: z.coerce.number().min(0, 'El límite de crédito no puede ser negativo.').default(1000),
  isWholesaler: z.boolean().default(false),
});

interface AddCustomerDialogProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onSuccess?: () => void;
}

export function AddCustomerDialog({ open: controlledOpen, onOpenChange: setControlledOpen, onSuccess }: AddCustomerDialogProps) {
  const [internalOpen, setInternalOpen] = useState(false);

  const open = controlledOpen ?? internalOpen;
  const setOpen = setControlledOpen ?? setInternalOpen;
  
  const { toast } = useToast();
  const firestore = useFirestore();
  const { userProfile: currentUserProfile } = useCurrentDashboardUser();
  const { activeBranchId } = useBranch();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      fullName: '',
      identityNumber: '',
      residence: '',
      birthDate: '',
      phoneNumber: '',
      email: '',
      creditLimit: 1000,
      isWholesaler: false,
    },
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!firestore || !currentUserProfile || !activeBranchId) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: 'La base de datos no está disponible, el usuario no está autenticado o no hay una sucursal activa.',
      });
      return;
    }

    try {
      const customerCollection = collection(firestore, 'customer_profiles');
      const q = query(customerCollection, where('identityNumber', '==', values.identityNumber));
      const querySnapshot = await getDocs(q);

      if (!querySnapshot.empty) {
        const existingDoc = querySnapshot.docs[0];
        const existingData = existingDoc.data() as CustomerProfile;

        if (existingData.isDeleted) {
          // Reactivate existing deleted customer with new data
          const customerRef = doc(firestore, 'customer_profiles', existingDoc.id);
          await updateDoc(customerRef, {
            ...values,
            isDeleted: false,
            updatedAt: new Date().toISOString(),
            updatedBy: currentUserProfile.id,
            updatedByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
          });

          toast({
            title: 'Cliente Reactivado',
            description: `${values.fullName} ha sido reactivado y su información actualizada, conservando su historial previo.`,
          });
        } else {
          toast({
            variant: 'destructive',
            title: 'Cliente ya existe',
            description: 'Ya existe un cliente activo con ese número de identidad.',
          });
          return;
        }
      } else {
        // Create new customer
        await addDoc(customerCollection, {
          ...values,
          branchId: activeBranchId,
          accumulatedPoints: 0,
          totalSpent: 0,
          notes: [],
          isDeleted: false,
          createdAt: new Date().toISOString(),
          createdBy: currentUserProfile.id,
          createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
        });
        toast({
          title: 'Cliente agregado',
          description: `${values.fullName} ha sido agregado a la lista de clientes.`,
        });
      }

      setOpen(false);
      form.reset();
      onSuccess?.();
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error al guardar cliente',
        description:
          error.message || 'No se pudo guardar el cliente. Verifique sus permisos.',
      });
      console.error('Error saving customer: ', error);
    }
  }
  
  const dialogContent = (
      <DialogContent className="sm:max-w-[425px]">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <DialogHeader>
              <DialogTitle>Agregar Nuevo Cliente</DialogTitle>
              <DialogDescription>
                Complete los detalles del cliente. Si ya existía y fue eliminado, su perfil se reactivará con los nuevos datos e historial previo.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4 max-h-[60vh] overflow-y-auto pr-4">
              <FormField control={form.control} name="fullName" render={({ field }) => (<FormItem><FormLabel>Nombre Completo</FormLabel><FormControl><Input placeholder="Ej: Juan Perez" {...field} /></FormControl><FormMessage /></FormItem>)} />
              <FormField control={form.control} name="identityNumber" render={({ field }) => (<FormItem><FormLabel>Nº de Identidad</FormLabel><FormControl><Input placeholder="Ej: 0801-1990-12345" {...field} /></FormControl><FormMessage /></FormItem>)} />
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
                {form.formState.isSubmitting ? (
                    <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Guardando...
                    </>
                ) : 'Guardar Cliente'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
  );

  if (controlledOpen !== undefined) {
    return (<Dialog open={open} onOpenChange={setOpen}>{dialogContent}</Dialog>);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" className="gap-1">
          <PlusCircle className="h-3.5 w-3.5" />
          <span className="sr-only sm:not-sr-only sm:whitespace-nowrap">
            Agregar Cliente
          </span>
        </Button>
      </DialogTrigger>
      {dialogContent}
    </Dialog>
  );
}
