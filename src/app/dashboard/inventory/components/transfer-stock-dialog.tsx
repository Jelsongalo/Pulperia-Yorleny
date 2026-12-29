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
import { doc, writeBatch, collection } from 'firebase/firestore';
import type { ProductItem, Branch } from '@/lib/types';
import { useCurrentDashboardUser, useBranch } from '../../layout';
import { Loader2, ArrowRightLeft } from 'lucide-react';

const transferSchema = z.object({
  targetBranchId: z.string().min(1, 'Debe seleccionar una sucursal de destino.'),
  quantity: z.coerce.number().positive('La cantidad debe ser mayor a cero.'),
});

interface TransferStockDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: ProductItem | null;
  onSuccess?: () => void;
}

export function TransferStockDialog({ open, onOpenChange, product, onSuccess }: TransferStockDialogProps) {
  const { toast } = useToast();
  const firestore = useFirestore();
  const { userProfile: currentUserProfile } = useCurrentDashboardUser();
  const { activeBranchId, branches } = useBranch();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm<z.infer<typeof transferSchema>>({
    resolver: zodResolver(transferSchema),
    defaultValues: {
      targetBranchId: '',
      quantity: undefined,
    },
  });

  const otherBranches = useMemo(() => {
    return branches.filter(b => b.id !== activeBranchId);
  }, [branches, activeBranchId]);

  async function onSubmit(values: z.infer<typeof transferSchema>) {
    if (!firestore || !product || !currentUserProfile || !activeBranchId) return;

    if (values.quantity > product.stockQuantity) {
      toast({ 
        variant: 'destructive', 
        title: 'Cantidad insuficiente', 
        description: `Solo hay ${product.stockQuantity} unidades disponibles en este lote.` 
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const batch = writeBatch(firestore);
      const now = new Date().toISOString();
      const targetBranchName = branches.find(b => b.id === values.targetBranchId)?.name || 'Otra Sucursal';
      const sourceBranchName = branches.find(b => b.id === activeBranchId)?.name || 'Origen';

      // 1. Reduce stock in source product
      const sourceProductRef = doc(firestore, 'product_items', product.id);
      batch.update(sourceProductRef, {
        stockQuantity: product.stockQuantity - values.quantity,
        updatedAt: now,
        updatedBy: currentUserProfile.id,
        updatedByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
      });

      // 2. Create a new Lote in target branch to group the transfer
      const targetLoteRef = doc(collection(firestore, 'inventory_lotes'));
      const targetLoteId = targetLoteRef.id;
      const loteName = `Traslado desde ${sourceBranchName} (${new Date().toLocaleDateString('es-HN')})`;
      
      batch.set(targetLoteRef, {
        id: targetLoteId,
        branchId: values.targetBranchId,
        name: loteName,
        registrationDate: now,
        totalItems: values.quantity,
        totalValueWithoutDiscount: product.price * values.quantity,
        totalValueWithDiscount: (product.price * (1 - (product.maxDiscountPercentage || 0) / 100)) * values.quantity,
        createdBy: currentUserProfile.id,
        createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
      });

      // 3. Create a new product entry in target branch
      const targetProductRef = doc(collection(firestore, 'product_items'));
      batch.set(targetProductRef, {
        ...product,
        id: targetProductRef.id,
        branchId: values.targetBranchId,
        stockQuantity: values.quantity,
        inventoryLoteId: targetLoteId,
        inventoryLoteName: loteName,
        createdAt: now,
        createdBy: currentUserProfile.id,
        createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
        updatedAt: now,
        updatedBy: currentUserProfile.id,
        updatedByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
        priceHistory: [{
            price: product.price,
            updatedAt: now,
            updatedBy: currentUserProfile.id,
            updatedByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
        }]
      });

      await batch.commit();

      toast({
        title: 'Traslado Exitoso',
        description: `Se han movido ${values.quantity} unidades de "${product.name}" a la sucursal ${targetBranchName}.`,
      });
      
      onSuccess?.();
      onOpenChange(false);
      form.reset();
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error al trasladar',
        description: error.message || 'No se pudo realizar el traslado.',
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  if (!product) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <ArrowRightLeft className="h-5 w-5 text-primary" />
                Trasladar a otra Sucursal
              </DialogTitle>
              <DialogDescription>
                Mueva stock de <span className="font-bold">{product.name}</span> hacia otra ubicación de Galo's Corp.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="bg-muted/50 p-3 rounded-md text-xs space-y-1">
                <p>Lote origen: <span className="font-semibold">{product.inventoryLoteName}</span></p>
                <p>Stock disponible: <span className="font-semibold">{product.stockQuantity} unidades</span></p>
              </div>

              <FormField
                control={form.control}
                name="targetBranchId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Sucursal de Destino</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Seleccione sucursal" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {otherBranches.map(branch => (
                          <SelectItem key={branch.id} value={branch.id}>{branch.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="quantity"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Cantidad a Mover</FormLabel>
                    <FormControl>
                      <Input type="number" {...field} value={field.value ?? ''} placeholder="0" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={isSubmitting || otherBranches.length === 0}>
                {isSubmitting ? (
                    <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Procesando...</>
                ) : 'Confirmar Traslado'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
