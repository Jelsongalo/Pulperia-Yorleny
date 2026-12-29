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
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { doc, updateDoc, collection, query, where, getDocs, writeBatch } from 'firebase/firestore';
import type { InventoryLote } from '@/lib/types';
import { useCurrentDashboardUser } from '../../layout';
import { Loader2 } from 'lucide-react';

const formSchema = z.object({
  name: z.string().min(1, 'El nombre del lote es requerido.'),
});

interface EditLoteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lote: InventoryLote | null;
  onSuccess: () => void;
}

export function EditLoteDialog({ open, onOpenChange, lote, onSuccess }: EditLoteDialogProps) {
  const { toast } = useToast();
  const firestore = useFirestore();
  const { userProfile: currentUserProfile } = useCurrentDashboardUser();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: { name: '' }
  });

  useEffect(() => {
    if (lote) {
      form.reset({ name: lote.name });
    }
  }, [lote, form]);

  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!firestore || !lote || !currentUserProfile) return;

    try {
      const batch = writeBatch(firestore);
      const now = new Date().toISOString();

      // 1. Update Lote Name
      const loteRef = doc(firestore, 'inventory_lotes', lote.id);
      batch.update(loteRef, { 
        name: values.name,
        updatedAt: now,
        updatedBy: currentUserProfile.id,
        updatedByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
      });

      // 2. Denormalize new name in all related products
      const productsQuery = query(
        collection(firestore, 'product_items'), 
        where('inventoryLoteId', '==', lote.id)
      );
      const productsSnap = await getDocs(productsQuery);
      productsSnap.forEach((productDoc) => {
        batch.update(productDoc.ref, { inventoryLoteName: values.name });
      });

      await batch.commit();

      toast({
        title: 'Lote actualizado',
        description: `El nombre del lote ha sido cambiado a "${values.name}".`,
      });
      onSuccess();
      onOpenChange(false);
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error al actualizar lote',
        description: error.message || 'No se pudo actualizar el lote.',
      });
    }
  }

  if (!lote) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <DialogHeader>
              <DialogTitle>Editar Lote</DialogTitle>
              <DialogDescription>
                Cambie el nombre identificativo de este lote de mercancía.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Nombre del Lote</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Guardar Cambios
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
