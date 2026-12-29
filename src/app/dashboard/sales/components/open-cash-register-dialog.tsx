
'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { collection, writeBatch, doc } from 'firebase/firestore';
import type { CashOpeningRecord } from '@/lib/types';
import { useCurrentDashboardUser, useBranch } from '../../layout';


interface OpenCashRegisterDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  registerId: string;
  onSuccess: () => void;
}

export function OpenCashRegisterDialog({ open, onOpenChange, registerId, onSuccess }: OpenCashRegisterDialogProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [initialFund, setInitialFund] = useState<string>('0');
  const { toast } = useToast();
  const firestore = useFirestore();
  const { userProfile: currentUserProfile } = useCurrentDashboardUser();
  const { activeBranchId } = useBranch();


  async function handleConfirm() {
    if (!firestore || !currentUserProfile || !activeBranchId || !registerId) {
      toast({ variant: 'destructive', title: 'Error', description: 'Falta información para abrir la caja.' });
      return;
    }
    setIsSubmitting(true);
    try {
      const batch = writeBatch(firestore);
      const now = new Date().toISOString();

      const openingRef = doc(collection(firestore, 'cash_opening_records'));
      const newOpening: Omit<CashOpeningRecord, 'id'> = {
        branchId: activeBranchId,
        cashRegisterId: registerId,
        openingDate: now,
        openedByUserId: currentUserProfile.id,
        openedByUserName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
        initialFund: parseFloat(initialFund) || 0,
        status: 'open',
      };
      batch.set(openingRef, { ...newOpening, id: openingRef.id });

      await batch.commit();
      toast({ title: 'Caja Abierta', description: `Iniciado con fondo de L ${newOpening.initialFund.toFixed(2)}.` });
      onSuccess();
      onOpenChange(false);
      setInitialFund('0');
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error', description: error.message });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Abrir Caja</DialogTitle>
          <DialogDescription>
             Ingrese el fondo inicial para esta terminal.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
            <div className="space-y-2">
                <Label htmlFor="initial-fund">Fondo Inicial (L)</Label>
                <Input 
                    id="initial-fund"
                    type="number" 
                    step="0.01" 
                    value={initialFund} 
                    onChange={(e) => setInitialFund(e.target.value)} 
                    autoFocus
                />
            </div>
        </div>
        <DialogFooter>
          <Button onClick={handleConfirm} disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Confirmar Apertura
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
