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
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useFirestore } from "@/firebase";
import { doc, updateDoc } from "firebase/firestore";

interface DeleteCustomerAlertProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customer: { id: string; fullName: string } | null;
  onSuccess: () => void;
}

export function DeleteCustomerAlert({ open, onOpenChange, customer, onSuccess }: DeleteCustomerAlertProps) {
  const { toast } = useToast();
  const firestore = useFirestore();

  const handleDelete = async () => {
    if (!firestore || !customer) return;

    try {
      const customerRef = doc(firestore, 'customer_profiles', customer.id);
      await updateDoc(customerRef, { isDeleted: true });
      toast({
        title: "Cliente Eliminado",
        description: `${customer.fullName} ha sido marcado como eliminado. Su historial se conserva.`,
      });
      onSuccess();
      onOpenChange(false);
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error al eliminar cliente",
        description: error.message || "No se pudo eliminar el cliente.",
      });
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Está seguro de que desea eliminar a este cliente?</AlertDialogTitle>
          <AlertDialogDescription>
            Esta acción marcará al cliente como eliminado, pero su historial de compras y deudas se conservará. Si se vuelve a crear un cliente con el mismo número de identidad, se reactivará su perfil.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Sí, eliminar cliente
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
