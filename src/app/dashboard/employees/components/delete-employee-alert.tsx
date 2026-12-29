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
import { doc, writeBatch } from "firebase/firestore";
import type { UserProfile } from "@/lib/types";

interface DeleteEmployeeAlertProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee: UserProfile | null;
  onSuccess: () => void;
}

export function DeleteEmployeeAlert({ open, onOpenChange, employee, onSuccess }: DeleteEmployeeAlertProps) {
  const { toast } = useToast();
  const firestore = useFirestore();

  const handleDelete = async () => {
    if (!firestore || !employee) return;

    const batch = writeBatch(firestore);

    // 1. Mark the user profile as deleted
    const userRef = doc(firestore, 'users', employee.id);
    batch.update(userRef, { isDeleted: true });

    // 2. Delete the user's role document to remove their permissions
    const roleRef = doc(firestore, `roles_${employee.role.toLowerCase()}`, employee.id);
    batch.delete(roleRef);

    try {
      await batch.commit();
      toast({
        title: "Empleado Eliminado",
        description: `${employee.firstName} ${employee.lastName} ha sido marcado como eliminado y sus permisos han sido revocados.`,
      });
      onSuccess();
    } catch (error: any) {
      toast({
        variant: "destructive",
        title: "Error al eliminar empleado",
        description: error.message || "No se pudo eliminar el empleado.",
      });
    }
  };

  if (!employee) return null;

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Está seguro de que desea eliminar a este empleado?</AlertDialogTitle>
          <AlertDialogDescription>
            Esta acción marcará al empleado como eliminado y revocará sus roles de acceso. El perfil del usuario de autenticación no se elimina, pero no podrá acceder al sistema. Esta acción es irreversible.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Sí, eliminar empleado
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
