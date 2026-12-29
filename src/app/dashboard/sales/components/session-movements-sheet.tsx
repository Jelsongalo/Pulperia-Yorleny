'use client';

import { useMemo, useState } from 'react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FileText, Loader2, ArrowDownCircle, ArrowUpCircle } from 'lucide-react';
import type { CashFlowRecord, CashOpeningRecord } from '@/lib/types';
import { generateMovementReport, viewOrPrintMovementReport } from '@/lib/movement-report-generator';
import { useCurrentDashboardUser, useBranch } from '../../layout';

interface SessionMovementsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  movements: CashFlowRecord[];
  session: CashOpeningRecord | null;
  registerName: string;
}

export function SessionMovementsSheet({ open, onOpenChange, movements, session, registerName }: SessionMovementsSheetProps) {
    const { userProfile } = useCurrentDashboardUser();
    const { branches, activeBranchId } = useBranch();
    const [isPrinting, setIsPrinting] = useState(false);

    const sortedMovements = useMemo(() => {
        return [...movements].sort((a, b) => new Date(b.recordDate).getTime() - new Date(a.recordDate).getTime());
    }, [movements]);

    const handlePrint = async () => {
        if (!session || !userProfile || !activeBranchId) return;
        setIsPrinting(true);
        try {
            const branchName = branches.find(b => b.id === activeBranchId)?.name || 'Sucursal';
            const userName = `${userProfile.firstName} ${userProfile.lastName}`;
            const dataUrl = generateMovementReport(movements, session.initialFund, registerName, userName, branchName);
            viewOrPrintMovementReport(dataUrl);
        } catch (e) {
            console.error(e);
        } finally {
            setIsPrinting(false);
        }
    };

    const formatCurrency = (v: number) => `L ${v.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent side="right" className="sm:max-w-md flex flex-col p-0">
                <div className="p-6 border-b bg-muted/20">
                    <SheetHeader>
                        <div className="flex items-center justify-between">
                            <SheetTitle>Historial del Turno</SheetTitle>
                            <Button size="sm" variant="outline" onClick={handlePrint} disabled={isPrinting}>
                                {isPrinting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <FileText className="h-4 w-4 mr-2" />}
                                Exportar PDF
                            </Button>
                        </div>
                        <SheetDescription>
                            Terminal: <span className="font-bold">{registerName}</span>
                        </SheetDescription>
                    </SheetHeader>
                    
                    {session && (
                        <div className="mt-4 p-3 bg-background rounded-lg border border-dashed flex justify-between items-center">
                            <span className="text-xs font-bold uppercase text-muted-foreground">Fondo Inicial:</span>
                            <span className="font-bold text-primary">{formatCurrency(session.initialFund)}</span>
                        </div>
                    )}
                </div>

                <ScrollArea className="flex-1 px-6">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead className="text-[10px]">Movimiento</TableHead>
                                <TableHead className="text-right text-[10px]">Monto</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {sortedMovements.length > 0 ? sortedMovements.map(m => (
                                <TableRow key={m.id} className={m.status === 'annulled' ? 'opacity-40 line-through' : ''}>
                                    <TableCell className="py-3">
                                        <div className="flex items-center gap-2">
                                            {m.type === 'Income' ? <ArrowDownCircle className="h-3 w-3 text-green-600" /> : <ArrowUpCircle className="h-3 w-3 text-red-600" />}
                                            <div className="flex flex-col">
                                                <span className="text-xs font-medium leading-none">{m.description}</span>
                                                <span className="text-[9px] text-muted-foreground mt-1">
                                                    {new Date(m.recordDate).toLocaleTimeString('es-HN', { hour: '2-digit', minute: '2-digit' })}
                                                    {m.status === 'annulled' && ' - ANULADO'}
                                                </span>
                                            </div>
                                        </div>
                                    </TableCell>
                                    <TableCell className={`text-right text-xs font-bold ${m.type === 'Income' ? 'text-green-600' : 'text-red-600'}`}>
                                        {m.type === 'Income' ? '+' : '-'}{m.amount.toFixed(2)}
                                    </TableCell>
                                </TableRow>
                            )) : (
                                <TableRow><TableCell colSpan={2} className="text-center py-10 italic text-muted-foreground text-xs">Sin movimientos en este turno.</TableCell></TableRow>
                            )}
                        </TableBody>
                    </Table>
                </ScrollArea>
                
                <div className="p-6 border-t bg-muted/20">
                    <Button variant="ghost" className="w-full" onClick={() => onOpenChange(false)}>Cerrar Detalle</Button>
                </div>
            </SheetContent>
        </Sheet>
    );
}
