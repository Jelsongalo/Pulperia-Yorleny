'use client';

import { useState, useEffect, useMemo } from 'react';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { doc, writeBatch } from 'firebase/firestore';
import type { ProductItem } from '@/lib/types';
import { useCurrentDashboardUser, useBranch } from '../../layout';

interface WithdrawStockDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  productGroup: ProductItem[] | null;
  onSuccess?: () => void;
}

export function WithdrawStockDialog({ open, onOpenChange, productGroup, onSuccess }: WithdrawStockDialogProps) {
  const { toast } = useToast();
  const firestore = useFirestore();
  const { userProfile: currentUserProfile } = useCurrentDashboardUser();
  const { activeBranchId } = useBranch();
  const [selectedItemId, setSelectedItemId] = useState<string | undefined>(productGroup?.[0]?.id);

  const selectedItem = useMemo(() => {
    return productGroup?.find(p => p.id === selectedItemId);
  }, [productGroup, selectedItemId]);
  
  const formSchema = z.object({
    quantity: z.coerce.number().positive('La cantidad debe ser mayor a cero.'),
    reason: z.string().min(1, 'Debe especificar un motivo para el retiro.')
  }).refine(data => data.quantity <= (selectedItem?.stockQuantity ?? 0), {
    message: 'No puede retirar más del stock actual de este lote.',
    path: ['quantity'],
  });

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      quantity: undefined,
      reason: '',
    },
  });

  useEffect(() => {
    if (productGroup && productGroup.length > 0) {
      setSelectedItemId(productGroup[0].id);
    }
    form.reset();
  }, [productGroup, form]);
  
  useEffect(() => {
      form.trigger('quantity');
  }, [selectedItemId, form]);


  async function onSubmit(values: z.infer<typeof formSchema>) {
    if (!firestore || !selectedItem || !currentUserProfile || !activeBranchId) return;

    try {
      const batch = writeBatch(firestore);
      const now = new Date().toISOString();

      // 1. Actualizar cantidad en stock únicamente
      const productRef = doc(firestore, 'product_items', selectedItem.id);
      const newStock = selectedItem.stockQuantity - values.quantity;
      batch.update(productRef, { 
        stockQuantity: newStock,
        updatedAt: now,
        updatedBy: currentUserProfile.id,
        updatedByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
      });

      // NOTA: Se ha eliminado la creación de registros en 'cash_flow_records'
      // porque retirar stock (daños, mermas) no es un gasto de efectivo.
      // El rastro de quién hizo el retiro queda guardado en los metadatos del producto.

      await batch.commit();
      
      toast({
        title: 'Inventario Actualizado',
        description: `${values.quantity} unidad(es) de ${selectedItem.name} han sido retiradas por: ${values.reason}.`,
      });
      onSuccess?.();
      onOpenChange(false);
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error al retirar stock',
        description: error.message || 'No se pudo actualizar el inventario.',
      });
    }
  }

  const productDisplayName = productGroup ? productGroup[0].name : '';

  if (!productGroup) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <DialogHeader>
              <DialogTitle>Ajustar Inventario (Retiro)</DialogTitle>
              <DialogDescription>
                Reduzca el stock de <span className="font-bold">{productDisplayName}</span> sin afectar el dinero en caja.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <FormItem>
                  <FormLabel>Retirar del Lote</FormLabel>
                  <Select onValueChange={setSelectedItemId} defaultValue={selectedItemId}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>
                      {productGroup.map(p => (
                        <SelectItem key={p.id} value={p.id} disabled={p.stockQuantity === 0}>
                          {p.inventoryLoteName} (Stock: {p.stockQuantity})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
              </FormItem>
              <div className="p-2 border rounded-md bg-muted/50 text-sm">
                Stock Actual en este lote: <span className="font-bold">{selectedItem?.stockQuantity ?? 0}</span>
              </div>
              <FormField
                control={form.control}
                name="quantity"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Cantidad a Retirar</FormLabel>
                    <FormControl><Input type="number" {...field} value={field.value ?? ''} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="reason"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Motivo (Ej: Dañado, Vencido)</FormLabel>
                    <FormControl><Input placeholder="Describa por qué se retira..." {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <DialogFooter>
              <Button type="submit" variant="destructive" disabled={form.formState.isSubmitting || !selectedItem || selectedItem.stockQuantity === 0}>
                {form.formState.isSubmitting
                  ? 'Actualizando...'
                  : 'Confirmar Retiro'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
