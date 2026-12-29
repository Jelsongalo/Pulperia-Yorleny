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
import { PlusCircle, Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { collection, doc, setDoc } from 'firebase/firestore';
import { useCurrentDashboardUser } from '../../layout';

const formSchema = z.object({
  name: z.string().min(1, 'El nombre es requerido.'),
  address: z.string().min(1, 'La dirección es requerida.'),
});

interface AddBranchDialogProps {
  onSuccess?: () => void;
}

export function AddBranchDialog({ onSuccess }: AddBranchDialogProps) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const firestore = useFirestore();
  const { user, userProfile: currentUserProfile, isLoading: isUserLoading } = useCurrentDashboardUser();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: { name: '', address: '' },
  });

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!firestore) {
        toast({ variant: 'destructive', title: 'Error', description: 'No hay conexión con la base de datos.' });
        return;
    }

    // Si no hay perfil de usuario, no podemos registrar quién creó la sucursal
    if (!currentUserProfile && !user) {
      toast({ 
        variant: 'destructive', 
        title: 'Perfil no detectado', 
        description: 'No se pudo verificar su identidad. Asegúrese de tener un perfil de usuario creado.' 
      });
      return;
    }

    try {
      const branchRef = doc(collection(firestore, 'branches'));
      
      // Intentar obtener el nombre del perfil, o usar el email como respaldo
      const creatorName = currentUserProfile 
        ? `${currentUserProfile.firstName} ${currentUserProfile.lastName}`.trim() || user?.email || 'Admin'
        : user?.email || 'Admin';

      const creatorId = currentUserProfile?.id || user?.uid || 'unknown';

      await setDoc(branchRef, {
        id: branchRef.id,
        ...values,
        createdAt: new Date().toISOString(),
        createdBy: creatorId,
        createdByName: creatorName,
      });

      toast({ 
        title: 'Sucursal Creada', 
        description: `La sucursal "${values.name}" ha sido creada exitosamente.` 
      });
      setOpen(false);
      form.reset();
      onSuccess?.();
    } catch (error: any) {
      console.error("Error creating branch:", error);
      toast({ 
        variant: 'destructive', 
        title: 'Error al crear sucursal', 
        description: error.message || 'Verifique sus permisos de red o de Firebase.' 
      });
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button disabled={isUserLoading}>
          <PlusCircle className="mr-2 h-4 w-4" /> Nueva Sucursal
        </Button>
      </DialogTrigger>
      <DialogContent>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <DialogHeader>
              <DialogTitle>Crear Nueva Sucursal</DialogTitle>
              <DialogDescription>Complete los detalles de la nueva ubicación para su negocio.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <FormField control={form.control} name="name" render={({ field }) => (
                <FormItem>
                  <FormLabel>Nombre de la Sucursal</FormLabel>
                  <FormControl><Input placeholder="Ej: Tienda Principal" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <FormField control={form.control} name="address" render={({ field }) => (
                <FormItem>
                  <FormLabel>Dirección</FormLabel>
                  <FormControl><Input placeholder="Ej: Av. Central, 123" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? (
                    <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Guardando...</>
                ) : 'Guardar Sucursal'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
