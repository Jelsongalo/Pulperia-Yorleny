'use client';

import { useState } from 'react';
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
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { useFirestore } from "@/firebase";
import { doc, writeBatch, collection, query, where, getDocs } from "firebase/firestore";
import type { InventoryLote } from "@/lib/types";
import { Loader2 } from 'lucide-react';

interface DeleteLoteAlertProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lote: InventoryLote | null;
  onSuccess: () => void;
}

export function DeleteLoteAlert({ open, onOpenChange, lote, onSuccess }: DeleteLoteAlertProps) {
  const { toast } = useToast();
  const firestore = useFirestore();
  const [confirmationText, setConfirmationText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async () => {
    if (!firestore || !lote) return;
    setIsDeleting(true);

    try {
      const batch = writeBatch(firestore);
      
      // 1. Find all products associated with this lote
      const productsQuery = query(
        collection(firestore, 'product_items'), 
        where('inventoryLoteId', '==', lote.id)
      );
      const productsSnap = await getDocs(productsQuery);
      
      // 2. Delete each product in the batch
      productsSnap.forEach((productDoc) => {
        batch.delete(productDoc.ref);
      });

      // 3. Delete the lote record
      const loteRef = doc(firestore, 'inventory_lotes', lote.id);
      batch.delete(loteRef);

      await batch.commit();

      toast({
        title: "Lote Eliminado",
        description: `El lote "${lote.name}" y todos sus productos han sido eliminados correctamente.`,
      });
      
      onSuccess();
      onOpenChange(false);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error al eliminar lote",
        description: error.message || "No se pudo eliminar el lote.",
      });
    } finally {
      setIsDeleting(false);
      setConfirmationText('');
    }
  };

  if (!lote) return null;

  return (
    <AlertDialog open={open} onOpenChange={(val) => {
        if (!val) setConfirmationText('');
        onOpenChange(val);
    }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Está seguro de que desea eliminar este lote?</AlertDialogTitle>
          <AlertDialogDescription>
            Esta acción eliminará el lote <strong>{lote.name}</strong> y TODOS los artículos asociados a él permanentemente. 
            Esta acción no se puede deshacer.
            <br /><br />
            Para confirmar, escriba <strong>eliminar</strong> a continuación:
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="py-2">
            <Input 
                value={confirmationText} 
                onChange={(e) => setConfirmationText(e.target.value)}
                placeholder="Escriba eliminar para confirmar"
                autoFocus
            />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>Cancelar</AlertDialogCancel>
          <AlertDialogAction 
            onClick={handleDelete} 
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={confirmationText !== 'eliminar' || isDeleting}
          >
              {isDeleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Sí, eliminar lote completo
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
