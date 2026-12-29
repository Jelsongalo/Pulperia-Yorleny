'use client';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { useFirestore } from "@/firebase";
import { doc, deleteDoc } from "firebase/firestore";
import type { ProductItem } from "@/lib/types";

interface DeleteProductAlertProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: ProductItem | null;
  onSuccess: () => void;
}

export function DeleteProductAlert({ open, onOpenChange, product, onSuccess }: DeleteProductAlertProps) {
  const { toast } = useToast();
  const firestore = useFirestore();

  const handleDelete = async () => {
    if (!firestore || !product) return;

    try {
      const productRef = doc(firestore, 'product_items', product.id);
      await deleteDoc(productRef);
      toast({
        title: "Producto Eliminado",
        description: `${product.name} ha sido eliminado del inventario.`,
      });
      onSuccess();
      onOpenChange(false);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error al eliminar producto",
        description: error.message || "No se pudo eliminar el producto.",
      });
    }
  };

  if (!product) return null;

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Está seguro de que desea eliminar este producto?</AlertDialogTitle>
          <AlertDialogDescription>
            Esta acción eliminará permanentemente el producto del inventario. Esta acción no se puede deshacer.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Sí, eliminar producto
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
