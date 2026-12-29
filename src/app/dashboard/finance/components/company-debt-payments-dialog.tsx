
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
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { doc, writeBatch, collection } from 'firebase/firestore';
import type { CompanyDebt, CashFlowRecord, DebtPayment } from '@/lib/types';
import { useCurrentDashboardUser, useBranch } from '../../layout';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Loader2, History, Wallet, Landmark, Banknote, FileText, Printer, Monitor } from 'lucide-react';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import { generateCompanyDebtReceipt, viewOrPrintCompanyDebtReceipt } from '@/lib/company-debt-receipt-generator';
import { Badge } from '@/components/ui/badge';
import Link from 'next/link';

interface CompanyDebtPaymentsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  debt: CompanyDebt | null;
  onSuccess: () => void;
}

export function CompanyDebtPaymentsDialog({ open, onOpenChange, debt, onSuccess }: CompanyDebtPaymentsDialogProps) {
  const { toast } = useToast();
  const firestore = useFirestore();
  const { userProfile: currentUserProfile } = useCurrentDashboardUser();
  const { activeRegisterId } = useBranch();
  
  const [paymentAmount, setPaymentAmount] = useState<string>('');
  const [paymentSource, setPaymentSource] = useState<'cash' | 'bank'>('cash');
  const [paymentNote, setPaymentNote] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGenerating, setIsGenerating] = useState<string | null>(null);

  if (!debt) return null;

  const handlePay = async () => {
    const amount = parseFloat(paymentAmount);
    if (isNaN(amount) || amount <= 0) {
        toast({ variant: 'destructive', title: 'Monto inválido' });
        return;
    }

    if (amount > debt.remainingBalance + 0.01) {
        toast({ variant: 'destructive', title: 'Exceso', description: 'No puede pagar más del saldo pendiente.' });
        return;
    }

    if (!firestore || !currentUserProfile) return;

    if (paymentSource === 'cash' && !activeRegisterId) {
        toast({ variant: 'destructive', title: 'Caja no seleccionada', description: 'Debe elegir una terminal física en Ventas para realizar abonos en efectivo.' });
        return;
    }

    setIsSubmitting(true);
    try {
        const batch = writeBatch(firestore);
        const now = new Date().toISOString();
        const paymentId = Date.now().toString();
        
        const newBalance = Math.max(0, debt.remainingBalance - amount);
        const newStatus = newBalance <= 0.01 ? 'paid' : 'active';

        // 1. Create the payment record in the debt object
        const newPayment: DebtPayment = {
            id: paymentId,
            date: now,
            amount: amount,
            paidBy: currentUserProfile.id,
            paidByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
            description: paymentNote || (paymentSource === 'bank' ? 'Abono vía Banco' : 'Abono vía Caja'),
            source: paymentSource,
        };

        const debtRef = doc(firestore, 'company_debts', debt.id);
        batch.update(debtRef, {
            remainingBalance: newBalance,
            status: newStatus,
            payments: [...(debt.payments || []), newPayment],
            updatedAt: now,
        });

        // 2. Create the Expense in cash flow
        const targetBranchId = paymentSource === 'bank' ? '__bank__' : debt.branchId;

        const cashFlowRef = doc(collection(firestore, 'cash_flow_records'));
        const newCashFlow: any = {
            branchId: targetBranchId,
            recordDate: now,
            type: 'Expense',
            description: `Pago a acreedor: ${debt.entityName} (#${debt.id.substring(0,6)})${paymentNote ? ` - ${paymentNote}` : ''}`,
            amount: amount,
            createdBy: currentUserProfile.id,
            createdByName: `${currentUserProfile.firstName} ${currentUserProfile.lastName}`,
            status: 'active'
        };

        // CRITICAL: Only add cashRegisterId if the source is cash. 
        // Firestore does not support 'undefined' values in document objects.
        if (paymentSource === 'cash' && activeRegisterId) {
            newCashFlow.cashRegisterId = activeRegisterId;
        }

        batch.set(cashFlowRef, { ...newCashFlow, id: cashFlowRef.id });

        await batch.commit();

        toast({ 
            title: 'Abono Registrado', 
            description: `Se pagaron L ${amount.toFixed(2)} a ${debt.entityName}. Se generará el recibo.` 
        });
        
        // Generate and view receipt automatically
        const updatedDebt = { ...debt, remainingBalance: newBalance };
        const dataUrl = generateCompanyDebtReceipt(updatedDebt, newPayment);
        viewOrPrintCompanyDebtReceipt(dataUrl);

        setPaymentAmount('');
        setPaymentNote('');
        onSuccess();
        if (newStatus === 'paid') onOpenChange(false);
    } catch (error: any) {
        toast({ variant: 'destructive', title: 'Error', description: error.message });
    } finally {
        setIsSubmitting(false);
    }
  };

  const handleReprintReceipt = (payment: DebtPayment) => {
      setIsGenerating(payment.id);
      try {
          const dataUrl = generateCompanyDebtReceipt(debt, payment);
          viewOrPrintCompanyDebtReceipt(dataUrl);
      } catch (e) {
          toast({ variant: 'destructive', title: 'Error al generar recibo' });
      } finally {
          setIsGenerating(null);
      }
  };

  const formatCurrency = (val: number) => `L ${val.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;

  const isCashSourceUnavailable = paymentSource === 'cash' && !activeRegisterId;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Gestionar Pagos y Abonos</DialogTitle>
          <DialogDescription>
            Acreedor: <span className="font-bold text-primary">{debt.entityName}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-6 py-4">
            <div className="grid grid-cols-2 gap-4">
                <div className="p-3 bg-muted rounded-md text-center">
                    <p className="text-[10px] text-muted-foreground uppercase font-bold">Total Inicial</p>
                    <p className="text-lg font-bold">{formatCurrency(debt.totalAmount)}</p>
                </div>
                <div className="p-3 bg-primary/10 border border-primary/20 rounded-md text-center">
                    <p className="text-[10px] text-primary uppercase font-bold">Saldo Pendiente</p>
                    <p className="text-lg font-bold text-primary">{formatCurrency(debt.remainingBalance)}</p>
                </div>
            </div>

            <div className="space-y-3">
                <Label>Origen de los Fondos</Label>
                <RadioGroup 
                    value={paymentSource} 
                    onValueChange={(v) => setPaymentSource(v as any)}
                    className="grid grid-cols-2 gap-4"
                >
                    <div>
                        <RadioGroupItem value="cash" id="source-cash" className="peer sr-only" />
                        <Label
                            htmlFor="source-cash"
                            className="flex flex-col items-center justify-between rounded-md border-2 border-muted bg-popover p-4 hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary cursor-pointer transition-all"
                        >
                            <Banknote className="mb-2 h-6 w-6" />
                            <span className="text-xs font-bold uppercase">Caja Efectivo</span>
                        </Label>
                    </div>
                    <div>
                        <RadioGroupItem value="bank" id="source-bank" className="peer sr-only" />
                        <Label
                            htmlFor="source-bank"
                            className="flex flex-col items-center justify-between rounded-md border-2 border-muted bg-popover p-4 hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary [&:has([data-state=checked])]:border-primary cursor-pointer transition-all"
                        >
                            <Landmark className="mb-2 h-6 w-6" />
                            <span className="text-xs font-bold uppercase">Banco</span>
                        </Label>
                    </div>
                </RadioGroup>
            </div>

            {isCashSourceUnavailable ? (
                <div className="p-6 text-center border-2 border-dashed rounded-lg bg-amber-50">
                    <Monitor className="h-8 w-8 mx-auto text-amber-500 mb-2 opacity-50" />
                    <p className="text-xs font-bold text-amber-800">CAJA NO SELECCIONADA</p>
                    <p className="text-[10px] text-amber-700 mt-1">Debe elegir una terminal física en la sección de Ventas para procesar abonos en efectivo.</p>
                    <Button asChild variant="link" size="sm" className="mt-2"><Link href="/dashboard/sales">Ir a Ventas</Link></Button>
                </div>
            ) : (
                <div className="space-y-4 bg-muted/30 p-4 rounded-lg border">
                    <div className="space-y-2">
                        <Label>Monto del Abono (L)</Label>
                        <Input 
                            type="number" 
                            placeholder="0.00" 
                            value={paymentAmount} 
                            onChange={(e) => setPaymentAmount(e.target.value)} 
                            disabled={debt.status === 'paid'}
                            className="text-lg font-bold"
                        />
                    </div>
                    <div className="space-y-2">
                        <Label>Nota / Concepto del Pago</Label>
                        <Textarea 
                            placeholder="Ej: Pago de factura #456, Abono semanal..." 
                            value={paymentNote}
                            onChange={(e) => setPaymentNote(e.target.value)}
                            className="h-20 text-xs"
                        />
                    </div>
                    <Button onClick={handlePay} disabled={isSubmitting || !paymentAmount || debt.status === 'paid'} className="w-full h-11">
                        {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Wallet className="h-4 w-4 mr-2" />}
                        Confirmar Abono y Generar Recibo
                    </Button>
                </div>
            )}

            <div className="space-y-2">
                <Label className="flex items-center gap-2 text-[10px] uppercase font-bold text-muted-foreground tracking-widest"><History className="h-3 w-3" /> Historial de Abonos</Label>
                <ScrollArea className="h-48 w-full border rounded-md p-3 bg-background">
                    <div className="space-y-3">
                        {debt.payments && debt.payments.length > 0 ? (
                            debt.payments.slice().sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime()).map((p, i) => (
                                <div key={p.id || i} className="group relative text-xs border-b border-muted-foreground/10 pb-3 last:border-0 hover:bg-muted/5 p-2 rounded transition-colors">
                                    <div className="flex justify-between items-start mb-1">
                                        <div>
                                            <p className="font-bold text-green-600">{formatCurrency(p.amount)}</p>
                                            <p className="text-[10px] text-muted-foreground">{new Date(p.date).toLocaleString('es-HN')}</p>
                                        </div>
                                        <Button 
                                            size="sm" 
                                            variant="outline" 
                                            className="h-7 gap-1 text-[9px] uppercase font-bold opacity-0 group-hover:opacity-100 transition-opacity"
                                            onClick={() => handleReprintReceipt(p)}
                                            disabled={isGenerating === p.id}
                                        >
                                            {isGenerating === p.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Printer className="h-3 w-3" />}
                                            Recibo
                                        </Button>
                                    </div>
                                    <p className="text-[10px] leading-relaxed italic text-foreground/80 mb-1">
                                        "{p.description || 'Sin nota'}"
                                    </p>
                                    <div className="flex items-center gap-2 text-[9px] text-muted-foreground uppercase font-medium">
                                        <Badge variant="outline" className="text-[8px] py-0 h-4">
                                            {p.source === 'bank' ? 'Banco' : 'Caja'}
                                        </Badge>
                                        <span>• Por: {p.paidByName}</span>
                                    </div>
                                </div>
                            ))
                        ) : <p className="text-center text-muted-foreground text-xs py-10 italic">No se han registrado abonos aún.</p>}
                    </div>
                </ScrollArea>
            </div>
        </div>

        <DialogFooter>
           <Button variant="ghost" onClick={() => onOpenChange(false)}>Cerrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

